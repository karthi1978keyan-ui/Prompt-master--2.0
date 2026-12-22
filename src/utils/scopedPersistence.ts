import type { ChatMessage, SavedPrompt } from '../types/prompt';
import type {
  ChatThread,
  CodingSnippetItem,
  CodingWorkspaceDraft,
  LearningTutorMessage,
  LearningWorkspaceDraft,
  SavedLearningItem,
  WritingDraftState,
  WritingSnapshotItem,
} from '../types/studio';

export const LEGACY_PROMPT_LIBRARY_KEY = 'prompt_master_2_library_v1';
export const PROMPT_LIBRARY_PREFIX = 'prompt_master_2_library_';
export const LEGACY_PROMPT_CHAT_KEY = 'prompt_master_2_chat_v1';
export const PROMPT_CHAT_PREFIX = 'prompt_master_3_chat_';
export const CHAT_STUDIO_PREFIX = 'prompt_master_2_chat_studio_';
export const WRITING_DRAFT_PREFIX = 'prompt_master_2_writing_draft_';
export const WRITING_HISTORY_PREFIX = 'prompt_master_2_writing_history_';
export const CODING_DRAFT_PREFIX = 'prompt_master_2_coding_draft_';
export const CODING_SNIPPETS_PREFIX = 'prompt_master_2_coding_snippets_';
export const LEARNING_DRAFT_PREFIX = 'prompt_master_2_learning_draft_';
export const LEARNING_SAVED_PREFIX = 'prompt_master_2_learning_saved_';
export const LEARNING_CHAT_PREFIX = 'prompt_master_2_learning_chat_';
export const PENDING_IDENTITY_SCOPE = '__pending__';

export function getIdentityScope(uid?: string | null): string {
  const trimmed = typeof uid === 'string' ? uid.trim() : '';
  return trimmed || 'guest';
}

export function getPromptLibraryKeyForScope(scope: string): string {
  return `${PROMPT_LIBRARY_PREFIX}${scope}_v1`;
}

export function getPromptChatKeyForUid(uid?: string | null): string | null {
  const trimmed = typeof uid === 'string' ? uid.trim() : '';
  return trimmed ? `${PROMPT_CHAT_PREFIX}${trimmed}_v1` : null;
}

export function getChatStudioKeyForScope(scope: string): string {
  return `${CHAT_STUDIO_PREFIX}${scope}_v1`;
}

export function getWritingDraftKeyForScope(scope: string): string {
  return `${WRITING_DRAFT_PREFIX}${scope}_v1`;
}

export function getWritingHistoryKeyForScope(scope: string): string {
  return `${WRITING_HISTORY_PREFIX}${scope}_v1`;
}

function readJsonFromStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonToStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors silently
  }
}

function removeFromStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors silently
  }
}

function isValidSavedPromptArray(val: unknown): val is SavedPrompt[] {
  return (
    Array.isArray(val) &&
    val.every(
      (item) =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as SavedPrompt).id === 'string' &&
        typeof (item as SavedPrompt).promptText === 'string'
    )
  );
}

/**
 * Loads the Prompt Library strictly scoped to `scope` ('guest' or Firebase UID).
 * If legacy global `prompt_master_2_library_v1` exists, safely migrates its
 * prompts into the active scoped key without overwriting existing scoped prompts
 * and then removes the legacy global key so no private data stays shared.
 */
export function loadScopedPromptLibrary(
  scope: string,
  starterPrompts: SavedPrompt[]
): SavedPrompt[] {
  const scopedKey = getPromptLibraryKeyForScope(scope);
  const existingScopedRaw = readJsonFromStorage<unknown>(scopedKey);
  const hasExistingScoped = isValidSavedPromptArray(existingScopedRaw);
  const existingScoped = hasExistingScoped ? existingScopedRaw : [];

  const legacyRaw = readJsonFromStorage<unknown>(LEGACY_PROMPT_LIBRARY_KEY);
  const hasLegacy = isValidSavedPromptArray(legacyRaw);

  if (hasLegacy) {
    let migrated: SavedPrompt[];
    if (hasExistingScoped) {
      const seenIds = new Set(existingScoped.map((p) => p.id));
      const extras = legacyRaw.filter((p) => !seenIds.has(p.id));
      migrated = [...existingScoped, ...extras];
    } else {
      migrated = legacyRaw;
    }
    writeJsonToStorage(scopedKey, migrated);
    removeFromStorage(LEGACY_PROMPT_LIBRARY_KEY);
    return migrated;
  }

  if (hasExistingScoped) {
    return existingScoped;
  }

  writeJsonToStorage(scopedKey, starterPrompts);
  return starterPrompts;
}

export function saveScopedPromptLibrary(
  scope: string,
  prompts: SavedPrompt[]
): void {
  if (!scope || scope === PENDING_IDENTITY_SCOPE) return;
  writeJsonToStorage(getPromptLibraryKeyForScope(scope), prompts);
}

export function purgeLegacyPromptChatStorage(): void {
  removeFromStorage(LEGACY_PROMPT_CHAT_KEY);
}

export function loadScopedPromptChat(scope: string): ChatMessage[] {
  if (!scope || scope === PENDING_IDENTITY_SCOPE || scope === 'guest') {
    return [];
  }
  const key = getPromptChatKeyForUid(scope);
  if (!key) return [];
  const parsed = readJsonFromStorage<unknown>(key);
  return Array.isArray(parsed) ? (parsed as ChatMessage[]) : [];
}

export function saveScopedPromptChat(
  scope: string,
  messages: ChatMessage[]
): void {
  if (!scope || scope === PENDING_IDENTITY_SCOPE || scope === 'guest') return;
  const key = getPromptChatKeyForUid(scope);
  if (!key) return;
  writeJsonToStorage(key, messages.slice(-24));
}

export function clearScopedPromptChat(scope: string): void {
  if (!scope || scope === PENDING_IDENTITY_SCOPE || scope === 'guest') return;
  const key = getPromptChatKeyForUid(scope);
  if (key) removeFromStorage(key);
}

export interface ScopedChatStudioState {
  ownerScope: string;
  activeThreadId: string;
  threads: ChatThread[];
}

export function loadScopedChatStudioState(
  scope: string,
  createDefaultThread: () => ChatThread
): ScopedChatStudioState {
  const key = getChatStudioKeyForScope(scope);
  const parsed = readJsonFromStorage<Partial<ScopedChatStudioState>>(key);
  if (parsed && Array.isArray(parsed.threads) && parsed.threads.length > 0) {
    const validThreads = parsed.threads.filter(
      (t): t is ChatThread =>
        Boolean(t && typeof t.id === 'string' && Array.isArray(t.messages))
    );
    if (validThreads.length > 0) {
      const activeExists = validThreads.some(
        (t) => t.id === parsed.activeThreadId
      );
      return {
        ownerScope: scope,
        activeThreadId: activeExists
          ? (parsed.activeThreadId as string)
          : validThreads[0].id,
        threads: validThreads,
      };
    }
  }
  const initial = createDefaultThread();
  return {
    ownerScope: scope,
    activeThreadId: initial.id,
    threads: [initial],
  };
}

export function saveScopedChatStudioState(
  scope: string,
  state: ScopedChatStudioState,
  maxThreads: number,
  maxMessagesPerThread: number
): void {
  if (!scope || scope === PENDING_IDENTITY_SCOPE) return;
  if (state.ownerScope !== scope) return;

  const compactThreads = state.threads.slice(0, maxThreads).map((t) => ({
    ...t,
    messages: t.messages.slice(-maxMessagesPerThread),
  }));
  writeJsonToStorage(getChatStudioKeyForScope(scope), {
    activeThreadId: state.activeThreadId,
    threads: compactThreads,
  });
}

export interface ScopedWritingWorkspaceState {
  ownerScope: string;
  draft: WritingDraftState;
  history: WritingSnapshotItem[];
}

export function loadScopedWritingState(
  scope: string,
  defaultDraft: WritingDraftState
): ScopedWritingWorkspaceState {
  const rawDraft = readJsonFromStorage<Partial<WritingDraftState>>(
    getWritingDraftKeyForScope(scope)
  );
  const draft: WritingDraftState = rawDraft
    ? {
        ...defaultDraft,
        ...rawDraft,
        highlights: Array.isArray(rawDraft.highlights) ? rawDraft.highlights : [],
      }
    : { ...defaultDraft };

  const rawHistory = readJsonFromStorage<unknown>(
    getWritingHistoryKeyForScope(scope)
  );
  const history = Array.isArray(rawHistory)
    ? (rawHistory as WritingSnapshotItem[])
    : [];

  return {
    ownerScope: scope,
    draft,
    history,
  };
}

export function saveScopedWritingState(
  scope: string,
  state: ScopedWritingWorkspaceState,
  maxHistoryItems: number
): void {
  if (!scope || scope === PENDING_IDENTITY_SCOPE) return;
  if (state.ownerScope !== scope) return;

  writeJsonToStorage(getWritingDraftKeyForScope(scope), state.draft);
  writeJsonToStorage(
    getWritingHistoryKeyForScope(scope),
    state.history.slice(0, maxHistoryItems)
  );
}

export function getCodingDraftKeyForScope(scope: string): string {
  return `${CODING_DRAFT_PREFIX}${scope}_v1`;
}

export function getCodingSnippetsKeyForScope(scope: string): string {
  return `${CODING_SNIPPETS_PREFIX}${scope}_v1`;
}

export interface ScopedCodingWorkspaceState {
  ownerScope: string;
  draft: CodingWorkspaceDraft;
  snippets: CodingSnippetItem[];
}

export function loadScopedCodingState(
  scope: string,
  defaultDraft: CodingWorkspaceDraft
): ScopedCodingWorkspaceState {
  const rawDraft = readJsonFromStorage<Partial<CodingWorkspaceDraft>>(
    getCodingDraftKeyForScope(scope)
  );
  const draft: CodingWorkspaceDraft = rawDraft
    ? {
        ...defaultDraft,
        ...rawDraft,
        highlights: Array.isArray(rawDraft.highlights) ? rawDraft.highlights : [],
        edgeCases: Array.isArray(rawDraft.edgeCases) ? rawDraft.edgeCases : [],
      }
    : { ...defaultDraft };

  const rawSnippets = readJsonFromStorage<unknown>(
    getCodingSnippetsKeyForScope(scope)
  );
  const snippets = Array.isArray(rawSnippets)
    ? (rawSnippets as CodingSnippetItem[]).filter(
        (s) => Boolean(s && typeof s.id === 'string' && typeof s.code === 'string')
      )
    : [];

  return {
    ownerScope: scope,
    draft,
    snippets,
  };
}

export function saveScopedCodingState(
  scope: string,
  state: ScopedCodingWorkspaceState,
  maxSnippets: number
): void {
  if (!scope || scope === PENDING_IDENTITY_SCOPE) return;
  if (state.ownerScope !== scope) return;

  writeJsonToStorage(getCodingDraftKeyForScope(scope), state.draft);
  writeJsonToStorage(
    getCodingSnippetsKeyForScope(scope),
    state.snippets.slice(0, maxSnippets)
  );
}

export function getLearningDraftKeyForScope(scope: string): string {
  return `${LEARNING_DRAFT_PREFIX}${scope}_v1`;
}

export function getLearningSavedKeyForScope(scope: string): string {
  return `${LEARNING_SAVED_PREFIX}${scope}_v1`;
}

export function getLearningChatKeyForScope(scope: string): string {
  return `${LEARNING_CHAT_PREFIX}${scope}_v1`;
}

export interface ScopedLearningWorkspaceState {
  ownerScope: string;
  draft: LearningWorkspaceDraft;
  savedItems: SavedLearningItem[];
  tutorMessages: LearningTutorMessage[];
}

export function loadScopedLearningState(
  scope: string,
  defaultDraft: LearningWorkspaceDraft
): ScopedLearningWorkspaceState {
  const rawDraft = readJsonFromStorage<Partial<LearningWorkspaceDraft>>(
    getLearningDraftKeyForScope(scope)
  );
  const draft: LearningWorkspaceDraft = rawDraft
    ? {
        ...defaultDraft,
        ...rawDraft,
      }
    : { ...defaultDraft };

  const rawSaved = readJsonFromStorage<unknown>(
    getLearningSavedKeyForScope(scope)
  );
  const savedItems = Array.isArray(rawSaved)
    ? (rawSaved as SavedLearningItem[]).filter(
        (item) => Boolean(item && typeof item.id === 'string' && typeof item.title === 'string')
      )
    : [];

  const tutorMessages =
    scope !== 'guest' && scope !== PENDING_IDENTITY_SCOPE
      ? (readJsonFromStorage<unknown>(getLearningChatKeyForScope(scope)) as LearningTutorMessage[] | null)
      : [];

  return {
    ownerScope: scope,
    draft,
    savedItems,
    tutorMessages: Array.isArray(tutorMessages) ? tutorMessages : [],
  };
}

export function saveScopedLearningState(
  scope: string,
  state: ScopedLearningWorkspaceState,
  maxSavedItems: number,
  maxChatMessages: number
): void {
  if (!scope || scope === PENDING_IDENTITY_SCOPE) return;
  if (state.ownerScope !== scope) return;

  writeJsonToStorage(getLearningDraftKeyForScope(scope), state.draft);
  writeJsonToStorage(
    getLearningSavedKeyForScope(scope),
    state.savedItems.slice(0, maxSavedItems)
  );
  // Tutor conversations are AI-only and strictly persisted for authenticated UIDs
  if (scope !== 'guest') {
    writeJsonToStorage(
      getLearningChatKeyForScope(scope),
      state.tutorMessages.slice(-maxChatMessages)
    );
  }
}

