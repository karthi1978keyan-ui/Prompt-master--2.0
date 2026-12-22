import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  BookOpen,
  Bug,
  Check,
  Clock,
  Code2,
  Copy,
  Download,
  Eraser,
  FileCode2,
  FlaskConical,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { SafeCodeBlock } from '../../components/shared/SafeCodeBlock';
import { SafeMarkdown } from '../../components/shared/SafeMarkdown';
import { useAuth } from '../../contexts/AuthContext';
import {
  COOLDOWN_SECONDS,
  useStudioSession,
} from '../../contexts/StudioSessionContext';
import {
  hasCachedStudioAction,
  runStudioCodingApi,
} from '../../services/studioApi';
import type {
  CodingExperienceLevel,
  CodingLanguage,
  CodingMode,
  CodingSnippetItem,
  CodingWorkspaceDraft,
} from '../../types/studio';
import {
  copyToClipboard,
  formatShortDate,
} from '../../utils/promptHelpers';
import {
  getIdentityScope,
  loadScopedCodingState,
  PENDING_IDENTITY_SCOPE,
  saveScopedCodingState,
  type ScopedCodingWorkspaceState,
} from '../../utils/scopedPersistence';

const MAX_SNIPPETS = 15;

const MODE_OPTIONS: Array<{
  id: CodingMode;
  label: string;
  shortLabel: string;
  actionLabel: string;
  description: string;
  needsCode: boolean;
  needsPrompt: boolean;
  samplePrompt: string;
  sampleCode: string;
  sampleError: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'generate',
    label: 'Generate Code',
    shortLabel: 'Generate',
    actionLabel: 'Generate Code',
    description: 'Create clean, idiomatic code from a natural-language description.',
    needsCode: false,
    needsPrompt: true,
    samplePrompt:
      'Write a pure TypeScript function that groups an array of tasks by status and sorts each group by priority (high, medium, low).',
    sampleCode: '',
    sampleError: '',
    icon: <Code2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'explain',
    label: 'Explain Code',
    shortLabel: 'Explain',
    actionLabel: 'Explain Code',
    description: 'Get a structured breakdown tailored to beginner, intermediate, or senior level.',
    needsCode: true,
    needsPrompt: false,
    samplePrompt: 'Focus on why the closure prevents duplicate calls.',
    sampleCode: `export function debounce<T extends (...args: unknown[]) => void>(fn: T, waitMs: number) {\n  let timer: ReturnType<typeof setTimeout> | null = null;\n  return (...args: Parameters<T>) => {\n    if (timer) clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), waitMs);\n  };\n}`,
    sampleError: '',
    icon: <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'debug',
    label: 'Debug Error',
    shortLabel: 'Debug',
    actionLabel: 'Debug Code',
    description: 'Identify root causes from your code and error messages safely.',
    needsCode: false,
    needsPrompt: false,
    samplePrompt: 'Fix why this returns undefined on the first render.',
    sampleCode: `function getTotalPrice(items) {\n  return items.reduce((sum, item) => sum + item.price * item.qty, 0);\n}\nconst total = getTotalPrice(cart.items);`,
    sampleError: "TypeError: Cannot read properties of undefined (reading 'items')",
    icon: <Bug className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'review',
    label: 'Code Review',
    shortLabel: 'Review',
    actionLabel: 'Review Code',
    description: 'Spot correctness bugs, security pitfalls, and edge-case improvements.',
    needsCode: true,
    needsPrompt: false,
    samplePrompt: 'Check security, validation, and readability.',
    sampleCode: `app.get('/users', async (req, res) => {\n  const role = req.query.role;\n  const rows = await db.query("SELECT * FROM users WHERE role = '" + role + "'");\n  res.json(rows);\n});`,
    sampleError: '',
    icon: <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'refactor',
    label: 'Refactor',
    shortLabel: 'Refactor',
    actionLabel: 'Refactor Code',
    description: 'Simplify complex logic for modularity, clarity, and maintainability.',
    needsCode: true,
    needsPrompt: false,
    samplePrompt: 'Reduce deep nesting and improve naming without altering behavior.',
    sampleCode: `function formatStatus(u) {\n  if (u) {\n    if (u.active) {\n      if (u.verified) {\n        return 'Active (Verified)';\n      } else {\n        return 'Active (Pending)';\n      }\n    } else {\n      return 'Inactive';\n    }\n  }\n  return 'Unknown';\n}`,
    sampleError: '',
    icon: <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'docs',
    label: 'Docs & Comments',
    shortLabel: 'Docs',
    actionLabel: 'Generate Docs',
    description: 'Add clear docstrings, parameter descriptions, and inline comments.',
    needsCode: true,
    needsPrompt: false,
    samplePrompt: 'Use standard JSDoc/TSDoc style comments.',
    sampleCode: `export function clamp(value: number, min: number, max: number): number {\n  if (min > max) throw new RangeError('min cannot exceed max');\n  return Math.min(max, Math.max(min, value));\n}`,
    sampleError: '',
    icon: <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'tests',
    label: 'Unit Tests',
    shortLabel: 'Tests',
    actionLabel: 'Generate Tests',
    description: 'Create unit test cases covering happy paths, boundaries, and errors.',
    needsCode: true,
    needsPrompt: false,
    samplePrompt: 'Include edge cases for empty input and invalid values.',
    sampleCode: `export function parsePositiveInt(raw: string | undefined, fallback: number): number {\n  if (!raw) return fallback;\n  const parsed = Number.parseInt(raw, 10);\n  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;\n}`,
    sampleError: '',
    icon: <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
];

const LANGUAGE_OPTIONS: Array<{ id: CodingLanguage; label: string; ext: string }> = [
  { id: 'javascript', label: 'JavaScript', ext: 'js' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts' },
  { id: 'python', label: 'Python', ext: 'py' },
  { id: 'java', label: 'Java', ext: 'java' },
  { id: 'cpp', label: 'C++', ext: 'cpp' },
  { id: 'html', label: 'HTML', ext: 'html' },
  { id: 'css', label: 'CSS', ext: 'css' },
  { id: 'sql', label: 'SQL', ext: 'sql' },
];

const LEVEL_OPTIONS: Array<{ id: CodingExperienceLevel; label: string }> = [
  { id: 'beginner', label: 'Beginner-Friendly' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'senior', label: 'Senior / Deep' },
];

const DEFAULT_DRAFT: CodingWorkspaceDraft = {
  mode: 'generate',
  language: 'typescript',
  level: 'intermediate',
  prompt: '',
  sourceCode: '',
  errorMessage: '',
  instructions: '',
  outputTitle: '',
  outputCode: '',
  outputExplanation: '',
  highlights: [],
  complexityNote: '',
  edgeCases: [],
};

function countLines(text: string): number {
  if (!text) return 0;
  return text.split('\n').length;
}

export const CodingStudio: React.FC = () => {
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

  const [workspace, setWorkspace] = useState<ScopedCodingWorkspaceState>(() =>
    targetScope
      ? loadScopedCodingState(targetScope, DEFAULT_DRAFT)
      : {
          ownerScope: PENDING_IDENTITY_SCOPE,
          draft: { ...DEFAULT_DRAFT },
          snippets: [],
        }
  );
  const draft = workspace.draft;
  const snippets = workspace.snippets;

  const [isRunning, setIsRunning] = useState(false);
  const [lastErrorText, setLastErrorText] = useState<string | null>(null);
  const [copiedExplanation, setCopiedExplanation] = useState(false);
  const [copiedCodeBtn, setCopiedCodeBtn] = useState(false);

  const isRunningRef = useRef(false);
  const activeScopeRef = useRef<string | null>(targetScope);
  activeScopeRef.current = targetScope;
  const lastLoadedScopeRef = useRef<string | null>(targetScope);

  const setDraft = (
    updater: (prev: CodingWorkspaceDraft) => CodingWorkspaceDraft
  ) => {
    const scope = activeScopeRef.current;
    if (!scope) return;
    setWorkspace((prev) =>
      prev.ownerScope !== scope
        ? prev
        : { ...prev, draft: updater(prev.draft) }
    );
  };

  const setSnippets = (
    updater: (prev: CodingSnippetItem[]) => CodingSnippetItem[]
  ) => {
    const scope = activeScopeRef.current;
    if (!scope) return;
    setWorkspace((prev) =>
      prev.ownerScope !== scope
        ? prev
        : { ...prev, snippets: updater(prev.snippets) }
    );
  };

  // Load new identity's coding draft & snippet library BEFORE persistence runs
  useEffect(() => {
    if (!targetScope) return;
    setWorkspace((prev) => {
      if (prev.ownerScope === targetScope) return prev;
      return loadScopedCodingState(targetScope, DEFAULT_DRAFT);
    });
    if (lastLoadedScopeRef.current !== targetScope) {
      if (lastLoadedScopeRef.current !== null) {
        setLastErrorText(null);
        setNotice(null);
      }
      lastLoadedScopeRef.current = targetScope;
    }
  }, [targetScope, setNotice]);

  // Persist strictly when workspace.ownerScope matches confirmed targetScope
  useEffect(() => {
    if (!targetScope) return;
    if (workspace.ownerScope !== targetScope) return;
    saveScopedCodingState(targetScope, workspace, MAX_SNIPPETS);
  }, [workspace, targetScope]);

  const activeModeMeta = useMemo(
    () => MODE_OPTIONS.find((m) => m.id === draft.mode) ?? MODE_OPTIONS[0],
    [draft.mode]
  );

  const activeLanguageMeta = useMemo(
    () =>
      LANGUAGE_OPTIONS.find((l) => l.id === draft.language) ??
      LANGUAGE_OPTIONS[1],
    [draft.language]
  );

  const sourceLineCount = useMemo(
    () => countLines(draft.sourceCode),
    [draft.sourceCode]
  );
  const outputLineCount = useMemo(
    () => countLines(draft.outputCode),
    [draft.outputCode]
  );

  const handleLoadSample = () => {
    setDraft((prev) => ({
      ...prev,
      prompt: activeModeMeta.samplePrompt,
      sourceCode: activeModeMeta.sampleCode,
      errorMessage: activeModeMeta.sampleError,
      language:
        prev.mode === 'review' ? 'javascript' : prev.language === 'html' ? 'typescript' : prev.language,
    }));
    setLastErrorText(null);
    setNotice(null);
  };

  const handleClearInputs = () => {
    setDraft((prev) => ({
      ...prev,
      prompt: '',
      sourceCode: '',
      errorMessage: '',
      instructions: '',
    }));
    setLastErrorText(null);
    setNotice(null);
  };

  const handleClearOutput = () => {
    setDraft((prev) => ({
      ...prev,
      outputTitle: '',
      outputCode: '',
      outputExplanation: '',
      highlights: [],
      complexityNote: '',
      edgeCases: [],
      lastModel: undefined,
      lastGeneratedAt: undefined,
      fromCache: undefined,
    }));
    setLastErrorText(null);
  };

  const handleSaveSnippet = () => {
    const codeToSave = draft.outputCode.trim() || draft.sourceCode.trim();
    if (!codeToSave) {
      setNotice({
        kind: 'error',
        text: 'Add or generate code before saving a snippet to your local library.',
      });
      return;
    }
    const snippet: CodingSnippetItem = {
      id: `snip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title:
        draft.outputTitle.trim() ||
        draft.prompt.trim().slice(0, 48) ||
        `${activeLanguageMeta.label} ${activeModeMeta.shortLabel} Snippet`,
      mode: draft.mode,
      language: draft.language,
      level: draft.level,
      code: codeToSave,
      explanation: draft.outputExplanation,
      highlights: draft.highlights,
      complexityNote: draft.complexityNote,
      edgeCases: draft.edgeCases,
      createdAt: new Date().toISOString(),
    };
    setSnippets((prev) => [snippet, ...prev].slice(0, MAX_SNIPPETS));
    notifyCopied('Snippet saved locally');
  };

  const handleRestoreSnippet = (item: CodingSnippetItem) => {
    setDraft((prev) => ({
      ...prev,
      mode: item.mode,
      language: item.language,
      level: item.level,
      outputTitle: item.title,
      outputCode: item.code,
      outputExplanation: item.explanation,
      highlights: item.highlights,
      complexityNote: item.complexityNote,
      edgeCases: item.edgeCases,
    }));
    notifyCopied('Snippet restored');
  };

  const handleDeleteSnippet = (id: string) => {
    setSnippets((prev) => prev.filter((item) => item.id !== id));
  };

  const handleCopyCode = async () => {
    if (!draft.outputCode.trim()) return;
    const ok = await copyToClipboard(draft.outputCode);
    if (ok) {
      setCopiedCodeBtn(true);
      notifyCopied('Code copied');
      setTimeout(() => setCopiedCodeBtn(false), 1500);
    }
  };

  const handleCopyExplanation = async () => {
    const parts: string[] = [];
    if (draft.outputTitle) parts.push(`# ${draft.outputTitle}`);
    if (draft.outputExplanation) parts.push(draft.outputExplanation);
    if (draft.highlights.length > 0) {
      parts.push(`## Key Takeaways\n${draft.highlights.map((h) => `- ${h}`).join('\n')}`);
    }
    if (draft.complexityNote) parts.push(`## Complexity\n${draft.complexityNote}`);
    if (draft.edgeCases.length > 0) {
      parts.push(`## Edge Cases & Security\n${draft.edgeCases.map((e) => `- ${e}`).join('\n')}`);
    }
    const text = parts.join('\n\n').trim();
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedExplanation(true);
      notifyCopied('Explanation copied');
      setTimeout(() => setCopiedExplanation(false), 1500);
    }
  };

  const handleDownloadCode = () => {
    if (!draft.outputCode.trim()) return;
    try {
      const blob = new Blob([draft.outputCode], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (draft.outputTitle || 'prompt-master-code')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);
      a.download = `${slug || 'code'}.${activeLanguageMeta.ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notifyCopied(`Downloaded .${activeLanguageMeta.ext}`);
    } catch {
      notifyCopied('Download unavailable');
    }
  };

  const handleRunCoding = async () => {
    if (isRunningRef.current || !targetScope) return;
    if (!requireSignInForAi(`AI Coding Studio — ${activeModeMeta.label}`)) {
      return;
    }

    const promptVal = draft.prompt.trim();
    const codeVal = draft.sourceCode.trim();
    const errorVal = draft.errorMessage.trim();

    if (draft.mode === 'generate' && !promptVal) {
      setNotice({
        kind: 'error',
        text: 'Please describe the code you want to generate.',
      });
      return;
    }
    if (draft.mode === 'debug' && !codeVal && !errorVal) {
      setNotice({
        kind: 'error',
        text: 'Please paste your code and/or error message before debugging.',
      });
      return;
    }
    if (activeModeMeta.needsCode && !codeVal) {
      setNotice({
        kind: 'error',
        text: `Please paste source code before running ${activeModeMeta.label}.`,
      });
      return;
    }

    const requestScope = targetScope;
    const payload = {
      mode: draft.mode,
      language: draft.language,
      level: draft.level,
      prompt: promptVal || undefined,
      sourceCode: codeVal || undefined,
      errorMessage: errorVal || undefined,
      instructions: draft.instructions.trim() || undefined,
    };

    const cachedLocally = hasCachedStudioAction('studio-coding', payload);
    if (!cachedLocally && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    setNotice(null);
    setLastErrorText(null);
    setIsRunning(true);
    isRunningRef.current = true;

    try {
      const result = await runStudioCodingApi(payload);
      if (activeScopeRef.current !== requestScope) return;

      if (!result.fromCache && !result.cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
      updateUsageSnapshot(result.usage);

      setWorkspace((prev) =>
        prev.ownerScope !== requestScope
          ? prev
          : {
              ...prev,
              draft: {
                ...prev.draft,
                outputTitle: result.title,
                outputCode: result.code,
                outputExplanation: result.explanation,
                highlights: result.highlights,
                complexityNote: result.complexityNote,
                edgeCases: result.edgeCases,
                lastModel: result.model,
                lastGeneratedAt: result.generatedAt,
                fromCache: Boolean(result.fromCache || result.cachedOnServer),
              },
            }
      );
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'AI Coding Studio could not complete that request right now. Please try again shortly.',
        (msg) => setLastErrorText(msg)
      );
    } finally {
      setIsRunning(false);
      isRunningRef.current = false;
    }
  };

  const hasOutput = Boolean(
    draft.outputCode.trim() || draft.outputExplanation.trim()
  );

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6 sm:py-5">
      <div className="space-y-4">
        {/* Studio Header */}
        <section className="flex flex-col gap-3 border-b border-white/[0.08] pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Prompt Master 2.0</span>
              <span aria-hidden="true">·</span>
              <span>Static analysis only · Zero code execution</span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl">
              AI Coding Studio
            </h1>
            <p className="max-w-3xl text-sm text-slate-400">
              Generate, explain, debug, review, refactor, document, and write unit tests across 8 languages. Code is analyzed safely without ever executing on our server.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1E293B]/80 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-indigo-400/40 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
              <span>Load Sample</span>
            </button>
            <button
              type="button"
              onClick={handleSaveSnippet}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1E293B]/80 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-indigo-400/40 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>Save Snippet</span>
            </button>
            <button
              type="button"
              onClick={handleClearInputs}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#111827] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-white/[0.2] hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Input</span>
            </button>
          </div>
        </section>

        {/* Mode Selector Tabs */}
        <div
          role="tablist"
          aria-label="Coding Studio mode"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {MODE_OPTIONS.map((mode) => {
            const isActive = mode.id === draft.mode;
            return (
              <button
                key={mode.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => {
                  setDraft((prev) => ({ ...prev, mode: mode.id }));
                  setNotice(null);
                  setLastErrorText(null);
                }}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'border-indigo-400/50 bg-gradient-to-r from-[#6366F1]/25 to-[#8B5CF6]/20 text-white'
                    : 'border-white/[0.08] bg-[#111827] text-slate-400 hover:border-white/[0.16] hover:text-slate-100'
                }`}
              >
                <span className={isActive ? 'text-indigo-300' : 'text-slate-400'}>
                  {mode.icon}
                </span>
                <span className="sm:hidden">{mode.shortLabel}</span>
                <span className="hidden sm:inline">{mode.label}</span>
              </button>
            );
          })}
        </div>

        {/* Guest & Status Notices */}
        {!user && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-indigo-400/25 bg-indigo-500/10 px-4 py-3 text-xs text-slate-200 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Guest Mode: prepare code drafts, count lines, and save snippets locally. Sign in free to run Gemini coding requests (free-tier quotas apply and may change).
            </span>
            <button
              type="button"
              onClick={() =>
                openAuthModal('Sign in free to run AI Coding Studio features with Gemini.')
              }
              className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-100 transition-colors hover:bg-indigo-500/30 whitespace-nowrap shrink-0"
            >
              Sign In Free
            </button>
          </div>
        )}

        {notice && (
          <div
            role="alert"
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
              notice.kind === 'pacing'
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            <div className="flex items-start gap-2">
              {notice.kind === 'pacing' ? (
                <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
              className="rounded-md p-1 text-current/70 hover:bg-white/[0.08] hover:text-current"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Main Split Workspace: Separate Input & Output Panels */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          {/* Input Panel */}
          <section
            aria-label="Coding input panel"
            className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Input — {activeModeMeta.label}
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {activeModeMeta.description}
                </p>
              </div>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {sourceLineCount} lines · {draft.sourceCode.length} chars
              </span>
            </div>

            {/* Controls: Language & Audience Depth */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Language</span>
                <select
                  value={draft.language}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      language: e.target.value as CodingLanguage,
                    }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-2 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {LANGUAGE_OPTIONS.map((lang) => (
                    <option key={lang.id} value={lang.id}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Explanation Level
                </span>
                <select
                  value={draft.level}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      level: e.target.value as CodingExperienceLevel,
                    }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-2 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {LEVEL_OPTIONS.map((lvl) => (
                    <option key={lvl.id} value={lvl.id}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Description / Goal */}
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-300">
                  {activeModeMeta.needsPrompt
                    ? 'What should the code do?'
                    : 'Focus or Goal (optional)'}
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {draft.prompt.length} / 4000
                </span>
              </div>
              <textarea
                rows={draft.mode === 'generate' ? 5 : 2}
                maxLength={4000}
                value={draft.prompt}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, prompt: e.target.value }))
                }
                placeholder={
                  draft.mode === 'generate'
                    ? 'Describe inputs, outputs, edge cases, and expected behavior...'
                    : 'e.g., Explain for a beginner, or focus on security and edge cases...'
                }
                className="w-full resize-y rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </label>

            {/* Source Code Input */}
            {(activeModeMeta.needsCode || draft.mode === 'debug' || draft.sourceCode) && (
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-300">
                    Source Code (treated as untrusted input)
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {draft.sourceCode.length} / 18000
                  </span>
                </div>
                <textarea
                  rows={9}
                  maxLength={18000}
                  spellCheck={false}
                  value={draft.sourceCode}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, sourceCode: e.target.value }))
                  }
                  placeholder={`Paste your ${activeLanguageMeta.label} code here...`}
                  className="w-full resize-y rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-slate-100 placeholder-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </label>
            )}

            {/* Debug Error Message Input */}
            {draft.mode === 'debug' && (
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-300">
                    Error Message / Stack Trace
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {draft.errorMessage.length} / 4000
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={4000}
                  spellCheck={false}
                  value={draft.errorMessage}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, errorMessage: e.target.value }))
                  }
                  placeholder="Paste the exact error message or traceback..."
                  className="w-full resize-y rounded-xl border border-rose-500/20 bg-[#0B0F19] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-rose-200 placeholder-slate-500 focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
                />
              </label>
            )}

            {/* Extra Constraints */}
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-300">
                  Extra Constraints (optional)
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {draft.instructions.length} / 1500
                </span>
              </div>
              <input
                type="text"
                maxLength={1500}
                value={draft.instructions}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, instructions: e.target.value }))
                }
                placeholder="e.g., No external libraries, O(n) target, Vitest syntax..."
                className="min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </label>

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-slate-500">
                Runs only when clicked. Cached repeats reuse zero quota.
              </p>
              <button
                type="button"
                disabled={isRunning}
                onClick={handleRunCoding}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.28)] transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Analyzing with Gemini...</span>
                  </>
                ) : (
                  <>
                    <Code2 className="h-4 w-4" aria-hidden="true" />
                    <span>{activeModeMeta.actionLabel}</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Output Panel */}
          <section
            aria-label="Coding output panel"
            className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-slate-100">
                  {draft.outputTitle || 'Output Workspace'}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  <span>{activeLanguageMeta.label}</span>
                  {draft.outputCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {outputLineCount} lines
                      </span>
                    </>
                  )}
                  {draft.fromCache && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-300">Cached</span>
                    </>
                  )}
                </div>
              </div>

              {hasOutput && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {draft.outputCode.trim() && (
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1E293B] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:text-white whitespace-nowrap shrink-0"
                    >
                      {copiedCodeBtn ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedCodeBtn ? 'Copied' : 'Copy Code'}</span>
                    </button>
                  )}
                  {draft.outputExplanation.trim() && (
                    <button
                      type="button"
                      onClick={handleCopyExplanation}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1E293B] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:text-white whitespace-nowrap shrink-0"
                    >
                      {copiedExplanation ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedExplanation ? 'Copied' : 'Copy Notes'}</span>
                    </button>
                  )}
                  {draft.outputCode.trim() && (
                    <button
                      type="button"
                      onClick={handleDownloadCode}
                      aria-label="Download code file"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/[0.1] bg-[#0B0F19] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearOutput}
                    aria-label="Clear output"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/[0.1] bg-[#0B0F19] px-2.5 py-1.5 text-[11px] font-medium text-slate-400 hover:text-rose-300 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {isRunning && (
              <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-[#0B0F19]/60 px-6 py-16 text-center">
                <Loader2
                  className="h-6 w-6 animate-spin text-indigo-400"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  Running {activeModeMeta.label.toLowerCase()}...
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Static analysis only — your code is never executed.
                </p>
              </div>
            )}

            {!isRunning && lastErrorText && !hasOutput && (
              <div className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-center">
                <AlertTriangle
                  className="mx-auto h-6 w-6 text-rose-300"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-rose-100">
                  {lastErrorText}
                </p>
                <button
                  type="button"
                  onClick={handleRunCoding}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry Request</span>
                </button>
              </div>
            )}

            {!isRunning && !hasOutput && !lastErrorText && (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#0B0F19]/50 px-6 py-14 text-center">
                <Code2 className="h-8 w-8 text-slate-500" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  Ready for your coding task
                </p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
                  Choose a mode and language, enter a prompt or paste untrusted code, then run Gemini analysis. You can also load a sample to explore right away.
                </p>
              </div>
            )}

            {!isRunning && hasOutput && (
              <div className="space-y-4">
                {lastErrorText && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                    <span>{lastErrorText}</span>
                    <button
                      type="button"
                      onClick={handleRunCoding}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/20"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                {draft.outputCode.trim() && (
                  <SafeCodeBlock
                    code={draft.outputCode}
                    language={draft.language}
                    showLineNumbers
                  />
                )}

                {draft.highlights.length > 0 && (
                  <div className="space-y-2 border-t border-white/[0.06] pt-3">
                    <h3 className="text-xs font-semibold text-slate-200">
                      Key Takeaways
                    </h3>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                      {draft.highlights.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1 text-indigo-400" aria-hidden="true">
                            ·
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {draft.outputExplanation.trim() && (
                  <div className="space-y-2 border-t border-white/[0.06] pt-3">
                    <h3 className="text-xs font-semibold text-slate-200">
                      Explanation
                    </h3>
                    <SafeMarkdown content={draft.outputExplanation} />
                  </div>
                )}

                {(draft.complexityNote || draft.edgeCases.length > 0) && (
                  <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-2">
                    {draft.complexityNote && (
                      <div className="space-y-1 rounded-xl border border-white/[0.06] bg-[#0B0F19]/60 p-3">
                        <h3 className="text-xs font-semibold text-slate-200">
                          Complexity &amp; Performance
                        </h3>
                        <p className="text-xs leading-relaxed text-slate-300">
                          {draft.complexityNote}
                        </p>
                      </div>
                    )}
                    {draft.edgeCases.length > 0 && (
                      <div className="space-y-1 rounded-xl border border-white/[0.06] bg-[#0B0F19]/60 p-3">
                        <h3 className="text-xs font-semibold text-slate-200">
                          Edge Cases &amp; Safety
                        </h3>
                        <ul className="space-y-1 text-xs leading-relaxed text-slate-300">
                          {draft.edgeCases.map((edge, idx) => (
                            <li key={idx}>· {edge}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Account-Scoped Local Snippet Library */}
        <section
          aria-label="Saved code snippets"
          className="rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-indigo-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-100">
                Local Snippet Library
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                · {snippets.length} / {MAX_SNIPPETS}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Scoped to {user ? 'your signed-in account' : 'Guest Mode'} in this browser.
            </p>
          </div>

          {snippets.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No snippets saved yet. Click Save Snippet above to keep useful code and notes locally.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {snippets.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-white/[0.07] bg-[#0B0F19]/75 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-100">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {item.language} · {item.mode} · {formatShortDate(item.createdAt)}
                    </p>
                    <p className="mt-1.5 line-clamp-2 font-mono text-[11px] text-slate-400">
                      {item.code}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRestoreSnippet(item)}
                      className="inline-flex min-h-[34px] flex-1 items-center justify-center rounded-lg border border-white/[0.1] bg-[#1E293B] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:text-white"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSnippet(item.id)}
                      aria-label={`Delete snippet ${item.title}`}
                      className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-white/[0.08] bg-[#111827] px-2.5 py-1 text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
