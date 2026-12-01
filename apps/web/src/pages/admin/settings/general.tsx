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
import { Separator } from "@/components/ui/separator";
import { GuildChannelSelect } from "@/components/shared/guild-selects";
import { FloatingSaveBar } from "@/components/shared/floating-save-bar";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import { useSettingsDraft } from "@/hooks/use-settings-draft";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { GuildSettings } from "shared/src/types/settings.types";
import {
  Bot,
  Globe,
  ShieldCheck,
  Eye,
  MicVocal,
} from "lucide-react";

type Ctx = {
  data: GuildSettings;
  setData: (d: GuildSettings) => void;
  guildId: string;
};

interface GeneralDraft {
  botNickname: string;
  prefix: string;
  language: string;
  rankApi: GuildSettings["rankApi"];
  moderation: GuildSettings["moderation"];
  voice: GuildSettings["voice"];
  features: Pick<
    GuildSettings["features"],
    "moderation" | "stalker" | "voiceWelcome" | "tagMembersInVoice" | "meetingTracking"
  >;
}

export function GeneralSettings() {
  const { data, setData, guildId } = useOutletContext<Ctx>();

  const { draft, setDraft, isDirty, isSaving, save, discard } =
    useSettingsDraft<GeneralDraft>({
      value: {
        botNickname: data.botNickname ?? "",
        prefix: data.prefix ?? "f!",
        language: data.language ?? "vi",
        rankApi: data.rankApi ?? { enabled: false },
        moderation: data.moderation ?? { logChannelId: null },
        voice: {
          channelTimeout: data.voice?.channelTimeout ?? 300,
          enableStartDialog: data.voice?.enableStartDialog ?? false,
        },
        features: {
          moderation: data.features?.moderation ?? false,
          stalker: data.features?.stalker ?? true,
          voiceWelcome: data.features?.voiceWelcome ?? false,
          tagMembersInVoice: data.features?.tagMembersInVoice ?? false,
          meetingTracking: data.features?.meetingTracking ?? false,
        },
      },
      onSave: async (next) => {
        const payload: Partial<GuildSettings> = {
          botNickname: next.botNickname.trim() || null,
          prefix: next.prefix.trim() || "f!",
          language: next.language,
          rankApi: next.rankApi,
          moderation: next.moderation,
          voice: next.voice,
          features: {
            ...data.features,
            ...next.features,
          },
        };
        await api.put(API_ROUTES.GUILD_SETTINGS(guildId), payload);
        setData({ ...data, ...payload, features: { ...data.features, ...next.features } });
        toast.success("Đã lưu cài đặt chung!");
      },
    });

  const update = (partial: Partial<GeneralDraft>) =>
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
      {/* Cơ bản: Tên bot, Prefix, Ngôn ngữ */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-primary" />
            Thông tin cơ bản
          </CardTitle>
          <CardDescription>
            Tên hiển thị của bot trong server, tiền tố lệnh (prefix) và ngôn ngữ
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="bot-nick">Tên bot (Nickname)</Label>
            <Input
              id="bot-nick"
              maxLength={32}
              placeholder="Để trống để dùng tên gốc"
              value={draft.botNickname}
              onChange={(e) => update({ botNickname: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="prefix">Prefix</Label>
            <Input
              id="prefix"
              maxLength={5}
              value={draft.prefix}
              onChange={(e) => update({ prefix: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lang">Ngôn ngữ</Label>
            <Select
              value={draft.language}
              onValueChange={(v) => update({ language: v })}
            >
              <SelectTrigger id="lang">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="vi">Tiếng Việt</SelectItem>
                <SelectItem value="en">English</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Public APIs */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-chart-2" />
            Quản lý Public API
          </CardTitle>
          <CardDescription>
            Kiểm soát các API công khai cho phép nhúng hoặc truy xuất dữ liệu server
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="feat-rank-api">Rank API (Public Leaderboard)</Label>
              <p className="text-xs text-muted-foreground">
                Cho phép truy xuất bảng xếp hạng XP công khai qua REST API.
              </p>
            </div>
            <Switch
              id="feat-rank-api"
              checked={draft.rankApi.enabled}
              onCheckedChange={(enabled) => update({ rankApi: { enabled } })}
            />
          </div>
        </CardContent>
      </Card>

      {/* Kênh Log & Kiểm duyệt */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-chart-4" />
            Kênh Log & Kiểm duyệt
          </CardTitle>
          <CardDescription>
            Theo dõi các thay đổi trong kênh, thành viên và hành động kiểm duyệt
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="feat-mod">Bật ghi nhận kiểm duyệt (Moderation)</Label>
              <p className="text-xs text-muted-foreground">
                Ghi log các sự kiện kiểm duyệt và thay đổi trong server vào kênh log.
              </p>
            </div>
            <Switch
              id="feat-mod"
              checked={draft.features.moderation}
              onCheckedChange={(moderation) =>
                update({ features: { ...draft.features, moderation } })
              }
            />
          </div>
          <div className="space-y-2">
            <Label>Kênh Log</Label>
            <GuildChannelSelect
              guildId={guildId}
              value={draft.moderation.logChannelId}
              onChange={(logChannelId) =>
                update({ moderation: { logChannelId } })
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Stalker */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-amber-500" />
            Stalker
          </CardTitle>
          <CardDescription>
            Cho phép thành viên đăng ký nhận thông báo hoạt động của người khác trong server
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="feat-stalker">Bật tính năng Stalker</Label>
              <p className="text-xs text-muted-foreground">
                Khi tắt, bot sẽ không gửi cảnh báo Stalker cho hoạt động trong server này.
              </p>
            </div>
            <Switch
              id="feat-stalker"
              checked={draft.features.stalker ?? true}
              onCheckedChange={(stalker) =>
                update({ features: { ...draft.features, stalker } })
              }
            />
          </div>
        </CardContent>
      </Card>

      <Separator />

      {/* Voice Config */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MicVocal className="h-4 w-4 text-chart-1" />
            Cấu hình Voice
          </CardTitle>
          <CardDescription>
            AFK timeout, hộp thoại bắt đầu, tag voice và thông báo hoạt động kênh thoại
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2 max-w-xs">
            <Label htmlFor="voice-timeout">Timeout tự kick AFK (giây)</Label>
            <Input
              id="voice-timeout"
              type="number"
              min={30}
              max={3600}
              value={draft.voice.channelTimeout}
              onChange={(e) =>
                update({
                  voice: {
                    ...draft.voice,
                    channelTimeout: parseInt(e.target.value) || 300,
                  },
                })
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="voice-start-dialog">Hộp thoại bắt đầu voice</Label>
              <p className="text-xs text-muted-foreground">
                Hiển thị hộp thoại tiện ích khi bắt đầu phiên trò chuyện / họp trong kênh thoại.
              </p>
            </div>
            <Switch
              id="voice-start-dialog"
              checked={draft.voice.enableStartDialog ?? false}
              onCheckedChange={(enableStartDialog) =>
                update({ voice: { ...draft.voice, enableStartDialog } })
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="voice-activity-alert">Thông báo hoạt động voice</Label>
              <p className="text-xs text-muted-foreground">
                Gửi thông báo chào mừng / trạng thái khi thành viên tham gia kênh thoại.
              </p>
            </div>
            <Switch
              id="voice-activity-alert"
              checked={draft.features.voiceWelcome}
              onCheckedChange={(voiceWelcome) =>
                update({ features: { ...draft.features, voiceWelcome } })
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="feat-tag-voice">Tag thành viên trong voice</Label>
              <p className="text-xs text-muted-foreground">
                Tự động tạo & quản lý role theo kênh thoại để tag nhanh người đang trong phòng.
              </p>
            </div>
            <Switch
              id="feat-tag-voice"
              checked={draft.features.tagMembersInVoice}
              onCheckedChange={(tagMembersInVoice) =>
                update({ features: { ...draft.features, tagMembersInVoice } })
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="feat-meeting">Theo dõi Meeting</Label>
              <p className="text-xs text-muted-foreground">
                Cho phép ghi nhận điểm danh & xuất báo cáo các buổi họp trong voice.
              </p>
            </div>
            <Switch
              id="feat-meeting"
              checked={draft.features.meetingTracking}
              onCheckedChange={(meetingTracking) =>
                update({ features: { ...draft.features, meetingTracking } })
              }
            />
          </div>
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
