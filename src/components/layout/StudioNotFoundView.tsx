import React from 'react';
import { STUDIOS_REGISTRY } from '../../studios/registry';
import type { StudioId } from '../../types/studio';

interface StudioNotFoundViewProps {
  pathname: string;
  onSelectStudio: (id: StudioId) => void;
}

export const StudioNotFoundView: React.FC<StudioNotFoundViewProps> = ({
  pathname,
  onSelectStudio,
}) => {
  return (
    <div className="mx-auto max-w-[900px] px-4 py-8 sm:px-6">
      <section
        aria-labelledby="studio-not-found-heading"
        className="rounded-2xl border border-white/[0.08] bg-[#111827] p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span className="font-medium text-indigo-300">Prompt Master 2.0</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-rose-300">404 Route Not Found</span>
        </div>

        <h1
          id="studio-not-found-heading"
          className="mt-3 text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl"
        >
          Workspace route not found
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          No studio exists at{' '}
          <code className="rounded bg-[#0B0F19] px-1.5 py-0.5 font-mono text-xs text-slate-200">
            {pathname}
          </code>
          . Choose a studio workspace below to open its dedicated route.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {STUDIOS_REGISTRY.map((studio) => (
            <a
              key={studio.id}
              href={studio.routePath}
              onClick={(e) => {
                e.preventDefault();
                onSelectStudio(studio.id);
              }}
              className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0F19]/80 px-4 py-2.5 text-xs transition-colors hover:border-indigo-400/45 hover:bg-[#1E293B]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <span className="font-medium text-slate-100">{studio.name}</span>
              <span className="shrink-0 text-slate-400">
                {studio.status === 'active' ? 'Active' : 'Coming Soon'}
              </span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
};
