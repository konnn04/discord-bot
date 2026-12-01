import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import { confirmDialog } from "@/stores/confirm.store";
import { toast } from "sonner";
import {
  Bot,
  Bug,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  LayoutList,
  Music,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Terminal,
  Trash2,
} from "lucide-react";

export interface DebugLogEntry {
  id: string;
  timestamp: string;
  guildId: string | null;
  guildName?: string | null;
  category: "error" | "music" | "ai" | "system";
  level: "debug" | "info" | "warn" | "error";
  title: string;
  message: string;
  data?: unknown;
}

interface DebugLogsResponse {
  items: DebugLogEntry[];
  totalInBuffer: number;
  config: { enabled: boolean; maxLogs: number };
}

interface Props {
  /** If set, locks the viewer to a specific guildId; if omitted, shows global view. */
  guildId?: string;
}

export function DebugLogViewer({ guildId }: Props) {
  const [items, setItems] = useState<DebugLogEntry[]>([]);
  const [totalInBuffer, setTotalInBuffer] = useState(0);
  const [maxLogs, setMaxLogs] = useState(500);
  const [loading, setLoading] = useState(false);

  const [viewMode, setViewMode] = useState<"cards" | "raw">("cards");
  const [rawIncludePayload, setRawIncludePayload] = useState(false);
  const [category, setCategory] = useState("all");
  const [level, setLevel] = useState("all");
  const [search, setSearch] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<DebugLogsResponse>(
        API_ROUTES.DEBUG_LOGS({
          guildId: guildId ?? "all",
          category,
          level,
          search: search.trim() || undefined,
          limit: 150,
        }),
      );
      if (res) {
        setItems(Array.isArray(res.items) ? res.items : []);
        setTotalInBuffer(res.totalInBuffer ?? 0);
        if (res.config?.maxLogs) setMaxLogs(res.config.maxLogs);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [guildId, category, level, search]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => void fetchLogs(), 5000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchLogs]);

  const rawText = useMemo(() => {
    return items
      .map((log) => {
        const ts = new Date(log.timestamp).toISOString();
        const scope = log.guildName || log.guildId || "GLOBAL";
        const head = `[${ts}] [${log.level.toUpperCase()}] [${log.category}] [${scope}] ${log.title} — ${log.message}`;
        if (rawIncludePayload && log.data !== undefined && log.data !== null) {
          return `${head}\n${JSON.stringify(log.data, null, 2)}`;
        }
        return head;
      })
      .join("\n");
  }, [items, rawIncludePayload]);

  const handleClear = async () => {
    await confirmDialog({
      title: guildId ? "Xóa log debug của server này?" : "Xóa toàn bộ log debug?",
      variant: "destructive",
      description:
        "Các bản ghi đang lưu trong bộ nhớ RAM sẽ bị xóa ngay lập tức.",
      confirmText: "Xóa log",
      onConfirm: async () => {
        await api.delete(API_ROUTES.DEBUG_LOGS({ guildId: guildId ?? "all" }));
        toast.success("Đã xóa log debug.");
        void fetchLogs();
      },
    });
  };

  const handleDownloadRaw = () => {
    const blob = new Blob([rawText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `foxybot-debug-${guildId || "global"}-${Date.now()}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const levelBadge = (lvl: DebugLogEntry["level"]) => {
    if (lvl === "error") return <Badge variant="destructive">ERROR</Badge>;
    if (lvl === "warn")
      return (
        <Badge
          variant="outline"
          className="border-amber-500/40 bg-amber-500/10 text-amber-500"
        >
          WARN
        </Badge>
      );
    if (lvl === "info") return <Badge variant="secondary">INFO</Badge>;
    return <Badge variant="outline">DEBUG</Badge>;
  };

  const categoryIcon = (cat: DebugLogEntry["category"]) => {
    if (cat === "ai") return <Bot className="h-3.5 w-3.5 text-primary" />;
    if (cat === "music") return <Music className="h-3.5 w-3.5 text-chart-3" />;
    if (cat === "error")
      return <ShieldAlert className="h-3.5 w-3.5 text-destructive" />;
    return <Server className="h-3.5 w-3.5 text-muted-foreground" />;
  };

  return (
    <Card>
      <CardHeader className="space-y-3 pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Bug className="h-4 w-4 text-primary" />
            Nhật ký Debug
            <Badge variant="outline" className="font-mono text-xs">
              {items.length} hiển thị • {totalInBuffer}/{maxLogs}
            </Badge>
          </CardTitle>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle: Cards vs Raw Log */}
            <Tabs
              value={viewMode}
              onValueChange={(v) => setViewMode(v as "cards" | "raw")}
            >
              <TabsList className="h-8">
                <TabsTrigger value="cards" className="h-7 gap-1 px-2.5 text-xs">
                  <LayoutList className="h-3.5 w-3.5" />
                  Thẻ
                </TabsTrigger>
                <TabsTrigger value="raw" className="h-7 gap-1 px-2.5 text-xs">
                  <Terminal className="h-3.5 w-3.5" />
                  Raw Log
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex items-center gap-2 rounded-md border px-2.5 py-1">
              <Label htmlFor="auto-refresh-debug" className="text-xs">
                Auto 5s
              </Label>
              <Switch
                id="auto-refresh-debug"
                checked={autoRefresh}
                onCheckedChange={setAutoRefresh}
              />
            </div>

            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => void fetchLogs()}
              disabled={loading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Làm mới
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs text-destructive hover:text-destructive"
              onClick={() => void handleClear()}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Tìm theo tiêu đề, nội dung, tên server..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 pl-8 text-sm"
            />
          </div>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="h-9 w-36 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi phân loại</SelectItem>
              <SelectItem value="ai">Chat AI</SelectItem>
              <SelectItem value="music">Âm nhạc</SelectItem>
              <SelectItem value="error">Lỗi / Ngoại lệ</SelectItem>
              <SelectItem value="system">Hệ thống</SelectItem>
            </SelectContent>
          </Select>
          <Select value={level} onValueChange={setLevel}>
            <SelectTrigger className="h-9 w-32 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Mọi mức độ</SelectItem>
              <SelectItem value="error">Error</SelectItem>
              <SelectItem value="warn">Warn</SelectItem>
              <SelectItem value="info">Info</SelectItem>
              <SelectItem value="debug">Debug</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent>
        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
            Chưa có bản ghi log nào khớp bộ lọc. Hãy bật Debug để bắt đầu thu thập log.
          </div>
        ) : viewMode === "raw" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Switch
                  id="raw-include-json"
                  checked={rawIncludePayload}
                  onCheckedChange={setRawIncludePayload}
                />
                <Label htmlFor="raw-include-json" className="text-xs">
                  Kèm JSON chi tiết (Prompt / Function Calling)
                </Label>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => {
                    navigator.clipboard.writeText(rawText);
                    toast.success("Đã copy toàn bộ raw log!");
                  }}
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={handleDownloadRaw}
                >
                  <Download className="h-3 w-3" />
                  Tải .log
                </Button>
              </div>
            </div>
            <pre className="max-h-[600px] overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre-wrap break-words">
              {rawText}
            </pre>
          </div>
        ) : (
          <div className="max-h-[600px] space-y-2 overflow-y-auto pr-1">
            {items.map((log) => {
              const isOpen = expandedId === log.id;
              const hasData = log.data !== undefined && log.data !== null;
              return (
                <div
                  key={log.id}
                  className="rounded-lg border bg-card/60 p-3 text-xs transition-colors hover:bg-muted/30"
                >
                  <div
                    className="flex cursor-pointer items-start justify-between gap-2"
                    onClick={() =>
                      hasData && setExpandedId(isOpen ? null : log.id)
                    }
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {hasData ? (
                          isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                          )
                        ) : null}
                        {categoryIcon(log.category)}
                        {levelBadge(log.level)}
                        <span className="text-sm font-semibold text-foreground">
                          {log.title}
                        </span>
                        {!guildId && (
                          <Badge variant="outline" className="text-[10px]">
                            {log.guildName || log.guildId || "Global"}
                          </Badge>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap break-words text-muted-foreground">
                        {log.message}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                      {new Date(log.timestamp).toLocaleTimeString("vi-VN")}
                    </span>
                  </div>

                  {isOpen && hasData && (
                    <div className="mt-3 space-y-2 border-t pt-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Payload / Chi tiết JSON
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 gap-1 text-[11px]"
                          onClick={() => {
                            navigator.clipboard.writeText(
                              JSON.stringify(log.data, null, 2),
                            );
                            toast.success("Đã copy JSON!");
                          }}
                        >
                          <Copy className="h-3 w-3" />
                          Copy JSON
                        </Button>
                      </div>
                      <pre className="max-h-96 overflow-auto rounded-md bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                        {JSON.stringify(log.data, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
