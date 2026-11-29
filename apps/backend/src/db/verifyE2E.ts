import assert from 'assert';
import crypto from 'crypto';
import request from 'supertest';
import { createApp } from '../app';
import { closePool, getPool, checkDatabaseHealth } from './pool';
import { runMigrations } from './migrate';
import { runSeed } from './seed';
import type { TradingPlanConfig } from '@ptrm/shared';

function buildTestPlanConfig(): TradingPlanConfig {
  return {
    capitalRisk: {
      tradingCapital: 500000,
      capitalMode: 'FIXED',
      riskPerTradeMode: 'PERCENTAGE',
      riskPerTradeValue: 1,
      dailyMaxLossMode: 'PERCENTAGE',
      dailyMaxLossValue: 3,
      maxTotalOpenRiskMode: 'PERCENTAGE',
      maxTotalOpenRiskValue: 2,
      maxTradesPerDay: 8,
      maxOpenPositions: 4,
      maxConsecutiveLosses: 3,
      weeklyMaxLossAmount: 35000,
      monthlyMaxLossAmount: 90000,
      costs: {
        brokeragePerOrder: 0,
        taxesAndChargesPct: 0,
        slippagePct: 0,
        includeCostsInRisk: false,
      },
      session: {
        timezone: 'Asia/Kolkata',
        startTime: '09:15',
        endTime: '15:30',
        enforceSessionWindow: false,
        resetTimeIST: '09:00',
      },
    },
    primaryReserve: {
      enabled: true,
      reservedPctOfDailyBudget: 70, // ₹10,500
      exploratoryPctOfDailyBudget: 20, // ₹3,000
      unallocatedBufferPct: 10, // ₹1,500
      protectPrimaryReserve: true,
      postLossBehavior: 'KEEP_LOCKED_RESERVE',
      resetOnSessionStart: true,
    },
    counterDirectionalGuard: {
      enabled: true,
      allowCounterDirectional: true,
      allowExperimental: true,
      maxRiskPerCounterTradeMode: 'FIXED_AMOUNT',
      maxRiskPerCounterTradeValue: 2000,
      maxCounterTradesPerDay: 2,
      counterRiskBudgetMode: 'PERCENTAGE_OF_DAILY',
      counterRiskBudgetValue: 20,
      cooldownMinutesAfterLoss: 0,
      consecutiveLossThreshold: 2,
      consecutiveLossAction: 'BLOCK_COUNTER_ONLY',
      blockCounterIfPrimaryReserveUntouched: false,
      enforcementMode: 'BLOCK',
    },
    tradingModes: {
      allowedMode: 'BOTH',
      allowNakedShortOptions: false,
      spreadTemplates: [
        {
          templateType: 'BULL_CALL_SPREAD',
          enabled: true,
          defaultLots: 1,
          lotSize: 75,
          minRewardToRiskRatio: 1.0,
          maxRiskPerSpreadAmount: 8000,
        },
        {
          templateType: 'BEAR_CALL_SPREAD',
          enabled: true,
          defaultLots: 1,
          lotSize: 75,
          minRewardToRiskRatio: null,
          maxRiskPerSpreadAmount: null,
        },
        {
          templateType: 'BULL_PUT_SPREAD',
          enabled: true,
          defaultLots: 1,
          lotSize: 75,
          minRewardToRiskRatio: null,
          maxRiskPerSpreadAmount: null,
        },
        {
          templateType: 'BEAR_PUT_SPREAD',
          enabled: true,
          defaultLots: 1,
          lotSize: 75,
          minRewardToRiskRatio: null,
          maxRiskPerSpreadAmount: null,
        },
      ],
    },
    profitProtection: {
      enabled: true,
      pnlMethodology: 'NET_AFTER_COSTS',
      activationThresholdMode: 'FIXED_AMOUNT',
      activationThresholdValue: 3000,
      peakProfitLockPct: 60,
      fixedProfitFloor: 1500,
      trailingDrawdownMode: 'FIXED_AMOUNT',
      trailingDrawdownValue: 1000,
      stepwiseLocks: [],
    },
    strategyRules: {
      preferredSetups: ['ORB'],
      entryChecklist: ['Defined SL'],
      exitRules: ['Trail SL'],
      maxSlippageTolerancePct: 1,
      allowAveragingDown: false,
    },
  };
}

async function runE2EVerification(): Promise<void> {
  const health = await checkDatabaseHealth();
  if (!health.connected) {
    throw new Error(`MySQL not reachable: ${health.error}`);
  }

  await runMigrations();
  await runSeed();

  const app = createApp();
  const suffix = crypto.randomUUID().slice(0, 8);
  const emailA = `e2e_${suffix}_a@ptrm.local`;
  const emailB = `e2e_${suffix}_b@ptrm.local`;
  const password = 'E2eTrader@2026';

  const agentA = request.agent(app);
  const agentB = request.agent(app);

  // 1. Register & Login & Logout
  const regA = await agentA.post('/api/v1/auth/register').send({
    email: emailA,
    fullName: 'E2E Trader A',
    password,
  });
  assert.strictEqual(regA.status, 201);

  const regB = await agentB.post('/api/v1/auth/register').send({
    email: emailB,
    fullName: 'E2E Trader B',
    password,
  });
  assert.strictEqual(regB.status, 201);

  await agentA.post('/api/v1/auth/logout').expect(200);
  await agentA.post('/api/v1/auth/login').send({ email: emailA, password }).expect(200);

  // 2. Create, Edit & Activate Trading Plan
  const planRes = await agentA.post('/api/v1/trading-plans').send({
    planDate: '2026-11-27',
    title: 'E2E Plan 1',
    planType: 'DAILY',
    marketBias: 'BULLISH',
    instruments: ['NIFTY'],
    rules: ['Stick to SL'],
    config: buildTestPlanConfig(),
  });
  assert.strictEqual(planRes.status, 201);
  const planId = planRes.body.data.id as string;

  await agentA
    .put(`/api/v1/trading-plans/${planId}`)
    .send({
      planDate: '2026-11-27',
      title: 'E2E Plan 1 Updated',
      planType: 'DAILY',
      marketBias: 'BULLISH',
      instruments: ['NIFTY'],
      rules: ['Stick to SL'],
      config: buildTestPlanConfig(),
    })
    .expect(200);

  await agentA.post(`/api/v1/trading-plans/${planId}/activate`).expect(200);

  // Cross-user isolation: Trader B cannot view/edit/activate Trader A's plan
  const crossGet = await agentB.get('/api/v1/trading-plans').expect(200);
  assert.strictEqual(
    (crossGet.body.data as Array<{ id: string }>).some((p) => p.id === planId),
    false
  );
  await agentB.post(`/api/v1/trading-plans/${planId}/activate`).expect(404);

  // 3. Risk status & Dashboard
  const riskStatus = await agentA.get('/api/v1/risk/status').expect(200);
  assert.strictEqual(riskStatus.body.data.budgetSummary.primaryReservedBudget, 10500);

  // 3b. Adaptive Risk-Reward Evaluation & Snapshot Persistence
  const adaptiveSettings = await agentA.get('/api/v1/adaptive/settings').expect(200);
  assert.strictEqual(adaptiveSettings.body.data.riskMode, 'BALANCED');

  const adaptiveEval = await agentA
    .post('/api/v1/adaptive/evaluate')
    .send({
      tradingMode: 'PAPER',
      tradingPlanId: planId,
      tradeClassification: 'PRIMARY_SETUP',
      strategyType: 'OPTIONS_BUYING',
      exchange: 'NSE_FO',
      symbol: 'NIFTY26DEC24500CE',
      instrumentType: 'CE',
      side: 'BUY',
      quantity: 75,
      lotSize: 75,
      entryPrice: 120,
      stopLossPrice: 100,
      targetPrice: 165,
    })
    .expect(200);
  assert.strictEqual(adaptiveEval.body.data.decision, 'ACCEPT');
  const adaptiveRecId = adaptiveEval.body.data.recommendationId as string;

  // 4. Naked short rejection
  await agentA
    .post('/api/v1/paper/orders')
    .send({
      tradingMode: 'PAPER',
      tradeClassification: 'PRIMARY_SETUP',
      strategyType: 'OPTIONS_BUYING',
      exchange: 'NSE_FO',
      symbol: 'NIFTY26DEC24500CE',
      instrumentType: 'CE',
      side: 'SELL',
      quantity: 75,
      lotSize: 75,
      executionPrice: 120,
      stopLossPrice: 140,
    })
    .expect(422);

  // 5. PRIMARY_SETUP, COUNTER_DIRECTIONAL, EXPERIMENTAL orders
  const primaryOrder = await agentA
    .post('/api/v1/paper/orders')
    .send({
      tradingMode: 'PAPER',
      adaptiveRecommendationId: adaptiveRecId,
      tradeClassification: 'PRIMARY_SETUP',
      strategyType: 'OPTIONS_BUYING',
      exchange: 'NSE_FO',
      symbol: 'NIFTY26DEC24500CE',
      instrumentType: 'CE',
      side: 'BUY',
      quantity: 75,
      lotSize: 75,
      executionPrice: 120,
      stopLossPrice: 100, // risk 1500
    })
    .expect(201);

  const counterOrder = await agentA
    .post('/api/v1/paper/orders')
    .send({
      tradingMode: 'PAPER',
      tradeClassification: 'COUNTER_DIRECTIONAL',
      strategyType: 'OPTIONS_BUYING',
      exchange: 'NSE_FO',
      symbol: 'NIFTY26DEC24500PE',
      instrumentType: 'PE',
      side: 'BUY',
      quantity: 75,
      lotSize: 75,
      executionPrice: 110,
      stopLossPrice: 90, // risk 1500
    })
    .expect(201);

  // Experimental order of 2000 exceeds remaining exploratory budget (3000 - 1500 = 1500)
  await agentA
    .post('/api/v1/paper/orders')
    .send({
      tradingMode: 'PAPER',
      tradeClassification: 'EXPERIMENTAL',
      strategyType: 'OPTIONS_BUYING',
      exchange: 'NSE_FO',
      symbol: 'NIFTY26DEC24600PE',
      instrumentType: 'PE',
      side: 'BUY',
      quantity: 75,
      lotSize: 75,
      executionPrice: 100,
      stopLossPrice: 70, // risk 2250 > 1500
    })
    .expect(422);

  // Valid experimental within remaining 1500
  await agentA
    .post('/api/v1/paper/orders')
    .send({
      tradingMode: 'PAPER',
      tradeClassification: 'EXPERIMENTAL',
      strategyType: 'OPTIONS_BUYING',
      exchange: 'NSE_FO',
      symbol: 'NIFTY26DEC24600PE',
      instrumentType: 'PE',
      side: 'BUY',
      quantity: 75,
      lotSize: 75,
      executionPrice: 100,
      stopLossPrice: 80, // risk 1500
    })
    .expect(201);

  // 6. Defined-risk spread validation
  const spreadRes = await agentA
    .post('/api/v1/risk/validate-spread')
    .send({
      strategyType: 'BULL_CALL_SPREAD',
      legs: [
        {
          symbol: 'NIFTY_24500CE',
          optionType: 'CE',
          side: 'BUY',
          strikePrice: 24500,
          expiryDate: '2026-12-31',
          price: 150,
          quantity: 75,
          lotSize: 75,
        },
        {
          symbol: 'NIFTY_24700CE',
          optionType: 'CE',
          side: 'SELL',
          strikePrice: 24700,
          expiryDate: '2026-12-31',
          price: 70,
          quantity: 75,
          lotSize: 75,
        },
      ],
    })
    .expect(200);
  assert.strictEqual(spreadRes.body.data.valid, true);

  // 7. Mark position & Close position + Profit Protection activation
  const posId = primaryOrder.body.data.position.id as string;
  await agentA.patch(`/api/v1/paper/positions/${posId}/mark`).send({ lastPrice: 180 }).expect(200);
  const closeWin = await agentA
    .post(`/api/v1/paper/positions/${posId}/close`)
    .send({ exitPrice: 180 }) // +4500 realized -> arms Profit Protection (> 3000)
    .expect(200);
  assert.strictEqual(closeWin.body.data.dailySnapshot.peakRealizedPnl, 4500);

  // Concurrent double-close test: second close must fail cleanly
  await agentA.post(`/api/v1/paper/positions/${posId}/close`).send({ exitPrice: 180 }).expect(400);

  // Close counter position at loss that breaches trailing floor (4500 - 1000 = 3500)
  const counterPosId = counterOrder.body.data.position.id as string;
  const closeDrop = await agentA
    .post(`/api/v1/paper/positions/${counterPosId}/close`)
    .send({ exitPrice: 90 }) // -1500 -> realized = 3000 <= 3500 floor -> triggers profit lock!
    .expect(200);
  assert.strictEqual(closeDrop.body.data.dailySnapshot.profitLockTriggered, true);

  // 8. Journal entry
  await agentA
    .post('/api/v1/journal')
    .send({
      paperOrderId: primaryOrder.body.data.order.id,
      entryDate: '2026-11-27',
      title: 'E2E Journal Entry',
      ruleAdherence: 'FOLLOWED',
      notes: 'Followed setup rules cleanly.',
    })
    .expect(201);

  // 8b. Verify Adaptive Outcomes & Performance API on real DB
  const perfRes = await agentA.get('/api/v1/adaptive/performance').expect(200);
  assert.strictEqual(perfRes.body.data.overall.sampleSize, 2);
  assert.strictEqual(perfRes.body.data.overall.reliability, 'INSUFFICIENT_SAMPLE');

  const outcomesRes = await agentA.get('/api/v1/adaptive/outcomes').expect(200);
  assert.strictEqual(outcomesRes.body.data.totalRecommendations >= 1, true);
  assert.strictEqual(outcomesRes.body.data.acceptedSuggestionCount, 1);

  // 8c. Phase 3: Advanced Analytics, Trade Drill-Down, Trading DNA Rules/Setups/Screenshots & Isolation
  const analyticsRes = await agentA.get('/api/v1/analytics/report').expect(200);
  assert.strictEqual(analyticsRes.body.data.kpis.closedTradesCount, 2);
  assert.strictEqual(analyticsRes.body.data.kpis.netRealizedPnl, 3000);
  assert.strictEqual(analyticsRes.body.data.breakdowns.buyingVsSelling.length >= 1, true);

  const drillRes = await agentA.get(`/api/v1/analytics/trades/${posId}`).expect(200);
  assert.strictEqual(drillRes.body.data.trade.id, posId);

  // Cross-user isolation on Trade Drill-Down must fail (404 NotFound)
  await agentB.get(`/api/v1/analytics/trades/${posId}`).expect(404);

  // Trading DNA: create Rule -> stays DRAFT until explicitly approved -> revise creates v2 DRAFT
  const ruleCreate = await agentA
    .post('/api/v1/dna/rules')
    .send({
      title: 'E2E Risk Rule',
      description: 'Never trade without SL',
      category: 'RISK',
      conditions: ['SL <= 1%'],
      isActive: true,
    })
    .expect(201);
  assert.strictEqual(ruleCreate.body.data.approvalStatus, 'DRAFT');
  assert.strictEqual(ruleCreate.body.data.version, 1);

  const ruleApprove = await agentA
    .post(`/api/v1/dna/rules/${ruleCreate.body.data.id}/approve`)
    .send({})
    .expect(200);
  assert.strictEqual(ruleApprove.body.data.approvalStatus, 'APPROVED');

  const ruleRevise = await agentA
    .put(`/api/v1/dna/rules/${ruleCreate.body.data.id}`)
    .send({
      title: 'E2E Risk Rule v2',
      description: 'Updated condition',
      category: 'RISK',
      conditions: ['SL <= 0.8%'],
      isActive: true,
    })
    .expect(200);
  assert.strictEqual(ruleRevise.body.data.version, 2);
  assert.strictEqual(ruleRevise.body.data.approvalStatus, 'DRAFT');

  // Setup Library + Screenshot upload
  const setupCreate = await agentA
    .post('/api/v1/dna/setups')
    .send({
      name: 'E2E VWAP Continuation',
      description: 'Test setup',
      direction: 'BULLISH',
      entryConditions: 'Above VWAP',
      associatedStrategies: ['OPTIONS_BUYING'],
    })
    .expect(201);
  assert.strictEqual(setupCreate.body.data.name, 'E2E VWAP Continuation');

  const shotCreate = await agentA
    .post('/api/v1/dna/screenshots')
    .send({
      paperPositionId: posId,
      category: 'ENTRY',
      mimeType: 'image/png',
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      caption: 'E2E entry chart',
    })
    .expect(201);
  assert.strictEqual(shotCreate.body.data.category, 'ENTRY');

  const dnaOverview = await agentA.get('/api/v1/dna/overview').expect(200);
  assert.strictEqual(dnaOverview.body.data.stats.approvedRulesCount >= 1, true);
  assert.strictEqual(dnaOverview.body.data.stats.setupsCount, 1);

  // User B cannot access User A's DNA or screenshots
  const dnaB = await agentB.get('/api/v1/dna/overview').expect(200);
  assert.strictEqual(dnaB.body.data.stats.setupsCount, 0);

  // 8d. Verify independent Daily 2%, Weekly 6%, Monthly 20% plan saves cleanly on live DB
  const indConfig = buildTestPlanConfig();
  indConfig.capitalRisk.tradingCapital = 100000;
  indConfig.capitalRisk.dailyMaxLossMode = 'PERCENTAGE';
  indConfig.capitalRisk.dailyMaxLossValue = 2;
  indConfig.capitalRisk.weeklyMaxLossMode = 'PERCENTAGE';
  indConfig.capitalRisk.weeklyMaxLossValue = 6;
  indConfig.capitalRisk.weeklyMaxLossAmount = 6000;
  indConfig.capitalRisk.monthlyMaxLossMode = 'PERCENTAGE';
  indConfig.capitalRisk.monthlyMaxLossValue = 20;
  indConfig.capitalRisk.monthlyMaxLossAmount = 20000;
  const indPlanRes = await agentA
    .post('/api/v1/trading-plans')
    .send({
      planDate: '2026-11-28',
      title: 'E2E Independent Limits Plan',
      planType: 'DAILY',
      marketBias: 'NEUTRAL',
      instruments: ['NIFTY'],
      rules: ['Respect independent D/W/M limits'],
      status: 'DRAFT',
      isActive: false,
      notes: '',
      config: indConfig,
    })
    .expect(201);
  assert.strictEqual(indPlanRes.body.data.config.capitalRisk.weeklyMaxLossAmount, 6000);
  assert.strictEqual(indPlanRes.body.data.config.capitalRisk.monthlyMaxLossAmount, 20000);

  // 9. Verify lock survives DB pool restart (simulated server restart)
  await closePool();
  const appAfterRestart = createApp();
  const rawCookie = regA.headers['set-cookie'];
  const cookieHeader: string[] = Array.isArray(rawCookie)
    ? rawCookie
    : rawCookie
      ? [String(rawCookie)]
      : [];
  const statusAfterRestart = await request(appAfterRestart)
    .get('/api/v1/risk/status')
    .set('Cookie', cookieHeader)
    .expect(200);
  assert.strictEqual(statusAfterRestart.body.data.dailySnapshot.profitLockTriggered, true);

  // Cleanup ephemeral E2E test users (cascades their test rows cleanly)
  await getPool().execute('DELETE FROM users WHERE email IN (?, ?)', [emailA, emailB]);
  await closePool();
  console.log('E2E_MYSQL_VERIFICATION_PASSED');
}

if (require.main === module) {
  runE2EVerification().catch(async (err) => {
    console.error('E2E_MYSQL_VERIFICATION_FAILED:', err);
    await closePool();
    process.exit(1);
  });
}
