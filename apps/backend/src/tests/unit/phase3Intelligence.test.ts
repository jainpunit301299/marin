import { describe, expect, it } from 'vitest';
import type { JournalEntry, PaperOrder, PaperPosition } from '@ptrm/shared';
import {
  computeAdvancedAnalytics,
  inferTradeDirection,
} from '../../modules/analytics/analytics.calculator';
import { detectInferredBehaviours } from '../../modules/dna/behaviour.detector';

function makeOrder(overrides: Partial<PaperOrder> = {}): PaperOrder {
  return {
    id: 'ord-1',
    userId: 'u1',
    riskProfileId: null,
    tradingPlanId: 'plan-1',
    adaptiveRecommendationId: null,
    tradingMode: 'PAPER',
    tradeClassification: 'PRIMARY_SETUP',
    strategyType: 'OPTIONS_BUYING',
    exchange: 'NSE_FO',
    symbol: 'NIFTY26DEC24500CE',
    instrumentType: 'CE',
    strikePrice: 24500,
    expiryDate: '2026-12-31',
    side: 'BUY',
    orderType: 'MARKET',
    quantity: 75,
    lotSize: 75,
    limitPrice: null,
    stopLossPrice: 80,
    filledPrice: 100,
    estimatedRiskAmount: 1500,
    estimatedCostsAmount: 70,
    spreadLegs: null,
    status: 'FILLED',
    rejectionReason: null,
    createdAt: '2026-11-27T04:00:00.000Z', // 09:30 IST (Morning Open)
    updatedAt: '2026-11-27T04:00:00.000Z',
    ...overrides,
  };
}

function makePos(overrides: Partial<PaperPosition> = {}): PaperPosition {
  return {
    id: 'pos-1',
    userId: 'u1',
    riskProfileId: null,
    tradingPlanId: 'plan-1',
    tradeClassification: 'PRIMARY_SETUP',
    strategyType: 'OPTIONS_BUYING',
    symbol: 'NIFTY26DEC24500CE',
    exchange: 'NSE_FO',
    instrumentType: 'CE',
    strikePrice: 24500,
    expiryDate: '2026-12-31',
    side: 'BUY',
    quantity: 75,
    lotSize: 75,
    averagePrice: 100,
    lastPrice: 140,
    stopLossPrice: 80,
    targetPrice: 140,
    estimatedRiskAmount: 1500,
    estimatedCostsAmount: 70,
    spreadLegs: null,
    unrealizedPnl: 0,
    realizedPnl: 2930,
    isOpen: false,
    openedAt: '2026-11-27T04:00:00.000Z',
    closedAt: '2026-11-27T04:45:00.000Z',
    ...overrides,
  };
}

describe('Phase 3 Analytics Calculator & Behaviour Detector', () => {
  it('handles zero trades cleanly without NaN or fabricated metrics', () => {
    const report = computeAdvancedAnalytics({
      positions: [],
      orders: [],
      plans: [],
      journals: [],
      recommendations: [],
      auditLogs: [],
      filters: {},
    });

    expect(report.kpis.closedTradesCount).toBe(0);
    expect(report.kpis.openTradesCount).toBe(0);
    expect(report.kpis.winRatePct).toBeNull();
    expect(report.kpis.profitFactor).toBeNull();
    expect(report.kpis.expectancyPerTrade).toBeNull();
    expect(report.kpis.maxDrawdown).toBe(0);
    expect(report.equityCurve).toHaveLength(0);
  });

  it('separates open unrealized P&L from closed realized P&L', () => {
    const openPos = makePos({
      id: 'pos-open',
      isOpen: true,
      lastPrice: 108.67,
      closedAt: null,
      realizedPnl: 0,
      unrealizedPnl: 650,
    });
    const report = computeAdvancedAnalytics({
      positions: [openPos],
      orders: [makeOrder()],
      plans: [],
      journals: [],
      recommendations: [],
      auditLogs: [],
      filters: {},
    });

    expect(report.kpis.closedTradesCount).toBe(0);
    expect(report.kpis.openTradesCount).toBe(1);
    expect(report.kpis.netRealizedPnl).toBe(0);
    expect(report.kpis.unrealizedOpenPnl).toBe(650);
  });

  it('handles all-wins (profitFactor null) and all-losses (avgProfitPerWin null) safely', () => {
    const allWin = computeAdvancedAnalytics({
      positions: [makePos()],
      orders: [makeOrder()],
      plans: [],
      journals: [],
      recommendations: [],
      auditLogs: [],
      filters: {},
    });
    expect(allWin.kpis.winRatePct).toBe(100);
    expect(allWin.kpis.profitFactor).toBeNull();
    expect(allWin.kpis.avgLossPerLoss).toBeNull();

    const allLoss = computeAdvancedAnalytics({
      positions: [
        makePos({
          id: 'pos-loss',
          lastPrice: 70,
          realizedPnl: -2320,
        }),
      ],
      orders: [makeOrder()],
      plans: [],
      journals: [],
      recommendations: [],
      auditLogs: [],
      filters: {},
    });
    expect(allLoss.kpis.winRatePct).toBe(0);
    expect(allLoss.kpis.avgProfitPerWin).toBeNull();
    expect(allLoss.kpis.profitFactor).toBe(0);
    expect(allLoss.kpis.maxDrawdown).toBe(2320);
  });

  it('computes net P&L, drawdown recovery, giveback, RR, and filters deterministically', () => {
    const o1 = makeOrder({ id: 'o1', strategyType: 'OPTIONS_BUYING' });
    const o2 = makeOrder({
      id: 'o2',
      symbol: 'NIFTY26DEC24500PE',
      instrumentType: 'PE',
      side: 'BUY',
      strategyType: 'OPTIONS_BUYING',
      tradeClassification: 'COUNTER_DIRECTIONAL',
      filledPrice: 120,
      stopLossPrice: 100,
      estimatedRiskAmount: 1500,
      estimatedCostsAmount: 70,
      createdAt: '2026-11-27T04:50:00.000Z',
    });
    const o3 = makeOrder({
      id: 'o3',
      strategyType: 'BULL_CALL_SPREAD',
      tradeClassification: 'PRIMARY_SETUP',
      filledPrice: 50,
      stopLossPrice: 30,
      estimatedRiskAmount: 1500,
      estimatedCostsAmount: 70,
      createdAt: '2026-11-27T06:00:00.000Z',
    });

    const p1 = makePos({
      id: 'p1',
      realizedPnl: 2930,
      estimatedCostsAmount: 70,
      openedAt: '2026-11-27T04:00:00.000Z',
      closedAt: '2026-11-27T04:45:00.000Z',
    });
    const p2 = makePos({
      id: 'p2',
      symbol: 'NIFTY26DEC24500PE',
      instrumentType: 'PE',
      tradeClassification: 'COUNTER_DIRECTIONAL',
      averagePrice: 120,
      lastPrice: 90, // exceeded SL of 100!
      stopLossPrice: 100,
      targetPrice: 160,
      estimatedCostsAmount: 70,
      realizedPnl: -2320,
      openedAt: '2026-11-27T04:50:00.000Z',
      closedAt: '2026-11-27T05:10:00.000Z',
    });
    const p3 = makePos({
      id: 'p3',
      strategyType: 'BULL_CALL_SPREAD',
      averagePrice: 50,
      lastPrice: 80, // exited early before target 90
      stopLossPrice: 30,
      targetPrice: 90,
      estimatedCostsAmount: 70,
      realizedPnl: 2500, // 610 + 2500 = 3110 >= 2930 peak -> recovered!
      openedAt: '2026-11-27T05:15:00.000Z', // 5 min after p2 loss -> rapid re-entry signal!
      closedAt: '2026-11-27T06:00:00.000Z',
    });

    const report = computeAdvancedAnalytics({
      positions: [p1, p2, p3],
      orders: [o1, o2, o3],
      plans: [],
      journals: [] as JournalEntry[],
      recommendations: [],
      auditLogs: [],
      filters: {},
    });

    expect(report.kpis.closedTradesCount).toBe(3);
    expect(report.kpis.winningTrades).toBe(2);
    expect(report.kpis.losingTrades).toBe(1);
    expect(report.kpis.netRealizedPnl).toBe(3110);
    expect(report.kpis.totalTradingCosts).toBe(210);
    expect(report.kpis.maxDrawdown).toBe(2320);
    expect(report.recoveryPeriods.length).toBe(1);
    expect(report.recoveryPeriods[0]?.recoveredDate).not.toBeNull();
    expect(report.breakdowns.buyingVsSelling).toHaveLength(2);
    expect(report.giveback.tradesWithGivebackData).toBeGreaterThanOrEqual(1);

    // Filter test: direction BEARISH should only match p2 (PE BUY)
    const bearishOnly = computeAdvancedAnalytics({
      positions: [p1, p2, p3],
      orders: [o1, o2, o3],
      plans: [],
      journals: [],
      recommendations: [],
      auditLogs: [],
      filters: { direction: 'BEARISH' },
    });
    expect(bearishOnly.kpis.closedTradesCount).toBe(1);
    expect(bearishOnly.kpis.netRealizedPnl).toBe(-2320);

    // Inferred behaviours must mark isInferred: true and catch rapid re-entry & exceeded SL
    const behaviours = detectInferredBehaviours(report.trades, [], []);
    expect(behaviours.every((b) => b.isInferred === true)).toBe(true);
    expect(behaviours.some((b) => b.behaviourKey === 'EXCEEDED_STOP_LOSS')).toBe(true);
    expect(behaviours.some((b) => b.behaviourKey === 'RAPID_POST_LOSS_REENTRY')).toBe(true);
  });

  it('infers trade direction accurately for spreads and naked-prohibited PE/CE longs', () => {
    expect(inferTradeDirection(makePos({ instrumentType: 'CE', side: 'BUY' }))).toBe('BULLISH');
    expect(inferTradeDirection(makePos({ instrumentType: 'PE', side: 'BUY' }))).toBe('BEARISH');
    expect(
      inferTradeDirection(makePos({ strategyType: 'BEAR_CALL_SPREAD' }))
    ).toBe('BEARISH');
    expect(
      inferTradeDirection(makePos({ strategyType: 'BULL_PUT_SPREAD' }))
    ).toBe('BULLISH');
  });
});
