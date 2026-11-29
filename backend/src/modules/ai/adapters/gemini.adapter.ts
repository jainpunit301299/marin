import { ProviderError } from '../../../utils/errors';
import type { IAIProviderAdapter, AIExecutionContext } from '../ai.interface';
import type {
  AIAnalysisRequest,
  AIAnalysisResponse,
  AIModelDescriptor,
  AIProviderCapabilities,
  AIProviderCatalogEntry,
} from '../../../shared';

const GEMINI_MODELS: AIModelDescriptor[] = [
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    contextWindow: 1000000,
    supportsJsonMode: true,
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    contextWindow: 1000000,
    supportsJsonMode: true,
  },
];

export class GoogleGeminiAdapter implements IAIProviderAdapter {
  readonly providerId = 'google_gemini' as const;
  readonly displayName = 'Google Gemini';
  readonly description =
    'Provider-independent adapter for Google Gemini trade coaching, journal synthesis, and strategy feedback.';
  readonly capabilities: AIProviderCapabilities = {
    canExecuteTrades: false,
    supportedFeatures: ['trade_review', 'journal_analysis', 'risk_feedback', 'strategy_analysis'],
    supportsStreaming: true,
    supportsSystemPrompt: true,
    supportsVision: true,
  };

  getCatalogEntry(): AIProviderCatalogEntry {
    return {
      providerId: this.providerId,
      displayName: this.displayName,
      description: this.description,
      models: GEMINI_MODELS,
      capabilities: this.capabilities,
    };
  }

  validateModel(modelId: string): boolean {
    return GEMINI_MODELS.some((m) => m.id === modelId);
  }

  async analyze(
    request: AIAnalysisRequest,
    context: AIExecutionContext
  ): Promise<AIAnalysisResponse> {
    if (!context.apiKey) {
      throw new ProviderError('Gemini API key is not configured.', 'PROVIDER_ERROR', 400);
    }
    const timeoutMs = context.settings.timeoutMs ?? 20000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        context.modelId
      )}:generateContent`;

      const response = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': context.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: 'You are PTRM Trading Intelligence. Provide objective risk and journal analysis only. Never recommend live execution bypasses.',
              },
            ],
          },
          contents: [
            {
              role: 'user',
              parts: [
                ...(request.attachments ?? []).map((att) => ({
                  inlineData: {
                    mimeType: att.mimeType,
                    data: att.base64Data,
                  },
                })),
                {
                  text: request.context
                    ? `${request.prompt}\n\nContext:\n${JSON.stringify(request.context)}`
                    : request.prompt,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: context.settings.temperature ?? 0.2,
            maxOutputTokens: context.settings.maxTokens ?? 1024,
          },
        }),
      });

      if (response.status === 429) {
        throw new ProviderError('Gemini rate limit exceeded.', 'PROVIDER_RATE_LIMIT', 429);
      }
      if (response.status === 401 || response.status === 403) {
        throw new ProviderError('Gemini authentication failed.', 'PROVIDER_ERROR', 502);
      }
      if (response.status >= 500) {
        throw new ProviderError('Gemini service is unavailable.', 'PROVIDER_UNAVAILABLE', 503);
      }
      if (!response.ok) {
        throw new ProviderError(
          `Gemini request failed with status ${response.status}`,
          'PROVIDER_ERROR',
          502
        );
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

      return {
        providerId: this.providerId,
        modelId: context.modelId,
        task: request.task,
        summary: text,
        usage: {
          inputTokens: data.usageMetadata?.promptTokenCount,
          outputTokens: data.usageMetadata?.candidatesTokenCount,
        },
        generatedAt: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if ((err as Error).name === 'AbortError') {
        throw new ProviderError('Gemini request timed out.', 'PROVIDER_TIMEOUT', 504);
      }
      throw new ProviderError('Failed to reach Gemini service.', 'PROVIDER_UNAVAILABLE', 503);
    } finally {
      clearTimeout(timer);
    }
  }

  async healthCheck(context: AIExecutionContext) {
    const start = Date.now();
    if (!context.apiKey) {
      return { ok: false, latencyMs: 0, message: 'API key missing' };
    }
    return {
      ok: true,
      latencyMs: Date.now() - start,
      message: 'Gemini adapter configured (no outbound call made in Phase 1 health check).',
    };
  }
}
