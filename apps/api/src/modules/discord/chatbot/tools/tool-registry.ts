import {
  getGiftcodeAction,
  crawlGiftcodeAction,
  guildInfoAction,
  listMembersAction,
  memberInfoAction,
  playMusicAction,
  renameVoiceChannelAction,
  setVoiceBitrateAction,
  skipMusicAction,
  pauseMusicAction,
  resumeMusicAction,
  stopMusicAction,
  nowPlayingAction,
  getChatHistoryAction,
  searchMemoryAction,
  getVoiceMembersAction,
  moveVoiceMembersAction,
  changeNicknameAction,
  getUserActivityAction,
  readWebpageAction,
  getRankAction,
  getLeaderboardAction,
  giftcodeToolSchema,
  crawlGiftcodeToolSchema,
  guildInfoToolSchema,
  listMembersToolSchema,
  memberInfoToolSchema,
  playMusicToolSchema,
  renameVoiceChannelToolSchema,
  setVoiceBitrateToolSchema,
  skipMusicToolSchema,
  pauseMusicToolSchema,
  resumeMusicToolSchema,
  stopMusicToolSchema,
  nowPlayingToolSchema,
  getChatHistoryToolSchema,
  searchMemoryToolSchema,
  getVoiceMembersToolSchema,
  moveVoiceMembersToolSchema,
  changeNicknameToolSchema,
  getUserActivityToolSchema,
  readWebpageToolSchema,
  getRankToolSchema,
  getLeaderboardToolSchema,
  contextFromMessage,
  type ActionContext,
  type ActionResult,
  type LeaderboardType,
  type ToolSchema,
} from '../../actions';
import type { LlmTool } from '../llm/llm.types';
import { BaseAiTool, type TrustedToolContext } from './base-ai-tool';
import { CreateFileTool } from './create-file.tool';
import { BotHelpTool } from './help.tool';
import { WebSearchTool } from './web-search.tool';
import { DrawSvgTool } from './draw-svg.tool';
import { GenerateImageTool } from './generate-image.tool';
import { GenerateChiptuneTool } from './generate-chiptune.tool';
import { CreateZipTool } from './create-zip.tool';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

type GuildActionFn<TArgs, TResult> = (
  ctx: ActionContext,
  args: TArgs,
) => ActionResult<TResult> | Promise<ActionResult<TResult>>;

type PlainActionFn<TArgs, TResult> = (
  args: TArgs,
) => ActionResult<TResult> | Promise<ActionResult<TResult>>;

/**
 * Class-based adapter wrapping a guild Action into a `BaseAiTool` with hard-injected
 * `TrustedToolContext` and RBAC enforcement.
 */
class ActionBackedAiTool<TArgs, TResult = unknown> extends BaseAiTool<
  TArgs,
  TResult
> {
  readonly id: string;
  readonly schema: LlmTool;
  readonly risky: boolean;
  readonly isHeavy: boolean;

  constructor(
    schema: ToolSchema,
    private readonly action: GuildActionFn<TArgs, TResult>,
    private readonly mapArgs: (
      raw: Record<string, unknown>,
      ctx: TrustedToolContext,
    ) => TArgs,
    options?: { risky?: boolean; isHeavy?: boolean },
  ) {
    super();
    this.id = schema.name;
    this.schema = schema;
    this.risky = options?.risky ?? false;
    this.isHeavy = options?.isHeavy ?? false;
  }

  protected parseArgs(raw: Record<string, unknown>): TArgs {
    return raw as unknown as TArgs;
  }

  protected async execute(
    raw: TArgs,
    ctx: TrustedToolContext,
  ): Promise<ActionResult<TResult>> {
    const args = this.mapArgs(raw as unknown as Record<string, unknown>, ctx);
    const actionCtx = contextFromMessage(ctx.message, ctx.deps);
    if (!actionCtx) {
      return { ok: false, message: 'Chỉ dùng được trong server.' };
    }
    return await Promise.resolve(this.action(actionCtx, args));
  }
}

/** Class-based adapter for context-free actions (e.g. getGiftcodeAction, readWebpageAction). */
class PlainActionAiTool<TArgs, TResult = unknown> extends BaseAiTool<
  TArgs,
  TResult
> {
  readonly id: string;
  readonly schema: LlmTool;
  readonly risky = false;
  readonly isHeavy: boolean;

  constructor(
    schema: ToolSchema,
    private readonly action: PlainActionFn<TArgs, TResult>,
    private readonly mapArgs: (raw: Record<string, unknown>) => TArgs,
    options?: { isHeavy?: boolean },
  ) {
    super();
    this.id = schema.name;
    this.schema = schema;
    this.isHeavy = options?.isHeavy ?? false;
  }

  protected parseArgs(raw: Record<string, unknown>): TArgs {
    return this.mapArgs(raw);
  }

  protected async execute(args: TArgs): Promise<ActionResult<TResult>> {
    return await Promise.resolve(this.action(args));
  }
}

/**
 * Central registry of all class-based AI tools.
 * Provides Layer-1 permission filtering (only exposes schemas the sender can run).
 */
export class AiToolRegistry {
  private readonly tools = new Map<string, BaseAiTool<any, any>>();

  constructor(instances: BaseAiTool<any, any>[]) {
    for (const tool of instances) {
      this.tools.set(tool.id, tool);
    }
  }

  get(id: string): BaseAiTool<any, any> | undefined {
    return this.tools.get(id);
  }

  /** Layer-1 RBAC: returns only the LLM schemas that `ctx.sender` is permitted to invoke. */
  getPermittedSchemas(ctx: TrustedToolContext): LlmTool[] {
    const allowed: LlmTool[] = [];
    for (const tool of this.tools.values()) {
      if (tool.canExecute(ctx).allowed) {
        allowed.push(tool.schema);
      }
    }
    return allowed;
  }

  listAllIds(): string[] {
    return [...this.tools.keys()];
  }
}

let _registry: AiToolRegistry | null = null;

export function getAiToolRegistry(): AiToolRegistry {
  if (_registry) return _registry;

  _registry = new AiToolRegistry([
    new BotHelpTool(),
    new CreateFileTool(),
    new CreateZipTool(),
    new GenerateImageTool(),
    new DrawSvgTool(),
    new GenerateChiptuneTool(),
    new WebSearchTool(),
    new PlainActionAiTool(giftcodeToolSchema, getGiftcodeAction, (a) => ({
      game: str(a.game),
    })),
    new ActionBackedAiTool(
      crawlGiftcodeToolSchema,
      crawlGiftcodeAction,
      (a) => ({ game: str(a.game) }),
      { isHeavy: true },
    ),
    new ActionBackedAiTool(
      getChatHistoryToolSchema,
      getChatHistoryAction,
      (a) => ({
        limit: a.limit != null ? Number(a.limit) : undefined,
        channel_id: a.channel_id != null ? str(a.channel_id) : undefined,
      }),
    ),
    new ActionBackedAiTool(searchMemoryToolSchema, searchMemoryAction, (a) => ({
      query: str(a.query),
    })),
    new PlainActionAiTool(
      readWebpageToolSchema,
      readWebpageAction,
      (a) => ({ url: str(a.url) }),
      { isHeavy: true },
    ),
    new ActionBackedAiTool(
      getVoiceMembersToolSchema,
      getVoiceMembersAction,
      (a) => ({
        channel_id: a.channel_id != null ? str(a.channel_id) : undefined,
      }),
    ),
    new ActionBackedAiTool(
      moveVoiceMembersToolSchema,
      moveVoiceMembersAction,
      (a) => ({
        target_channel_id: str(a.target_channel_id),
        member_ids: a.member_ids != null ? str(a.member_ids) : undefined,
      }),
      { risky: true },
    ),
    new ActionBackedAiTool(
      changeNicknameToolSchema,
      changeNicknameAction,
      (a) => ({
        user_id: str(a.user_id),
        nickname: a.nickname != null ? str(a.nickname) : undefined,
      }),
      { risky: true },
    ),
    new ActionBackedAiTool(
      getUserActivityToolSchema,
      getUserActivityAction,
      (a) => ({ user_id: str(a.user_id) }),
    ),
    new ActionBackedAiTool(guildInfoToolSchema, guildInfoAction, () => undefined),
    new ActionBackedAiTool(listMembersToolSchema, listMembersAction, (a) => ({
      limit: Number(a.limit),
    })),
    new ActionBackedAiTool(memberInfoToolSchema, memberInfoAction, (a) => ({
      query: str(a.query),
    })),
    new ActionBackedAiTool(playMusicToolSchema, playMusicAction, (a) => ({
      query: str(a.query),
    })),
    new ActionBackedAiTool(
      renameVoiceChannelToolSchema,
      renameVoiceChannelAction,
      (a) => ({ name: str(a.name) }),
      { risky: true },
    ),
    new ActionBackedAiTool(
      setVoiceBitrateToolSchema,
      setVoiceBitrateAction,
      (a) => ({
        bitrate: a.bitrate != null ? Number(a.bitrate) : undefined,
        region: typeof a.region === 'string' ? a.region : undefined,
      }),
      { risky: true },
    ),
    new ActionBackedAiTool(skipMusicToolSchema, skipMusicAction, (a) => ({
      count: a.count != null ? Number(a.count) : undefined,
    })),
    new ActionBackedAiTool(pauseMusicToolSchema, pauseMusicAction, () => undefined),
    new ActionBackedAiTool(
      resumeMusicToolSchema,
      resumeMusicAction,
      () => undefined,
    ),
    new ActionBackedAiTool(stopMusicToolSchema, stopMusicAction, () => undefined),
    new ActionBackedAiTool(nowPlayingToolSchema, nowPlayingAction, () => undefined),
    new ActionBackedAiTool(getRankToolSchema, getRankAction, (a, ctx) => ({
      // Default to trusted sender if LLM omits user_id
      discordId: str(a.user_id) || ctx.senderId,
    })),
    new ActionBackedAiTool(
      getLeaderboardToolSchema,
      getLeaderboardAction,
      (a): { type?: LeaderboardType } => ({
        type:
          a.type === 'month' || a.type === 'year'
            ? (a.type as LeaderboardType)
            : 'all',
      }),
    ),
  ]);

  return _registry;
}
