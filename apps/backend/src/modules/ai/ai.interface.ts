import type {
  AIAnalysisRequest,
  AIAnalysisResponse,
  AIProviderCapabilities,
  AIProviderCatalogEntry,
  AIProviderId,
  AIProviderSettings,
} from '@ptrm/shared';

export interface AIExecutionContext {
  apiKey: string;
  modelId: string;
  settings: AIProviderSettings;
}

export interface IAIProviderAdapter {
  readonly providerId: AIProviderId;
  readonly displayName: string;
  readonly description: string;
  readonly capabilities: AIProviderCapabilities;
  getCatalogEntry(): AIProviderCatalogEntry;
  validateModel(modelId: string): boolean;
  analyze(request: AIAnalysisRequest, context: AIExecutionContext): Promise<AIAnalysisResponse>;
  healthCheck(context: AIExecutionContext): Promise<{ ok: boolean; latencyMs: number; message?: string }>;
}
