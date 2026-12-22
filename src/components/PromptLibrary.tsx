import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  Check,
  Copy,
  FolderOpen,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { SavedPrompt } from '../types/prompt';
import { copyToClipboard, formatShortDate } from '../utils/promptHelpers';

interface PromptLibraryProps {
  prompts: SavedPrompt[];
  activePromptId: string | null;
  onOpenPrompt: (item: SavedPrompt) => void;
  onDeletePrompt: (id: string) => void;
  onNewPrompt: () => void;
  onRestoreStarters: () => void;
  onNotifyCopied: (label?: string) => void;
}

export const PromptLibrary: React.FC<PromptLibraryProps> = ({
  prompts,
  activePromptId,
  onOpenPrompt,
  onDeletePrompt,
  onNewPrompt,
  onRestoreStarters,
  onNotifyCopied,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const p of prompts) {
      if (p.category.trim()) set.add(p.category.trim());
    }
    return Array.from(set);
  }, [prompts]);

  const filteredPrompts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return prompts.filter((item) => {
      const matchesCat =
        selectedCategory === 'All' ||
        item.category.toLowerCase() === selectedCategory.toLowerCase();
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.promptText.toLowerCase().includes(q) ||
        item.fields.task.toLowerCase().includes(q) ||
        item.fields.audience.toLowerCase().includes(q)
      );
    });
  }, [prompts, query, selectedCategory]);

  const handleCopy = async (e: React.MouseEvent, item: SavedPrompt) => {
    e.stopPropagation();
    const ok = await copyToClipboard(item.promptText);
    if (ok) {
      setCopiedId(item.id);
      onNotifyCopied('Prompt copied to clipboard');
      setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1600);
    }
  };

  return (
    <aside
      aria-label="Prompt Library"
      className="flex h-full flex-col rounded-2xl border border-white/[0.08] bg-[#111827]/95 shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
    >
      {/* Library header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-400">
            <BookMarked className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100 truncate">
              Prompt Library
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
              {prompts.length} {prompts.length === 1 ? 'prompt' : 'prompts'} saved
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onNewPrompt}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-100 transition-all duration-150 hover:border-indigo-400/40 hover:bg-[#253349] active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <Plus className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
          <span>New</span>
        </button>
      </div>

      {/* Search & Category Filter */}
      <div className="space-y-3 border-b border-white/[0.08] p-3.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved prompts..."
            aria-label="Search saved prompts"
            className="min-h-[40px] w-full rounded-xl border border-white/[0.08] bg-[#1E293B]/75 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 transition-all focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  active
                    ? 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_12px_rgba(99,102,241,0.28)]'
                    : 'bg-[#1E293B]/60 text-slate-400 hover:bg-[#1E293B] hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Prompt List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {filteredPrompts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
            <p className="text-sm font-medium text-slate-200">
              {prompts.length === 0
                ? 'Your prompt library is empty'
                : 'No matching prompts found'}
            </p>
            <p className="mt-1 text-xs text-slate-400 max-w-[220px]">
              {prompts.length === 0
                ? 'Save a draft from the studio or restore starter templates.'
                : 'Try adjusting your search query or category filter.'}
            </p>
            {prompts.length === 0 ? (
              <button
                type="button"
                onClick={onRestoreStarters}
                className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1E293B] px-3.5 py-2 text-xs font-medium text-slate-200 transition-all hover:border-indigo-400/40 hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Load Starter Prompts</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedCategory('All');
                }}
                className="mt-3 text-xs font-medium text-indigo-400 hover:text-indigo-300"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          filteredPrompts.map((item) => {
            const isActive = item.id === activePromptId;
            const isConfirmingDelete = confirmDeleteId === item.id;
            const isCopied = copiedId === item.id;

            return (
              <div
                key={item.id}
                className={`group rounded-xl border p-3.5 transition-all duration-150 ${
                  isActive
                    ? 'border-indigo-500/45 bg-[#1E293B]/85 shadow-[0_0_18px_rgba(99,102,241,0.12)]'
                    : 'border-white/[0.06] bg-[#0B0F19]/45 hover:border-white/[0.12] hover:bg-[#1E293B]/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onOpenPrompt(item)}
                  className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
                >
                  <p
                    className={`truncate text-sm font-semibold ${
                      isActive ? 'text-indigo-300' : 'text-slate-100'
                    }`}
                  >
                    {item.title || 'Untitled Prompt'}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                    <span>{item.category || 'General'}</span>
                    {typeof item.lastScore === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-medium tabular-nums text-emerald-400">
                          {item.lastScore.toFixed(1)}/10
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {formatShortDate(item.updatedAt)}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-400">
                    {item.fields.task || item.promptText}
                  </p>
                </button>

                {/* Direct Tactile Actions */}
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenPrompt(item)}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isActive
                        ? 'bg-indigo-500/15 text-indigo-300'
                        : 'text-indigo-400 hover:bg-indigo-500/10 hover:text-indigo-300'
                    }`}
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isActive ? 'Loaded' : 'Open'}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => handleCopy(e, item)}
                      aria-label={`Copy ${item.title}`}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 transition-all duration-150 hover:bg-white/[0.06] hover:text-white active:scale-[0.97] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeletePrompt(item.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition-all hover:bg-rose-500 active:scale-[0.97] whitespace-nowrap shrink-0"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] rounded-lg px-2 py-1 text-xs font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(item.id);
                        }}
                        aria-label={`Delete ${item.title}`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-400 transition-all duration-150 hover:bg-rose-500/15 hover:text-rose-300 active:scale-[0.97] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
