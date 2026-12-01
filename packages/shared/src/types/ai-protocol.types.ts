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
  encoding?: 'utf8' | 'base64';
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

/** System instruction teaching the LLM the exact output JSON schema (in English for maximum instruction-following accuracy). */
export const AI_OUTPUT_SCHEMA_INSTRUCTION = `
## Final Output Format (ONLY emit this JSON AFTER all required tool calls are complete)
- If the user's request or short confirmation requires ANY permitted tool (\`generate_image\`, \`draw_svg\`, \`generate_chiptune\`, \`web_search\`, \`create_file\`, \`play_music\`, etc.), **emit the function call first** — do NOT output JSON or a "please wait" message before calling the tool!
- Once all needed tool calls have finished (or if no tool is needed), respond with **EXACTLY ONE valid JSON object** (no extra prose outside the JSON):
{
  "reply": [
    { "type": "text", "content": "Natural response in the user's language (split into multiple items if long)" },
    { "type": "embed", "title": "Optional title", "description": "Description", "color": "#5865F2", "fields": [{ "name": "Field", "value": "Value", "inline": true }] }
  ],
  "ref": [
    { "label": "Source label", "url": "https://..." }
  ],
  "actions": [
    { "type": "tool_button", "label": "Play Song Title", "emoji": "🎵", "style": "success", "tool": "play_music", "args": { "query": "Artist - Song Title" } },
    { "type": "link_button", "label": "Open link", "url": "https://..." }
  ],
  "files": [
    { "filename": "example.html", "content": "<!doctype html>...", "description": "File description" }
  ],
  "remember": [
    { "key": "keyword_or_uid", "value": "Concise durable fact to remember", "category": "fact", "importance": 3 }
  ]
}
Strict JSON Rules:
- \`reply\` is REQUIRED with at least 1 block.
- When recommending songs and \`play_music\` is permitted, attach \`tool_button\` actions with \`"tool": "play_music"\` and \`"args": { "query": "Artist - Song Title" }\` (max 5 buttons) instead of \`link_button\`.
- Allowed \`tool_button\` tools: \`play_music\`, \`get_giftcode\`, \`get_xp_rank\`, \`get_leaderboard\`, \`get_bot_help\`.
- Leave unused arrays (\`ref\`, \`actions\`, \`files\`, \`remember\`) as \`[]\`.
- Output 100% strict RFC 8259 JSON: NO JavaScript string concatenation (\`" + "\`), NO trailing commas; use single quotes \`'...'\` or escaped \`\\"...\\"\` inside strings.
`.trim();
