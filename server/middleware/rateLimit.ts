import type { Request } from 'express';
import {
  IN_FLIGHT_STALE_MS,
  RATE_LIMIT_INTERVAL_MS,
  RATE_LIMIT_MAX_ENTRIES,
  RATE_LIMIT_STALE_MS,
  UID_DAILY_AI_BUDGET,
  UID_HOURLY_AI_BUDGET,
} from '../config/constants.ts';
import type { AuthenticatedRequest } from './auth.ts';

interface PacingBucket {
  lastRequestAt: number;
  inFlight: boolean;
  inFlightStartedAt: number;
}

interface UsageWindowBucket {
  timestamps: number[];
  lastSeenAt: number;
}

export interface UsageSnapshot {
  hourlyUsed: number;
  hourlyLimit: number;
  dailyUsed: number;
  dailyLimit: number;
  pacingSeconds: number;
}

export type QuotaReservationResult =
  | {
      ok: true;
      usage: UsageSnapshot;
      release: () => void;
      refundPrecheckFailure: () => void;
    }
  | {
      ok: false;
      status: 429;
      retryAfterSec: number;
      error: string;
      usage: UsageSnapshot;
    };

const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const uidPacingStore = new Map<string, PacingBucket>();
const ipPacingStore = new Map<string, PacingBucket>();
const uidUsageStore = new Map<string, UsageWindowBucket>();

export function getClientIp(req: Request): string {
  const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
  const normalized = rawIp.replace(/^::ffff:/, '');
  return normalized === '::1' ? '127.0.0.1' : normalized;
}

function prunePacingMap(store: Map<string, PacingBucket>, now: number): void {
  if (store.size < RATE_LIMIT_MAX_ENTRIES) return;
  for (const [key, entry] of store.entries()) {
    if (!entry.inFlight && now - entry.lastRequestAt > RATE_LIMIT_STALE_MS) {
      store.delete(key);
    }
  }
  while (store.size >= RATE_LIMIT_MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

function pruneUsageMap(now: number): void {
  if (uidUsageStore.size < RATE_LIMIT_MAX_ENTRIES) return;
  for (const [uid, entry] of uidUsageStore.entries()) {
    if (now - entry.lastSeenAt > ONE_DAY_MS) {
      uidUsageStore.delete(uid);
    }
  }
  while (uidUsageStore.size >= RATE_LIMIT_MAX_ENTRIES) {
    const oldestKey = uidUsageStore.keys().next().value;
    if (!oldestKey) break;
    uidUsageStore.delete(oldestKey);
  }
}

function getOrPruneUidUsage(uid: string, now: number): UsageWindowBucket {
  let entry = uidUsageStore.get(uid);
  if (!entry) {
    entry = { timestamps: [], lastSeenAt: now };
    uidUsageStore.set(uid, entry);
    return entry;
  }
  entry.timestamps = entry.timestamps.filter((ts) => now - ts < ONE_DAY_MS);
  entry.lastSeenAt = now;
  return entry;
}

function computeUsageSnapshot(timestamps: number[], now: number): UsageSnapshot {
  const hourlyUsed = timestamps.filter((ts) => now - ts < ONE_HOUR_MS).length;
  const dailyUsed = timestamps.length;
  return {
    hourlyUsed,
    hourlyLimit: UID_HOURLY_AI_BUDGET,
    dailyUsed,
    dailyLimit: UID_DAILY_AI_BUDGET,
    pacingSeconds: Math.ceil(RATE_LIMIT_INTERVAL_MS / 1000),
  };
}

export function getUidUsageSnapshot(uid: string): UsageSnapshot {
  const now = Date.now();
  const entry = getOrPruneUidUsage(uid, now);
  return computeUsageSnapshot(entry.timestamps, now);
}

function isBucketBusyOrCooling(bucket: PacingBucket | undefined, now: number): number {
  if (!bucket) return 0;
  if (bucket.inFlight && now - bucket.inFlightStartedAt < IN_FLIGHT_STALE_MS) {
    return Math.ceil(RATE_LIMIT_INTERVAL_MS / 1000);
  }
  const elapsed = now - bucket.lastRequestAt;
  if (elapsed < RATE_LIMIT_INTERVAL_MS) {
    return Math.max(1, Math.ceil((RATE_LIMIT_INTERVAL_MS - elapsed) / 1000));
  }
  return 0;
}

/**
 * Synchronously checks and atomically reserves BOTH UID and IP pacing slots
 * plus the UID's hourly/daily free-tier AI budget before an upstream Gemini call.
 *
 * Because this runs without any intermediate `await`, simultaneous requests
 * cannot race past the check.
 */
export function reserveUpstreamQuota(req: Request): QuotaReservationResult {
  const authReq = req as AuthenticatedRequest;
  const uid = authReq.uid || 'anonymous';
  const ip = getClientIp(req);
  const now = Date.now();

  prunePacingMap(uidPacingStore, now);
  prunePacingMap(ipPacingStore, now);
  pruneUsageMap(now);

  const uidBucket = uidPacingStore.get(uid);
  const ipBucket = ipPacingStore.get(ip);
  const usageBucket = getOrPruneUidUsage(uid, now);
  const currentUsage = computeUsageSnapshot(usageBucket.timestamps, now);

  const uidWait = isBucketBusyOrCooling(uidBucket, now);
  const ipWait = isBucketBusyOrCooling(ipBucket, now);
  const waitSec = Math.max(uidWait, ipWait);

  if (waitSec > 0) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: waitSec,
      error: `Requests are pacing to keep Prompt Master free and responsive. Please wait ${waitSec} second${waitSec === 1 ? '' : 's'} before trying again.`,
      usage: currentUsage,
    };
  }

  if (currentUsage.hourlyUsed >= UID_HOURLY_AI_BUDGET) {
    const oldestInHour = usageBucket.timestamps.find((ts) => now - ts < ONE_HOUR_MS);
    const retryAfterSec = oldestInHour
      ? Math.max(60, Math.ceil((oldestInHour + ONE_HOUR_MS - now) / 1000))
      : 300;
    return {
      ok: false,
      status: 429,
      retryAfterSec,
      error: `You have reached the free-tier hourly limit of ${UID_HOURLY_AI_BUDGET} AI requests. Cached results and offline tools remain available while your hourly allowance resets.`,
      usage: currentUsage,
    };
  }

  if (currentUsage.dailyUsed >= UID_DAILY_AI_BUDGET) {
    const oldestInDay = usageBucket.timestamps[0];
    const retryAfterSec = oldestInDay
      ? Math.max(60, Math.ceil((oldestInDay + ONE_DAY_MS - now) / 1000))
      : 3600;
    return {
      ok: false,
      status: 429,
      retryAfterSec,
      error: `You have reached the free-tier daily limit of ${UID_DAILY_AI_BUDGET} AI requests. Cached results and offline tools remain available until your rolling 24-hour allowance refreshes.`,
      usage: currentUsage,
    };
  }

  // Atomic synchronous reservation across UID, IP, and budget windows
  const nextUidBucket: PacingBucket = {
    lastRequestAt: now,
    inFlight: true,
    inFlightStartedAt: now,
  };
  const nextIpBucket: PacingBucket = {
    lastRequestAt: now,
    inFlight: true,
    inFlightStartedAt: now,
  };
  uidPacingStore.set(uid, nextUidBucket);
  ipPacingStore.set(ip, nextIpBucket);
  usageBucket.timestamps.push(now);
  usageBucket.lastSeenAt = now;

  let released = false;
  let refunded = false;

  const release = () => {
    if (released) return;
    released = true;
    nextUidBucket.inFlight = false;
    nextIpBucket.inFlight = false;
  };

  const refundPrecheckFailure = () => {
    if (refunded) return;
    refunded = true;
    const idx = usageBucket.timestamps.lastIndexOf(now);
    if (idx !== -1) {
      usageBucket.timestamps.splice(idx, 1);
    }
    release();
  };

  return {
    ok: true,
    usage: computeUsageSnapshot(usageBucket.timestamps, now),
    release,
    refundPrecheckFailure,
  };
}
