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
import { FloatingSaveBar } from "@/components/shared/floating-save-bar";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import { useSettingsDraft } from "@/hooks/use-settings-draft";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { GuildSettings } from "shared/src/types/settings.types";
import { Brain, Trophy } from "lucide-react";

type Ctx = {
  data: GuildSettings;
  setData: (d: GuildSettings) => void;
  guildId: string;
};

interface CodingDraft {
  dailyEnabled: boolean;
  contestEnabled: boolean;
  dailyChannelId: string | null;
  contestChannelId: string | null;
}

export function CodingSettings() {
  const { data, setData, guildId } = useOutletContext<Ctx>();

  const { draft, setDraft, isDirty, isSaving, save, discard } =
    useSettingsDraft<CodingDraft>({
      value: {
        dailyEnabled: data.features?.dailyLeetCode ?? false,
        contestEnabled: data.features?.leetcodeContest ?? false,
        dailyChannelId: data.dailyLeetCode?.channelId ?? null,
        contestChannelId: data.leetcodeContest?.channelId ?? null,
      },
      onSave: async (next) => {
        const payload: Partial<GuildSettings> = {
          features: {
            ...data.features,
            dailyLeetCode: next.dailyEnabled,
            leetcodeContest: next.contestEnabled,
          },
          dailyLeetCode: { channelId: next.dailyChannelId },
          leetcodeContest: { channelId: next.contestChannelId },
        };
        await api.put(API_ROUTES.GUILD_SETTINGS(guildId), payload);
        setData({
          ...data,
          features: {
            ...data.features,
            dailyLeetCode: next.dailyEnabled,
            leetcodeContest: next.contestEnabled,
          },
          dailyLeetCode: { channelId: next.dailyChannelId },
          leetcodeContest: { channelId: next.contestChannelId },
        });
        toast.success("Đã lưu cài đặt Coding!");
      },
    });

  const update = (partial: Partial<CodingDraft>) =>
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
      {/* LeetCode Daily */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-chart-2" />
            LeetCode Daily
          </CardTitle>
          <CardDescription>
            Tự động gửi bài tập LeetCode Daily Challenge mỗi ngày vào kênh đã chọn
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="leetcode-enabled">Bật LeetCode Daily</Label>
            <Switch
              id="leetcode-enabled"
              checked={draft.dailyEnabled}
              onCheckedChange={(dailyEnabled) => update({ dailyEnabled })}
            />
          </div>
          {draft.dailyEnabled && (
            <div className="space-y-2">
              <Label>Kênh gửi bài tập</Label>
              <GuildChannelSelect
                guildId={guildId}
                value={draft.dailyChannelId}
                onChange={(dailyChannelId) => update({ dailyChannelId })}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* LeetCode Contest */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-chart-4" />
            LeetCode Contest
          </CardTitle>
          <CardDescription>
            Nhắc lịch các cuộc thi LeetCode Weekly / Biweekly Contest sắp diễn ra
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="contest-enabled">Bật thông báo LeetCode Contest</Label>
            <Switch
              id="contest-enabled"
              checked={draft.contestEnabled}
              onCheckedChange={(contestEnabled) => update({ contestEnabled })}
            />
          </div>
          {draft.contestEnabled && (
            <div className="space-y-2">
              <Label>Kênh gửi thông báo</Label>
              <GuildChannelSelect
                guildId={guildId}
                value={draft.contestChannelId}
                onChange={(contestChannelId) => update({ contestChannelId })}
              />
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
