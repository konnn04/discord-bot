import {
  PermissionFlagsBits,
  type Attachment,
  type Embed,
  type GuildMember,
  type Message,
} from 'discord.js';
import type {
  AiAttachmentInfo,
  AiChatRequestPayload,
  AiEmbedSummary,
  AiHistoryMessage,
  AiReplyAttachment,
  AiRetrievedMemory,
  AiSenderInfo,
} from 'shared/src/types/ai-protocol.types';

export function isMemberAdmin(member: GuildMember | null | undefined): boolean {
  if (!member) return false;
  if (member.guild?.ownerId === member.id) return true;
  return (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  );
}

export function extractAttachmentInfo(att: Attachment): AiAttachmentInfo {
  return {
    id: att.id,
    name: att.name || 'file',
    contentType: att.contentType ?? null,
    size: att.size,
    url: att.url,
    width: att.width ?? null,
    height: att.height ?? null,
  };
}

/**
 * Normalizes a Discord Embed into a compact, token-efficient summary
 * so the LLM gets enough context without bloating the prompt.
 */
export function summarizeEmbed(embed: Embed): AiEmbedSummary {
  const summary: AiEmbedSummary = {};
  if (embed.title) summary.title = embed.title.slice(0, 150);
  if (embed.description) summary.description = embed.description.slice(0, 400);
  if (embed.url) summary.url = embed.url;
  if (embed.author?.name) summary.author = embed.author.name.slice(0, 100);
  if (embed.fields?.length) {
    summary.fields = embed.fields.slice(0, 6).map((f) => ({
      name: f.name.slice(0, 80),
      value: f.value.slice(0, 200),
    }));
  }
  if (embed.footer?.text) summary.footer = embed.footer.text.slice(0, 120);
  if (embed.image?.url) summary.imageUrl = embed.image.url;
  if (embed.thumbnail?.url) summary.thumbnailUrl = embed.thumbnail.url;
  return summary;
}

export function extractSenderInfo(message: Message): AiSenderInfo {
  const member = message.member;
  const roles = member
    ? [...member.roles.cache.values()]
        .filter((r) => r.name !== '@everyone')
        .slice(0, 20)
        .map((r) => ({ id: r.id, name: r.name }))
    : [];

  const voice = member?.voice?.channel;

  return {
    id: message.author.id,
    username: message.author.username,
    displayName: member?.displayName || message.author.displayName || message.author.username,
    globalName: message.author.globalName ?? null,
    avatarUrl: message.author.displayAvatarURL({ size: 128 }),
    isAdmin: isMemberAdmin(member),
    roles,
    voiceChannel: voice ? { id: voice.id, name: voice.name } : null,
  };
}

function summarizeMessage(msg: Message): AiHistoryMessage {
  return {
    messageId: msg.id,
    author: {
      id: msg.author.id,
      username: msg.author.username,
      displayName:
        msg.member?.displayName || msg.author.displayName || msg.author.username,
      isBot: msg.author.bot,
    },
    content: (msg.content || '').slice(0, 600),
    attachments: [...msg.attachments.values()].slice(0, 5).map(extractAttachmentInfo),
    embeds: msg.embeds.slice(0, 3).map(summarizeEmbed),
    createdAt: msg.createdAt.toISOString(),
  };
}

/**
 * Fetches the referenced message (`replyAttach`) if the user replied to a message.
 */
export async function fetchReplyAttachment(
  message: Message,
): Promise<AiReplyAttachment | null> {
  const refId = message.reference?.messageId;
  if (!refId || !('messages' in message.channel)) return null;
  try {
    const refMsg = await message.channel.messages.fetch(refId);
    if (!refMsg) return null;
    return summarizeMessage(refMsg);
  } catch {
    return null;
  }
}

/**
 * Fetches up to `limit` recent messages before the current message
 * (including bot messages, attachments, and compact embed summaries).
 */
export async function fetchChannelChatHistory(
  message: Message,
  limit = 10,
): Promise<AiHistoryMessage[]> {
  if (limit <= 0 || !('messages' in message.channel)) return [];
  const safeLimit = Math.min(50, Math.max(1, limit));
  try {
    const fetched = await message.channel.messages.fetch({
      limit: safeLimit,
      before: message.id,
    });
    return [...fetched.values()].reverse().map(summarizeMessage);
  } catch {
    return [];
  }
}

/**
 * Builds the canonical `AiChatRequestPayload` from a Discord Message.
 */
export async function buildAiRequestPayload(
  message: Message,
  cleanUserText: string,
  memories: AiRetrievedMemory[],
  historyLimit = 10,
): Promise<AiChatRequestPayload> {
  const [replyAttach, chatHistory] = await Promise.all([
    fetchReplyAttachment(message),
    fetchChannelChatHistory(message, historyLimit),
  ]);

  const guild = message.guild;
  const channelName =
    'name' in message.channel && typeof message.channel.name === 'string'
      ? message.channel.name
      : 'dm';
  const channelTopic =
    'topic' in message.channel && typeof message.channel.topic === 'string'
      ? message.channel.topic
      : null;

  const botId = message.client.user?.id;
  const mentionedUsers = [...message.mentions.users.values()]
    .filter((u) => u.id !== botId)
    .map((u) => {
      const m = guild?.members.cache.get(u.id);
      return {
        id: u.id,
        username: u.username,
        displayName: m?.displayName || u.displayName || u.username,
      };
    });

  const mentionedRoles = [...message.mentions.roles.values()].map((r) => ({
    id: r.id,
    name: r.name,
  }));

  const mentionedChannels = [...message.mentions.channels.values()].map((c) => ({
    id: c.id,
    name: 'name' in c && typeof c.name === 'string' ? c.name : c.id,
  }));

  return {
    sender: extractSenderInfo(message),
    content: {
      text: cleanUserText,
      attachments: [...message.attachments.values()]
        .slice(0, 5)
        .map(extractAttachmentInfo),
      replyAttach,
      chatHistory,
    },
    context: {
      timestamp: new Date().toISOString(),
      guild: {
        id: guild?.id ?? message.guildId ?? 'unknown',
        name: guild?.name ?? 'Unknown Server',
        memberCount: guild?.memberCount ?? 0,
      },
      channel: {
        id: message.channelId,
        name: channelName,
        topic: channelTopic,
      },
      mentions: {
        users: mentionedUsers,
        roles: mentionedRoles,
        channels: mentionedChannels,
      },
    },
    memories,
  };
}
