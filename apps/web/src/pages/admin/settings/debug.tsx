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
import { GuildChannelSelect } from "@/components/shared/guild-selects";
import { DebugLogViewer } from "@/components/shared/debug-log-viewer";
import { FloatingSaveBar } from "@/components/shared/floating-save-bar";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import { useSettingsDraft } from "@/hooks/use-settings-draft";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { GuildSettings } from "shared/src/types/settings.types";
import { Bug } from "lucide-react";

type Ctx = {
  data: GuildSettings;
  setData: (d: GuildSettings) => void;
  guildId: string;
};

type DebugConfig = NonNullable<GuildSettings["debug"]>;

const DEFAULT_DEBUG: DebugConfig = {
  enabled: false,
  logMusic: true,
  logAi: true,
  logErrors: true,
  logSystem: false,
  sendErrorsToChannel: false,
  errorChannelId: null,
};

export function DebugSettings() {
  const { data, setData, guildId } = useOutletContext<Ctx>();

  const { draft, setDraft, isDirty, isSaving, save, discard } =
    useSettingsDraft<DebugConfig>({
      value: { ...DEFAULT_DEBUG, ...(data.debug ?? {}) },
      onSave: async (next) => {
        await api.put(API_ROUTES.GUILD_SETTINGS(guildId), { debug: next });
        setData({ ...data, debug: next });
        toast.success("Đã lưu cài đặt Debug!");
      },
    });

  const update = (patch: Partial<DebugConfig>) =>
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

  return (
    <div className="space-y-6 pb-32">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bug className="h-4 w-4 text-primary" />
            Cấu hình Debug cho Server
          </CardTitle>
          <CardDescription>
            Bật/tắt thu thập log vào bộ nhớ RAM để kiểm tra lỗi, luồng âm nhạc và
            chi tiết Prompt In/Out + Function Calling của Chat AI. Tắt khi không
            cần để tối ưu hiệu năng.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between rounded-xl border bg-muted/20 p-4">
            <div className="space-y-0.5">
              <Label htmlFor="dbg-enabled" className="text-base font-semibold">
                Bật chế độ Debug
              </Label>
              <p className="text-xs text-muted-foreground">
                Ghi nhận nhật ký hoạt động trong bộ nhớ riêng cho server này.
              </p>
            </div>
            <Switch
              id="dbg-enabled"
              checked={draft.enabled}
              onCheckedChange={(enabled) => update({ enabled })}
            />
          </div>

          {draft.enabled && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="dbg-ai">Log Chat AI</Label>
                  <p className="text-xs text-muted-foreground">
                    Prompt đầu vào, đầu ra, RAG memory & function calling
                  </p>
                </div>
                <Switch
                  id="dbg-ai"
                  checked={draft.logAi}
                  onCheckedChange={(logAi) => update({ logAi })}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="dbg-music">Log Âm nhạc</Label>
                  <p className="text-xs text-muted-foreground">
                    Yêu cầu phát nhạc, hàng chờ và lỗi stream
                  </p>
                </div>
                <Switch
                  id="dbg-music"
                  checked={draft.logMusic}
                  onCheckedChange={(logMusic) => update({ logMusic })}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="dbg-errors">Log Lỗi & Ngoại lệ</Label>
                  <p className="text-xs text-muted-foreground">
                    Ghi nhận exception và lỗi xử lý trong server
                  </p>
                </div>
                <Switch
                  id="dbg-errors"
                  checked={draft.logErrors}
                  onCheckedChange={(logErrors) => update({ logErrors })}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="dbg-sys">Log Hệ thống</Label>
                  <p className="text-xs text-muted-foreground">
                    Các sự kiện nền và chẩn đoán khác
                  </p>
                </div>
                <Switch
                  id="dbg-sys"
                  checked={draft.logSystem}
                  onCheckedChange={(logSystem) => update({ logSystem })}
                />
              </div>
            </div>
          )}

          {/* Forward error logs to a Discord channel */}
          <div className="space-y-3 rounded-xl border p-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="dbg-send-ch">Gửi Log lỗi qua kênh Discord</Label>
                <p className="text-xs text-muted-foreground">
                  Tự động đẩy Embed cảnh báo vào kênh đã chọn mỗi khi có lỗi (giới hạn tối đa 1 tin / 5 giây).
                </p>
              </div>
              <Switch
                id="dbg-send-ch"
                checked={draft.sendErrorsToChannel}
                onCheckedChange={(sendErrorsToChannel) =>
                  update({ sendErrorsToChannel })
                }
              />
            </div>

            {draft.sendErrorsToChannel && (
              <div className="space-y-2">
                <Label>Kênh nhận Log lỗi</Label>
                <GuildChannelSelect
                  guildId={guildId}
                  value={draft.errorChannelId}
                  onChange={(errorChannelId) => update({ errorChannelId })}
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <DebugLogViewer guildId={guildId} />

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
