import { Logger } from '@nestjs/common';
import type { AiToolCallTrace } from 'shared/src/types/ai-protocol.types';
import {
  llmChat,
  type LlmChatOptions,
  type LlmMessage,
  type LlmProvider,
  type LlmTool,
  type LlmToolCall,
} from './llm-client';
import type { TrustedToolContext } from './tools/base-ai-tool';
import type { AiToolRegistry } from './tools/tool-registry';
import { getHeavyTaskQueue } from './heavy-task.queue';

export interface ToolExecutionOptions {
  provider: LlmProvider;
  chatOptions: LlmChatOptions;
  maxRounds?: number;
  maxToolsPerRound?: number;
  perToolTimeoutMs?: number;
  /** Fired before running heavy tools so ChatbotService can send an immediate Quick Reply. */
  onHeavyTask?: (info: {
    toolIds: string[];
    queuePosition: number;
  }) => Promise<void> | void;
}

export interface ToolExecutionResult {
  finalText: string | null;
  traces: AiToolCallTrace[];
  roundsExecuted: number;
}

const DEFAULT_MAX_ROUNDS = 3;
const DEFAULT_MAX_TOOLS_PER_ROUND = 5;
const DEFAULT_TOOL_TIMEOUT_MS = 20_000;

/**
 * Multi-turn Function Calling Engine with an Ordered Sequential Execution Queue.
 *
 * - Supports up to `maxRounds` cycles (default 3, configurable in guild settings).
 * - Within each cycle, supports multiple tool calls including duplicate tool names
 *   with different arguments (e.g., creating multiple files or querying multiple games).
 * - Executes calls SEQUENTIALLY in exact requested order to prevent race conditions
 *   on shared Discord state (voice channel, queue, nicknames).
 * - Enforces runtime RBAC on every single call via `BaseAiTool.run(args, trustedCtx)`.
 */
export class ToolExecutionEngine {
  private readonly logger = new Logger(ToolExecutionEngine.name);

  constructor(private readonly registry: AiToolRegistry) {}

  async runConversation(
    messages: LlmMessage[],
    permittedTools: LlmTool[],
    trustedCtx: TrustedToolContext,
    opts: ToolExecutionOptions,
  ): Promise<ToolExecutionResult> {
    const maxRounds = Math.min(5, Math.max(1, opts.maxRounds ?? DEFAULT_MAX_ROUNDS));
    const maxToolsPerRound = Math.min(
      10,
      Math.max(1, opts.maxToolsPerRound ?? DEFAULT_MAX_TOOLS_PER_ROUND),
    );
    const timeoutMs = opts.perToolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;

    const traces: AiToolCallTrace[] = [];
    let finalText: string | null = null;
    let roundsExecuted = 0;

    // Allow `maxRounds` tool-calling rounds + 1 final synthesis turn if needed
    for (let round = 1; round <= maxRounds + 1; round++) {
      roundsExecuted = round;
      const toolsForTurn = round <= maxRounds ? permittedTools : [];

      const result = await llmChat(
        opts.provider,
        messages,
        toolsForTurn,
        opts.chatOptions,
      );

      this.logger.debug(
        `[${trustedCtx.guild.id}/${trustedCtx.message.channelId}] round=${round}/${maxRounds} ` +
          `textLen=${result.text?.length ?? 'null'} calls=${result.toolCalls.map((c) => c.name).join(',') || 'none'}`,
      );

      if (!result.toolCalls.length || round > maxRounds) {
        finalText = result.text;
        break;
      }

      messages.push({
        role: 'assistant',
        content: result.text ?? '',
        toolCalls: result.toolCalls,
      });

      // Ordered Sequential Queue (FIFO) for deterministic execution
      const queue = result.toolCalls.slice(0, maxToolsPerRound);
      const heavyToolIds = queue
        .filter((c) => this.registry.get(c.name)?.isHeavy)
        .map((c) => c.name);

      const runRoundQueue = async () => {
        let order = 0;
        for (const call of queue) {
          order++;
          const toolRef = this.registry.get(call.name);
          const effectiveTimeout = toolRef?.isHeavy
            ? Math.max(timeoutMs, 50_000)
            : timeoutMs;

          const { output, ok } = await this.executeSingleWithTimeout(
            call,
            trustedCtx,
            effectiveTimeout,
          );

          traces.push({
            round,
            order,
            name: call.name,
            ok,
            summary: output.slice(0, 200),
          });

          messages.push({
            role: 'tool',
            toolCallId: call.id,
            name: call.name,
            content: output,
          });
        }
      };

      if (heavyToolIds.length > 0) {
        // Trigger immediate Quick Reply before waiting/executing heavy tasks
        if (opts.onHeavyTask) {
          await Promise.resolve(
            opts.onHeavyTask({ toolIds: heavyToolIds, queuePosition: 0 }),
          ).catch(() => {});
        }

        await getHeavyTaskQueue().run(
          trustedCtx.guild.id,
          runRoundQueue,
          async (pos) => {
            if (opts.onHeavyTask) {
              await Promise.resolve(
                opts.onHeavyTask({ toolIds: heavyToolIds, queuePosition: pos }),
              ).catch(() => {});
            }
          },
        );
      } else {
        await runRoundQueue();
      }

      // If LLM requested more calls than maxToolsPerRound, return deterministic error for overflow
      if (result.toolCalls.length > maxToolsPerRound) {
        for (const skipped of result.toolCalls.slice(maxToolsPerRound)) {
          messages.push({
            role: 'tool',
            toolCallId: skipped.id,
            name: skipped.name,
            content: `Đã vượt quá giới hạn tối đa ${maxToolsPerRound} công cụ trong 1 chu kỳ.`,
          });
        }
      }
    }

    return { finalText, traces, roundsExecuted };
  }

  private async executeSingleWithTimeout(
    call: LlmToolCall,
    trustedCtx: TrustedToolContext,
    timeoutMs: number,
  ): Promise<{ ok: boolean; output: string }> {
    const tool = this.registry.get(call.name);
    if (!tool) {
      return {
        ok: false,
        output: `Công cụ \`${call.name}\` không tồn tại.`,
      };
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const res = await Promise.race([
        tool.run(call.args ?? {}, trustedCtx),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Tool ${call.name} timed out after ${timeoutMs}ms`)),
            timeoutMs,
          );
        }),
      ]);

      return {
        ok: res.ok,
        output: res.message || (res.ok ? 'Thành công.' : 'Thất bại.'),
      };
    } catch (err) {
      return {
        ok: false,
        output: `Lỗi khi chạy công cụ \`${call.name}\`: ${String(err)}`,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
