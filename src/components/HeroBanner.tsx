import React, { useState } from 'react';
import {
  CheckCircle2,
  Gauge,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { InspectorTab } from '../types/prompt';

interface HeroBannerProps {
  onNavigate: (target: 'builder' | InspectorTab) => void;
}

const HERO_IMAGE_URL =
  'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80';
const PREVIEW_IMAGE_URL =
  'https://raw.githubusercontent.com/karthi1978keyan-ui/Prompt-master-2.0/main/Screenshot_20261209-181954.jpg';

export const HeroBanner: React.FC<HeroBannerProps> = ({ onNavigate }) => {
  const [imageFailed, setImageFailed] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const floatingTiles: Array<{
    title: string;
    detail: string;
    icon: React.ReactNode;
    accentClass: string;
    target: 'builder' | InspectorTab;
  }> = [
    {
      title: 'AI Prompts',
      detail: 'Structured Studio',
      icon: <Wand2 className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />,
      accentClass: 'border-indigo-500/25 bg-indigo-500/10',
      target: 'builder',
    },
    {
      title: 'Score: 9.2/10',
      detail: '5-Axis Rubric',
      icon: <Gauge className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />,
      accentClass: 'border-emerald-500/25 bg-emerald-500/10',
      target: 'analysis',
    },
    {
      title: 'Optimized',
      detail: '1-Call AI Suite',
      icon: <CheckCircle2 className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />,
      accentClass: 'border-violet-500/25 bg-violet-500/10',
      target: 'suggestions',
    },
    {
      title: 'Audience & Tone',
      detail: 'Dynamic Context',
      icon: (
        <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
      ),
      accentClass: 'border-indigo-400/25 bg-indigo-500/10',
      target: 'builder',
    },
  ];

  return (
    <section
      aria-label="Prompt Master 2.0 overview"
      className="mx-auto max-w-[1600px] px-4 pt-3.5 sm:px-6 sm:pt-5"
    >
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#111827] shadow-[0_18px_50px_rgba(0,0,0,0.48)]">
        {/* Permanent Inline SVG / Obsidian-Indigo Fallback & Ambient Layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#0B0F19]"
        >
          <svg
            className="h-full w-full opacity-80"
            viewBox="0 0 1200 320"
            preserveAspectRatio="none"
          >
            <defs>
              <radialGradient id="pm-glow-a" cx="20%" cy="25%" r="55%">
                <stop offset="0%" stopColor="#6366F1" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#0B0F19" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="pm-glow-b" cx="82%" cy="65%" r="55%">
                <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#0B0F19" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="pm-wave" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#6366F1" stopOpacity="0.22" />
                <stop offset="50%" stopColor="#8B5CF6" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#1E293B" stopOpacity="0.05" />
              </linearGradient>
            </defs>
            <rect width="1200" height="320" fill="#0B0F19" />
            <rect width="1200" height="320" fill="url(#pm-glow-a)" />
            <rect width="1200" height="320" fill="url(#pm-glow-b)" />
            <path
              d="M0,220 C220,120 420,280 680,170 C910,72 1060,210 1200,130 L1200,320 L0,320 Z"
              fill="url(#pm-wave)"
            />
            <path
              d="M0,260 C260,180 510,300 780,195 C980,118 1100,220 1200,180"
              fill="none"
              stroke="rgba(139,92,246,0.28)"
              strokeWidth="1.5"
            />
          </svg>
        </div>

        {/* High-Tech Abstract Graphic Backdrop */}
        {!imageFailed && (
          <img
            src={HERO_IMAGE_URL}
            alt="Abstract deep obsidian, indigo, and violet fluid digital art"
            referrerPolicy="no-referrer"
            loading="eager"
            decoding="async"
            onError={() => setImageFailed(true)}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-50 mix-blend-screen"
          />
        )}

        {/* Measured Contrast Scrim & Subtle Ambient Edge Lighting */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0F19]/92 via-[#0B0F19]/75 to-[#0B0F19]/88"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-[#6366F1]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-10 h-64 w-64 rounded-full bg-[#8B5CF6]/20 blur-3xl"
        />

        {/* Glassmorphic Foreground Panel */}
        <div className="relative z-10 flex flex-col gap-5 bg-[#0B0F19]/40 p-4 backdrop-blur-md sm:p-6 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          {/* Left: Futuristic Badge, Tagline & Floating Quick-Jump Tiles */}
          <div className="min-w-0 flex-1 space-y-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/35 bg-gradient-to-r from-[#6366F1]/25 to-[#8B5CF6]/25 px-3 py-1.5 font-mono text-xs font-semibold tracking-wider text-indigo-100 shadow-[0_0_22px_rgba(99,102,241,0.35)]">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
                  <span>PROMPT MASTER 2.0</span>
                </span>
                <span className="font-mono text-[11px] font-medium tracking-[0.16em] text-violet-300/95">
                  ENGINEER • REFINE • CONVERSE
                </span>
              </div>

              <div className="space-y-2">
                <h1 className="max-w-2xl text-xl font-semibold leading-tight tracking-tight text-slate-100 sm:text-2xl lg:text-[26px]">
                  Prompt Master 2.0
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  The AI productivity workstation for creators, developers, and learners. Engineer and score prompts, draft writing, generate and debug code, and study interactively with Gemini.
                </p>
              </div>
            </div>

            {/* Floating High-Tech UI Elements */}
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5 xl:grid-cols-4">
              {floatingTiles.map((tile) => (
                <button
                  key={tile.title}
                  type="button"
                  onClick={() => onNavigate(tile.target)}
                  className="group flex min-h-[44px] min-w-0 items-center gap-2 rounded-xl border border-white/[0.1] bg-[#111827]/75 px-2.5 py-2 text-left backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.3)] transition-all duration-150 hover:-translate-y-0.5 hover:border-indigo-400/40 hover:bg-[#1E293B]/80 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:gap-2.5 sm:px-3 sm:py-2.5"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border sm:h-7 sm:w-7 ${tile.accentClass}`}
                  >
                    {tile.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-[11px] font-semibold text-slate-100 sm:text-xs ${
                        tile.title.includes('9.2/10')
                          ? 'font-mono tabular-nums'
                          : ''
                      }`}
                    >
                      {tile.title}
                    </p>
                    <p className="truncate text-[10px] text-slate-400 sm:text-[11px]">
                      {tile.detail}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Right: Prompt Master 2.0 Interface Preview Card */}
          <div className="mx-auto w-full max-w-[280px] shrink-0 sm:max-w-[300px] lg:mx-0 lg:w-[205px] xl:w-[225px]">
            <div className="overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0F19]/80 p-1.5 shadow-[0_14px_36px_rgba(99,102,241,0.22)]">
              {!previewFailed ? (
                <img
                  src={PREVIEW_IMAGE_URL}
                  alt="Prompt Master 2.0 interface preview"
                  referrerPolicy="no-referrer"
                  loading="eager"
                  decoding="async"
                  onError={() => setPreviewFailed(true)}
                  className="block h-auto w-full rounded-xl object-cover"
                />
              ) : (
                <div className="flex aspect-[438/517] w-full flex-col items-center justify-center rounded-xl bg-gradient-to-br from-[#1E293B] via-[#111827] to-[#0B0F19] p-4 text-center">
                  <Sparkles className="h-6 w-6 text-indigo-400" aria-hidden="true" />
                  <p className="mt-2 text-xs font-medium text-slate-200">
                    Prompt Master 2.0
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Interface Preview
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
