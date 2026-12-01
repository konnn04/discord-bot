import type { ChatbotToolPermission } from 'shared/src/types/settings.types';

export interface ProviderInfo {
  id: 'agentrouter' | 'gemini' | 'deepseek';
  name: string;
  desc: string;
  hasSystemKey: boolean;
  defaultBaseUrl: string;
  models: string[];
}

export interface ChatbotConfigData {
  providers: ProviderInfo[];
  systemDefaults: {
    provider: 'agentrouter' | 'gemini' | 'deepseek';
    agentrouterModel: string;
    agentrouterBaseUrl: string;
  };
}

export interface ChatbotFormState {
  enabled: boolean;
  provider: 'agentrouter' | 'gemini' | 'deepseek';
  model: string;
  apiKey: string;
  baseUrl: string;
  allowedTools: string[];
  toolPermissions: Record<string, ChatbotToolPermission>;
  readImages: boolean;
  compressImages: boolean;
  historyLimit: number;
  maxToolRounds: number;
  maxToolsPerRound: number;
  maxReplyChunkLength: number;
  ragEnabled: boolean;
  ragTopK: number;
  ragMinScore: number;
  ragAutoRemember: boolean;
  persona: string;
  braveApiKey: string;
}

export interface TestResult {
  success: boolean;
  reply?: string;
  error?: string;
  latencyMs?: number;
  provider?: string;
  model?: string;
}

export const POPULAR_MODELS: Record<
  'agentrouter' | 'gemini' | 'deepseek',
  { name: string; tag?: string }[]
> = {
  agentrouter: [{ name: 'deepseek/deepseek-v4-flash:free', tag: 'Free' }],
  gemini: [
    { name: 'gemini-2.5-flash', tag: 'Nhanh' },
    { name: 'gemini-2.5-pro', tag: 'Thông minh' },
    { name: 'gemini-flash-lite-latest', tag: 'Tiết kiệm' },
  ],
  deepseek: [
    { name: 'deepseek-chat', tag: 'V3' },
    { name: 'deepseek-reasoner', tag: 'R1' },
  ],
};
