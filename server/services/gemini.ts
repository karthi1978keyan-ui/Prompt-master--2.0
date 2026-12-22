import { GoogleGenAI } from '@google/genai';
import { SERVER_CACHE_MAX, SERVER_CACHE_TTL_MS } from '../config/constants.ts';
import { ValidationError } from '../middleware/validate.ts';

const serverResponseCache = new Map<string, { value: unknown; savedAt: number }>();

/**
 * Builds a deterministic cache key ALWAYS scoped by authenticated Firebase UID
 * so cached responses never cross account boundaries.
 */
export function makeServerCacheKey(route: string, uid: string, body: unknown): string {
  const normalized = JSON.stringify(body, (_k, v) =>
    typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : v
  );
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${uid}:${route}:${(hash >>> 0).toString(36)}:${normalized.length}`;
}

export function getServerCache<T>(key: string): T | null {
  const hit = serverResponseCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.savedAt > SERVER_CACHE_TTL_MS) {
    serverResponseCache.delete(key);
    return null;
  }
  return hit.value as T;
}

export function setServerCache(key: string, value: unknown): void {
  if (serverResponseCache.size >= SERVER_CACHE_MAX) {
    const firstKey = serverResponseCache.keys().next().value;
    if (firstKey) serverResponseCache.delete(firstKey);
  }
  serverResponseCache.set(key, { value, savedAt: Date.now() });
}

export function clearServerCacheForTests(): void {
  serverResponseCache.clear();
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('DEADLINE_EXCEEDED') ||
        msg.includes('ECONNRESET');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function classifyErrorForLog(raw: string): string {
  if (raw.includes('GEMINI_API_KEY')) return 'MISSING_API_KEY';
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'UPSTREAM_AUTH_ERROR';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return 'UPSTREAM_QUOTA_PACING';
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503') || raw.includes('high demand')) {
    return 'UPSTREAM_HIGH_DEMAND';
  }
  if (raw.includes('Invalid JSON')) return 'INVALID_MODEL_JSON';
  return 'UPSTREAM_REQUEST_FAILED';
}

export function formatApiError(err: unknown): {
  status: number;
  message: string;
  retryAfterSec?: number;
} {
  if (err instanceof ValidationError) {
    return { status: 400, message: err.message };
  }

  const raw = err instanceof Error ? err.message : 'Unexpected server error.';
  // Log only safe classification codes, never API keys, tokens, prompts, or user content
  console.error('[Gemini API Error]', classifyErrorForLog(raw));

  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 500, message: raw };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected or lacks permission. Please verify your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      retryAfterSec: 15,
      message:
        'Gemini free-tier capacity is pacing for a moment. Please pause about 15 seconds before trying again.',
    };
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503') || raw.includes('high demand')) {
    return {
      status: 503,
      message:
        'Gemini is temporarily experiencing high demand on the free tier. Please wait a few seconds and try again.',
    };
  }
  return {
    status: 500,
    message:
      'We could not complete that AI request right now. Please pause a few seconds and try again.',
  };
}

export function parseJsonSafe<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('Invalid JSON returned by model');
  }
}

export function clampScore(val: number): number {
  if (Number.isNaN(val)) return 0;
  const normalized = val > 10 && val <= 100 ? val / 10 : val;
  return Math.round(Math.min(10, Math.max(0, normalized)) * 10) / 10;
}
