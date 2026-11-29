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

export class DhanBrokerAdapter implements IBrokerAdapter {
  readonly brokerId = 'dhan' as const;
  readonly displayName = 'DhanHQ API';
  readonly description =
    'Standardized DhanHQ adapter stub. Live connections and order placement are disabled in Phase 1.';
  readonly capabilities: BrokerCapabilities = {
    liveExecutionSupportedInCurrentPhase: false,
    supportsAuthentication: true,
    supportsMarketData: true,
    supportsOptionChain: true,
    supportsInstruments: true,
    supportsOrders: true,
    supportsPositions: true,
    supportsAccountInfo: true,
    supportsOrderStatus: true,
    supportsWebSocketTicks: true,
    supportsBracketOrders: false, // Dhan Super/Forever orders differ from classic bracket orders
    supportedExchanges: ['NSE_FO', 'BSE_FO', 'NSE_EQ', 'MCX_FO'],
    notes: 'Requires Dhan Client ID and Access Token when enabled in future phases.',
  };

  readonly credentialFields: BrokerCredentialField[] = [
    { key: 'clientId', label: 'Dhan Client ID', secret: false, required: true },
    { key: 'accessToken', label: 'Access Token', secret: true, required: true },
  ];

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
    throw new FeatureDisabledError(
      'Dhan live authentication is disabled in Phase 1 (Paper Trading Foundation).'
    );
  }

  async getAccountInfo(): Promise<StandardizedBrokerAccount> {
    throw new FeatureDisabledError('Dhan live account sync is disabled in Phase 1.');
  }

  async getInstruments(): Promise<InstrumentRef[]> {
    throw new FeatureDisabledError('Dhan instrument sync is disabled in Phase 1.');
  }

  async getMarketQuote(): Promise<BrokerQuote> {
    throw new FeatureDisabledError('Dhan live market quotes are disabled in Phase 1.');
  }

  async placeOrder(_request: BrokerOrderRequest): Promise<BrokerOrderStatus> {
    throw new FeatureDisabledError('Dhan live order execution is strictly disabled in Phase 1.');
  }

  async getOrderStatus(): Promise<BrokerOrderStatus> {
    throw new FeatureDisabledError('Dhan live order status is disabled in Phase 1.');
  }

  async getPositions(): Promise<PaperPosition[]> {
    throw new FeatureDisabledError('Dhan live positions sync is disabled in Phase 1.');
  }
}
