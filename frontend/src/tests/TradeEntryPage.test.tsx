import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationProvider } from '../context/NotificationContext';
import { TradeEntryPage } from '../pages/TradeEntryPage';

vi.mock('../lib/api', () => ({
  ApiClientError: class extends Error {},
  apiClient: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn(),
  },
}));

describe('TradeEntryPage', () => {
  it('renders Paper Order Ticket with Risk Pre-Check and Paper Mode indicator', () => {
    render(
      <NotificationProvider>
        <MemoryRouter>
          <TradeEntryPage />
        </MemoryRouter>
      </NotificationProvider>
    );

    expect(screen.getByText('Paper Trade Entry')).toBeInTheDocument();
    expect(screen.getByText('Paper Mode Only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analyze Adaptive RR/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hard Risk Pre-Check/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Submit Paper Order/i })).toBeInTheDocument();
  });
});
