import { auth } from '../lib/firebase';
import {
  buildNormalizedCacheKey,
  getCachedAiResult,
  setCachedAiResult,
} from '../utils/aiCache';

export class ApiClientError extends Error {
  status: number;
  retryAfterSec?: number;

  constructor(message: string, status: number, retryAfterSec?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export interface CachedResponseMeta {
  fromCache: boolean;
}

async function getVerifiedTokenOrThrow(): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new ApiClientError(
      'Please sign in with Google or Email to use Gemini AI features. Offline Local Check and your Prompt Library remain available.',
      401
    );
  }

  try {
    return await currentUser.getIdToken();
  } catch {
    throw new ApiClientError(
      'Unable to verify your sign-in session. Please sign in again.',
      401
    );
  }
}

function buildErrorFromResponse(
  res: Response,
  data: Record<string, unknown> | null
): ApiClientError {
  const rawErr = data && typeof data.error === 'string' ? data.error : '';
  const message =
    rawErr ||
    (res.status === 401
      ? 'Please sign in to continue using Gemini AI features.'
      : res.status === 429
      ? 'Requests are pacing for a moment to keep Prompt Master free and available. Please wait briefly before trying again.'
      : 'Unable to complete the AI request right now. Please pause a few seconds and try again.');

  const retryAfterSec =
    data && typeof data.retryAfterSec === 'number' ? data.retryAfterSec : undefined;

  return new ApiClientError(message, res.status, retryAfterSec);
}

export async function getAuthedJson<T>(url: string): Promise<T> {
  const idToken = await getVerifiedTokenOrThrow();
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });

  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    throw buildErrorFromResponse(res, data);
  }
  return (data ?? {}) as T;
}

export async function postAuthedJson<T>(url: string, body: unknown): Promise<T> {
  const idToken = await getVerifiedTokenOrThrow();

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    throw buildErrorFromResponse(res, data);
  }
  return (data ?? {}) as T;
}

export async function postWithLocalCache<T>(
  action: string,
  url: string,
  payload: unknown
): Promise<T & CachedResponseMeta> {
  const cacheKey = buildNormalizedCacheKey(action, payload);
  const cached = getCachedAiResult<T>(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const fresh = await postAuthedJson<T>(url, payload);
  setCachedAiResult(cacheKey, fresh);
  return { ...fresh, fromCache: false };
}
