import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationProvider } from '../context/NotificationContext';
import { TradingDnaPage } from '../pages/TradingDnaPage';

const MOCK_OVERVIEW = {
  verifiedRules: [
    {
      id: 'r1',
      userId: 'u1',
      ruleGroupId: 'rg1',
      version: 1,
      title: 'Never widen initial stop-loss',
      description: 'Keep SL fixed once filled.',
      category: 'RISK',
      conditions: ['SL entered on order placement'],
      sourceType: 'USER',
      approvalStatus: 'APPROVED',
      approvedAt: '2026-11-27T09:00:00.000Z',
      isActive: true,
      parentRuleId: null,
      createdAt: '2026-11-27T08:00:00.000Z',
      updatedAt: '2026-11-27T09:00:00.000Z',
    },
  ],
  draftOrInactiveRules: [
    {
      id: 'r2',
      userId: 'u1',
      ruleGroupId: 'rg2',
      version: 1,
      title: 'Avoid counter-trend options buying in first 15m',
      description: 'Wait for VWAP structure.',
      category: 'ENTRY',
      conditions: ['Time > 09:30 IST'],
      sourceType: 'AI_SUGGESTED',
      approvalStatus: 'DRAFT',
      approvedAt: null,
      isActive: true,
      parentRuleId: null,
      createdAt: '2026-11-27T10:00:00.000Z',
      updatedAt: '2026-11-27T10:00:00.000Z',
    },
  ],
  setups: [
    {
      id: 's1',
      userId: 'u1',
      name: 'VWAP Pullback CE',
      description: 'Trend continuation on pullback to VWAP',
      direction: 'BULLISH',
      entryConditions: '5m candle closes back above VWAP',
      confirmationConditions: 'Volume expansion',
      invalidations: 'Close below swing low',
      stopLossMethodology: 'Below pullback low',
      targetMethodology: '2R minimum or day high',
      preferredMarketConditions: 'Trending day',
      avoidConditions: 'Tight sideways chop',
      associatedStrategies: ['OPTIONS_BUYING'],
      associatedRuleIds: ['r1'],
      referenceImages: [],
      notes: '',
      createdAt: '2026-11-27T08:00:00.000Z',
      updatedAt: '2026-11-27T08:00:00.000Z',
      performanceStats: {
        sampleSize: 4,
        winRatePct: 75,
        expectancy: 850,
        avgRMultiple: 1.4,
        netPnl: 3400,
      },
    },
  ],
  learningItems: [],
  inferredBehaviours: [
    {
      behaviourKey: 'INCREASED_RISK_AFTER_LOSS',
      label: 'Post-loss risk escalation',
      description: 'Risk scaled up after prior loss in 2 session(s).',
      isInferred: true,
      supportingTradeIds: ['t2'],
      occurrences: 2,
      confidence: 'HIGH',
    },
  ],
  stats: {
    approvedRulesCount: 1,
    setupsCount: 1,
    observationsCount: 0,
    hypothesesCount: 0,
    mistakesCount: 0,
    experimentsCount: 0,
  },
};

vi.mock('../lib/api', () => {
  class MockApiClientError extends Error {}
  return {
    ApiClientError: MockApiClientError,
    apiClient: {
      get: vi.fn().mockImplementation(() => Promise.resolve(MOCK_OVERVIEW)),
      post: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
    },
  };
});

describe('TradingDnaPage', () => {
  it('renders approved vs draft rules, setup library metrics, and inferred behaviour signals', async () => {
    render(
      <NotificationProvider>
        <MemoryRouter>
          <TradingDnaPage />
        </MemoryRouter>
      </NotificationProvider>
    );

    expect(await screen.findByText('Trading DNA & Learning Profile')).toBeInTheDocument();
    expect(screen.getByText('Never widen initial stop-loss')).toBeInTheDocument();
    expect(screen.getByText('Avoid counter-trend options buying in first 15m')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Setup Library/i }));
    expect(await screen.findByText('VWAP Pullback CE')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Inferred Behaviours & Mistakes/i }));
    expect(await screen.findByText('Post-loss risk escalation')).toBeInTheDocument();
  });
});
