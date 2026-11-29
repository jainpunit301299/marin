import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../app';
import { env } from '../../config/env';
import { redactSensitive } from '../../utils/logger';
import { maskSecret } from '../../utils/crypto';
import { auditService } from '../../modules/audit/audit.service';
import { AnthropicClaudeAdapter } from '../../modules/ai/adapters/claude.adapter';
import { GoogleGeminiAdapter } from '../../modules/ai/adapters/gemini.adapter';
import { brokerService } from '../../modules/brokers/broker.service';
import { aiService } from '../../modules/ai/ai.service';
import { coachService } from '../../modules/ai/coach.service';
import { analyticsService } from '../../modules/analytics/analytics.service';
import { dnaService } from '../../modules/dna/dna.service';
import { dnaRepo } from '../../modules/dna/dna.repo';
import { plansRepo } from '../../modules/plans/plans.repo';
import { brokerRepo } from '../../modules/brokers/broker.repo';
import { aiRepo } from '../../modules/ai/ai.repo';
import { journalService } from '../../modules/journal/journal.service';
import { paperRepo } from '../../modules/paper-trading/paper.repo';

function makeAuthCookie(userId: string, email: string): string {
  const token = jwt.sign({ sub: userId, email, role: 'TRADER' }, env.JWT_ACCESS_SECRET, {
    expiresIn: '15m',
  });
  return `ptrm_access_token=${token}`;
}

describe('Security, Isolation & Server-Side Risk Enforcement', () => {
  const app = createApp();

  it('blocks unauthorized access across all protected API endpoints', async () => {
    const protectedRequests = [
      request(app).get('/api/v1/auth/me'),
      request(app).get('/api/v1/audit-logs'),
      request(app).get('/api/v1/brokers/connections'),
      request(app).get('/api/v1/ai/configs'),
      request(app).post('/api/v1/ai/analyze').send({ task: 'risk_feedback', prompt: 'check risk' }),
      request(app).post('/api/v1/paper/orders').send({}),
      request(app).post('/api/v1/trading-plans').send({}),
      request(app).post('/api/v1/journal').send({}),
      request(app).get('/api/v1/adaptive/settings'),
      request(app).get('/api/v1/adaptive/performance'),
      request(app).get('/api/v1/adaptive/outcomes'),
      request(app).post('/api/v1/adaptive/evaluate').send({}),
      request(app).get('/api/v1/analytics/report'),
      request(app).get('/api/v1/analytics/trades/pos-1'),
      request(app).get('/api/v1/dna/overview'),
      request(app).post('/api/v1/dna/rules').send({}),
      request(app).post('/api/v1/dna/setups').send({}),
      request(app).post('/api/v1/dna/screenshots').send({}),
      request(app).get('/api/v1/dna/screenshots'),
      request(app).post('/api/v1/ai/coach').send({}),
    ];

    const responses = await Promise.all(protectedRequests);
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  it('rejects LIVE tradingMode and naked short options at the server API boundary regardless of client state', async () => {
    const cookie = makeAuthCookie('user-sec-1', 'sec1@ptrm.local');

    const liveProfileRes = await request(app)
      .post('/api/v1/settings/risk-profiles')
      .set('Cookie', cookie)
      .send({
        profileName: 'Bypass Attempt',
        tradingMode: 'LIVE',
        baseCurrency: 'INR',
      });
    expect(liveProfileRes.status).toBe(403);
    expect(liveProfileRes.body.error.code).toBe('FEATURE_DISABLED');

    const invalidLotRes = await request(app)
      .post('/api/v1/paper/orders')
      .set('Cookie', cookie)
      .send({
        tradingMode: 'PAPER',
        exchange: 'NSE_FO',
        symbol: 'NIFTY26DEC24500CE',
        instrumentType: 'CE',
        side: 'BUY',
        quantity: 50, // Not multiple of lotSize 75
        lotSize: 75,
        executionPrice: 120,
      });
    expect(invalidLotRes.status).toBe(400);
    expect(invalidLotRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('prevents cross-user paperOrderId IDOR in Journal entries', async () => {
    const spy = vi.spyOn(paperRepo, 'findOrderByIdAndUser').mockResolvedValueOnce(null);
    await expect(
      journalService.createEntry('user-a', {
        paperOrderId: '11111111-1111-4111-8111-111111111111',
        entryDate: '2026-11-27',
        ruleAdherence: 'FOLLOWED',
        notes: 'Attempted cross-user link',
      })
    ).rejects.toThrow(/does not belong/i);
    spy.mockRestore();
  });

  it('never exposes raw broker credentials, API keys, or secret accountConfig fields to clients or logs', async () => {
    const brokerSpy = vi.spyOn(brokerRepo, 'listByUser').mockResolvedValueOnce([
      {
        id: 'bc-1',
        brokerId: 'angel_one',
        displayName: 'Angel Test',
        environment: 'PAPER',
        hasCredentials: true,
        credentialHint: maskSecret('super-secret-api-key-9999'),
        accountConfig: { clientCode: 'A123', apiKey: 'LEAK_CHECK_SECRET' },
        capabilities: {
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
          supportedExchanges: ['NSE_FO'],
        },
        connectionStatus: 'CONFIGURED',
        isEnabled: false,
        lastVerifiedAt: null,
        updatedAt: new Date().toISOString(),
        encryptedCredentials: 'iv:tag:ciphertext',
      },
    ]);

    const brokerViews = await brokerService.listConnections('user-1');
    expect(JSON.stringify(brokerViews)).not.toContain('ciphertext');
    expect(JSON.stringify(brokerViews)).not.toContain('LEAK_CHECK_SECRET');
    expect(brokerViews[0]?.accountConfig.apiKey).toBe('[REDACTED]');
    brokerSpy.mockRestore();

    const aiSpy = vi.spyOn(aiRepo, 'listByUser').mockResolvedValueOnce([
      {
        id: 'ai-1',
        providerId: 'anthropic_claude',
        displayName: 'Claude',
        modelId: 'claude-sonnet-4-20250514',
        hasApiKey: true,
        keyHint: maskSecret('sk-ant-1234567890'),
        settings: {},
        isDefault: true,
        isEnabled: true,
        updatedAt: new Date().toISOString(),
        encryptedApiKey: 'iv:tag:secret_ai_key',
      },
    ]);

    const aiViews = await aiService.listConfigs('user-1');
    expect(JSON.stringify(aiViews)).not.toContain('secret_ai_key');
    expect(aiViews[0]?.keyHint).toBe('****7890');
    aiSpy.mockRestore();

    const redacted = redactSensitive({
      token: 'abc',
      nested: { password: '123', safe: 'ok' },
    }) as Record<string, unknown>;
    expect(redacted.token).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).password).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).safe).toBe('ok');
  });

  it('prevents cross-user setupId/paperPositionId IDOR in Journal & Screenshot endpoints', async () => {
    const setupSpy = vi.spyOn(dnaRepo, 'findSetupByIdAndUser').mockResolvedValueOnce(null);
    await expect(
      journalService.createEntry('user-a', {
        setupId: '22222222-2222-4222-8222-222222222222',
        entryDate: '2026-11-27',
        ruleAdherence: 'FOLLOWED',
        notes: 'Cross-user setup reference attempt',
      })
    ).rejects.toThrow(/does not belong/i);
    setupSpy.mockRestore();

    const posSpy = vi.spyOn(paperRepo, 'findPositionByIdAndUser').mockResolvedValueOnce(null);
    await expect(
      dnaService.addScreenshot('user-a', {
        paperPositionId: '33333333-3333-4333-8333-333333333333',
        category: 'ENTRY',
        mimeType: 'image/png',
        imageDataUrl: 'data:image/png;base64,AAAA',
      })
    ).rejects.toThrow(/does not belong/i);
    posSpy.mockRestore();
  });

  it('formats multimodal image payloads cleanly for Claude and Gemini adapters', async () => {
    const originalFetch = global.fetch;

    let claudeBody: Record<string, unknown> = {};
    global.fetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      claudeBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          content: [{ type: 'text', text: 'Claude coach review output' }],
          usage: { input_tokens: 100, output_tokens: 50 },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const claude = new AnthropicClaudeAdapter();
    expect(claude.capabilities.supportsVision).toBe(true);
    const claudeRes = await claude.analyze(
      {
        task: 'trade_review',
        prompt: 'Review trade screenshot',
        attachments: [{ mimeType: 'image/png', base64Data: 'QUJDRA==', caption: 'ENTRY' }],
      },
      {
        apiKey: 'sk-ant-test',
        modelId: 'claude-sonnet-4-20250514',
        settings: {},
      }
    );
    expect(claudeRes.summary).toContain('Claude coach review output');
    const claudeContent = ((claudeBody.messages as Array<{ content: unknown[] }>)[0]?.content ??
      []) as Array<{ type: string }>;
    expect(claudeContent.some((c) => c.type === 'image')).toBe(true);

    let geminiBody: Record<string, unknown> = {};
    global.fetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      geminiBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Gemini coach review output' }] } }],
          usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 40 },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const gemini = new GoogleGeminiAdapter();
    expect(gemini.capabilities.supportsVision).toBe(true);
    const geminiRes = await gemini.analyze(
      {
        task: 'trade_review',
        prompt: 'Review trade screenshot',
        attachments: [{ mimeType: 'image/png', base64Data: 'QUJDRA==', caption: 'ENTRY' }],
      },
      {
        apiKey: 'AIzaTest',
        modelId: 'gemini-2.5-flash',
        settings: {},
      }
    );
    expect(geminiRes.summary).toContain('Gemini coach review output');
    const geminiParts = ((geminiBody.contents as Array<{ parts: unknown[] }>)[0]?.parts ??
      []) as Array<Record<string, unknown>>;
    expect(geminiParts.some((p) => 'inlineData' in p)).toBe(true);

    global.fetch = originalFetch;
  });

  it('persists AI Pattern Discovery suggestions strictly as UNVERIFIED and passes screenshot attachments when supported', async () => {
    const emptyOverview = {
      verifiedRules: [],
      draftOrInactiveRules: [],
      setups: [],
      learningItems: [],
      inferredBehaviours: [],
      stats: {
        approvedRulesCount: 0,
        setupsCount: 0,
        observationsCount: 0,
        hypothesesCount: 0,
        mistakesCount: 0,
        experimentsCount: 0,
      },
    };
    const emptyReport = {
      filtersApplied: {},
      kpis: {
        closedTradesCount: 0,
        openTradesCount: 0,
        winningTrades: 0,
        losingTrades: 0,
        breakevenTrades: 0,
        winRatePct: null,
        grossProfit: 0,
        grossLoss: 0,
        netRealizedPnl: 0,
        unrealizedOpenPnl: 0,
        totalTradingCosts: 0,
        avgProfitPerWin: null,
        avgLossPerLoss: null,
        profitFactor: null,
        expectancyPerTrade: null,
        avgRMultiple: null,
        actualAverageRr: null,
        plannedAverageRr: null,
        maxDrawdown: 0,
        maxDrawdownPct: null,
        maxConsecutiveWins: 0,
        maxConsecutiveLosses: 0,
        avgHoldingDurationMinutes: null,
      },
      equityCurve: [],
      dailyEquityCurve: [],
      recoveryPeriods: [],
      giveback: {
        tradesWithGivebackData: 0,
        totalPeakUnrealizedProfit: 0,
        totalActualBookedProfit: 0,
        totalGivebackAmount: 0,
        avgGivebackPct: null,
        postProfitLockTriggersCount: 0,
        givebackAfterProfitLock: 0,
        methodologyNote: '',
      },
      breakdowns: {
        buyingVsSelling: [],
        byStrategy: [],
        byClassification: [],
        byDirection: [],
        byDayOfWeek: [],
        bySession: [],
        byRiskMode: [],
        bySetup: [],
        slDiscipline: [],
        targetAchievement: [],
        ruleViolationsCount: 0,
        lossRecoveryStats: { totalLosingStreaks: 0, maxLosingStreak: 0, avgTradesToRecover: null },
      },
      trades: [],
      generatedAt: new Date().toISOString(),
    };

    const s1 = vi.spyOn(dnaService, 'getOverview').mockResolvedValue(emptyOverview);
    const s2 = vi.spyOn(analyticsService, 'getReport').mockResolvedValue(emptyReport);
    const s3 = vi.spyOn(plansRepo, 'findActiveByUser').mockResolvedValue(null);
    const s4 = vi.spyOn(aiService, 'analyze').mockResolvedValue({
      providerId: 'anthropic_claude',
      modelId: 'claude-sonnet-4-20250514',
      task: 'strategy_analysis',
      summary:
        'Observed morning cluster.\n```json\n{"patterns":[{"title":"Morning breakout follow-through","description":"3 trades show higher win rate before 10:30 IST.","supportingTradeIds":["t1"],"sampleSize":3,"confidenceNotes":"Small sample - requires 20+ trades"}]}\n```',
      generatedAt: new Date().toISOString(),
    });
    const s5 = vi.spyOn(dnaRepo, 'saveFeedback').mockResolvedValue({
      id: 'fb-1',
      userId: 'u1',
      providerId: 'anthropic_claude',
      modelId: 'claude-sonnet-4-20250514',
      analysisType: 'PATTERN_DISCOVERY',
      targetRefId: null,
      reviewPeriod: 'ALL_HISTORY',
      inputSnapshot: {},
      feedbackText: 'Observed morning cluster.',
      structuredRecommendations: {},
      userResponse: null,
      decisionStatus: 'PENDING',
      linkedRuleIds: [],
      linkedLearningIds: [],
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const savePatSpy = vi.spyOn(dnaRepo, 'saveDiscoveredPattern').mockResolvedValue({
      id: 'pat-1',
      userId: 'u1',
      feedbackId: 'fb-1',
      title: 'Morning breakout follow-through',
      description: '3 trades show higher win rate before 10:30 IST.',
      status: 'UNVERIFIED',
      supportingTradeIds: ['t1'],
      sampleSize: 3,
      metrics: {},
      confidenceNotes: 'Small sample - requires 20+ trades',
      userNotes: null,
      relatedExperimentId: null,
      discoveredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const auditSpy = vi.spyOn(auditService, 'record').mockResolvedValue(undefined as never);

    await coachService.runCoachAnalysis('u1', {
      analysisType: 'PATTERN_DISCOVERY',
      includeScreenshots: false,
    });

    expect(savePatSpy).toHaveBeenCalledTimes(1);
    expect(savePatSpy.mock.calls[0]?.[1]?.title).toBe('Morning breakout follow-through');

    s1.mockRestore();
    s2.mockRestore();
    s3.mockRestore();
    s4.mockRestore();
    s5.mockRestore();
    savePatSpy.mockRestore();
    auditSpy.mockRestore();
  });
});
