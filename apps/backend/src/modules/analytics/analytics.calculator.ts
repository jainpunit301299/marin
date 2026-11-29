import type {
  AdaptiveRiskMode,
  AdvancedAnalyticsReport,
  AnalyticsDashboardKPIs,
  AnalyticsDimensionRow,
  AnalyticsFilterQuery,
  AnalyticsTradeRow,
  AuditLogEntry,
  DailyEquityPoint,
  DrawdownRecoveryPeriod,
  EquityCurvePoint,
  GivebackSummary,
  JournalEntry,
  PaperOrder,
  PaperPosition,
  RecommendationSnapshotRecord,
  TradingPlan,
} from '@ptrm/shared';

function getISTDateString(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function getISTWeekday(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(new Date(iso));
}

function getISTSession(iso: string): { key: string; label: string } {
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
  if (hhmm >= '09:15' && hhmm < '11:00') return { key: 'MORNING_OPEN', label: 'Morning (09:15–10:59)' };
  if (hhmm >= '11:00' && hhmm < '13:30') return { key: 'MIDDAY', label: 'Midday (11:00–13:29)' };
  if (hhmm >= '13:30' && hhmm <= '15:30') return { key: 'CLOSING', label: 'Closing (13:30–15:30)' };
  return { key: 'OFF_SESSION', label: 'Off-Market / Sim' };
}

export function inferTradeDirection(pos: PaperPosition): 'BULLISH' | 'BEARISH' {
  if (pos.strategyType === 'BULL_CALL_SPREAD' || pos.strategyType === 'BULL_PUT_SPREAD') {
    return 'BULLISH';
  }
  if (pos.strategyType === 'BEAR_CALL_SPREAD' || pos.strategyType === 'BEAR_PUT_SPREAD') {
    return 'BEARISH';
  }
  if (pos.instrumentType === 'PE') {
    return pos.side === 'BUY' ? 'BEARISH' : 'BULLISH';
  }
  return pos.side === 'BUY' ? 'BULLISH' : 'BEARISH';
}

function buildDimensionRow(
  key: string,
  label: string,
  rows: AnalyticsTradeRow[]
): AnalyticsDimensionRow {
  let wins = 0;
  let losses = 0;
  let sumWins = 0;
  let sumLossesAbs = 0;
  let netPnl = 0;
  let grossPnl = 0;
  let totalCosts = 0;
  let rSum = 0;
  let rCount = 0;

  for (const r of rows) {
    netPnl += r.netPnl;
    grossPnl += r.grossPnl;
    totalCosts += r.tradingCosts;
    if (r.netPnl > 0) {
      wins += 1;
      sumWins += r.netPnl;
    } else if (r.netPnl < 0) {
      losses += 1;
      sumLossesAbs += Math.abs(r.netPnl);
    }
    if (r.rMultiple !== null) {
      rSum += r.rMultiple;
      rCount += 1;
    }
  }

  const tradesCount = rows.length;
  return {
    key,
    label,
    tradesCount,
    wins,
    losses,
    winRatePct: tradesCount > 0 ? Number(((wins / tradesCount) * 100).toFixed(2)) : null,
    netPnl: Number(netPnl.toFixed(2)),
    grossPnl: Number(grossPnl.toFixed(2)),
    totalCosts: Number(totalCosts.toFixed(2)),
    expectancy: tradesCount > 0 ? Number((netPnl / tradesCount).toFixed(2)) : null,
    profitFactor: sumLossesAbs > 0 ? Number((sumWins / sumLossesAbs).toFixed(2)) : null,
    avgRMultiple: rCount > 0 ? Number((rSum / rCount).toFixed(2)) : null,
    tradeIds: rows.map((r) => r.id),
  };
}

function groupIntoDimensions(
  rows: AnalyticsTradeRow[],
  keyFn: (r: AnalyticsTradeRow) => { key: string; label: string }
): AnalyticsDimensionRow[] {
  const map = new Map<string, { label: string; items: AnalyticsTradeRow[] }>();
  for (const r of rows) {
    const { key, label } = keyFn(r);
    const existing = map.get(key) ?? { label, items: [] };
    existing.items.push(r);
    map.set(key, existing);
  }
  return Array.from(map.entries()).map(([key, val]) =>
    buildDimensionRow(key, val.label, val.items)
  );
}

export interface AnalyticsInputData {
  positions: PaperPosition[];
  orders: PaperOrder[];
  plans: TradingPlan[];
  journals: JournalEntry[];
  recommendations: RecommendationSnapshotRecord[];
  auditLogs: AuditLogEntry[];
  filters: AnalyticsFilterQuery;
}

export function computeAdvancedAnalytics(data: AnalyticsInputData): AdvancedAnalyticsReport {
  const planById = new Map(data.plans.map((p) => [p.id, p]));
  const orderById = new Map(data.orders.map((o) => [o.id, o]));
  const recById = new Map(data.recommendations.map((r) => [r.id, r]));

  // Map order -> adaptive riskMode & position -> journal entry
  const recBySymbolDate = new Map<string, AdaptiveRiskMode>();
  for (const ord of data.orders) {
    if (ord.adaptiveRecommendationId) {
      const rec = recById.get(ord.adaptiveRecommendationId);
      if (rec) {
        recBySymbolDate.set(`${ord.symbol}:${ord.createdAt.slice(0, 10)}`, rec.riskMode);
      }
    }
  }

  const journalByPositionId = new Map<string, JournalEntry>();
  const journalBySymbolDate = new Map<string, JournalEntry>();
  for (const j of data.journals) {
    if (j.paperPositionId) {
      journalByPositionId.set(j.paperPositionId, j);
    }
    if (j.paperOrderId) {
      const ord = orderById.get(j.paperOrderId);
      if (ord) {
        journalBySymbolDate.set(`${ord.symbol}:${ord.createdAt.slice(0, 10)}`, j);
      }
    }
  }

  const openPositionsAll = data.positions.filter((p) => p.isOpen);
  const closedPositionsAll = data.positions
    .filter((p) => !p.isOpen)
    .sort(
      (a, b) =>
        new Date(a.closedAt ?? a.openedAt).getTime() -
        new Date(b.closedAt ?? b.openedAt).getTime()
    );

  // Convert closed positions to enriched AnalyticsTradeRow
  const allRows: AnalyticsTradeRow[] = closedPositionsAll.map((pos) => {
    const netPnl = Number(pos.realizedPnl);
    const tradingCosts = Number(pos.estimatedCostsAmount ?? 0);
    const grossPnl = Number((netPnl + tradingCosts).toFixed(2));
    const plannedRisk = Number(pos.estimatedRiskAmount ?? 0);
    const actualRisk =
      pos.stopLossPrice !== null
        ? Number((Math.abs(pos.averagePrice - pos.stopLossPrice) * pos.quantity + tradingCosts).toFixed(2))
        : plannedRisk;

    const dir = pos.side === 'BUY' ? 1 : -1;
    let plannedRr: number | null = null;
    if (pos.targetPrice !== null && pos.stopLossPrice !== null) {
      const slDist = Math.abs(pos.averagePrice - pos.stopLossPrice);
      const tgtDist = dir * (pos.targetPrice - pos.averagePrice);
      if (slDist > 0 && tgtDist > 0) {
        plannedRr = Number((tgtDist / slDist).toFixed(2));
      }
    }

    const rMultiple =
      plannedRisk > 0 ? Number((netPnl / plannedRisk).toFixed(2)) : null;
    const actualRr = rMultiple;

    const openMs = new Date(pos.openedAt).getTime();
    const closeMs = pos.closedAt ? new Date(pos.closedAt).getTime() : NaN;
    const holdingDurationMinutes =
      Number.isFinite(openMs) && Number.isFinite(closeMs) && closeMs >= openMs
        ? Number(((closeMs - openMs) / 60000).toFixed(1))
        : null;

    let slDiscipline: AnalyticsTradeRow['slDiscipline'] = 'NO_SL';
    if (pos.stopLossPrice !== null) {
      const slBreached =
        pos.side === 'BUY' ? pos.lastPrice < pos.stopLossPrice : pos.lastPrice > pos.stopLossPrice;
      slDiscipline = slBreached ? 'EXCEEDED_SL' : 'RESPECTED';
    }

    let targetOutcome: AnalyticsTradeRow['targetOutcome'] = 'NO_TARGET';
    if (pos.targetPrice !== null) {
      const hitTarget =
        pos.side === 'BUY' ? pos.lastPrice >= pos.targetPrice : pos.lastPrice <= pos.targetPrice;
      if (hitTarget) {
        targetOutcome = 'HIT_TARGET';
      } else if (netPnl < 0) {
        targetOutcome = 'STOPPED_OUT';
      } else {
        targetOutcome = 'PREMATURE_EXIT';
      }
    }

    const journal =
      journalByPositionId.get(pos.id) ??
      journalBySymbolDate.get(`${pos.symbol}:${pos.openedAt.slice(0, 10)}`);

    const riskMode = recBySymbolDate.get(`${pos.symbol}:${pos.openedAt.slice(0, 10)}`) ?? null;
    const planTitle = pos.tradingPlanId ? (planById.get(pos.tradingPlanId)?.title ?? null) : null;

    return {
      id: pos.id,
      symbol: pos.symbol,
      exchange: pos.exchange,
      instrumentType: pos.instrumentType,
      side: pos.side,
      quantity: pos.quantity,
      lotSize: pos.lotSize,
      strategyType: pos.strategyType,
      tradeClassification: pos.tradeClassification,
      tradingPlanId: pos.tradingPlanId,
      tradingPlanTitle: planTitle,
      riskMode,
      directionBias: inferTradeDirection(pos),
      averagePrice: pos.averagePrice,
      exitPrice: pos.lastPrice,
      stopLossPrice: pos.stopLossPrice,
      targetPrice: pos.targetPrice,
      plannedRisk,
      actualRisk,
      grossPnl,
      tradingCosts,
      netPnl,
      rMultiple,
      plannedRr,
      actualRr,
      holdingDurationMinutes,
      slDiscipline,
      targetOutcome,
      openedAt: pos.openedAt,
      closedAt: pos.closedAt ?? pos.openedAt,
      setupTag: journal?.setupTag ?? null,
      ruleAdherence: journal?.ruleAdherence ?? null,
    };
  });

  // Apply Analytics Filters consistently
  const f = data.filters;
  const filteredRows = allRows.filter((row) => {
    const closeDateIST = getISTDateString(row.closedAt);
    if (f.fromDate && closeDateIST < f.fromDate) return false;
    if (f.toDate && closeDateIST > f.toDate) return false;
    if (f.tradingPlanId && row.tradingPlanId !== f.tradingPlanId) return false;
    if (f.strategyType && row.strategyType !== f.strategyType) return false;
    if (f.tradeClassification && row.tradeClassification !== f.tradeClassification) return false;
    if (f.modeCategory === 'OPTIONS_BUYING' && row.strategyType !== 'OPTIONS_BUYING') return false;
    if (
      f.modeCategory === 'DEFINED_RISK_SELLING' &&
      row.strategyType === 'OPTIONS_BUYING'
    ) {
      return false;
    }
    if (f.direction && row.directionBias !== f.direction) return false;
    if (f.outcome === 'WIN' && row.netPnl <= 0) return false;
    if (f.outcome === 'LOSS' && row.netPnl >= 0) return false;
    if (f.riskMode && row.riskMode !== f.riskMode) return false;
    return true;
  });

  // Compute Equity Curve, Drawdown, Recovery & Streaks
  let cumulativePnl = 0;
  let peakPnl = 0;
  let maxDrawdown = 0;
  let maxDrawdownPct: number | null = null;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let totalTradingCosts = 0;
  let sumNetWins = 0;
  let sumNetLossesAbs = 0;
  let rSum = 0;
  let rCount = 0;
  let actualRrSum = 0;
  let actualRrCount = 0;
  let plannedRrSum = 0;
  let plannedRrCount = 0;
  let durationSum = 0;
  let durationCount = 0;

  let curWinStreak = 0;
  let maxConsecutiveWins = 0;
  let curLossStreak = 0;
  let maxConsecutiveLosses = 0;
  let totalLosingStreaks = 0;

  const equityCurve: EquityCurvePoint[] = [];
  const recoveryPeriods: DrawdownRecoveryPeriod[] = [];
  let activeDrawdown: {
    peakDate: string;
    troughDate: string;
    maxDd: number;
    tradesCount: number;
  } | null = null;

  const dailyMap = new Map<string, { tradesCount: number; dayNetPnl: number }>();

  for (const row of filteredRows) {
    totalTradingCosts += row.tradingCosts;
    if (row.netPnl > 0) {
      wins += 1;
      sumNetWins += row.netPnl;
      grossProfit += Math.max(0, row.grossPnl);
      curWinStreak += 1;
      maxConsecutiveWins = Math.max(maxConsecutiveWins, curWinStreak);
      curLossStreak = 0;
    } else if (row.netPnl < 0) {
      losses += 1;
      sumNetLossesAbs += Math.abs(row.netPnl);
      grossLoss += Math.abs(Math.min(0, row.grossPnl));
      if (curLossStreak === 0) totalLosingStreaks += 1;
      curLossStreak += 1;
      maxConsecutiveLosses = Math.max(maxConsecutiveLosses, curLossStreak);
      curWinStreak = 0;
    } else {
      breakeven += 1;
      curWinStreak = 0;
      curLossStreak = 0;
    }

    if (row.rMultiple !== null) {
      rSum += row.rMultiple;
      rCount += 1;
    }
    if (row.actualRr !== null) {
      actualRrSum += row.actualRr;
      actualRrCount += 1;
    }
    if (row.plannedRr !== null) {
      plannedRrSum += row.plannedRr;
      plannedRrCount += 1;
    }
    if (row.holdingDurationMinutes !== null) {
      durationSum += row.holdingDurationMinutes;
      durationCount += 1;
    }

    cumulativePnl = Number((cumulativePnl + row.netPnl).toFixed(2));
    const dateStr = getISTDateString(row.closedAt);

    if (cumulativePnl >= peakPnl) {
      if (activeDrawdown) {
        recoveryPeriods.push({
          peakDate: activeDrawdown.peakDate,
          troughDate: activeDrawdown.troughDate,
          recoveredDate: dateStr,
          maxDrawdownAmount: Number(activeDrawdown.maxDd.toFixed(2)),
          tradesToRecover: activeDrawdown.tradesCount,
        });
        activeDrawdown = null;
      }
      peakPnl = cumulativePnl;
    }

    const drawdown = Number(Math.max(0, peakPnl - cumulativePnl).toFixed(2));
    const drawdownPct = peakPnl > 0 ? Number(((drawdown / peakPnl) * 100).toFixed(2)) : null;

    if (drawdown > 0) {
      if (!activeDrawdown) {
        activeDrawdown = {
          peakDate: dateStr,
          troughDate: dateStr,
          maxDd: drawdown,
          tradesCount: 1,
        };
      } else {
        activeDrawdown.tradesCount += 1;
        if (drawdown > activeDrawdown.maxDd) {
          activeDrawdown.maxDd = drawdown;
          activeDrawdown.troughDate = dateStr;
        }
      }
    }

    if (drawdown > maxDrawdown) {
      maxDrawdown = drawdown;
      if (drawdownPct !== null) maxDrawdownPct = drawdownPct;
    }

    equityCurve.push({
      tradeId: row.id,
      symbol: row.symbol,
      date: dateStr,
      tradePnl: row.netPnl,
      cumulativePnl,
      peakPnl,
      drawdown,
      drawdownPct,
    });

    const dEntry = dailyMap.get(dateStr) ?? { tradesCount: 0, dayNetPnl: 0 };
    dEntry.tradesCount += 1;
    dEntry.dayNetPnl = Number((dEntry.dayNetPnl + row.netPnl).toFixed(2));
    dailyMap.set(dateStr, dEntry);
  }

  if (activeDrawdown) {
    recoveryPeriods.push({
      peakDate: activeDrawdown.peakDate,
      troughDate: activeDrawdown.troughDate,
      recoveredDate: null,
      maxDrawdownAmount: Number(activeDrawdown.maxDd.toFixed(2)),
      tradesToRecover: null,
    });
  }

  let dailyCum = 0;
  let dailyPeak = 0;
  const dailyEquityCurve: DailyEquityPoint[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => {
      dailyCum = Number((dailyCum + val.dayNetPnl).toFixed(2));
      dailyPeak = Math.max(dailyPeak, dailyCum);
      return {
        date,
        tradesCount: val.tradesCount,
        dayNetPnl: val.dayNetPnl,
        cumulativePnl: dailyCum,
        peakPnl: dailyPeak,
        drawdown: Number((dailyPeak - dailyCum).toFixed(2)),
      };
    });

  // Open unrealized P&L
  const unrealizedOpenPnl = Number(
    openPositionsAll.reduce((acc, p) => acc + p.unrealizedPnl, 0).toFixed(2)
  );

  // Giveback analysis from verifiable target/profit vs booked P&L + open MTM peak vs current
  let tradesWithGivebackData = 0;
  let totalPeakProfit = 0;
  let totalBookedProfit = 0;
  for (const row of filteredRows) {
    if (row.targetPrice !== null && row.netPnl > 0) {
      const dir = row.side === 'BUY' ? 1 : -1;
      const targetPotential = Math.max(
        row.netPnl,
        dir * (row.targetPrice - row.averagePrice) * row.quantity - row.tradingCosts
      );
      tradesWithGivebackData += 1;
      totalPeakProfit += targetPotential;
      totalBookedProfit += row.netPnl;
    }
  }
  const totalGivebackAmount = Number(Math.max(0, totalPeakProfit - totalBookedProfit).toFixed(2));
  const avgGivebackPct =
    totalPeakProfit > 0 ? Number(((totalGivebackAmount / totalPeakProfit) * 100).toFixed(2)) : null;

  const profitLockAudits = data.auditLogs.filter(
    (a) =>
      a.action.includes('PROFIT_PROTECTION') ||
      Boolean((a.metadata as Record<string, unknown>)?.profitLockTriggered)
  );
  const violationAudits = data.auditLogs.filter((a) => {
    const d = getISTDateString(a.createdAt);
    if (f.fromDate && d < f.fromDate) return false;
    if (f.toDate && d > f.toDate) return false;
    return (
      a.action.includes('REJECTED') ||
      a.action.includes('LOCKED') ||
      a.action.includes('BLOCKED')
    );
  });

  const recoveredCounts = recoveryPeriods
    .map((p) => p.tradesToRecover)
    .filter((v): v is number => v !== null);
  const avgTradesToRecover =
    recoveredCounts.length > 0
      ? Number(
          (recoveredCounts.reduce((a, b) => a + b, 0) / recoveredCounts.length).toFixed(1)
        )
      : null;

  const closedTradesCount = filteredRows.length;
  const kpis: AnalyticsDashboardKPIs = {
    closedTradesCount,
    openTradesCount: openPositionsAll.length,
    winningTrades: wins,
    losingTrades: losses,
    breakevenTrades: breakeven,
    winRatePct:
      closedTradesCount > 0 ? Number(((wins / closedTradesCount) * 100).toFixed(2)) : null,
    grossProfit: Number(grossProfit.toFixed(2)),
    grossLoss: Number(grossLoss.toFixed(2)),
    netRealizedPnl: cumulativePnl,
    unrealizedOpenPnl,
    totalTradingCosts: Number(totalTradingCosts.toFixed(2)),
    avgProfitPerWin: wins > 0 ? Number((sumNetWins / wins).toFixed(2)) : null,
    avgLossPerLoss: losses > 0 ? Number((sumNetLossesAbs / losses).toFixed(2)) : null,
    profitFactor:
      sumNetLossesAbs > 0 ? Number((sumNetWins / sumNetLossesAbs).toFixed(2)) : null,
    expectancyPerTrade:
      closedTradesCount > 0 ? Number((cumulativePnl / closedTradesCount).toFixed(2)) : null,
    avgRMultiple: rCount > 0 ? Number((rSum / rCount).toFixed(2)) : null,
    actualAverageRr:
      actualRrCount > 0 ? Number((actualRrSum / actualRrCount).toFixed(2)) : null,
    plannedAverageRr:
      plannedRrCount > 0 ? Number((plannedRrSum / plannedRrCount).toFixed(2)) : null,
    maxDrawdown,
    maxDrawdownPct,
    maxConsecutiveWins,
    maxConsecutiveLosses,
    avgHoldingDurationMinutes:
      durationCount > 0 ? Number((durationSum / durationCount).toFixed(1)) : null,
  };

  return {
    filtersApplied: f,
    kpis,
    equityCurve,
    dailyEquityCurve,
    recoveryPeriods,
    giveback: {
      tradesWithGivebackData,
      totalPeakUnrealizedProfit: Number(totalPeakProfit.toFixed(2)),
      totalActualBookedProfit: Number(totalBookedProfit.toFixed(2)),
      totalGivebackAmount,
      avgGivebackPct,
      postProfitLockTriggersCount: profitLockAudits.length,
      givebackAfterProfitLock: 0,
      methodologyNote:
        'Closed-trade giveback compares recorded planned target potential against booked net P&L where target price is logged (no fabricated intra-trade tick highs).',
    },
    breakdowns: {
      buyingVsSelling: groupIntoDimensions(filteredRows, (r) =>
        r.strategyType === 'OPTIONS_BUYING'
          ? { key: 'OPTIONS_BUYING', label: 'Options Buying' }
          : { key: 'DEFINED_RISK_SELLING', label: 'Defined-Risk Selling Spreads' }
      ),
      byStrategy: groupIntoDimensions(filteredRows, (r) => ({
        key: r.strategyType,
        label: r.strategyType.replace(/_/g, ' '),
      })),
      byClassification: groupIntoDimensions(filteredRows, (r) => ({
        key: r.tradeClassification,
        label: r.tradeClassification.replace(/_/g, ' '),
      })),
      byDirection: groupIntoDimensions(filteredRows, (r) => ({
        key: r.directionBias,
        label: `${r.directionBias} Trades`,
      })),
      byDayOfWeek: groupIntoDimensions(filteredRows, (r) => {
        const wd = getISTWeekday(r.closedAt);
        return { key: wd, label: wd };
      }),
      bySession: groupIntoDimensions(filteredRows, (r) => getISTSession(r.openedAt)),
      byRiskMode: groupIntoDimensions(filteredRows, (r) => ({
        key: r.riskMode ?? 'UNSPECIFIED',
        label: r.riskMode ?? 'No Adaptive Snapshot Linked',
      })),
      bySetup: groupIntoDimensions(
        filteredRows.filter((r) => Boolean(r.setupTag)),
        (r) => ({
          key: r.setupTag!,
          label: r.setupTag!,
        })
      ),
      slDiscipline: groupIntoDimensions(filteredRows, (r) => ({
        key: r.slDiscipline,
        label: r.slDiscipline.replace(/_/g, ' '),
      })),
      targetAchievement: groupIntoDimensions(filteredRows, (r) => ({
        key: r.targetOutcome,
        label: r.targetOutcome.replace(/_/g, ' '),
      })),
      ruleViolationsCount: violationAudits.length,
      lossRecoveryStats: {
        totalLosingStreaks,
        maxLosingStreak: maxConsecutiveLosses,
        avgTradesToRecover,
      },
    },
    trades: filteredRows,
    generatedAt: new Date().toISOString(),
  };
}
