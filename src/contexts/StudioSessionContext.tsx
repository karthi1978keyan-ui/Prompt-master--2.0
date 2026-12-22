import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import {
  ApiClientError,
  fetchUsageSnapshotApi,
} from '../services/promptApi';
import type { UsageSnapshot } from '../types/studio';
import {
  purgeLegacyUnscopedAiCache,
  setAiCacheOwner,
} from '../utils/aiCache';
import { trackEvent } from '../utils/analytics';

const COOLDOWN_STORAGE_KEY = 'prompt_master_2_cooldown_until_v1';
export const COOLDOWN_SECONDS = 12;

export interface NoticeBanner {
  kind: 'pacing' | 'error';
  text: string;
}

interface StudioSessionContextValue {
  cooldownSeconds: number;
  startCooldown: (seconds?: number) => void;
  buildPacingText: (waitSec: number) => string;
  usageSnapshot: UsageSnapshot | null;
  updateUsageSnapshot: (next?: UsageSnapshot | null) => void;
  notice: NoticeBanner | null;
  setNotice: (next: NoticeBanner | null) => void;
  copiedToast: string | null;
  notifyCopied: (label?: string) => void;
  isUpgradeModalOpen: boolean;
  upgradeFeatureName: string | null;
  openUpgradeModal: (featureLabel?: string) => void;
  closeUpgradeModal: () => void;
  requireSignInForAi: (featureLabel?: string) => boolean;
  handleAiError: (
    err: unknown,
    fallbackText: string,
    onMessageNotice?: (friendlyText: string) => void
  ) => void;
}

const StudioSessionContext = createContext<StudioSessionContextValue | null>(
  null
);

function loadInitialCooldownUntil(): number {
  try {
    const raw = localStorage.getItem(COOLDOWN_STORAGE_KEY);
    if (!raw) return 0;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || ts <= Date.now()) {
      localStorage.removeItem(COOLDOWN_STORAGE_KEY);
      return 0;
    }
    return ts;
  } catch {
    return 0;
  }
}

export const StudioSessionProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, openAuthModal } = useAuth();

  const [cooldownUntil, setCooldownUntil] = useState<number>(() =>
    loadInitialCooldownUntil()
  );
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(() => {
    const initial = loadInitialCooldownUntil();
    return initial > Date.now() ? Math.ceil((initial - Date.now()) / 1000) : 0;
  });
  const [usageSnapshot, setUsageSnapshot] = useState<UsageSnapshot | null>(null);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [copiedToast, setCopiedToast] = useState<string | null>(null);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [upgradeFeatureName, setUpgradeFeatureName] = useState<string | null>(
    null
  );
  const toastTimerRef = useRef<number | null>(null);

  // Immediately isolate AI cache by Firebase UID and clear usage state on account changes
  useEffect(() => {
    purgeLegacyUnscopedAiCache();
    setAiCacheOwner(user?.uid ?? null);
    setNotice(null);

    if (!user) {
      setUsageSnapshot(null);
      return;
    }

    let cancelled = false;
    fetchUsageSnapshotApi()
      .then((snapshot) => {
        if (!cancelled) {
          setUsageSnapshot(snapshot);
        }
      })
      .catch(() => {
        // Non-fatal; usage snapshot updates on next AI call
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  useEffect(() => {
    if (user && isUpgradeModalOpen) {
      setIsUpgradeModalOpen(false);
      setUpgradeFeatureName(null);
    }
  }, [user, isUpgradeModalOpen]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== COOLDOWN_STORAGE_KEY) return;
      const next = e.newValue ? Number(e.newValue) : 0;
      setCooldownUntil(Number.isFinite(next) && next > Date.now() ? next : 0);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!cooldownUntil) {
      setCooldownSeconds(0);
      return;
    }
    const updateRemaining = () => {
      const diffMs = cooldownUntil - Date.now();
      if (diffMs <= 0) {
        setCooldownSeconds(0);
        setCooldownUntil(0);
        try {
          localStorage.removeItem(COOLDOWN_STORAGE_KEY);
        } catch {
          // Ignore storage errors silently
        }
      } else {
        setCooldownSeconds(Math.ceil(diffMs / 1000));
      }
    };
    updateRemaining();
    const timer = setInterval(updateRemaining, 250);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const notifyCopied = useCallback((label = 'Copied!') => {
    setCopiedToast(label);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setCopiedToast(null);
      toastTimerRef.current = null;
    }, 1800);
  }, []);

  const startCooldown = useCallback((seconds = COOLDOWN_SECONDS) => {
    const target = Date.now() + seconds * 1000;
    setCooldownUntil(target);
    setCooldownSeconds(seconds);
    try {
      localStorage.setItem(COOLDOWN_STORAGE_KEY, String(target));
    } catch {
      // Ignore storage errors silently
    }
  }, []);

  const updateUsageSnapshot = useCallback((next?: UsageSnapshot | null) => {
    if (next) {
      setUsageSnapshot(next);
    }
  }, []);

  const buildPacingText = useCallback(
    (waitSec: number) =>
      `Requests are gently pacing to keep Prompt Master free and available for everyone. Please wait ${waitSec}s before starting another AI request — cached results and local tools remain instant.`,
    []
  );

  const openUpgradeModal = useCallback((featureLabel?: string) => {
    const feature = featureLabel || 'AI Feature';
    trackEvent('guest_ai_feature_attempt', { feature });
    setUpgradeFeatureName(feature);
    setIsUpgradeModalOpen(true);
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setIsUpgradeModalOpen(false);
    setUpgradeFeatureName(null);
  }, []);

  const requireSignInForAi = useCallback(
    (featureLabel?: string): boolean => {
      if (user) return true;
      openUpgradeModal(featureLabel);
      return false;
    },
    [user, openUpgradeModal]
  );

  const handleAiError = useCallback(
    (
      err: unknown,
      fallbackText: string,
      onMessageNotice?: (friendlyText: string) => void
    ) => {
      if (err instanceof ApiClientError && err.status === 401) {
        const msg =
          err.message ||
          'Please sign in with Google or Email to use Gemini AI features.';
        openAuthModal(msg);
        setNotice({ kind: 'error', text: msg });
        return;
      }

      if (err instanceof ApiClientError && err.status === 429) {
        const waitSec = err.retryAfterSec || 15;
        if (waitSec <= 120) {
          startCooldown(waitSec);
        }
        const friendly =
          err.message ||
          `Requests are pacing for ${waitSec}s to keep Prompt Master free and available. Please pause briefly and try again.`;
        setNotice({ kind: 'pacing', text: friendly });
        onMessageNotice?.(friendly);
        return;
      }

      const cleanMessage =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error && !err.message.includes('Error:')
          ? err.message
          : fallbackText;

      setNotice({ kind: 'error', text: cleanMessage });
      onMessageNotice?.(cleanMessage);
    },
    [startCooldown, openAuthModal]
  );

  return (
    <StudioSessionContext.Provider
      value={{
        cooldownSeconds,
        startCooldown,
        buildPacingText,
        usageSnapshot,
        updateUsageSnapshot,
        notice,
        setNotice,
        copiedToast,
        notifyCopied,
        isUpgradeModalOpen,
        upgradeFeatureName,
        openUpgradeModal,
        closeUpgradeModal,
        requireSignInForAi,
        handleAiError,
      }}
    >
      {children}
    </StudioSessionContext.Provider>
  );
};

export function useStudioSession(): StudioSessionContextValue {
  const ctx = useContext(StudioSessionContext);
  if (!ctx) {
    throw new Error(
      'useStudioSession must be used inside StudioSessionProvider'
    );
  }
  return ctx;
}
