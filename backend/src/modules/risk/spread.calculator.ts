import type {
  PaperPosition,
  SpreadCalculationResult,
  SpreadLegInput,
  SpreadStrategyType,
  TradingCostsConfig,
} from '../../shared';

const SPREAD_STRATEGY_SET: ReadonlySet<string> = new Set<SpreadStrategyType>([
  'BULL_CALL_SPREAD',
  'BEAR_CALL_SPREAD',
  'BULL_PUT_SPREAD',
  'BEAR_PUT_SPREAD',
]);

export function estimateTradingCosts(
  notionalValue: number,
  orderLegsCount: number,
  costs: TradingCostsConfig
): number {
  const brokerage = costs.brokeragePerOrder * orderLegsCount * 2; // entry + exit round-trip
  const taxes = (notionalValue * costs.taxesAndChargesPct) / 100;
  const slippage = (notionalValue * costs.slippagePct) / 100;
  return Number((brokerage + taxes + slippage).toFixed(2));
}

export function calculateBuyingTradeRisk(
  entryPrice: number,
  stopLossPrice: number | null | undefined,
  quantity: number,
  costs: TradingCostsConfig
): { rawRisk: number; estimatedCosts: number; totalRisk: number } {
  // Without an explicit stop-loss on an option buy, the entire premium paid is at risk.
  const rawRisk =
    stopLossPrice !== null && stopLossPrice !== undefined
      ? Math.abs(entryPrice - stopLossPrice) * quantity
      : entryPrice * quantity;

  const notional = entryPrice * quantity;
  const estimatedCosts = estimateTradingCosts(notional, 1, costs);
  const totalRisk = costs.includeCostsInRisk ? rawRisk + estimatedCosts : rawRisk;

  return {
    rawRisk: Number(rawRisk.toFixed(2)),
    estimatedCosts,
    totalRisk: Number(totalRisk.toFixed(2)),
  };
}

export function validateAndCalculateSpread(
  strategyType: SpreadStrategyType,
  legs: SpreadLegInput[],
  costs: TradingCostsConfig
): SpreadCalculationResult {
  const errors: string[] = [];

  if (legs.length !== 2) {
    return {
      valid: false,
      strategyType,
      maxLoss: 0,
      maxProfit: 0,
      rewardToRiskRatio: null,
      netPremiumPerUnit: 0,
      isCreditSpread: false,
      estimatedCosts: 0,
      totalRiskWithCosts: 0,
      errors: ['Defined-risk spread requires exactly 2 legs (1 long, 1 short).'],
    };
  }

  const buyLeg = legs.find((l) => l.side === 'BUY');
  const sellLeg = legs.find((l) => l.side === 'SELL');

  if (!buyLeg || !sellLeg) {
    return {
      valid: false,
      strategyType,
      maxLoss: 0,
      maxProfit: 0,
      rewardToRiskRatio: null,
      netPremiumPerUnit: 0,
      isCreditSpread: false,
      estimatedCosts: 0,
      totalRiskWithCosts: 0,
      errors: ['Naked short or unhedged spread rejected: must contain 1 BUY leg and 1 SELL leg.'],
    };
  }

  if (buyLeg.quantity !== sellLeg.quantity) {
    errors.push('Spread leg quantities must match exactly to guarantee defined risk.');
  }
  if (buyLeg.lotSize !== sellLeg.lotSize) {
    errors.push('Spread leg lot sizes must match.');
  }
  if (buyLeg.quantity % buyLeg.lotSize !== 0) {
    errors.push('Spread quantity must be an exact multiple of lot size.');
  }
  if (buyLeg.expiryDate !== sellLeg.expiryDate) {
    errors.push('Spread legs must share the same expiry date.');
  }
  if (buyLeg.strikePrice === sellLeg.strikePrice) {
    errors.push('Spread strikes must be distinct.');
  }

  const expectedOptionType =
    strategyType === 'BULL_CALL_SPREAD' || strategyType === 'BEAR_CALL_SPREAD' ? 'CE' : 'PE';
  if (buyLeg.optionType !== expectedOptionType || sellLeg.optionType !== expectedOptionType) {
    errors.push(`${strategyType} requires both legs to be ${expectedOptionType} contracts.`);
  }

  const width = Math.abs(buyLeg.strikePrice - sellLeg.strikePrice);
  const qty = Math.min(buyLeg.quantity, sellLeg.quantity);

  let isCreditSpread = false;
  let netPremiumPerUnit = 0;
  let maxLoss = 0;
  let maxProfit = 0;

  if (strategyType === 'BULL_CALL_SPREAD') {
    if (buyLeg.strikePrice >= sellLeg.strikePrice) {
      errors.push('BULL_CALL_SPREAD requires long CE strike < short CE strike.');
    }
    netPremiumPerUnit = buyLeg.price - sellLeg.price;
    if (netPremiumPerUnit <= 0) {
      errors.push('BULL_CALL_SPREAD must result in a net debit (long premium > short premium).');
    }
    maxLoss = netPremiumPerUnit * qty;
    maxProfit = Math.max(0, width - netPremiumPerUnit) * qty;
  } else if (strategyType === 'BEAR_PUT_SPREAD') {
    if (buyLeg.strikePrice <= sellLeg.strikePrice) {
      errors.push('BEAR_PUT_SPREAD requires long PE strike > short PE strike.');
    }
    netPremiumPerUnit = buyLeg.price - sellLeg.price;
    if (netPremiumPerUnit <= 0) {
      errors.push('BEAR_PUT_SPREAD must result in a net debit (long premium > short premium).');
    }
    maxLoss = netPremiumPerUnit * qty;
    maxProfit = Math.max(0, width - netPremiumPerUnit) * qty;
  } else if (strategyType === 'BEAR_CALL_SPREAD') {
    isCreditSpread = true;
    if (sellLeg.strikePrice >= buyLeg.strikePrice) {
      errors.push('BEAR_CALL_SPREAD requires short CE strike < long CE strike.');
    }
    netPremiumPerUnit = sellLeg.price - buyLeg.price;
    if (netPremiumPerUnit <= 0) {
      errors.push('BEAR_CALL_SPREAD must result in a net credit (short premium > long premium).');
    }
    maxProfit = netPremiumPerUnit * qty;
    maxLoss = Math.max(0, width - netPremiumPerUnit) * qty;
  } else if (strategyType === 'BULL_PUT_SPREAD') {
    isCreditSpread = true;
    if (sellLeg.strikePrice <= buyLeg.strikePrice) {
      errors.push('BULL_PUT_SPREAD requires short PE strike > long PE strike.');
    }
    netPremiumPerUnit = sellLeg.price - buyLeg.price;
    if (netPremiumPerUnit <= 0) {
      errors.push('BULL_PUT_SPREAD must result in a net credit (short premium > long premium).');
    }
    maxProfit = netPremiumPerUnit * qty;
    maxLoss = Math.max(0, width - netPremiumPerUnit) * qty;
  }

  const notional = (buyLeg.price + sellLeg.price) * qty;
  const estimatedCosts = estimateTradingCosts(notional, 2, costs);
  const totalRiskWithCosts = costs.includeCostsInRisk ? maxLoss + estimatedCosts : maxLoss;
  const netMaxProfit = costs.includeCostsInRisk ? Math.max(0, maxProfit - estimatedCosts) : maxProfit;
  const rewardToRiskRatio =
    totalRiskWithCosts > 0 ? Number((netMaxProfit / totalRiskWithCosts).toFixed(2)) : null;

  return {
    valid: errors.length === 0,
    strategyType,
    maxLoss: Number(maxLoss.toFixed(2)),
    maxProfit: Number(maxProfit.toFixed(2)),
    rewardToRiskRatio,
    netPremiumPerUnit: Number(netPremiumPerUnit.toFixed(2)),
    isCreditSpread,
    estimatedCosts,
    totalRiskWithCosts: Number(totalRiskWithCosts.toFixed(2)),
    errors,
  };
}

/**
 * Calculates the *remaining* risk on an open paper position:
 * - For multi-leg defined-risk spreads: computes defined-risk max loss (+ costs if enabled)
 *   scaled to current position quantity.
 * - For single-leg positions with a stop-loss: measures net downside from entry to current SL
 *   (so tightening SL reduces remaining open risk, moving SL past breakeven+costs reduces it to 0,
 *   and reducing position quantity reduces remaining open risk).
 * - For single-leg positions without a stop-loss: full option premium (+ costs if enabled).
 */
export function calculateRemainingPositionRisk(
  position: Pick<
    PaperPosition,
    | 'strategyType'
    | 'side'
    | 'quantity'
    | 'averagePrice'
    | 'stopLossPrice'
    | 'estimatedRiskAmount'
    | 'estimatedCostsAmount'
    | 'spreadLegs'
  >,
  costs?: TradingCostsConfig
): number {
  const effectiveCosts: TradingCostsConfig = costs ?? {
    brokeragePerOrder: 0,
    taxesAndChargesPct: 0,
    slippagePct: 0,
    includeCostsInRisk: false,
  };

  if (SPREAD_STRATEGY_SET.has(position.strategyType)) {
    if (position.spreadLegs && position.spreadLegs.length === 2) {
      const baseQty = position.spreadLegs[0]?.quantity || position.quantity;
      const scaledLegs =
        baseQty > 0 && baseQty !== position.quantity
          ? position.spreadLegs.map((leg) => ({ ...leg, quantity: position.quantity }))
          : position.spreadLegs;
      const calc = validateAndCalculateSpread(
        position.strategyType as SpreadStrategyType,
        scaledLegs,
        effectiveCosts
      );
      if (calc.valid) {
        return calc.totalRiskWithCosts;
      }
    }
    return Number(Math.max(0, position.estimatedRiskAmount).toFixed(2));
  }

  const includedCosts = effectiveCosts.includeCostsInRisk ? position.estimatedCostsAmount : 0;

  if (position.stopLossPrice !== null && position.stopLossPrice !== undefined) {
    const pnlAtSl =
      (position.side === 'BUY'
        ? position.stopLossPrice - position.averagePrice
        : position.averagePrice - position.stopLossPrice) * position.quantity;
    return Math.max(0, Number((-pnlAtSl + includedCosts).toFixed(2)));
  }

  if (position.side === 'BUY') {
    return Number((position.averagePrice * position.quantity + includedCosts).toFixed(2));
  }

  return Number(Math.max(0, position.estimatedRiskAmount).toFixed(2));
}

export function calculateAggregateOpenRisk(
  openPositions: Array<
    Pick<
      PaperPosition,
      | 'isOpen'
      | 'strategyType'
      | 'side'
      | 'quantity'
      | 'averagePrice'
      | 'stopLossPrice'
      | 'estimatedRiskAmount'
      | 'estimatedCostsAmount'
      | 'spreadLegs'
    >
  >,
  costs?: TradingCostsConfig
): number {
  const total = openPositions
    .filter((p) => p.isOpen)
    .reduce((acc, p) => acc + calculateRemainingPositionRisk(p, costs), 0);
  return Number(total.toFixed(2));
}
