import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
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
import { Bug, ChevronDown, ChevronRight, Sliders } from "lucide-react";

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
  const [openConfig, setOpenConfig] = useState(false);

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

  const activeTags = [
    draft.logAi && "AI",
    draft.logMusic && "Nhạc",
    draft.logErrors && "Lỗi",
    draft.logSystem && "Hệ thống",
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-4 pb-32">
      {/* Compact Debug Header + Collapsible Options */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Bug className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">Chế độ Debug Server</span>
                  <Badge
                    variant={draft.enabled ? "default" : "secondary"}
                    className="text-[11px]"
                  >
                    {draft.enabled ? "Đang bật" : "Đang tắt"}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {activeTags.map((tag) => (
                    <Badge key={tag} variant="outline" className="text-[10px]">
                      {tag}
                    </Badge>
                  ))}
                  {draft.sendErrorsToChannel && (
                    <Badge
                      variant="outline"
                      className="border-destructive/40 text-[10px] text-destructive"
                    >
                      Đẩy lỗi qua kênh Discord
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Label htmlFor="dbg-enabled" className="text-xs text-muted-foreground">
                Thu thập log
              </Label>
              <Switch
                id="dbg-enabled"
                checked={draft.enabled}
                onCheckedChange={(enabled) => update({ enabled })}
              />
            </div>
          </div>

          <Collapsible
            open={openConfig}
            onOpenChange={setOpenConfig}
            className="rounded-xl border bg-muted/15"
          >
            <CollapsibleTrigger className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium transition-colors hover:bg-muted/40">
              <span className="flex items-center gap-2">
                {openConfig ? (
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                )}
                <Sliders className="h-3.5 w-3.5 text-primary" />
                Tùy chọn nguồn log & Kênh nhận log lỗi
              </span>
              <span className="text-[11px] text-muted-foreground">
                {openConfig ? "Thu gọn" : "Mở rộng"}
              </span>
            </CollapsibleTrigger>

            <CollapsibleContent className="border-t p-3.5 space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex items-center justify-between rounded-lg border bg-card/50 px-3 py-2">
                  <Label htmlFor="dbg-ai" className="text-xs">
                    Chat AI (In/Out)
                  </Label>
                  <Switch
                    id="dbg-ai"
                    checked={draft.logAi}
                    onCheckedChange={(logAi) => update({ logAi })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border bg-card/50 px-3 py-2">
                  <Label htmlFor="dbg-music" className="text-xs">
                    Âm nhạc
                  </Label>
                  <Switch
                    id="dbg-music"
                    checked={draft.logMusic}
                    onCheckedChange={(logMusic) => update({ logMusic })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border bg-card/50 px-3 py-2">
                  <Label htmlFor="dbg-errors" className="text-xs">
                    Lỗi & Ngoại lệ
                  </Label>
                  <Switch
                    id="dbg-errors"
                    checked={draft.logErrors}
                    onCheckedChange={(logErrors) => update({ logErrors })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border bg-card/50 px-3 py-2">
                  <Label htmlFor="dbg-sys" className="text-xs">
                    Hệ thống
                  </Label>
                  <Switch
                    id="dbg-sys"
                    checked={draft.logSystem}
                    onCheckedChange={(logSystem) => update({ logSystem })}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-lg border bg-card/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <Switch
                    id="dbg-send-ch"
                    checked={draft.sendErrorsToChannel}
                    onCheckedChange={(sendErrorsToChannel) =>
                      update({ sendErrorsToChannel })
                    }
                  />
                  <div className="space-y-0.5">
                    <Label htmlFor="dbg-send-ch" className="text-xs font-medium">
                      Gửi Log lỗi qua kênh Discord
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Tự đẩy Embed cảnh báo khi có lỗi (tối đa 1 tin / 5s).
                    </p>
                  </div>
                </div>
                {draft.sendErrorsToChannel && (
                  <div className="w-full sm:w-60">
                    <GuildChannelSelect
                      guildId={guildId}
                      value={draft.errorChannelId}
                      onChange={(errorChannelId) => update({ errorChannelId })}
                    />
                  </div>
                )}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </CardContent>
      </Card>

      {/* Main Log Viewer (Cards + Raw Log) */}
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
