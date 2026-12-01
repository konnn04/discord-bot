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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FloatingSaveBar } from "@/components/shared/floating-save-bar";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import { useSettingsDraft } from "@/hooks/use-settings-draft";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type {
  GuildSettings,
  MusicPreferredApi,
} from "shared/src/types/settings.types";
import { Music } from "lucide-react";

type Ctx = {
  data: GuildSettings;
  setData: (d: GuildSettings) => void;
  guildId: string;
};

interface MusicDraft {
  enabled: boolean;
  defaultVolume: number;
  autoLeaveMinutes: number;
  preferredApi: MusicPreferredApi;
}

export function MusicSettings() {
  const { data, setData, guildId } = useOutletContext<Ctx>();

  const initialAutoLeaveMinutes =
    typeof data.music?.autoLeaveTimeout === "number"
      ? Math.round(data.music.autoLeaveTimeout / 60)
      : 2;

  const { draft, setDraft, isDirty, isSaving, save, discard } =
    useSettingsDraft<MusicDraft>({
      value: {
        enabled: data.music?.enabled ?? data.features?.music ?? true,
        defaultVolume: data.music?.defaultVolume ?? 80,
        autoLeaveMinutes: Math.max(0, initialAutoLeaveMinutes),
        preferredApi: data.music?.preferredApi ?? "spotify",
      },
      onSave: async (next) => {
        const nextMusic: GuildSettings["music"] = {
          enabled: next.enabled,
          defaultVolume: Math.min(100, Math.max(1, next.defaultVolume || 80)),
          autoLeaveTimeout: Math.max(0, next.autoLeaveMinutes) * 60,
          preferredApi: next.preferredApi,
        };
        const payload: Partial<GuildSettings> = {
          music: nextMusic,
          features: { ...data.features, music: next.enabled },
        };
        await api.put(API_ROUTES.GUILD_SETTINGS(guildId), payload);
        setData({
          ...data,
          music: nextMusic,
          features: { ...data.features, music: next.enabled },
        });
        toast.success("Đã lưu cài đặt Hệ thống nhạc!");
      },
    });

  const update = (partial: Partial<MusicDraft>) =>
    setDraft((prev) => ({ ...prev, ...partial }));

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

  return (
    <div className="space-y-6 pb-32">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Music className="h-4 w-4 text-chart-3" />
            Hệ thống nhạc
          </CardTitle>
          <CardDescription>
            Cấu hình trình phát nhạc, âm lượng mặc định, tự động rời phòng và nguồn tìm kiếm ưu tiên
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between rounded-xl border bg-muted/20 p-4">
            <div className="space-y-0.5">
              <Label htmlFor="music-enabled" className="text-base font-semibold">
                Bật hệ thống nhạc
              </Label>
              <p className="text-xs text-muted-foreground">
                Cho phép thành viên sử dụng lệnh phát nhạc và giao diện Music Player.
              </p>
            </div>
            <Switch
              id="music-enabled"
              checked={draft.enabled}
              onCheckedChange={(enabled) => update({ enabled })}
            />
          </div>

          {draft.enabled && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="music-vol">Âm lượng mặc định (%)</Label>
                <Input
                  id="music-vol"
                  type="number"
                  min={1}
                  max={100}
                  value={draft.defaultVolume}
                  onChange={(e) =>
                    update({
                      defaultVolume: Math.min(
                        100,
                        Math.max(1, parseInt(e.target.value) || 80),
                      ),
                    })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="music-timeout">
                  Tự động rời sau (phút) — nhập 0 nếu không rời
                </Label>
                <Input
                  id="music-timeout"
                  type="number"
                  min={0}
                  max={1440}
                  value={draft.autoLeaveMinutes}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    update({
                      autoLeaveMinutes: Number.isNaN(parsed)
                        ? 0
                        : Math.max(0, parsed),
                    });
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  {draft.autoLeaveMinutes === 0
                    ? "Bot sẽ ở lại kênh thoại mãi mãi (không tự rời khi hết nhạc)."
                    : `Bot sẽ tự rời kênh thoại sau ${draft.autoLeaveMinutes} phút không phát nhạc hoặc ở một mình.`}
                </p>
              </div>

              <div className="space-y-2 sm:col-span-2 max-w-md">
                <Label htmlFor="music-api">API tìm kiếm nhạc ưu tiên</Label>
                <Select
                  value={draft.preferredApi}
                  onValueChange={(v) =>
                    update({ preferredApi: v as MusicPreferredApi })
                  }
                >
                  <SelectTrigger id="music-api">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="spotify">Spotify (Mặc định — tìm tên bài chuẩn hơn)</SelectItem>
                    <SelectItem value="youtube">YouTube</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Ưu tiên nguồn tìm kiếm khi người dùng nhập tên bài hát thay vì dán link trực tiếp.
                </p>
              </div>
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
