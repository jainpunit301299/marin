import React, { useCallback, useEffect, useState } from 'react';
import { Cpu, Plus, Trash2, ShieldOff } from 'lucide-react';
import type { AIProviderCatalogEntry, AIProviderConfigView, AIProviderId } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';

export function AiProviderSettingsPage() {
  const { notify } = useNotifications();
  const [catalog, setCatalog] = useState<AIProviderCatalogEntry[]>([]);
  const [configs, setConfigs] = useState<AIProviderConfigView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [providerId, setProviderId] = useState<AIProviderId>('anthropic_claude');
  const [modelId, setModelId] = useState('claude-sonnet-4-20250514');
  const [displayName, setDisplayName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [temperature, setTemperature] = useState('0.2');
  const [maxTokens, setMaxTokens] = useState('1024');
  const [isDefault, setIsDefault] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cat, cfgs] = await Promise.all([
        apiClient.get<AIProviderCatalogEntry[]>('/ai/catalog'),
        apiClient.get<AIProviderConfigView[]>('/ai/configs'),
      ]);
      setCatalog(cat);
      setConfigs(cfgs);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load AI provider settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeProviderEntry = catalog.find((c) => c.providerId === providerId);

  const handleOpenCreate = () => {
    const first = catalog[0];
    const nextProvider = first?.providerId ?? 'anthropic_claude';
    setProviderId(nextProvider);
    setModelId(first?.models[0]?.id ?? 'claude-sonnet-4-20250514');
    setDisplayName('');
    setApiKey('');
    setTemperature('0.2');
    setMaxTokens('1024');
    setIsDefault(configs.length === 0);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post('/ai/configs', {
        providerId,
        displayName: displayName.trim() || `${activeProviderEntry?.displayName ?? providerId} Config`,
        modelId,
        apiKey: apiKey.trim() || undefined,
        settings: {
          temperature: Number(temperature) || 0.2,
          maxTokens: Number(maxTokens) || 1024,
          timeoutMs: 20000,
        },
        isDefault,
        isEnabled: true,
      });
      notify({
        title: 'AI provider saved',
        description: 'API key encrypted at rest on backend.',
        variant: 'success',
      });
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify({
        title: 'Failed to save AI provider',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/ai/configs/${id}`);
      notify({ title: 'AI provider configuration removed', variant: 'info' });
      await loadData();
    } catch (err) {
      notify({
        title: 'Failed to delete configuration',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
              AI Provider Settings
            </h1>
            <Badge variant="info">Provider-Independent Registry</Badge>
            <Badge variant="danger">
              <ShieldOff className="h-3 w-3" />
              AI Execution Disabled
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Configure Anthropic Claude, Google Gemini, or future AI adapters. API keys are
            encrypted at rest and never exposed to frontend state or logs.
          </p>
        </div>

        <Button onClick={handleOpenCreate}>
          <Plus className="h-3.5 w-3.5" />
          Add AI Provider
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {catalog.map((entry) => (
          <Card
            key={entry.providerId}
            title={entry.displayName}
            subtitle={entry.providerId}
            actions={<Badge variant="success">Adapter Registered</Badge>}
          >
            <p className="text-xs text-slate-600">{entry.description}</p>
            <div className="mt-3 space-y-1 text-[11px] text-slate-500">
              <div>Models: {entry.models.map((m) => m.label).join(', ')}</div>
              <div>Features: {entry.capabilities.supportedFeatures.join(', ')}</div>
              <div className="font-semibold text-rose-600">
                Trade Execution: Permanently Disabled
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Card title="Configured Provider Profiles">
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Loading AI provider configs...
          </div>
        ) : configs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center text-xs text-slate-500">
            No AI provider configured yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {configs.map((cfg) => (
              <div
                key={cfg.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Cpu className="h-3.5 w-3.5 text-blue-600" />
                    <span className="text-xs font-semibold text-slate-900">{cfg.displayName}</span>
                    <Badge variant="neutral">{cfg.providerId}</Badge>
                    <Badge variant="info">{cfg.modelId}</Badge>
                    {cfg.isDefault && <Badge variant="success">Default</Badge>}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    API Key: {cfg.hasApiKey ? `Encrypted (${cfg.keyHint})` : 'Not set'} • Temp:{' '}
                    {cfg.settings.temperature ?? 0.2} • Max Tokens: {cfg.settings.maxTokens ?? 1024}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => void handleDelete(cfg.id)}
                  aria-label="Delete AI provider config"
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Configure AI Provider">
        <form onSubmit={handleSave} className="space-y-3">
          <Select
            label="AI Provider"
            value={providerId}
            onChange={(e) => {
              const nextId = e.target.value as AIProviderId;
              setProviderId(nextId);
              const entry = catalog.find((c) => c.providerId === nextId);
              if (entry?.models[0]) setModelId(entry.models[0].id);
            }}
          >
            {catalog.map((c) => (
              <option key={c.providerId} value={c.providerId}>
                {c.displayName}
              </option>
            ))}
          </Select>

          <Select label="Model" value={modelId} onChange={(e) => setModelId(e.target.value)}>
            {(activeProviderEntry?.models ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.id})
              </option>
            ))}
          </Select>

          <Input
            label="Configuration Label"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Primary Journal Reviewer"
          />

          <Input
            label="API Key"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Stored encrypted via AES-256-GCM"
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Temperature"
              type="number"
              step="0.1"
              min="0"
              max="2"
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
            />
            <Input
              label="Max Tokens"
              type="number"
              min="64"
              max="32768"
              value={maxTokens}
              onChange={(e) => setMaxTokens(e.target.value)}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Set as default AI provider
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Configuration'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
