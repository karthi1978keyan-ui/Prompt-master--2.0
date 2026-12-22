const LEGACY_CACHE_STORAGE_KEY = 'prompt_master_2_ai_cache_v1';
const CACHE_KEY_PREFIX = 'prompt_master_3_ai_cache_';
const MAX_CACHE_ENTRIES = 40;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface CacheEntry<T> {
  key: string;
  value: T;
  savedAt: number;
  lastAccessedAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
let activeScopeUid: string | null = null;
let storageLoaded = false;

function getStorageKeyForUid(uid: string): string {
  return `${CACHE_KEY_PREFIX}${uid}_v1`;
}

/**
 * Removes legacy unscoped AI cache entries so previous sessions cannot cross user boundaries.
 */
export function purgeLegacyUnscopedAiCache(): void {
  try {
    localStorage.removeItem(LEGACY_CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage errors silently
  }
}

export function clearAiCacheForUid(uid: string | null | undefined): void {
  const normalizedUid = uid && uid.trim() ? uid.trim() : null;
  if (!normalizedUid) return;
  if (activeScopeUid === normalizedUid) {
    memoryCache.clear();
    storageLoaded = false;
  }
  try {
    localStorage.removeItem(getStorageKeyForUid(normalizedUid));
  } catch {
    // Ignore storage errors silently
  }
}

/**
 * Sets the active Firebase UID namespace for AI result caching.
 * Switching accounts or signing out clears the in-memory cache and removes the
 * outgoing account's persisted AI cache so no sensitive AI outputs stay behind
 * or cross account boundaries.
 */
export function setAiCacheOwner(uid: string | null): void {
  const normalizedUid = uid && uid.trim() ? uid.trim() : null;
  if (normalizedUid === activeScopeUid) return;

  const previousUid = activeScopeUid;
  memoryCache.clear();
  storageLoaded = false;
  activeScopeUid = normalizedUid;
  if (previousUid) {
    try {
      localStorage.removeItem(getStorageKeyForUid(previousUid));
    } catch {
      // Ignore storage errors silently
    }
  }
  purgeLegacyUnscopedAiCache();
}

export function clearActiveAiCache(): void {
  const uid = activeScopeUid;
  memoryCache.clear();
  storageLoaded = false;
  if (!uid) return;
  try {
    localStorage.removeItem(getStorageKeyForUid(uid));
  } catch {
    // Ignore storage errors silently
  }
}

function normalizeValue(val: unknown): unknown {
  if (typeof val === 'string') {
    return val.trim().replace(/\s+/g, ' ');
  }
  if (Array.isArray(val)) {
    return val.map(normalizeValue);
  }
  if (val && typeof val === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const normalized = normalizeValue((val as Record<string, unknown>)[k]);
      if (normalized !== '' && normalized !== undefined && normalized !== null) {
        sorted[k] = normalized;
      }
    }
    return sorted;
  }
  return val;
}

export function buildNormalizedCacheKey(action: string, payload: unknown): string {
  const ownerScope = activeScopeUid || 'guest';
  const normalized = normalizeValue(payload);
  const serialized = JSON.stringify({ ownerScope, action, payload: normalized });
  let hash = 0x811c9dc5;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${ownerScope}:${action}:${(hash >>> 0).toString(36)}:${serialized.length}`;
}

function hydrateFromStorage(): void {
  if (storageLoaded) return;
  storageLoaded = true;
  if (!activeScopeUid) return;

  try {
    const raw = localStorage.getItem(getStorageKeyForUid(activeScopeUid));
    if (!raw) return;
    const entries = JSON.parse(raw) as CacheEntry<unknown>[];
    if (!Array.isArray(entries)) return;
    const now = Date.now();
    const expectedPrefix = `${activeScopeUid}:`;
    for (const entry of entries) {
      if (
        entry &&
        typeof entry.key === 'string' &&
        entry.key.startsWith(expectedPrefix) &&
        typeof entry.savedAt === 'number' &&
        now - entry.savedAt < CACHE_TTL_MS
      ) {
        memoryCache.set(entry.key, entry);
      }
    }
  } catch {
    // Ignore corrupted storage
  }
}

function persistToStorage(): void {
  if (!activeScopeUid) return;
  try {
    const entries = Array.from(memoryCache.values())
      .sort((a, b) => b.lastAccessedAt - a.lastAccessedAt)
      .slice(0, MAX_CACHE_ENTRIES);
    localStorage.setItem(getStorageKeyForUid(activeScopeUid), JSON.stringify(entries));
  } catch {
    // Ignore storage quota issues
  }
}

export function getCachedAiResult<T>(key: string): T | null {
  // Never serve cached AI payloads when unauthenticated
  if (!activeScopeUid) return null;
  if (!key.startsWith(`${activeScopeUid}:`)) return null;

  hydrateFromStorage();
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt >= CACHE_TTL_MS) {
    memoryCache.delete(key);
    persistToStorage();
    return null;
  }
  entry.lastAccessedAt = Date.now();
  return entry.value as T;
}

export function setCachedAiResult<T>(key: string, value: T): void {
  if (!activeScopeUid) return;
  if (!key.startsWith(`${activeScopeUid}:`)) return;

  hydrateFromStorage();
  const now = Date.now();
  memoryCache.set(key, {
    key,
    value,
    savedAt: now,
    lastAccessedAt: now,
  });

  if (memoryCache.size > MAX_CACHE_ENTRIES) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [k, v] of memoryCache.entries()) {
      if (v.lastAccessedAt < oldestTime) {
        oldestTime = v.lastAccessedAt;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      memoryCache.delete(oldestKey);
    }
  }

  persistToStorage();
}
