import {
  ok,
  fail,
  type ActionContext,
  type ActionResult,
  type ToolSchema,
} from '../types';

export const getLeaderboardToolSchema: ToolSchema = {
  name: 'get_leaderboard',
  description: 'Xem bảng xếp hạng Top 10 XP của server theo toàn thời gian, tháng hoặc năm.',
  parameters: {
    type: 'object',
    properties: {
      type: {
        type: 'string',
        enum: ['all', 'month', 'year'],
        description: 'Khoảng thời gian xếp hạng: all (toàn thời gian), month (tháng), year (năm).',
      },
    },
  },
};

export type LeaderboardType = 'all' | 'month' | 'year';

export interface LeaderboardEntry {
  position: number;
  userId?: string;
  username: string;
  xp: number;
  level: number | null;
  avatarUrl?: string;
}

export async function getLeaderboardAction(
  ctx: ActionContext,
  args: { type?: LeaderboardType },
): Promise<ActionResult<LeaderboardEntry[]>> {
  const prisma = ctx.deps?.prisma;
  if (!prisma) return fail('Hệ thống chưa sẵn sàng.');

  const type = args.type || 'all';
  const guildId = ctx.guild.id;

  let entries: LeaderboardEntry[] = [];
  if (type === 'month' || type === 'year') {
    const now = new Date();
    const period =
      type === 'month'
        ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
        : `${now.getFullYear()}`;
    const logs = await prisma.client.guildMemberXp.findMany({
      where: { guildId, period },
      orderBy: { xp: 'desc' },
      take: 10,
      include: { user: true },
    });
    entries = logs.map((log: any, i: number) => ({
      position: i + 1,
      userId: log.user.id,
      username: log.user.username,
      xp: log.xp,
      level: null,
    }));
  } else {
    const top = await prisma.client.guildMember.findMany({
      where: { guildId, xp: { gt: 0 } },
      orderBy: { xp: 'desc' },
      take: 10,
      include: { user: true },
    });
    entries = top.map((m: any, i: number) => ({
      position: i + 1,
      userId: m.user.id,
      username: m.user.username,
      xp: m.xp,
      level: m.level,
    }));
  }

  if (entries.length === 0) return ok('Chưa có ai trong bảng xếp hạng.', []);

  const summary = entries
    .map((e) => `#${e.position} ${e.username} — ${e.xp} XP`)
    .join('\n');
  return ok(summary, entries);
}
