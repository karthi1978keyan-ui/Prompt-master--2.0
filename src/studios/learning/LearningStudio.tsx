import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  BookOpenCheck,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eraser,
  Eye,
  GraduationCap,
  HelpCircle,
  Layers,
  Lightbulb,
  ListChecks,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  Sigma,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { SafeMarkdown } from '../../components/shared/SafeMarkdown';
import { useAuth } from '../../contexts/AuthContext';
import {
  COOLDOWN_SECONDS,
  useStudioSession,
} from '../../contexts/StudioSessionContext';
import {
  hasCachedStudioAction,
  runStudioLearningApi,
  sendStudioLearningChatApi,
} from '../../services/studioApi';
import type {
  LearningDepth,
  LearningLevel,
  LearningMaterial,
  LearningMode,
  LearningSubject,
  LearningTutorMessage,
  LearningWorkspaceDraft,
  SavedLearningItem,
} from '../../types/studio';
import {
  copyToClipboard,
  formatShortDate,
} from '../../utils/promptHelpers';
import {
  getIdentityScope,
  loadScopedLearningState,
  PENDING_IDENTITY_SCOPE,
  saveScopedLearningState,
  type ScopedLearningWorkspaceState,
} from '../../utils/scopedPersistence';

const MAX_SAVED_ITEMS = 15;
const MAX_TUTOR_MESSAGES = 30;

const MODE_OPTIONS: Array<{
  id: LearningMode;
  label: string;
  shortLabel: string;
  actionLabel: string;
  description: string;
  sampleTopic: string;
  sampleGoal: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'explain',
    label: 'Explain Topic',
    shortLabel: 'Explain',
    actionLabel: 'Explain Topic',
    description: 'Clear structured overview tailored to your level and depth.',
    sampleTopic: 'How HTTPS and TLS encryption protect data on the web',
    sampleGoal: 'Build solid intuition before an interview',
    icon: <BookOpenCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'step-by-step',
    label: 'Step-by-Step',
    shortLabel: 'Steps',
    actionLabel: 'Teach Step by Step',
    description: 'Progressive teaching that builds reasoning gradually instead of skipping ahead.',
    sampleTopic: 'Solving quadratic equations using completing the square',
    sampleGoal: 'Understand each algebraic step clearly',
    icon: <ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'analogy',
    label: 'Examples & Analogies',
    shortLabel: 'Analogies',
    actionLabel: 'Generate Analogies',
    description: 'Memorable real-world analogies plus where each analogy reaches its limit.',
    sampleTopic: 'How CPU cache levels (L1, L2, L3) and RAM work together',
    sampleGoal: 'Explain clearly to a first-year student',
    icon: <Lightbulb className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'formula',
    label: 'Formula Breakdown',
    shortLabel: 'Formulas',
    actionLabel: 'Explain Formula',
    description: 'Defines every single symbol, unit, intuition, and worked usage example.',
    sampleTopic: "Newton's Law of Universal Gravitation and Kinetic Energy",
    sampleGoal: 'Master every variable and unit',
    icon: <Sigma className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'practice',
    label: 'Practice Questions',
    shortLabel: 'Practice',
    actionLabel: 'Generate Practice',
    description: 'Progressive questions with optional hints and guided explanations.',
    sampleTopic: 'Big-O time complexity analysis of loops and recursion',
    sampleGoal: 'Prepare for a CS fundamentals quiz',
    icon: <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'quiz',
    label: 'MCQ Quiz',
    shortLabel: 'Quiz',
    actionLabel: 'Build Quiz',
    description: 'Interactive multiple-choice quiz explaining right and wrong choices.',
    sampleTopic: 'Cellular respiration: glycolysis, Krebs cycle, and ATP yield',
    sampleGoal: 'Self-test before chapter exam',
    icon: <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    shortLabel: 'Cards',
    actionLabel: 'Create Flashcards',
    description: 'Interactive active-recall flip cards with short hint cues.',
    sampleTopic: 'Acid-base equilibrium, pH scale, and buffer solutions',
    sampleGoal: 'Quick revision session',
    icon: <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'summary',
    label: 'Chapter Summary',
    shortLabel: 'Summary',
    actionLabel: 'Summarize Chapter',
    description: 'Distill a topic or pasted chapter notes into high-signal study notes.',
    sampleTopic: 'TCP vs UDP networking protocols and reliability trade-offs',
    sampleGoal: 'One-page exam recap sheet',
    icon: <BookOpenCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  {
    id: 'study-plan',
    label: 'Study Plan',
    shortLabel: 'Plan',
    actionLabel: 'Generate Study Plan',
    description: 'Ordered study milestones with concrete activities and time estimates.',
    sampleTopic: 'Mastering SQL joins, indexes, and query optimization',
    sampleGoal: 'Study 45 minutes a day for 1 week',
    icon: <CalendarRange className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
];

const SUBJECT_OPTIONS: LearningSubject[] = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'General Knowledge',
];

const LEVEL_OPTIONS: Array<{ id: LearningLevel; label: string }> = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
];

const DEPTH_OPTIONS: Array<{ id: LearningDepth; label: string }> = [
  { id: 'concise', label: 'Concise' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'deep', label: 'Deep Dive' },
];

const OFFLINE_DEMO_MATERIAL: LearningMaterial = {
  mode: 'formula',
  subject: 'Physics',
  level: 'beginner',
  depth: 'balanced',
  title: 'Offline Demo: Kinetic Energy & Quick Practice',
  summary:
    'Kinetic energy measures the energy an object possesses because of its motion. Try flipping the demo flashcards, checking the formula symbols, or taking the practice quiz offline.',
  explanation:
    'Because velocity is **squared**, doubling an object’s speed increases its kinetic energy by a factor of **4**. Mass contributes linearly, so doubling the mass doubles the kinetic energy.',
  steps: [
    'Identify the object’s mass (m) in kilograms.',
    'Identify the object’s speed/velocity (v) in meters per second.',
    'Square the velocity first (v²), then multiply by 0.5 × m to obtain energy in Joules.',
  ],
  analogies: [
    {
      title: 'Rolling Bowling Ball vs Tennis Ball',
      comparison:
        'At the same speed, a heavy bowling ball carries much more kinetic energy than a light tennis ball because mass (m) is larger.',
      limitNote:
        'This analogy simplifies rotational energy; a spinning ball stores extra rotational kinetic energy too.',
    },
  ],
  formulas: [
    {
      name: 'Translational Kinetic Energy',
      expression: 'KE = ½ × m × v²',
      symbols: [
        { symbol: 'KE', meaning: 'Kinetic energy due to motion', unit: 'Joules (J)' },
        { symbol: 'm', meaning: 'Mass of the object', unit: 'kilograms (kg)' },
        { symbol: 'v', meaning: 'Speed (magnitude of velocity)', unit: 'meters/second (m/s)' },
      ],
      usageExample: 'For m = 2 kg and v = 3 m/s: KE = 0.5 × 2 × 3² = 9 Joules.',
    },
  ],
  practiceQuestions: [
    {
      question: 'A 4 kg skateboard moves at 5 m/s. What is its kinetic energy?',
      difficulty: 'beginner',
      hint: 'Square the speed (5 × 5) before multiplying by half the mass (0.5 × 4).',
      explanation: 'KE = 0.5 × 4 × 25 = 50 J. Remember to keep mass in kg and speed in m/s.',
    },
  ],
  quiz: [
    {
      id: 'demo-q1',
      question: 'If an object’s speed doubles while mass stays constant, its kinetic energy:',
      options: ['Stays the same', 'Doubles (2×)', 'Quadruples (4×)', 'Halves (0.5×)'],
      correctIndex: 2,
      explanation: 'Because velocity is squared (v²), (2v)² = 4v², so kinetic energy multiplies by 4.',
      incorrectNotes: 'Doubling assumes a linear relation, which applies to mass or momentum, not kinetic energy.',
    },
  ],
  flashcards: [
    {
      id: 'demo-fc1',
      front: 'What SI unit measures kinetic energy?',
      back: 'The Joule (J), equivalent to 1 kg·m²/s².',
      hint: 'Same unit used for work.',
    },
    {
      id: 'demo-fc2',
      front: 'Why is kinetic energy never negative in classical physics?',
      back: 'Mass is positive and v² is always ≥ 0.',
      hint: 'Look at the signs of m and v².',
    },
  ],
  studyPlan: [],
};

const DEFAULT_DRAFT: LearningWorkspaceDraft = {
  mode: 'explain',
  subject: 'Computer Science',
  level: 'beginner',
  depth: 'balanced',
  topic: '',
  goal: '',
  notes: '',
  material: null,
};

function formatMaterialAsMarkdown(material: LearningMaterial): string {
  const parts: string[] = [`# ${material.title}`];
  parts.push(`*${material.subject} · ${material.level} · ${material.depth}*`);
  if (material.summary) parts.push(`## Summary\n${material.summary}`);
  if (material.explanation) parts.push(`## Explanation\n${material.explanation}`);
  if (material.steps.length > 0) {
    parts.push(`## Step-by-Step\n${material.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`);
  }
  if (material.analogies.length > 0) {
    parts.push(
      `## Analogies\n${material.analogies
        .map((a) => `### ${a.title}\n${a.comparison}\n\n*Limit:* ${a.limitNote}`)
        .join('\n\n')}`
    );
  }
  if (material.formulas.length > 0) {
    parts.push(
      `## Formulas\n${material.formulas
        .map(
          (f) =>
            `### ${f.name}\n\`${f.expression}\`\n${f.symbols
              .map((s) => `- **${s.symbol}**: ${s.meaning}${s.unit ? ` (${s.unit})` : ''}`)
              .join('\n')}\n\nExample: ${f.usageExample}`
        )
        .join('\n\n')}`
    );
  }
  if (material.practiceQuestions.length > 0) {
    parts.push(
      `## Practice Questions\n${material.practiceQuestions
        .map(
          (q, i) =>
            `${i + 1}. (${q.difficulty}) ${q.question}\n   - Hint: ${q.hint}\n   - Explanation: ${q.explanation}`
        )
        .join('\n\n')}`
    );
  }
  if (material.quiz.length > 0) {
    parts.push(
      `## Quiz\n${material.quiz
        .map(
          (q, i) =>
            `${i + 1}. ${q.question}\n${q.options.map((o, idx) => `   - ${String.fromCharCode(65 + idx)}. ${o}`).join('\n')}\n   Answer: ${String.fromCharCode(65 + q.correctIndex)} — ${q.explanation}`
        )
        .join('\n\n')}`
    );
  }
  if (material.flashcards.length > 0) {
    parts.push(
      `## Flashcards\n${material.flashcards
        .map((c, i) => `${i + 1}. **Q:** ${c.front}\n   **A:** ${c.back}`)
        .join('\n')}`
    );
  }
  if (material.studyPlan.length > 0) {
    parts.push(
      `## Study Plan\n${material.studyPlan
        .map(
          (s) =>
            `### ${s.step}: ${s.focus} (${s.duration})\n${s.activities.map((a) => `- ${a}`).join('\n')}`
        )
        .join('\n\n')}`
    );
  }
  return parts.join('\n\n');
}

export const LearningStudio: React.FC = () => {
  const { user, authReady, openAuthModal } = useAuth();
  const {
    cooldownSeconds,
    startCooldown,
    buildPacingText,
    updateUsageSnapshot,
    notice,
    setNotice,
    notifyCopied,
    requireSignInForAi,
    handleAiError,
  } = useStudioSession();

  const targetScope = authReady ? getIdentityScope(user?.uid) : null;

  const [workspace, setWorkspace] = useState<ScopedLearningWorkspaceState>(() =>
    targetScope
      ? loadScopedLearningState(targetScope, DEFAULT_DRAFT)
      : {
          ownerScope: PENDING_IDENTITY_SCOPE,
          draft: { ...DEFAULT_DRAFT },
          savedItems: [],
          tutorMessages: [],
        }
  );
  const draft = workspace.draft;
  const savedItems = workspace.savedItems;
  const tutorMessages = workspace.tutorMessages;

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSendingTutor, setIsSendingTutor] = useState(false);
  const [tutorInput, setTutorInput] = useState('');
  const [lastErrorText, setLastErrorText] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  // Interactive offline quiz, flashcard & practice state
  const [quizSelections, setQuizSelections] = useState<Record<string, number>>({});
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [showCardHint, setShowCardHint] = useState(false);
  const [revealedHints, setRevealedHints] = useState<Record<number, boolean>>({});
  const [revealedSolutions, setRevealedSolutions] = useState<Record<number, boolean>>({});

  const isGeneratingRef = useRef(false);
  const isTutorSendingRef = useRef(false);
  const activeScopeRef = useRef<string | null>(targetScope);
  activeScopeRef.current = targetScope;
  const lastLoadedScopeRef = useRef<string | null>(targetScope);

  const setDraft = (
    updater: (prev: LearningWorkspaceDraft) => LearningWorkspaceDraft
  ) => {
    const scope = activeScopeRef.current;
    if (!scope) return;
    setWorkspace((prev) =>
      prev.ownerScope !== scope ? prev : { ...prev, draft: updater(prev.draft) }
    );
  };

  const resetInteractiveState = () => {
    setQuizSelections({});
    setCardIndex(0);
    setCardFlipped(false);
    setShowCardHint(false);
    setRevealedHints({});
    setRevealedSolutions({});
  };

  // Load new identity's learning state strictly BEFORE persistence runs
  useEffect(() => {
    if (!targetScope) return;
    setWorkspace((prev) => {
      if (prev.ownerScope === targetScope) return prev;
      return loadScopedLearningState(targetScope, DEFAULT_DRAFT);
    });
    if (lastLoadedScopeRef.current !== targetScope) {
      if (lastLoadedScopeRef.current !== null) {
        setTutorInput('');
        setLastErrorText(null);
        setNotice(null);
        resetInteractiveState();
      }
      lastLoadedScopeRef.current = targetScope;
    }
  }, [targetScope, setNotice]);

  // Persist strictly when workspace.ownerScope matches confirmed targetScope
  useEffect(() => {
    if (!targetScope) return;
    if (workspace.ownerScope !== targetScope) return;
    saveScopedLearningState(
      targetScope,
      workspace,
      MAX_SAVED_ITEMS,
      MAX_TUTOR_MESSAGES
    );
  }, [workspace, targetScope]);

  const activeModeMeta = useMemo(
    () => MODE_OPTIONS.find((m) => m.id === draft.mode) ?? MODE_OPTIONS[0],
    [draft.mode]
  );

  const material = draft.material;

  const quizStats = useMemo(() => {
    if (!material || material.quiz.length === 0) {
      return { answered: 0, correct: 0, total: 0 };
    }
    let answered = 0;
    let correct = 0;
    for (const q of material.quiz) {
      if (quizSelections[q.id] !== undefined) {
        answered += 1;
        if (quizSelections[q.id] === q.correctIndex) correct += 1;
      }
    }
    return { answered, correct, total: material.quiz.length };
  }, [material, quizSelections]);

  const activeFlashcard =
    material && material.flashcards.length > 0
      ? material.flashcards[Math.min(cardIndex, material.flashcards.length - 1)]
      : null;

  const handleLoadSampleTopic = () => {
    setDraft((prev) => ({
      ...prev,
      topic: activeModeMeta.sampleTopic,
      goal: activeModeMeta.sampleGoal,
    }));
    setNotice(null);
    setLastErrorText(null);
  };

  const handleOpenOfflineDemo = () => {
    resetInteractiveState();
    setDraft((prev) => ({
      ...prev,
      subject: 'Physics',
      level: 'beginner',
      topic: 'Kinetic Energy',
      material: OFFLINE_DEMO_MATERIAL,
    }));
    setLastErrorText(null);
    notifyCopied('Offline demo deck loaded');
  };

  const handleSaveMaterial = () => {
    if (!material) {
      setNotice({
        kind: 'error',
        text: 'Generate or load a learning pack before saving it to your local library.',
      });
      return;
    }
    const saved: SavedLearningItem = {
      ...material,
      id: `learn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      topic: draft.topic.trim() || material.title,
      savedAt: new Date().toISOString(),
    };
    const scope = activeScopeRef.current;
    if (!scope) return;
    setWorkspace((prev) =>
      prev.ownerScope !== scope
        ? prev
        : { ...prev, savedItems: [saved, ...prev.savedItems].slice(0, MAX_SAVED_ITEMS) }
    );
    notifyCopied('Study pack saved locally');
  };

  const handleRestoreSaved = (item: SavedLearningItem) => {
    resetInteractiveState();
    setDraft((prev) => ({
      ...prev,
      mode: item.mode,
      subject: item.subject,
      level: item.level,
      depth: item.depth,
      topic: item.topic,
      material: item,
    }));
    notifyCopied('Study pack loaded');
  };

  const handleDeleteSaved = (id: string) => {
    const scope = activeScopeRef.current;
    if (!scope) return;
    setWorkspace((prev) =>
      prev.ownerScope !== scope
        ? prev
        : { ...prev, savedItems: prev.savedItems.filter((i) => i.id !== id) }
    );
  };

  const handleCopyAll = async () => {
    if (!material) return;
    const ok = await copyToClipboard(formatMaterialAsMarkdown(material));
    if (ok) {
      setCopiedAll(true);
      notifyCopied('Study notes copied');
      setTimeout(() => setCopiedAll(false), 1500);
    }
  };

  const handleGenerate = async () => {
    if (isGeneratingRef.current || !targetScope) return;
    if (!requireSignInForAi(`AI Learning Studio — ${activeModeMeta.label}`)) {
      return;
    }
    const topicVal = draft.topic.trim();
    const notesVal = draft.notes.trim();
    if (!topicVal && !notesVal) {
      setNotice({
        kind: 'error',
        text: 'Please enter a topic or paste study notes before generating.',
      });
      return;
    }

    const requestScope = targetScope;
    const payload = {
      mode: draft.mode,
      subject: draft.subject,
      level: draft.level,
      depth: draft.depth,
      topic: topicVal || undefined,
      notes: notesVal || undefined,
      goal: draft.goal.trim() || undefined,
    };

    const cachedLocally = hasCachedStudioAction('studio-learning', payload);
    if (!cachedLocally && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    setNotice(null);
    setLastErrorText(null);
    setIsGenerating(true);
    isGeneratingRef.current = true;

    try {
      const result = await runStudioLearningApi(payload);
      if (activeScopeRef.current !== requestScope) return;

      if (!result.fromCache && !result.cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
      updateUsageSnapshot(result.usage);
      resetInteractiveState();

      const nextMaterial: LearningMaterial = {
        mode: result.mode,
        subject: result.subject,
        level: result.level,
        depth: result.depth,
        title: result.title,
        summary: result.summary,
        explanation: result.explanation,
        steps: result.steps,
        analogies: result.analogies,
        formulas: result.formulas,
        practiceQuestions: result.practiceQuestions,
        quiz: result.quiz,
        flashcards: result.flashcards,
        studyPlan: result.studyPlan,
        model: result.model,
        generatedAt: result.generatedAt,
        fromCache: Boolean(result.fromCache || result.cachedOnServer),
      };

      setWorkspace((prev) =>
        prev.ownerScope !== requestScope
          ? prev
          : { ...prev, draft: { ...prev.draft, material: nextMaterial } }
      );
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'AI Learning Studio could not generate materials right now. Please try again shortly.',
        (msg) => setLastErrorText(msg)
      );
    } finally {
      setIsGenerating(false);
      isGeneratingRef.current = false;
    }
  };

  const handleSendTutorMessage = async () => {
    if (isTutorSendingRef.current || !targetScope) return;
    if (!requireSignInForAi('AI Learning Studio — Follow-Up Tutor')) {
      return;
    }
    const text = tutorInput.trim();
    if (!text) return;

    const requestScope = targetScope;
    const contextSummary = material
      ? `${material.title}\n${material.summary || material.explanation}`.slice(0, 3200)
      : draft.notes.slice(0, 3200);

    const history = tutorMessages
      .filter((m) => !m.isErrorNotice)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    const payload = {
      message: text,
      subject: draft.subject,
      level: draft.level,
      depth: draft.depth,
      topic: draft.topic.trim() || material?.title || undefined,
      contextSummary: contextSummary || undefined,
      history,
    };

    const cachedLocally = hasCachedStudioAction('studio-learning-chat', payload);
    if (!cachedLocally && cooldownSeconds > 0) {
      setNotice({ kind: 'pacing', text: buildPacingText(cooldownSeconds) });
      return;
    }

    const userMsg: LearningTutorMessage = {
      id: `tm-u-${Date.now()}`,
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };

    setWorkspace((prev) =>
      prev.ownerScope !== requestScope
        ? prev
        : {
            ...prev,
            tutorMessages: [...prev.tutorMessages, userMsg].slice(-MAX_TUTOR_MESSAGES),
          }
    );
    setTutorInput('');
    setNotice(null);
    setIsSendingTutor(true);
    isTutorSendingRef.current = true;

    try {
      const result = await sendStudioLearningChatApi(payload);
      if (activeScopeRef.current !== requestScope) return;
      if (!result.fromCache && !result.cachedOnServer) {
        startCooldown(COOLDOWN_SECONDS);
      }
      updateUsageSnapshot(result.usage);

      const assistantMsg: LearningTutorMessage = {
        id: `tm-a-${Date.now()}`,
        role: 'assistant',
        text: result.reply,
        createdAt: result.createdAt,
        fromCache: Boolean(result.fromCache || result.cachedOnServer),
      };
      setWorkspace((prev) =>
        prev.ownerScope !== requestScope
          ? prev
          : {
              ...prev,
              tutorMessages: [...prev.tutorMessages, assistantMsg].slice(
                -MAX_TUTOR_MESSAGES
              ),
            }
      );
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      handleAiError(
        err,
        'The tutor could not answer right now. Please pause briefly and try again.',
        (msg) => {
          setWorkspace((prev) =>
            prev.ownerScope !== requestScope
              ? prev
              : {
                  ...prev,
                  tutorMessages: [
                    ...prev.tutorMessages,
                    {
                      id: `tm-err-${Date.now()}`,
                      role: 'assistant' as const,
                      text: msg,
                      createdAt: new Date().toISOString(),
                      isErrorNotice: true,
                    },
                  ].slice(-MAX_TUTOR_MESSAGES),
                }
          );
        }
      );
    } finally {
      setIsSendingTutor(false);
      isTutorSendingRef.current = false;
    }
  };

  const handleClearTutor = () => {
    const scope = activeScopeRef.current;
    if (!scope) return;
    setWorkspace((prev) =>
      prev.ownerScope !== scope ? prev : { ...prev, tutorMessages: [] }
    );
  };

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6 sm:py-5">
      <div className="space-y-4">
        {/* Studio Header */}
        <section className="flex flex-col gap-3 border-b border-white/[0.08] pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Prompt Master 2.0</span>
              <span aria-hidden="true">·</span>
              <span>Interactive Study &amp; Concept Tutor</span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-100 sm:text-2xl">
              AI Learning Studio
            </h1>
            <p className="max-w-3xl text-sm text-slate-400">
              Learn step by step with level-adaptive explanations, symbol-by-symbol formula guides, practice questions, interactive quizzes, flashcards, summaries, and study plans.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenOfflineDemo}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/20 whitespace-nowrap shrink-0"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Try Offline Demo</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSampleTopic}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1E293B]/80 px-3 py-2 text-xs font-medium text-slate-200 hover:border-indigo-400/40 hover:text-white whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
              <span>Sample Topic</span>
            </button>
            <button
              type="button"
              onClick={handleSaveMaterial}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#1E293B]/80 px-3 py-2 text-xs font-medium text-slate-200 hover:border-indigo-400/40 hover:text-white whitespace-nowrap shrink-0"
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
              <span>Save Material</span>
            </button>
          </div>
        </section>

        {/* Mode Selector Tabs */}
        <div
          role="tablist"
          aria-label="Learning Studio mode"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {MODE_OPTIONS.map((mode) => {
            const isActive = mode.id === draft.mode;
            return (
              <button
                key={mode.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => {
                  setDraft((prev) => ({ ...prev, mode: mode.id }));
                  setNotice(null);
                  setLastErrorText(null);
                }}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'border-indigo-400/50 bg-gradient-to-r from-[#6366F1]/25 to-[#8B5CF6]/20 text-white'
                    : 'border-white/[0.08] bg-[#111827] text-slate-400 hover:border-white/[0.16] hover:text-slate-100'
                }`}
              >
                <span className={isActive ? 'text-indigo-300' : 'text-slate-400'}>
                  {mode.icon}
                </span>
                <span className="sm:hidden">{mode.shortLabel}</span>
                <span className="hidden sm:inline">{mode.label}</span>
              </button>
            );
          })}
        </div>

        {/* Guest & Notice Banners */}
        {!user && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-indigo-400/25 bg-indigo-500/10 px-4 py-3 text-xs text-slate-200 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Guest Mode: explore the interactive offline demo deck, flip flashcards, take quizzes, and prepare study notes locally. Sign in free to generate AI lessons with Gemini (free-tier quotas apply).
            </span>
            <button
              type="button"
              onClick={() =>
                openAuthModal('Sign in free to unlock AI Learning Studio generation and follow-up tutoring.')
              }
              className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/30 whitespace-nowrap shrink-0"
            >
              Sign In Free
            </button>
          </div>
        )}

        {notice && (
          <div
            role="alert"
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
              notice.kind === 'pacing'
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            <div className="flex items-start gap-2">
              {notice.kind === 'pacing' ? (
                <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
              className="rounded-md p-1 text-current/70 hover:bg-white/[0.08] hover:text-current"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Main Workspace Grid */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 xl:items-start">
          {/* Left: Study Controls */}
          <section
            aria-label="Learning controls"
            className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5 xl:col-span-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  {activeModeMeta.label}
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {activeModeMeta.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraft((prev) => ({
                    ...prev,
                    topic: '',
                    goal: '',
                    notes: '',
                  }));
                  setNotice(null);
                }}
                aria-label="Clear learning inputs"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0B0F19] px-2.5 py-1 text-[11px] text-slate-400 hover:text-white shrink-0"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Subject</span>
              <select
                value={draft.subject}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    subject: e.target.value as LearningSubject,
                  }))
                }
                className="min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-2 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              >
                {SUBJECT_OPTIONS.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Level</span>
                <select
                  value={draft.level}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      level: e.target.value as LearningLevel,
                    }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-2 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {LEVEL_OPTIONS.map((lvl) => (
                    <option key={lvl.id} value={lvl.id}>
                      {lvl.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">Depth</span>
                <select
                  value={draft.depth}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      depth: e.target.value as LearningDepth,
                    }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3 py-2 text-xs text-slate-100 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                >
                  {DEPTH_OPTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Topic or Concept</span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {draft.topic.length} / 1000
                </span>
              </div>
              <input
                type="text"
                maxLength={1000}
                value={draft.topic}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, topic: e.target.value }))
                }
                placeholder="e.g., Binary Search, Ohm's Law, Mitosis..."
                className="min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Study Goal / Timeframe (optional)
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {draft.goal.length} / 1000
                </span>
              </div>
              <input
                type="text"
                maxLength={1000}
                value={draft.goal}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, goal: e.target.value }))
                }
                placeholder="e.g., Prepare for Friday test, 30 min/day..."
                className="min-h-[42px] w-full rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Chapter Notes / Excerpt (optional)
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {draft.notes.length} / 16000
                </span>
              </div>
              <textarea
                rows={6}
                maxLength={16000}
                value={draft.notes}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="Paste textbook excerpts, lecture notes, or paragraphs to study from..."
                className="w-full resize-y rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2.5 text-xs leading-relaxed text-slate-100 placeholder-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </label>

            <button
              type="button"
              disabled={isGenerating}
              onClick={handleGenerate}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-5 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(99,102,241,0.28)] transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Preparing Study Pack...</span>
                </>
              ) : (
                <>
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  <span>{activeModeMeta.actionLabel}</span>
                </>
              )}
            </button>
            <p className="text-[11px] text-slate-500">
              AI runs only when clicked. Repeated identical requests load from cache at zero extra quota cost.
            </p>
          </section>

          {/* Right: Interactive Learning Material + Follow-Up Tutor */}
          <div className="space-y-4 xl:col-span-8">
            <section
              aria-label="Study material panel"
              className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-slate-100">
                    {material ? material.title : 'Study Workspace'}
                  </h2>
                  {material && (
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {material.subject} · {material.level} · {material.depth}
                      {material.fromCache ? ' · Cached' : ''}
                    </p>
                  )}
                </div>

                {material && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyAll}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1E293B] px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:text-white whitespace-nowrap shrink-0"
                    >
                      {copiedAll ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedAll ? 'Copied' : 'Copy Notes'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetInteractiveState();
                        setDraft((prev) => ({ ...prev, material: null }));
                      }}
                      aria-label="Clear study output"
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-white/[0.1] bg-[#0B0F19] px-2.5 py-1.5 text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {isGenerating && (
                <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-[#0B0F19]/60 px-6 py-16 text-center">
                  <Loader2
                    className="h-6 w-6 animate-spin text-indigo-400"
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-medium text-slate-200">
                    Building your {draft.level} {activeModeMeta.label.toLowerCase()}...
                  </p>
                </div>
              )}

              {!isGenerating && !material && lastErrorText && (
                <div className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-center">
                  <AlertTriangle
                    className="mx-auto h-6 w-6 text-rose-300"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-rose-100">
                    {lastErrorText}
                  </p>
                  <button
                    type="button"
                    onClick={handleGenerate}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {!isGenerating && !material && !lastErrorText && (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#0B0F19]/50 px-6 py-14 text-center">
                  <BookOpenCheck
                    className="h-8 w-8 text-slate-500"
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-medium text-slate-200">
                    Start a focused study session
                  </p>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-400">
                    Enter a topic or paste chapter notes on the left to generate explanations, formulas, quizzes, flashcards, or study plans — or open the offline demo deck immediately.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenOfflineDemo}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.12] bg-[#1E293B] px-4 py-2 text-xs font-medium text-slate-100 hover:border-indigo-400/40"
                  >
                    <Layers className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    <span>Open Offline Demo Deck</span>
                  </button>
                </div>
              )}

              {!isGenerating && material && (
                <div className="space-y-5">
                  {material.summary && (
                    <div className="rounded-xl border border-indigo-400/20 bg-indigo-500/5 p-3.5 text-sm leading-relaxed text-slate-200">
                      <p className="mb-1 text-xs font-semibold text-indigo-200">
                        Key Summary
                      </p>
                      <SafeMarkdown content={material.summary} />
                    </div>
                  )}

                  {material.explanation && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-200">
                        Explanation
                      </h3>
                      <SafeMarkdown content={material.explanation} />
                    </div>
                  )}

                  {material.steps.length > 0 && (
                    <div className="space-y-2 border-t border-white/[0.06] pt-4">
                      <h3 className="text-xs font-semibold text-slate-200">
                        Step-by-Step Breakdown
                      </h3>
                      <ol className="space-y-2">
                        {material.steps.map((step, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#0B0F19]/65 px-3.5 py-2.5 text-xs leading-relaxed text-slate-200"
                          >
                            <span className="font-mono text-xs font-semibold text-indigo-300 tabular-nums">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {material.formulas.length > 0 && (
                    <div className="space-y-3 border-t border-white/[0.06] pt-4">
                      <h3 className="text-xs font-semibold text-slate-200">
                        Formulas &amp; Symbol Definitions
                      </h3>
                      {material.formulas.map((f, idx) => (
                        <div
                          key={idx}
                          className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0B0F19]/70 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-100">
                              {f.name}
                            </p>
                            <code className="rounded-lg bg-[#1E293B] px-3 py-1 font-mono text-sm font-semibold text-indigo-200">
                              {f.expression}
                            </code>
                          </div>
                          {f.symbols.length > 0 && (
                            <div className="overflow-x-auto rounded-lg border border-white/[0.06]">
                              <table className="w-full border-collapse text-left text-xs">
                                <thead className="bg-[#111827] text-slate-400">
                                  <tr>
                                    <th className="px-3 py-2 font-medium">Symbol</th>
                                    <th className="px-3 py-2 font-medium">Meaning</th>
                                    <th className="px-3 py-2 font-medium">Unit</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {f.symbols.map((sym, sIdx) => (
                                    <tr key={sIdx} className="border-t border-white/[0.06]">
                                      <td className="px-3 py-2 font-mono font-semibold text-violet-300">
                                        {sym.symbol}
                                      </td>
                                      <td className="px-3 py-2 text-slate-200">
                                        {sym.meaning}
                                      </td>
                                      <td className="px-3 py-2 font-mono text-slate-400">
                                        {sym.unit || '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                          {f.usageExample && (
                            <p className="text-xs text-slate-300">
                              <span className="font-semibold text-slate-200">
                                Worked Example:{' '}
                              </span>
                              {f.usageExample}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {material.analogies.length > 0 && (
                    <div className="space-y-3 border-t border-white/[0.06] pt-4">
                      <h3 className="text-xs font-semibold text-slate-200">
                        Analogies &amp; Real-World Intuition
                      </h3>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {material.analogies.map((a, idx) => (
                          <div
                            key={idx}
                            className="space-y-1.5 rounded-xl border border-white/[0.07] bg-[#0B0F19]/65 p-3.5 text-xs"
                          >
                            <p className="font-semibold text-slate-100">{a.title}</p>
                            <p className="leading-relaxed text-slate-300">
                              {a.comparison}
                            </p>
                            {a.limitNote && (
                              <p className="pt-1 text-[11px] text-amber-300/90">
                                Where it breaks down: {a.limitNote}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Interactive Flashcard Flipper */}
                  {activeFlashcard && (
                    <div className="space-y-3 border-t border-white/[0.06] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-slate-200">
                          Interactive Flashcards
                        </h3>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          Card {Math.min(cardIndex + 1, material.flashcards.length)} /{' '}
                          {material.flashcards.length}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setCardFlipped((prev) => !prev)}
                        className="flex min-h-[150px] w-full flex-col items-center justify-center rounded-2xl border border-indigo-400/30 bg-[#0B0F19] p-6 text-center transition-colors hover:border-indigo-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      >
                        <span className="text-[11px] font-medium text-indigo-300">
                          {cardFlipped ? 'Answer — tap to show question' : 'Question — tap to flip'}
                        </span>
                        <p className="mt-3 max-w-xl text-sm font-medium leading-relaxed text-slate-100 sm:text-base">
                          {cardFlipped ? activeFlashcard.back : activeFlashcard.front}
                        </p>
                      </button>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCardIndex((prev) =>
                                prev === 0 ? material.flashcards.length - 1 : prev - 1
                              );
                              setCardFlipped(false);
                              setShowCardHint(false);
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/[0.1] bg-[#1E293B] px-3 py-1.5 text-xs text-slate-200 hover:text-white"
                          >
                            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                            <span>Prev</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCardIndex(
                                (prev) => (prev + 1) % material.flashcards.length
                              );
                              setCardFlipped(false);
                              setShowCardHint(false);
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/[0.1] bg-[#1E293B] px-3 py-1.5 text-xs text-slate-200 hover:text-white"
                          >
                            <span>Next</span>
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        {activeFlashcard.hint && !cardFlipped && (
                          <button
                            type="button"
                            onClick={() => setShowCardHint((prev) => !prev)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0F19] px-3 py-1.5 text-xs text-amber-300 hover:border-amber-400/40"
                          >
                            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{showCardHint ? 'Hide Hint' : 'Show Hint'}</span>
                          </button>
                        )}
                      </div>

                      {showCardHint && !cardFlipped && activeFlashcard.hint && (
                        <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
                          Hint: {activeFlashcard.hint}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Interactive Multiple-Choice Quiz */}
                  {material.quiz.length > 0 && (
                    <div className="space-y-3 border-t border-white/[0.06] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-slate-200">
                          Interactive Quiz
                        </h3>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          Score: {quizStats.correct} / {quizStats.total} ({quizStats.answered} answered)
                        </span>
                      </div>

                      <div className="space-y-3">
                        {material.quiz.map((q, qIdx) => {
                          const picked = quizSelections[q.id];
                          const isAnswered = picked !== undefined;
                          const isCorrect = picked === q.correctIndex;
                          return (
                            <div
                              key={q.id}
                              className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#0B0F19]/70 p-4"
                            >
                              <p className="text-xs font-semibold leading-relaxed text-slate-100 sm:text-sm">
                                {qIdx + 1}. {q.question}
                              </p>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {q.options.map((opt, oIdx) => {
                                  const selected = picked === oIdx;
                                  const rightOption = oIdx === q.correctIndex;
                                  let styleClass =
                                    'border-white/[0.08] bg-[#111827] text-slate-200 hover:border-indigo-400/40';
                                  if (isAnswered) {
                                    if (rightOption) {
                                      styleClass =
                                        'border-emerald-500/50 bg-emerald-500/15 text-emerald-100';
                                    } else if (selected && !rightOption) {
                                      styleClass =
                                        'border-rose-500/50 bg-rose-500/15 text-rose-100';
                                    } else {
                                      styleClass =
                                        'border-white/[0.06] bg-[#111827]/60 text-slate-400';
                                    }
                                  }
                                  return (
                                    <button
                                      key={oIdx}
                                      type="button"
                                      onClick={() =>
                                        setQuizSelections((prev) => ({
                                          ...prev,
                                          [q.id]: oIdx,
                                        }))
                                      }
                                      className={`flex min-h-[42px] items-start gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${styleClass}`}
                                    >
                                      <span className="font-mono font-semibold">
                                        {String.fromCharCode(65 + oIdx)}.
                                      </span>
                                      <span className="flex-1">{opt}</span>
                                    </button>
                                  );
                                })}
                              </div>

                              {isAnswered && (
                                <div
                                  className={`space-y-1 rounded-lg border px-3 py-2.5 text-xs ${
                                    isCorrect
                                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
                                      : 'border-rose-500/30 bg-rose-500/10 text-rose-100'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 font-semibold">
                                    {isCorrect ? (
                                      <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                                    ) : (
                                      <XCircle className="h-4 w-4 text-rose-300" aria-hidden="true" />
                                    )}
                                    <span>
                                      {isCorrect ? 'Correct' : 'Not quite right'}
                                    </span>
                                  </div>
                                  <p className="leading-relaxed">{q.explanation}</p>
                                  {!isCorrect && q.incorrectNotes && (
                                    <p className="text-[11px] opacity-90">
                                      Why distractors mislead: {q.incorrectNotes}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Practice Questions with Progressive Hints & Solutions */}
                  {material.practiceQuestions.length > 0 && (
                    <div className="space-y-3 border-t border-white/[0.06] pt-4">
                      <h3 className="text-xs font-semibold text-slate-200">
                        Practice Questions
                      </h3>
                      <div className="space-y-2.5">
                        {material.practiceQuestions.map((pq, idx) => (
                          <div
                            key={idx}
                            className="space-y-2 rounded-xl border border-white/[0.07] bg-[#0B0F19]/65 p-3.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-medium text-slate-100">
                                {idx + 1}. {pq.question}
                              </p>
                              <span className="text-[11px] text-slate-400">
                                {pq.difficulty}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {pq.hint && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedHints((prev) => ({
                                      ...prev,
                                      [idx]: !prev[idx],
                                    }))
                                  }
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/[0.08] bg-[#111827] px-2.5 py-1 text-[11px] text-amber-300 hover:border-amber-400/40"
                                >
                                  <Lightbulb className="h-3 w-3" aria-hidden="true" />
                                  <span>{revealedHints[idx] ? 'Hide Hint' : 'Hint'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedSolutions((prev) => ({
                                    ...prev,
                                    [idx]: !prev[idx],
                                  }))
                                }
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/[0.08] bg-[#111827] px-2.5 py-1 text-[11px] text-indigo-300 hover:border-indigo-400/40"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>
                                  {revealedSolutions[idx]
                                    ? 'Hide Walkthrough'
                                    : 'Show Walkthrough'}
                                </span>
                              </button>
                            </div>
                            {revealedHints[idx] && pq.hint && (
                              <p className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-amber-200">
                                Hint: {pq.hint}
                              </p>
                            )}
                            {revealedSolutions[idx] && pq.explanation && (
                              <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-emerald-100">
                                <SafeMarkdown content={pq.explanation} />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Study Plan Milestones */}
                  {material.studyPlan.length > 0 && (
                    <div className="space-y-3 border-t border-white/[0.06] pt-4">
                      <h3 className="text-xs font-semibold text-slate-200">
                        Study Plan
                      </h3>
                      <div className="space-y-2.5">
                        {material.studyPlan.map((stage, idx) => (
                          <div
                            key={idx}
                            className="space-y-1.5 rounded-xl border border-white/[0.07] bg-[#0B0F19]/65 p-3.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold text-slate-100">
                                {stage.step}: {stage.focus}
                              </p>
                              <span className="font-mono text-[11px] text-indigo-300 tabular-nums">
                                {stage.duration}
                              </span>
                            </div>
                            <ul className="space-y-1 text-slate-300">
                              {stage.activities.map((act, aIdx) => (
                                <li key={aIdx}>· {act}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Contextual Follow-Up Tutor Chat */}
            <section
              aria-label="Follow-up tutor chat"
              className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-indigo-300" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-slate-100">
                    Follow-Up Tutor Conversation
                  </h2>
                </div>
                {tutorMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearTutor}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0B0F19] px-2.5 py-1 text-[11px] text-slate-400 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear Chat</span>
                  </button>
                )}
              </div>

              {tutorMessages.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Ask a clarifying question about the active topic or lesson above. Conversations are scoped strictly to your signed-in account.
                </p>
              ) : (
                <div className="max-h-[320px] space-y-2.5 overflow-y-auto pr-1">
                  {tutorMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                        msg.role === 'user'
                          ? 'ml-auto max-w-[85%] border-indigo-400/30 bg-indigo-500/15 text-slate-100'
                          : msg.isErrorNotice
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                          : 'border-white/[0.07] bg-[#0B0F19] text-slate-200'
                      }`}
                    >
                      <SafeMarkdown content={msg.text} />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  maxLength={2500}
                  value={tutorInput}
                  onChange={(e) => setTutorInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendTutorMessage();
                    }
                  }}
                  placeholder="Ask a follow-up question (e.g., Why did we square velocity here?)"
                  className="min-h-[42px] flex-1 rounded-xl border border-white/[0.1] bg-[#0B0F19] px-3.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="button"
                  disabled={isSendingTutor || !tutorInput.trim()}
                  onClick={handleSendTutorMessage}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-4 py-2 text-xs font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {isSendingTutor ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Ask Tutor</span>
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* Saved Study Materials Library */}
        <section
          aria-label="Saved learning materials"
          className="rounded-2xl border border-white/[0.08] bg-[#111827] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
            <div className="flex items-center gap-2">
              <BookmarkPlus className="h-4 w-4 text-indigo-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-100">
                Saved Study Library
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                · {savedItems.length} / {MAX_SAVED_ITEMS}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Stored locally for {user ? 'your signed-in account' : 'Guest Mode'}.
            </p>
          </div>

          {savedItems.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No saved study materials yet. Click Save Material above to keep summaries, quizzes, or flashcard decks for offline review.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {savedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-white/[0.07] bg-[#0B0F19]/75 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-100">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {item.subject} · {item.level} · {formatShortDate(item.savedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRestoreSaved(item)}
                      className="inline-flex min-h-[34px] flex-1 items-center justify-center rounded-lg border border-white/[0.1] bg-[#1E293B] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:text-white"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSaved(item.id)}
                      aria-label={`Delete study pack ${item.title}`}
                      className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-white/[0.08] bg-[#111827] px-2.5 py-1 text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
