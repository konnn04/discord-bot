import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import sharp from 'sharp';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type Message,
} from 'discord.js';
import type {
  AiChatResponsePayload,
  AiGeneratedFile,
  AiReplyBlock,
  AiReplyEmbedBlock,
  AiToolCallTrace,
} from 'shared/src/types/ai-protocol.types';
import {
  ALLOWED_BUTTON_TOOLS,
  registerAiToolButton,
} from './ai-button.registry';
import { sanitizeSvgMarkup } from './tools/draw-svg.tool';

/**
 * Parses LLM raw output into the canonical `AiChatResponsePayload`.
 * Gracefully handles:
 *   1. New structured format (`{ reply: [...], files, ref, actions, remember }`)
 *   2. Legacy format (`{ answer: "...", remember: [...], sources: [...] }`)
 *   3. Plain text / markdown fallback if the model didn't wrap in JSON.
 */
export function parseAiResponsePayload(
  rawText: string | null,
  traces: AiToolCallTrace[] = [],
): AiChatResponsePayload {
  if (!rawText || !rawText.trim()) {
    return {
      reply: [{ type: 'text', content: 'Mình chưa có câu trả lời phù hợp.' }],
      funcalled: traces,
    };
  }

  const trimmed = rawText.trim();
  const parsed = extractJsonObject(trimmed);

  if (parsed) {
    // New format: { reply: [...] }
    if (Array.isArray(parsed.reply)) {
      const blocks = normalizeReplyBlocks(parsed.reply);
      return {
        reply:
          blocks.length > 0
            ? blocks
            : [{ type: 'text', content: 'Mình đã xử lý xong yêu cầu của bạn.' }],
        funcalled: traces,
        ref: Array.isArray(parsed.ref) ? parsed.ref.filter(isValidRef) : [],
        actions: Array.isArray(parsed.actions)
          ? parsed.actions.filter(isValidAction)
          : [],
        files: Array.isArray(parsed.files)
          ? parsed.files.filter(isValidFile)
          : [],
        remember: Array.isArray(parsed.remember) ? parsed.remember : [],
      };
    }

    // Legacy format compatibility: { answer: "..." }
    if (typeof parsed.answer === 'string' && parsed.answer.trim()) {
      return {
        reply: [{ type: 'text', content: parsed.answer.trim() }],
        funcalled: traces,
        remember: Array.isArray(parsed.remember) ? parsed.remember : [],
      };
    }
  }

  // Never dump raw `{ "reply": ... }` JSON to Discord if the model produced broken JSON
  const salvaged = salvageMalformedAiJson(trimmed, traces);
  if (salvaged) return salvaged;

  return {
    reply: [{ type: 'text', content: trimmed }],
    funcalled: traces,
  };
}

/**
 * Attempts to repair common LLM JSON mistakes:
 * - JS string concatenation: `"foo" + "bar"` or `"foo" + ""bar"" + "baz"`
 * - Trailing commas before `}` or `]`
 */
function repairCommonJsonGlitches(raw: string): string {
  return (
    raw
      // Fix `" + ""inner"" + "` -> `\"inner\"`
      .replace(/"\s*\+\s*""([^"\n]*?)""\s*\+\s*"/g, '\\"$1\\"')
      // Fix standard JS string concatenation `" + "`
      .replace(/"\s*\+\s*"/g, '')
      // Remove trailing commas before closing brace/bracket
      .replace(/,\s*([}\]])/g, '$1')
  );
}

function tryParseJsonObject(raw: string): Record<string, any> | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    try {
      const repaired = repairCommonJsonGlitches(raw);
      const parsed = JSON.parse(repaired);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // give up on JSON.parse
    }
  }
  return null;
}

function extractJsonObject(raw: string): Record<string, any> | null {
  const direct = tryParseJsonObject(raw);
  if (direct) return direct;

  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (fenced) {
    const parsed = tryParseJsonObject(fenced[1]);
    if (parsed) return parsed;
  }

  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first !== -1 && last > first) {
    const parsed = tryParseJsonObject(raw.slice(first, last + 1));
    if (parsed) return parsed;
  }

  return null;
}

/**
 * Last-resort extractor when the LLM clearly emitted our JSON envelope
 * (`"reply": [...]`) but truncated or broke syntax so JSON.parse failed.
 * Extracts readable `"content"` text and valid `"actions"` array so users
 * never see raw JSON dumped into Discord chat.
 */
function salvageMalformedAiJson(
  raw: string,
  traces: AiToolCallTrace[],
): AiChatResponsePayload | null {
  if (!/"reply"\s*:\s*\[/.test(raw)) return null;

  const repaired = repairCommonJsonGlitches(raw);
  const contentMatch = repaired.match(/"content"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (!contentMatch) return null;

  let text = contentMatch[1];
  try {
    text = JSON.parse(`"${text}"`);
  } catch {
    text = text.replace(/\\n/g, '\n').replace(/\\"/g, '"');
  }

  let actions: any[] = [];
  const actionsMatch = repaired.match(/"actions"\s*:\s*(\[[\s\S]*?\])\s*(?:,|\})/);
  if (actionsMatch) {
    try {
      const arr = JSON.parse(actionsMatch[1]);
      if (Array.isArray(arr)) actions = arr.filter(isValidAction);
    } catch {
      // ignore
    }
  }

  return {
    reply: [{ type: 'text', content: text.trim() }],
    funcalled: traces,
    actions,
  };
}

function normalizeReplyBlocks(rawBlocks: unknown[]): AiReplyBlock[] {
  const out: AiReplyBlock[] = [];
  for (const item of rawBlocks) {
    if (typeof item === 'string' && item.trim()) {
      out.push({ type: 'text', content: item.trim() });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, any>;
    if (obj.type === 'embed') {
      out.push({
        type: 'embed',
        title: typeof obj.title === 'string' ? obj.title : undefined,
        description:
          typeof obj.description === 'string' ? obj.description : undefined,
        color: typeof obj.color === 'string' ? obj.color : undefined,
        url: typeof obj.url === 'string' ? obj.url : undefined,
        fields: Array.isArray(obj.fields) ? obj.fields : undefined,
        footer: typeof obj.footer === 'string' ? obj.footer : undefined,
        imageUrl: typeof obj.imageUrl === 'string' ? obj.imageUrl : undefined,
        thumbnailUrl:
          typeof obj.thumbnailUrl === 'string' ? obj.thumbnailUrl : undefined,
      });
    } else if (obj.type === 'image' && typeof obj.url === 'string') {
      out.push({
        type: 'image',
        url: obj.url,
        caption: typeof obj.caption === 'string' ? obj.caption : undefined,
      });
    } else if (typeof obj.content === 'string' && obj.content.trim()) {
      out.push({ type: 'text', content: obj.content.trim() });
    }
  }
  return out;
}

function isValidRef(r: any): boolean {
  return (
    r &&
    typeof r === 'object' &&
    typeof r.label === 'string' &&
    typeof r.url === 'string' &&
    /^https?:\/\//i.test(r.url)
  );
}

function isValidAction(a: any): boolean {
  if (!a || typeof a !== 'object' || typeof a.label !== 'string' || !a.label.trim()) {
    return false;
  }
  if (a.type === 'link_button') {
    return typeof a.url === 'string' && /^https?:\/\//i.test(a.url);
  }
  if (a.type === 'tool_button') {
    return (
      typeof a.tool === 'string' && ALLOWED_BUTTON_TOOLS.has(a.tool as any)
    );
  }
  return false;
}

function isValidFile(f: any): boolean {
  return (
    f &&
    typeof f === 'object' &&
    typeof f.filename === 'string' &&
    f.filename.trim().length > 0 &&
    typeof f.content === 'string' &&
    f.content.length > 0
  );
}

/** Splits text safely under `maxLen` characters while preferring newline boundaries. */
export function splitTextChunks(text: string, maxLen = 1500): string[] {
  const safeMax = Math.min(1950, Math.max(500, maxLen));
  if (text.length <= safeMax) return [text];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > safeMax) {
    let splitIdx = remaining.lastIndexOf('\n', safeMax);
    if (splitIdx < safeMax * 0.4) {
      splitIdx = remaining.lastIndexOf(' ', safeMax);
    }
    if (splitIdx <= 0) splitIdx = safeMax;

    chunks.push(remaining.slice(0, splitIdx).trimEnd());
    remaining = remaining.slice(splitIdx).trimStart();
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
}

function buildEmbed(block: AiReplyEmbedBlock): EmbedBuilder {
  const embed = new EmbedBuilder();
  if (block.title) embed.setTitle(block.title.slice(0, 256));
  if (block.description) embed.setDescription(block.description.slice(0, 4000));
  if (block.url && /^https?:\/\//i.test(block.url)) embed.setURL(block.url);
  if (block.color) {
    const hex = parseInt(block.color.replace(/^#/, ''), 16);
    if (!Number.isNaN(hex)) embed.setColor(hex);
  } else {
    embed.setColor(0x5865f2);
  }
  if (Array.isArray(block.fields) && block.fields.length > 0) {
    embed.addFields(
      block.fields.slice(0, 10).map((f) => ({
        name: String(f.name || '-').slice(0, 256),
        value: String(f.value || '-').slice(0, 1024),
        inline: Boolean(f.inline),
      })),
    );
  }
  if (block.footer) embed.setFooter({ text: block.footer.slice(0, 2048) });
  if (block.imageUrl && /^https?:\/\//i.test(block.imageUrl)) {
    embed.setImage(block.imageUrl);
  }
  if (block.thumbnailUrl && /^https?:\/\//i.test(block.thumbnailUrl)) {
    embed.setThumbnail(block.thumbnailUrl);
  }
  return embed;
}

/**
 * Dispatches `AiChatResponsePayload` + tool-generated files to Discord.
 * Stages files inside an isolated temporary directory and cleans it up in `finally`.
 */
export async function dispatchAiResponse(
  message: Message,
  payload: AiChatResponsePayload,
  toolGeneratedFiles: AiGeneratedFile[] = [],
  maxChunkLength = 1500,
): Promise<void> {
  const allFiles: AiGeneratedFile[] = [
    ...toolGeneratedFiles,
    ...(payload.files ?? []),
  ];

  // Deduplicate by sanitized filename
  const uniqueFiles = new Map<string, AiGeneratedFile>();
  for (const f of allFiles) {
    const safe = basename(f.filename)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);
    if (safe && f.content) {
      uniqueFiles.set(safe, { ...f, filename: safe });
    }
  }

  let tempDir: string | null = null;
  const attachments: AttachmentBuilder[] = [];

  try {
    if (uniqueFiles.size > 0) {
      tempDir = await mkdtemp(join(tmpdir(), 'foxybot-ai-'));
      for (const file of uniqueFiles.values()) {
        // If LLM returned an .svg file directly in files[], auto-render it to PNG so Discord displays an image!
        if (
          file.encoding !== 'base64' &&
          file.filename.toLowerCase().endsWith('.svg') &&
          /<svg\b/i.test(file.content)
        ) {
          try {
            const cleanSvg = sanitizeSvgMarkup(file.content);
            const pngBuf = await sharp(Buffer.from(cleanSvg, 'utf8'), {
              density: 144,
            })
              .resize({ width: 1024, height: 768, fit: 'inside' })
              .flatten({ background: '#0f172a' })
              .png({ compressionLevel: 8 })
              .toBuffer();
            const pngName = file.filename.replace(/\.svg$/i, '.png');
            attachments.push(new AttachmentBuilder(pngBuf, { name: pngName }));
            continue;
          } catch {
            // fall through to attach raw svg file
          }
        }

        const filePath = join(tempDir, file.filename);
        const buf =
          file.encoding === 'base64'
            ? Buffer.from(file.content, 'base64')
            : Buffer.from(file.content, 'utf8');
        await writeFile(filePath, buf);
        attachments.push(new AttachmentBuilder(buf, { name: file.filename }));
      }
    }

    // Build interactive buttons ActionRow from actions[] (link_button & tool_button)
    const components: ActionRowBuilder<ButtonBuilder>[] = [];
    if (payload.actions && payload.actions.length > 0) {
      const row = new ActionRowBuilder<ButtonBuilder>();
      for (const act of payload.actions.slice(0, 5)) {
        if (act.type === 'link_button') {
          const btn = new ButtonBuilder()
            .setStyle(ButtonStyle.Link)
            .setLabel(act.label.slice(0, 80))
            .setURL(act.url);
          if (act.emoji) btn.setEmoji(act.emoji);
          row.addComponents(btn);
        } else if (act.type === 'tool_button' && message.guildId) {
          const customId = registerAiToolButton(
            message.guildId,
            act.tool,
            act.args ?? {},
          );
          const style =
            act.style === 'success'
              ? ButtonStyle.Success
              : act.style === 'secondary'
                ? ButtonStyle.Secondary
                : ButtonStyle.Primary;
          const btn = new ButtonBuilder()
            .setCustomId(customId)
            .setStyle(style)
            .setLabel(act.label.slice(0, 80));
          if (act.emoji) btn.setEmoji(act.emoji);
          row.addComponents(btn);
        }
      }
      if (row.components.length > 0) components.push(row);
    }

    // Format reference footer text if ref[] exists
    const refSuffix =
      payload.ref && payload.ref.length > 0
        ? `\n\n🔗 **Tham khảo:** ${payload.ref
            .slice(0, 5)
            .map((r) => `[${r.label}](<${r.url}>)`)
            .join(' • ')}`
        : '';

    let isFirst = true;
    const sendChunk = async (opts: {
      content?: string;
      embeds?: EmbedBuilder[];
      files?: AttachmentBuilder[];
      components?: ActionRowBuilder<ButtonBuilder>[];
    }) => {
      if (isFirst) {
        isFirst = false;
        await message.reply(opts);
      } else {
        await (message.channel as any).send(opts);
      }
    };

    const blocks = payload.reply;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const isLastBlock = i === blocks.length - 1;

      if (block.type === 'text') {
        const text = isLastBlock ? block.content + refSuffix : block.content;
        const chunks = splitTextChunks(text, maxChunkLength);
        for (let c = 0; c < chunks.length; c++) {
          const isFinalMessage = isLastBlock && c === chunks.length - 1;
          await sendChunk({
            content: chunks[c],
            files: isFinalMessage && attachments.length > 0 ? attachments : undefined,
            components: isFinalMessage && components.length > 0 ? components : undefined,
          });
        }
      } else if (block.type === 'embed') {
        await sendChunk({
          content: isLastBlock && refSuffix ? refSuffix.trim() : undefined,
          embeds: [buildEmbed(block)],
          files: isLastBlock && attachments.length > 0 ? attachments : undefined,
          components: isLastBlock && components.length > 0 ? components : undefined,
        });
      } else if (block.type === 'image') {
        const imgEmbed = new EmbedBuilder()
          .setColor(0x5865f2)
          .setImage(block.url);
        if (block.caption) imgEmbed.setDescription(block.caption.slice(0, 500));
        await sendChunk({
          embeds: [imgEmbed],
          files: isLastBlock && attachments.length > 0 ? attachments : undefined,
          components: isLastBlock && components.length > 0 ? components : undefined,
        });
      }
    }
  } finally {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
