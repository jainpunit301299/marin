import { FeatureDisabledError } from '../../../utils/errors';
import type {
  BrokerOrderRequest,
  BrokerOrderStatus,
  BrokerQuote,
  IBrokerAdapter,
} from '../broker.interface';
import type {
  BrokerCapabilities,
  BrokerCatalogEntry,
  BrokerCredentialField,
  InstrumentRef,
  PaperPosition,
  StandardizedBrokerAccount,
} from '../../../shared';

export class PaperSimBrokerAdapter implements IBrokerAdapter {
  readonly brokerId = 'paper_sim' as const;
  readonly displayName = 'PTRM Paper Simulator';
  readonly description =
    'Internal paper-trading execution adapter for Phase 1 & Phase 2 risk-validated simulation.';
  readonly capabilities: BrokerCapabilities = {
    liveExecutionSupportedInCurrentPhase: false,
    supportsAuthentication: false,
    supportsMarketData: false,
    supportsOptionChain: false,
    supportsInstruments: false,
    supportsOrders: true,
    supportsPositions: true,
    supportsAccountInfo: true,
    supportsOrderStatus: true,
    supportsWebSocketTicks: false,
    supportsBracketOrders: false,
    supportedExchanges: ['NSE_FO', 'BSE_FO', 'NSE_EQ'],
    notes: 'Paper trading simulation engine will be activated in Phase 2.',
  };
  readonly credentialFields: BrokerCredentialField[] = [];

  getCatalogEntry(): BrokerCatalogEntry {
    return {
      brokerId: this.brokerId,
      displayName: this.displayName,
      description: this.description,
      capabilities: this.capabilities,
      credentialFields: this.credentialFields,
    };
  }

  async authenticate(): Promise<{ connected: boolean; message: string }> {
    return { connected: false, message: 'Paper simulator does not require external authentication.' };
  }

  async getAccountInfo(): Promise<StandardizedBrokerAccount> {
    throw new FeatureDisabledError('Paper simulator account tracking is scheduled for Phase 2.');
  }

  async getInstruments(): Promise<InstrumentRef[]> {
    throw new FeatureDisabledError('Instrument master lookup is scheduled for Phase 2.');
  }

  async getMarketQuote(): Promise<BrokerQuote> {
    throw new FeatureDisabledError('Simulated market quotes are scheduled for Phase 2.');
  }

  async placeOrder(_request: BrokerOrderRequest): Promise<BrokerOrderStatus> {
    throw new FeatureDisabledError('Paper order execution is not implemented in Phase 1 foundation.');
  }

  async getOrderStatus(): Promise<BrokerOrderStatus> {
    throw new FeatureDisabledError('Paper order status is not implemented in Phase 1 foundation.');
  }

  async getPositions(): Promise<PaperPosition[]> {
    throw new FeatureDisabledError('Paper positions module is not implemented in Phase 1 foundation.');
  }
}
