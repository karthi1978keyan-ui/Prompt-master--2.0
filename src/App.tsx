import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { GuestUpgradeModal } from './components/GuestUpgradeModal';
import { StudioNotFoundView } from './components/layout/StudioNotFoundView';
import { StudioSidebar } from './components/layout/StudioSidebar';
import { PromoSignInPopup } from './components/PromoSignInPopup';
import { TopBar } from './components/TopBar';
import { useAuth } from './contexts/AuthContext';
import {
  StudioSessionProvider,
  useStudioSession,
} from './contexts/StudioSessionContext';
import { getStudioById } from './studios/registry';
import { StudioWorkspaceView } from './studios/StudioWorkspaceRouter';
import type { InspectorTab, MobileSection } from './types/prompt';
import type { StudioId } from './types/studio';
import { trackEvent } from './utils/analytics';
import {
  getCanonicalPathForStudio,
  resolveStudioRoute,
  type ResolvedStudioRoute,
} from './utils/studioRouter';

function readInitialRoute(): ResolvedStudioRoute {
  try {
    return resolveStudioRoute(window.location.pathname, window.location.hash);
  } catch {
    return { kind: 'studio', studioId: 'prompt-lab' };
  }
}

function AppWorkspace() {
  const { isAuthModalOpen, openAuthModal } = useAuth();
  const {
    cooldownSeconds,
    copiedToast,
    isUpgradeModalOpen,
    upgradeFeatureName,
    closeUpgradeModal,
  } = useStudioSession();

  const [route, setRoute] = useState<ResolvedStudioRoute>(() =>
    readInitialRoute()
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('analysis');
  const [mobileSection, setMobileSection] = useState<MobileSection>('builder');
  const [activeNav, setActiveNav] = useState<'builder' | InspectorTab>('builder');

  const saveHandlerRef = useRef<() => void>(() => {});
  const [hasActiveSavedId, setHasActiveSavedId] = useState(false);
  const [isSavedFeedback, setIsSavedFeedback] = useState(false);

  const registerSaveHandler = useCallback(
    (handler: () => void, activeId: boolean, savedFeedback: boolean) => {
      saveHandlerRef.current = handler;
      setHasActiveSavedId(activeId);
      setIsSavedFeedback(savedFeedback);
    },
    []
  );

  // Sync browser Back/Forward (popstate) and legacy #studio= hash changes
  useEffect(() => {
    const syncFromLocation = () => {
      setRoute(readInitialRoute());
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  // Keep document title reflecting Prompt Master 2.0 and the active studio route
  useEffect(() => {
    if (route.kind === 'not-found') {
      document.title = 'Route Not Found — Prompt Master 2.0';
      return;
    }
    const studio = getStudioById(route.studioId);
    document.title =
      route.studioId === 'prompt-lab'
        ? 'Prompt Master 2.0 - AI Prompt, Code & Learning Studio'
        : `${studio.name} — Prompt Master 2.0`;
  }, [route]);

  const handleSelectStudio = useCallback((studioId: StudioId) => {
    setRoute({ kind: 'studio', studioId });
    trackEvent('studio_selected', { studio: studioId });
    try {
      const targetPath = getCanonicalPathForStudio(studioId);
      if (
        window.location.pathname !== targetPath ||
        Boolean(window.location.hash)
      ) {
        window.history.pushState({ studioId }, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      // Ignore history/scroll errors
    }
  }, []);

  const handleNavigatePromptLab = useCallback((target: 'builder' | InspectorTab) => {
    setActiveNav(target);
    if (target === 'builder') {
      setMobileSection('builder');
    } else {
      setInspectorTab(target);
      setMobileSection('inspector');
    }
  }, []);

  const activeStudioId = route.kind === 'studio' ? route.studioId : null;
  const activeStudioName =
    route.kind === 'studio'
      ? getStudioById(route.studioId).name
      : 'Route Not Found';

  return (
    <div id="top" className="min-h-screen bg-[#0B0F19] text-slate-100">
      <TopBar
        activeStudioId={activeStudioId}
        activeStudioName={activeStudioName}
        activeNav={activeNav}
        onNavigatePromptLab={handleNavigatePromptLab}
        onSelectStudio={handleSelectStudio}
        onSavePrompt={() => saveHandlerRef.current()}
        isSavedFeedback={isSavedFeedback}
        hasActiveSavedId={hasActiveSavedId}
        cooldownSeconds={cooldownSeconds}
      />

      <div className="flex min-h-[calc(100vh-56px)] flex-col xl:flex-row">
        <StudioSidebar
          activeStudioId={activeStudioId}
          onSelectStudio={handleSelectStudio}
        />

        <main className="min-w-0 flex-1">
          {route.kind === 'studio' ? (
            <StudioWorkspaceView
              studioId={route.studioId}
              promptLabProps={{
                activeNav,
                inspectorTab,
                mobileSection,
                onNavigate: handleNavigatePromptLab,
                onMobileSectionChange: setMobileSection,
                onInspectorTabChange: setInspectorTab,
                registerSaveHandler,
              }}
            />
          ) : (
            <StudioNotFoundView
              pathname={route.pathname}
              onSelectStudio={handleSelectStudio}
            />
          )}
        </main>
      </div>

      <GuestUpgradeModal
        isOpen={isUpgradeModalOpen}
        featureName={upgradeFeatureName}
        onSignInClick={() => {
          closeUpgradeModal();
          trackEvent('sign_in_clicked', { source: 'upgrade_modal' });
          openAuthModal(
            'Sign in with Google or a free Email/Password account to unlock Gemini AI features.'
          );
        }}
        onClose={closeUpgradeModal}
      />

      <PromoSignInPopup
        suppressPopup={isUpgradeModalOpen || isAuthModalOpen}
        onRequestSignIn={() => {
          trackEvent('sign_in_clicked', { source: 'promo_popup' });
          openAuthModal(
            'Create a free Prompt Master account or sign in to unlock all Gemini AI features.'
          );
        }}
      />

      <AuthModal />

      {copiedToast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-emerald-500/35 bg-[#111827]/95 px-4 py-2.5 text-xs font-medium text-slate-100 shadow-[0_12px_32px_rgba(0,0,0,0.5)] backdrop-blur-md"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span>{copiedToast}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <StudioSessionProvider>
      <AppWorkspace />
    </StudioSessionProvider>
  );
}
