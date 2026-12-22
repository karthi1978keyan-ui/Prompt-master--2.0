import React, { useEffect, useRef } from 'react';
import {
  BookOpenCheck,
  Code2,
  FileText,
  GitBranch,
  MessageSquare,
  Palette,
  PenLine,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useStudioSession } from '../../contexts/StudioSessionContext';
import { STUDIOS_REGISTRY } from '../../studios/registry';
import type { StudioId } from '../../types/studio';

interface StudioSidebarProps {
  activeStudioId: StudioId | null;
  onSelectStudio: (id: StudioId) => void;
}

const STUDIO_ICONS: Record<StudioId, React.ReactNode> = {
  'prompt-lab': <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />,
  chat: <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />,
  writing: <PenLine className="h-4 w-4 shrink-0" aria-hidden="true" />,
  coding: <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />,
  learning: <BookOpenCheck className="h-4 w-4 shrink-0" aria-hidden="true" />,
  documents: <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />,
  creative: <Palette className="h-4 w-4 shrink-0" aria-hidden="true" />,
  workflow: <GitBranch className="h-4 w-4 shrink-0" aria-hidden="true" />,
};

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
  activeStudioId,
  onSelectStudio,
}) => {
  const { user } = useAuth();
  const { usageSnapshot } = useStudioSession();
  const activeMobileLinkRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (activeMobileLinkRef.current && typeof activeMobileLinkRef.current.scrollIntoView === 'function') {
      activeMobileLinkRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [activeStudioId]);

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    studioId: StudioId
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onSelectStudio(studioId);
  };

  return (
    <>
      {/* Mobile / Tablet Studio Switcher (< xl) */}
      <nav
        aria-label="Prompt Master 2.0 studios (mobile)"
        className="border-b border-white/[0.08] bg-[#0B0F19]/95 px-3 py-2 xl:hidden"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {STUDIOS_REGISTRY.map((studio) => {
            const isActive = studio.id === activeStudioId;
            return (
              <a
                key={studio.id}
                ref={isActive ? activeMobileLinkRef : null}
                href={studio.routePath}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => handleLinkClick(e, studio.id)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'border-indigo-400/50 bg-gradient-to-r from-[#6366F1]/25 to-[#8B5CF6]/20 text-white'
                    : 'border-white/[0.08] bg-[#111827] text-slate-400 hover:border-white/[0.16] hover:text-slate-100'
                }`}
              >
                <span className={isActive ? 'text-indigo-300' : 'text-slate-400'}>
                  {STUDIO_ICONS[studio.id]}
                </span>
                <span>{studio.shortName}</span>
                {studio.status === 'planned' && (
                  <span className="text-[11px] text-slate-400">· Soon</span>
                )}
              </a>
            );
          })}
        </div>
      </nav>

      {/* Desktop Left Studio Rail (>= xl) */}
      <aside
        aria-label="Prompt Master 2.0 studios (desktop)"
        className="hidden xl:flex xl:w-[244px] xl:shrink-0 xl:flex-col xl:justify-between xl:border-r xl:border-white/[0.08] xl:bg-[#0B0F19]/90 xl:p-3.5"
      >
        <div className="space-y-4">
          <div className="px-2">
            <p className="text-xs font-semibold text-slate-200">AI Studios</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Platform Workspaces
            </p>
          </div>

          <nav className="space-y-1">
            {STUDIOS_REGISTRY.map((studio) => {
              const isActive = studio.id === activeStudioId;
              return (
                <a
                  key={studio.id}
                  href={studio.routePath}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={(e) => handleLinkClick(e, studio.id)}
                  className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    isActive
                      ? 'border-indigo-400/45 bg-gradient-to-r from-[#6366F1]/20 to-[#8B5CF6]/15 text-white'
                      : 'border-transparent text-slate-400 hover:border-white/[0.06] hover:bg-[#111827] hover:text-slate-100'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={isActive ? 'text-indigo-300' : 'text-slate-400'}
                    >
                      {STUDIO_ICONS[studio.id]}
                    </span>
                    <span className="truncate">{studio.name}</span>
                  </span>

                  <span
                    className={`shrink-0 text-[11px] tabular-nums ${
                      studio.status === 'active'
                        ? 'text-emerald-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {studio.status === 'active' ? 'Live' : 'Soon'}
                  </span>
                </a>
              );
            })}
          </nav>
        </div>

        {/* Real Free-Tier Usage Summary (strictly real numbers, zero fake telemetry) */}
        <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#111827]/90 p-3 text-xs">
          <p className="font-semibold text-slate-200">
            {user ? 'Free-Tier AI Allowance' : 'Guest Mode Active'}
          </p>
          {user ? (
            <div className="mt-2 space-y-1 text-[11px] text-slate-400">
              <div className="flex items-center justify-between tabular-nums">
                <span>Hourly runs</span>
                <span className="font-mono text-slate-200">
                  {usageSnapshot
                    ? `${usageSnapshot.hourlyUsed} / ${usageSnapshot.hourlyLimit}`
                    : '0 / 30'}
                </span>
              </div>
              <div className="flex items-center justify-between tabular-nums">
                <span>Daily runs</span>
                <span className="font-mono text-slate-200">
                  {usageSnapshot
                    ? `${usageSnapshot.dailyUsed} / ${usageSnapshot.dailyLimit}`
                    : '0 / 100'}
                </span>
              </div>
              <p className="pt-1 text-[10px] leading-relaxed text-slate-500">
                Cached responses do not count toward pacing or free-tier limits.
              </p>
            </div>
          ) : (
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
              Browse all studios and use local tools freely. Sign in free to run Gemini AI features.
            </p>
          )}
        </div>
      </aside>
    </>
  );
};
