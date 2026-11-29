import type {
  AnalyticsTradeRow,
  AuditLogEntry,
  InferredBehaviourSignal,
  JournalEntry,
} from '../../shared';

/**
 * Infers possible behavioural patterns strictly from logged actions (no invented emotions).
 * Every signal is explicitly labeled `isInferred: true` with supporting trade IDs.
 */
export function detectInferredBehaviours(
  trades: AnalyticsTradeRow[],
  journals: JournalEntry[],
  auditLogs: AuditLogEntry[]
): InferredBehaviourSignal[] {
  const signals: InferredBehaviourSignal[] = [];

  // 1. Unplanned trades (no Trading Plan linked)
  const unplanned = trades.filter((t) => !t.tradingPlanId);
  if (unplanned.length > 0) {
    signals.push({
      behaviourKey: 'UNPLANNED_TRADES',
      label: 'Unplanned Trades (No Linked Trading Plan)',
      description: `${unplanned.length} closed trade(s) were entered without linking to an active Trading Plan.`,
      isInferred: true,
      supportingTradeIds: unplanned.map((t) => t.id),
      occurrences: unplanned.length,
      confidence: unplanned.length >= 5 ? 'HIGH' : unplanned.length >= 2 ? 'MODERATE' : 'LOW',
    });
  }

  // 2. Counter-directional / impulse trades
  const counterTrades = trades.filter((t) => t.tradeClassification === 'COUNTER_DIRECTIONAL');
  if (counterTrades.length > 0) {
    const counterLosses = counterTrades.filter((t) => t.netPnl < 0).length;
    signals.push({
      behaviourKey: 'COUNTER_DIRECTIONAL_FREQUENCY',
      label: 'Counter-Directional Entries',
      description: `${counterTrades.length} counter-directional trade(s) logged (${counterLosses} ended in net loss).`,
      isInferred: true,
      supportingTradeIds: counterTrades.map((t) => t.id),
      occurrences: counterTrades.length,
      confidence: counterTrades.length >= 5 ? 'HIGH' : 'LOW',
    });
  }

  // 3. Premature exits
  const prematureExits = trades.filter((t) => t.targetOutcome === 'PREMATURE_EXIT');
  if (prematureExits.length > 0) {
    signals.push({
      behaviourKey: 'PREMATURE_EXITS',
      label: 'Premature Exits Before Planned Target',
      description: `${prematureExits.length} winning trade(s) exited before reaching the planned target price.`,
      isInferred: true,
      supportingTradeIds: prematureExits.map((t) => t.id),
      occurrences: prematureExits.length,
      confidence: prematureExits.length >= 5 ? 'HIGH' : 'MODERATE',
    });
  }

  // 4. Exceeding Stop-Loss / Moving SL
  const exceededSl = trades.filter((t) => t.slDiscipline === 'EXCEEDED_SL');
  if (exceededSl.length > 0) {
    signals.push({
      behaviourKey: 'EXCEEDED_STOP_LOSS',
      label: 'Losses Exceeding Recorded Stop-Loss',
      description: `${exceededSl.length} closed trade(s) exited worse than the recorded stop-loss level.`,
      isInferred: true,
      supportingTradeIds: exceededSl.map((t) => t.id),
      occurrences: exceededSl.length,
      confidence: exceededSl.length >= 3 ? 'HIGH' : 'MODERATE',
    });
  }

  // 5. Missing Stop-Loss
  const noSl = trades.filter((t) => t.slDiscipline === 'NO_SL');
  if (noSl.length > 0) {
    signals.push({
      behaviourKey: 'NO_STOP_LOSS_RECORDED',
      label: 'Trades Without Recorded Stop-Loss',
      description: `${noSl.length} trade(s) lacked an explicit stop-loss at entry.`,
      isInferred: true,
      supportingTradeIds: noSl.map((t) => t.id),
      occurrences: noSl.length,
      confidence: noSl.length >= 3 ? 'HIGH' : 'LOW',
    });
  }

  // 6. Repeated trading immediately after losses (within 15 minutes of previous losing close)
  const sorted = [...trades].sort(
    (a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime()
  );
  const rapidReEntries: string[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const curr = sorted[i]!;
    if (prev.netPnl < 0) {
      const gapMinutes =
        (new Date(curr.openedAt).getTime() - new Date(prev.closedAt).getTime()) / 60000;
      if (gapMinutes >= 0 && gapMinutes <= 15) {
        rapidReEntries.push(curr.id);
      }
    }
  }
  if (rapidReEntries.length > 0) {
    signals.push({
      behaviourKey: 'RAPID_POST_LOSS_REENTRY',
      label: 'Rapid Re-Entry Within 15m of a Loss',
      description: `${rapidReEntries.length} trade(s) opened within 15 minutes after closing a losing trade (possible tilt/revenge signal).`,
      isInferred: true,
      supportingTradeIds: rapidReEntries,
      occurrences: rapidReEntries.length,
      confidence: rapidReEntries.length >= 3 ? 'MODERATE' : 'LOW',
    });
  }

  // 7. Rule breaches & rejected impulse orders
  const brokenJournals = journals.filter((j) => j.ruleAdherence === 'BROKEN');
  if (brokenJournals.length > 0) {
    signals.push({
      behaviourKey: 'LOGGED_RULE_BREAKS',
      label: 'Self-Logged Rule Deviations / Breaches',
      description: `${brokenJournals.length} journal entry/entries marked with BROKEN rule adherence.`,
      isInferred: true,
      supportingTradeIds: brokenJournals
        .map((j) => j.paperPositionId)
        .filter((id): id is string => Boolean(id)),
      occurrences: brokenJournals.length,
      confidence: 'HIGH',
    });
  }

  const riskRejections = auditLogs.filter((a) => a.action === 'PAPER_ORDER_RISK_REJECTED');
  if (riskRejections.length > 0) {
    signals.push({
      behaviourKey: 'RISK_GATE_REJECTIONS',
      label: 'Orders Blocked by Risk Engine',
      description: `${riskRejections.length} attempted paper order(s) violated configured risk/reserve limits.`,
      isInferred: true,
      supportingTradeIds: [],
      occurrences: riskRejections.length,
      confidence: riskRejections.length >= 3 ? 'HIGH' : 'MODERATE',
    });
  }

  return signals;
}
