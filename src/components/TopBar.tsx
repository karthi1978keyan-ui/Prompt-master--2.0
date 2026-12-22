import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  Clock,
  LogIn,
  LogOut,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { InspectorTab } from '../types/prompt';
import type { StudioId } from '../types/studio';
import { trackEvent } from '../utils/analytics';

interface TopBarProps {
  activeStudioId: StudioId | null;
  activeStudioName: string;
  activeNav: 'builder' | InspectorTab;
  onNavigatePromptLab: (target: 'builder' | InspectorTab) => void;
  onSelectStudio: (id: StudioId) => void;
  onSavePrompt: () => void;
  isSavedFeedback: boolean;
  hasActiveSavedId: boolean;
  cooldownSeconds: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeStudioId,
  activeStudioName,
  activeNav,
  onNavigatePromptLab,
  onSelectStudio,
  onSavePrompt,
  isSavedFeedback,
  hasActiveSavedId,
  cooldownSeconds,
}) => {
  const { user, authReady, openAuthModal, signOutUser } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const navItems: Array<{ id: 'builder' | InspectorTab; label: string }> = [
    { id: 'builder', label: 'Builder' },
    { id: 'analysis', label: 'Analysis' },
    { id: 'suggestions', label: 'Suggestions' },
    { id: 'test', label: 'Test Output' },
    { id: 'chat', label: 'Gemini Chat' },
  ];

  const userLabel =
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    'Account';
  const userInitial = userLabel.charAt(0).toUpperCase();
  const isPromptLab = activeStudioId === 'prompt-lab';

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0B0F19]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-3 sm:gap-8 sm:px-6">
        {/* Zone 1: Brand Wordmark + Current Studio Breadcrumb */}
        <div className="flex min-w-0 shrink-0 items-center gap-2.5">
          <a
            href="/studios/prompt-lab"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                return;
              }
              e.preventDefault();
              onSelectStudio('prompt-lab');
              onNavigatePromptLab('builder');
            }}
            className="group inline-flex items-center gap-2 rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:gap-2.5"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_16px_rgba(99,102,241,0.35)] transition-transform duration-150 group-hover:scale-105">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-slate-100 sm:text-base">
              Prompt Master 2.0
            </span>
          </a>

          {cooldownSeconds > 0 ? (
            <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-xs font-medium text-amber-300 tabular-nums whitespace-nowrap shrink-0">
              <span className="text-slate-600" aria-hidden="true">·</span>
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>Pacing {cooldownSeconds}s</span>
            </span>
          ) : (
            <span className="hidden md:inline-flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap shrink-0">
              <span className="text-slate-600" aria-hidden="true">/</span>
              <span className="text-slate-200">{activeStudioName}</span>
            </span>
          )}
        </div>

        {/* Zone 2: Single-line Prompt Lab section links (hidden on Coming Soon workspaces) */}
        {isPromptLab ? (
          <nav
            aria-label="Prompt Lab views"
            className="hidden lg:flex items-center gap-5 text-sm font-medium"
          >
            {navItems.map((item) => {
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigatePromptLab(item.id)}
                  className={`relative py-4 text-sm transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-[#6366F1] to-[#8B5CF6]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="hidden lg:block" />
        )}

        {/* Zone 3: Auth Control + Primary Studio Action */}
        <div className="flex items-center gap-2 shrink-0">
          {authReady && !user && (
            <button
              type="button"
              onClick={() => {
                trackEvent('sign_in_clicked', { source: 'topbar' });
                openAuthModal();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1E293B]/85 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-all duration-150 hover:border-indigo-400/50 hover:bg-[#253349] hover:text-white active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:min-h-[40px] sm:px-3"
            >
              <LogIn className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}

          {authReady && user && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1E293B]/85 px-2 py-1.5 text-xs font-medium text-slate-200 transition-all duration-150 hover:border-indigo-400/50 hover:bg-[#253349] hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:min-h-[40px] sm:px-2.5"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500/25 text-[11px] font-semibold text-indigo-200">
                    {userInitial}
                  </span>
                )}
                <span className="hidden max-w-[110px] truncate sm:inline">
                  {userLabel}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-2xl border border-white/[0.1] bg-[#111827] p-2 shadow-[0_20px_50px_rgba(0,0,0,0.65)]"
                >
                  <div className="flex items-center gap-2.5 rounded-xl bg-[#0B0F19]/75 px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
                      <UserIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-100">
                        {user.displayName || 'Signed-in User'}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {user.email || 'Authenticated account'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      setMenuOpen(false);
                      await signOutUser();
                    }}
                    className="mt-1.5 flex min-h-[38px] w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {isPromptLab && (
            <button
              type="button"
              onClick={onSavePrompt}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-2.5 py-1.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.28)] transition-all duration-150 hover:brightness-110 hover:shadow-[0_0_24px_rgba(139,92,246,0.42)] active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F19] sm:min-h-[40px] sm:gap-2 sm:px-4 sm:py-2"
            >
              {isSavedFeedback ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sm:hidden">{hasActiveSavedId ? 'Update' : 'Save'}</span>
                  <span className="hidden sm:inline">
                    {hasActiveSavedId ? 'Update Saved' : 'Save Prompt'}
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
