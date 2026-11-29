import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Plus, ShieldOff, Trash2, AlertTriangle } from 'lucide-react';
import type {
  DnaLearningCategory,
  DnaLearningItem,
  MarketBias,
  StrategyType,
  TradingDnaOverview,
  TradingRule,
  TradingRuleCategory,
  TradingSetup,
} from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR } from '../lib/formatters';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';

type DnaTab = 'rules' | 'setups' | 'learning' | 'behaviours';

const LEARNING_LABELS: Record<DnaLearningCategory, string> = {
  STATISTICAL_OBSERVATION: 'Statistical Observations',
  UNVERIFIED_HYPOTHESIS: 'Unverified Hypotheses',
  COMMON_MISTAKE: 'Common Mistakes',
  SUCCESSFUL_PATTERN: 'Successful Execution Patterns',
  EXPERIMENT: 'Active Experiments',
};

export function TradingDnaPage() {
  const { notify } = useNotifications();
  const [tab, setTab] = useState<DnaTab>('rules');
  const [overview, setOverview] = useState<TradingDnaOverview | null>(null);
  const [loading, setLoading] = useState(true);

  // Rule modal
  const [ruleModal, setRuleModal] = useState(false);
  const [editingRule, setEditingRule] = useState<TradingRule | null>(null);
  const [ruleTitle, setRuleTitle] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');
  const [ruleCat, setRuleCat] = useState<TradingRuleCategory>('ENTRY');
  const [ruleConds, setRuleConds] = useState('');

  // Setup modal
  const [setupModal, setSetupModal] = useState(false);
  const [setupName, setSetupName] = useState('');
  const [setupDesc, setSetupDesc] = useState('');
  const [setupDir, setSetupDir] = useState<MarketBias>('BULLISH');
  const [setupEntry, setSetupEntry] = useState('');
  const [setupInvalid, setSetupInvalid] = useState('');
  const [setupSlMeth, setSetupSlMeth] = useState('');
  const [setupTgtMeth, setSetupTgtMeth] = useState('');
  const [setupStrategy, setSetupStrategy] = useState<StrategyType>('OPTIONS_BUYING');

  // Learning modal
  const [learnModal, setLearnModal] = useState(false);
  const [learnCat, setLearnCat] = useState<DnaLearningCategory>('UNVERIFIED_HYPOTHESIS');
  const [learnTitle, setLearnTitle] = useState('');
  const [learnDesc, setLearnDesc] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<TradingDnaOverview>('/dna/overview');
      setOverview(data);
    } catch {
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        title: ruleTitle.trim(),
        description: ruleDesc.trim(),
        category: ruleCat,
        conditions: ruleConds
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        isActive: true,
      };
      if (editingRule) {
        await apiClient.put(`/dna/rules/${editingRule.id}`, payload);
        notify({
          title: 'New rule draft version created',
          description: 'Explicitly approve this version to promote it to Verified Rules.',
          variant: 'info',
        });
      } else {
        await apiClient.post('/dna/rules', payload);
        notify({ title: 'Rule created as DRAFT', variant: 'success' });
      }
      setRuleModal(false);
      setEditingRule(null);
      await loadOverview();
    } catch (err) {
      notify({
        title: 'Save failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save rule',
        variant: 'error',
      });
    }
  };

  const handleApproveRule = async (id: string) => {
    try {
      await apiClient.post(`/dna/rules/${id}/approve`);
      notify({ title: 'Rule approved into Verified Trading DNA', variant: 'success' });
      await loadOverview();
    } catch (err) {
      notify({
        title: 'Approval failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handleDeactivateRule = async (id: string) => {
    try {
      await apiClient.post(`/dna/rules/${id}/deactivate`);
      notify({ title: 'Rule deactivated', variant: 'info' });
      await loadOverview();
    } catch (err) {
      notify({
        title: 'Deactivation failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handleSaveSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/dna/setups', {
        name: setupName.trim(),
        description: setupDesc.trim(),
        direction: setupDir,
        entryConditions: setupEntry,
        confirmationConditions: '',
        invalidations: setupInvalid,
        stopLossMethodology: setupSlMeth,
        targetMethodology: setupTgtMeth,
        preferredMarketConditions: '',
        avoidConditions: '',
        associatedStrategies: [setupStrategy],
        associatedRuleIds: [],
        referenceImages: [],
        notes: '',
      });
      notify({ title: 'Setup added to Setup Library', variant: 'success' });
      setSetupModal(false);
      setSetupName('');
      setSetupDesc('');
      await loadOverview();
    } catch (err) {
      notify({
        title: 'Failed to save setup',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handleDeleteSetup = async (id: string) => {
    try {
      await apiClient.delete(`/dna/setups/${id}`);
      notify({ title: 'Setup deleted', variant: 'info' });
      await loadOverview();
    } catch (err) {
      notify({
        title: 'Delete failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handleSaveLearning = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post('/dna/learning', {
        learningCategory: learnCat,
        title: learnTitle.trim(),
        description: learnDesc.trim(),
        status: learnCat === 'EXPERIMENT' ? 'TESTING' : 'ACTIVE',
        supportingTradeIds: [],
        metrics: {},
        sampleSize: 0,
        userCorrected: true,
      });
      notify({ title: 'Learning item recorded', variant: 'success' });
      setLearnModal(false);
      setLearnTitle('');
      setLearnDesc('');
      await loadOverview();
    } catch (err) {
      notify({
        title: 'Failed to save learning item',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handleDeleteLearning = async (id: string) => {
    try {
      await apiClient.delete(`/dna/learning/${id}`);
      notify({ title: 'Learning item removed', variant: 'info' });
      await loadOverview();
    } catch {
      // noop
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Trading DNA & Learning Profile
            </h1>
            <Badge variant="success">User-Approved Governance</Badge>
            <Badge variant="info">Paper Mode</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Versioned rules, Setup Library, learning hypotheses/mistakes, and inferred behaviour
            signals. AI never auto-approves rules.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              setEditingRule(null);
              setRuleTitle('');
              setRuleDesc('');
              setRuleConds('');
              setRuleModal(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            New Rule
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setSetupModal(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Setup
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setLearnModal(true)}>
            <Plus className="h-3.5 w-3.5" />
            Log Observation
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card title="Verified Rules">
          <div className="font-mono-nums text-lg font-bold text-emerald-600">
            {overview?.stats.approvedRulesCount ?? 0}
          </div>
        </Card>
        <Card title="Setup Library">
          <div className="font-mono-nums text-lg font-bold text-slate-900">
            {overview?.stats.setupsCount ?? 0}
          </div>
        </Card>
        <Card title="Observations">
          <div className="font-mono-nums text-lg font-bold text-blue-600">
            {overview?.stats.observationsCount ?? 0}
          </div>
        </Card>
        <Card title="Hypotheses">
          <div className="font-mono-nums text-lg font-bold text-amber-600">
            {overview?.stats.hypothesesCount ?? 0}
          </div>
        </Card>
        <Card title="Common Mistakes">
          <div className="font-mono-nums text-lg font-bold text-rose-600">
            {overview?.stats.mistakesCount ?? 0}
          </div>
        </Card>
        <Card title="Experiments">
          <div className="font-mono-nums text-lg font-bold text-slate-800">
            {overview?.stats.experimentsCount ?? 0}
          </div>
        </Card>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs">
        {(
          [
            ['rules', 'Verified & Draft Rules'],
            ['setups', 'Setup Library'],
            ['learning', 'Learning Categories'],
            ['behaviours', 'Inferred Behaviours & Mistakes'],
          ] as Array<[DnaTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              tab === id
                ? 'border border-blue-200 bg-blue-50 font-semibold text-blue-700'
                : 'border border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-8 text-center text-xs text-slate-500">Loading Trading DNA...</div>
      ) : (
        <>
          {tab === 'rules' && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card
                title={`Verified Rules (${overview?.verifiedRules.length ?? 0})`}
                subtitle="Only user-approved active rules appear here."
              >
                {overview?.verifiedRules.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No approved rules yet. Approve a draft rule to promote it.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {overview?.verifiedRules.map((r) => (
                      <div
                        key={r.id}
                        className="space-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">{r.title}</span>
                            <Badge variant="success">v{r.version} APPROVED</Badge>
                            <Badge variant="neutral">{r.category}</Badge>
                          </div>
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setEditingRule(r);
                                setRuleTitle(r.title);
                                setRuleDesc(r.description);
                                setRuleCat(r.category);
                                setRuleConds(r.conditions.join('\n'));
                                setRuleModal(true);
                              }}
                            >
                              New Version
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => void handleDeactivateRule(r.id)}
                            >
                              Deactivate
                            </Button>
                          </div>
                        </div>
                        <p className="text-slate-700">{r.description}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card
                title={`Draft / Unapproved / Inactive Rules (${overview?.draftOrInactiveRules.length ?? 0})`}
                subtitle="Require explicit approval before becoming verified Trading DNA."
              >
                {overview?.draftOrInactiveRules.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">No draft rules.</p>
                ) : (
                  <div className="space-y-2.5">
                    {overview?.draftOrInactiveRules.map((r) => (
                      <div
                        key={r.id}
                        className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">{r.title}</span>
                            <Badge variant="warning">
                              v{r.version} {r.approvalStatus}
                            </Badge>
                          </div>
                          <Button size="sm" onClick={() => void handleApproveRule(r.id)}>
                            <CheckCircle2 className="h-3 w-3" />
                            Approve
                          </Button>
                        </div>
                        <p className="text-slate-700">{r.description}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === 'setups' && (
            <div className="grid gap-3 md:grid-cols-2">
              {overview?.setups.length === 0 ? (
                <Card>
                  <p className="py-6 text-center text-xs text-slate-500">
                    No setups defined yet. Add setups to track setup-specific expectancy and RR.
                  </p>
                </Card>
              ) : (
                overview?.setups.map((s: TradingSetup) => (
                  <Card
                    key={s.id}
                    title={s.name}
                    subtitle={`Direction: ${s.direction} • Strategies: ${s.associatedStrategies.join(', ') || 'Any'}`}
                    actions={
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void handleDeleteSetup(s.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    }
                  >
                    <div className="space-y-2.5 text-xs">
                      <p className="text-slate-700">{s.description}</p>
                      <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono-nums text-[11px] text-slate-700">
                        <div>Trades: {s.performanceStats?.sampleSize ?? 0}</div>
                        <div>
                          Win:{' '}
                          {s.performanceStats?.winRatePct !== null &&
                          s.performanceStats?.winRatePct !== undefined
                            ? `${s.performanceStats.winRatePct}%`
                            : '—'}
                        </div>
                        <div>Exp: {formatINR(s.performanceStats?.expectancy)}</div>
                      </div>
                    </div>
                  </Card>
                ))
              )}
            </div>
          )}

          {tab === 'learning' && (
            <div className="grid gap-4 lg:grid-cols-2">
              {(Object.keys(LEARNING_LABELS) as DnaLearningCategory[]).map((cat) => {
                const items = (overview?.learningItems ?? []).filter(
                  (i: DnaLearningItem) => i.learningCategory === cat
                );
                return (
                  <Card key={cat} title={`${LEARNING_LABELS[cat]} (${items.length})`}>
                    {items.length === 0 ? (
                      <p className="py-4 text-xs text-slate-500">No entries recorded.</p>
                    ) : (
                      <div className="space-y-2">
                        {items.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900">{item.title}</span>
                                <Badge variant="neutral">{item.status}</Badge>
                              </div>
                              <p className="mt-1 text-slate-700">{item.description}</p>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleDeleteLearning(item.id)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          {tab === 'behaviours' && (
            <Card
              title="Inferred Behavioural Signals (From Logged Actions Only)"
              subtitle="Clearly labeled as inferred; never fabricates emotions. Tag or correct manually."
            >
              {overview?.inferredBehaviours.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No negative or anomalous behaviour signals detected from logged paper trades.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {overview?.inferredBehaviours.map((sig) => (
                    <div
                      key={sig.behaviourKey}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          <span className="font-semibold text-slate-900">{sig.label}</span>
                          <Badge variant="warning">INFERRED ({sig.confidence})</Badge>
                          <Badge variant="neutral">{sig.occurrences}x</Badge>
                        </div>
                        <p className="text-slate-700">{sig.description}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setLearnCat('COMMON_MISTAKE');
                          setLearnTitle(sig.label);
                          setLearnDesc(sig.description);
                          setLearnModal(true);
                        }}
                      >
                        <ShieldOff className="h-3 w-3" />
                        Confirm / Tag
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </>
      )}

      {/* Rule Modal */}
      <Modal
        open={ruleModal}
        onClose={() => setRuleModal(false)}
        title={editingRule ? `Create New Version of "${editingRule.title}"` : 'New Trading Rule'}
      >
        <form onSubmit={handleSaveRule} className="space-y-3">
          <Input
            label="Rule Title"
            value={ruleTitle}
            onChange={(e) => setRuleTitle(e.target.value)}
            required
          />
          <Select
            label="Category"
            value={ruleCat}
            onChange={(e) => setRuleCat(e.target.value as TradingRuleCategory)}
          >
            <option value="ENTRY">ENTRY</option>
            <option value="EXIT">EXIT</option>
            <option value="RISK">RISK</option>
            <option value="SETUP">SETUP</option>
            <option value="MARKET_CONDITION">MARKET_CONDITION</option>
            <option value="BEHAVIOURAL">BEHAVIOURAL</option>
            <option value="COUNTER_DIRECTIONAL">COUNTER_DIRECTIONAL</option>
            <option value="PROFIT_PROTECTION">PROFIT_PROTECTION</option>
          </Select>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Description
            </label>
            <textarea
              rows={3}
              value={ruleDesc}
              onChange={(e) => setRuleDesc(e.target.value)}
              required
              className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Conditions (one per line)
            </label>
            <textarea
              rows={2}
              value={ruleConds}
              onChange={(e) => setRuleConds(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRuleModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Draft Rule</Button>
          </div>
        </form>
      </Modal>

      {/* Setup Modal */}
      <Modal open={setupModal} onClose={() => setSetupModal(false)} title="Add Setup to Library">
        <form onSubmit={handleSaveSetup} className="space-y-3">
          <Input
            label="Setup Name"
            value={setupName}
            onChange={(e) => setSetupName(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <Select
              label="Direction"
              value={setupDir}
              onChange={(e) => setSetupDir(e.target.value as MarketBias)}
            >
              <option value="BULLISH">BULLISH</option>
              <option value="BEARISH">BEARISH</option>
              <option value="NEUTRAL">NEUTRAL</option>
              <option value="VOLATILE">VOLATILE</option>
            </Select>
            <Select
              label="Primary Strategy"
              value={setupStrategy}
              onChange={(e) => setSetupStrategy(e.target.value as StrategyType)}
            >
              <option value="OPTIONS_BUYING">Options Buying</option>
              <option value="BULL_CALL_SPREAD">Bull Call Spread</option>
              <option value="BEAR_CALL_SPREAD">Bear Call Spread</option>
              <option value="BULL_PUT_SPREAD">Bull Put Spread</option>
              <option value="BEAR_PUT_SPREAD">Bear Put Spread</option>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Description
            </label>
            <textarea
              rows={2}
              value={setupDesc}
              onChange={(e) => setSetupDesc(e.target.value)}
              required
              className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <Input
            label="Entry Conditions"
            value={setupEntry}
            onChange={(e) => setSetupEntry(e.target.value)}
          />
          <Input
            label="Invalidation Conditions"
            value={setupInvalid}
            onChange={(e) => setSetupInvalid(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="SL Methodology"
              value={setupSlMeth}
              onChange={(e) => setSetupSlMeth(e.target.value)}
            />
            <Input
              label="Target Methodology"
              value={setupTgtMeth}
              onChange={(e) => setSetupTgtMeth(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSetupModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Setup</Button>
          </div>
        </form>
      </Modal>

      {/* Learning Item Modal */}
      <Modal
        open={learnModal}
        onClose={() => setLearnModal(false)}
        title="Log Trading DNA Learning Item"
      >
        <form onSubmit={handleSaveLearning} className="space-y-3">
          <Select
            label="Category"
            value={learnCat}
            onChange={(e) => setLearnCat(e.target.value as DnaLearningCategory)}
          >
            <option value="STATISTICAL_OBSERVATION">Statistical Observation</option>
            <option value="UNVERIFIED_HYPOTHESIS">Unverified Hypothesis</option>
            <option value="COMMON_MISTAKE">Common Mistake</option>
            <option value="SUCCESSFUL_PATTERN">Successful Execution Pattern</option>
            <option value="EXPERIMENT">Experiment</option>
          </Select>
          <Input
            label="Title"
            value={learnTitle}
            onChange={(e) => setLearnTitle(e.target.value)}
            required
          />
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Evidence / Description
            </label>
            <textarea
              rows={3}
              value={learnDesc}
              onChange={(e) => setLearnDesc(e.target.value)}
              required
              className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setLearnModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Item</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
