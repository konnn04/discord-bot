import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import type { Message } from 'discord.js';
import {
  CHATBOT_TOOLS,
  type GuildSettings,
} from 'shared/src/types/settings.types';
import {
  AI_OUTPUT_SCHEMA_INSTRUCTION,
  type AiRetrievedMemory,
} from 'shared/src/types/ai-protocol.types';
import { DEFAULT_CHATBOT_PERSONA } from 'shared/src/constants/chatbot-default';
import sharp from 'sharp';
import {
  isProviderConfigured,
  type LlmMessage,
  type LlmImage,
  type LlmTool,
} from './llm-client';
import { getGuildMemoryService } from './memory.service';
import { buildAiRequestPayload, isMemberAdmin } from './ai-context.builder';
import type { TrustedToolContext } from './tools/base-ai-tool';
import { getAiToolRegistry } from './tools/tool-registry';
import { ToolExecutionEngine } from './tool-executor';
import {
  dispatchAiResponse,
  parseAiResponsePayload,
} from './response-dispatcher';
import { getDebugLogService } from '../../debug/debug-log.service';

const DEFAULT_SYSTEM_PROMPT =
  'Bạn là FoxyBot, trợ lý thân thiện trong server Discord. Trả lời ngắn gọn, ' +
  'vui vẻ bằng ngôn ngữ của người dùng (mặc định tiếng Việt). Chỉ dùng công cụ ' +
  'khi cần và khi được cấp quyền.';

export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);
  private systemPrompt: string;
  private readonly toolRegistry = getAiToolRegistry();
  private readonly toolExecutor = new ToolExecutionEngine(this.toolRegistry);

  constructor() {
    this.systemPrompt = this.loadSystemPrompt();
  }

  private loadSystemPrompt(): string {
    const candidates = [
      process.env.CHATBOT_PROMPTS_DIR,
      join(__dirname, 'prompts'),
      join(__dirname, '../../../../../modules/discord/chatbot/prompts'),
      join(process.cwd(), 'src/modules/discord/chatbot/prompts'),
      join(process.cwd(), 'dist/apps/api/src/modules/discord/chatbot/prompts'),
      join(process.cwd(), 'dist/modules/discord/chatbot/prompts'),
    ].filter((d): d is string => Boolean(d));

    for (const dir of candidates) {
      try {
        const files = readdirSync(dir)
          .filter((f) => f.endsWith('.md'))
          .sort();
        if (files.length === 0) continue;
        const parts = files.map((f) => readFileSync(join(dir, f), 'utf8'));
        const joined = parts.join('\n\n').trim();
        if (joined) return joined;
      } catch {
        // try next candidate directory
      }
    }
    return DEFAULT_SYSTEM_PROMPT;
  }

  private async extractAndCompressImages(
    message: Message,
    readImages: boolean,
    compressImages: boolean,
  ): Promise<LlmImage[]> {
    if (!readImages) return [];

    const rawAttachments = [...message.attachments.values()].filter((att) => {
      const ct = att.contentType?.toLowerCase() || '';
      if (ct.startsWith('image/')) return true;
      const name = att.name?.toLowerCase() || '';
      return /\.(jpe?g|png|webp|gif)$/i.test(name);
    });

    if (rawAttachments.length === 0 && message.reference?.messageId) {
      try {
        const refMsg = await message.channel.messages.fetch(
          message.reference.messageId,
        );
        if (refMsg) {
          const refImages = [...refMsg.attachments.values()].filter((att) => {
            const ct = att.contentType?.toLowerCase() || '';
            return (
              ct.startsWith('image/') ||
              /\.(jpe?g|png|webp|gif)$/i.test(att.name || '')
            );
          });
          rawAttachments.push(...refImages);
        }
      } catch {
        // ignore
      }
    }

    const targets = rawAttachments.slice(0, 3);
    if (targets.length === 0) return [];

    const results: LlmImage[] = [];
    for (const att of targets) {
      try {
        const res = await fetch(att.url);
        if (!res.ok) continue;
        const arrayBuffer = await res.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        if (compressImages) {
          try {
            const compressed = await sharp(buffer)
              .resize({
                width: 1280,
                height: 1280,
                fit: 'inside',
                withoutEnlargement: true,
              })
              .jpeg({ quality: 80 })
              .toBuffer();

            results.push({
              mimeType: 'image/jpeg',
              base64: compressed.toString('base64'),
            });
            continue;
          } catch {
            // fallback
          }
        }

        const mimeType = att.contentType || 'image/jpeg';
        results.push({
          mimeType,
          base64: buffer.toString('base64'),
        });
      } catch {
        // ignore
      }
    }

    return results;
  }

  async handleMention(message: Message, deps: any): Promise<void> {
    if (!message.guildId || !message.guild) return;
    const settings = deps?.guildSettings?.get(message.guildId) as
      | GuildSettings
      | undefined;
    const chatbot = settings?.chatbot;
    if (!chatbot?.enabled || !settings) return;

    const provider = chatbot.provider ?? 'gemini';
    if (!isProviderConfigured(provider, chatbot.apiKey)) {
      await message
        .reply('⚠️ Chatbot chưa được cấu hình API key trên server.')
        .catch(() => {});
      return;
    }

    const readImages = chatbot.readImages ?? true;
    const compressImages = chatbot.compressImages ?? true;
    const images = await this.extractAndCompressImages(
      message,
      readImages,
      compressImages,
    );

    const rawUserText = this.stripMention(message).slice(0, 2000);
    const userText =
      rawUserText ||
      (images.length > 0
        ? 'Hãy quan sát, mô tả chi tiết và giải thích nội dung trong hình ảnh này giúp tôi.'
        : '');

    if (!userText && images.length === 0) return;

    // 1. Build hard-injected TrustedToolContext (immune to prompt injection)
    const senderRoleIds = new Set<string>(
      message.member ? [...message.member.roles.cache.keys()] : [],
    );
    const trustedCtx: TrustedToolContext = {
      message,
      guild: message.guild,
      sender: message.member ?? null,
      senderId: message.author.id,
      senderIsAdmin: isMemberAdmin(message.member),
      senderRoleIds,
      settings,
      deps,
      generatedFiles: [],
    };

    // 2. Layer-1 RBAC: filter permitted tools for this specific sender
    const permittedTools: LlmTool[] =
      this.toolRegistry.getPermittedSchemas(trustedCtx);

    // 3. Retrieve RAG memories from PostgreSQL (vector + entity + lexical hybrid)
    const memoryService = getGuildMemoryService(deps?.prisma);
    const ragCfg = chatbot.rag ?? {
      enabled: true,
      topK: 8,
      minScore: 0.35,
      autoRemember: true,
    };
    const embedOpts = {
      provider,
      apiKey: chatbot.apiKey,
      baseUrl: chatbot.baseUrl,
    };

    let retrievedMemories: AiRetrievedMemory[] = [];
    if (ragCfg.enabled) {
      const mentionedUserIds = [...message.mentions.users.keys()];
      const relevant = await memoryService.retrieveRagMemories(
        message.guildId,
        userText,
        [message.author.id, ...mentionedUserIds],
        {
          topK: ragCfg.topK ?? 8,
          minScore: ragCfg.minScore ?? 0.35,
          embedOpts,
        },
      );
      retrievedMemories = relevant.map((m) => ({
        key: m.key,
        category: m.category ?? 'fact',
        value: m.value,
        score: m.score,
      }));
    }

    // 4. Build Structured Input JSON Payload (sender, attachments, replyAttach, chatHistory, context, memories)
    const historyLimit = chatbot.historyLimit ?? 10;
    const requestPayload = await buildAiRequestPayload(
      message,
      userText,
      retrievedMemories,
      historyLimit,
    );

    const personaPrompt = chatbot.persona?.trim() || DEFAULT_CHATBOT_PERSONA;

    const systemWithContext =
      `## Server-Specific Bot Persona & Addressing Style\n${personaPrompt}\n\n` +
      `${this.systemPrompt}` +
      this.buildToolSection(permittedTools) +
      `\n\n${AI_OUTPUT_SCHEMA_INSTRUCTION}`;

    const userMessage: LlmMessage = {
      role: 'user',
      content: JSON.stringify(requestPayload),
      images: images.length > 0 ? images : undefined,
    };

    const messages: LlmMessage[] = [
      { role: 'system', content: systemWithContext },
      userMessage,
    ];

    // Keep Discord typing indicator alive while reasoning / calling tools
    let typingInterval: ReturnType<typeof setInterval> | null = null;
    if ('sendTyping' in message.channel) {
      await message.channel.sendTyping().catch(() => {});
      typingInterval = setInterval(() => {
        if ('sendTyping' in message.channel) {
          message.channel.sendTyping().catch(() => {});
        }
      }, 8000);
    }

    let finalText: string | null = null;
    let traces: Awaited<
      ReturnType<ToolExecutionEngine['runConversation']>
    >['traces'] = [];
    const startedAt = Date.now();
    let quickAckMessage: Message | null = null;

    const sendOrUpdateQuickAck = async (
      toolIds: string[],
      queuePosition: number,
    ) => {
      const isEn = settings.language === 'en';
      const labels = Array.from(new Set(toolIds)).map(
        (id) => CHATBOT_TOOLS.find((t) => t.id === id)?.label ?? id,
      );
      const labelText = labels.map((l) => `**${l}**`).join(', ');
      const ackContent =
        queuePosition > 0
          ? isEn
            ? `⏳ Queued (#${queuePosition}) for ${labelText}... I will follow up as soon as it's ready!`
            : `⏳ Đang xếp hàng (vị trí **#${queuePosition}**) cho tác vụ ${labelText}... Mình sẽ gửi kết quả ngay khi xong nhé!`
          : isEn
            ? `⏳ Working on ${labelText}... Please hold on, I'll follow up shortly!`
            : `⏳ Đang xử lý ${labelText}... Bạn đợi mình một chút, xong mình gửi kết quả liền nha!`;

      try {
        if (!quickAckMessage) {
          quickAckMessage = await message.reply(ackContent);
        } else {
          await quickAckMessage.edit(ackContent);
        }
      } catch {
        // ignore Discord edit/reply errors
      }
    };

    try {
      const execResult = await this.toolExecutor.runConversation(
        messages,
        permittedTools,
        trustedCtx,
        {
          provider,
          chatOptions: {
            model: chatbot.model,
            apiKey: chatbot.apiKey,
            baseUrl: chatbot.baseUrl,
          },
          maxRounds: chatbot.maxToolRounds ?? 3,
          maxToolsPerRound: chatbot.maxToolsPerRound ?? 5,
          onHeavyTask: async ({ toolIds, queuePosition }) => {
            await sendOrUpdateQuickAck(toolIds, queuePosition);
          },
        },
      );
      finalText = execResult.finalText;
      traces = execResult.traces;
    } catch (err) {
      const msg = String(err);
      this.logger.error(
        `[${message.guildId}/${message.channelId}] llmChat failed provider=${provider} model=${chatbot.model ?? '(default)'}: ${msg}`,
      );
      getDebugLogService().capture({
        guildId: message.guildId,
        guildName: message.guild.name,
        category: 'ai',
        level: 'error',
        title: `AI Chat Error (${provider}/${chatbot.model ?? 'default'})`,
        message: msg,
        data: {
          sender: requestPayload.sender,
          userText,
          provider,
          model: chatbot.model,
        },
      });
      let userMsg: string;
      if (msg.includes('content-blocked')) {
        userMsg =
          '⚠️ Yêu cầu bị từ chối bởi nhà cung cấp AI (nội dung bị chặn). Thử diễn đạt lại hoặc đổi sang provider khác.';
      } else if (msg.includes('rate') || msg.includes('429')) {
        userMsg =
          '⚠️ Đang bị giới hạn tốc độ gọi AI. Hãy thử lại sau vài giây.';
      } else if (msg.includes('401') || msg.includes('403')) {
        userMsg =
          '⚠️ API key không hợp lệ hoặc không có quyền truy cập. Kiểm tra lại cấu hình chatbot.';
      } else {
        userMsg = `❌ Lỗi khi gọi AI: ${msg}`;
      }
      if (quickAckMessage) {
        await (quickAckMessage as Message).delete().catch(() => {});
      }
      await message.reply(userMsg).catch(() => {});
      return;
    } finally {
      if (typingInterval) clearInterval(typingInterval);
    }

    // 5. Parse Structured Output JSON
    const structured = parseAiResponsePayload(finalText, traces);

    // Emit detailed AI debug log (Prompt In, Output, Function Calling, RAG Memories)
    getDebugLogService().capture({
      guildId: message.guildId,
      guildName: message.guild.name,
      category: 'ai',
      level: 'info',
      title: `AI Chat by ${requestPayload.sender.displayName} (${Date.now() - startedAt}ms)`,
      message: `Prompt: "${userText.slice(0, 140)}" • Tools called: ${traces.length} • RAG memories: ${retrievedMemories.length}`,
      data: {
        provider,
        model: chatbot.model ?? '(default)',
        latencyMs: Date.now() - startedAt,
        permittedTools: permittedTools.map((t) => t.name),
        promptInput: requestPayload,
        funcalled: traces,
        rawOutput: finalText,
        parsedOutput: structured,
        generatedFiles: trustedCtx.generatedFiles.map((f) => f.filename),
      },
    });

    // 6. Persist newly extracted RAG memories (if enabled)
    if (
      ragCfg.autoRemember !== false &&
      structured.remember &&
      structured.remember.length > 0
    ) {
      for (const item of structured.remember) {
        if (item.key && item.value) {
          void memoryService.remember(
            message.guildId,
            item.key,
            item.value,
            {
              source: 'ai',
              authorId: message.author.id,
              authorName: message.author.displayName || message.author.username,
              channelId: message.channelId,
            },
            {
              category: item.category ?? 'fact',
              entityId: item.entityId ?? null,
              importance: item.importance ?? 3,
              embedOpts,
            },
          );
        }
      }
    }

    // 7. Dispatch follow-up reply blocks, embeds, ref links, action buttons, and temp files
    try {
      await dispatchAiResponse(
        message,
        structured,
        trustedCtx.generatedFiles,
        chatbot.maxReplyChunkLength ?? 1500,
      );
    } finally {
      // Clean up temporary "⏳ Working on..." quick-ack message once follow-up is delivered
      if (quickAckMessage) {
        await (quickAckMessage as Message).delete().catch(() => {});
      }
    }
  }

  private buildToolSection(tools: LlmTool[]): string {
    if (tools.length === 0) {
      return (
        '\n\n## Permitted Tools for Current Sender\n' +
        'The current sender has NO permitted tools. Answer using your knowledge and do not attempt to call tools.'
      );
    }
    const lines = tools.map((t) => `- \`${t.name}\`: ${t.description}`);
    return `\n\n## Permitted Tools for Current Sender\n${lines.join('\n')}`;
  }

  private stripMention(message: Message): string {
    const botId = message.client.user?.id;
    return message.content
      .replace(new RegExp(`<@!?${botId}>`, 'g'), '')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

let _instance: ChatbotService | null = null;
export function getChatbotService(): ChatbotService {
  if (!_instance) _instance = new ChatbotService();
  return _instance;
}

/**
 * Legacy helper retained for backward compatibility with existing tests.
 */
export interface StructuredChatbotResponse {
  answer: string;
  remember?: Array<{ key: string; value: string }>;
  sources?: string[];
}

export function parseLlmStructuredOutput(
  text: string | null,
): StructuredChatbotResponse {
  const parsed = parseAiResponsePayload(text);
  const firstText = parsed.reply
    .map((b) =>
      b.type === 'text'
        ? b.content
        : b.type === 'embed'
          ? [b.title, b.description].filter(Boolean).join('\n')
          : b.caption || '',
    )
    .filter(Boolean)
    .join('\n\n');

  let sources: string[] | undefined;
  if (text) {
    const match = text.match(/"sources"\s*:\s*(\[[\s\S]*?\])/);
    if (match) {
      try {
        const arr = JSON.parse(match[1]);
        if (Array.isArray(arr)) sources = arr.map(String);
      } catch {
        // ignore
      }
    }
  }

  return {
    answer: firstText || 'Mình chưa có câu trả lời phù hợp.',
    remember: parsed.remember?.map((r) => ({ key: r.key, value: r.value })),
    sources,
  };
}
