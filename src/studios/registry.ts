import type { StudioDefinition, StudioId } from '../types/studio';

export const STUDIOS_REGISTRY: StudioDefinition[] = [
  {
    id: 'prompt-lab',
    routePath: '/studios/prompt-lab',
    name: 'Prompt Lab',
    shortName: 'Prompt Lab',
    phase: 1,
    status: 'active',
    tagline:
      'Engineer, score, refine, test, and organize reusable AI prompts with instant local checks and Gemini.',
    offlineTools: [
      'Structured 5-field Prompt Builder',
      'Instant Local Check (/10 heuristic scoring)',
      'Local Tips & template variable detection',
      'Local Prompt Library (save, copy, fork, search)',
    ],
    aiCapabilities: [
      '1-Call Gemini Prompt Suite (Generate / Improve)',
      'AI 5-Axis Rubric Scoring & Smart Suggestions',
      'AI Sample Input & Prompt Test Sandbox',
      'Context-aware Gemini Prompt Chat',
    ],
    freeTierNote: 'Active in Phase 1 using gemini-4-hydrogen on the ₹0 tier.',
  },
  {
    id: 'chat',
    routePath: '/studios/chat',
    name: 'AI Chat Studio',
    shortName: 'Chat',
    phase: 2,
    status: 'active',
    tagline:
      'General-purpose assistant with selectable personas, persistent thread history, and Markdown code blocks.',
    offlineTools: [
      'Multi-thread local history search, rename, delete & draft composer',
      'Persona presets & local instruction scratchpad',
    ],
    aiCapabilities: [
      'Multi-turn Gemini conversations with compact context windows',
      'Safe Markdown & code-block output rendering',
    ],
    freeTierNote: 'Active in Phase 2 using gemini-4-hydrogen on the ₹0 tier.',
  },
  {
    id: 'writing',
    routePath: '/studios/writing',
    name: 'AI Writing Studio',
    shortName: 'Writing',
    phase: 2,
    status: 'active',
    tagline:
      'Draft articles and emails, rewrite text, polish grammar & clarity, and summarize with an editable output editor.',
    offlineTools: [
      'Live word, character & reading-time counters + editable draft output',
      'Offline copy & Markdown/text export',
    ],
    aiCapabilities: [
      'Article, email, rewriting, grammar polish & summarization',
      'Tone, audience & length steering',
    ],
    freeTierNote: 'Active in Phase 2 using gemini-4-hydrogen on the ₹0 tier.',
  },
  {
    id: 'coding',
    routePath: '/studios/coding',
    name: 'AI Coding Studio',
    shortName: 'Coding',
    phase: 3,
    status: 'active',
    tagline:
      'Generate, explain, debug, review, refactor, document, and write unit tests across 8 languages without server execution.',
    offlineTools: [
      'Local snippet library & line/character counters',
      'Safe syntax-highlighted code viewer & file export',
    ],
    aiCapabilities: [
      'Code generation, beginner-friendly explanations & debugging',
      'Code reviews, refactoring, docs & unit test scaffolding',
    ],
    freeTierNote: 'Active in Phase 3 using gemini-4-hydrogen on the ₹0 tier.',
  },
  {
    id: 'learning',
    routePath: '/studios/learning',
    name: 'AI Learning Studio',
    shortName: 'Learning',
    phase: 3,
    status: 'active',
    tagline:
      'Study interactively with level-adaptive explanations, symbol-by-symbol formulas, flashcards, quizzes, summaries, and tutor chat.',
    offlineTools: [
      'Offline demo deck, interactive flashcard flipper & quiz runner',
      'Local study library saved in your browser',
    ],
    aiCapabilities: [
      'Structured explanations, analogies, formulas & study plans',
      'Practice questions, MCQ quizzes, flashcards & follow-up tutor chat',
    ],
    freeTierNote: 'Active in Phase 3 using gemini-4-hydrogen on the ₹0 tier.',
  },
  {
    id: 'documents',
    routePath: '/studios/documents',
    name: 'AI Document Studio',
    shortName: 'Documents',
    phase: 4,
    status: 'planned',
    tagline:
      'Extract text locally from TXT, MD, CSV, JSON, PDF, and DOCX files for summaries and document Q&A.',
    offlineTools: [
      'Client-side text extraction & keyword search',
      'Word stats & section previews with zero server storage',
    ],
    aiCapabilities: [
      'Executive document summaries & key-point extraction',
      'Grounded Document Q&A (30,000-character free-tier window)',
    ],
    freeTierNote: 'Scheduled for Phase 4 — client-side parsing avoids paid storage.',
  },
  {
    id: 'creative',
    routePath: '/studios/creative',
    name: 'AI Creative Studio',
    shortName: 'Creative',
    phase: 5,
    status: 'planned',
    tagline:
      '₹0 SVG artboard generator, visual prompt architect, brand taglines, and creative storyboards.',
    offlineTools: [
      'Sanitized SVG preview & client PNG/SVG exporter',
      'Local visual prompt builder',
    ],
    aiCapabilities: [
      'Sanitized vector SVG graphic & icon generation',
      'Visual prompt engineering & campaign storyboards',
    ],
    freeTierNote:
      'Scheduled for Phase 5 — uses ₹0 SVG + prompt tooling (raster image models require billing).',
  },
  {
    id: 'workflow',
    routePath: '/studios/workflow',
    name: 'AI Workflow Studio',
    shortName: 'Workflows',
    phase: 6,
    status: 'planned',
    tagline:
      'Chain up to 4 studio tasks into repeatable pipelines with 1-call batching or paced step runs.',
    offlineTools: [
      'Visual 4-step workflow builder & local templates',
      'Preset workflow gallery',
    ],
    aiCapabilities: [
      '1-Call batched presets & 12s-paced step execution',
      'Cross-studio output handoffs',
    ],
    freeTierNote: 'Scheduled for Phase 6 with pacing & budget guards.',
  },
];

export function getStudioById(id: StudioId): StudioDefinition {
  return (
    STUDIOS_REGISTRY.find((studio) => studio.id === id) ?? STUDIOS_REGISTRY[0]
  );
}

export function isValidStudioId(value: string): value is StudioId {
  return STUDIOS_REGISTRY.some((studio) => studio.id === value);
}

export function getStudioRoutePath(id: StudioId): string {
  return getStudioById(id).routePath;
}
