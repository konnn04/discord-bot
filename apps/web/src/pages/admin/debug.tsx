import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DebugLogViewer } from "@/components/shared/debug-log-viewer";
import { useGuildStore } from "@/stores/guild.store";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import { toast } from "sonner";
import { Bug, Save } from "lucide-react";

interface GlobalDebugConfig {
  enabled: boolean;
  maxLogs: number;
}

export function GlobalDebugPage() {
  const { guilds } = useGuildStore();
  const [config, setConfig] = useState<GlobalDebugConfig>({
    enabled: true,
    maxLogs: 500,
  });
  const [saving, setSaving] = useState(false);
  const [selectedGuildFilter, setSelectedGuildFilter] = useState<string>("all");

  useEffect(() => {
    api
      .get<GlobalDebugConfig>(API_ROUTES.DEBUG_CONFIG)
      .then((res) => {
        if (res) setConfig(res);
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.put<GlobalDebugConfig>(
        API_ROUTES.DEBUG_CONFIG,
        config,
      );
      if (updated) setConfig(updated);
      toast.success("Đã lưu cấu hình Debug toàn hệ thống!");
    } catch {
      toast.error("Lưu cấu hình thất bại!");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Bug className="h-6 w-6 text-primary" />
          Debug Toàn Hệ Thống
        </h1>
        <p className="text-sm text-muted-foreground">
          Xem nhật ký lỗi, ngoại lệ, âm nhạc và AI trên toàn bộ các server hoặc lọc theo từng server.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cấu hình bộ đệm Debug (Global)</CardTitle>
          <CardDescription>
            Tắt công tắc tổng để dừng hoàn toàn việc ghi log nhằm tiết kiệm hiệu năng.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="flex items-center gap-3 rounded-lg border px-3 py-2">
            <Label htmlFor="global-dbg-on">Bật Debug toàn hệ thống</Label>
            <Switch
              id="global-dbg-on"
              checked={config.enabled}
              onCheckedChange={(enabled) =>
                setConfig((prev) => ({ ...prev, enabled }))
              }
            />
          </div>

          <div className="w-48 space-y-1.5">
            <Label htmlFor="global-dbg-max" className="text-xs">
              Số log tối đa trong RAM (50–5000)
            </Label>
            <Input
              id="global-dbg-max"
              type="number"
              min={50}
              max={5000}
              value={config.maxLogs}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  maxLogs: parseInt(e.target.value, 10) || 500,
                }))
              }
            />
          </div>

          <div className="w-60 space-y-1.5">
            <Label className="text-xs">Lọc theo Server</Label>
            <Select
              value={selectedGuildFilter}
              onValueChange={setSelectedGuildFilter}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả server</SelectItem>
                <SelectItem value="__global__">Chỉ log hệ thống (Global)</SelectItem>
                {guilds.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button onClick={handleSave} disabled={saving} className="gap-1.5">
            <Save className="h-4 w-4" />
            {saving ? "Đang lưu..." : "Lưu"}
          </Button>
        </CardContent>
      </Card>

      <DebugLogViewer
        guildId={selectedGuildFilter === "all" ? undefined : selectedGuildFilter}
      />
    </div>
  );
}
