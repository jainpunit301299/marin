import { describe, expect, it } from 'vitest';
import { aiProviderRegistry, AIProviderRegistry } from '../../modules/ai/ai.registry';
import { AnthropicClaudeAdapter } from '../../modules/ai/adapters/claude.adapter';
import { GoogleGeminiAdapter } from '../../modules/ai/adapters/gemini.adapter';

describe('AIProviderRegistry', () => {
  it('registers Anthropic Claude and Google Gemini with trade execution disabled', () => {
    const catalog = aiProviderRegistry.listCatalog();
    expect(catalog.map((c) => c.providerId)).toEqual(['anthropic_claude', 'google_gemini']);
    for (const entry of catalog) {
      expect(entry.capabilities.canExecuteTrades).toBe(false);
      expect(entry.models.length).toBeGreaterThan(0);
    }
  });

  it('validates provider-specific models', () => {
    const claude = new AnthropicClaudeAdapter();
    const gemini = new GoogleGeminiAdapter();
    expect(claude.validateModel('claude-sonnet-4-20250514')).toBe(true);
    expect(claude.validateModel('gemini-2.5-pro')).toBe(false);
    expect(gemini.validateModel('gemini-2.5-pro')).toBe(true);
  });

  it('throws NotFoundError for unregistered provider', () => {
    const registry = new AIProviderRegistry();
    expect(() => registry.get('anthropic_claude')).toThrow(/not registered/i);
  });
});
