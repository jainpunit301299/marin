import React, { useCallback, useEffect, useState } from 'react';
import { Cable, Plus, Lock, Trash2 } from 'lucide-react';
import type { BrokerCatalogEntry, BrokerConnectionView, BrokerEnvironment, BrokerId } from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';

export function BrokerConnectionsPage() {
  const { notify } = useNotifications();
  const [catalog, setCatalog] = useState<BrokerCatalogEntry[]>([]);
  const [connections, setConnections] = useState<BrokerConnectionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedBroker, setSelectedBroker] = useState<BrokerId>('angel_one');
  const [displayName, setDisplayName] = useState('');
  const [environment, setEnvironment] = useState<BrokerEnvironment>('PAPER');
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cat, conns] = await Promise.all([
        apiClient.get<BrokerCatalogEntry[]>('/brokers/catalog'),
        apiClient.get<BrokerConnectionView[]>('/brokers/connections'),
      ]);
      setCatalog(cat);
      setConnections(conns);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load broker registry');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeCatalogEntry = catalog.find((c) => c.brokerId === selectedBroker);

  const handleOpenCreate = () => {
    setSelectedBroker('angel_one');
    setDisplayName('');
    setEnvironment('PAPER');
    setCredentials({});
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post('/brokers/connections', {
        brokerId: selectedBroker,
        displayName: displayName.trim() || activeCatalogEntry?.displayName || selectedBroker,
        environment,
        credentials,
        accountConfig: {},
        isEnabled: false,
      });
      notify({
        title: 'Broker profile saved',
        description: 'Credentials encrypted at rest. Live connections remain disabled in Phase 1.',
        variant: 'success',
      });
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify({
        title: 'Failed to save broker connection',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/brokers/connections/${id}`);
      notify({ title: 'Broker configuration removed', variant: 'info' });
      await loadData();
    } catch (err) {
      notify({
        title: 'Delete failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handleTestConnectBlocked = async (id: string) => {
    try {
      await apiClient.post(`/brokers/connections/${id}/connect`);
    } catch (err) {
      notify({
        title: 'Live Connection Blocked (Phase 1 Guard)',
        description: err instanceof ApiClientError ? err.message : 'Disabled in Phase 1',
        variant: 'warning',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Broker Connections</h1>
            <Badge variant="warning">Live Connections Disabled</Badge>
            <Badge variant="info">Broker-Agnostic Adapter Layer</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Configure broker adapter profiles and inspect standardized capability matrices. Secrets
            are encrypted with AES-256-GCM and never exposed back to the UI.
          </p>
        </div>

        <Button onClick={handleOpenCreate}>
          <Plus className="h-3.5 w-3.5" />
          Add Broker Profile
        </Button>
      </div>

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {catalog.map((entry) => (
          <Card
            key={entry.brokerId}
            title={entry.displayName}
            subtitle={entry.brokerId}
            actions={<Badge variant="neutral">Adapter Ready</Badge>}
          >
            <p className="text-xs text-slate-600">{entry.description}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                Option Chain:{' '}
                <span className={entry.capabilities.supportsOptionChain ? 'font-semibold text-emerald-600' : 'text-slate-500'}>
                  {entry.capabilities.supportsOptionChain ? 'Yes' : 'No'}
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                WS Ticks:{' '}
                <span className={entry.capabilities.supportsWebSocketTicks ? 'font-semibold text-emerald-600' : 'text-slate-500'}>
                  {entry.capabilities.supportsWebSocketTicks ? 'Yes' : 'No'}
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                Bracket Orders:{' '}
                <span className={entry.capabilities.supportsBracketOrders ? 'font-semibold text-emerald-600' : 'text-slate-500'}>
                  {entry.capabilities.supportsBracketOrders ? 'Yes' : 'No'}
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                Live Phase 1:{' '}
                <span className="font-semibold text-rose-600">Disabled</span>
              </div>
            </div>
            <div className="mt-3 text-[11px] text-slate-500">
              Exchanges: {entry.capabilities.supportedExchanges.join(', ')}
            </div>
          </Card>
        ))}
      </div>

      <Card title="Configured Broker Profiles">
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading broker profiles...</div>
        ) : connections.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 py-8 text-center text-xs text-slate-500">
            No broker profiles saved yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {connections.map((conn) => (
              <div
                key={conn.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Cable className="h-3.5 w-3.5 text-slate-400" />
                    <span className="text-xs font-semibold text-slate-900">{conn.displayName}</span>
                    <Badge variant="neutral">{conn.brokerId}</Badge>
                    <Badge variant="info">{conn.environment}</Badge>
                    <Badge variant="warning">{conn.connectionStatus}</Badge>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Credentials:{' '}
                    {conn.hasCredentials ? `Encrypted (${conn.credentialHint})` : 'None stored'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleTestConnectBlocked(conn.id)}
                  >
                    <Lock className="h-3 w-3" />
                    Verify Guard
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => void handleDelete(conn.id)}
                    aria-label="Delete broker configuration"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Configure Broker Adapter">
        <form onSubmit={handleSave} className="space-y-3">
          <Select
            label="Broker Adapter"
            value={selectedBroker}
            onChange={(e) => {
              setSelectedBroker(e.target.value as BrokerId);
              setCredentials({});
            }}
          >
            {catalog.map((c) => (
              <option key={c.brokerId} value={c.brokerId}>
                {c.displayName}
              </option>
            ))}
          </Select>

          <Input
            label="Profile Label"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder={activeCatalogEntry?.displayName || 'My Broker Profile'}
          />

          <Select
            label="Target Environment"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as BrokerEnvironment)}
          >
            <option value="PAPER">PAPER (Active)</option>
            <option value="SANDBOX">SANDBOX (Config Only)</option>
            <option value="LIVE">LIVE (Disabled in Phase 1)</option>
          </Select>

          {activeCatalogEntry?.credentialFields.map((field) => (
            <Input
              key={field.key}
              label={field.label}
              type={field.secret ? 'password' : 'text'}
              placeholder={field.placeholder || (field.secret ? 'Encrypted at rest' : '')}
              value={credentials[field.key] ?? ''}
              onChange={(e) =>
                setCredentials((prev) => ({ ...prev, [field.key]: e.target.value }))
              }
            />
          ))}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Encrypting & Saving...' : 'Save Broker Profile'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
