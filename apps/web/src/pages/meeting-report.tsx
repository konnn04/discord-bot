import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import type { MeetingReport } from "shared/src/types/api.types";
import {
  Users,
  Clock,
  CalendarClock,
  Hash,
  AlertCircle,
  Copy,
  Check,
} from "lucide-react";

type SortMode = "joinOrder" | "duration";

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function firstJoinedAt(sessions: { joinedAt: number }[]): number {
  return sessions.reduce(
    (min, s) => (s.joinedAt < min ? s.joinedAt : min),
    Infinity,
  );
}

function sortParticipants<
  T extends { totalDuration: number; sessions: { joinedAt: number }[] },
>(participants: T[], mode: SortMode): T[] {
  return [...participants].sort((a, b) =>
    mode === "duration"
      ? b.totalDuration - a.totalDuration
      : firstJoinedAt(a.sessions) - firstJoinedAt(b.sessions),
  );
}

export function MeetingReportPage() {
  const { id } = useParams<{ id: string }>();
  const [report, setReport] = useState<MeetingReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("duration");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    api
      .get<MeetingReport>(API_ROUTES.MEETING_REPORT(id))
      .then((r) => active && (setReport(r), setLoading(false)))
      .catch(() => active && (setError(true), setLoading(false)));
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-muted-foreground">
        <AlertCircle className="h-10 w-10" />
        <p>Không tìm thấy báo cáo cuộc họp này.</p>
      </div>
    );
  }

  const participants = sortParticipants(report.participants, sortMode);
  const total = participants.length;
  const avg =
    total > 0
      ? participants.reduce((s, p) => s + p.totalDuration, 0) / total
      : 0;
  const meetingLength =
    new Date(report.endTime).getTime() - new Date(report.startTime).getTime();

  const handleCopy = async () => {
    const rows = participants.map((p, i) => [
      String(i + 1),
      p.displayName,
      `@${p.tag}`,
      formatTime(firstJoinedAt(p.sessions)),
      formatDuration(p.totalDuration),
    ]);
    const headers = ["#", "Tên hiển thị", "Tag", "Vào lúc", "Thời lượng"];
    const html = `<table><thead><tr>${headers
      .map((h) => `<th>${escapeHtml(h)}</th>`)
      .join("")}</tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
    const text = [headers, ...rows].map((r) => r.join("\t")).join("\n");
    try {
      if (typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([text], { type: "text/plain" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable/denied — nothing else to fall back to.
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      {/* Header */}
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Hash className="h-4 w-4" />
          <span className="text-sm">Báo cáo điểm danh cuộc họp</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">
          {report.channelName}
        </h1>
        <p className="text-sm text-muted-foreground">
          {new Date(report.startTime).toLocaleString("vi-VN")} →{" "}
          {new Date(report.endTime).toLocaleString("vi-VN")}
        </p>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={Users} label="Người tham gia" value={String(total)} />
        <StatCard
          icon={CalendarClock}
          label="Độ dài cuộc họp"
          value={formatDuration(meetingLength)}
        />
        <StatCard
          icon={Clock}
          label="Thời gian TB / người"
          value={formatDuration(avg)}
        />
      </div>

      {/* Participants */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Danh sách tham gia</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <ButtonGroup>
              <Button
                type="button"
                size="sm"
                variant={sortMode === "joinOrder" ? "default" : "outline"}
                onClick={() => setSortMode("joinOrder")}
              >
                Thứ tự vào kênh
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sortMode === "duration" ? "default" : "outline"}
                onClick={() => setSortMode("duration")}
              >
                Thời lượng
              </Button>
            </ButtonGroup>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopy}
              disabled={total === 0}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Đã copy" : "Copy bảng"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {total > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Tên hiển thị</TableHead>
                  <TableHead>Tag</TableHead>
                  <TableHead>Vào lúc</TableHead>
                  <TableHead className="text-right">Thời lượng</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {participants.map((p, i) => (
                  <TableRow key={p.userId}>
                    <TableCell className="text-muted-foreground">
                      {i + 1}
                    </TableCell>
                    <TableCell className="font-medium">
                      {p.displayName}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      @{p.tag}
                    </TableCell>
                    <TableCell>{formatTime(firstJoinedAt(p.sessions))}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatDuration(p.totalDuration)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Không có người tham gia nào được ghi nhận.
            </p>
          )}
        </CardContent>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        Được tạo bởi FoxyBot
      </p>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Users;
  label: string;
  value: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-bold tabular-nums">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
