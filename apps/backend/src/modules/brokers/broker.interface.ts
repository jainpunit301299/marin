import type {
  BrokerCapabilities,
  BrokerCatalogEntry,
  BrokerCredentialField,
  BrokerId,
  InstrumentRef,
  PaperPosition,
  StandardizedBrokerAccount,
} from '@ptrm/shared';

export interface BrokerOrderRequest {
  symbol: string;
  exchange: InstrumentRef['exchange'];
  side: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT' | 'SL' | 'SL_M';
  quantity: number;
  price?: number;
  triggerPrice?: number;
}

export interface BrokerOrderStatus {
  brokerOrderId: string;
  status: 'PENDING' | 'OPEN' | 'FILLED' | 'CANCELLED' | 'REJECTED';
  filledQuantity: number;
  averagePrice: number | null;
  message?: string;
}

export interface BrokerQuote {
  symbol: string;
  exchange: InstrumentRef['exchange'];
  ltp: number;
  timestamp: string;
}

export interface IBrokerAdapter {
  readonly brokerId: BrokerId;
  readonly displayName: string;
  readonly description: string;
  readonly capabilities: BrokerCapabilities;
  readonly credentialFields: BrokerCredentialField[];

  getCatalogEntry(): BrokerCatalogEntry;
  authenticate(credentials: Record<string, string>): Promise<{ connected: boolean; message: string }>;
  getAccountInfo(credentials: Record<string, string>): Promise<StandardizedBrokerAccount>;
  getInstruments(query: string): Promise<InstrumentRef[]>;
  getMarketQuote(symbol: string, exchange: InstrumentRef['exchange']): Promise<BrokerQuote>;
  placeOrder(request: BrokerOrderRequest): Promise<BrokerOrderStatus>;
  getOrderStatus(brokerOrderId: string): Promise<BrokerOrderStatus>;
  getPositions(): Promise<PaperPosition[]>;
}
