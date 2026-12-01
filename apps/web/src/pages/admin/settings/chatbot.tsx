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
import { Bot, Brain, Loader2, RotateCcw, Sliders, Sparkles } from "lucide-react";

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
  const activeSubTab = searchParams.get("tab") === "memory" ? "memory" : "config";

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

  const isDirty = useMemo(() => {
    return JSON.stringify(formState) !== JSON.stringify(initialFormState);
  }, [formState, initialFormState]);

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
      // Keep legacy allowedTools synced with any tool whose mode !== 'off'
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
    <div className="space-y-6 pb-32">
      <Tabs
        value={activeSubTab}
        onValueChange={(v) => setSearchParams(v === "memory" ? { tab: "memory" } : {})}
      >
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="config" className="gap-1.5">
            <Bot className="h-4 w-4" />
            Cấu hình & Công cụ AI
          </TabsTrigger>
          <TabsTrigger value="memory" className="gap-1.5">
            <Brain className="h-4 w-4" />
            Ký ức AI (RAG Memory)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="config" className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <Bot className="h-5 w-5 text-primary" />
                  Cấu hình Chat với AI
                </CardTitle>
                {loadingConfig && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    Đang nạp cấu hình...
                  </span>
                )}
              </div>
              <CardDescription>
                Tự động trả lời khi được @tag trong Discord. Hỗ trợ Structured
                JSON I/O, RAG Memory trên PostgreSQL, gọi nhiều công cụ tuần tự
                và phân quyền chi tiết từng công cụ.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Master Switch */}
              <div className="flex items-center justify-between rounded-xl border p-4 bg-muted/20">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Label className="text-base font-semibold">
                      Bật Chat với AI
                    </Label>
                    <Badge
                      variant={formState.enabled ? "default" : "secondary"}
                      className="text-xs"
                    >
                      {formState.enabled ? "Đang bật" : "Đang tắt"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Cho phép bot phản hồi thông minh khi thành viên nhắc đến
                    (@tag) trong các kênh chat.
                  </p>
                </div>
                <Switch
                  checked={formState.enabled}
                  onCheckedChange={(enabled) =>
                    setFormState((prev) => ({ ...prev, enabled }))
                  }
                />
              </div>

              {formState.enabled && (
                <div className="space-y-6 animate-in fade-in-50 duration-200">
                  <ProviderSelector
                    currentProvider={formState.provider}
                    providers={config?.providers ?? []}
                    onSelect={handleProviderSelect}
                  />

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

                  {/* Mô tả Chatbot (Persona theo guild) */}
                  <div className="space-y-3 rounded-xl border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-sm font-semibold flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-primary" />
                        Mô tả Chatbot (Tính cách, cách xưng hô, thông tin riêng)
                      </Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 text-xs"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            persona: DEFAULT_CHATBOT_PERSONA,
                          }))
                        }
                      >
                        <RotateCcw className="h-3 w-3" />
                        Điền mẫu mặc định
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Lưu riêng theo từng server. Để trống nếu muốn dùng mô tả mặc định của hệ thống.
                    </p>
                    <Textarea
                      rows={5}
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

                  {/* Tham số AI & RAG */}
                  <div className="space-y-4 rounded-xl border p-4">
                    <Label className="text-sm font-semibold flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                        6
                      </span>
                      <Sliders className="h-4 w-4 text-primary" />
                      Tham số ngữ cảnh, Tool Calling & RAG Memory
                    </Label>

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
                          Số chu kỳ gọi hàm tối đa (1–5)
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
                              maxToolsPerRound:
                                parseInt(e.target.value, 10) || 5,
                            }))
                          }
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="ai-chunk" className="text-xs">
                          Giới hạn ký tự / tin nhắn (500–1950)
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

                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 pt-2 border-t">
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
                            setFormState((prev) => ({
                              ...prev,
                              ragAutoRemember,
                            }))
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
                  </div>

                  <ToolsSelector
                    guildId={guildId}
                    toolPermissions={formState.toolPermissions}
                    onChangePermission={handleChangeToolPermission}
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
        </TabsContent>

        <TabsContent value="memory" className="mt-6">
          <MemorySettings />
        </TabsContent>
      </Tabs>
    </div>
  );
}
