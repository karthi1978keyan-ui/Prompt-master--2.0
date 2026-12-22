import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Eraser,
  Loader2,
  MessageSquare,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { SafeMarkdown } from '../../components/shared/SafeMarkdown';
import { useAuth } from '../../contexts/AuthContext';
import {
  COOLDOWN_SECONDS,
  useStudioSession,
} from '../../contexts/StudioSessionContext';
import {
  hasCachedStudioAction,
  sendStudioChatApi,
} from '../../services/studioApi';
import type {
  ChatPersonaId,
  ChatThread,
  StudioChatMessage,
} from '../../types/studio';
import { copyToClipboard, formatShortDate } from '../../utils/promptHelpers';
import {
  getIdentityScope,
  loadScopedChatStudioState,
  PENDING_IDENTITY_SCOPE,
  saveScopedChatStudioState,
  type ScopedChatStudioState,
} from '../../utils/scopedPersistence';

const MAX_STORED_THREADS = 25;
const MAX_MESSAGES_PER_THREAD = 60;

const PERSONA_OPTIONS: Array<{
  id: ChatPersonaId;
  label: string;
  description: string;
}> = [
  {
    id: 'assistant',
    label: 'General Assistant',
    description: 'Clear, balanced answers across everyday tasks.',
  },
  {
    id: 'strategist',
    label: 'Product Strategist',
    description: 'Trade-offs, structured plans, and next steps.',
  },
  {
    id: 'coder',
    label: 'Code & Tech Advisor',
    description: 'Architecture reasoning and clean code examples.',
  },
  {
    id: 'tutor',
    label: 'Learning Tutor',
    description: 'Step-by-step explanations with intuitive examples.',
  },
  {
    id: 'editor',
    label: 'Editorial Coach',
    description: 'Clarity, tone, structure, and crisp wording.',
  },
];

const STARTER_MESSAGES: Array<{ label: string; prompt: string }> = [
  {
    label: 'Compare options',
    prompt:
      'Compare SQLite, PostgreSQL, and Firebase Firestore for an early-stage SaaS MVP on a free budget.',
  },
  {
    label: 'Plan a launch',
    prompt:
      'Create a realistic 7-day launch checklist for a solo developer releasing a productivity web app.',
  },
  {
    label: 'Explain a concept',
    prompt:
      'Explain rate limiting, idempotency keys, and server caching in simple engineering terms.',
  },
];

function createEmptyThread(persona: ChatPersonaId = 'assistant'): ChatThread {
  const now = new Date().toISOString();
  return {
    id: `thread-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Conversation',
    persona,
    customSystemHint: '',
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

function deriveThreadTitle(firstPrompt: string): string {
  const cleaned = firstPrompt.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'New Conversation';
  return cleaned.length > 44 ? `${cleaned.slice(0, 44).trim()}...` : cleaned;
}

export const ChatStudio: React.FC = () => {
  const { user, authReady, openAuthModal } = useAuth();
  const {
    cooldownSeconds,
    startCooldown,
    buildPacingText,
    updateUsageSnapshot,
    notice,
    setNotice,
    notifyCopied,
    requireSignInForAi,
    handleAiError,
  } = useStudioSession();

  const targetScope = authReady ? getIdentityScope(user?.uid) : null;

  const [store, setStore] = useState<ScopedChatStudioState>(() => {
    if (targetScope) {
      return loadScopedChatStudioState(targetScope, () =>
        createEmptyThread('assistant')
      );
    }
    const pendingThread = createEmptyThread('assistant');
    return {
      ownerScope: PENDING_IDENTITY_SCOPE,
      activeThreadId: pendingThread.id,
      threads: [pendingThread],
    };
  });
  const [composerText, setComposerText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [mobileThreadsOpen, setMobileThreadsOpen] = useState(false);
  const [showContextHint, setShowContextHint] = useState(false);

  // Inline rename state (avoids window.prompt inside iframe)
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const isSendingRef = useRef(false);
  const activeScopeRef = useRef<string | null>(targetScope);
  activeScopeRef.current = targetScope;
  const lastLoadedScopeRef = useRef<string | null>(targetScope);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Load the new identity's conversation history strictly before persistence runs
  useEffect(() => {
    if (!targetScope) return;
    setStore((prev) => {
      if (prev.ownerScope === targetScope) return prev;
      return loadScopedChatStudioState(targetScope, () =>
        createEmptyThread('assistant')
      );
    });
    if (lastLoadedScopeRef.current !== targetScope) {
      if (lastLoadedScopeRef.current !== null) {
        setRenamingThreadId(null);
        setComposerText('');
        setSearchQuery('');
        setNotice(null);
      }
      lastLoadedScopeRef.current = targetScope;
    }
  }, [targetScope, setNotice]);

  // Persist ONLY when store.ownerScope strictly matches the confirmed targetScope
  useEffect(() => {
    if (!targetScope) return;
    if (store.ownerScope !== targetScope) return;
    saveScopedChatStudioState(
      targetScope,
      store,
      MAX_STORED_THREADS,
      MAX_MESSAGES_PER_THREAD
    );
  }, [store, targetScope]);

  const activeThread = useMemo(
    () =>
      store.threads.find((t) => t.id === store.activeThreadId) ??
      store.threads[0],
    [store]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.id, activeThread?.messages.length, isSending]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...store.threads].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    if (!q) return sorted;
    return sorted.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [store.threads, searchQuery]);

  const handleNewConversation = () => {
    if (isSendingRef.current || !targetScope) return;
    const fresh = createEmptyThread(activeThread?.persona ?? 'assistant');
    setStore((prev) =>
      prev.ownerScope !== targetScope
        ? prev
        : {
            ...prev,
            activeThreadId: fresh.id,
            threads: [fresh, ...prev.threads].slice(0, MAX_STORED_THREADS),
          }
    );
    setRenamingThreadId(null);
    setMobileThreadsOpen(false);
    setNotice(null);
  };

  const handleSelectThread = (threadId: string) => {
    if (isSendingRef.current || !targetScope) return;
    setStore((prev) =>
      prev.ownerScope !== targetScope
        ? prev
        : { ...prev, activeThreadId: threadId }
    );
    setRenamingThreadId(null);
    setMobileThreadsOpen(false);
    setNotice(null);
  };

  const handleStartRename = (thread: ChatThread) => {
    setRenamingThreadId(thread.id);
    setRenameDraft(thread.title);
  };

  const handleCommitRename = () => {
    if (!renamingThreadId || !targetScope) return;
    const nextTitle = renameDraft.trim() || 'Untitled Conversation';
    setStore((prev) =>
      prev.ownerScope !== targetScope
        ? prev
        : {
            ...prev,
            threads: prev.threads.map((t) =>
              t.id === renamingThreadId
                ? { ...t, title: nextTitle.slice(0, 80), updatedAt: new Date().toISOString() }
                : t
            ),
          }
    );
    setRenamingThreadId(null);
  };

  const handleDeleteThread = (threadId: string) => {
    if (isSendingRef.current || !targetScope) return;
    setStore((prev) => {
      if (prev.ownerScope !== targetScope) return prev;
      const remaining = prev.threads.filter((t) => t.id !== threadId);
      if (remaining.length === 0) {
        const fresh = createEmptyThread('assistant');
        return { ownerScope: targetScope, activeThreadId: fresh.id, threads: [fresh] };
      }
      const nextActiveId =
        prev.activeThreadId === threadId ? remaining[0].id : prev.activeThreadId;
      return { ...prev, activeThreadId: nextActiveId, threads: remaining };
    });
    if (renamingThreadId === threadId) {
      setRenamingThreadId(null);
    }
  };

  const handleClearActiveConversation = () => {
    if (!activeThread || isSendingRef.current || !targetScope) return;
    setStore((prev) =>
      prev.ownerScope !== targetScope
        ? prev
        : {
            ...prev,
            threads: prev.threads.map((t) =>
              t.id === activeThread.id
                ? { ...t, messages: [], updatedAt: new Date().toISOString() }
                : t
            ),
          }
    );
    setNotice(null);
  };

  const handlePersonaChange = (persona: ChatPersonaId) => {
    if (!activeThread || !targetScope) return;
    setStore((prev) =>
      prev.ownerScope !== targetScope
        ? prev
        : {
            ...prev,
            threads: prev.threads.map((t) =>
              t.id === activeThread.id ? { ...t, persona } : t
            ),
          }
    );
  };

  const handleSystemHintChange = (customSystemHint: string) => {
    if (!activeThread || !targetScope) return;
    setStore((prev) =>
      prev.ownerScope !== targetScope
        ? prev
        : {
            ...prev,
            threads: prev.threads.map((t) =>
              t.id === activeThread.id ? { ...t, customSystemHint } : t
            ),
          }
    );
  };

  const handleCopyMessage = async (msg: StudioChatMessage) => {
    const ok = await copyToClipboard(msg.text);
    if (ok) {
      setCopiedMsgId(msg.id);
      notifyCopied('Response copied!');
      window.setTimeout(() => {
        setCopiedMsgId((curr) => (curr === msg.id ? null : curr));
      }, 1500);
    }
  };

  const handleSendMessage = async (overrideMessage?: string) => {
    if (isSendingRef.current || !activeThread || !targetScope) return;
    const trimmed = (overrideMessage ?? composerText).trim();
    if (!trimmed) return;

    if (!requireSignInForAi('AI Chat Studio')) return;
    const requestScope = targetScope;
    if (store.ownerScope !== requestScope) return;

    const historyPayload = activeThread.messages
      .filter((m) => !m.isErrorNotice)
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text }));

    const requestPayload = {
      message: trimmed,
      persona: activeThread.persona,
      customSystemHint: activeThread.customSystemHint.trim(),
      history: historyPayload,
    };

    const isCached = hasCachedStudioAction('studio-chat', requestPayload);
    if (!isCached && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    isSendingRef.current = true;
    setIsSending(true);
    setNotice(null);
    if (!overrideMessage) {
      setComposerText('');
    }

    const threadId = activeThread.id;
    const nowIso = new Date().toISOString();
    const userMessage: StudioChatMessage = {
      id: `chat-u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      createdAt: nowIso,
    };

    setStore((prev) =>
      prev.ownerScope !== requestScope
        ? prev
        : {
            ...prev,
            threads: prev.threads.map((t) => {
              if (t.id !== threadId) return t;
              const shouldAutoTitle =
                t.messages.length === 0 && t.title === 'New Conversation';
              return {
                ...t,
                title: shouldAutoTitle ? deriveThreadTitle(trimmed) : t.title,
                messages: [...t.messages, userMessage],
                updatedAt: nowIso,
              };
            }),
          }
    );

    const appendInlineNotice = (friendlyText: string) => {
      if (activeScopeRef.current !== requestScope) return;
      const errorMsg: StudioChatMessage = {
        id: `chat-err-${Date.now()}`,
        role: 'assistant',
        text: friendlyText,
        createdAt: new Date().toISOString(),
        isErrorNotice: true,
      };
      setStore((prev) =>
        prev.ownerScope !== requestScope
          ? prev
          : {
              ...prev,
              threads: prev.threads.map((t) =>
                t.id === threadId
                  ? {
                      ...t,
                      messages: [...t.messages, errorMsg],
                      updatedAt: new Date().toISOString(),
                    }
                  : t
              ),
            }
      );
    };

    try {
      const result = await sendStudioChatApi(requestPayload);
      if (activeScopeRef.current !== requestScope) return;

      const assistantMessage: StudioChatMessage = {
        id: `chat-a-${Date.now()}`,
        role: 'assistant',
        text: result.reply,
        createdAt: result.createdAt || new Date().toISOString(),
        fromCache: result.fromCache || Boolean(result.cachedOnServer),
      };

      setStore((prev) =>
        prev.ownerScope !== requestScope
          ? prev
          : {
              ...prev,
              threads: prev.threads.map((t) =>
                t.id === threadId
                  ? {
                      ...t,
                      messages: [...t.messages, assistantMessage],
                      updatedAt: new Date().toISOString(),
                    }
                  : t
              ),
            }
      );

      updateUsageSnapshot(result.usage);
      if (!result.fromCache && !result.cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'Unable to reach Gemini right now. Please pause briefly and try again.',
        appendInlineNotice
      );
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  const activePersona =
    PERSONA_OPTIONS.find((p) => p.id === activeThread?.persona) ??
    PERSONA_OPTIONS[0];

  const renderThreadSidebarContent = () => (
    <div className="flex h-full flex-col gap-3">
      <button
        type="button"
        onClick={handleNewConversation}
        disabled={isSending}
        className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-3.5 py-2 text-xs font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>New Conversation</span>
      </button>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search conversations..."
          aria-label="Search conversations"
          className="min-h-[38px] w-full rounded-xl border border-white/[0.08] bg-[#0B0F19] pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-indigo-400/50 focus:outline-none"
        />
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
        {filteredThreads.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-slate-400">
            No matching conversations.
          </p>
        ) : (
          filteredThreads.map((thread) => {
            const isSelected = thread.id === activeThread?.id;
            const isRenaming = renamingThreadId === thread.id;

            if (isRenaming) {
              return (
                <div
                  key={thread.id}
                  className="rounded-xl border border-indigo-400/40 bg-[#0B0F19] p-2"
                >
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCommitRename();
                      if (e.key === 'Escape') setRenamingThreadId(null);
                    }}
                    aria-label="Rename conversation title"
                    autoFocus
                    className="w-full rounded-lg border border-white/[0.1] bg-[#111827] px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
                  />
                  <div className="mt-1.5 flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRenamingThreadId(null)}
                      className="rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleCommitRename}
                      className="rounded-lg bg-indigo-500/25 px-2.5 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/35"
                    >
                      Save
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={thread.id}
                className={`group flex items-center gap-1 rounded-xl border px-2.5 py-2 transition-colors ${
                  isSelected
                    ? 'border-indigo-400/45 bg-indigo-500/15 text-white'
                    : 'border-transparent bg-transparent text-slate-300 hover:border-white/[0.06] hover:bg-[#0B0F19]/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectThread(thread.id)}
                  className="min-w-0 flex-1 text-left focus-visible:outline-none"
                >
                  <p className="truncate text-xs font-medium">{thread.title}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                    <span>{thread.messages.length} msgs</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(thread.updatedAt)}</span>
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleStartRename(thread)}
                  aria-label={`Rename ${thread.title}`}
                  title="Rename conversation"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-slate-100"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteThread(thread.id)}
                  aria-label={`Delete ${thread.title}`}
                  title="Delete conversation"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6">
      {/* Studio Page Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#111827] px-4 py-3.5 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-medium text-indigo-300">Prompt Master 2.0</span>
            <span aria-hidden="true">·</span>
            <span>AI Chat Studio</span>
            <span aria-hidden="true">·</span>
            <span>{activePersona.label}</span>
          </div>
          <h1 className="mt-1 truncate text-lg font-semibold tracking-tight text-slate-100 sm:text-xl">
            {activeThread?.title || 'AI Chat Studio'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileThreadsOpen((prev) => !prev)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-indigo-400/45 lg:hidden whitespace-nowrap shrink-0"
          >
            <PanelLeft className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
            <span>Chats ({store.threads.length})</span>
          </button>

          {activeThread && (
            <button
              type="button"
              onClick={() => handleStartRename(activeThread)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-indigo-400/45 hover:text-white whitespace-nowrap shrink-0"
            >
              <Pencil className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Rename</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleClearActiveConversation}
            disabled={!activeThread?.messages.length || isSending}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-rose-400/45 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Mobile Collapsible Conversations Panel */}
      {mobileThreadsOpen && (
        <div className="mb-4 rounded-2xl border border-white/[0.08] bg-[#111827] p-4 lg:hidden">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-200">
              Conversation History
            </h2>
            <button
              type="button"
              onClick={() => setMobileThreadsOpen(false)}
              aria-label="Close conversation list"
              className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="max-h-[320px] overflow-y-auto">
            {renderThreadSidebarContent()}
          </div>
        </div>
      )}

      {/* Global Notice / Pacing / Error Banner */}
      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`mb-4 flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            notice.kind === 'pacing'
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {notice.kind === 'pacing' ? (
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            ) : (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                aria-hidden="true"
              />
            )}
            <p className="text-xs leading-relaxed sm:text-sm">
              {notice.text}
              {notice.kind === 'pacing' && cooldownSeconds > 0 && (
                <span className="ml-1.5 font-mono font-semibold tabular-nums text-amber-300">
                  ({cooldownSeconds}s remaining)
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="rounded-lg p-1 text-slate-300 hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
        {/* Desktop Conversations Rail */}
        <aside
          aria-label="Conversations"
          className="hidden lg:flex lg:h-[calc(100vh-215px)] lg:min-h-[540px] lg:w-[280px] lg:shrink-0 lg:flex-col lg:rounded-2xl lg:border lg:border-white/[0.08] lg:bg-[#111827] lg:p-3.5"
        >
          {renderThreadSidebarContent()}
        </aside>

        {/* Main Chat Workspace */}
        <section
          aria-label="Chat messages and composer"
          className="flex min-h-[520px] flex-1 flex-col rounded-2xl border border-white/[0.08] bg-[#111827] lg:h-[calc(100vh-215px)] lg:min-h-[540px]"
        >
          {/* Persona & Custom Instruction Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="chat-persona-select"
                className="text-xs font-medium text-slate-400"
              >
                Assistant Mode
              </label>
              <select
                id="chat-persona-select"
                value={activeThread?.persona ?? 'assistant'}
                onChange={(e) =>
                  handlePersonaChange(e.target.value as ChatPersonaId)
                }
                className="min-h-[38px] rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-1.5 text-xs font-medium text-slate-100 focus:border-indigo-400 focus:outline-none"
              >
                {PERSONA_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span className="hidden text-xs text-slate-400 sm:inline">
                {activePersona.description}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowContextHint((prev) => !prev)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0F19] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-indigo-400/40 hover:text-white whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
              <span>Context Instructions</span>
            </button>
          </div>

          {showContextHint && (
            <div className="border-b border-white/[0.08] bg-[#0B0F19]/50 px-4 py-3 sm:px-5">
              <label
                htmlFor="chat-custom-hint"
                className="block text-xs font-medium text-slate-300"
              >
                Optional conversation context (applied to every turn in this chat)
              </label>
              <input
                id="chat-custom-hint"
                type="text"
                maxLength={800}
                value={activeThread?.customSystemHint ?? ''}
                onChange={(e) => handleSystemHintChange(e.target.value)}
                placeholder="e.g., Keep answers concise, use TypeScript examples, focus on low-cost architecture."
                className="mt-1.5 min-h-[40px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
            </div>
          )}

          {/* Guest Non-Blocking Notice */}
          {!user && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-indigo-500/[0.07] px-4 py-2.5 text-xs text-slate-300 sm:px-5">
              <span>
                Browsing in Guest Mode. You can organize chats and compose drafts freely — sign in free to send messages to Gemini.
              </span>
              <button
                type="button"
                onClick={() =>
                  openAuthModal(
                    'Sign in with Google or Email to unlock Gemini conversations in AI Chat Studio.'
                  )
                }
                className="font-semibold text-indigo-300 underline decoration-indigo-400/50 underline-offset-2 hover:text-indigo-200 whitespace-nowrap shrink-0"
              >
                Sign in free
              </button>
            </div>
          )}

          {/* Scrollable Message Thread */}
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
            {!activeThread?.messages.length ? (
              <div className="mx-auto flex max-w-2xl flex-col items-center py-6 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300">
                  <MessageSquare className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="mt-3 text-base font-semibold text-slate-100">
                  Start a conversation with Gemini
                </h2>
                <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-400">
                  Ask questions, brainstorm architecture, draft plans, or paste snippets for review. History is saved locally in your browser.
                </p>

                <div className="mt-5 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {STARTER_MESSAGES.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => setComposerText(item.prompt)}
                      className="rounded-xl border border-white/[0.08] bg-[#0B0F19]/85 p-3 text-left transition-colors hover:border-indigo-400/45 hover:bg-[#1E293B]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      <p className="text-xs font-semibold text-indigo-300">
                        {item.label}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeThread.messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl border px-4 py-3 sm:max-w-[82%] ${
                        isUser
                          ? 'border-indigo-400/30 bg-indigo-500/15 text-slate-100'
                          : msg.isErrorNotice
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-100'
                          : 'border-white/[0.08] bg-[#0B0F19]/90 text-slate-200'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-4 text-[11px] text-slate-400">
                        <span className="font-medium text-slate-300">
                          {isUser
                            ? 'You'
                            : msg.isErrorNotice
                            ? 'Notice'
                            : 'Gemini'}
                          {msg.fromCache && (
                            <span className="ml-1.5 font-normal text-indigo-300">
                              · Cached
                            </span>
                          )}
                        </span>

                        {!isUser && !msg.isErrorNotice && (
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg)}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check
                                  className="h-3 w-3 text-emerald-400"
                                  aria-hidden="true"
                                />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      {isUser ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                          {msg.text}
                        </p>
                      ) : (
                        <SafeMarkdown content={msg.text} />
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isSending && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-[#0B0F19]/90 px-4 py-3 text-xs text-slate-300">
                  <Loader2
                    className="h-4 w-4 animate-spin text-indigo-400"
                    aria-hidden="true"
                  />
                  <span>Gemini is thinking...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendMessage();
            }}
            className="border-t border-white/[0.08] bg-[#0B0F19]/60 p-3 sm:p-4"
          >
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <label htmlFor="studio-chat-composer" className="sr-only">
                  Message Gemini
                </label>
                <textarea
                  id="studio-chat-composer"
                  rows={2}
                  maxLength={4000}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  placeholder="Ask anything or paste context... (Enter to send, Shift+Enter for new line)"
                  className="max-h-40 min-h-[52px] w-full resize-y rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSending || !composerText.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.25)] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                {isSending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Sending...</span>
                  </>
                ) : cooldownSeconds > 0 ? (
                  <>
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    <span>Wait {cooldownSeconds}s</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Send</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3 w-3 text-indigo-400" aria-hidden="true" />
                <span>Saved locally per account</span>
              </span>
              <span>{composerText.length} / 4,000 chars</span>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
