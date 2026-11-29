import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { executeStatement, queryRows } from '../../db/pool';
import type { JournalEntry, RuleAdherence } from '../../shared';

interface JournalRow extends RowDataPacket {
  id: string;
  user_id: string;
  paper_order_id: string | null;
  paper_position_id: string | null;
  setup_id: string | null;
  entry_date: Date | string;
  title: string | null;
  setup_tag: string | null;
  emotion_tag: string | null;
  rule_adherence: RuleAdherence;
  pnl_snapshot: number | null;
  market_context: string | null;
  user_reasoning: string | null;
  planned_entry: number | null;
  planned_sl: number | null;
  planned_target: number | null;
  what_went_right: string | null;
  what_went_wrong: string | null;
  lessons_learned: string | null;
  linked_rule_ids_json: string | string[] | null;
  linked_hypothesis_ids_json: string | string[] | null;
  behavior_tags_json: string | string[] | null;
  notes: string;
  ai_feedback_json: string | Record<string, unknown> | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function formatDateOnly(val: Date | string): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function parseJson<T>(val: string | T | null, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  return typeof val === 'string' ? (JSON.parse(val) as T) : val;
}

function mapJournalRow(row: JournalRow): JournalEntry {
  return {
    id: row.id,
    userId: row.user_id,
    paperOrderId: row.paper_order_id,
    paperPositionId: row.paper_position_id ?? null,
    setupId: row.setup_id ?? null,
    entryDate: formatDateOnly(row.entry_date),
    title: row.title,
    setupTag: row.setup_tag,
    emotionTag: row.emotion_tag,
    ruleAdherence: row.rule_adherence,
    pnlSnapshot: row.pnl_snapshot !== null ? Number(row.pnl_snapshot) : null,
    marketContext: row.market_context ?? null,
    userReasoning: row.user_reasoning ?? null,
    plannedEntry: row.planned_entry !== null ? Number(row.planned_entry) : null,
    plannedSl: row.planned_sl !== null ? Number(row.planned_sl) : null,
    plannedTarget: row.planned_target !== null ? Number(row.planned_target) : null,
    whatWentRight: row.what_went_right ?? null,
    whatWentWrong: row.what_went_wrong ?? null,
    lessonsLearned: row.lessons_learned ?? null,
    linkedRuleIds: parseJson<string[]>(row.linked_rule_ids_json, []),
    linkedHypothesisIds: parseJson<string[]>(row.linked_hypothesis_ids_json, []),
    behaviorTags: parseJson<string[]>(row.behavior_tags_json, []),
    notes: row.notes,
    aiFeedback: parseJson<Record<string, unknown> | null>(row.ai_feedback_json, null),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export interface JournalWriteData {
  paperOrderId: string | null;
  paperPositionId: string | null;
  setupId: string | null;
  entryDate: string;
  title: string | null;
  setupTag: string | null;
  emotionTag: string | null;
  ruleAdherence: RuleAdherence;
  pnlSnapshot: number | null;
  marketContext: string | null;
  userReasoning: string | null;
  plannedEntry: number | null;
  plannedSl: number | null;
  plannedTarget: number | null;
  whatWentRight: string | null;
  whatWentWrong: string | null;
  lessonsLearned: string | null;
  linkedRuleIds: string[];
  linkedHypothesisIds: string[];
  behaviorTags: string[];
  notes: string;
}

export const journalRepo = {
  async listByUser(userId: string): Promise<JournalEntry[]> {
    const rows = await queryRows<JournalRow[]>(
      `SELECT * FROM journal_entries WHERE user_id = ? ORDER BY entry_date DESC, updated_at DESC`,
      [userId]
    );
    return rows.map(mapJournalRow);
  },

  async findByIdAndUser(id: string, userId: string): Promise<JournalEntry | null> {
    const rows = await queryRows<JournalRow[]>(
      `SELECT * FROM journal_entries WHERE id = ? AND user_id = ? LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapJournalRow(rows[0]) : null;
  },

  async create(userId: string, input: JournalWriteData): Promise<JournalEntry> {
    const id = crypto.randomUUID();
    await executeStatement(
      `INSERT INTO journal_entries (
        id, user_id, paper_order_id, paper_position_id, setup_id, entry_date, title,
        setup_tag, emotion_tag, rule_adherence, pnl_snapshot, market_context, user_reasoning,
        planned_entry, planned_sl, planned_target, what_went_right, what_went_wrong,
        lessons_learned, linked_rule_ids_json, linked_hypothesis_ids_json, behavior_tags_json, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        input.paperOrderId,
        input.paperPositionId,
        input.setupId,
        input.entryDate,
        input.title,
        input.setupTag,
        input.emotionTag,
        input.ruleAdherence,
        input.pnlSnapshot,
        input.marketContext,
        input.userReasoning,
        input.plannedEntry,
        input.plannedSl,
        input.plannedTarget,
        input.whatWentRight,
        input.whatWentWrong,
        input.lessonsLearned,
        JSON.stringify(input.linkedRuleIds ?? []),
        JSON.stringify(input.linkedHypothesisIds ?? []),
        JSON.stringify(input.behaviorTags ?? []),
        input.notes,
      ]
    );
    return (await this.findByIdAndUser(id, userId))!;
  },

  async update(id: string, userId: string, input: JournalWriteData): Promise<JournalEntry | null> {
    const existing = await this.findByIdAndUser(id, userId);
    if (!existing) return null;

    await executeStatement(
      `UPDATE journal_entries SET
        paper_order_id = ?, paper_position_id = ?, setup_id = ?, entry_date = ?, title = ?,
        setup_tag = ?, emotion_tag = ?, rule_adherence = ?, pnl_snapshot = ?,
        market_context = ?, user_reasoning = ?, planned_entry = ?, planned_sl = ?, planned_target = ?,
        what_went_right = ?, what_went_wrong = ?, lessons_learned = ?,
        linked_rule_ids_json = ?, linked_hypothesis_ids_json = ?, behavior_tags_json = ?, notes = ?
       WHERE id = ? AND user_id = ?`,
      [
        input.paperOrderId,
        input.paperPositionId,
        input.setupId,
        input.entryDate,
        input.title,
        input.setupTag,
        input.emotionTag,
        input.ruleAdherence,
        input.pnlSnapshot,
        input.marketContext,
        input.userReasoning,
        input.plannedEntry,
        input.plannedSl,
        input.plannedTarget,
        input.whatWentRight,
        input.whatWentWrong,
        input.lessonsLearned,
        JSON.stringify(input.linkedRuleIds ?? []),
        JSON.stringify(input.linkedHypothesisIds ?? []),
        JSON.stringify(input.behaviorTags ?? []),
        input.notes,
        id,
        userId,
      ]
    );
    return this.findByIdAndUser(id, userId);
  },

  async saveAiFeedback(
    id: string,
    userId: string,
    feedback: Record<string, unknown>
  ): Promise<JournalEntry | null> {
    await executeStatement(
      `UPDATE journal_entries SET ai_feedback_json = ? WHERE id = ? AND user_id = ?`,
      [JSON.stringify(feedback), id, userId]
    );
    return this.findByIdAndUser(id, userId);
  },

  async remove(id: string, userId: string): Promise<boolean> {
    const existing = await this.findByIdAndUser(id, userId);
    if (!existing) return false;
    await executeStatement(`DELETE FROM journal_entries WHERE id = ? AND user_id = ?`, [id, userId]);
    return true;
  },
};
