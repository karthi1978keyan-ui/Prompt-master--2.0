import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogIn, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { trackEvent } from '../utils/analytics';

export const PROMO_NEXT_AT_KEY = 'prompt_master_2_promo_next_at_v1';
export const PROMO_ACTIVE_TAB_KEY = 'prompt_master_2_promo_active_v1';
const INITIAL_DELAY_MS = 5_000;
const DISMISS_COOLDOWN_MS = 5 * 60 * 1000;
const ACTIVE_TAB_TTL_MS = 20_000;

interface PromoSignInPopupProps {
  suppressPopup: boolean;
  onRequestSignIn: () => void;
}

function readStoredNextAt(): number {
  try {
    const raw = localStorage.getItem(PROMO_NEXT_AT_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function isAnotherTabShowingPromo(myTabId: string): boolean {
  try {
    const raw = localStorage.getItem(PROMO_ACTIVE_TAB_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { tabId?: string; updatedAt?: number };
    if (!parsed?.tabId || typeof parsed.updatedAt !== 'number') return false;
    if (parsed.tabId === myTabId) return false;
    return Date.now() - parsed.updatedAt < ACTIVE_TAB_TTL_MS;
  } catch {
    return false;
  }
}

function claimActiveTab(myTabId: string): void {
  try {
    localStorage.setItem(
      PROMO_ACTIVE_TAB_KEY,
      JSON.stringify({ tabId: myTabId, updatedAt: Date.now() })
    );
  } catch {
    // Ignore storage errors
  }
}

function releaseActiveTab(myTabId: string): void {
  try {
    const raw = localStorage.getItem(PROMO_ACTIVE_TAB_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { tabId?: string };
    if (parsed?.tabId === myTabId) {
      localStorage.removeItem(PROMO_ACTIVE_TAB_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearPromoScheduleStorage(): void {
  try {
    localStorage.removeItem(PROMO_NEXT_AT_KEY);
    localStorage.removeItem(PROMO_ACTIVE_TAB_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const PromoSignInPopup: React.FC<PromoSignInPopupProps> = ({
  suppressPopup,
  onRequestSignIn,
}) => {
  const { user, authReady } = useAuth();
  const [visible, setVisible] = useState(false);
  const [scheduleTick, setScheduleTick] = useState(0);
  const tabIdRef = useRef<string>(
    `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const mountTimeRef = useRef<number>(Date.now());
  const visibleRef = useRef(false);
  visibleRef.current = visible;

  // Immediately hide & clear promo schedule whenever user is authenticated
  useEffect(() => {
    if (authReady && user) {
      setVisible(false);
      clearPromoScheduleStorage();
    }
  }, [authReady, user]);

  // Keep active-tab claim fresh while visible & release on close/unload
  useEffect(() => {
    const tabId = tabIdRef.current;
    if (!visible) {
      releaseActiveTab(tabId);
      return;
    }

    claimActiveTab(tabId);
    const heartbeat = window.setInterval(() => {
      claimActiveTab(tabId);
    }, 8_000);

    const handleUnload = () => releaseActiveTab(tabId);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('beforeunload', handleUnload);
      releaseActiveTab(tabId);
    };
  }, [visible]);

  // Sync dismissals & active popup state across browser tabs
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === PROMO_NEXT_AT_KEY) {
        const nextAt = e.newValue ? Number(e.newValue) : 0;
        if (Number.isFinite(nextAt) && nextAt > Date.now()) {
          setVisible(false);
        }
        setScheduleTick((n) => n + 1);
      } else if (e.key === PROMO_ACTIVE_TAB_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as { tabId?: string };
          if (parsed?.tabId && parsed.tabId !== tabIdRef.current && visibleRef.current) {
            setVisible(false);
          }
        } catch {
          // Ignore malformed value
        }
      }
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Schedule appearance (5s after first load, 5m after dismissal)
  useEffect(() => {
    if (!authReady || user || suppressPopup || visible) return;

    const now = Date.now();
    const storedNextAt = readStoredNextAt();

    let delayMs: number;
    if (storedNextAt > now) {
      delayMs = storedNextAt - now;
    } else {
      const elapsedSinceMount = now - mountTimeRef.current;
      delayMs = Math.max(0, INITIAL_DELAY_MS - elapsedSinceMount);
    }

    const timer = window.setTimeout(() => {
      const latestNextAt = readStoredNextAt();
      if (latestNextAt > Date.now()) {
        setScheduleTick((n) => n + 1);
        return;
      }
      if (isAnotherTabShowingPromo(tabIdRef.current)) {
        return;
      }
      claimActiveTab(tabIdRef.current);
      setVisible(true);
      trackEvent('promo_popup_shown');
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [authReady, user, suppressPopup, visible, scheduleTick]);

  const dismissAndSchedule = useCallback((action: 'close_button' | 'maybe_later' | 'sign_in') => {
    const nextAt = Date.now() + DISMISS_COOLDOWN_MS;
    try {
      localStorage.setItem(PROMO_NEXT_AT_KEY, String(nextAt));
    } catch {
      // Ignore storage errors
    }
    releaseActiveTab(tabIdRef.current);
    setVisible(false);
    setScheduleTick((n) => n + 1);

    if (action !== 'sign_in') {
      trackEvent('promo_popup_dismissed', { action });
    }
  }, []);

  const shouldShow = Boolean(authReady && !user && visible);

  return (
    <AnimatePresence>
      {shouldShow && (
        <motion.aside
          role="dialog"
          aria-label="Free Prompt Master account invitation"
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="fixed bottom-4 right-4 left-4 z-30 mx-auto max-w-sm rounded-2xl border border-indigo-400/30 bg-[#111827]/95 p-4 shadow-[0_20px_55px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:left-auto sm:mx-0 sm:w-[370px]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[#6366F1]/25 blur-2xl"
          />

          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_16px_rgba(99,102,241,0.35)]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-100">
                  Unlock Free Gemini AI Tools
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Enjoy offline checks & your local library as a guest, or sign in free to generate, score, test, and chat with Gemini.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => dismissAndSchedule('close_button')}
              aria-label="Close promotional sign-in popup"
              className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative mt-3.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                dismissAndSchedule('sign_in');
                onRequestSignIn();
              }}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-3 py-2 text-xs font-semibold text-white shadow-[0_0_16px_rgba(99,102,241,0.3)] transition-all hover:brightness-110 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sign In / Create Free Account</span>
            </button>

            <button
              type="button"
              onClick={() => dismissAndSchedule('maybe_later')}
              className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-white/[0.1] bg-[#1E293B] px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-white/[0.2] hover:text-white whitespace-nowrap shrink-0"
            >
              Maybe Later
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
