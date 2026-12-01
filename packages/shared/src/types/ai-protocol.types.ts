/**
 * Structured AI Input/Output Protocol for FoxyBot.
 * Defines the canonical JSON contract sent TO the LLM and expected FROM the LLM.
 */

export interface AiSenderInfo {
  id: string;
  username: string;
  displayName: string;
  globalName: string | null;
  avatarUrl: string | null;
  isAdmin: boolean;
  roles: Array<{ id: string; name: string }>;
  voiceChannel: { id: string; name: string } | null;
}

export interface AiAttachmentInfo {
  id: string;
  name: string;
  contentType: string | null;
  size: number;
  url: string;
  width?: number | null;
  height?: number | null;
}

export interface AiEmbedSummary {
  title?: string;
  description?: string;
  url?: string;
  author?: string;
  fields?: Array<{ name: string; value: string }>;
  footer?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
}

export interface AiMessageAuthorSummary {
  id: string;
  username: string;
  displayName: string;
  isBot: boolean;
}

/** Referenced message when the user replies to another message and tags the bot. */
export interface AiReplyAttachment {
  messageId: string;
  author: AiMessageAuthorSummary;
  content: string;
  attachments: AiAttachmentInfo[];
  embeds: AiEmbedSummary[];
  createdAt: string;
}

export interface AiHistoryMessage {
  messageId: string;
  author: AiMessageAuthorSummary;
  content: string;
  attachments: AiAttachmentInfo[];
  embeds: AiEmbedSummary[];
  createdAt: string;
}

export interface AiRetrievedMemory {
  key: string;
  category: string;
  value: string;
  score?: number;
}

/** Canonical structured JSON payload injected as context for every AI mention. */
export interface AiChatRequestPayload {
  sender: AiSenderInfo;
  content: {
    text: string;
    attachments: AiAttachmentInfo[];
    replyAttach: AiReplyAttachment | null;
    chatHistory: AiHistoryMessage[];
  };
  context: {
    timestamp: string;
    guild: {
      id: string;
      name: string;
      memberCount: number;
    };
    channel: {
      id: string;
      name: string;
      topic: string | null;
    };
    mentions: {
      users: Array<{ id: string; username: string; displayName: string }>;
      roles: Array<{ id: string; name: string }>;
      channels: Array<{ id: string; name: string }>;
    };
  };
  memories: AiRetrievedMemory[];
}

// ============================================================
// Structured AI Response Contract
// ============================================================

export interface AiReplyTextBlock {
  type: 'text';
  content: string;
}

export interface AiReplyEmbedBlock {
  type: 'embed';
  title?: string;
  description?: string;
  color?: string;
  url?: string;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  footer?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
}

export interface AiReplyImageBlock {
  type: 'image';
  url: string;
  caption?: string;
}

export type AiReplyBlock =
  | AiReplyTextBlock
  | AiReplyEmbedBlock
  | AiReplyImageBlock;

export interface AiGeneratedFile {
  filename: string;
  content: string;
  mimeType?: string;
  description?: string;
}

export interface AiReferenceLink {
  label: string;
  url: string;
}

export interface AiLinkButtonAction {
  type: 'link_button';
  label: string;
  url: string;
  emoji?: string;
}

export type AiButtonCallableTool =
  | 'play_music'
  | 'get_giftcode'
  | 'get_xp_rank'
  | 'get_leaderboard'
  | 'get_bot_help';

export interface AiToolButtonAction {
  type: 'tool_button';
  label: string;
  tool: AiButtonCallableTool;
  args?: Record<string, unknown>;
  style?: 'primary' | 'secondary' | 'success';
  emoji?: string;
}

export type AiInteractiveAction = AiLinkButtonAction | AiToolButtonAction;

export interface AiToolCallTrace {
  round: number;
  order: number;
  name: string;
  ok: boolean;
  summary: string;
}

export interface AiMemorySuggestion {
  key: string;
  value: string;
  category?: 'fact' | 'user_profile' | 'rule' | 'event' | 'knowledge';
  entityId?: string;
  importance?: number;
}

/** Canonical structured JSON output expected from the LLM. */
export interface AiChatResponsePayload {
  reply: AiReplyBlock[];
  funcalled?: AiToolCallTrace[];
  ref?: AiReferenceLink[];
  actions?: AiInteractiveAction[];
  files?: AiGeneratedFile[];
  remember?: AiMemorySuggestion[];
}

/** System instruction teaching the LLM the exact output JSON schema. */
export const AI_OUTPUT_SCHEMA_INSTRUCTION = `
## Định dạng đầu ra JSON bắt buộc (Structured Output)
Bạn PHẢI luôn trả về DUY NHẤT một đối tượng JSON hợp lệ (không thêm chữ thừa bên ngoài) theo cấu trúc:
{
  "reply": [
    { "type": "text", "content": "Nội dung trả lời tự nhiên (chia nhiều phần tử nếu dài để tránh vượt giới hạn Discord)" },
    { "type": "embed", "title": "Tiêu đề (tùy chọn)", "description": "Mô tả", "color": "#5865F2", "fields": [{ "name": "Mục", "value": "Giá trị", "inline": true }] }
  ],
  "ref": [
    { "label": "Tên nguồn tham khảo", "url": "https://..." }
  ],
  "actions": [
    { "type": "tool_button", "label": "Phát Chúng Ta Của Hiện Tại", "emoji": "🎵", "style": "success", "tool": "play_music", "args": { "query": "Sơn Tùng M-TP - Chúng Ta Của Hiện Tại" } },
    { "type": "link_button", "label": "Mở liên kết", "url": "https://..." }
  ],
  "files": [
    { "filename": "example.html", "content": "<!doctype html>...", "description": "Mô tả file" }
  ],
  "remember": [
    { "key": "tu_khoa_hoac_uid", "value": "Sự thật ngắn gọn cần nhớ lâu dài", "category": "fact", "importance": 3 }
  ]
}
Quy tắc:
- Mảng "reply" là BẮT BUỘC và có ít nhất 1 phần tử. Nếu trả lời bình thường chỉ cần 1 hoặc nhiều block {"type": "text", "content": "..."}.
- Khi gợi ý bài hát và công cụ \`play_music\` đang có trong danh sách công cụ được cấp quyền: hãy tạo các nút \`tool_button\` với \`"tool": "play_music"\` và \`"args": { "query": "Nghệ sĩ - Tên bài" }\` (tối đa 5 nút) để người dùng bấm vào là bot tự vào voice phát nhạc luôn (KHÔNG dùng \`link_button\` cho gợi ý phát nhạc).
- Các \`tool_button\` chỉ hỗ trợ các tool an toàn: \`play_music\`, \`get_giftcode\`, \`get_xp_rank\`, \`get_leaderboard\`, \`get_bot_help\`.
- Nếu nội dung code/tài liệu dài hoặc người dùng yêu cầu tạo file (HTML, CSS, JS, TS, Python, JSON, Markdown...), hãy ưu tiên gọi tool \`create_file\` HOẶC trả vào mảng \`files\`.
- Các mảng "ref", "actions", "files", "remember" có thể để [] nếu không cần dùng.
- Tuyệt đối KHÔNG giả mạo kết quả công cụ. Khi cần dữ liệu hoặc thực hiện hành động, phải gọi function calling thật.
`.trim();
