import { ProviderError } from '../../../utils/errors';
import type { IAIProviderAdapter, AIExecutionContext } from '../ai.interface';
import type {
  AIAnalysisRequest,
  AIAnalysisResponse,
  AIModelDescriptor,
  AIProviderCapabilities,
  AIProviderCatalogEntry,
} from '../../../shared';

const CLAUDE_MODELS: AIModelDescriptor[] = [
  {
    id: 'claude-sonnet-4-20250514',
    label: 'Claude Sonnet 4',
    contextWindow: 200000,
    supportsJsonMode: true,
  },
  {
    id: 'claude-3-7-sonnet-20250219',
    label: 'Claude 3.7 Sonnet',
    contextWindow: 200000,
    supportsJsonMode: true,
  },
  {
    id: 'claude-3-5-haiku-20241022',
    label: 'Claude 3.5 Haiku',
    contextWindow: 200000,
    supportsJsonMode: true,
  },
];

export class AnthropicClaudeAdapter implements IAIProviderAdapter {
  readonly providerId = 'anthropic_claude' as const;
  readonly displayName = 'Anthropic Claude';
  readonly description =
    'Provider-independent adapter for Anthropic Claude reasoning, trade review, and journal analysis.';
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
      models: CLAUDE_MODELS,
      capabilities: this.capabilities,
    };
  }

  validateModel(modelId: string): boolean {
    return CLAUDE_MODELS.some((m) => m.id === modelId);
  }

  async analyze(
    request: AIAnalysisRequest,
    context: AIExecutionContext
  ): Promise<AIAnalysisResponse> {
    if (!context.apiKey) {
      throw new ProviderError('Anthropic API key is not configured.', 'PROVIDER_ERROR', 400);
    }
    const timeoutMs = context.settings.timeoutMs ?? 20000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': context.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: context.modelId,
          max_tokens: context.settings.maxTokens ?? 1024,
          temperature: context.settings.temperature ?? 0.2,
          system:
            'You are PTRM Trading Intelligence. Provide objective risk and journal analysis only. Never recommend live execution bypasses.',
          messages: [
            {
              role: 'user',
              content:
                request.attachments && request.attachments.length > 0
                  ? [
                      ...request.attachments.map((att) => ({
                        type: 'image',
                        source: {
                          type: 'base64',
                          media_type: att.mimeType,
                          data: att.base64Data,
                        },
                      })),
                      {
                        type: 'text',
                        text: request.context
                          ? `${request.prompt}\n\nContext:\n${JSON.stringify(request.context)}`
                          : request.prompt,
                      },
                    ]
                  : request.context
                    ? `${request.prompt}\n\nContext:\n${JSON.stringify(request.context)}`
                    : request.prompt,
            },
          ],
        }),
      });

      if (response.status === 429) {
        throw new ProviderError('Anthropic rate limit exceeded.', 'PROVIDER_RATE_LIMIT', 429);
      }
      if (response.status === 401 || response.status === 403) {
        throw new ProviderError('Anthropic authentication failed.', 'PROVIDER_ERROR', 502);
      }
      if (response.status >= 500) {
        throw new ProviderError('Anthropic service is unavailable.', 'PROVIDER_UNAVAILABLE', 503);
      }
      if (!response.ok) {
        throw new ProviderError(
          `Anthropic request failed with status ${response.status}`,
          'PROVIDER_ERROR',
          502
        );
      }

      const data = (await response.json()) as {
        content?: Array<{ type: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const text = data.content?.find((c) => c.type === 'text')?.text ?? '';

      return {
        providerId: this.providerId,
        modelId: context.modelId,
        task: request.task,
        summary: text,
        usage: {
          inputTokens: data.usage?.input_tokens,
          outputTokens: data.usage?.output_tokens,
        },
        generatedAt: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if ((err as Error).name === 'AbortError') {
        throw new ProviderError('Anthropic request timed out.', 'PROVIDER_TIMEOUT', 504);
      }
      throw new ProviderError('Failed to reach Anthropic service.', 'PROVIDER_UNAVAILABLE', 503);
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
      message: 'Anthropic adapter configured (no outbound call made in Phase 1 health check).',
    };
  }
}
