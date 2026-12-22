import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  BookmarkPlus,
  Check,
  Clock,
  Copy,
  Gauge,
  Lightbulb,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Send,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import type {
  ChatMessage,
  InspectorTab,
  PromptAnalysis,
  PromptVariable,
  SmartSuggestion,
  TestRunResult,
} from '../types/prompt';
import {
  copyToClipboard,
  extractTemplateVariables,
  getScoreLabel,
} from '../utils/promptHelpers';

interface PromptInspectorProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  promptText: string;
  hasFields: boolean;
  variablesMeta: PromptVariable[];
  variableValues: Record<string, string>;
  sampleInput: string;
  onVariableValueChange: (name: string, value: string) => void;
  onSampleInputChange: (val: string) => void;
  analysis: PromptAnalysis | null;
  suggestions: SmartSuggestion[];
  testResult: TestRunResult | null;
  previousTestResult: TestRunResult | null;
  chatMessages: ChatMessage[];
  isAnalyzing: boolean;
  isSuggesting: boolean;
  isGeneratingSamples: boolean;
  isTesting: boolean;
  isImproving: boolean;
  isChatting: boolean;
  cooldownSeconds: number;
  analysisFromCache: boolean;
  suggestionsFromCache: boolean;
  testFromCache: boolean;
  onRunAnalysis: () => void;
  onRunLocalAnalysis: () => void;
  onRunSuggestions: () => void;
  onRunLocalSuggestions: () => void;
  onApplySuggestion: (suggestion: SmartSuggestion) => void;
  onUndoSuggestion: (suggestionId: string) => void;
  onImproveFromGaps: () => void;
  onAutoFillSamples: () => void;
  onRunTest: () => void;
  onSendChat: (message: string) => void;
  onClearChat: () => void;
  onApplyChatPrompt: (prompt: string, suggestedTitle?: string) => void;
  onSaveChatPromptToLibrary: (prompt: string, suggestedTitle?: string) => void;
  onNotifyCopied: (label?: string) => void;
  isAuthenticated: boolean;
}

const CHAT_STARTERS = [
  'Tighten the constraints to prevent hallucination',
  'Convert the output format to strict JSON',
  'Make this shorter without losing precision',
];

function getScoreStrokeHex(score: number): string {
  if (score >= 8.5) return '#10B981';
  if (score >= 6.5) return '#6366F1';
  if (score >= 4.5) return '#F59E0B';
  return '#F43F5E';
}

function getScoreBadgeClasses(score: number): string {
  if (score >= 8.5) {
    return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300';
  }
  if (score >= 6.5) {
    return 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300';
  }
  if (score >= 4.5) {
    return 'border-amber-500/30 bg-amber-500/15 text-amber-300';
  }
  return 'border-rose-500/30 bg-rose-500/15 text-rose-300';
}

export const PromptInspector: React.FC<PromptInspectorProps> = ({
  activeTab,
  onTabChange,
  promptText,
  hasFields,
  variablesMeta,
  variableValues,
  sampleInput,
  onVariableValueChange,
  onSampleInputChange,
  analysis,
  suggestions,
  testResult,
  previousTestResult,
  chatMessages,
  isAnalyzing,
  isSuggesting,
  isGeneratingSamples,
  isTesting,
  isImproving,
  isChatting,
  cooldownSeconds,
  analysisFromCache,
  suggestionsFromCache,
  testFromCache,
  onRunAnalysis,
  onRunLocalAnalysis,
  onRunSuggestions,
  onRunLocalSuggestions,
  onApplySuggestion,
  onUndoSuggestion,
  onImproveFromGaps,
  onAutoFillSamples,
  onRunTest,
  onSendChat,
  onClearChat,
  onApplyChatPrompt,
  onSaveChatPromptToLibrary,
  onNotifyCopied,
  isAuthenticated,
}) => {
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [showPreviousRun, setShowPreviousRun] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [copiedRefinedId, setCopiedRefinedId] = useState<string | null>(null);
  const [appliedChatId, setAppliedChatId] = useState<string | null>(null);
  const [savedChatId, setSavedChatId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeTab === 'chat' && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [chatMessages.length, activeTab]);

  const activeVariables = useMemo(() => {
    const detected = extractTemplateVariables(promptText);
    const metaMap = new Map(variablesMeta.map((v) => [v.name, v]));
    return detected.map((name) => ({
      name,
      description: metaMap.get(name)?.description || 'Dynamic prompt variable',
      exampleValue: metaMap.get(name)?.exampleValue || '',
    }));
  }, [promptText, variablesMeta]);

  const handleCopyOutput = async (text: string) => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedOutput(true);
      onNotifyCopied('Sample output copied to clipboard');
      setTimeout(() => setCopiedOutput(false), 1800);
    }
  };

  const handleCopyChatText = async (id: string, text: string, isRefined = false) => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (!ok) return;
    onNotifyCopied(isRefined ? 'Refined prompt copied!' : 'Reply copied!');
    if (isRefined) {
      setCopiedRefinedId(id);
      setTimeout(() => setCopiedRefinedId((p) => (p === id ? null : p)), 1600);
    } else {
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId((p) => (p === id ? null : p)), 1600);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || isChatting) return;
    onSendChat(trimmed);
    if (isAuthenticated && cooldownSeconds === 0) {
      setChatInput('');
    }
  };

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ReactNode }> = [
    {
      id: 'analysis',
      label: 'Analysis',
      icon: <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'suggestions',
      label: 'Suggest',
      icon: <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'test',
      label: 'Test',
      icon: <Play className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'chat',
      label: 'Chat',
      icon: <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ];

  const displayedTest =
    showPreviousRun && previousTestResult ? previousTestResult : testResult;
  const isCoolingDown = cooldownSeconds > 0;

  return (
    <section
      aria-label="AI Studio Inspector"
      className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#111827]/95 shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
    >
      {/* Segmented Control Tabs */}
      <div className="border-b border-white/[0.08] p-3">
        <div
          role="tablist"
          aria-label="Prompt inspector modes"
          className="grid grid-cols-4 gap-1 rounded-xl border border-white/[0.06] bg-[#0B0F19] p-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:gap-1.5 sm:px-2 sm:text-xs ${
                  active
                    ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_16px_rgba(99,102,241,0.28)]'
                    : 'text-slate-400 hover:bg-[#1E293B]/60 hover:text-slate-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 p-4 sm:p-5">
        {/* TAB 1: ANALYSIS */}
        {activeTab === 'analysis' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Prompt Quality Score
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Calibrated scoring out of 10 across five criteria.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!promptText.trim()}
                  onClick={onRunLocalAnalysis}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition-all hover:border-emerald-500/40 hover:bg-[#1E293B] hover:text-white active:scale-[0.98] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Gauge className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Local Check</span>
                </button>
                <button
                  type="button"
                  disabled={!promptText.trim() || isAnalyzing}
                  aria-disabled={!promptText.trim() || isAnalyzing || isCoolingDown}
                  onClick={onRunAnalysis}
                  className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                    isCoolingDown
                      ? 'border border-amber-500/35 bg-amber-500/10 text-amber-300'
                      : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_16px_rgba(99,102,241,0.28)] hover:brightness-110'
                  }`}
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Scoring...</span>
                    </>
                  ) : isCoolingDown ? (
                    <>
                      <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      <span className="font-mono tabular-nums">Wait {cooldownSeconds}s</span>
                    </>
                  ) : (
                    <>
                      {!isAuthenticated && (
                        <Lock className="h-3.5 w-3.5 text-indigo-200" aria-hidden="true" />
                      )}
                      <span>{analysis ? 'AI Re-Score' : 'AI Score'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {isAnalyzing && !analysis ? (
              <div className="space-y-3 py-4">
                <div className="h-24 animate-pulse rounded-xl bg-[#1E293B]/60" />
                <div className="h-14 animate-pulse rounded-xl bg-[#1E293B]/50" />
                <div className="h-14 animate-pulse rounded-xl bg-[#1E293B]/50" />
                <div className="h-14 animate-pulse rounded-xl bg-[#1E293B]/50" />
              </div>
            ) : !analysis ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#0B0F19]/60 px-5 py-10 text-center">
                <p className="text-sm font-medium text-slate-200">
                  No analysis run yet
                </p>
                <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
                  Use Local Check for an instant zero-API heuristic score, or run AI Score / Generate Prompt for a full Gemini calibration.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Circular Score Meter Card */}
                {(() => {
                  const meta = getScoreLabel(analysis.overallScore);
                  const strokeColor = getScoreStrokeHex(analysis.overallScore);
                  const badgeClasses = getScoreBadgeClasses(analysis.overallScore);
                  const radius = 36;
                  const circumference = 2 * Math.PI * radius;
                  const clampedRatio = Math.min(1, Math.max(0, analysis.overallScore / 10));
                  const strokeOffset = circumference * (1 - clampedRatio);

                  return (
                    <div className="flex flex-col gap-4 rounded-xl border border-white/[0.08] bg-[#0B0F19]/70 p-4 sm:flex-row sm:items-center">
                      {/* Circular SVG Progress Meter */}
                      <div className="relative flex h-[88px] w-[88px] shrink-0 items-center justify-center self-start sm:self-center">
                        <svg
                          className="h-[88px] w-[88px] -rotate-90"
                          viewBox="0 0 88 88"
                          aria-hidden="true"
                        >
                          <circle
                            cx="44"
                            cy="44"
                            r={radius}
                            fill="none"
                            stroke="rgba(255,255,255,0.08)"
                            strokeWidth="7"
                          />
                          <circle
                            cx="44"
                            cy="44"
                            r={radius}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth="7"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={strokeOffset}
                            style={{
                              transition: 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1)',
                            }}
                          />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="font-mono text-xl font-bold text-slate-100 tabular-nums">
                            {analysis.overallScore.toFixed(1)}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                            / 10
                          </span>
                        </div>
                      </div>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClasses}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-xs text-slate-400">
                            {analysis.source === 'local'
                              ? 'Local heuristic · 0 API calls'
                              : analysisFromCache
                              ? 'Cached AI score · 0 API calls'
                              : 'Gemini evaluated'}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-slate-300">
                          {analysis.verdict}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* Dimension Breakdown */}
                <div className="divide-y divide-white/[0.06]">
                  {analysis.dimensions.map((dim) => {
                    const meta = getScoreLabel(dim.score);
                    const badgeClasses = getScoreBadgeClasses(dim.score);
                    const pct = Math.min(100, Math.max(0, (dim.score / 10) * 100));
                    return (
                      <div key={dim.name} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-medium text-slate-200">
                            {dim.name}
                          </span>
                          <div className="flex items-center gap-2 text-xs tabular-nums">
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badgeClasses}`}
                            >
                              {meta.label}
                            </span>
                            <span className="font-mono font-semibold text-slate-100">
                              {dim.score.toFixed(1)}/10
                            </span>
                          </div>
                        </div>
                        <div
                          aria-hidden="true"
                          className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#1E293B]"
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-400">
                          {dim.feedback}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Strengths & Gaps */}
                <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
                  <div>
                    <h3 className="text-xs font-semibold text-emerald-400">
                      Strengths
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                      {analysis.strengths.map((s, i) => (
                        <li key={i} className="flex gap-2">
                          <span aria-hidden="true" className="text-emerald-500/70">
                            —
                          </span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-amber-400">
                      Identified Gaps
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                      {analysis.gaps.map((g, i) => (
                        <li key={i} className="flex gap-2">
                          <span aria-hidden="true" className="text-amber-500/70">
                            —
                          </span>
                          <span>{g}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {analysis.gaps.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={isImproving}
                      aria-disabled={isImproving || isCoolingDown}
                      onClick={onImproveFromGaps}
                      className={`inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-all active:scale-[0.99] disabled:opacity-50 ${
                        isCoolingDown
                          ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                          : 'border-white/[0.1] bg-[#1E293B] text-slate-100 hover:border-indigo-400/40 hover:bg-[#253349]'
                      }`}
                    >
                      {isImproving ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Applying AI Fixes...</span>
                        </>
                      ) : isCoolingDown ? (
                        <>
                          <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                          <span className="font-mono tabular-nums">
                            Fix Gaps with AI ({cooldownSeconds}s)
                          </span>
                        </>
                      ) : (
                        <>
                          {!isAuthenticated ? (
                            <Lock className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                          )}
                          <span>Fix Identified Gaps with AI Improve</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SMART SUGGESTIONS */}
        {activeTab === 'suggestions' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-400">
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Smart Prompt Suggestions
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Ready-to-apply clauses, guardrails, and field refinements.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!promptText.trim() && !hasFields}
                  onClick={onRunLocalSuggestions}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition-all hover:border-emerald-500/40 hover:bg-[#1E293B] hover:text-white active:scale-[0.98] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Gauge className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Local Tips</span>
                </button>
                <button
                  type="button"
                  disabled={(!promptText.trim() && !hasFields) || isSuggesting}
                  aria-disabled={(!promptText.trim() && !hasFields) || isSuggesting || isCoolingDown}
                  onClick={onRunSuggestions}
                  className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                    isCoolingDown
                      ? 'border border-amber-500/35 bg-amber-500/10 text-amber-300'
                      : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_16px_rgba(99,102,241,0.28)] hover:brightness-110'
                  }`}
                >
                  {isSuggesting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Generating...</span>
                    </>
                  ) : isCoolingDown ? (
                    <>
                      <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      <span className="font-mono tabular-nums">Wait {cooldownSeconds}s</span>
                    </>
                  ) : (
                    <>
                      {!isAuthenticated && (
                        <Lock className="h-3.5 w-3.5 text-indigo-200" aria-hidden="true" />
                      )}
                      <span>
                        {suggestions.length > 0 ? 'AI Refresh' : 'AI Suggestions'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {suggestionsFromCache && suggestions.length > 0 && (
              <p className="text-xs text-emerald-400">
                Loaded from local cache · 0 API calls used
              </p>
            )}

            {isSuggesting && suggestions.length === 0 ? (
              <div className="space-y-3 py-4">
                <div className="h-24 animate-pulse rounded-xl bg-[#1E293B]/60" />
                <div className="h-24 animate-pulse rounded-xl bg-[#1E293B]/50" />
                <div className="h-24 animate-pulse rounded-xl bg-[#1E293B]/50" />
              </div>
            ) : suggestions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#0B0F19]/60 px-5 py-10 text-center">
                <p className="text-sm font-medium text-slate-200">
                  No suggestions loaded
                </p>
                <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
                  Click Local Tips for instant rule-based improvements, or AI Suggestions to get tailored Gemini patches.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {suggestions.map((sug) => (
                  <div
                    key={sug.id}
                    className="rounded-xl border border-white/[0.08] bg-[#0B0F19]/65 p-4 transition-colors hover:border-white/[0.14]"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                      <span className="font-semibold text-indigo-400">
                        {sug.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {sug.patchType === 'field_update' && sug.fieldTarget
                          ? `Updates ${sug.fieldTarget}`
                          : sug.patchType === 'replace'
                          ? 'Rewrites prompt'
                          : 'Appends to prompt'}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-slate-100">
                      {sug.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {sug.description}
                    </p>

                    <pre className="mt-3 max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/[0.08] bg-[#111827] p-3 font-mono text-xs leading-relaxed text-slate-200">
                      {sug.patchText}
                    </pre>

                    <div className="mt-3 flex items-center justify-end gap-2">
                      {sug.applied ? (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Applied
                          </span>
                          <button
                            type="button"
                            onClick={() => onUndoSuggestion(sug.id)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1E293B] px-2.5 py-1 text-xs font-medium text-slate-200 hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0"
                          >
                            <Undo2 className="h-3 w-3" aria-hidden="true" />
                            <span>Undo</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onApplySuggestion(sug)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B] px-3.5 py-1.5 text-xs font-medium text-slate-100 transition-all duration-150 hover:border-indigo-400/50 hover:bg-indigo-600 hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0"
                        >
                          <span>Apply Suggestion</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PROMPT TESTING WITH SAMPLE OUTPUTS */}
        {activeTab === 'test' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-400">
                  <Play className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Prompt Sandbox & Output
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Supply sample values or test input and verify the model output.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={!promptText.trim() || isGeneratingSamples}
                onClick={onAutoFillSamples}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 transition-all hover:border-indigo-400/40 hover:text-white active:scale-[0.98] disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {isGeneratingSamples ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Filling...</span>
                  </>
                ) : (
                  <span>Auto-fill Sample Inputs</span>
                )}
              </button>
            </div>

            {/* Dynamic Template Variable Inputs */}
            {activeVariables.length > 0 && (
              <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0B0F19]/65 p-3.5">
                <p className="text-xs font-semibold text-slate-300">
                  Template Variables
                </p>
                {activeVariables.map((v) => (
                  <div key={v.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`var-${v.name}`}
                        className="font-mono text-xs text-indigo-300"
                      >
                        {`{{${v.name}}}`}
                      </label>
                      {v.exampleValue && !variableValues[v.name] && (
                        <button
                          type="button"
                          onClick={() =>
                            onVariableValueChange(v.name, v.exampleValue)
                          }
                          className="text-[11px] font-medium text-slate-400 hover:text-indigo-300 whitespace-nowrap shrink-0"
                        >
                          Use example
                        </button>
                      )}
                    </div>
                    <textarea
                      id={`var-${v.name}`}
                      rows={2}
                      value={variableValues[v.name] ?? ''}
                      onChange={(e) =>
                        onVariableValueChange(v.name, e.target.value)
                      }
                      placeholder={v.description}
                      className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Additional Sample User Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="sample-user-input"
                className="block text-xs font-medium text-slate-300"
              >
                Additional Test Input (Optional)
              </label>
              <textarea
                id="sample-user-input"
                rows={3}
                value={sampleInput}
                onChange={(e) => onSampleInputChange(e.target.value)}
                placeholder="Paste any extra user message, text snippet, or edge case payload to append during testing..."
                className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2.5 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>

            {/* Run Test CTA */}
            <button
              type="button"
              disabled={!promptText.trim() || isTesting}
              aria-disabled={!promptText.trim() || isTesting || isCoolingDown}
              onClick={onRunTest}
              className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all duration-150 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${
                isCoolingDown
                  ? 'border border-amber-500/35 bg-amber-500/10 text-amber-300'
                  : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_20px_rgba(99,102,241,0.28)] hover:brightness-110'
              }`}
            >
              {isTesting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Running Prompt Test...</span>
                </>
              ) : isCoolingDown ? (
                <>
                  <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    Run Test ({cooldownSeconds}s)
                  </span>
                </>
              ) : (
                <>
                  {!isAuthenticated ? (
                    <Lock className="h-3.5 w-3.5 text-indigo-200" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Run Test & Generate Output</span>
                </>
              )}
            </button>

            {/* Sample Output Result */}
            {isTesting && !displayedTest ? (
              <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#0B0F19]/65 p-4">
                <div className="h-4 w-1/3 animate-pulse rounded bg-[#1E293B]" />
                <div className="h-24 animate-pulse rounded bg-[#1E293B]/70" />
                <div className="h-16 animate-pulse rounded bg-[#1E293B]/70" />
              </div>
            ) : !displayedTest ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#0B0F19]/60 px-5 py-8 text-center">
                <p className="text-sm font-medium text-slate-200">
                  Ready to test
                </p>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
                  Click Run Test to execute your prompt against Gemini and inspect the generated sample output.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0F19]/75">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-400 tabular-nums">
                    <span className="font-sans font-semibold text-slate-200">
                      {showPreviousRun ? 'Previous Output' : 'Sample Output'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{displayedTest.wordCount} words</span>
                    <span aria-hidden="true">·</span>
                    <span>{(displayedTest.executionTimeMs / 1000).toFixed(2)}s</span>
                    {testFromCache && !showPreviousRun && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans text-emerald-400">Cached</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {previousTestResult && testResult && (
                      <button
                        type="button"
                        onClick={() => setShowPreviousRun((prev) => !prev)}
                        className="min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-400 hover:bg-[#1E293B] hover:text-indigo-300 whitespace-nowrap shrink-0"
                      >
                        {showPreviousRun ? 'Show Latest' : 'Compare Previous'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyOutput(displayedTest.output)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E293B] hover:text-white whitespace-nowrap shrink-0"
                    >
                      {copiedOutput ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          <span className="text-emerald-300">Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="max-h-[420px] overflow-y-auto p-4">
                  {displayedTest.output ? (
                    <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-200">
                      {displayedTest.output}
                    </pre>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-amber-400">
                      <AlertCircle className="h-4 w-4" aria-hidden="true" />
                      <span>The model returned an empty response.</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: CONVERSATION WITH GEMINI */}
        {activeTab === 'chat' && (
          <div className="flex flex-col space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-400">
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Conversation with Gemini
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Compact multi-turn Q&A with your active prompt context.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={chatMessages.length === 0}
                onClick={onClearChat}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3 py-1.5 text-xs font-medium text-slate-300 transition-all hover:border-rose-500/35 hover:bg-rose-500/10 hover:text-rose-200 active:scale-[0.98] disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Chat</span>
              </button>
            </div>

            {/* Chat Message Thread */}
            <div className="max-h-[430px] min-h-[250px] space-y-3.5 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#0B0F19]/75 p-3.5 sm:p-4">
              {chatMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <p className="text-sm font-medium text-slate-200">
                    Start a conversation with Gemini
                  </p>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
                    Ask follow-up questions about your current prompt or request targeted rewrites to send straight to the Builder or Library.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {CHAT_STARTERS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => setChatInput(starter)}
                        className="min-h-[38px] rounded-xl border border-white/[0.08] bg-[#1E293B]/70 px-3 py-1.5 text-xs text-slate-200 transition-all hover:border-indigo-400/40 hover:bg-[#1E293B] hover:text-white active:scale-[0.98]"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                chatMessages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const isReplyCopied = copiedMsgId === msg.id;
                  const isRefinedCopied = copiedRefinedId === msg.id;
                  const isApplied = appliedChatId === msg.id;
                  const isSaved = savedChatId === msg.id;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isUser ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`min-w-0 max-w-[94%] rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-sm ${
                          isUser
                            ? 'border border-indigo-400/30 bg-gradient-to-br from-indigo-600/30 to-violet-600/20 text-slate-100'
                            : msg.isPacingNotice
                            ? 'border border-amber-500/30 bg-amber-500/10 text-amber-200'
                            : 'border border-white/[0.08] bg-[#1E293B]/70 text-slate-200'
                        }`}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-3 text-[11px] text-slate-400">
                          <span className="font-semibold text-slate-200">
                            {isUser ? 'You' : 'Gemini'}
                          </span>
                          {msg.fromCache && (
                            <span className="text-emerald-400">
                              Cached · 0 API calls
                            </span>
                          )}
                        </div>

                        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                          {msg.text}
                        </p>

                        {/* Optional Refined Prompt Block */}
                        {msg.refinedPrompt && (
                          <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#0B0F19]/85 p-3">
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-indigo-300">
                                Refined Prompt{msg.suggestedTitle ? ` · ${msg.suggestedTitle}` : ''}
                              </span>
                            </div>
                            <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-200">
                              {msg.refinedPrompt}
                            </pre>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onApplyChatPrompt(
                                    msg.refinedPrompt!,
                                    msg.suggestedTitle
                                  );
                                  setAppliedChatId(msg.id);
                                  setTimeout(
                                    () => setAppliedChatId((p) => (p === msg.id ? null : p)),
                                    1600
                                  );
                                }}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-3 py-1.5 text-xs font-semibold text-white shadow-[0_0_12px_rgba(99,102,241,0.25)] transition-all hover:brightness-110 active:scale-[0.98] whitespace-nowrap shrink-0"
                              >
                                {isApplied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Applied!</span>
                                  </>
                                ) : (
                                  <>
                                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Use in Builder</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  onSaveChatPromptToLibrary(
                                    msg.refinedPrompt!,
                                    msg.suggestedTitle
                                  );
                                  setSavedChatId(msg.id);
                                  setTimeout(
                                    () => setSavedChatId((p) => (p === msg.id ? null : p)),
                                    1600
                                  );
                                }}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 transition-all hover:border-indigo-400/40 hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0"
                              >
                                {isSaved ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                                    <span className="text-emerald-300">Saved!</span>
                                  </>
                                ) : (
                                  <>
                                    <BookmarkPlus className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                                    <span>Save to Library</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyChatText(
                                    msg.id,
                                    msg.refinedPrompt!,
                                    true
                                  )
                                }
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#111827] px-3 py-1.5 text-xs font-medium text-slate-200 transition-all hover:border-white/[0.16] hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0"
                              >
                                {isRefinedCopied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                                    <span className="text-emerald-300">Copied!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                                    <span>Copy Prompt</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Quick Copy Reply Action */}
                        {!isUser && !msg.isPacingNotice && (
                          <div className="mt-2.5 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyChatText(msg.id, msg.text)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white active:scale-[0.97]"
                            >
                              {isReplyCopied ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                                  <span className="text-emerald-300">Copied!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                                  <span>Copy Reply</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              {isChatting && (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" aria-hidden="true" />
                  <span>Gemini is thinking...</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input Form */}
            <form onSubmit={handleChatSubmit} className="space-y-2">
              <label htmlFor="gemini-chat-input" className="sr-only">
                Message Gemini about your prompt
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="gemini-chat-input"
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask Gemini to refine, critique, or adapt your prompt..."
                  className="min-h-[44px] flex-1 rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || isChatting}
                  aria-disabled={!chatInput.trim() || isChatting || isCoolingDown}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                    isCoolingDown
                      ? 'border border-amber-500/35 bg-amber-500/10 text-amber-300'
                      : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_16px_rgba(99,102,241,0.28)] hover:brightness-110'
                  }`}
                >
                  {isChatting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Sending...</span>
                    </>
                  ) : isCoolingDown ? (
                    <>
                      <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      <span className="font-mono tabular-nums">
                        Wait {cooldownSeconds}s
                      </span>
                    </>
                  ) : (
                    <>
                      {!isAuthenticated ? (
                        <Lock className="h-3.5 w-3.5 text-indigo-200" aria-hidden="true" />
                      ) : (
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Send</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </section>
  );
};
