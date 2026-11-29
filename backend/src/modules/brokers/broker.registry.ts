import { NotFoundError } from '../../utils/errors';
import type { IBrokerAdapter } from './broker.interface';
import { PaperSimBrokerAdapter } from './adapters/paper.adapter';
import { AngelOneBrokerAdapter } from './adapters/angelOne.adapter';
import { DhanBrokerAdapter } from './adapters/dhan.adapter';
import type { BrokerCatalogEntry, BrokerId } from '../../shared';

export class BrokerRegistry {
  private readonly adapters = new Map<BrokerId, IBrokerAdapter>();

  constructor(initialAdapters: IBrokerAdapter[] = []) {
    for (const adapter of initialAdapters) {
      this.register(adapter);
    }
  }

  register(adapter: IBrokerAdapter): void {
    this.adapters.set(adapter.brokerId, adapter);
  }

  get(brokerId: BrokerId): IBrokerAdapter {
    const adapter = this.adapters.get(brokerId);
    if (!adapter) {
      throw new NotFoundError(`Broker adapter '${brokerId}' is not registered`);
    }
    return adapter;
  }

  listCatalog(): BrokerCatalogEntry[] {
    return Array.from(this.adapters.values()).map((adapter) => adapter.getCatalogEntry());
  }
}

export const brokerRegistry = new BrokerRegistry([
  new PaperSimBrokerAdapter(),
  new AngelOneBrokerAdapter(),
  new DhanBrokerAdapter(),
]);
