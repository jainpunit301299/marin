import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationProvider } from '../context/NotificationContext';
import { TradingPlansPage } from '../pages/TradingPlansPage';
import { apiClient } from '../lib/api';

vi.mock('../lib/api', () => {
  class MockApiClientError extends Error {}
  return {
    ApiClientError: MockApiClientError,
    apiClient: {
      get: vi.fn().mockImplementation((path: string) => {
        if (path === '/trading-plans') return Promise.resolve([]);
        if (path === '/risk/status') return Promise.resolve({ activePlan: null, budgetSummary: null });
        return Promise.resolve([]);
      }),
      post: vi.fn().mockResolvedValue({ id: 'plan-new' }),
      put: vi.fn(),
    },
  };
});

describe('TradingPlansPage & TradingPlanBuilder', () => {
  it('opens the 6-tab Trading Plan Builder with blank user-configurable inputs and editable example loader', async () => {
    render(
      <NotificationProvider>
        <MemoryRouter>
          <TradingPlansPage />
        </MemoryRouter>
      </NotificationProvider>
    );

    const buildBtn = await screen.findByRole('button', { name: /Build New Plan/i });
    fireEvent.click(buildBtn);

    expect(screen.getByText('1. General & Rules')).toBeInTheDocument();
    expect(screen.getByText('2. Capital & Risk')).toBeInTheDocument();
    expect(screen.getByText('3. Primary Reserve')).toBeInTheDocument();
    expect(screen.getByText('4. Impulse Guard')).toBeInTheDocument();
    expect(screen.getByText('5. Modes & Spreads')).toBeInTheDocument();
    expect(screen.getByText('6. Profit Protection & Save')).toBeInTheDocument();

    // Load editable example populates title and capital cleanly
    fireEvent.click(screen.getByRole('button', { name: /Load Editable Example/i }));
    fireEvent.click(screen.getByText('2. Capital & Risk'));
    const capitalInput = screen.getByLabelText('Trading Capital (₹)') as HTMLInputElement;
    expect(capitalInput.value).toBe('500000');

    expect(screen.getByText(/Risk per Trade \(Single Trade Cap\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Max Open Risk \(Aggregate Portfolio Cap\)/i)).toBeInTheDocument();
  });

  it('allows independent Daily/Weekly/Monthly percentages (2%/6%/20%, 1%/3%/8%) and fixed ₹ values without coupling', async () => {
    render(
      <NotificationProvider>
        <MemoryRouter>
          <TradingPlansPage />
        </MemoryRouter>
      </NotificationProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Build New Plan/i }));
    fireEvent.click(screen.getByRole('button', { name: /Load Editable Example/i }));
    fireEvent.click(screen.getByText('2. Capital & Risk'));

    const capitalInput = screen.getByLabelText('Trading Capital (₹)') as HTMLInputElement;
    const dailyMode = screen.getByLabelText('Daily Loss Mode') as HTMLSelectElement;
    const dailyInput = screen.getByLabelText('Daily Max Loss') as HTMLInputElement;
    const weeklyMode = screen.getByLabelText('Weekly Loss Mode') as HTMLSelectElement;
    const weeklyInput = screen.getByLabelText('Weekly Max Loss') as HTMLInputElement;
    const monthlyMode = screen.getByLabelText('Monthly Loss Mode') as HTMLSelectElement;
    const monthlyInput = screen.getByLabelText('Monthly Max Loss') as HTMLInputElement;

    // Test Daily 2%, Weekly 6%, Monthly 20% on ₹1,00,000
    fireEvent.change(capitalInput, { target: { value: '100000' } });
    fireEvent.change(dailyMode, { target: { value: 'PERCENTAGE' } });
    fireEvent.change(dailyInput, { target: { value: '2' } });
    fireEvent.change(weeklyMode, { target: { value: 'PERCENTAGE' } });
    fireEvent.change(weeklyInput, { target: { value: '6' } });
    fireEvent.change(monthlyMode, { target: { value: 'PERCENTAGE' } });
    fireEvent.change(monthlyInput, { target: { value: '20' } });

    expect(dailyInput.value).toBe('2');
    expect(weeklyInput.value).toBe('6');
    expect(monthlyInput.value).toBe('20');

    // Changing daily value must NOT auto-modify weekly or monthly limits
    fireEvent.change(dailyInput, { target: { value: '1' } });
    expect(weeklyInput.value).toBe('6');
    expect(monthlyInput.value).toBe('20');

    // Changing weekly/monthly to 3% and 8% must NOT modify daily
    fireEvent.change(weeklyInput, { target: { value: '3' } });
    fireEvent.change(monthlyInput, { target: { value: '8' } });
    expect(dailyInput.value).toBe('1');
    expect(weeklyInput.value).toBe('3');
    expect(monthlyInput.value).toBe('8');

    // Test fixed ₹ independent values: Daily ₹2000, Weekly ₹5000, Monthly ₹15000
    fireEvent.change(dailyMode, { target: { value: 'FIXED_AMOUNT' } });
    fireEvent.change(dailyInput, { target: { value: '2000' } });
    fireEvent.change(weeklyMode, { target: { value: 'FIXED_AMOUNT' } });
    fireEvent.change(weeklyInput, { target: { value: '5000' } });
    fireEvent.change(monthlyMode, { target: { value: 'FIXED_AMOUNT' } });
    fireEvent.change(monthlyInput, { target: { value: '15000' } });
    expect(dailyInput.value).toBe('2000');
    expect(weeklyInput.value).toBe('5000');
    expect(monthlyInput.value).toBe('15000');

    // Restore Daily 2%, Weekly 6%, Monthly 20% and save cleanly
    fireEvent.change(dailyMode, { target: { value: 'PERCENTAGE' } });
    fireEvent.change(dailyInput, { target: { value: '2' } });
    fireEvent.change(weeklyMode, { target: { value: 'PERCENTAGE' } });
    fireEvent.change(weeklyInput, { target: { value: '6' } });
    fireEvent.change(monthlyMode, { target: { value: 'PERCENTAGE' } });
    fireEvent.change(monthlyInput, { target: { value: '20' } });

    // Adjust fixed profit floor in Tab 6 so it fits ₹1,00,000 capital (2% activation = ₹2,000)
    fireEvent.click(screen.getByText('6. Profit Protection & Save'));
    fireEvent.change(screen.getByLabelText('Fixed Profit Floor (₹)'), { target: { value: '1000' } });

    // Save plan -> must pass Zod validation and POST to /trading-plans
    fireEvent.click(screen.getByRole('button', { name: /Save Trading Plan/i }));
    await vi.waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        '/trading-plans',
        expect.objectContaining({
          config: expect.objectContaining({
            capitalRisk: expect.objectContaining({
              tradingCapital: 100000,
              dailyMaxLossMode: 'PERCENTAGE',
              dailyMaxLossValue: 2,
              weeklyMaxLossMode: 'PERCENTAGE',
              weeklyMaxLossValue: 6,
              weeklyMaxLossAmount: 6000,
              monthlyMaxLossMode: 'PERCENTAGE',
              monthlyMaxLossValue: 20,
              monthlyMaxLossAmount: 20000,
            }),
          }),
        })
      );
    });
  });
});
