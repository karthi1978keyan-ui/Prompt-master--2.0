import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  Clock,
  Copy,
  FilePlus2,
  Gauge,
  Loader2,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Terminal,
  Wand2,
} from 'lucide-react';
import {
  AUDIENCE_PRESETS,
  OUTPUT_FORMAT_PRESETS,
  TONE_PRESETS,
} from '../data/starterPrompts';
import type { PromptChangeItem, PromptFields } from '../types/prompt';
import {
  composeDraftFromFields,
  copyToClipboard,
  countWords,
  estimateTokens,
  extractTemplateVariables,
} from '../utils/promptHelpers';

interface PromptBuilderProps {
  title: string;
  category: string;
  fields: PromptFields;
  promptText: string;
  previousPromptText: string | null;
  rationale: string | null;
  changesSummary: PromptChangeItem[];
  lastResultFromCache: boolean;
  isGenerating: boolean;
  isImproving: boolean;
  cooldownSeconds: number;
  hasActiveSavedId: boolean;
  onTitleChange: (title: string) => void;
  onCategoryChange: (category: string) => void;
  onFieldChange: (field: keyof PromptFields, value: string) => void;
  onPromptTextChange: (text: string) => void;
  onGenerate: (extraNotes?: string) => void;
  onImprove: (goal?: string) => void;
  onLocalCheck: () => void;
  onRevertImprove: () => void;
  onSaveAsNew: () => void;
  onResetDraft: () => void;
  onNotifyCopied: (label?: string) => void;
  isAuthenticated: boolean;
}

const CATEGORIES = [
  'Engineering',
  'Product',
  'Operations',
  'Marketing',
  'Research',
  'Writing',
  'General',
];

export const PromptBuilder: React.FC<PromptBuilderProps> = ({
  title,
  category,
  fields,
  promptText,
  previousPromptText,
  rationale,
  changesSummary,
  lastResultFromCache,
  isGenerating,
  isImproving,
  cooldownSeconds,
  hasActiveSavedId,
  onTitleChange,
  onCategoryChange,
  onFieldChange,
  onPromptTextChange,
  onGenerate,
  onImprove,
  onLocalCheck,
  onRevertImprove,
  onSaveAsNew,
  onResetDraft,
  onNotifyCopied,
  isAuthenticated,
}) => {
  const [copied, setCopied] = useState(false);
  const [showGuidanceInput, setShowGuidanceInput] = useState(false);
  const [guidanceText, setGuidanceText] = useState('');

  const detectedVars = useMemo(
    () => extractTemplateVariables(promptText),
    [promptText]
  );

  const wordCount = useMemo(() => countWords(promptText), [promptText]);
  const tokenEstimate = useMemo(() => estimateTokens(promptText), [promptText]);

  const handleCopyPrompt = async () => {
    if (!promptText.trim()) return;
    const ok = await copyToClipboard(promptText);
    if (ok) {
      setCopied(true);
      onNotifyCopied('Prompt draft copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleSyncFromFields = () => {
    const composed = composeDraftFromFields(fields);
    if (composed) {
      onPromptTextChange(composed);
    }
  };

  const canGenerate = Boolean(fields.task.trim() || fields.context.trim());
  const canImprove = Boolean(promptText.trim());
  const isBusy = isGenerating || isImproving;
  const isCoolingDown = cooldownSeconds > 0;

  return (
    <section
      aria-label="Prompt Builder"
      className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#111827]/95 shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
    >
      {/* Document Title & Category Row */}
      <div className="flex flex-col gap-3 border-b border-white/[0.08] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Untitled Prompt"
            aria-label="Prompt title"
            className="min-h-[42px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2 text-sm font-semibold text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 sm:max-w-xs"
          />
          <select
            value={category}
            onChange={(e) => onCategoryChange(e.target.value)}
            aria-label="Prompt category"
            className="min-h-[42px] rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3 py-2 text-xs font-medium text-slate-200 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 sm:w-36"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasActiveSavedId && (
            <button
              type="button"
              onClick={onSaveAsNew}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B] px-3.5 py-2 text-xs font-medium text-slate-200 transition-all duration-150 hover:border-indigo-400/40 hover:bg-[#253349] hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
              <span>Save Copy</span>
            </button>
          )}
          <button
            type="button"
            onClick={onResetDraft}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B]/60 px-3.5 py-2 text-xs font-medium text-slate-300 transition-all duration-150 hover:border-white/[0.15] hover:bg-[#1E293B] hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Structured Prompt Specification Fields */}
      <div className="border-b border-white/[0.08] p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-400">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Prompt Parameters
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Generate or improve populates draft, score, suggestions, and sample output in a single batched AI call.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSyncFromFields}
            disabled={!canGenerate && !fields.audience && !fields.tone && !fields.outputFormat}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition-all duration-150 hover:border-indigo-400/40 hover:bg-[#1E293B] hover:text-white active:scale-[0.98] disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <ArrowDownToLine className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
            <span>Insert Fields</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Audience */}
          <div className="space-y-1.5">
            <label
              htmlFor="field-audience"
              className="block text-xs font-medium text-slate-300"
            >
              Audience
            </label>
            <input
              id="field-audience"
              type="text"
              value={fields.audience}
              onChange={(e) => onFieldChange('audience', e.target.value)}
              placeholder="e.g. Senior Backend Engineers"
              className="min-h-[42px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {AUDIENCE_PRESETS.slice(0, 3).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onFieldChange('audience', preset)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                    fields.audience === preset
                      ? 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200'
                      : 'border-white/[0.06] bg-[#1E293B]/50 text-slate-400 hover:border-white/[0.14] hover:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Tone */}
          <div className="space-y-1.5">
            <label
              htmlFor="field-tone"
              className="block text-xs font-medium text-slate-300"
            >
              Tone
            </label>
            <input
              id="field-tone"
              type="text"
              value={fields.tone}
              onChange={(e) => onFieldChange('tone', e.target.value)}
              placeholder="e.g. Direct & Analytical"
              className="min-h-[42px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {TONE_PRESETS.slice(0, 3).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onFieldChange('tone', preset)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                    fields.tone === preset
                      ? 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200'
                      : 'border-white/[0.06] bg-[#1E293B]/50 text-slate-400 hover:border-white/[0.14] hover:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Output Format */}
          <div className="space-y-1.5">
            <label
              htmlFor="field-format"
              className="block text-xs font-medium text-slate-300"
            >
              Output Format
            </label>
            <input
              id="field-format"
              type="text"
              value={fields.outputFormat}
              onChange={(e) => onFieldChange('outputFormat', e.target.value)}
              placeholder="e.g. Structured Markdown or JSON"
              className="min-h-[42px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {OUTPUT_FORMAT_PRESETS.slice(0, 3).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onFieldChange('outputFormat', preset)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                    fields.outputFormat === preset
                      ? 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200'
                      : 'border-white/[0.06] bg-[#1E293B]/50 text-slate-400 hover:border-white/[0.14] hover:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Context & Task */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="field-context"
              className="block text-xs font-medium text-slate-300"
            >
              Context
            </label>
            <textarea
              id="field-context"
              rows={3}
              value={fields.context}
              onChange={(e) => onFieldChange('context', e.target.value)}
              placeholder="Describe background, system constraints, domain knowledge, or data sources..."
              className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="field-task"
              className="block text-xs font-medium text-slate-300"
            >
              Task
            </label>
            <textarea
              id="field-task"
              rows={3}
              value={fields.task}
              onChange={(e) => onFieldChange('task', e.target.value)}
              placeholder="State the exact job to perform, key steps, and success criteria..."
              className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
          </div>
        </div>

        {/* Optional Guidance Toggle */}
        {showGuidanceInput && (
          <div className="mt-4">
            <label
              htmlFor="field-guidance"
              className="block text-xs font-medium text-slate-300"
            >
              Steering Instructions (Optional)
            </label>
            <input
              id="field-guidance"
              type="text"
              value={guidanceText}
              onChange={(e) => setGuidanceText(e.target.value)}
              placeholder="e.g. Enforce strict edge-case guardrails, keep output under 300 words..."
              className="mt-1.5 min-h-[42px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
            />
          </div>
        )}

        {/* Primary AI Generation & Improvement Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!canGenerate || isBusy}
              aria-disabled={!canGenerate || isBusy || isCoolingDown}
              onClick={() => onGenerate(guidanceText)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4.5 py-2 text-sm font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                isCoolingDown
                  ? 'border border-amber-500/35 bg-amber-500/10 text-amber-300'
                  : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_20px_rgba(99,102,241,0.3)] hover:brightness-110 hover:shadow-[0_0_24px_rgba(139,92,246,0.45)]'
              }`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Generating Suite...</span>
                </>
              ) : isCoolingDown ? (
                <>
                  <Clock className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    Generate ({cooldownSeconds}s)
                  </span>
                </>
              ) : (
                <>
                  {!isAuthenticated ? (
                    <Lock className="h-3.5 w-3.5 text-indigo-200" aria-hidden="true" />
                  ) : (
                    <Wand2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Generate Prompt</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!canImprove || isBusy}
              aria-disabled={!canImprove || isBusy || isCoolingDown}
              onClick={() => onImprove(guidanceText)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                isCoolingDown
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-white/[0.1] bg-[#1E293B] text-slate-100 hover:border-indigo-400/40 hover:bg-[#253349]'
              }`}
            >
              {isImproving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Improving...</span>
                </>
              ) : isCoolingDown ? (
                <>
                  <Clock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    Improve ({cooldownSeconds}s)
                  </span>
                </>
              ) : (
                <>
                  {!isAuthenticated && (
                    <Lock className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                  )}
                  <span>Improve Draft</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!canImprove}
              onClick={onLocalCheck}
              title="Run an instant heuristic score and check locally with zero API calls"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B]/65 px-3.5 py-2 text-xs font-medium text-slate-200 transition-all duration-150 hover:border-emerald-500/40 hover:bg-[#1E293B] hover:text-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <Gauge className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Instant Local Check</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowGuidanceInput((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-[#1E293B]/70 hover:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showGuidanceInput ? 'Hide Steering' : 'Add Steering'}</span>
          </button>
        </div>

        {!isAuthenticated && (
          <p className="mt-2.5 text-[11px] text-slate-400">
            <span className="text-emerald-400 font-medium">Open to guests:</span>{' '}
            Instant Local Check, presets, and local library.{' '}
            <span className="text-indigo-300 font-medium">Free account:</span>{' '}
            unlocks Gemini Generate & Improve.
          </p>
        )}
      </div>

      {/* Live Prompt Editor */}
      <div className="flex flex-col p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-500/20 bg-indigo-500/10 text-indigo-400">
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <label
              htmlFor="prompt-editor"
              className="text-sm font-semibold text-slate-100"
            >
              Prompt Draft
            </label>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {wordCount} words · ~{tokenEstimate} tokens
            </span>
            {lastResultFromCache && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  Cached · 0 API calls
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {previousPromptText !== null && (
              <button
                type="button"
                onClick={onRevertImprove}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 transition-all hover:border-white/[0.16] hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Undo Rewrite</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyPrompt}
              disabled={!promptText.trim()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B] px-3.5 py-1.5 text-xs font-medium text-slate-100 transition-all duration-150 hover:border-indigo-400/40 hover:bg-[#253349] active:scale-[0.98] disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {copied ? (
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

        <textarea
          id="prompt-editor"
          rows={13}
          value={promptText}
          onChange={(e) => onPromptTextChange(e.target.value)}
          placeholder="Write your prompt directly here, or fill the parameters above and click Generate Prompt..."
          className="w-full resize-y rounded-xl border border-white/[0.08] bg-[#0B0F19]/85 p-4 font-mono text-[13px] leading-relaxed text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
        />

        {/* Detected Variables line */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div>
            {detectedVars.length > 0 ? (
              <span>
                Detected placeholders:{' '}
                <span className="font-mono text-indigo-300">
                  {detectedVars.map((v) => `{{${v}}}`).join(', ')}
                </span>
              </span>
            ) : (
              <span>
                Tip: Use <span className="font-mono text-indigo-300">{'{{variable}}'}</span> syntax for reusable dynamic inputs.
              </span>
            )}
          </div>
          <span className="font-mono tabular-nums">{promptText.length} chars</span>
        </div>

        {/* AI Generation Rationale */}
        {rationale && (
          <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#0B0F19]/65 px-4 py-3">
            <p className="text-xs font-semibold text-slate-200">Prompt Strategy</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">{rationale}</p>
          </div>
        )}

        {/* AI Improvement Breakdown */}
        {changesSummary.length > 0 && (
          <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#0B0F19]/65 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-100">
                Refinements Applied
              </p>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {changesSummary.length} changes
              </span>
            </div>
            <div className="mt-3 divide-y divide-white/[0.06]">
              {changesSummary.map((item, idx) => (
                <div key={`${item.area}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                  <p className="text-xs font-semibold text-indigo-300">{item.area}</p>
                  <p className="mt-0.5 text-xs text-slate-200">{item.change}</p>
                  <p className="mt-0.5 text-xs text-slate-400">{item.impact}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
