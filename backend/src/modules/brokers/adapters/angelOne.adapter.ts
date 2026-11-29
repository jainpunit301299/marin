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

export class AngelOneBrokerAdapter implements IBrokerAdapter {
  readonly brokerId = 'angel_one' as const;
  readonly displayName = 'Angel One SmartAPI';
  readonly description =
    'Standardized Angel One SmartAPI adapter stub. Live connections and order placement are disabled in Phase 1.';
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
    supportsBracketOrders: true,
    supportedExchanges: ['NSE_FO', 'BSE_FO', 'NSE_EQ', 'MCX_FO'],
    notes: 'Requires SmartAPI client code, API key, MPIN/password, and TOTP secret when enabled in future phases.',
  };

  readonly credentialFields: BrokerCredentialField[] = [
    { key: 'clientCode', label: 'Client Code', secret: false, required: true, placeholder: 'A123456' },
    { key: 'apiKey', label: 'SmartAPI Key', secret: true, required: true },
    { key: 'totpSecret', label: 'TOTP Secret', secret: true, required: false },
    { key: 'pin', label: 'MPIN', secret: true, required: false },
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
      'Angel One live authentication is disabled in Phase 1 (Paper Trading Foundation).'
    );
  }

  async getAccountInfo(): Promise<StandardizedBrokerAccount> {
    throw new FeatureDisabledError('Angel One live account sync is disabled in Phase 1.');
  }

  async getInstruments(): Promise<InstrumentRef[]> {
    throw new FeatureDisabledError('Angel One instrument sync is disabled in Phase 1.');
  }

  async getMarketQuote(): Promise<BrokerQuote> {
    throw new FeatureDisabledError('Angel One live market quotes are disabled in Phase 1.');
  }

  async placeOrder(_request: BrokerOrderRequest): Promise<BrokerOrderStatus> {
    throw new FeatureDisabledError('Angel One live order execution is strictly disabled in Phase 1.');
  }

  async getOrderStatus(): Promise<BrokerOrderStatus> {
    throw new FeatureDisabledError('Angel One live order status is disabled in Phase 1.');
  }

  async getPositions(): Promise<PaperPosition[]> {
    throw new FeatureDisabledError('Angel One live positions sync is disabled in Phase 1.');
  }
}
