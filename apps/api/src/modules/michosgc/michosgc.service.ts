import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { GlobalSettingsService } from '../settings/global-settings.service';
import { GuildSettingsService } from '../settings/guild-settings.service';
import { PrismaService } from '../prisma/prisma.service';
import { GiftcodeCrawlerService } from '../giftcode-crawler/giftcode-crawler.service';
import { Client } from 'discord.js';
import { createHash } from 'crypto';
import { HOYOVERSE_GAME_IDS } from 'shared/src/types/settings.types';
import {
  notifyGuildsForGiftcode,
  getActiveGiftcodeGameIds,
  giftcodeGameLabel,
  HOYOVERSE_REDEEM_LINKS,
  type GiftcodeEntry,
} from '../giftcode/giftcode-notify';

interface HoyoApiResponse {
  codes: Array<{
    id: number;
    code: string;
    status: string;
    game: string;
    rewards: string;
  }>;
  game: string;
}

/**
 * Unified global Giftcode Scheduler.
 * Runs ONE single cronjob for the entire bot (NOT per-guild):
 * collects all active games enabled by at least one guild, fetches each game
 * once (HoYoverse API or web crawler), broadcasts new codes to all subscribed
 * guilds in batch, and persists crawl logs for admin debugging.
 */
@Injectable()
export class MichosgcService implements OnModuleInit {
  private readonly logger = new Logger(MichosgcService.name);
  private discordClient: Client | null = null;
  private lastRun = 0;
  private isRunning = false;

  constructor(
    private globalSettings: GlobalSettingsService,
    private guildSettings: GuildSettingsService,
    private prisma: PrismaService,
    private giftcodeCrawler: GiftcodeCrawlerService,
  ) {}

  onModuleInit() {
    setTimeout(() => void this.handleCron(true), 5000);
  }

  setClient(client: Client) {
    this.discordClient = client;
    this.giftcodeCrawler.setClient(client);
    setTimeout(() => void this.handleCron(true), 3000);
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleCron(force = false) {
    if (!this.discordClient || !this.prisma.isConnected || this.isRunning) {
      return;
    }

    const settings = this.globalSettings.get();
    let minutes = settings.michosgc?.cronInterval || 15;
    if (minutes < 5) minutes = 5;

    const now = Date.now();
    if (!force && now - this.lastRun < minutes * 60 * 1000) {
      return;
    }

    this.lastRun = now;
    this.isRunning = true;
    try {
      await this.checkAllActiveGames();
    } finally {
      this.isRunning = false;
    }
  }

  /** Unified batch crawl for all games enabled by at least one guild. */
  async checkAllActiveGames() {
    if (!this.discordClient) return;

    const activeGameIds = getActiveGiftcodeGameIds(this.guildSettings);
    if (activeGameIds.size === 0) return;

    const hoyoGames = HOYOVERSE_GAME_IDS.filter((id) => activeGameIds.has(id));
    const crawlGames = this.giftcodeCrawler
      .getSupportedGameIds()
      .filter((id) => activeGameIds.has(id));

    for (const game of hoyoGames) {
      await this.checkHoyoverseGame(game, { forceNotify: false });
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }

    for (const game of crawlGames) {
      try {
        await this.giftcodeCrawler.crawlGameNow(game, { notify: false });
      } catch (err) {
        this.logger.error(`Unified crawler failed for ${game}:`, err);
      }
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }
  }

  /** On-demand single-game crawl for admin debug UI (supports both HoYoverse & web-crawled games). */
  async checkGameNow(gameId: string) {
    if (HOYOVERSE_GAME_IDS.includes(gameId)) {
      return this.checkHoyoverseGame(gameId, { forceNotify: false });
    }
    const res = await this.giftcodeCrawler.crawlGameNow(gameId, {
      notify: false,
    });
    if (!res) {
      return {
        gameId,
        status: 'error',
        totalCodesFound: 0,
        newCodesCount: 0,
        notifiedGuildCount: 0,
        durationMs: 0,
      };
    }
    return {
      gameId: res.gameId,
      status: res.status,
      totalCodesFound: res.entries.length,
      newCodesCount: res.newEntries.length,
      notifiedGuildCount: res.notifiedGuildCount,
      durationMs: res.durationMs,
    };
  }

  async getCrawlLogs(gameId?: string, limit = 50) {
    if (!this.prisma.isConnected) return [];
    const safeLimit = Math.min(200, Math.max(1, limit || 50));
    return this.prisma.giftcodeCrawlLog.findMany({
      where: gameId && gameId !== 'all' ? { gameId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });
  }

  private async checkHoyoverseGame(
    game: string,
    opts: { forceNotify?: boolean } = {},
  ) {
    const startedAt = Date.now();
    const sourceUrl = `https://hoyo-codes.seria.moe/codes?game=${game}`;

    try {
      const response = await fetch(sourceUrl);
      if (!response.ok) {
        const durationMs = Date.now() - startedAt;
        const errMsg = `HTTP ${response.status} ${response.statusText}`;
        await this.recordLog({
          gameId: game,
          sourceUrl,
          status: 'error',
          totalCodesFound: 0,
          newCodesCount: 0,
          notifiedGuildCount: 0,
          durationMs,
          errorMessage: errMsg,
        });
        return {
          gameId: game,
          status: 'error',
          totalCodesFound: 0,
          newCodesCount: 0,
          notifiedGuildCount: 0,
          durationMs,
        };
      }

      const data = (await response.json()) as HoyoApiResponse;
      if (!data || !data.codes || data.codes.length === 0) {
        const durationMs = Date.now() - startedAt;
        await this.recordLog({
          gameId: game,
          sourceUrl,
          status: 'empty',
          totalCodesFound: 0,
          newCodesCount: 0,
          notifiedGuildCount: 0,
          durationMs,
        });
        return {
          gameId: game,
          status: 'empty',
          totalCodesFound: 0,
          newCodesCount: 0,
          notifiedGuildCount: 0,
          durationMs,
        };
      }

      const fetchedCodes = data.codes.map((c) => c.code);
      const payload = fetchedCodes.slice().sort().join(',');
      const currentHash = createHash('md5').update(payload).digest('hex');

      const dbCache = await this.prisma.giftcodeCache.findUnique({
        where: { game },
      });

      const unchanged = dbCache?.hash === currentHash;
      const known = dbCache ? (dbCache.codes as string[]) : [];
      const newCodes = data.codes.filter((c) => !known.includes(c.code));
      const newEntries: GiftcodeEntry[] = newCodes.map((c) => ({
        code: c.code,
        rewards: c.rewards || undefined,
        link: HOYOVERSE_REDEEM_LINKS[game]?.(c.code),
      }));

      let notifiedGuildCount = 0;

      if (this.discordClient && !unchanged && dbCache && newEntries.length > 0) {
        this.logger.log(`Found ${newEntries.length} new code(s) for ${game}`);
        notifiedGuildCount = await notifyGuildsForGiftcode(
          this.discordClient,
          this.guildSettings,
          game,
          giftcodeGameLabel(game),
          newEntries,
          { currentHash, force: opts.forceNotify },
        );
      }

      if (!unchanged) {
        await this.prisma.giftcodeCache.upsert({
          where: { game },
          update: { hash: currentHash, codes: fetchedCodes },
          create: { game, hash: currentHash, codes: fetchedCodes },
        });
      }

      const durationMs = Date.now() - startedAt;
      const status = newEntries.length > 0 ? 'success' : 'no_change';
      await this.recordLog({
        gameId: game,
        sourceUrl,
        status,
        totalCodesFound: fetchedCodes.length,
        newCodesCount: newEntries.length,
        newCodes: newEntries.length > 0 ? newEntries : undefined,
        notifiedGuildCount,
        durationMs,
      });

      return {
        gameId: game,
        status,
        totalCodesFound: fetchedCodes.length,
        newCodesCount: newEntries.length,
        notifiedGuildCount,
        durationMs,
      };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      this.logger.error(`Error fetching codes for ${game}:`, err);
      await this.recordLog({
        gameId: game,
        sourceUrl,
        status: 'error',
        totalCodesFound: 0,
        newCodesCount: 0,
        notifiedGuildCount: 0,
        durationMs,
        errorMessage: String(err),
      });
      return {
        gameId: game,
        status: 'error',
        totalCodesFound: 0,
        newCodesCount: 0,
        notifiedGuildCount: 0,
        durationMs,
      };
    }
  }

  private async recordLog(data: {
    gameId: string;
    sourceUrl?: string;
    status: string;
    totalCodesFound: number;
    newCodesCount: number;
    newCodes?: GiftcodeEntry[];
    notifiedGuildCount: number;
    durationMs: number;
    errorMessage?: string;
  }) {
    if (!this.prisma.isConnected) return;
    try {
      await this.prisma.giftcodeCrawlLog.create({
        data: {
          gameId: data.gameId,
          source: 'hoyoverse_api',
          sourceUrl: data.sourceUrl ?? null,
          status: data.status,
          totalCodesFound: data.totalCodesFound,
          newCodesCount: data.newCodesCount,
          newCodes: (data.newCodes as any) ?? undefined,
          notifiedGuildCount: data.notifiedGuildCount,
          durationMs: data.durationMs,
          errorMessage: data.errorMessage ?? null,
        },
      });
    } catch (err) {
      this.logger.debug(`Failed to write hoyoverse crawl log: ${String(err)}`);
    }
  }
}
