import {
  CHATBOT_TOOLS,
  resolveToolPermission,
} from 'shared/src/types/settings.types';
import { ok, type ActionResult } from '../../actions/types';
import type { LlmTool } from '../llm/llm.types';
import { BaseAiTool, type TrustedToolContext } from './base-ai-tool';

/**
 * Allows the AI to accurately explain what the bot can do in this guild,
 * including enabled features, prefix commands, and the exact AI tools the
 * current sender is permitted to invoke.
 */
export class BotHelpTool extends BaseAiTool<Record<string, never>, string[]> {
  readonly id = 'get_bot_help';
  readonly risky = false;

  readonly schema: LlmTool = {
    name: 'get_bot_help',
    description:
      'Lấy danh sách đầy đủ các tính năng của bot trong server này, các lệnh chính và danh sách công cụ AI mà người dùng hiện tại được phép sử dụng. Gọi hàm này khi người dùng hỏi "bạn làm được gì?", "có những tính năng/lệnh nào?", "help"...',
    parameters: {
      type: 'object',
      properties: {},
    },
  };

  protected parseArgs(): Record<string, never> {
    return {};
  }

  protected async execute(
    _args: Record<string, never>,
    ctx: TrustedToolContext,
  ): Promise<ActionResult<string[]>> {
    const { settings } = ctx;
    const prefix = settings.prefix || 'f!';

    // Determine which tools the current sender can actually use
    const usableTools = CHATBOT_TOOLS.filter((tool) => {
      const perm = resolveToolPermission(settings.chatbot, tool.id);
      if (perm.mode === 'off') return false;
      if (perm.mode === 'everyone') return true;
      if (perm.mode === 'admin') return ctx.senderIsAdmin;
      if (perm.mode === 'role') {
        return (
          ctx.senderIsAdmin ||
          (Boolean(perm.roleId) && ctx.senderRoleIds.has(perm.roleId!))
        );
      }
      return false;
    });

    const featureLines: string[] = [];
    if (settings.music?.enabled !== false && settings.features?.music !== false) {
      featureLines.push(`🎵 **Nhạc**: \`/play\`, \`/skip\`, \`/pause\`, \`/stop\`, \`/np\`, \`/lyrics\``);
    }
    if (settings.features?.xpTracking) {
      featureLines.push(`🏆 **XP & Cấp độ**: \`/rank\`, \`/leaderboard\``);
    }
    if (settings.giftcode?.enabled) {
      featureLines.push(`🎁 **Giftcode Game**: \`/giftcode\`, \`/giftcode_other\``);
    }
    if (settings.features?.dailyLeetCode || settings.features?.leetcodeContest) {
      featureLines.push(`💻 **Coding / LeetCode**: \`/random_leetcode\``);
    }
    if (settings.features?.meetingTracking) {
      featureLines.push(`📋 **Điểm danh Meeting**: \`/start-tracking\`, \`/end-tracking\``);
    }
    featureLines.push(
      `🛠️ **Tiện ích**: \`/help\`, \`/userinfo\`, \`/guildinfo\`, \`/avatar\`, \`/remind\`, \`/qr\`, \`/confess\``,
    );

    const toolLines = usableTools.map(
      (t) => `- **${t.label}** (\`${t.id}\`): ${t.description}`,
    );

    const summary = [
      `Server: **${ctx.guild.name}** | Prefix: \`${prefix}\` (hỗ trợ cả Slash Command \`/\` và @tag AI)`,
      '',
      '### Tính năng chính đang bật:',
      ...featureLines,
      '',
      `### Công cụ AI bạn được phép dùng (${usableTools.length}):`,
      ...(toolLines.length > 0
        ? toolLines
        : ['- Hiện chưa có công cụ nào được bật cho bạn.']),
    ].join('\n');

    return ok(
      summary,
      usableTools.map((t) => t.id),
    );
  }
}
