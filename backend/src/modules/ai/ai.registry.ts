import { NotFoundError } from '../../utils/errors';
import type { IAIProviderAdapter } from './ai.interface';
import { AnthropicClaudeAdapter } from './adapters/claude.adapter';
import { GoogleGeminiAdapter } from './adapters/gemini.adapter';
import type { AIProviderCatalogEntry, AIProviderId } from '../../shared';

export class AIProviderRegistry {
  private readonly adapters = new Map<AIProviderId, IAIProviderAdapter>();

  constructor(initialAdapters: IAIProviderAdapter[] = []) {
    for (const adapter of initialAdapters) {
      this.register(adapter);
    }
  }

  register(adapter: IAIProviderAdapter): void {
    this.adapters.set(adapter.providerId, adapter);
  }

  get(providerId: AIProviderId): IAIProviderAdapter {
    const adapter = this.adapters.get(providerId);
    if (!adapter) {
      throw new NotFoundError(`AI provider '${providerId}' is not registered`);
    }
    return adapter;
  }

  listCatalog(): AIProviderCatalogEntry[] {
    return Array.from(this.adapters.values()).map((adapter) => adapter.getCatalogEntry());
  }
}

export const aiProviderRegistry = new AIProviderRegistry([
  new AnthropicClaudeAdapter(),
  new GoogleGeminiAdapter(),
]);
