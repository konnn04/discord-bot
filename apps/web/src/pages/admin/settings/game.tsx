import { useState, useEffect, useCallback } from "react";
import { useOutletContext } from "react-router-dom";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  GuildChannelSelect,
  GuildRoleSelect,
} from "@/components/shared/guild-selects";
import { FloatingSaveBar } from "@/components/shared/floating-save-bar";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import { useSettingsDraft } from "@/hooks/use-settings-draft";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import {
  GIFTCODE_GAMES,
  HOYOVERSE_GAME_IDS,
  type GuildSettings,
} from "shared/src/types/settings.types";
import {
  Gift,
  RefreshCw,
  ScrollText,
  Play,
  CheckCircle2,
  AlertCircle,
  MinusCircle,
  Loader2,
} from "lucide-react";

type Ctx = {
  data: GuildSettings;
  setData: (d: GuildSettings) => void;
  guildId: string;
};

interface CrawlLogItem {
  id: string;
  gameId: string;
  source: string;
  sourceUrl?: string | null;
  status: string;
  totalCodesFound: number;
  newCodesCount: number;
  newCodes?: Array<{ code: string; rewards?: string }> | null;
  notifiedGuildCount: number;
  durationMs: number;
  errorMessage?: string | null;
  createdAt: string;
}

const HOYOVERSE_GAMES = GIFTCODE_GAMES.filter((g) =>
  HOYOVERSE_GAME_IDS.includes(g.id),
);
const CRAWL_GAMES = GIFTCODE_GAMES.filter(
  (g) => !HOYOVERSE_GAME_IDS.includes(g.id),
);

const DEFAULT_GIFTCODE: GuildSettings["giftcode"] = {
  enabled: false,
  channelId: null,
  mode: "common",
  roleCommon: null,
  roles: {},
  games: [],
};

export function GameSettings() {
  const { data, setData, guildId } = useOutletContext<Ctx>();

  const {
    draft: giftcode,
    setDraft,
    isDirty,
    isSaving,
    save,
    discard,
  } = useSettingsDraft<GuildSettings["giftcode"]>({
    value: data.giftcode ?? DEFAULT_GIFTCODE,
    onSave: async (next) => {
      await api.put(API_ROUTES.GUILD_SETTINGS(guildId), { giftcode: next });
      setData({ ...data, giftcode: next });
      toast.success("Đã lưu cài đặt Giftcode!");
    },
  });

  // Crawl logs state
  const [logs, setLogs] = useState<CrawlLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logFilterGame, setLogFilterGame] = useState<string>("all");
  const [crawlingGame, setCrawlingGame] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!guildId) return;
    setLogsLoading(true);
    try {
      const res = await api.get<CrawlLogItem[]>(
        API_ROUTES.GUILD_GIFTCODE_LOGS(guildId, logFilterGame, 40),
      );
      setLogs(Array.isArray(res) ? res : []);
    } catch {
      setLogs([]);
    } finally {
      setLogsLoading(false);
    }
  }, [guildId, logFilterGame]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleCrawlNow = async (gameId: string) => {
    setCrawlingGame(gameId);
    try {
      const res = await api.post<{
        totalCodesFound: number;
        newCodesCount: number;
        status: string;
      }>(API_ROUTES.GUILD_GIFTCODE_CRAWL_NOW(guildId), { gameId });
      toast.success(
        `Đã cào ${gameId}: tìm thấy ${res?.totalCodesFound ?? 0} mã (${res?.newCodesCount ?? 0} mã mới).`,
      );
      void loadLogs();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cào giftcode thất bại");
    } finally {
      setCrawlingGame(null);
    }
  };

  const update = (patch: Partial<GuildSettings["giftcode"]>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  const handleSave = async () => {
    try {
      await save();
    } catch {
      toast.error("Lưu cài đặt thất bại!");
    }
  };
  const handleDiscard = () => {
    discard();
    toast.info("Đã khôi phục cài đặt trước đó");
  };
  const blocker = useUnsavedChangesGuard(isDirty);

  const toggleGame = (id: string, on: boolean) => {
    const set = new Set(giftcode.games);
    if (on) set.add(id);
    else set.delete(id);
    update({ games: [...set] });
  };

  const gameRow = (game: { id: string; label: string }) => {
    const on = giftcode.games.includes(game.id);
    return (
      <div
        key={game.id}
        className="flex items-center justify-between gap-3 rounded-lg border p-3"
      >
        <span className="min-w-0 flex-1 truncate font-medium">
          {game.label}
        </span>
        {giftcode.mode === "perGame" && on && (
          <div className="w-52 shrink-0">
            <GuildRoleSelect
              guildId={guildId}
              value={giftcode.roles[game.id] ?? null}
              placeholder="Role riêng..."
              onChange={(roleId) =>
                update({ roles: { ...giftcode.roles, [game.id]: roleId } })
              }
            />
          </div>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={crawlingGame === game.id}
          onClick={() => void handleCrawlNow(game.id)}
          title="Cào ngay để kiểm tra"
          className="gap-1 text-xs"
        >
          {crawlingGame === game.id ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          Cào thử
        </Button>
        <Switch checked={on} onCheckedChange={(v) => toggleGame(game.id, v)} />
      </div>
    );
  };

  const statusBadge = (status: string) => {
    if (status === "success") {
      return (
        <Badge
          variant="outline"
          className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
        >
          <CheckCircle2 className="h-3 w-3" /> Có mã mới
        </Badge>
      );
    }
    if (status === "no_change") {
      return (
        <Badge variant="secondary" className="gap-1">
          <MinusCircle className="h-3 w-3" /> Không đổi
        </Badge>
      );
    }
    return (
      <Badge variant="destructive" className="gap-1">
        <AlertCircle className="h-3 w-3" /> {status === "empty" ? "Trống" : "Lỗi"}
      </Badge>
    );
  };

  return (
    <div className="space-y-6 pb-32">
      {/* Giftcode Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-primary" />
            Giftcode Game Tự Động
          </CardTitle>
          <CardDescription>
            Hệ thống sử dụng 1 cronjob cào chung cho toàn bộ bot và gửi hàng loạt
            tới tất cả server đã bật. Chọn kênh, chế độ tag role và các game bạn muốn nhận.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between rounded-xl border bg-muted/20 p-4">
            <div className="space-y-0.5">
              <Label className="text-base font-semibold">
                Bật thông báo giftcode tự động
              </Label>
              <p className="text-xs text-muted-foreground">
                Gửi giftcode mới vào kênh đã chọn ngay khi có mã mới.
              </p>
            </div>
            <Switch
              checked={giftcode.enabled}
              onCheckedChange={(enabled) => update({ enabled })}
            />
          </div>

          {giftcode.enabled && (
            <>
              <div className="space-y-2">
                <Label>Kênh thông báo</Label>
                <GuildChannelSelect
                  guildId={guildId}
                  value={giftcode.channelId}
                  onChange={(channelId) => update({ channelId })}
                />
              </div>

              <div className="space-y-2">
                <Label>Chế độ tag role</Label>
                <Tabs
                  value={giftcode.mode}
                  onValueChange={(v) =>
                    update({ mode: v as "common" | "perGame" })
                  }
                >
                  <TabsList>
                    <TabsTrigger value="common">Role chung</TabsTrigger>
                    <TabsTrigger value="perGame">
                      Role riêng từng game
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              {giftcode.mode === "common" && (
                <div className="space-y-2">
                  <Label>Role chung (tag cho mọi giftcode)</Label>
                  <GuildRoleSelect
                    guildId={guildId}
                    value={giftcode.roleCommon}
                    onChange={(roleCommon) => update({ roleCommon })}
                  />
                </div>
              )}

              <Separator />

              <div className="space-y-3">
                <Label>HoYoverse (API)</Label>
                <div className="space-y-2">{HOYOVERSE_GAMES.map(gameRow)}</div>
              </div>

              <div className="space-y-3">
                <Label>Game khác (Web Crawler)</Label>
                <div className="space-y-2">{CRAWL_GAMES.map(gameRow)}</div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Crawl Logs Debug Panel */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ScrollText className="h-4 w-4 text-chart-2" />
                Nhật ký Crawl Giftcode (Debug & History)
              </CardTitle>
              <CardDescription>
                Theo dõi các lần chạy của cronjob cào giftcode, mã mới phát hiện và lỗi (nếu có)
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Select value={logFilterGame} onValueChange={setLogFilterGame}>
                <SelectTrigger className="w-44">
                  <SelectValue placeholder="Lọc theo game" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả game</SelectItem>
                  {GIFTCODE_GAMES.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadLogs()}
                disabled={logsLoading}
                className="gap-1.5"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${logsLoading ? "animate-spin" : ""}`}
                />
                Làm mới
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {logsLoading && logs.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Đang tải nhật ký crawl...
            </p>
          ) : logs.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Chưa có nhật ký crawl nào. Bấm "Cào thử" hoặc đợi phiên cronjob tiếp theo.
            </p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {logs.map((log) => {
                const gameLabel =
                  GIFTCODE_GAMES.find((g) => g.id === log.gameId)?.label ??
                  log.gameId;
                return (
                  <div
                    key={log.id}
                    className="rounded-lg border bg-card/50 p-3 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm">
                          {gameLabel}
                        </span>
                        {statusBadge(log.status)}
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {log.source}
                        </Badge>
                      </div>
                      <span className="text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString("vi-VN")} •{" "}
                        {log.durationMs}ms
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-3 text-muted-foreground">
                      <span>Tìm thấy: {log.totalCodesFound} mã</span>
                      <span>Mã mới: {log.newCodesCount}</span>
                      <span>Đã gửi tới: {log.notifiedGuildCount} server</span>
                    </div>

                    {Array.isArray(log.newCodes) && log.newCodes.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {log.newCodes.map((c, idx) => (
                          <Badge
                            key={idx}
                            variant="secondary"
                            className="font-mono text-[11px]"
                          >
                            {c.code}
                          </Badge>
                        ))}
                      </div>
                    )}

                    {log.errorMessage && (
                      <p className="rounded bg-destructive/10 px-2 py-1 text-destructive">
                        {log.errorMessage}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <FloatingSaveBar
        isDirty={isDirty}
        isSaving={isSaving}
        onDiscard={handleDiscard}
        onSave={handleSave}
      />
      <UnsavedChangesDialog
        blocker={blocker}
        onSave={handleSave}
        isSaving={isSaving}
      />
    </div>
  );
}
