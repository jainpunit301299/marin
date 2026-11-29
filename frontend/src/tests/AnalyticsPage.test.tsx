import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationProvider } from '../context/NotificationContext';
import { AnalyticsPage } from '../pages/AnalyticsPage';

const MOCK_REPORT = {
  filtersApplied: {},
  kpis: {
    closedTradesCount: 2,
    openTradesCount: 1,
    winningTrades: 1,
    losingTrades: 1,
    breakevenTrades: 0,
    winRatePct: 50,
    grossProfit: 2050,
    grossLoss: 950,
    netRealizedPnl: 1000,
    unrealizedOpenPnl: 320,
    totalTradingCosts: 100,
    avgProfitPerWin: 2000,
    avgLossPerLoss: 1000,
    profitFactor: 2,
    expectancyPerTrade: 500,
    avgRMultiple: 0.5,
    actualAverageRr: 0.5,
    plannedAverageRr: 2,
    maxDrawdown: 1000,
    maxDrawdownPct: 50,
    maxConsecutiveWins: 1,
    maxConsecutiveLosses: 1,
    avgHoldingDurationMinutes: 35,
  },
  equityCurve: [
    {
      tradeId: 't1',
      symbol: 'NIFTY CE',
      date: '2026-11-27',
      tradePnl: 2000,
      cumulativePnl: 2000,
      peakPnl: 2000,
      drawdown: 0,
      drawdownPct: 0,
    },
    {
      tradeId: 't2',
      symbol: 'BANKNIFTY PE',
      date: '2026-11-27',
      tradePnl: -1000,
      cumulativePnl: 1000,
      peakPnl: 2000,
      drawdown: 1000,
      drawdownPct: 50,
    },
  ],
  dailyEquityCurve: [
    {
      date: '2026-11-27',
      tradesCount: 2,
      dayNetPnl: 1000,
      cumulativePnl: 1000,
      peakPnl: 2000,
      drawdown: 1000,
    },
  ],
  recoveryPeriods: [],
  giveback: {
    tradesWithGivebackData: 1,
    totalPeakUnrealizedProfit: 3000,
    totalActualBookedProfit: 2000,
    totalGivebackAmount: 1000,
    avgGivebackPct: 33.3,
    postProfitLockTriggersCount: 0,
    givebackAfterProfitLock: 0,
    methodologyNote: 'Computed from logged target vs net booked P&L.',
  },
  breakdowns: {
    buyingVsSelling: [
      {
        key: 'OPTIONS_BUYING',
        label: 'Options Buying',
        tradesCount: 2,
        wins: 1,
        losses: 1,
        winRatePct: 50,
        grossPnl: 1100,
        totalCosts: 100,
        netPnl: 1000,
        expectancy: 500,
        profitFactor: 2,
        avgRMultiple: 0.5,
        tradeIds: ['t1', 't2'],
      },
    ],
    byStrategy: [],
    byClassification: [],
    byDirection: [],
    byDayOfWeek: [],
    bySession: [],
    byRiskMode: [],
    bySetup: [],
    slDiscipline: [],
    targetAchievement: [],
    ruleViolationsCount: 0,
    lossRecoveryStats: {
      totalLosingStreaks: 1,
      maxLosingStreak: 1,
      avgTradesToRecover: null,
    },
  },
  trades: [
    {
      id: 't1',
      symbol: 'NIFTY CE',
      exchange: 'NSE_FO',
      instrumentType: 'CE',
      side: 'BUY',
      strategyType: 'OPTIONS_BUYING',
      tradeClassification: 'PRIMARY_SETUP',
      directionBias: 'BULLISH',
      setupTag: 'VWAP Pullback',
      riskMode: 'BALANCED',
      tradingPlanId: 'p1',
      tradingPlanTitle: 'NIFTY Primary Plan',
      openedAt: '2026-11-27T04:15:00.000Z',
      closedAt: '2026-11-27T05:00:00.000Z',
      holdingDurationMinutes: 45,
      averagePrice: 120,
      exitPrice: 150,
      quantity: 75,
      lotSize: 75,
      plannedRisk: 1500,
      actualRisk: 1500,
      stopLossPrice: 100,
      targetPrice: 160,
      plannedRr: 2,
      actualRr: 1.33,
      rMultiple: 1.33,
      grossPnl: 2250,
      tradingCosts: 250,
      netPnl: 2000,
      slDiscipline: 'RESPECTED',
      targetOutcome: 'PREMATURE_EXIT',
      ruleAdherence: 'FOLLOWED',
    },
  ],
  generatedAt: '2026-11-27T12:00:00.000Z',
};

vi.mock('../lib/api', () => {
  class MockApiClientError extends Error {}
  return {
    ApiClientError: MockApiClientError,
    apiClient: {
      get: vi.fn().mockImplementation((path: string) => {
        if (path.startsWith('/analytics/report')) {
          return Promise.resolve(MOCK_REPORT);
        }
        if (path === '/trading-plans') {
          return Promise.resolve([]);
        }
        if (path === '/adaptive/settings') {
          return Promise.resolve({
            id: 's1',
            userId: 'u1',
            riskMode: 'BALANCED',
            minReliableSampleSize: 20,
            minRequiredRrDefault: 1.5,
            customRiskMultiplier: 1,
            reduceSizeDrawdownPct: 50,
            scalingRules: {
              conservativeMultiplier: 0.5,
              balancedMultiplier: 0.85,
              aggressiveMaxMultiplier: 1,
              streakPenaltyPerLossPct: 15,
              lowSampleCapMultiplier: 0.65,
              negativeExpectancyCapMultiplier: 0.5,
            },
            updatedAt: new Date().toISOString(),
          });
        }
        if (path === '/adaptive/performance') {
          return Promise.resolve({
            minReliableSampleSize: 20,
            overall: {
              key: 'OVERALL',
              label: 'All Closed Paper Trades',
              sampleSize: 2,
              wins: 1,
              losses: 1,
              breakeven: 0,
              winRatePct: 50,
              avgWin: 2000,
              avgLoss: 1000,
              grossPnl: 1100,
              totalCosts: 100,
              netPnl: 1000,
              realizedExpectancy: 500,
              profitFactor: 2,
              avgRMultiple: 0.5,
              maxConsecutiveLosses: 1,
              currentLosingStreak: 0,
              maxDrawdown: 1000,
              reliability: 'INSUFFICIENT_SAMPLE',
              reliabilityWarning: 'Only 2 closed trade(s); minimum 20 trades recommended.',
            },
            byStrategy: [],
            byClassification: [],
            bySession: [],
            bySetupTag: [],
            byTradingMode: [],
            generatedAt: new Date().toISOString(),
          });
        }
        return Promise.resolve({
          totalRecommendations: 0,
          byDecision: {
            ACCEPT: 0,
            REDUCE_POSITION_SIZE: 0,
            WAIT_MODIFY_SETUP: 0,
            REJECT: 0,
          },
          linkedOrdersCount: 0,
          acceptedSuggestionCount: 0,
          overriddenSuggestionCount: 0,
          realizedPnlWhenFollowed: 0,
          realizedPnlWhenOverridden: 0,
          recentSnapshots: [],
        });
      }),
      put: vi.fn(),
    },
  };
});

describe('AnalyticsPage', () => {
  it('renders Phase 3 analytics KPIs, closed/open separation, and adaptive calibration tab', async () => {
    render(
      <NotificationProvider>
        <MemoryRouter>
          <AnalyticsPage />
        </MemoryRouter>
      </NotificationProvider>
    );

    expect(await screen.findByText('Advanced Trading Analytics')).toBeInTheDocument();
    expect(screen.getByText('NIFTY CE')).toBeInTheDocument();
    expect(screen.getByText(/2 closed \/ 1 open/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Adaptive RR Calibration & Outcomes/i }));

    expect(
      await screen.findByText(/Only 2 closed trade\(s\); minimum 20 trades recommended/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Adaptive Risk–Reward Calibration')).toBeInTheDocument();
  });
});
