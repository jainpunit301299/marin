import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(255),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(255),
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
});

export const tradingRiskProfileSchema = z.object({
  profileName: z.string().trim().min(2).max(80),
  tradingMode: z.enum(['PAPER', 'LIVE']).default('PAPER'),
  baseCurrency: z.string().trim().min(3).max(10).default('INR'),
  capitalAllocated: z.number().nonnegative().nullable().optional(),
  maxDailyLossPct: z.number().min(0).max(100).nullable().optional(),
  maxDailyLossAbs: z.number().nonnegative().nullable().optional(),
  maxRiskPerTradePct: z.number().min(0).max(100).nullable().optional(),
  maxOpenPositions: z.number().int().min(0).nullable().optional(),
  maxTradesPerDay: z.number().int().min(0).nullable().optional(),
  profitLockEnabled: z.boolean().default(false),
  profitLockTriggerPct: z.number().min(0).max(1000).nullable().optional(),
  trailingDrawdownPct: z.number().min(0).max(100).nullable().optional(),
  customRules: z.record(z.unknown()).default({}),
  isActive: z.boolean().default(true),
});

export const aiProviderConfigSchema = z.object({
  providerId: z.enum(['anthropic_claude', 'google_gemini']),
  displayName: z.string().trim().min(2).max(80),
  modelId: z.string().trim().min(2).max(120),
  apiKey: z.string().trim().min(8).max(512).optional(),
  settings: z
    .object({
      temperature: z.number().min(0).max(2).optional(),
      maxTokens: z.number().int().min(64).max(32768).optional(),
      timeoutMs: z.number().int().min(1000).max(120000).optional(),
    })
    .default({}),
  isDefault: z.boolean().default(false),
  isEnabled: z.boolean().default(true),
});

export const aiAnalysisRequestSchema = z.object({
  task: z.enum(['trade_review', 'journal_analysis', 'risk_feedback', 'strategy_analysis']),
  prompt: z.string().trim().min(5, 'Prompt must be at least 5 characters').max(8000),
  context: z.record(z.unknown()).optional(),
  providerConfigId: z.string().uuid().optional(),
});

export const brokerConnectionSchema = z.object({
  brokerId: z.enum(['paper_sim', 'angel_one', 'dhan']),
  displayName: z.string().trim().min(2).max(80),
  environment: z.enum(['PAPER', 'SANDBOX', 'LIVE']).default('PAPER'),
  credentials: z.record(z.string()).optional(),
  accountConfig: z.record(z.unknown()).default({}),
  isEnabled: z.boolean().default(false),
});

const hhmmRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const spreadTemplateSchema = z.object({
  templateType: z.enum([
    'BULL_CALL_SPREAD',
    'BEAR_CALL_SPREAD',
    'BULL_PUT_SPREAD',
    'BEAR_PUT_SPREAD',
  ]),
  enabled: z.boolean(),
  defaultLots: z.number().int().min(1).max(500),
  lotSize: z.number().int().min(1).max(10000),
  minRewardToRiskRatio: z.number().positive().nullable(),
  maxRiskPerSpreadAmount: z.number().positive().nullable(),
});

export const tradingPlanConfigSchema = z
  .object({
    capitalRisk: z.object({
      tradingCapital: z.number().positive('Trading capital must be greater than zero'),
      capitalMode: z.enum(['FIXED', 'COMPOUNDING']),
      riskPerTradeMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']),
      riskPerTradeValue: z.number().positive('Risk per trade must be positive'),
      dailyMaxLossMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']),
      dailyMaxLossValue: z.number().positive('Daily max loss must be positive'),
      maxTotalOpenRiskMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']),
      maxTotalOpenRiskValue: z.number().positive('Max total open risk must be positive'),
      maxTradesPerDay: z.number().int().min(1, 'Max trades per day must be at least 1').max(200),
      maxOpenPositions: z.number().int().min(1).max(100).nullable(),
      maxConsecutiveLosses: z.number().int().min(1).max(50).nullable(),
      weeklyMaxLossMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']).optional(),
      weeklyMaxLossValue: z.number().positive('Weekly max loss must be positive').nullable().optional(),
      weeklyMaxLossAmount: z.number().positive('Weekly max loss must be positive').nullable(),
      monthlyMaxLossMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']).optional(),
      monthlyMaxLossValue: z.number().positive('Monthly max loss must be positive').nullable().optional(),
      monthlyMaxLossAmount: z.number().positive('Monthly max loss must be positive').nullable(),
      costs: z.object({
        brokeragePerOrder: z.number().min(0).max(5000),
        taxesAndChargesPct: z.number().min(0).max(5),
        slippagePct: z.number().min(0).max(10),
        includeCostsInRisk: z.boolean(),
      }),
      session: z.object({
        timezone: z.literal('Asia/Kolkata'),
        startTime: z.string().regex(hhmmRegex, 'Use HH:mm 24-hour format'),
        endTime: z.string().regex(hhmmRegex, 'Use HH:mm 24-hour format'),
        enforceSessionWindow: z.boolean(),
        resetTimeIST: z.string().regex(hhmmRegex, 'Use HH:mm 24-hour format'),
      }),
    }),
    primaryReserve: z.object({
      enabled: z.boolean(),
      reservedPctOfDailyBudget: z.number().min(0).max(100),
      exploratoryPctOfDailyBudget: z.number().min(0).max(100),
      unallocatedBufferPct: z.number().min(0).max(100),
      protectPrimaryReserve: z.boolean(),
      postLossBehavior: z.enum(['KEEP_LOCKED_RESERVE', 'SCALE_DOWN_PROPORTIONALLY']),
      resetOnSessionStart: z.boolean(),
    }),
    counterDirectionalGuard: z.object({
      enabled: z.boolean(),
      allowCounterDirectional: z.boolean(),
      allowExperimental: z.boolean(),
      maxRiskPerCounterTradeMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']),
      maxRiskPerCounterTradeValue: z.number().positive().nullable(),
      maxCounterTradesPerDay: z.number().int().min(0).max(50).nullable(),
      counterRiskBudgetMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE_OF_DAILY']),
      counterRiskBudgetValue: z.number().nonnegative().nullable(),
      cooldownMinutesAfterLoss: z.number().int().min(0).max(480).nullable(),
      consecutiveLossThreshold: z.number().int().min(1).max(20).nullable(),
      consecutiveLossAction: z.enum(['NONE', 'WARN', 'BLOCK_COUNTER_ONLY', 'LOCK_SESSION']),
      blockCounterIfPrimaryReserveUntouched: z.boolean(),
      enforcementMode: z.enum(['BLOCK', 'WARN']),
    }),
    tradingModes: z.object({
      allowedMode: z.enum(['OPTIONS_BUYING', 'DEFINED_RISK_SELLING', 'BOTH']),
      allowNakedShortOptions: z.literal(false),
      spreadTemplates: z.array(spreadTemplateSchema).max(10),
    }),
    profitProtection: z.object({
      enabled: z.boolean(),
      pnlMethodology: z.enum(['NET_AFTER_COSTS', 'GROSS']),
      activationThresholdMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']),
      activationThresholdValue: z.number().positive().nullable(),
      peakProfitLockPct: z.number().min(0).max(100).nullable(),
      fixedProfitFloor: z.number().nonnegative().nullable(),
      trailingDrawdownMode: z.enum(['FIXED_AMOUNT', 'PERCENTAGE']),
      trailingDrawdownValue: z.number().positive().nullable(),
      stepwiseLocks: z
        .array(
          z.object({
            triggerProfitAmount: z.number().positive(),
            lockedFloorAmount: z.number().nonnegative(),
          })
        )
        .max(10),
    }),
    strategyRules: z.object({
      preferredSetups: z.array(z.string().trim().min(1).max(80)).max(20),
      entryChecklist: z.array(z.string().trim().min(1).max(200)).max(20),
      exitRules: z.array(z.string().trim().min(1).max(200)).max(20),
      maxSlippageTolerancePct: z.number().min(0).max(25).nullable(),
      allowAveragingDown: z.boolean(),
    }),
  })
  .superRefine((cfg, ctx) => {
    const cr = cfg.capitalRisk;
    if (cr.riskPerTradeMode === 'PERCENTAGE' && cr.riskPerTradeValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capitalRisk', 'riskPerTradeValue'],
        message: 'Risk per trade percentage cannot exceed 100%',
      });
    }
    if (cr.dailyMaxLossMode === 'PERCENTAGE' && cr.dailyMaxLossValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capitalRisk', 'dailyMaxLossValue'],
        message: 'Daily max loss percentage cannot exceed 100%',
      });
    }
    if (cr.maxTotalOpenRiskMode === 'PERCENTAGE' && cr.maxTotalOpenRiskValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capitalRisk', 'maxTotalOpenRiskValue'],
        message: 'Max total open risk percentage cannot exceed 100%',
      });
    }
    if (
      cr.weeklyMaxLossMode === 'PERCENTAGE' &&
      cr.weeklyMaxLossValue !== null &&
      cr.weeklyMaxLossValue !== undefined &&
      cr.weeklyMaxLossValue > 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capitalRisk', 'weeklyMaxLossValue'],
        message: 'Weekly max loss percentage cannot exceed 100%',
      });
    }
    if (
      cr.monthlyMaxLossMode === 'PERCENTAGE' &&
      cr.monthlyMaxLossValue !== null &&
      cr.monthlyMaxLossValue !== undefined &&
      cr.monthlyMaxLossValue > 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capitalRisk', 'monthlyMaxLossValue'],
        message: 'Monthly max loss percentage cannot exceed 100%',
      });
    }

    if (cr.session.startTime >= cr.session.endTime) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capitalRisk', 'session', 'endTime'],
        message: 'Session end time must be after start time.',
      });
    }

    const pr = cfg.primaryReserve;
    if (pr.enabled) {
      const totalPct =
        pr.reservedPctOfDailyBudget + pr.exploratoryPctOfDailyBudget + pr.unallocatedBufferPct;
      if (totalPct > 100.0001) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['primaryReserve', 'reservedPctOfDailyBudget'],
          message:
            'Primary reserve + exploratory budget + unallocated buffer cannot exceed 100% of daily budget.',
        });
      }
      if (pr.reservedPctOfDailyBudget <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['primaryReserve', 'reservedPctOfDailyBudget'],
          message: 'Primary reserve % must be greater than 0 when reserve protection is enabled.',
        });
      }
    }

    const cd = cfg.counterDirectionalGuard;
    if (
      cd.enabled &&
      cd.maxRiskPerCounterTradeMode === 'PERCENTAGE' &&
      cd.maxRiskPerCounterTradeValue !== null &&
      cd.maxRiskPerCounterTradeValue > 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['counterDirectionalGuard', 'maxRiskPerCounterTradeValue'],
        message: 'Counter-directional risk percentage cannot exceed 100%.',
      });
    }
    if (
      cd.enabled &&
      cd.counterRiskBudgetMode === 'PERCENTAGE_OF_DAILY' &&
      cd.counterRiskBudgetValue !== null &&
      cd.counterRiskBudgetValue > 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['counterDirectionalGuard', 'counterRiskBudgetValue'],
        message: 'Counter-directional budget % of daily cannot exceed 100%.',
      });
    }

    const pp = cfg.profitProtection;
    if (pp.enabled) {
      if (pp.activationThresholdValue === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['profitProtection', 'activationThresholdValue'],
          message: 'Activation threshold is required when Profit Protection is enabled.',
        });
      }
      const activationAmount =
        pp.activationThresholdValue !== null
          ? pp.activationThresholdMode === 'PERCENTAGE'
            ? (cr.tradingCapital * pp.activationThresholdValue) / 100
            : pp.activationThresholdValue
          : null;

      if (
        activationAmount !== null &&
        pp.fixedProfitFloor !== null &&
        pp.fixedProfitFloor > activationAmount
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['profitProtection', 'fixedProfitFloor'],
          message: 'Fixed profit floor cannot exceed activation threshold.',
        });
      }

      for (const step of pp.stepwiseLocks) {
        if (step.lockedFloorAmount > step.triggerProfitAmount) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['profitProtection', 'stepwiseLocks'],
            message: 'Stepwise locked floor cannot exceed its trigger profit amount.',
          });
        }
      }
    }
  });

export const tradingPlanSchema = z.object({
  riskProfileId: z.string().uuid().nullable().optional(),
  planDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  title: z.string().trim().min(2).max(160),
  planType: z.enum(['DAILY', 'TEMPLATE', 'SWING']).default('DAILY'),
  marketBias: z.enum(['BULLISH', 'BEARISH', 'NEUTRAL', 'VOLATILE']).default('NEUTRAL'),
  instruments: z.array(z.string().trim().min(1).max(64)).max(20).default([]),
  rules: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  notes: z.string().max(5000).default(''),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).default('DRAFT'),
  isActive: z.boolean().default(false),
  config: tradingPlanConfigSchema.nullable().optional(),
});

export const spreadLegSchema = z.object({
  symbol: z.string().trim().min(2).max(64),
  optionType: z.enum(['CE', 'PE']),
  side: z.enum(['BUY', 'SELL']),
  strikePrice: z.number().positive(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  price: z.number().positive(),
  quantity: z.number().int().positive(),
  lotSize: z.number().int().positive(),
});

export const paperOrderSchema = z
  .object({
    tradingMode: z.enum(['PAPER', 'LIVE']).default('PAPER'),
    tradingPlanId: z.string().uuid().nullable().optional(),
    adaptiveRecommendationId: z.string().uuid().nullable().optional(),
    tradeClassification: z
      .enum(['PRIMARY_SETUP', 'COUNTER_DIRECTIONAL', 'EXPERIMENTAL'])
      .default('PRIMARY_SETUP'),
    strategyType: z
      .enum([
        'OPTIONS_BUYING',
        'BULL_CALL_SPREAD',
        'BEAR_CALL_SPREAD',
        'BULL_PUT_SPREAD',
        'BEAR_PUT_SPREAD',
        'FUTURES',
        'EQUITY',
      ])
      .default('OPTIONS_BUYING'),
    exchange: z.enum(['NSE_FO', 'BSE_FO', 'NSE_EQ', 'MCX_FO']).default('NSE_FO'),
    symbol: z.string().trim().min(2).max(64),
    instrumentType: z.enum(['CE', 'PE', 'FUT', 'EQ']).default('CE'),
    strikePrice: z.number().nonnegative().nullable().optional(),
    expiryDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    side: z.enum(['BUY', 'SELL']),
    orderType: z.enum(['MARKET', 'LIMIT', 'SL', 'SL_M']).default('MARKET'),
    quantity: z.number().int().positive(),
    lotSize: z.number().int().positive().default(1),
    executionPrice: z.number().positive('Execution price must be greater than zero'),
    stopLossPrice: z.number().positive().nullable().optional(),
    targetPrice: z.number().positive().nullable().optional(),
    spreadLegs: z.array(spreadLegSchema).length(2).optional(),
  })
  .superRefine((order, ctx) => {
    if (order.quantity % order.lotSize !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['quantity'],
        message: 'Order quantity must be an exact multiple of lot size.',
      });
    }
  });

export const markPositionSchema = z.object({
  lastPrice: z.number().positive('LTP must be positive'),
  stopLossPrice: z.number().positive().nullable().optional(),
  targetPrice: z.number().positive().nullable().optional(),
});

export const closePositionSchema = z.object({
  exitPrice: z.number().positive('Exit price must be positive'),
});

export const journalEntrySchema = z.object({
  paperOrderId: z.string().uuid().nullable().optional(),
  paperPositionId: z.string().uuid().nullable().optional(),
  setupId: z.string().uuid().nullable().optional(),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  title: z.string().trim().min(2).max(160).nullable().optional(),
  setupTag: z.string().trim().max(64).nullable().optional(),
  emotionTag: z.string().trim().max(64).nullable().optional(),
  ruleAdherence: z.enum(['FOLLOWED', 'MINOR_DEVIATION', 'BROKEN']).default('FOLLOWED'),
  pnlSnapshot: z.number().nullable().optional(),
  marketContext: z.string().max(500).nullable().optional(),
  userReasoning: z.string().max(5000).nullable().optional(),
  plannedEntry: z.number().positive().nullable().optional(),
  plannedSl: z.number().positive().nullable().optional(),
  plannedTarget: z.number().positive().nullable().optional(),
  whatWentRight: z.string().max(3000).nullable().optional(),
  whatWentWrong: z.string().max(3000).nullable().optional(),
  lessonsLearned: z.string().max(3000).nullable().optional(),
  linkedRuleIds: z.array(z.string().uuid()).max(20).optional(),
  linkedHypothesisIds: z.array(z.string().uuid()).max(20).optional(),
  behaviorTags: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
  notes: z.string().trim().min(2, 'Journal notes are required').max(10000),
});

export const tradeScreenshotSchema = z.object({
  journalEntryId: z.string().uuid().nullable().optional(),
  paperPositionId: z.string().uuid().nullable().optional(),
  category: z.enum(['BEFORE_ENTRY', 'ENTRY', 'DURING_TRADE', 'EXIT', 'POST_TRADE']),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  imageDataUrl: z
    .string()
    .min(30)
    .max(2_800_000, 'Screenshot size must be under ~2MB')
    .refine((v) => v.startsWith('data:image/'), 'Must be a valid image data URL'),
  caption: z.string().trim().max(255).nullable().optional(),
});

export const tradingRuleSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(5000),
  category: z.enum([
    'ENTRY',
    'EXIT',
    'RISK',
    'SETUP',
    'MARKET_CONDITION',
    'BEHAVIOURAL',
    'COUNTER_DIRECTIONAL',
    'PROFIT_PROTECTION',
  ]),
  conditions: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  setupId: z.string().uuid().nullable().optional(),
  strategyType: z
    .enum([
      'OPTIONS_BUYING',
      'BULL_CALL_SPREAD',
      'BEAR_CALL_SPREAD',
      'BULL_PUT_SPREAD',
      'BEAR_PUT_SPREAD',
      'FUTURES',
      'EQUITY',
    ])
    .nullable()
    .optional(),
  isActive: z.boolean().default(true),
});

export const tradingSetupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(2).max(4000),
  direction: z.enum(['BULLISH', 'BEARISH', 'NEUTRAL', 'VOLATILE']).default('NEUTRAL'),
  entryConditions: z.string().max(4000).default(''),
  confirmationConditions: z.string().max(4000).default(''),
  invalidations: z.string().max(4000).default(''),
  stopLossMethodology: z.string().max(255).default(''),
  targetMethodology: z.string().max(255).default(''),
  preferredMarketConditions: z.string().max(255).default(''),
  avoidConditions: z.string().max(255).default(''),
  associatedStrategies: z
    .array(
      z.enum([
        'OPTIONS_BUYING',
        'BULL_CALL_SPREAD',
        'BEAR_CALL_SPREAD',
        'BULL_PUT_SPREAD',
        'BEAR_PUT_SPREAD',
        'FUTURES',
        'EQUITY',
      ])
    )
    .max(10)
    .default([]),
  associatedRuleIds: z.array(z.string().uuid()).max(20).default([]),
  referenceImages: z.array(z.string().max(2_800_000)).max(4).default([]),
  notes: z.string().max(4000).default(''),
});

export const dnaLearningItemSchema = z.object({
  learningCategory: z.enum([
    'STATISTICAL_OBSERVATION',
    'UNVERIFIED_HYPOTHESIS',
    'COMMON_MISTAKE',
    'SUCCESSFUL_PATTERN',
    'EXPERIMENT',
  ]),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(5000),
  status: z.enum(['ACTIVE', 'TESTING', 'PROMOTED_TO_RULE', 'ARCHIVED']).default('ACTIVE'),
  supportingTradeIds: z.array(z.string().uuid()).max(100).default([]),
  metrics: z.record(z.unknown()).default({}),
  sampleSize: z.number().int().min(0).default(0),
  confidenceLabel: z.string().max(40).nullable().optional(),
  userCorrected: z.boolean().default(false),
});

export const aiCoachRequestSchema = z.object({
  providerConfigId: z.string().uuid().optional(),
  analysisType: z.enum([
    'TRADE_COACH',
    'DAILY_REVIEW',
    'WEEKLY_REVIEW',
    'BEHAVIOURAL_ANALYSIS',
    'PATTERN_DISCOVERY',
  ]),
  tradeId: z.string().uuid().optional(),
  reviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  weekStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  includeScreenshots: z.boolean().default(true),
  userNotes: z.string().max(2000).optional(),
});

export const feedbackResponseSchema = z.object({
  decisionStatus: z.enum(['PENDING', 'ACCEPTED', 'REJECTED', 'MODIFIED']),
  userResponse: z.string().max(4000).nullable().optional(),
  linkedRuleIds: z.array(z.string().uuid()).max(20).optional(),
  linkedLearningIds: z.array(z.string().uuid()).max(20).optional(),
});

export const patternUpdateSchema = z.object({
  status: z.enum(['UNVERIFIED', 'TESTING', 'APPROVED', 'REJECTED']),
  userNotes: z.string().max(2000).nullable().optional(),
});

export const adaptiveRiskSettingsSchema = z.object({
  riskMode: z.enum(['CONSERVATIVE', 'BALANCED', 'AGGRESSIVE', 'CUSTOM']).default('BALANCED'),
  minReliableSampleSize: z.number().int().min(5).max(500).default(20),
  minRequiredRrDefault: z.number().min(0.5).max(20).default(1.5),
  customRiskMultiplier: z.number().min(0.1).max(1.5).default(1.0),
  reduceSizeDrawdownPct: z.number().min(0.5).max(100).default(50),
  scalingRules: z
    .object({
      conservativeMultiplier: z.number().min(0.1).max(1).default(0.5),
      balancedMultiplier: z.number().min(0.2).max(1).default(0.85),
      aggressiveMaxMultiplier: z.number().min(0.5).max(1).default(1.0),
      streakPenaltyPerLossPct: z.number().min(0).max(50).default(15),
      lowSampleCapMultiplier: z.number().min(0.1).max(1).default(0.65),
      negativeExpectancyCapMultiplier: z.number().min(0.1).max(1).default(0.5),
    })
    .default({
      conservativeMultiplier: 0.5,
      balancedMultiplier: 0.85,
      aggressiveMaxMultiplier: 1.0,
      streakPenaltyPerLossPct: 15,
      lowSampleCapMultiplier: 0.65,
      negativeExpectancyCapMultiplier: 0.5,
    }),
});

export const adaptiveEvaluateSchema = z
  .object({
    tradingMode: z.enum(['PAPER', 'LIVE']).default('PAPER'),
    tradingPlanId: z.string().uuid().nullable().optional(),
    tradeClassification: z
      .enum(['PRIMARY_SETUP', 'COUNTER_DIRECTIONAL', 'EXPERIMENTAL'])
      .default('PRIMARY_SETUP'),
    strategyType: z
      .enum([
        'OPTIONS_BUYING',
        'BULL_CALL_SPREAD',
        'BEAR_CALL_SPREAD',
        'BULL_PUT_SPREAD',
        'BEAR_PUT_SPREAD',
        'FUTURES',
        'EQUITY',
      ])
      .default('OPTIONS_BUYING'),
    exchange: z.enum(['NSE_FO', 'BSE_FO', 'NSE_EQ', 'MCX_FO']).default('NSE_FO'),
    symbol: z.string().trim().min(2).max(64),
    instrumentType: z.enum(['CE', 'PE', 'FUT', 'EQ']).default('CE'),
    side: z.enum(['BUY', 'SELL']),
    quantity: z.number().int().positive(),
    lotSize: z.number().int().positive().default(1),
    entryPrice: z.number().positive(),
    stopLossPrice: z.number().positive().nullable().optional(),
    targetPrice: z.number().positive().nullable().optional(),
    setupTag: z.string().trim().max(64).nullable().optional(),
    spreadLegs: z.array(spreadLegSchema).length(2).optional(),
    riskModeOverride: z.enum(['CONSERVATIVE', 'BALANCED', 'AGGRESSIVE', 'CUSTOM']).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.quantity % val.lotSize !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['quantity'],
        message: 'Quantity must be an exact multiple of lot size.',
      });
    }
  });
