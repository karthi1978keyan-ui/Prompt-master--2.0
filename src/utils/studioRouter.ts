import { getStudioRoutePath, isValidStudioId } from '../studios/registry';
import type { StudioId } from '../types/studio';

export type ResolvedStudioRoute =
  | { kind: 'studio'; studioId: StudioId }
  | { kind: 'not-found'; pathname: string };

function normalizePathname(rawPathname: string): string {
  const trimmed = rawPathname.trim();
  if (!trimmed || trimmed === '/') return '/';
  const collapsed = trimmed.replace(/\/+$/, '');
  return collapsed || '/';
}

function readLegacyStudioHash(rawHash: string): StudioId | null {
  if (!rawHash) return null;
  const match = /studio=([a-z-]+)/i.exec(rawHash);
  if (match?.[1]) {
    const candidate = match[1].toLowerCase();
    if (isValidStudioId(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Resolves pathname + hash into either a specific studio workspace or an explicit not-found route.
 * Unfinished studios always resolve to their own route and NEVER redirect back to Prompt Lab.
 */
export function resolveStudioRoute(
  rawPathname: string,
  rawHash = ''
): ResolvedStudioRoute {
  const pathname = normalizePathname(rawPathname);
  const lower = pathname.toLowerCase();

  // Root entry defaults to Prompt Lab unless a valid legacy #studio=<id> hash is present
  if (lower === '/' || lower === '/index.html' || lower === '/studios') {
    const hashStudio = readLegacyStudioHash(rawHash);
    if (hashStudio) {
      return { kind: 'studio', studioId: hashStudio };
    }
    return { kind: 'studio', studioId: 'prompt-lab' };
  }

  // Canonical paths: /studios/<studioId>
  if (lower.startsWith('/studios/')) {
    const slug = lower.slice('/studios/'.length);
    if (slug && !slug.includes('/') && isValidStudioId(slug)) {
      return { kind: 'studio', studioId: slug };
    }
    return { kind: 'not-found', pathname };
  }

  // Direct short paths: /<studioId> (e.g. /coding, /chat, /writing)
  const directSlug = lower.slice(1);
  if (directSlug && !directSlug.includes('/') && isValidStudioId(directSlug)) {
    return { kind: 'studio', studioId: directSlug };
  }

  return { kind: 'not-found', pathname };
}

export function getCanonicalPathForStudio(studioId: StudioId): string {
  return getStudioRoutePath(studioId);
}
