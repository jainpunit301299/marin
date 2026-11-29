import type {
  DataReliability,
  JournalEntry,
  PaperOrder,
  PaperPosition,
  PerformanceBucket,
  PersonalPerformanceReport,
} from '@ptrm/shared';

function getISTSessionBucket(isoTimestamp: string): { key: string; label: string } {
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(isoTimestamp));

  if (hhmm >= '09:15' && hhmm < '11:00') {
    return { key: 'MORNING_OPEN', label: 'Morning Open (09:15–10:59 IST)' };
  }
  if (hhmm >= '11:00' && hhmm < '13:30') {
    return { key: 'MIDDAY', label: 'Midday Session (11:00–13:29 IST)' };
  }
  if (hhmm >= '13:30' && hhmm <= '15:30') {
    return { key: 'CLOSING', label: 'Closing Session (13:30–15:30 IST)' };
  }
  return { key: 'OFF_SESSION', label: 'Off-Market / Simulated Time' };
}

export function classifyReliability(
  sampleSize: number,
  minReliableSampleSize: number
): { reliability: DataReliability; warning: string | null } {
  const insufficientCutoff = Math.max(5, Math.floor(minReliableSampleSize * 0.25));
  const lowCutoff = Math.max(insufficientCutoff + 1, Math.floor(minReliableSampleSize * 0.6));

  if (sampleSize === 0) {
    return {
      reliability: 'INSUFFICIENT_SAMPLE',
      warning: `No closed trades recorded yet (0/${minReliableSampleSize} needed for statistical reliability).`,
    };
  }
  if (sampleSize < insufficientCutoff) {
    return {
      reliability: 'INSUFFICIENT_SAMPLE',
      warning: `Only ${sampleSize} closed trade(s); minimum ${minReliableSampleSize} trades recommended before relying on win-rate or expectancy.`,
    };
  }
  if (sampleSize < lowCutoff) {
    return {
      reliability: 'LOW_CONFIDENCE',
      warning: `Low sample size (${sampleSize}/${minReliableSampleSize}); metrics remain volatile and capped conservatively.`,
    };
  }
  if (sampleSize < minReliableSampleSize) {
    return {
      reliability: 'MODERATE_CONFIDENCE',
      warning: `Moderate sample size (${sampleSize}/${minReliableSampleSize}); approaching established baseline.`,
    };
  }
  return {
    reliability: 'ESTABLISHED',
    warning: null,
  };
}

export function computeBucketMetrics(
  key: string,
  label: string,
  trades: PaperPosition[],
  minReliableSampleSize: number
): PerformanceBucket {
  const ordered = [...trades].sort(
    (a, b) =>
      new Date(a.closedAt ?? a.openedAt).getTime() -
      new Date(b.closedAt ?? b.openedAt).getTime()
  );

  const sampleSize = ordered.length;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let sumWins = 0;
  let sumLossesAbs = 0;
  let totalCosts = 0;
  let totalNetPnl = 0;
  let totalGrossPnl = 0;

  let rSum = 0;
  let rCount = 0;

  let maxConsecutiveLosses = 0;
  let runningLossStreak = 0;
  let cumulative = 0;
  let peakCumulative = 0;
  let maxDrawdown = 0;

  for (const pos of ordered) {
    // Note: pos.realizedPnl is already net of costs when NET_AFTER_COSTS was active, or gross otherwise.
    // We report totalCosts from estimatedCostsAmount and compute gross as realized + costs when costs were subtracted.
    const netPnl = Number(pos.realizedPnl);
    const costs = Number(pos.estimatedCostsAmount ?? 0);
    const grossPnl = Number((netPnl + costs).toFixed(4));

    totalNetPnl += netPnl;
    totalGrossPnl += grossPnl;
    totalCosts += costs;

    if (netPnl > 0) {
      wins += 1;
      sumWins += netPnl;
      runningLossStreak = 0;
    } else if (netPnl < 0) {
      losses += 1;
      sumLossesAbs += Math.abs(netPnl);
      runningLossStreak += 1;
      if (runningLossStreak > maxConsecutiveLosses) {
        maxConsecutiveLosses = runningLossStreak;
      }
    } else {
      breakeven += 1;
      runningLossStreak = 0;
    }

    if (pos.estimatedRiskAmount > 0) {
      rSum += netPnl / pos.estimatedRiskAmount;
      rCount += 1;
    }

    cumulative += netPnl;
    if (cumulative > peakCumulative) {
      peakCumulative = cumulative;
    }
    const dd = peakCumulative - cumulative;
    if (dd > maxDrawdown) {
      maxDrawdown = dd;
    }
  }

  const winRatePct = sampleSize > 0 ? Number(((wins / sampleSize) * 100).toFixed(2)) : null;
  const avgWin = wins > 0 ? Number((sumWins / wins).toFixed(2)) : null;
  const avgLoss = losses > 0 ? Number((sumLossesAbs / losses).toFixed(2)) : null;
  const realizedExpectancy =
    sampleSize > 0 ? Number((totalNetPnl / sampleSize).toFixed(2)) : null;
  const profitFactor =
    sumLossesAbs > 0
      ? Number((sumWins / sumLossesAbs).toFixed(2))
      : wins > 0
        ? null // Undefined/infinite PF when 0 losses; do not fabricate a number
        : null;
  const avgRMultiple = rCount > 0 ? Number((rSum / rCount).toFixed(2)) : null;

  const { reliability, warning } = classifyReliability(sampleSize, minReliableSampleSize);

  return {
    key,
    label,
    sampleSize,
    wins,
    losses,
    breakeven,
    winRatePct,
    avgWin,
    avgLoss,
    grossPnl: Number(totalGrossPnl.toFixed(2)),
    totalCosts: Number(totalCosts.toFixed(2)),
    netPnl: Number(totalNetPnl.toFixed(2)),
    realizedExpectancy,
    profitFactor,
    avgRMultiple,
    maxConsecutiveLosses,
    currentLosingStreak: runningLossStreak,
    maxDrawdown: Number(maxDrawdown.toFixed(2)),
    reliability,
    reliabilityWarning: warning,
  };
}

export function analyzePersonalPerformance(
  positions: PaperPosition[],
  orders: PaperOrder[],
  journalEntries: JournalEntry[],
  minReliableSampleSize = 20
): PersonalPerformanceReport {
  const closedTrades = positions.filter((p) => !p.isOpen);

  // Map journal setupTag via linked paperOrderId -> order symbol+openedAt match
  const orderById = new Map<string, PaperOrder>(orders.map((o) => [o.id, o]));
  const journalTagByPlanAndSymbol = new Map<string, string>();
  for (const j of journalEntries) {
    if (j.paperOrderId && j.setupTag) {
      const ord = orderById.get(j.paperOrderId);
      if (ord) {
        journalTagByPlanAndSymbol.set(`${ord.symbol}:${ord.createdAt.slice(0, 10)}`, j.setupTag);
      }
    }
  }

  const overall = computeBucketMetrics(
    'OVERALL',
    'All Closed Paper Trades',
    closedTrades,
    minReliableSampleSize
  );

  const strategyMap = new Map<string, PaperPosition[]>();
  const classificationMap = new Map<string, PaperPosition[]>();
  const sessionMap = new Map<string, { label: string; items: PaperPosition[] }>();
  const setupTagMap = new Map<string, PaperPosition[]>();

  for (const pos of closedTrades) {
    const sList = strategyMap.get(pos.strategyType) ?? [];
    sList.push(pos);
    strategyMap.set(pos.strategyType, sList);

    const cList = classificationMap.get(pos.tradeClassification) ?? [];
    cList.push(pos);
    classificationMap.set(pos.tradeClassification, cList);

    const sess = getISTSessionBucket(pos.openedAt);
    const sessEntry = sessionMap.get(sess.key) ?? { label: sess.label, items: [] };
    sessEntry.items.push(pos);
    sessionMap.set(sess.key, sessEntry);

    const tag = journalTagByPlanAndSymbol.get(`${pos.symbol}:${pos.openedAt.slice(0, 10)}`);
    if (tag) {
      const tList = setupTagMap.get(tag) ?? [];
      tList.push(pos);
      setupTagMap.set(tag, tList);
    }
  }

  const byStrategy = Array.from(strategyMap.entries()).map(([key, items]) =>
    computeBucketMetrics(key, key.replace(/_/g, ' '), items, minReliableSampleSize)
  );

  const byClassification = Array.from(classificationMap.entries()).map(([key, items]) =>
    computeBucketMetrics(key, key.replace(/_/g, ' '), items, minReliableSampleSize)
  );

  const bySession = Array.from(sessionMap.entries()).map(([key, entry]) =>
    computeBucketMetrics(key, entry.label, entry.items, minReliableSampleSize)
  );

  const bySetupTag = Array.from(setupTagMap.entries()).map(([key, items]) =>
    computeBucketMetrics(key, key, items, minReliableSampleSize)
  );

  const byTradingMode = [
    computeBucketMetrics('PAPER', 'PAPER Mode', closedTrades, minReliableSampleSize),
  ];

  return {
    minReliableSampleSize,
    overall,
    byStrategy,
    byClassification,
    bySession,
    bySetupTag,
    byTradingMode,
    generatedAt: new Date().toISOString(),
  };
}
