import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationProvider } from '../context/NotificationContext';
import { AiCoachPage } from '../pages/AiCoachPage';

const MOCK_CONFIGS = [
  {
    id: 'cfg-claude',
    userId: 'u1',
    providerId: 'claude',
    displayName: 'Claude Coach',
    modelId: 'claude-3-5-sonnet-20241022',
    isEnabled: true,
    isDefault: true,
    hasApiKey: true,
    capabilities: { supportsStreaming: true, supportsStructuredOutput: true, supportsVision: true },
    createdAt: '2026-11-27T08:00:00.000Z',
    updatedAt: '2026-11-27T08:00:00.000Z',
  },
];

const MOCK_FEEDBACK = [
  {
    id: 'fb-1',
    userId: 'u1',
    providerId: 'claude',
    modelId: 'claude-3-5-sonnet-20241022',
    analysisType: 'DAILY_REVIEW',
    targetRefId: null,
    reviewPeriod: '2026-11-27',
    inputSnapshot: {},
    feedbackText: 'Disciplined risk sizing across morning NIFTY entries.',
    structuredRecommendations: {
      summary: 'Disciplined risk sizing across morning NIFTY entries.',
      suggestedRuleUpdates: ['Wait for 5m candle close above VWAP'],
    },
    userResponse: null,
    decisionStatus: 'PENDING',
    linkedRuleIds: [],
    linkedLearningIds: [],
    version: 1,
    createdAt: '2026-11-27T11:00:00.000Z',
    updatedAt: '2026-11-27T11:00:00.000Z',
  },
];

const MOCK_PATTERNS = [
  {
    id: 'pat-1',
    userId: 'u1',
    feedbackId: 'fb-1',
    title: 'Afternoon overtrading after morning green session',
    description: 'Two low-RR afternoon entries reduced net gain.',
    status: 'UNVERIFIED',
    evidenceTradeIds: ['t2'],
    sampleSize: 2,
    confidenceLabel: 'LOW_SAMPLE',
    userNotes: null,
    createdAt: '2026-11-27T11:05:00.000Z',
    updatedAt: '2026-11-27T11:05:00.000Z',
  },
];

vi.mock('../lib/api', () => ({
  ApiClientError: class extends Error {},
  apiClient: {
    get: vi.fn().mockImplementation((path: string) => {
      if (path === '/ai/configs') return Promise.resolve(MOCK_CONFIGS);
      if (path === '/paper/positions') return Promise.resolve([]);
      if (path === '/dna/feedback') return Promise.resolve(MOCK_FEEDBACK);
      if (path === '/dna/patterns') return Promise.resolve(MOCK_PATTERNS);
      return Promise.resolve([]);
    }),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

describe('AiCoachPage', () => {
  it('renders provider selection, coaching workflows, feedback history, and unverified patterns', async () => {
    render(
      <NotificationProvider>
        <MemoryRouter>
          <AiCoachPage />
        </MemoryRouter>
      </NotificationProvider>
    );

    expect(await screen.findByText(/AI Trading Coach/i)).toBeInTheDocument();
    expect(screen.getByText(/Claude Coach/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Feedback History/i }));
    expect(
      await screen.findByText(/Disciplined risk sizing across morning NIFTY entries/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Discovered Patterns/i }));
    expect(
      await screen.findByText(/Afternoon overtrading after morning green session/i)
    ).toBeInTheDocument();
    expect(screen.getByText('UNVERIFIED')).toBeInTheDocument();
  });
});
