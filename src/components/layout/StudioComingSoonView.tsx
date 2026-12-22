import React from 'react';
import { CheckCircle2, Clock3, ShieldCheck } from 'lucide-react';
import type { StudioDefinition } from '../../types/studio';

interface StudioComingSoonViewProps {
  studio: StudioDefinition;
}

export const StudioComingSoonView: React.FC<StudioComingSoonViewProps> = ({
  studio,
}) => {
  return (
    <div className="mx-auto max-w-[1000px] px-4 py-6 sm:px-6 sm:py-8">
      <section
        aria-labelledby="studio-coming-soon-heading"
        className="rounded-2xl border border-white/[0.08] bg-[#111827] p-6 sm:p-8"
      >
        <div className="border-b border-white/[0.08] pb-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-medium text-indigo-300">Prompt Master 2.0</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-amber-300">Coming Soon</span>
            <span aria-hidden="true">·</span>
            <span>Unfinished Workspace</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-400">
              {studio.routePath}
            </span>
          </div>

          <h1
            id="studio-coming-soon-heading"
            className="mt-3 text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl"
          >
            {studio.name} — Coming Soon
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
            {studio.tagline}
          </p>

          <p className="mt-3 max-w-2xl rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-100 sm:text-sm">
            This studio workspace is currently unfinished and not yet active. You are viewing the dedicated {studio.name} route ({studio.routePath}). Switch to any studio using the navigation rail at any time.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Planned Offline & Guest Tools
            </h2>
            <ul className="space-y-2.5 text-xs text-slate-300">
              {studio.offlineTools.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Planned Gemini AI Capabilities
            </h2>
            <ul className="space-y-2.5 text-xs text-slate-300">
              {studio.aiCapabilities.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Clock3
                    className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-xl border border-white/[0.08] bg-[#0B0F19]/80 px-4 py-3 text-xs text-slate-300">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300"
            aria-hidden="true"
          />
          <div>
            <p className="font-medium text-slate-200">Development Status</p>
            <p className="mt-0.5 leading-relaxed text-slate-400">
              {studio.freeTierNote} Interactive tools for {studio.name} will launch in this workspace once Phase {studio.phase} is built.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
