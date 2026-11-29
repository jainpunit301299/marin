import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TerminalLayout } from '../components/layout/TerminalLayout';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u-1',
      email: 'trader@ptrm.local',
      fullName: 'PTRM Paper Trader',
      role: 'TRADER',
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
    },
    loading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshSession: vi.fn(),
  }),
}));

vi.mock('../lib/api', () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({
      status: 'ok',
      service: 'ptrm-backend',
      phase: 'phase-1-foundation',
      tradingMode: 'PAPER',
      liveExecutionEnabled: false,
      aiExecutionEnabled: false,
      database: { connected: false },
      uptimeSeconds: 10,
      timestamp: new Date().toISOString(),
    }),
  },
}));

describe('TerminalLayout', () => {
  it('renders PAPER MODE indicator and all 14 module navigation links', () => {
    render(
      <MemoryRouter>
        <TerminalLayout />
      </MemoryRouter>
    );

    expect(screen.getByText('PAPER MODE')).toBeInTheDocument();

    const expectedModules = [
      'Dashboard',
      'Trading Plans',
      'Trade Entry',
      'Positions',
      'Risk Manager',
      'Profit Protection',
      'Journal',
      'Analytics',
      'Trading DNA',
      'AI Coach',
      'Backtesting',
      'Broker Connections',
      'AI Provider Settings',
      'Audit Logs',
    ];

    for (const label of expectedModules) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });
});
