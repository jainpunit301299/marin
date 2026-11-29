import { describe, expect, it } from 'vitest';
import { brokerRegistry } from '../../modules/brokers/broker.registry';
import { FeatureDisabledError } from '../../utils/errors';

describe('BrokerRegistry', () => {
  it('lists paper_sim, angel_one, and dhan with explicit capabilities', () => {
    const catalog = brokerRegistry.listCatalog();
    expect(catalog.map((c) => c.brokerId)).toEqual(['paper_sim', 'angel_one', 'dhan']);
    for (const entry of catalog) {
      expect(entry.capabilities.liveExecutionSupportedInCurrentPhase).toBe(false);
    }

    const angel = catalog.find((c) => c.brokerId === 'angel_one');
    const dhan = catalog.find((c) => c.brokerId === 'dhan');
    expect(angel?.capabilities.supportsBracketOrders).toBe(true);
    expect(dhan?.capabilities.supportsBracketOrders).toBe(false);
  });

  it('blocks live authentication and order execution in Phase 1', async () => {
    const angel = brokerRegistry.get('angel_one');
    await expect(angel.authenticate({})).rejects.toBeInstanceOf(FeatureDisabledError);
    await expect(
      angel.placeOrder({
        symbol: 'NIFTY26NOV24000CE',
        exchange: 'NSE_FO',
        side: 'BUY',
        orderType: 'MARKET',
        quantity: 75,
      })
    ).rejects.toBeInstanceOf(FeatureDisabledError);

    const dhan = brokerRegistry.get('dhan');
    await expect(dhan.authenticate({})).rejects.toBeInstanceOf(FeatureDisabledError);
  });
});
