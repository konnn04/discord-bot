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
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  GuildChannelSelect,
  GuildRoleSelect,
} from "@/components/shared/guild-selects";
import { GuildMultiSelect } from "@/components/shared/guild-multi-select";
import { FloatingSaveBar } from "@/components/shared/floating-save-bar";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import { useSettingsDraft } from "@/hooks/use-settings-draft";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type {
  GuildSettings,
  LevelUpNotificationMode,
} from "shared/src/types/settings.types";
import { Activity, ArrowUp, Plus, Trash2, Trophy } from "lucide-react";

type Ctx = {
  data: GuildSettings;
  setData: (d: GuildSettings) => void;
  guildId: string;
};

interface XpDraft {
  xpTracking: boolean;
  xp: GuildSettings["xp"] & { levelUpMode: LevelUpNotificationMode };
  roleRank: GuildSettings["roleRank"];
}

function resolveInitialLevelUpMode(
  xp: GuildSettings["xp"],
): LevelUpNotificationMode {
  if (xp.levelUpMode) return xp.levelUpMode;
  if (!xp.levelUpNotification) return "off";
  return xp.levelUpChannelId ? "fixed_channel" : "last_channel";
}

export function XpSettings() {
  const { data, setData, guildId } = useOutletContext<Ctx>();

  const { draft, setDraft, isDirty, isSaving, save, discard } =
    useSettingsDraft<XpDraft>({
      value: {
        xpTracking: data.features?.xpTracking ?? true,
        xp: {
          ...data.xp,
          messageCooldown: Math.max(60, data.xp?.messageCooldown ?? 60),
          levelUpMode: resolveInitialLevelUpMode(data.xp),
        },
        roleRank: data.roleRank ?? { enabled: false, rules: [] },
      },
      onSave: async (next) => {
        const sanitizedCooldown = Math.max(60, next.xp.messageCooldown || 60);
        const nextXp: GuildSettings["xp"] = {
          ...next.xp,
          messageCooldown: sanitizedCooldown,
          levelUpMode: next.xp.levelUpMode,
          levelUpNotification: next.xp.levelUpMode !== "off",
        };
        const payload: Partial<GuildSettings> = {
          features: { ...data.features, xpTracking: next.xpTracking },
          xp: nextXp,
          roleRank: next.roleRank,
        };
        await api.put(API_ROUTES.GUILD_SETTINGS(guildId), payload);
        setData({
          ...data,
          features: { ...data.features, xpTracking: next.xpTracking },
          xp: nextXp,
          roleRank: next.roleRank,
        });
        toast.success("Đã lưu cài đặt Hệ thống điểm!");
      },
    });

  const update = (partial: Partial<XpDraft>) =>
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

  const rules = [...draft.roleRank.rules].sort((a, b) => a.level - b.level);

  const updateRule = (index: number, level: number, roleId: string | null) => {
    const nextRules = rules.map((r, i) =>
      i === index ? { level, roleId: roleId ?? "" } : r,
    );
    update({ roleRank: { ...draft.roleRank, rules: nextRules } });
  };

  const addRule = () => {
    const maxLevel = rules.reduce((m, r) => Math.max(m, r.level), 0);
    update({
      roleRank: {
        ...draft.roleRank,
        rules: [...rules, { level: maxLevel + 5, roleId: "" }],
      },
    });
  };

  const removeRule = (index: number) => {
    update({
      roleRank: {
        ...draft.roleRank,
        rules: rules.filter((_, i) => i !== index),
      },
    });
  };

  return (
    <div className="space-y-6 pb-32">
      {/* XP Core Config */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-chart-2" />
            Hệ thống XP & Điểm kinh nghiệm
          </CardTitle>
          <CardDescription>
            Bật/tắt tích lũy XP khi nhắn tin, trò chuyện voice và bộ lọc kênh/role bỏ qua
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between rounded-xl border bg-muted/20 p-4">
            <div className="space-y-0.5">
              <Label htmlFor="xp-enabled" className="text-base font-semibold">
                Bật hệ thống điểm (XP Tracking)
              </Label>
              <p className="text-xs text-muted-foreground">
                Tự động cộng điểm kinh nghiệm khi thành viên hoạt động trong server.
              </p>
            </div>
            <Switch
              id="xp-enabled"
              checked={draft.xpTracking}
              onCheckedChange={(xpTracking) => update({ xpTracking })}
            />
          </div>

          {draft.xpTracking && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="xp-msg">XP mỗi tin nhắn</Label>
                <Input
                  id="xp-msg"
                  type="number"
                  min={1}
                  max={100}
                  value={draft.xp.xpPerMessage}
                  onChange={(e) =>
                    update({
                      xp: {
                        ...draft.xp,
                        xpPerMessage: parseInt(e.target.value) || 15,
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="xp-voice">XP mỗi phút voice</Label>
                <Input
                  id="xp-voice"
                  type="number"
                  min={1}
                  max={100}
                  value={draft.xp.xpPerVoiceMinute}
                  onChange={(e) =>
                    update({
                      xp: {
                        ...draft.xp,
                        xpPerVoiceMinute: parseInt(e.target.value) || 10,
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="xp-cooldown">Cooldown tin nhắn (giây, tối thiểu 60)</Label>
                <Input
                  id="xp-cooldown"
                  type="number"
                  min={60}
                  max={3600}
                  value={draft.xp.messageCooldown}
                  onChange={(e) =>
                    update({
                      xp: {
                        ...draft.xp,
                        messageCooldown: Math.max(
                          60,
                          parseInt(e.target.value) || 60,
                        ),
                      },
                    })
                  }
                />
              </div>
              <div className="space-y-2 sm:col-span-3">
                <Label>Kênh bỏ qua XP</Label>
                <GuildMultiSelect
                  guildId={guildId}
                  kind="channel"
                  values={draft.xp.ignoredChannels}
                  onChange={(ignoredChannels) =>
                    update({ xp: { ...draft.xp, ignoredChannels } })
                  }
                />
              </div>
              <div className="space-y-2 sm:col-span-3">
                <Label>Role bỏ qua XP</Label>
                <GuildMultiSelect
                  guildId={guildId}
                  kind="role"
                  values={draft.xp.ignoredRoles}
                  onChange={(ignoredRoles) =>
                    update({ xp: { ...draft.xp, ignoredRoles } })
                  }
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Level-up Notification */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ArrowUp className="h-4 w-4 text-chart-5" />
            Thông báo lên cấp (Level Up)
          </CardTitle>
          <CardDescription>
            Chọn nơi gửi thông báo khi thành viên đạt level mới (mặc định tắt)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 max-w-md">
            <Label htmlFor="lvlup-mode">Chế độ thông báo kinh nghiệm</Label>
            <Select
              value={draft.xp.levelUpMode}
              onValueChange={(v) =>
                update({
                  xp: {
                    ...draft.xp,
                    levelUpMode: v as LevelUpNotificationMode,
                    levelUpNotification: v !== "off",
                  },
                })
              }
            >
              <SelectTrigger id="lvlup-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">Tắt (Mặc định)</SelectItem>
                <SelectItem value="last_channel">
                  Kênh người dùng nhắn lần cuối
                </SelectItem>
                <SelectItem value="fixed_channel">Kênh cố định</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {draft.xp.levelUpMode === "fixed_channel" && (
            <div className="space-y-2">
              <Label>Kênh gửi thông báo cố định</Label>
              <GuildChannelSelect
                guildId={guildId}
                value={draft.xp.levelUpChannelId}
                onChange={(levelUpChannelId) =>
                  update({ xp: { ...draft.xp, levelUpChannelId } })
                }
              />
            </div>
          )}

          {draft.xp.levelUpMode !== "off" && (
            <div className="space-y-2">
              <Label htmlFor="lvlup-msg">Mẫu tin nhắn lên cấp</Label>
              <Input
                id="lvlup-msg"
                placeholder="🎉 Chúc mừng {user} đã đạt level **{level}**!"
                value={draft.xp.levelUpMessage ?? ""}
                onChange={(e) =>
                  update({ xp: { ...draft.xp, levelUpMessage: e.target.value } })
                }
              />
              <p className="text-xs text-muted-foreground">
                Hỗ trợ biến: <code>{"{user}"}</code>, <code>{"{level}"}</code>,{" "}
                <code>{"{username}"}</code>
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Separator />

      {/* Role theo Level (merged from rolerank) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-primary" />
            Role theo Level
          </CardTitle>
          <CardDescription>
            Tự động cấp role khi thành viên đạt mốc level. Chỉ giữ 1 role tương
            ứng level cao nhất đạt được (không cộng dồn).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Bật cấp role theo level</Label>
              <p className="text-sm text-muted-foreground">
                Áp dụng mỗi khi thành viên lên level.
              </p>
            </div>
            <Switch
              checked={draft.roleRank.enabled}
              onCheckedChange={(enabled) =>
                update({ roleRank: { ...draft.roleRank, enabled } })
              }
            />
          </div>

          {draft.roleRank.enabled && (
            <div className="space-y-3">
              {rules.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  Chưa có luật nào. Thêm mốc level đầu tiên bên dưới.
                </p>
              )}
              {rules.map((rule, index) => (
                <div
                  key={index}
                  className="flex items-end gap-3 rounded-lg border p-3"
                >
                  <div className="w-24 space-y-1.5">
                    <Label className="text-xs">Level</Label>
                    <Input
                      type="number"
                      min={1}
                      value={rule.level}
                      onChange={(e) =>
                        updateRule(
                          index,
                          parseInt(e.target.value) || 1,
                          rule.roleId || null,
                        )
                      }
                    />
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <Label className="text-xs">Role được cấp</Label>
                    <GuildRoleSelect
                      guildId={guildId}
                      value={rule.roleId || null}
                      clearable={false}
                      onChange={(roleId) =>
                        updateRule(index, rule.level, roleId)
                      }
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive"
                    onClick={() => removeRule(index)}
                    aria-label="Xóa luật"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button variant="outline" onClick={addRule} className="gap-2">
                <Plus className="h-4 w-4" />
                Thêm mốc level
              </Button>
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
