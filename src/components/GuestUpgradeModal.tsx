import React, { useEffect } from 'react';
import {
  CheckCircle2,
  LogIn,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface GuestUpgradeModalProps {
  isOpen: boolean;
  featureName?: string | null;
  onSignInClick: () => void;
  onClose: () => void;
}

const BENEFITS = [
  'Generate powerful prompts with Gemini.',
  'Improve and analyze prompts.',
  'Get intelligent suggestions.',
  'Test prompts with AI.',
  'Access Gemini Chat.',
];

export const GuestUpgradeModal: React.FC<GuestUpgradeModalProps> = ({
  isOpen,
  featureName,
  onSignInClick,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/70 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-upgrade-title"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-indigo-400/25 bg-[#111827] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-14 -top-14 h-40 w-40 rounded-full bg-[#6366F1]/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-16 -left-16 h-40 w-40 rounded-full bg-[#8B5CF6]/15 blur-3xl"
            />

            {/* Header */}
            <div className="relative flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] text-white shadow-[0_0_18px_rgba(99,102,241,0.38)]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  {featureName && (
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                      {featureName} · Free Account Feature
                    </p>
                  )}
                  <h2
                    id="guest-upgrade-title"
                    className="mt-0.5 text-base font-semibold text-slate-100"
                  >
                    Unlock the Full Power of Prompt Master
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close upgrade message"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="relative space-y-4 p-5">
              <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                This AI-powered feature is available with a free Prompt Master account. Sign in to unlock it and get more from your prompts.
              </p>

              <ul className="space-y-2 rounded-xl border border-white/[0.07] bg-[#0B0F19]/70 p-3.5">
                {BENEFITS.map((benefit) => (
                  <li
                    key={benefit}
                    className="flex items-center gap-2.5 text-xs text-slate-200"
                  >
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-2.5 pt-1 sm:flex-row-reverse">
                <button
                  type="button"
                  onClick={onSignInClick}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.35)] transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:text-sm"
                >
                  <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Sign In / Create Free Account</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/[0.1] bg-[#1E293B] px-4 py-2.5 text-xs font-medium text-slate-200 transition-all duration-150 hover:border-white/[0.2] hover:bg-[#253349] hover:text-white active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-sm"
                >
                  Maybe Later
                </button>
              </div>

              <p className="text-center text-[11px] text-slate-400">
                Your current prompt draft and local library stay intact.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
