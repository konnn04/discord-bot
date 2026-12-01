import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GuildRoleSelect } from "@/components/shared/guild-selects";
import { ShieldAlert } from "lucide-react";
import {
  CHATBOT_TOOLS,
  type ChatbotToolPermission,
  type ChatbotToolPermissionMode,
} from "shared/src/types/settings.types";

interface Props {
  guildId: string;
  toolPermissions: Record<string, ChatbotToolPermission>;
  onChangePermission: (id: string, perm: ChatbotToolPermission) => void;
}

const MODE_LABELS: Record<ChatbotToolPermissionMode, string> = {
  off: "Tắt",
  everyone: "Bật cho thành viên",
  admin: "Chỉ dùng cho Admin",
  role: "Chỉ dùng cho 1 Role cụ thể",
};

export function ToolsSelector({
  guildId,
  toolPermissions,
  onChangePermission,
}: Props) {
  return (
    <div className="space-y-3">
      <Label className="text-sm font-semibold flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
          7
        </span>
        Công cụ AI được phép gọi & Phân quyền (RBAC)
      </Label>
      <p className="text-xs text-muted-foreground">
        Hệ thống luôn truyền cứng danh tính người nhắn và kiểm tra quyền ở 2 lớp
        (Prompt + Runtime) để chống Prompt Injection.
      </p>
      <div className="space-y-2">
        {CHATBOT_TOOLS.map((tool) => {
          const perm: ChatbotToolPermission = toolPermissions[tool.id] ?? {
            mode: "off",
            roleId: null,
          };
          return (
            <div
              key={tool.id}
              className="flex flex-col gap-3 rounded-xl border p-3 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{tool.label}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {tool.id}
                  </span>
                  {tool.risky && (
                    <Badge
                      variant="outline"
                      className="gap-1 border-amber-500/40 text-amber-600 dark:text-amber-400 text-[10px]"
                    >
                      <ShieldAlert className="h-3 w-3" />
                      Nhạy cảm
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {tool.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Select
                  value={perm.mode}
                  onValueChange={(v) => {
                    const mode = v as ChatbotToolPermissionMode;
                    onChangePermission(tool.id, {
                      mode,
                      roleId: mode === "role" ? perm.roleId ?? null : null,
                    });
                  }}
                >
                  <SelectTrigger className="w-52 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(
                      Object.keys(MODE_LABELS) as ChatbotToolPermissionMode[]
                    ).map((m) => (
                      <SelectItem key={m} value={m} className="text-xs">
                        {MODE_LABELS[m]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {perm.mode === "role" && (
                  <div className="w-48">
                    <GuildRoleSelect
                      guildId={guildId}
                      value={perm.roleId ?? null}
                      placeholder="Chọn Role..."
                      onChange={(roleId) =>
                        onChangePermission(tool.id, { mode: "role", roleId })
                      }
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
