export type AIProviderId = 'anthropic_claude' | 'google_gemini';

export type AICapability =
  | 'trade_review'
  | 'journal_analysis'
  | 'risk_feedback'
  | 'strategy_analysis';

export interface AIModelDescriptor {
  id: string;
  label: string;
  contextWindow: number;
  supportsJsonMode: boolean;
}

export interface AIProviderCapabilities {
  canExecuteTrades: false; // Strictly disabled in architecture & Phase 1
  supportedFeatures: AICapability[];
  supportsStreaming: boolean;
  supportsSystemPrompt: boolean;
  supportsVision?: boolean;
}

export interface AIProviderCatalogEntry {
  providerId: AIProviderId;
  displayName: string;
  description: string;
  models: AIModelDescriptor[];
  capabilities: AIProviderCapabilities;
}

export interface AIProviderSettings {
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface AIProviderConfigView {
  id: string;
  providerId: AIProviderId;
  displayName: string;
  modelId: string;
  hasApiKey: boolean;
  keyHint: string | null;
  settings: AIProviderSettings;
  isDefault: boolean;
  isEnabled: boolean;
  updatedAt: string;
}

export interface AIAttachment {
  mimeType: string;
  base64Data: string;
  caption?: string;
}

export interface AIAnalysisRequest {
  task: AICapability;
  prompt: string;
  context?: Record<string, unknown>;
  attachments?: AIAttachment[];
  providerConfigId?: string;
}

export interface AIAnalysisResponse {
  providerId: AIProviderId;
  modelId: string;
  task: AICapability;
  summary: string;
  structuredOutput?: Record<string, unknown>;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
  generatedAt: string;
}
