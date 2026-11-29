import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Send, ShieldOff, RefreshCw } from 'lucide-react';
import type {
  AIDiscoveredPattern,
  AIFeedbackRecord,
  AIProviderConfigView,
  CoachAnalysisType,
  FeedbackDecisionStatus,
  PaperPosition,
  PatternStatus,
} from '@ptrm/shared';
import { apiClient, ApiClientError } from '../lib/api';
import { formatINR, formatISTDateTime } from '../lib/formatters';
import { useNotifications } from '../context/NotificationContext';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';

type CoachTab = 'coach' | 'history' | 'patterns';

export function AiCoachPage() {
  const { notify } = useNotifications();
  const [tab, setTab] = useState<CoachTab>('coach');
  const [configs, setConfigs] = useState<AIProviderConfigView[]>([]);
  const [closedTrades, setClosedTrades] = useState<PaperPosition[]>([]);
  const [history, setHistory] = useState<AIFeedbackRecord[]>([]);
  const [patterns, setPatterns] = useState<AIDiscoveredPattern[]>([]);

  const [providerConfigId, setProviderConfigId] = useState('');
  const [analysisType, setAnalysisType] =
    useState<Exclude<CoachAnalysisType, 'JOURNAL_REVIEW'>>('DAILY_REVIEW');
  const [tradeId, setTradeId] = useState('');
  const [reviewDate, setReviewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [includeScreenshots, setIncludeScreenshots] = useState(true);
  const [userNotes, setUserNotes] = useState('');

  const [latestResult, setLatestResult] = useState<AIFeedbackRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [cfgs, positions, fb, pats] = await Promise.all([
        apiClient.get<AIProviderConfigView[]>('/ai/configs'),
        apiClient.get<PaperPosition[]>('/paper/positions').catch(() => [] as PaperPosition[]),
        apiClient.get<AIFeedbackRecord[]>('/dna/feedback').catch(() => [] as AIFeedbackRecord[]),
        apiClient
          .get<AIDiscoveredPattern[]>('/dna/patterns')
          .catch(() => [] as AIDiscoveredPattern[]),
      ]);
      const enabled = cfgs.filter((c) => c.isEnabled);
      setConfigs(enabled);
      if (!providerConfigId) {
        const def = enabled.find((c) => c.isDefault) ?? enabled[0];
        if (def) setProviderConfigId(def.id);
      }
      const closed = positions.filter((p) => !p.isOpen);
      setClosedTrades(closed);
      if (!tradeId && closed[0]) setTradeId(closed[0].id);
      setHistory(fb);
      setPatterns(pats);
    } catch {
      // Handled gracefully
    }
  }, [providerConfigId, tradeId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRunCoach = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.post<AIFeedbackRecord>('/ai/coach', {
        providerConfigId: providerConfigId || undefined,
        analysisType,
        tradeId: analysisType === 'TRADE_COACH' ? tradeId || undefined : undefined,
        reviewDate:
          analysisType === 'DAILY_REVIEW' || analysisType === 'WEEKLY_REVIEW'
            ? reviewDate
            : undefined,
        includeScreenshots,
        userNotes: userNotes.trim() || undefined,
      });
      setLatestResult(res);
      notify({ title: 'AI Coach review saved to Feedback History', variant: 'success' });
      await loadData();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'AI provider error';
      setErrorMsg(msg);
      notify({ title: 'AI Coach failed', description: msg, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleFeedbackDecision = async (id: string, decisionStatus: FeedbackDecisionStatus) => {
    try {
      await apiClient.put(`/dna/feedback/${id}`, { decisionStatus });
      notify({ title: `Feedback marked ${decisionStatus}`, variant: 'info' });
      await loadData();
    } catch (err) {
      notify({
        title: 'Update failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handlePatternStatus = async (id: string, status: PatternStatus) => {
    try {
      await apiClient.put(`/dna/patterns/${id}`, { status });
      notify({ title: `Pattern marked ${status}`, variant: 'info' });
      await loadData();
    } catch (err) {
      notify({
        title: 'Update failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">AI Trading Coach</h1>
            <Badge variant="info">Claude / Gemini Selectable</Badge>
            <Badge variant="danger">
              <ShieldOff className="h-3 w-3" />
              No Auto-Execution / No Rule Auto-Approval
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Trade-by-trade coaching, Daily/Weekly reviews, Behavioural analysis, and Pattern
            Discovery backed by real persisted snapshots.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs">
        {(
          [
            ['coach', 'Coach Console'],
            ['history', `Feedback History (${history.length})`],
            ['patterns', `Discovered Patterns (${patterns.length})`],
          ] as Array<[CoachTab, string]>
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

      {tab === 'coach' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Coaching Workflow Request">
            <form onSubmit={handleRunCoach} className="space-y-3">
              <Select
                label="Configured AI Provider (Claude / Gemini)"
                value={providerConfigId}
                onChange={(e) => setProviderConfigId(e.target.value)}
              >
                {configs.length === 0 && <option value="">No AI provider configured</option>}
                {configs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName} ({c.providerId} / {c.modelId})
                  </option>
                ))}
              </Select>

              <Select
                label="Coach Workflow"
                value={analysisType}
                onChange={(e) =>
                  setAnalysisType(e.target.value as Exclude<CoachAnalysisType, 'JOURNAL_REVIEW'>)
                }
              >
                <option value="TRADE_COACH">A. Trade-by-Trade Coach</option>
                <option value="DAILY_REVIEW">B. Daily Session Review</option>
                <option value="WEEKLY_REVIEW">C. Weekly Performance Review</option>
                <option value="BEHAVIOURAL_ANALYSIS">D. Behavioural Pattern Analysis</option>
                <option value="PATTERN_DISCOVERY">E. AI Pattern Discovery</option>
              </Select>

              {analysisType === 'TRADE_COACH' && (
                <>
                  <Select
                    label="Closed Paper Trade"
                    value={tradeId}
                    onChange={(e) => setTradeId(e.target.value)}
                  >
                    {closedTrades.length === 0 && <option value="">No closed trades available</option>}
                    {closedTrades.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.symbol} ({t.strategyType}) — {formatINR(t.realizedPnl)}
                      </option>
                    ))}
                  </Select>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={includeScreenshots}
                      onChange={(e) => setIncludeScreenshots(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    Include trade screenshots if supported by selected provider
                  </label>
                </>
              )}

              {(analysisType === 'DAILY_REVIEW' || analysisType === 'WEEKLY_REVIEW') && (
                <Input
                  label={
                    analysisType === 'DAILY_REVIEW' ? 'Review Date (IST)' : 'Week End Date (IST)'
                  }
                  type="date"
                  value={reviewDate}
                  onChange={(e) => setReviewDate(e.target.value)}
                />
              )}

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Additional Focus / Question (Optional)
                </label>
                <textarea
                  rows={3}
                  value={userNotes}
                  onChange={(e) => setUserNotes(e.target.value)}
                  placeholder="Optional question for the AI coach..."
                  className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {errorMsg && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                  <span>{errorMsg}</span>
                  <Button type="button" size="sm" variant="secondary" onClick={() => void handleRunCoach()}>
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </Button>
                </div>
              )}

              <div className="flex justify-end">
                <Button type="submit" disabled={loading || configs.length === 0}>
                  <Send className="h-3.5 w-3.5" />
                  {loading ? 'Analyzing Snapshot...' : 'Run AI Coach'}
                </Button>
              </div>
            </form>
          </Card>

          <Card title="Coach Response & Audit Snapshot">
            {!latestResult ? (
              <div className="flex h-64 flex-col items-center justify-center gap-2 text-center text-xs text-slate-500">
                <Bot className="h-6 w-6 text-slate-400" />
                <span>
                  Select a workflow and run AI Coach. Snapshots and feedback persist to Feedback
                  History.
                </span>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="info">{latestResult.providerId}</Badge>
                  <Badge variant="neutral">{latestResult.modelId}</Badge>
                  <Badge variant="success">{latestResult.analysisType}</Badge>
                  {latestResult.screenshotAnalysisStatus && (
                    <Badge variant="neutral">
                      Screenshots: {latestResult.screenshotAnalysisStatus}
                    </Badge>
                  )}
                </div>
                <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-slate-800">
                  {latestResult.feedbackText}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-3">
          {history.length === 0 ? (
            <Card>
              <p className="py-6 text-center text-xs text-slate-500">
                No AI feedback history recorded yet.
              </p>
            </Card>
          ) : (
            history.map((item) => (
              <Card
                key={item.id}
                title={`${item.analysisType} • ${item.providerId} (${item.modelId})`}
                subtitle={`${formatISTDateTime(item.createdAt)} • Period: ${item.reviewPeriod ?? item.targetRefId ?? '—'} • v${item.version}`}
                actions={
                  <div className="flex items-center gap-1.5">
                    <Badge
                      variant={
                        item.decisionStatus === 'ACCEPTED'
                          ? 'success'
                          : item.decisionStatus === 'REJECTED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {item.decisionStatus}
                    </Badge>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleFeedbackDecision(item.id, 'ACCEPTED')}
                    >
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleFeedbackDecision(item.id, 'MODIFIED')}
                    >
                      Modified
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void handleFeedbackDecision(item.id, 'REJECTED')}
                    >
                      Reject
                    </Button>
                  </div>
                }
              >
                <p className="whitespace-pre-wrap text-xs text-slate-700">{item.feedbackText}</p>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'patterns' && (
        <div className="space-y-3">
          {patterns.length === 0 ? (
            <Card>
              <p className="py-6 text-center text-xs text-slate-500">
                Run Pattern Discovery in the Coach Console to surface candidate patterns.
              </p>
            </Card>
          ) : (
            patterns.map((p) => (
              <Card
                key={p.id}
                title={p.title}
                subtitle={`Sample Size: ${p.sampleSize} • Discovered: ${formatISTDateTime(p.discoveredAt)}`}
                actions={
                  <div className="flex items-center gap-1.5">
                    <Badge
                      variant={
                        p.status === 'APPROVED'
                          ? 'success'
                          : p.status === 'REJECTED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {p.status}
                    </Badge>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handlePatternStatus(p.id, 'TESTING')}
                    >
                      Test
                    </Button>
                    <Button size="sm" onClick={() => void handlePatternStatus(p.id, 'APPROVED')}>
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void handlePatternStatus(p.id, 'REJECTED')}
                    >
                      Reject
                    </Button>
                  </div>
                }
              >
                <p className="text-xs text-slate-700">{p.description}</p>
                {p.confidenceNotes && (
                  <p className="mt-1.5 text-[11px] font-medium text-amber-700">
                    Limitations: {p.confidenceNotes}
                  </p>
                )}
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}
