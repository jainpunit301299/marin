import type { ExchangeSegment } from './trading';

export type BrokerId = 'paper_sim' | 'angel_one' | 'dhan';
export type BrokerEnvironment = 'PAPER' | 'SANDBOX' | 'LIVE';
export type BrokerConnectionStatus = 'DISCONNECTED' | 'CONFIGURED' | 'CONNECTED' | 'ERROR';

export interface BrokerCapabilities {
  liveExecutionSupportedInCurrentPhase: boolean;
  supportsAuthentication: boolean;
  supportsMarketData: boolean;
  supportsOptionChain: boolean;
  supportsInstruments: boolean;
  supportsOrders: boolean;
  supportsPositions: boolean;
  supportsAccountInfo: boolean;
  supportsOrderStatus: boolean;
  supportsWebSocketTicks: boolean;
  supportsBracketOrders: boolean;
  supportedExchanges: ExchangeSegment[];
  notes?: string;
}

export interface BrokerCredentialField {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  placeholder?: string;
}

export interface BrokerCatalogEntry {
  brokerId: BrokerId;
  displayName: string;
  description: string;
  capabilities: BrokerCapabilities;
  credentialFields: BrokerCredentialField[];
}

export interface BrokerConnectionView {
  id: string;
  brokerId: BrokerId;
  displayName: string;
  environment: BrokerEnvironment;
  hasCredentials: boolean;
  credentialHint: string | null;
  accountConfig: Record<string, unknown>;
  capabilities: BrokerCapabilities;
  connectionStatus: BrokerConnectionStatus;
  isEnabled: boolean;
  lastVerifiedAt: string | null;
  updatedAt: string;
}

export interface StandardizedBrokerAccount {
  brokerId: BrokerId;
  accountId: string;
  availableMargin: number;
  usedMargin: number;
  totalEquity: number;
  currency: string;
}
