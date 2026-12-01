import { useState, useEffect, useMemo } from "react";
import { useOutletContext, useSearchParams } from "react-router-dom";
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
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { API_ROUTES } from "@/lib/routes";
import {
  CHATBOT_TOOLS,
  resolveToolPermission,
  type ChatbotToolPermission,
  type GuildSettings,
} from "shared/src/types/settings.types";
import { DEFAULT_CHATBOT_PERSONA } from "shared/src/constants/chatbot-default";
import {
  Bot,
  Brain,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  RotateCcw,
  Sliders,
  Sparkles,
  Wrench,
} from "lucide-react";

import type {
  ChatbotConfigData,
  ChatbotFormState,
  TestResult,
} from "./chatbot/types";
import { ProviderSelector } from "./chatbot/components/provider-selector";
import { CredentialsSection } from "./chatbot/components/credentials-section";
import { ModelSelector } from "./chatbot/components/model-selector";
import { ConnectionTester } from "./chatbot/components/connection-tester";
import { VisionSection } from "./chatbot/components/vision-section";
import { ToolsSelector } from "./chatbot/components/tools-selector";
import { MemorySettings } from "./memory";
import { FloatingSaveBar } from "@/components/shared/floating-save-bar";
import { UnsavedChangesDialog } from "@/components/shared/unsaved-changes-dialog";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";

type Ctx = {
  data: GuildSettings;
  setData: (d: GuildSettings) => void;
  guildId: string;
};

type SubTabId = "connection" | "persona" | "tools" | "memory";

function buildInitialToolPermissions(
  chatbot: GuildSettings["chatbot"] | undefined,
): Record<string, ChatbotToolPermission> {
  const map: Record<string, ChatbotToolPermission> = {};
  for (const tool of CHATBOT_TOOLS) {
    map[tool.id] = resolveToolPermission(chatbot, tool.id);
  }
  return map;
}

export function ChatbotSettings() {
  const { data, setData, guildId } = useOutletContext<Ctx>();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get("tab");
  const activeSubTab: SubTabId =
    rawTab === "persona" || rawTab === "tools" || rawTab === "memory"
      ? rawTab
      : "connection";

  const savedChatbot = data.chatbot;
  const initialFormState: ChatbotFormState = useMemo(
    () => ({
      enabled: savedChatbot?.enabled ?? false,
      provider:
        (savedChatbot?.provider as "agentrouter" | "gemini" | "deepseek") ||
        "agentrouter",
      model: savedChatbot?.model ?? "",
      apiKey: savedChatbot?.apiKey ?? "",
      baseUrl: savedChatbot?.baseUrl ?? "",
      allowedTools: savedChatbot?.allowedTools ?? [],
      toolPermissions: buildInitialToolPermissions(savedChatbot),
      readImages: savedChatbot?.readImages ?? true,
      compressImages: savedChatbot?.compressImages ?? true,
      historyLimit: savedChatbot?.historyLimit ?? 10,
      maxToolRounds: savedChatbot?.maxToolRounds ?? 3,
      maxToolsPerRound: savedChatbot?.maxToolsPerRound ?? 5,
      maxReplyChunkLength: savedChatbot?.maxReplyChunkLength ?? 1500,
      ragEnabled: savedChatbot?.rag?.enabled ?? true,
      ragTopK: savedChatbot?.rag?.topK ?? 8,
      ragMinScore: savedChatbot?.rag?.minScore ?? 0.35,
      ragAutoRemember: savedChatbot?.rag?.autoRemember ?? true,
      persona: savedChatbot?.persona ?? "",
      braveApiKey: savedChatbot?.braveApiKey ?? "",
    }),
    [savedChatbot],
  );

  const [formState, setFormState] =
    useState<ChatbotFormState>(initialFormState);
  const [config, setConfig] = useState<ChatbotConfigData | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [fetchedModelsMap, setFetchedModelsMap] = useState<
    Record<string, string[]>
  >({});

  // Progressive disclosure toggles (collapsed by default to keep UI clean)
  const [openCredentials, setOpenCredentials] = useState(false);
  const [openVision, setOpenVision] = useState(false);
  const [openSearch, setOpenSearch] = useState(false);
  const [showBraveKey, setShowBraveKey] = useState(false);
  const [openAdvancedParams, setOpenAdvancedParams] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const [prevInitialFormState, setPrevInitialFormState] =
    useState(initialFormState);
  if (prevInitialFormState !== initialFormState) {
    setPrevInitialFormState(initialFormState);
    setFormState(initialFormState);
  }

  useEffect(() => {
    let mounted = true;
    async function loadConfig() {
      setLoadingConfig(true);
      try {
        const res = await api.get<ChatbotConfigData>(
          API_ROUTES.GUILD_CHATBOT_CONFIG(guildId),
        );
        if (mounted && res) setConfig(res);
      } catch (err) {
        console.error("Failed to load chatbot config:", err);
      } finally {
        if (mounted) setLoadingConfig(false);
      }
    }
    void loadConfig();
    return () => {
      mounted = false;
    };
  }, [guildId]);

  const currentProviderInfo = config?.providers.find(
    (p) => p.id === formState.provider,
  );

  const availableModels = useMemo(() => {
    const list = [
      ...(fetchedModelsMap[formState.provider] || []),
      ...(currentProviderInfo?.models || []),
    ];
    return Array.from(new Set(list.filter(Boolean)));
  }, [formState.provider, fetchedModelsMap, currentProviderInfo]);

  const enabledToolsCount = useMemo(
    () =>
      Object.values(formState.toolPermissions).filter((p) => p.mode !== "off")
        .length,
    [formState.toolPermissions],
  );

  const isDirty = useMemo(
    () => JSON.stringify(formState) !== JSON.stringify(initialFormState),
    [formState, initialFormState],
  );

  const handleProviderSelect = (
    provider: "agentrouter" | "gemini" | "deepseek",
  ) => {
    if (provider === formState.provider) return;
    const pInfo = config?.providers.find((p) => p.id === provider);
    const defaultModel =
      pInfo?.models[0] ||
      (provider === "gemini"
        ? "gemini-2.5-flash"
        : provider === "deepseek"
          ? "deepseek-chat"
          : "deepseek/deepseek-v4-flash:free");

    setFormState((prev) => ({
      ...prev,
      provider,
      model: defaultModel,
      apiKey: "",
      baseUrl: "",
    }));
    setTestResult(null);
  };

  const handleClearCredentials = () => {
    setFormState((prev) => ({ ...prev, apiKey: "", baseUrl: "" }));
    toast.info(
      "Đã xóa API Key & Base URL — sẽ dùng mặc định từ ENV sau khi lưu.",
    );
  };

  const handleFetchModels = async () => {
    setIsRefreshingModels(true);
    try {
      const res = await api.post<{ provider: string; models: string[] }>(
        API_ROUTES.GUILD_CHATBOT_MODELS(guildId),
        {
          provider: formState.provider,
          apiKey: formState.apiKey.trim() || undefined,
          baseUrl: formState.baseUrl.trim() || undefined,
        },
      );

      if (res?.models?.length) {
        const fetched = res.models;
        setFetchedModelsMap((prev) => ({
          ...prev,
          [formState.provider]: fetched,
        }));
        if (!formState.model || !fetched.includes(formState.model)) {
          setFormState((prev) => ({ ...prev, model: fetched[0] }));
        }
        toast.success(`Đã tải ${fetched.length} model từ API!`);
      } else {
        toast.info("API không trả về model khả dụng");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể lấy model từ API",
      );
    } finally {
      setIsRefreshingModels(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await api.post<TestResult>(
        API_ROUTES.GUILD_CHATBOT_TEST(guildId),
        {
          provider: formState.provider,
          model: formState.model.trim() || undefined,
          apiKey: formState.apiKey.trim() || undefined,
          baseUrl: formState.baseUrl.trim() || undefined,
        },
      );

      setTestResult(res);
      if (res.success) {
        toast.success(`Kết nối thành công! (${res.latencyMs}ms)`);
      } else {
        toast.error(res.error || "Kết nối thất bại");
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Lỗi khi kiểm tra kết nối";
      setTestResult({ success: false, error: msg });
      toast.error(msg);
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const derivedAllowedTools = Object.entries(formState.toolPermissions)
        .filter(([, perm]) => perm.mode !== "off")
        .map(([id]) => id);

      const payload: GuildSettings["chatbot"] = {
        enabled: formState.enabled,
        provider: formState.provider,
        model: formState.model.trim() || undefined,
        apiKey: formState.apiKey.trim() || undefined,
        baseUrl: formState.baseUrl.trim() || undefined,
        allowedTools: derivedAllowedTools,
        toolPermissions: formState.toolPermissions,
        readImages: formState.readImages,
        compressImages: formState.compressImages,
        historyLimit: Math.min(50, Math.max(0, formState.historyLimit)),
        maxToolRounds: Math.min(5, Math.max(1, formState.maxToolRounds)),
        maxToolsPerRound: Math.min(10, Math.max(1, formState.maxToolsPerRound)),
        maxReplyChunkLength: Math.min(
          1950,
          Math.max(500, formState.maxReplyChunkLength),
        ),
        rag: {
          enabled: formState.ragEnabled,
          topK: Math.min(20, Math.max(1, formState.ragTopK)),
          minScore: Math.min(0.95, Math.max(0.05, formState.ragMinScore)),
          autoRemember: formState.ragAutoRemember,
        },
        persona: formState.persona.trim() || undefined,
        braveApiKey: formState.braveApiKey.trim() || undefined,
      };

      await api.put(API_ROUTES.GUILD_SETTINGS(guildId), { chatbot: payload });
      setData({ ...data, chatbot: payload });
      toast.success("Đã lưu cấu hình Chat với AI!");
      setTestResult(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lưu cài đặt thất bại");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    setFormState(initialFormState);
    setTestResult(null);
    toast.info("Đã khôi phục cài đặt trước đó");
  };

  const handleChangeToolPermission = (
    id: string,
    perm: ChatbotToolPermission,
  ) => {
    setFormState((prev) => ({
      ...prev,
      toolPermissions: {
        ...prev.toolPermissions,
        [id]: perm,
      },
    }));
  };

  const blocker = useUnsavedChangesGuard(isDirty);

  return (
    <div className="space-y-5 pb-32">
      {/* Compact Master Status Header */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Bot className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Chat với AI</span>
                <Badge
                  variant={formState.enabled ? "default" : "secondary"}
                  className="text-[11px]"
                >
                  {formState.enabled ? "Đang bật" : "Đang tắt"}
                </Badge>
                {loadingConfig && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <Badge variant="outline" className="font-mono text-[10px]">
                  {formState.provider} • {formState.model || "mặc định"}
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  {enabledToolsCount}/{CHATBOT_TOOLS.length} công cụ
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  RAG: {formState.ragEnabled ? "Bật" : "Tắt"}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Label htmlFor="ai-master-switch" className="text-xs text-muted-foreground">
              Trạng thái
            </Label>
            <Switch
              id="ai-master-switch"
              checked={formState.enabled}
              onCheckedChange={(enabled) =>
                setFormState((prev) => ({ ...prev, enabled }))
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Organized 4-Tab Workspace */}
      <Tabs
        value={activeSubTab}
        onValueChange={(v) =>
          setSearchParams(v === "connection" ? {} : { tab: v })
        }
      >
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="connection" className="gap-1.5 text-xs sm:text-sm">
            <Bot className="h-3.5 w-3.5" />
            Kết nối & Model
          </TabsTrigger>
          <TabsTrigger value="persona" className="gap-1.5 text-xs sm:text-sm">
            <Sparkles className="h-3.5 w-3.5" />
            Tính cách & Tham số
          </TabsTrigger>
          <TabsTrigger value="tools" className="gap-1.5 text-xs sm:text-sm">
            <Wrench className="h-3.5 w-3.5" />
            Công cụ ({enabledToolsCount})
          </TabsTrigger>
          <TabsTrigger value="memory" className="gap-1.5 text-xs sm:text-sm">
            <Brain className="h-3.5 w-3.5" />
            Ký ức RAG
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: Connection & Model */}
        <TabsContent value="connection" className="mt-4 space-y-4">
          {!formState.enabled ? (
            <Card className="border-dashed p-8 text-center text-sm text-muted-foreground">
              Bật công tắc <strong>Chat với AI</strong> ở trên để cấu hình nguồn AI và mô hình.
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-base">Nguồn AI & Mô hình</CardTitle>
                <CardDescription>
                  Chọn nhà cung cấp, model và kiểm tra kết nối nhanh. Các tùy chọn ít thay đổi được thu gọn bên dưới.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <ProviderSelector
                  currentProvider={formState.provider}
                  providers={config?.providers ?? []}
                  onSelect={handleProviderSelect}
                />

                <ModelSelector
                  provider={formState.provider}
                  model={formState.model}
                  availableModels={availableModels}
                  isRefreshingModels={isRefreshingModels}
                  onFetchModels={handleFetchModels}
                  onChangeModel={(model) =>
                    setFormState((prev) => ({ ...prev, model }))
                  }
                />

                <ConnectionTester
                  isTesting={isTesting}
                  testResult={testResult}
                  onTest={handleTestConnection}
                />

                {/* Collapsible: API Key & Base URL */}
                <Collapsible
                  open={openCredentials}
                  onOpenChange={setOpenCredentials}
                  className="rounded-xl border bg-muted/15"
                >
                  <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-muted/40">
                    <div className="flex items-center gap-2">
                      {openCredentials ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                      <KeyRound className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium">
                        Tùy chỉnh API Key & Base URL
                      </span>
                    </div>
                    <Badge variant="outline" className="text-[11px]">
                      {formState.apiKey.trim()
                        ? "Đang dùng Key riêng"
                        : currentProviderInfo?.hasSystemKey
                          ? "Dùng ENV hệ thống"
                          : "Chưa có Key"}
                    </Badge>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="border-t p-4">
                    <CredentialsSection
                      provider={formState.provider}
                      apiKey={formState.apiKey}
                      baseUrl={formState.baseUrl}
                      hasSystemKey={currentProviderInfo?.hasSystemKey}
                      onChangeApiKey={(apiKey) =>
                        setFormState((prev) => ({ ...prev, apiKey }))
                      }
                      onChangeBaseUrl={(baseUrl) =>
                        setFormState((prev) => ({ ...prev, baseUrl }))
                      }
                      onClear={handleClearCredentials}
                    />
                  </CollapsibleContent>
                </Collapsible>

                {/* Collapsible: Vision & Image Compression */}
                <Collapsible
                  open={openVision}
                  onOpenChange={setOpenVision}
                  className="rounded-xl border bg-muted/15"
                >
                  <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-muted/40">
                    <div className="flex items-center gap-2">
                      {openVision ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                      <Eye className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium">
                        Xử lý Hình ảnh (Vision & Nén ảnh)
                      </span>
                    </div>
                    <Badge variant="outline" className="text-[11px]">
                      Vision: {formState.readImages ? "Bật" : "Tắt"} • Nén:{" "}
                      {formState.compressImages ? "Bật" : "Tắt"}
                    </Badge>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="border-t p-4">
                    <VisionSection
                      readImages={formState.readImages}
                      compressImages={formState.compressImages}
                      onChangeReadImages={(readImages) =>
                        setFormState((prev) => ({ ...prev, readImages }))
                      }
                      onChangeCompressImages={(compressImages) =>
                        setFormState((prev) => ({ ...prev, compressImages }))
                      }
                    />
                  </CollapsibleContent>
                </Collapsible>

                {/* Collapsible: Brave Search API Key */}
                <Collapsible
                  open={openSearch}
                  onOpenChange={setOpenSearch}
                  className="rounded-xl border bg-muted/15"
                >
                  <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-muted/40">
                    <div className="flex items-center gap-2">
                      {openSearch ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                      <Globe className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium">
                        Tìm kiếm Internet (Brave Search API)
                      </span>
                    </div>
                    <Badge variant="outline" className="text-[11px]">
                      {formState.braveApiKey.trim()
                        ? "Đã cấu hình Key riêng"
                        : "Dùng ENV / Chưa đặt"}
                    </Badge>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="border-t p-4 space-y-3">
                    <p className="text-xs text-muted-foreground">
                      Nhập Brave Search API Key để bật công cụ{" "}
                      <code className="font-mono">web_search</code> cho AI tra cứu
                      Internet. Bỏ trống sẽ tự dùng biến{" "}
                      <code className="font-mono">SEARCH_BRAVE_API_KEY</code> trong{" "}
                      <code>.env</code>. Nhớ bật quyền cho công cụ{" "}
                      <strong>Tìm kiếm Internet (Brave Search)</strong> ở tab{" "}
                      <strong>Công cụ</strong>.
                    </p>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Input
                          type={showBraveKey ? "text" : "password"}
                          placeholder="BSA..."
                          value={formState.braveApiKey}
                          onChange={(e) =>
                            setFormState((prev) => ({
                              ...prev,
                              braveApiKey: e.target.value,
                            }))
                          }
                          className="pr-9 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowBraveKey((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          aria-label="Hiện/ẩn Brave API Key"
                        >
                          {showBraveKey ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {formState.braveApiKey && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setFormState((prev) => ({
                              ...prev,
                              braveApiKey: "",
                            }))
                          }
                        >
                          Xóa Key
                        </Button>
                      )}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* TAB 2: Persona & Advanced Parameters */}
        <TabsContent value="persona" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Mô tả Chatbot (Tính cách & Cách xưng hô)
                  </CardTitle>
                  <CardDescription>
                    Lưu riêng theo từng server. Để trống sẽ tự dùng prompt mặc định của hệ thống.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() =>
                    setFormState((prev) => ({
                      ...prev,
                      persona: DEFAULT_CHATBOT_PERSONA,
                    }))
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Điền mẫu mặc định
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Textarea
                  rows={6}
                  maxLength={2000}
                  placeholder={DEFAULT_CHATBOT_PERSONA}
                  value={formState.persona}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      persona: e.target.value,
                    }))
                  }
                />
                <div className="flex justify-end text-[11px] text-muted-foreground">
                  {formState.persona.length}/2000 ký tự
                </div>
              </div>

              {/* Collapsible: Advanced Numeric & RAG Params */}
              <Collapsible
                open={openAdvancedParams}
                onOpenChange={setOpenAdvancedParams}
                className="rounded-xl border bg-muted/15"
              >
                <CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-muted/40">
                  <div className="flex items-center gap-2">
                    {openAdvancedParams ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                    <Sliders className="h-4 w-4 text-primary" />
                    <span className="text-sm font-medium">
                      Tham số nâng cao (Ngữ cảnh, Tool Calling & RAG)
                    </span>
                  </div>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    History: {formState.historyLimit} • Rounds:{" "}
                    {formState.maxToolRounds} • RAG Top-{formState.ragTopK}
                  </Badge>
                </CollapsibleTrigger>

                <CollapsibleContent className="border-t p-4 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="ai-history" className="text-xs">
                        Số tin nhắn lịch sử (0–50)
                      </Label>
                      <Input
                        id="ai-history"
                        type="number"
                        min={0}
                        max={50}
                        value={formState.historyLimit}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            historyLimit: parseInt(e.target.value, 10) || 10,
                          }))
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="ai-rounds" className="text-xs">
                        Chu kỳ gọi hàm tối đa (1–5)
                      </Label>
                      <Input
                        id="ai-rounds"
                        type="number"
                        min={1}
                        max={5}
                        value={formState.maxToolRounds}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            maxToolRounds: parseInt(e.target.value, 10) || 3,
                          }))
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="ai-tools-round" className="text-xs">
                        Số hàm tối đa / chu kỳ (1–10)
                      </Label>
                      <Input
                        id="ai-tools-round"
                        type="number"
                        min={1}
                        max={10}
                        value={formState.maxToolsPerRound}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            maxToolsPerRound: parseInt(e.target.value, 10) || 5,
                          }))
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="ai-chunk" className="text-xs">
                        Giới hạn ký tự / tin (500–1950)
                      </Label>
                      <Input
                        id="ai-chunk"
                        type="number"
                        min={500}
                        max={1950}
                        value={formState.maxReplyChunkLength}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            maxReplyChunkLength:
                              parseInt(e.target.value, 10) || 1500,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex items-center justify-between gap-2 rounded-lg border p-2.5">
                      <Label htmlFor="rag-enabled" className="text-xs">
                        Bật RAG Retrieval
                      </Label>
                      <Switch
                        id="rag-enabled"
                        checked={formState.ragEnabled}
                        onCheckedChange={(ragEnabled) =>
                          setFormState((prev) => ({ ...prev, ragEnabled }))
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg border p-2.5">
                      <Label htmlFor="rag-auto" className="text-xs">
                        Tự động ghi nhớ mới
                      </Label>
                      <Switch
                        id="rag-auto"
                        checked={formState.ragAutoRemember}
                        onCheckedChange={(ragAutoRemember) =>
                          setFormState((prev) => ({ ...prev, ragAutoRemember }))
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="rag-topk" className="text-xs">
                        RAG Top-K ký ức (1–20)
                      </Label>
                      <Input
                        id="rag-topk"
                        type="number"
                        min={1}
                        max={20}
                        value={formState.ragTopK}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            ragTopK: parseInt(e.target.value, 10) || 8,
                          }))
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="rag-score" className="text-xs">
                        Ngưỡng tương đồng (0.05–0.95)
                      </Label>
                      <Input
                        id="rag-score"
                        type="number"
                        step="0.05"
                        min={0.05}
                        max={0.95}
                        value={formState.ragMinScore}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            ragMinScore: parseFloat(e.target.value) || 0.35,
                          }))
                        }
                      />
                    </div>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: Tools RBAC */}
        <TabsContent value="tools" className="mt-4">
          <Card>
            <CardContent className="p-4 sm:p-6">
              <ToolsSelector
                guildId={guildId}
                toolPermissions={formState.toolPermissions}
                onChangePermission={handleChangeToolPermission}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: RAG Memory */}
        <TabsContent value="memory" className="mt-4">
          <MemorySettings />
        </TabsContent>
      </Tabs>

      {activeSubTab !== "memory" && (
        <>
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
        </>
      )}
    </div>
  );
}
