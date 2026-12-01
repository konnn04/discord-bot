import { Injectable, Logger } from '@nestjs/common';
import { EmbedBuilder, type Client } from 'discord.js';
import type { GuildSettingsService } from '../settings/guild-settings.service';

export type DebugLogCategory = 'error' | 'music' | 'ai' | 'system';
export type DebugLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface DebugLogEntry {
  id: string;
  timestamp: string;
  guildId: string | null;
  guildName?: string | null;
  category: DebugLogCategory;
  level: DebugLogLevel;
  title: string;
  message: string;
  data?: unknown;
}

export interface DebugLogFilter {
  guildId?: string | null;
  category?: DebugLogCategory | 'all';
  level?: DebugLogLevel | 'all';
  search?: string;
  limit?: number;
}

export interface GlobalDebugConfig {
  enabled: boolean;
  maxLogs: number;
}

/**
 * Lightweight in-memory ring-buffer Debug Logger.
 * - Zero DB overhead; evicts oldest entries automatically when `maxLogs` is reached.
 * - Categorized by `guildId` (or `null` for system/global logs) and `category`.
 * - Respects global & per-guild debug switches to avoid overhead when disabled.
 * - Optionally forwards `error` logs to a guild's configured Discord channel (rate-limited).
 */
@Injectable()
export class DebugLogService {
  private readonly logger = new Logger(DebugLogService.name);
  private logs: DebugLogEntry[] = [];
  private seq = 0;

  private globalEnabled = true;
  private maxLogs = 500;

  private discordClient: Client | null = null;
  private guildSettings: GuildSettingsService | null = null;

  // Rate limit Discord error channel alerts: guildId -> lastSentMs
  private readonly lastErrorAlertAt = new Map<string, number>();

  setClient(client: Client) {
    this.discordClient = client;
  }

  setGuildSettings(guildSettings: GuildSettingsService) {
    this.guildSettings = guildSettings;
  }

  getGlobalConfig(): GlobalDebugConfig {
    return {
      enabled: this.globalEnabled,
      maxLogs: this.maxLogs,
    };
  }

  updateGlobalConfig(partial: Partial<GlobalDebugConfig>): GlobalDebugConfig {
    if (typeof partial.enabled === 'boolean') {
      this.globalEnabled = partial.enabled;
    }
    if (typeof partial.maxLogs === 'number' && !Number.isNaN(partial.maxLogs)) {
      this.maxLogs = Math.min(5000, Math.max(50, Math.floor(partial.maxLogs)));
      if (this.logs.length > this.maxLogs) {
        this.logs = this.logs.slice(-this.maxLogs);
      }
    }
    return this.getGlobalConfig();
  }

  /** Fast O(1) gate so disabled guilds/categories incur virtually zero CPU/memory cost. */
  shouldCapture(
    guildId: string | null | undefined,
    category: DebugLogCategory,
    level: DebugLogLevel,
  ): boolean {
    if (!this.globalEnabled) return false;

    if (guildId && this.guildSettings) {
      const cfg = this.guildSettings.get(guildId)?.debug;
      // If guild explicitly disabled debug, still allow unhandled errors if sendErrorsToChannel is on
      if (cfg) {
        if (!cfg.enabled) {
          return level === 'error' && Boolean(cfg.sendErrorsToChannel);
        }
        if (category === 'music' && !cfg.logMusic) return false;
        if (category === 'ai' && !cfg.logAi) return false;
        if (category === 'error' && !cfg.logErrors) return false;
        if (category === 'system' && !cfg.logSystem) return false;
        return true;
      }
    }

    // For system/global logs (or guilds without explicit config): always capture errors & warnings
    return level === 'error' || level === 'warn' || !guildId;
  }

  capture(input: {
    guildId?: string | null;
    guildName?: string | null;
    category: DebugLogCategory;
    level: DebugLogLevel;
    title: string;
    message: string;
    data?: unknown;
  }): void {
    const guildId = input.guildId ?? null;
    if (!this.shouldCapture(guildId, input.category, input.level)) {
      return;
    }

    const guildName =
      input.guildName ??
      (guildId
        ? this.discordClient?.guilds.cache.get(guildId)?.name ?? null
        : null);

    const entry: DebugLogEntry = {
      id: `${Date.now()}-${++this.seq}`,
      timestamp: new Date().toISOString(),
      guildId,
      guildName,
      category: input.category,
      level: input.level,
      title: input.title.slice(0, 200),
      message: input.message.slice(0, 2000),
      data: input.data,
    };

    this.logs.push(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs.shift();
    }

    if (input.level === 'error' && guildId) {
      void this.maybeSendErrorToDiscordChannel(guildId, entry);
    }
  }

  query(filter: DebugLogFilter = {}): {
    items: DebugLogEntry[];
    totalInBuffer: number;
    config: GlobalDebugConfig;
  } {
    const limit = Math.min(500, Math.max(1, filter.limit ?? 100));
    const searchLower = filter.search?.trim().toLowerCase();

    const matched: DebugLogEntry[] = [];
    for (let i = this.logs.length - 1; i >= 0; i--) {
      const log = this.logs[i];

      if (filter.guildId === '__global__') {
        if (log.guildId !== null) continue;
      } else if (filter.guildId && filter.guildId !== 'all') {
        if (log.guildId !== filter.guildId) continue;
      }

      if (filter.category && filter.category !== 'all') {
        if (log.category !== filter.category) continue;
      }

      if (filter.level && filter.level !== 'all') {
        if (log.level !== filter.level) continue;
      }

      if (searchLower) {
        const hay = `${log.title} ${log.message} ${log.guildName ?? ''}`.toLowerCase();
        if (!hay.includes(searchLower)) continue;
      }

      matched.push(log);
      if (matched.length >= limit) break;
    }

    return {
      items: matched,
      totalInBuffer: this.logs.length,
      config: this.getGlobalConfig(),
    };
  }

  clear(guildId?: string): number {
    const before = this.logs.length;
    if (!guildId || guildId === 'all') {
      this.logs = [];
      return before;
    }
    this.logs = this.logs.filter((l) => l.guildId !== guildId);
    return before - this.logs.length;
  }

  private async maybeSendErrorToDiscordChannel(
    guildId: string,
    entry: DebugLogEntry,
  ): Promise<void> {
    if (!this.discordClient || !this.guildSettings) return;
    const cfg = this.guildSettings.get(guildId)?.debug;
    if (!cfg?.sendErrorsToChannel || !cfg.errorChannelId) return;

    const now = Date.now();
    const last = this.lastErrorAlertAt.get(guildId) ?? 0;
    if (now - last < 5000) return; // 5s rate-limit per guild
    this.lastErrorAlertAt.set(guildId, now);

    try {
      const channel = await this.discordClient.channels.fetch(cfg.errorChannelId);
      if (!channel || !channel.isTextBased() || !('send' in channel)) return;

      const embed = new EmbedBuilder()
        .setColor(0xef4444)
        .setTitle(`🐞 [Debug Error] ${entry.title}`.slice(0, 256))
        .setDescription(`\`\`\`\n${entry.message.slice(0, 1800)}\n\`\`\``)
        .addFields(
          { name: 'Category', value: entry.category, inline: true },
          { name: 'Log ID', value: entry.id, inline: true },
        )
        .setTimestamp(new Date(entry.timestamp));

      await (channel as any).send({ embeds: [embed] });
    } catch (err) {
      this.logger.debug(`Failed to forward error log to Discord channel: ${String(err)}`);
    }
  }
}

let _debugInstance: DebugLogService | null = null;

export function getDebugLogService(): DebugLogService {
  if (!_debugInstance) {
    _debugInstance = new DebugLogService();
  }
  return _debugInstance;
}
