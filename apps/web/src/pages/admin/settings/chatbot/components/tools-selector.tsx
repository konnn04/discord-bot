import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GuildRoleSelect } from "@/components/shared/guild-selects";
import {
  ChevronDown,
  ChevronRight,
  Gamepad2,
  Music,
  Search,
  Server,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  CHATBOT_TOOLS,
  type ChatbotToolMeta,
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
  everyone: "Thành viên",
  admin: "Chỉ Admin",
  role: "1 Role cụ thể",
};

interface ToolGroupDef {
  id: string;
  label: string;
  icon: typeof Wrench;
  toolIds: string[];
  defaultOpen?: boolean;
}

const TOOL_GROUPS: ToolGroupDef[] = [
  {
    id: "utility",
    label: "Tiện ích & Trợ giúp",
    icon: Wrench,
    toolIds: [
      "get_bot_help",
      "web_search",
      "read_web_page",
      "generate_image",
      "draw_svg",
      "generate_chiptune",
      "create_file",
      "create_zip",
      "get_chat_history",
      "search_memory",
    ],
    defaultOpen: true,
  },
  {
    id: "music",
    label: "Âm nhạc",
    icon: Music,
    toolIds: [
      "play_music",
      "skip_music",
      "pause_music",
      "resume_music",
      "stop_music",
      "now_playing",
    ],
  },
  {
    id: "game",
    label: "Game & Giftcode",
    icon: Gamepad2,
    toolIds: ["get_giftcode", "crawl_giftcode"],
  },
  {
    id: "info",
    label: "Thông tin Server & XP",
    icon: Server,
    toolIds: [
      "guild_info",
      "list_members",
      "member_info",
      "get_user_activity",
      "get_voice_members",
      "get_xp_rank",
      "get_leaderboard",
    ],
  },
  {
    id: "admin",
    label: "Quản trị & Voice (Nhạy cảm)",
    icon: ShieldAlert,
    toolIds: [
      "move_voice_members",
      "change_nickname",
      "rename_voice_channel",
      "set_voice_bitrate",
    ],
  },
];

export function ToolsSelector({
  guildId,
  toolPermissions,
  onChangePermission,
}: Props) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "enabled" | "off" | "risky">(
    "all",
  );
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    utility: true,
  });

  const enabledCount = useMemo(
    () =>
      CHATBOT_TOOLS.filter(
        (t) => (toolPermissions[t.id]?.mode ?? "off") !== "off",
      ).length,
    [toolPermissions],
  );

  const groupedTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    const assignedIds = new Set(TOOL_GROUPS.flatMap((g) => g.toolIds));
    const extras = CHATBOT_TOOLS.filter((t) => !assignedIds.has(t.id));

    const groups = TOOL_GROUPS.map((g) => ({
      ...g,
      tools: g.toolIds
        .map((id) => CHATBOT_TOOLS.find((t) => t.id === id))
        .filter((t): t is ChatbotToolMeta => Boolean(t)),
    }));

    if (extras.length > 0) {
      groups.push({
        id: "other",
        label: "Công cụ khác",
        icon: Wrench,
        toolIds: extras.map((e) => e.id),
        tools: extras,
      });
    }

    return groups
      .map((g) => ({
        ...g,
        filteredTools: g.tools.filter((tool) => {
          const mode = toolPermissions[tool.id]?.mode ?? "off";
          if (filter === "enabled" && mode === "off") return false;
          if (filter === "off" && mode !== "off") return false;
          if (filter === "risky" && !tool.risky) return false;
          if (q) {
            const hay =
              `${tool.label} ${tool.id} ${tool.description}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        }),
      }))
      .filter((g) => g.filteredTools.length > 0);
  }, [search, filter, toolPermissions]);

  const toggleGroup = (id: string) =>
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  const expandAll = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const g of TOOL_GROUPS) next[g.id] = open;
    setOpenGroups(next);
  };

  return (
    <div className="space-y-4">
      {/* Compact Header & Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold">
              Phân quyền Công cụ AI (RBAC)
            </h3>
            <Badge variant="secondary" className="text-xs">
              {enabledCount}/{CHATBOT_TOOLS.length} đang bật
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Truyền cứng danh tính người nhắn và kiểm tra quyền 2 lớp (Prompt +
            Runtime) chống Prompt Injection.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => expandAll(true)}
          >
            Mở tất cả
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => expandAll(false)}
          >
            Thu gọn
          </Button>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Tìm công cụ theo tên hoặc ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 pl-8 text-sm"
          />
        </div>
        <div className="flex items-center gap-1">
          {(
            [
              ["all", "Tất cả"],
              ["enabled", "Đang bật"],
              ["off", "Đang tắt"],
              ["risky", "Nhạy cảm"],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={filter === id ? "secondary" : "ghost"}
              className="h-9 text-xs"
              onClick={() => setFilter(id)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {/* Grouped Collapsible Tool Lists */}
      {groupedTools.length === 0 ? (
        <div className="rounded-xl border border-dashed py-8 text-center text-xs text-muted-foreground">
          Không tìm thấy công cụ nào khớp bộ lọc.
        </div>
      ) : (
        <div className="space-y-2.5">
          {groupedTools.map((group) => {
            const Icon = group.icon;
            const isSearching = Boolean(search.trim()) || filter !== "all";
            const isOpen = isSearching || Boolean(openGroups[group.id]);
            const activeInGroup = group.tools.filter(
              (t) => (toolPermissions[t.id]?.mode ?? "off") !== "off",
            ).length;

            return (
              <Collapsible
                key={group.id}
                open={isOpen}
                onOpenChange={() => toggleGroup(group.id)}
                className="rounded-xl border bg-card/40"
              >
                <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-muted/40">
                  <div className="flex items-center gap-2.5">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                    <Icon className="h-4 w-4 text-primary" />
                    <span className="text-sm font-medium">{group.label}</span>
                  </div>
                  <Badge
                    variant={activeInGroup > 0 ? "default" : "secondary"}
                    className="text-[11px]"
                  >
                    {activeInGroup}/{group.tools.length} bật
                  </Badge>
                </CollapsibleTrigger>

                <CollapsibleContent className="border-t divide-y">
                  {group.filteredTools.map((tool) => {
                    const perm: ChatbotToolPermission = toolPermissions[
                      tool.id
                    ] ?? {
                      mode: "off",
                      roleId: null,
                    };
                    return (
                      <div
                        key={tool.id}
                        className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium">
                              {tool.label}
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {tool.id}
                            </span>
                            {tool.risky && (
                              <Badge
                                variant="outline"
                                className="gap-1 border-amber-500/40 text-[10px] text-amber-500"
                              >
                                <ShieldAlert className="h-2.5 w-2.5" />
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
                                roleId:
                                  mode === "role" ? perm.roleId ?? null : null,
                              });
                            }}
                          >
                            <SelectTrigger className="h-8 w-40 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {(
                                Object.keys(
                                  MODE_LABELS,
                                ) as ChatbotToolPermissionMode[]
                              ).map((m) => (
                                <SelectItem
                                  key={m}
                                  value={m}
                                  className="text-xs"
                                >
                                  {MODE_LABELS[m]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          {perm.mode === "role" && (
                            <div className="w-44">
                              <GuildRoleSelect
                                guildId={guildId}
                                value={perm.roleId ?? null}
                                placeholder="Chọn Role..."
                                onChange={(roleId) =>
                                  onChangePermission(tool.id, {
                                    mode: "role",
                                    roleId,
                                  })
                                }
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      )}
    </div>
  );
}
