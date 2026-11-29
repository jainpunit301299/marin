import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Camera, Plus, Sparkles, Trash2 } from 'lucide-react';
import type {
  JournalEntry,
  PaperPosition,
  RuleAdherence,
  ScreenshotCategory,
  TradeScreenshot,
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

const SCREENSHOT_CATEGORIES: ScreenshotCategory[] = [
  'BEFORE_ENTRY',
  'ENTRY',
  'DURING_TRADE',
  'EXIT',
  'POST_TRADE',
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export function JournalPage() {
  const { notify } = useNotifications();
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [positions, setPositions] = useState<PaperPosition[]>([]);
  const [setups, setSetups] = useState<TradingSetup[]>([]);
  const [screenshots, setScreenshots] = useState<TradeScreenshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [title, setTitle] = useState('');
  const [paperPositionId, setPaperPositionId] = useState('');
  const [setupId, setSetupId] = useState('');
  const [setupTag, setSetupTag] = useState('');
  const [emotionTag, setEmotionTag] = useState('');
  const [ruleAdherence, setRuleAdherence] = useState<RuleAdherence>('FOLLOWED');
  const [pnlSnapshot, setPnlSnapshot] = useState('');
  const [marketContext, setMarketContext] = useState('');
  const [userReasoning, setUserReasoning] = useState('');
  const [plannedEntry, setPlannedEntry] = useState('');
  const [plannedSl, setPlannedSl] = useState('');
  const [plannedTarget, setPlannedTarget] = useState('');
  const [whatWentRight, setWhatWentRight] = useState('');
  const [whatWentWrong, setWhatWentWrong] = useState('');
  const [lessonsLearned, setLessonsLearned] = useState('');
  const [behaviorTagsInput, setBehaviorTagsInput] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Per-entry screenshot upload state
  const [uploadTargetEntryId, setUploadTargetEntryId] = useState<string | null>(null);
  const [uploadCategory, setUploadCategory] = useState<ScreenshotCategory>('ENTRY');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [previewShot, setPreviewShot] = useState<TradeScreenshot | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [journalRes, posRes, dnaRes, shotsRes] = await Promise.allSettled([
        apiClient.get<JournalEntry[]>('/journal'),
        apiClient.get<PaperPosition[]>('/paper/positions'),
        apiClient.get<{ setups: TradingSetup[] }>('/dna/overview'),
        apiClient.get<TradeScreenshot[]>('/dna/screenshots'),
      ]);
      setEntries(journalRes.status === 'fulfilled' ? journalRes.value : []);
      setPositions(posRes.status === 'fulfilled' ? posRes.value : []);
      setSetups(dnaRes.status === 'fulfilled' ? dnaRes.value.setups ?? [] : []);
      setScreenshots(shotsRes.status === 'fulfilled' ? shotsRes.value : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const positionMap = useMemo(
    () => new Map(positions.map((p) => [p.id, p])),
    [positions]
  );
  const setupMap = useMemo(() => new Map(setups.map((s) => [s.id, s])), [setups]);

  const screenshotsForEntry = useCallback(
    (entry: JournalEntry) =>
      screenshots.filter(
        (s) =>
          s.journalEntryId === entry.id ||
          (entry.paperPositionId && s.paperPositionId === entry.paperPositionId)
      ),
    [screenshots]
  );

  const resetModal = () => {
    setTitle('');
    setPaperPositionId('');
    setSetupId('');
    setSetupTag('');
    setEmotionTag('');
    setPnlSnapshot('');
    setMarketContext('');
    setUserReasoning('');
    setPlannedEntry('');
    setPlannedSl('');
    setPlannedTarget('');
    setWhatWentRight('');
    setWhatWentWrong('');
    setLessonsLearned('');
    setBehaviorTagsInput('');
    setNotes('');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const behaviorTags = behaviorTagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await apiClient.post('/journal', {
        paperPositionId: paperPositionId || null,
        setupId: setupId || null,
        entryDate,
        title: title.trim() || null,
        setupTag: setupTag.trim() || (setupId ? setupMap.get(setupId)?.name ?? null : null),
        emotionTag: emotionTag.trim() || null,
        ruleAdherence,
        pnlSnapshot: pnlSnapshot.trim() ? Number(pnlSnapshot) : null,
        marketContext: marketContext.trim() || null,
        userReasoning: userReasoning.trim() || null,
        plannedEntry: plannedEntry.trim() ? Number(plannedEntry) : null,
        plannedSl: plannedSl.trim() ? Number(plannedSl) : null,
        plannedTarget: plannedTarget.trim() ? Number(plannedTarget) : null,
        whatWentRight: whatWentRight.trim() || null,
        whatWentWrong: whatWentWrong.trim() || null,
        lessonsLearned: lessonsLearned.trim() || null,
        behaviorTags,
        notes: notes.trim(),
      });
      notify({ title: 'Journal entry saved', variant: 'success' });
      setModalOpen(false);
      resetModal();
      await loadAll();
    } catch (err) {
      notify({
        title: 'Save failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadScreenshot = async (
    entry: JournalEntry,
    file: File | undefined
  ) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify({
        title: 'Unsupported image format',
        description: 'Use PNG, JPEG, or WEBP chart screenshots.',
        variant: 'warning',
      });
      return;
    }
    setUploading(true);
    try {
      const imageDataUrl = await readFileAsDataUrl(file);
      await apiClient.post('/dna/screenshots', {
        journalEntryId: entry.id,
        paperPositionId: entry.paperPositionId ?? null,
        category: uploadCategory,
        mimeType: file.type,
        imageDataUrl,
        caption: uploadCaption.trim() || null,
      });
      notify({ title: `${uploadCategory} screenshot attached`, variant: 'success' });
      setUploadTargetEntryId(null);
      setUploadCaption('');
      await loadAll();
    } catch (err) {
      notify({
        title: 'Screenshot upload failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteScreenshot = async (id: string) => {
    try {
      await apiClient.delete(`/dna/screenshots/${id}`);
      notify({ title: 'Screenshot removed', variant: 'info' });
      await loadAll();
    } catch (err) {
      notify({
        title: 'Delete failed',
        description: err instanceof ApiClientError ? err.message : 'Unexpected error',
        variant: 'error',
      });
    }
  };

  const handleAiReview = async (id: string) => {
    setReviewingId(id);
    try {
      await apiClient.post(`/journal/${id}/ai-review`, {});
      notify({ title: 'AI journal feedback generated', variant: 'success' });
      await loadAll();
    } catch (err) {
      notify({
        title: 'AI Review unavailable',
        description: err instanceof ApiClientError ? err.message : 'Configure an AI provider first',
        variant: 'warning',
      });
    } finally {
      setReviewingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.delete(`/journal/${id}`);
      notify({ title: 'Journal entry deleted', variant: 'info' });
      await loadAll();
    } catch (err) {
      notify({
        title: 'Delete failed',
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
              Trading Journal
            </h1>
            <Badge variant="success">Active Module</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Log structured reasoning, planned levels, multi-stage chart screenshots, lessons
            learned, and AI critiques.
          </p>
        </div>

        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          New Journal Entry
        </Button>
      </div>

      {loading ? (
        <div className="py-10 text-center text-xs text-slate-500">Loading journal entries...</div>
      ) : entries.length === 0 ? (
        <Card>
          <div className="py-10 text-center text-xs text-slate-500">
            No journal entries yet. Record your first trade review.
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {entries.map((entry) => {
            const linkedPos = entry.paperPositionId
              ? positionMap.get(entry.paperPositionId)
              : undefined;
            const linkedSetup = entry.setupId ? setupMap.get(entry.setupId) : undefined;
            const entryShots = screenshotsForEntry(entry);

            return (
              <Card
                key={entry.id}
                title={entry.title || `Session ${entry.entryDate}`}
                subtitle={`${entry.entryDate} • Setup: ${linkedSetup?.name || entry.setupTag || '—'} • Emotion: ${entry.emotionTag || '—'}${linkedPos ? ` • Position: ${linkedPos.symbol}` : ''}`}
                actions={
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={
                        entry.ruleAdherence === 'FOLLOWED'
                          ? 'success'
                          : entry.ruleAdherence === 'MINOR_DEVIATION'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {entry.ruleAdherence}
                    </Badge>
                    {entry.pnlSnapshot !== null && (
                      <Badge variant={entry.pnlSnapshot >= 0 ? 'success' : 'danger'}>
                        {formatINR(entry.pnlSnapshot)}
                      </Badge>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setUploadTargetEntryId((cur) => (cur === entry.id ? null : entry.id))
                      }
                    >
                      <Camera className="h-3 w-3" />
                      Screenshot ({entryShots.length})
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={reviewingId === entry.id}
                      onClick={() => void handleAiReview(entry.id)}
                    >
                      <Sparkles className="h-3 w-3" />
                      {reviewingId === entry.id ? 'Analyzing...' : 'AI Review'}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void handleDelete(entry.id)}
                      aria-label="Delete entry"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                }
              >
                <div className="space-y-2.5 text-xs">
                  {(entry.plannedEntry !== null ||
                    entry.plannedSl !== null ||
                    entry.plannedTarget !== null) && (
                    <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono-nums text-[11px] text-slate-700">
                      <span>Planned Entry: {entry.plannedEntry ?? '—'}</span>
                      <span>Planned SL: {entry.plannedSl ?? '—'}</span>
                      <span>Planned Target: {entry.plannedTarget ?? '—'}</span>
                    </div>
                  )}

                  {entry.marketContext && (
                    <div>
                      <span className="font-semibold text-slate-500">Market Context: </span>
                      <span className="text-slate-800">{entry.marketContext}</span>
                    </div>
                  )}

                  {entry.userReasoning && (
                    <div>
                      <span className="font-semibold text-slate-500">Trade Reasoning: </span>
                      <span className="text-slate-800">{entry.userReasoning}</span>
                    </div>
                  )}

                  <p className="whitespace-pre-wrap text-slate-800">{entry.notes}</p>

                  {(entry.whatWentRight || entry.whatWentWrong || entry.lessonsLearned) && (
                    <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-3">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                          What Went Right
                        </div>
                        <div className="mt-0.5 text-slate-700">{entry.whatWentRight || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                          What Went Wrong
                        </div>
                        <div className="mt-0.5 text-slate-700">{entry.whatWentWrong || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                          Lessons Learned
                        </div>
                        <div className="mt-0.5 text-slate-700">{entry.lessonsLearned || '—'}</div>
                      </div>
                    </div>
                  )}

                  {entry.behaviorTags && entry.behaviorTags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {entry.behaviorTags.map((tag) => (
                        <Badge key={tag} variant="neutral">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {uploadTargetEntryId === entry.id && (
                    <div className="space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/50 p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                        Attach Chart Screenshot
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                        <Select
                          label="Stage Category"
                          value={uploadCategory}
                          onChange={(e) =>
                            setUploadCategory(e.target.value as ScreenshotCategory)
                          }
                        >
                          {SCREENSHOT_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </Select>
                        <Input
                          label="Caption (optional)"
                          value={uploadCaption}
                          onChange={(e) => setUploadCaption(e.target.value)}
                          placeholder="e.g. 5m VWAP rejection before entry"
                        />
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            Image File (PNG / JPG / WEBP)
                          </label>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={uploading}
                            onChange={(e) =>
                              void handleUploadScreenshot(entry, e.target.files?.[0])
                            }
                            className="text-[11px] text-slate-600 file:mr-2 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-slate-700"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {entryShots.length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5 pt-1 md:grid-cols-4">
                      {entryShots.map((shot) => (
                        <div
                          key={shot.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-2"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewShot(shot)}
                            className="block w-full overflow-hidden rounded border border-slate-200 bg-white"
                          >
                            <img
                              src={shot.imageDataUrl}
                              alt={shot.caption || shot.category}
                              className="h-24 w-full object-cover"
                            />
                          </button>
                          <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
                            <span className="truncate font-semibold text-blue-700">
                              {shot.category}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteScreenshot(shot.id)}
                              className="text-rose-600 hover:text-rose-700"
                              aria-label="Remove screenshot"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                          {shot.caption && (
                            <div className="truncate text-[10px] text-slate-500">
                              {shot.caption}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {entry.aiFeedback && (
                    <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs">
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-blue-700">
                        AI Review ({String(entry.aiFeedback.providerId ?? 'Provider')} /{' '}
                        {String(entry.aiFeedback.modelId ?? '')})
                      </div>
                      <p className="whitespace-pre-wrap text-slate-700">
                        {String(entry.aiFeedback.summary ?? '')}
                      </p>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Journal Entry">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Entry Date"
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              required
            />
            <Input
              label="P&L Snapshot (₹)"
              type="number"
              step="0.01"
              value={pnlSnapshot}
              onChange={(e) => setPnlSnapshot(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Link Paper Position (optional)"
              value={paperPositionId}
              onChange={(e) => setPaperPositionId(e.target.value)}
            >
              <option value="">None</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.symbol} ({p.isOpen ? 'OPEN' : 'CLOSED'} • P&amp;L ₹
                  {(p.isOpen ? p.unrealizedPnl : p.realizedPnl).toFixed(0)})
                </option>
              ))}
            </Select>
            <Select
              label="Link Trading Setup (optional)"
              value={setupId}
              onChange={(e) => setSetupId(e.target.value)}
            >
              <option value="">None</option>
              {setups.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.direction})
                </option>
              ))}
            </Select>
          </div>

          <Input
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. NIFTY Morning VWAP Pullback"
          />

          <div className="grid grid-cols-3 gap-2">
            <Input
              label="Setup Tag"
              value={setupTag}
              onChange={(e) => setSetupTag(e.target.value)}
              placeholder="VWAP Pullback"
            />
            <Input
              label="Emotion Tag"
              value={emotionTag}
              onChange={(e) => setEmotionTag(e.target.value)}
              placeholder="Calm / FOMO"
            />
            <Select
              label="Rule Adherence"
              value={ruleAdherence}
              onChange={(e) => setRuleAdherence(e.target.value as RuleAdherence)}
            >
              <option value="FOLLOWED">FOLLOWED</option>
              <option value="MINOR_DEVIATION">MINOR_DEVIATION</option>
              <option value="BROKEN">BROKEN</option>
            </Select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Input
              label="Planned Entry"
              type="number"
              step="0.01"
              value={plannedEntry}
              onChange={(e) => setPlannedEntry(e.target.value)}
            />
            <Input
              label="Planned SL"
              type="number"
              step="0.01"
              value={plannedSl}
              onChange={(e) => setPlannedSl(e.target.value)}
            />
            <Input
              label="Planned Target"
              type="number"
              step="0.01"
              value={plannedTarget}
              onChange={(e) => setPlannedTarget(e.target.value)}
            />
          </div>

          <Input
            label="Market Context"
            value={marketContext}
            onChange={(e) => setMarketContext(e.target.value)}
            placeholder="e.g. Trending above VWAP, India VIX 13.5"
          />
          <Input
            label="Trade Reasoning"
            value={userReasoning}
            onChange={(e) => setUserReasoning(e.target.value)}
            placeholder="Why this trade was taken"
          />

          <div className="grid grid-cols-3 gap-2">
            <Input
              label="What Went Right"
              value={whatWentRight}
              onChange={(e) => setWhatWentRight(e.target.value)}
            />
            <Input
              label="What Went Wrong"
              value={whatWentWrong}
              onChange={(e) => setWhatWentWrong(e.target.value)}
            />
            <Input
              label="Lessons Learned"
              value={lessonsLearned}
              onChange={(e) => setLessonsLearned(e.target.value)}
            />
          </div>

          <Input
            label="Behavior Tags (comma separated)"
            value={behaviorTagsInput}
            onChange={(e) => setBehaviorTagsInput(e.target.value)}
            placeholder="e.g. patient_entry, moved_sl, early_exit"
          />

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Trade Reflection &amp; Execution Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              required
              className="rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 shadow-2xs focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Entry'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(previewShot)}
        onClose={() => setPreviewShot(null)}
        title={previewShot ? `${previewShot.category} Screenshot` : 'Screenshot'}
      >
        {previewShot && (
          <div className="space-y-2">
            <img
              src={previewShot.imageDataUrl}
              alt={previewShot.caption || previewShot.category}
              className="max-h-[70vh] w-full rounded object-contain"
            />
            {previewShot.caption && (
              <p className="text-xs text-slate-600">{previewShot.caption}</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
