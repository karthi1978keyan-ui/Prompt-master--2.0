function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const MODEL_NAME = 'gemini-4-hydrogen';
export const PORT = parsePositiveInt(process.env.PORT, 3000);

/**
 * In-memory rate limiting & per-UID budget configuration.
 *
 * Deployment Limitations (Single-Instance Free Tier):
 * 1. State resets whenever the Node.js process restarts or redeploys.
 * 2. Not shared across horizontally scaled instances (Cloud Run >1 instance
 *    would require a shared store such as Redis/Memorystore or Cloud Armor).
 * 3. IP limiting relies on Express `trust proxy` (1 hop); users behind shared
 *    corporate/mobile NAT may share an IP bucket.
 */
export const RATE_LIMIT_INTERVAL_MS = 12_000;
export const RATE_LIMIT_MAX_ENTRIES = 5_000;
export const RATE_LIMIT_STALE_MS = 60 * 60 * 1000;
export const IN_FLIGHT_STALE_MS = 120_000;

export const UID_HOURLY_AI_BUDGET = parsePositiveInt(
  process.env.UID_HOURLY_AI_BUDGET,
  30
);
export const UID_DAILY_AI_BUDGET = parsePositiveInt(
  process.env.UID_DAILY_AI_BUDGET,
  100
);

export const SERVER_CACHE_TTL_MS = 15 * 60 * 1000;
export const SERVER_CACHE_MAX = 150;

export const INPUT_LIMITS = {
  shortField: 200,
  mediumField: 4000,
  improvementGoal: 500,
  prompt: 12000,
  chatMessage: 2000,
  chatHistoryMaxItems: 20,
  chatTurnText: 4000,
  variablesMaxCount: 25,
  variableName: 80,
  variableValue: 2000,
  studioChatMessage: 4000,
  studioChatSystemHint: 800,
  writingTopic: 4000,
  writingSourceText: 15000,
  writingInstructions: 1500,
  codingPrompt: 4000,
  codingSourceCode: 18000,
  codingErrorMessage: 4000,
  codingInstructions: 1500,
  learningTopic: 1000,
  learningNotes: 16000,
  learningGoal: 1000,
  learningQuestion: 2500,
} as const;
