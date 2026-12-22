import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Clock,
  Copy,
  Download,
  Eraser,
  Eye,
  FileText,
  History,
  ListChecks,
  Loader2,
  Mail,
  PenLine,
  RefreshCw,
  Sparkles,
  SpellCheck2,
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
  runStudioWritingApi,
} from '../../services/studioApi';
import type {
  WritingDraftState,
  WritingLength,
  WritingMode,
  WritingSnapshotItem,
} from '../../types/studio';
import {
  copyToClipboard,
  countWords,
  formatShortDate,
} from '../../utils/promptHelpers';
import {
  getIdentityScope,
  loadScopedWritingState,
  PENDING_IDENTITY_SCOPE,
  saveScopedWritingState,
  type ScopedWritingWorkspaceState,
} from '../../utils/scopedPersistence';

const MAX_HISTORY_ITEMS = 10;

const MODE_DEFINITIONS: Array<{
  id: WritingMode;
  label: string;
  shortLabel: string;
  actionLabel: string;
  topicLabel: string;
  topicPlaceholder: string;
  sourceLabel: string;
  sourcePlaceholder: string;
  requiresSource: boolean;
  sampleTopic: string;
  sampleSource: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'article',
    label: 'Article & Blog',
    shortLabel: 'Article',
    actionLabel: 'Generate Article',
    topicLabel: 'Article Topic / Brief',
    topicPlaceholder:
      'e.g., How small teams can adopt server-side AI caching to reduce latency and stay within free-tier quotas.',
    sourceLabel: 'Optional Notes or Outline',
    sourcePlaceholder: 'Paste key points, bullet notes, or rough thoughts to weave into the article...',
    requiresSource: false,
    sampleTopic:
      '5 Practical Ways Small Software Teams Stay Fast on Free-Tier Cloud & AI Quotas',
    sampleSource:
      'Cover client caching, request pacing, compact prompts, separating offline vs AI workflows, and safe fallback states.',
    icon: <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'email',
    label: 'Email & Professional',
    shortLabel: 'Email',
    actionLabel: 'Draft Email',
    topicLabel: 'Email Purpose & Key Points',
    topicPlaceholder:
      'e.g., Follow up with an enterprise prospect after a product demo, share summary metrics, and propose two 20-minute next-step slots.',
    sourceLabel: 'Optional Context or Thread Reply',
    sourcePlaceholder: 'Paste previous email context or raw bullet notes...',
    requiresSource: false,
    sampleTopic:
      'Project timeline update for a client: Phase 2 shipped on schedule, outline QA testing window and Thursday sign-off call.',
    sampleSource: '',
    icon: <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'rewrite',
    label: 'Rewrite & Paraphrase',
    shortLabel: 'Rewrite',
    actionLabel: 'Rewrite Text',
    topicLabel: 'Optional Rewrite Focus',
    topicPlaceholder:
      'e.g., Make the opening stronger and avoid passive voice.',
    sourceLabel: 'Source Text to Rewrite',
    sourcePlaceholder: 'Paste the paragraph, draft, or announcement you want rewritten...',
    requiresSource: true,
    sampleTopic: 'Make this clearer, tighter, and executive-ready.',
    sampleSource:
      'Our application is currently undergoing various different architectural improvements so that users are going to be able to use new features like chat and writing in a way that feels faster and also stays inside the limits of our free tier.',
    icon: <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'grammar',
    label: 'Grammar & Clarity',
    shortLabel: 'Grammar',
    actionLabel: 'Polish Grammar & Clarity',
    topicLabel: 'Optional Style Focus',
    topicPlaceholder:
      'e.g., Keep original voice while fixing grammar and punctuation.',
    sourceLabel: 'Draft Text to Proofread',
    sourcePlaceholder: 'Paste text to fix grammar, spelling, punctuation, and sentence clarity...',
    requiresSource: true,
    sampleTopic: 'Fix grammar and awkward phrasing without changing the meaning.',
    sampleSource:
      'Yesterday the team have deployed the new studio route, however some users noticed that clicking on other studios were taking them back to prompt lab instead of showing a dedicated page.',
    icon: <SpellCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'summarize',
    label: 'Summarize',
    shortLabel: 'Summarize',
    actionLabel: 'Summarize Text',
    topicLabel: 'Optional Summary Focus',
    topicPlaceholder:
      'e.g., Highlight risks, decisions, and action items.',
    sourceLabel: 'Text or Notes to Summarize',
    sourcePlaceholder: 'Paste meeting notes, documentation, or an article to summarize...',
    requiresSource: true,
    sampleTopic: 'Extract core decisions and practical next steps.',
    sampleSource:
      'During the Q4 engineering review, the team confirmed that separating offline local utilities from server-verified Gemini features reduced unnecessary requests by nearly half. Guests can inspect scores and manage saved drafts locally, while signed-in users benefit from cached repeat queries that bypass pacing timers. Next sprint priorities focus on responsive mobile navigation, clear status feedback during capacity spikes, and editable studio workspaces.',
    icon: <ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
];

const TONE_OPTIONS = [
  'Professional',
  'Conversational',
  'Executive',
  'Persuasive',
  'Empathetic',
  'Technical',
  'Academic',
];

const AUDIENCE_OPTIONS = [
  'General readers',
  'Executives & Decision Makers',
  'Customers & Clients',
  'Software Engineers',
  'Students & Learners',
  'Internal Team',
];

const LENGTH_OPTIONS: Array<{ id: WritingLength; label: string }> = [
  { id: 'short', label: 'Short' },
  { id: 'medium', label: 'Medium' },
  { id: 'long', label: 'Long' },
];

const DEFAULT_DRAFT: WritingDraftState = {
  mode: 'article',
  topic: '',
  sourceText: '',
  tone: 'Professional',
  audience: 'General readers',
  length: 'medium',
  instructions: '',
  outputTitle: '',
  outputContent: '',
  highlights: [],
};

function formatReadTimeMinutes(wordCount: number): string {
  if (wordCount <= 0) return '0 min read';
  const mins = Math.max(1, Math.ceil(wordCount / 200));
  return `${mins} min read`;
}

export const WritingStudio: React.FC = () => {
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

  const [workspace, setWorkspace] = useState<ScopedWritingWorkspaceState>(() =>
    targetScope
      ? loadScopedWritingState(targetScope, DEFAULT_DRAFT)
      : {
          ownerScope: PENDING_IDENTITY_SCOPE,
          draft: { ...DEFAULT_DRAFT },
          history: [],
        }
  );
  const draft = workspace.draft;
  const history = workspace.history;

  const [editorView, setEditorView] = useState<'edit' | 'preview'>('edit');
  const [isGenerating, setIsGenerating] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);

  const isGeneratingRef = useRef(false);
  const activeScopeRef = useRef<string | null>(targetScope);
  activeScopeRef.current = targetScope;
  const lastLoadedScopeRef = useRef<string | null>(targetScope);

  const setDraft = (
    updater: (prev: WritingDraftState) => WritingDraftState
  ) => {
    const scope = activeScopeRef.current;
    if (!scope) return;
    setWorkspace((prev) =>
      prev.ownerScope !== scope
        ? prev
        : { ...prev, draft: updater(prev.draft) }
    );
  };

  const setHistory = (
    updater: (prev: WritingSnapshotItem[]) => WritingSnapshotItem[]
  ) => {
    const scope = activeScopeRef.current;
    if (!scope) return;
    setWorkspace((prev) =>
      prev.ownerScope !== scope
        ? prev
        : { ...prev, history: updater(prev.history) }
    );
  };

  // Load new identity's draft and history before persistence is allowed
  useEffect(() => {
    if (!targetScope) return;
    setWorkspace((prev) => {
      if (prev.ownerScope === targetScope) return prev;
      return loadScopedWritingState(targetScope, DEFAULT_DRAFT);
    });
    if (lastLoadedScopeRef.current !== targetScope) {
      if (lastLoadedScopeRef.current !== null) {
        setEditorView('edit');
        setNotice(null);
      }
      lastLoadedScopeRef.current = targetScope;
    }
  }, [targetScope, setNotice]);

  // Persist ONLY when workspace.ownerScope strictly matches confirmed targetScope
  useEffect(() => {
    if (!targetScope) return;
    if (workspace.ownerScope !== targetScope) return;
    saveScopedWritingState(targetScope, workspace, MAX_HISTORY_ITEMS);
  }, [workspace, targetScope]);

  const activeModeMeta = useMemo(
    () =>
      MODE_DEFINITIONS.find((m) => m.id === draft.mode) ?? MODE_DEFINITIONS[0],
    [draft.mode]
  );

  const sourceWordCount = useMemo(
    () => countWords(draft.sourceText),
    [draft.sourceText]
  );
  const outputWordCount = useMemo(
    () => countWords(draft.outputContent),
    [draft.outputContent]
  );

  const handleLoadSample = () => {
    setDraft((prev) => ({
      ...prev,
      topic: activeModeMeta.sampleTopic,
      sourceText: activeModeMeta.sampleSource,
    }));
    setNotice(null);
  };

  const handleClearOutput = () => {
    setDraft((prev) => ({
      ...prev,
      outputTitle: '',
      outputContent: '',
      highlights: [],
      lastGeneratedAt: undefined,
      fromCache: false,
    }));
  };

  const handleClearAllInputs = () => {
    setDraft((prev) => ({
      ...prev,
      topic: '',
      sourceText: '',
      instructions: '',
    }));
    setNotice(null);
  };

  const handleCopyOutput = async () => {
    const body = draft.outputContent.trim();
    const title = draft.outputTitle.trim();
    const textToCopy = title && body ? `${title}\n\n${body}` : body || title;
    if (!textToCopy) return;
    const ok = await copyToClipboard(textToCopy);
    if (ok) {
      setCopiedOutput(true);
      notifyCopied('Writing output copied!');
      window.setTimeout(() => setCopiedOutput(false), 1500);
    }
  };

  const handleDownloadOutput = () => {
    const body = draft.outputContent.trim();
    if (!body) return;
    const title = draft.outputTitle.trim();
    const fullText = title ? `# ${title}\n\n${body}\n` : `${body}\n`;
    const blob = new Blob([fullText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeSlug = (title || `writing-${draft.mode}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    link.href = url;
    link.download = `${safeSlug || 'draft'}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleGenerateWriting = async () => {
    if (isGeneratingRef.current || !targetScope) return;

    if (activeModeMeta.requiresSource && !draft.sourceText.trim()) {
      setNotice({
        kind: 'error',
        text: `Please paste source text before running ${activeModeMeta.label}.`,
      });
      return;
    }

    if (
      !activeModeMeta.requiresSource &&
      !draft.topic.trim() &&
      !draft.sourceText.trim()
    ) {
      setNotice({
        kind: 'error',
        text: `Please enter a topic or notes before clicking ${activeModeMeta.actionLabel}.`,
      });
      return;
    }

    if (!requireSignInForAi(`AI Writing Studio · ${activeModeMeta.label}`)) {
      return;
    }

    const requestScope = targetScope;
    if (workspace.ownerScope !== requestScope) return;

    const requestPayload = {
      mode: draft.mode,
      topic: draft.topic.trim(),
      sourceText: draft.sourceText.trim(),
      tone: draft.tone,
      audience: draft.audience,
      length: draft.length,
      instructions: draft.instructions.trim(),
    };

    const isCached = hasCachedStudioAction('studio-writing', requestPayload);
    if (!isCached && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    isGeneratingRef.current = true;
    setIsGenerating(true);
    setNotice(null);

    try {
      const result = await runStudioWritingApi(requestPayload);
      if (activeScopeRef.current !== requestScope) return;

      const isFromCache = result.fromCache || Boolean(result.cachedOnServer);
      const snapshot: WritingSnapshotItem = {
        id: `write-${Date.now()}`,
        mode: result.mode,
        title: result.title || 'Untitled Draft',
        content: result.content || '',
        highlights: result.highlights || [],
        tone: requestPayload.tone,
        audience: requestPayload.audience,
        length: requestPayload.length,
        createdAt: result.generatedAt || new Date().toISOString(),
      };

      setWorkspace((prev) =>
        prev.ownerScope !== requestScope
          ? prev
          : {
              ...prev,
              draft: {
                ...prev.draft,
                outputTitle: result.title || 'Untitled Draft',
                outputContent: result.content || '',
                highlights: result.highlights || [],
                lastModel: result.model,
                lastGeneratedAt: result.generatedAt || new Date().toISOString(),
                fromCache: isFromCache,
              },
              history: [snapshot, ...prev.history].slice(0, MAX_HISTORY_ITEMS),
            }
      );
      setEditorView('edit');

      updateUsageSnapshot(result.usage);
      if (!isFromCache) {
        startCooldown(COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'Unable to generate writing right now. Please pause briefly and try again.'
      );
    } finally {
      isGeneratingRef.current = false;
      setIsGenerating(false);
    }
  };

  const handleRestoreSnapshot = (item: WritingSnapshotItem) => {
    setDraft((prev) => ({
      ...prev,
      mode: item.mode,
      tone: item.tone,
      audience: item.audience,
      length: item.length,
      outputTitle: item.title,
      outputContent: item.content,
      highlights: item.highlights,
      lastGeneratedAt: item.createdAt,
      fromCache: false,
    }));
    setEditorView('edit');
    setNotice(null);
  };

  const handleDeleteSnapshot = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6">
      {/* Studio Header + Mode Selector */}
      <div className="mb-4 rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-medium text-indigo-300">Prompt Master 2.0</span>
              <span aria-hidden="true">·</span>
              <span>AI Writing Studio</span>
              <span aria-hidden="true">·</span>
              <span>Editable Output Workspace</span>
            </div>
            <h1 className="mt-1 text-lg font-semibold tracking-tight text-slate-100 sm:text-xl">
              {activeModeMeta.label}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-indigo-400/45 hover:text-white whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
              <span>Load Example</span>
            </button>
            <button
              type="button"
              onClick={handleClearAllInputs}
              disabled={!draft.topic && !draft.sourceText && !draft.instructions}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400/40 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Inputs</span>
            </button>
          </div>
        </div>

        {/* Interactive Mode Tabs */}
        <div
          role="tablist"
          aria-label="Writing tasks"
          className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {MODE_DEFINITIONS.map((m) => {
            const isActive = draft.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setDraft((prev) => ({ ...prev, mode: m.id }))}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'border-indigo-400/50 bg-gradient-to-r from-[#6366F1]/25 to-[#8B5CF6]/20 text-white'
                    : 'border-white/[0.08] bg-[#0B0F19] text-slate-400 hover:border-white/[0.16] hover:text-slate-100'
                }`}
              >
                <span className={isActive ? 'text-indigo-300' : 'text-slate-400'}>
                  {m.icon}
                </span>
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Guest Info Bar */}
      {!user && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-400/25 bg-indigo-500/[0.08] px-4 py-2.5 text-xs text-slate-200 sm:px-5">
          <span>
            Guest Mode: draft notes, count words, load examples, edit text, copy, and export offline. Sign in free to run Gemini generation.
          </span>
          <button
            type="button"
            onClick={() =>
              openAuthModal(
                'Sign in with Google or Email to generate and rewrite content in AI Writing Studio.'
              )
            }
            className="font-semibold text-indigo-300 underline decoration-indigo-400/50 underline-offset-2 hover:text-indigo-200 whitespace-nowrap shrink-0"
          >
            Sign in free
          </button>
        </div>
      )}

      {/* Pacing / Error Notice */}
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

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Brief, Source Draft & Controls */}
        <section
          aria-label="Writing brief and controls"
          className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5 lg:col-span-5"
        >
          <div>
            <label
              htmlFor="writing-topic-input"
              className="block text-xs font-medium text-slate-200"
            >
              {activeModeMeta.topicLabel}
            </label>
            <textarea
              id="writing-topic-input"
              rows={3}
              maxLength={4000}
              value={draft.topic}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, topic: e.target.value }))
              }
              placeholder={activeModeMeta.topicPlaceholder}
              className="mt-1.5 w-full resize-y rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="writing-source-input"
                className="text-xs font-medium text-slate-200"
              >
                {activeModeMeta.sourceLabel}
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {sourceWordCount} words · {draft.sourceText.length.toLocaleString()} chars
              </span>
            </div>
            <textarea
              id="writing-source-input"
              rows={7}
              maxLength={15000}
              value={draft.sourceText}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, sourceText: e.target.value }))
              }
              placeholder={activeModeMeta.sourcePlaceholder}
              className="mt-1.5 w-full resize-y rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          {/* Tone & Audience */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="writing-tone-select"
                className="block text-xs font-medium text-slate-300"
              >
                Tone
              </label>
              <select
                id="writing-tone-select"
                value={draft.tone}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, tone: e.target.value }))
                }
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
              >
                {TONE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="writing-audience-select"
                className="block text-xs font-medium text-slate-300"
              >
                Audience
              </label>
              <select
                id="writing-audience-select"
                value={draft.audience}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, audience: e.target.value }))
                }
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none"
              >
                {AUDIENCE_OPTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Length Control */}
          <div>
            <span className="block text-xs font-medium text-slate-300">
              Output Length
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0F19] p-1">
              {LENGTH_OPTIONS.map((opt) => {
                const isSelected = draft.length === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, length: opt.id }))
                    }
                    className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Extra Instructions */}
          <div>
            <label
              htmlFor="writing-extra-instructions"
              className="block text-xs font-medium text-slate-300"
            >
              Optional Formatting or Style Notes
            </label>
            <input
              id="writing-extra-instructions"
              type="text"
              maxLength={1500}
              value={draft.instructions}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, instructions: e.target.value }))
              }
              placeholder="e.g., End with a clear call to action, or use bullet points."
              className="mt-1.5 min-h-[40px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          {/* Primary Action Button */}
          <button
            type="button"
            onClick={() => void handleGenerateWriting()}
            disabled={isGenerating}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(99,102,241,0.28)] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Generating with Gemini...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{activeModeMeta.actionLabel}</span>
              </>
            )}
          </button>

          {/* Local Writing History */}
          {history.length > 0 && (
            <div className="border-t border-white/[0.08] pt-4">
              <div className="mb-2.5 flex items-center justify-between text-xs font-medium text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
                  <span>Recent Local Outputs ({history.length})</span>
                </span>
              </div>
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#0B0F19]/80 px-2.5 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleRestoreSnapshot(item)}
                      className="min-w-0 flex-1 text-left focus-visible:outline-none"
                    >
                      <p className="truncate text-xs font-medium text-slate-200">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                        {item.mode} · {item.tone} · {formatShortDate(item.createdAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSnapshot(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Editable Generated Output */}
        <section
          aria-label="Editable output editor"
          className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5 lg:col-span-7"
        >
          {/* Output Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.08] pb-3.5">
            <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0B0F19] p-1">
              <button
                type="button"
                onClick={() => setEditorView('edit')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  editorView === 'edit'
                    ? 'bg-indigo-500/25 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit Output</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorView('preview')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  editorView === 'preview'
                    ? 'bg-indigo-500/25 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Preview</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyOutput}
                disabled={!draft.outputContent.trim() && !draft.outputTitle.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-indigo-400/45 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {copiedOutput ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Output</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadOutput}
                disabled={!draft.outputContent.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-indigo-400/45 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export .md</span>
              </button>

              <button
                type="button"
                onClick={handleClearOutput}
                disabled={!draft.outputContent.trim() && !draft.outputTitle.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400/40 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Editor</span>
              </button>
            </div>
          </div>

          {/* Editable Title / Subject */}
          <div className="mt-4">
            <label
              htmlFor="writing-output-title"
              className="block text-xs font-medium text-slate-400"
            >
              {draft.mode === 'email' ? 'Subject Line (Editable)' : 'Title (Editable)'}
            </label>
            <input
              id="writing-output-title"
              type="text"
              value={draft.outputTitle}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, outputTitle: e.target.value }))
              }
              placeholder="Generated title or subject appears here — or type your own..."
              className="mt-1.5 min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          {/* Editable Output Body or Safe Markdown Preview */}
          <div className="mt-4 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                {editorView === 'edit'
                  ? 'Draft Body (Editable)'
                  : 'Formatted Markdown Preview'}
              </span>
              <span className="tabular-nums">
                {outputWordCount} words · {formatReadTimeMinutes(outputWordCount)} ·{' '}
                {draft.outputContent.length.toLocaleString()} chars
                {draft.fromCache ? ' · Cached' : ''}
              </span>
            </div>

            {editorView === 'edit' ? (
              <textarea
                aria-label="Editable generated writing output"
                rows={15}
                value={draft.outputContent}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, outputContent: e.target.value }))
                }
                placeholder="Your generated article, email, rewrite, grammar correction, or summary will appear here. You can edit any part directly or write from scratch."
                className="min-h-[340px] w-full resize-y rounded-xl border border-white/[0.1] bg-[#0B0F19] p-4 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
            ) : (
              <div className="min-h-[340px] rounded-xl border border-white/[0.1] bg-[#0B0F19] p-4 sm:p-5">
                {draft.outputContent.trim() ? (
                  <SafeMarkdown content={draft.outputContent} />
                ) : (
                  <p className="text-xs text-slate-400">
                    Nothing to preview yet. Generate content or switch to Edit Output to type directly.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Gemini Key Notes / Takeaways / Edits Summary */}
          {draft.highlights.length > 0 && (
            <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#0B0F19]/80 p-3.5">
              <h2 className="text-xs font-semibold text-slate-200">
                {draft.mode === 'grammar'
                  ? 'Grammar & Clarity Notes'
                  : draft.mode === 'summarize'
                  ? 'Key Takeaways'
                  : 'Editorial Highlights'}
              </h2>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {draft.highlights.map((note, idx) => (
                  <li key={`${idx}-${note.slice(0, 20)}`} className="flex items-start gap-2">
                    <span className="mt-1 text-indigo-300" aria-hidden="true">
                      •
                    </span>
                    <span className="leading-relaxed">{note}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
