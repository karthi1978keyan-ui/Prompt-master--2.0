export type StudioId =
  | 'prompt-lab'
  | 'chat'
  | 'writing'
  | 'coding'
  | 'documents'
  | 'learning'
  | 'creative'
  | 'workflow';

export type StudioPhase = 1 | 2 | 3 | 4 | 5 | 6;

export interface StudioDefinition {
  id: StudioId;
  routePath: string;
  name: string;
  shortName: string;
  phase: StudioPhase;
  status: 'active' | 'planned';
  tagline: string;
  offlineTools: string[];
  aiCapabilities: string[];
  freeTierNote: string;
}

export interface UsageSnapshot {
  hourlyUsed: number;
  hourlyLimit: number;
  dailyUsed: number;
  dailyLimit: number;
  pacingSeconds: number;
  scope?: string;
}

export type ChatPersonaId =
  | 'assistant'
  | 'strategist'
  | 'coder'
  | 'tutor'
  | 'editor';

export interface StudioChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  fromCache?: boolean;
  isErrorNotice?: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  persona: ChatPersonaId;
  customSystemHint: string;
  messages: StudioChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export type WritingMode =
  | 'article'
  | 'email'
  | 'rewrite'
  | 'grammar'
  | 'summarize';

export type WritingLength = 'short' | 'medium' | 'long';

export interface WritingDraftState {
  mode: WritingMode;
  topic: string;
  sourceText: string;
  tone: string;
  audience: string;
  length: WritingLength;
  instructions: string;
  outputTitle: string;
  outputContent: string;
  highlights: string[];
  lastModel?: string;
  lastGeneratedAt?: string;
  fromCache?: boolean;
}

export interface WritingSnapshotItem {
  id: string;
  mode: WritingMode;
  title: string;
  content: string;
  highlights: string[];
  tone: string;
  audience: string;
  length: WritingLength;
  createdAt: string;
}

export type CodingMode =
  | 'generate'
  | 'explain'
  | 'debug'
  | 'review'
  | 'refactor'
  | 'docs'
  | 'tests';

export type CodingLanguage =
  | 'javascript'
  | 'typescript'
  | 'python'
  | 'java'
  | 'cpp'
  | 'html'
  | 'css'
  | 'sql';

export type CodingExperienceLevel = 'beginner' | 'intermediate' | 'senior';

export interface CodingWorkspaceDraft {
  mode: CodingMode;
  language: CodingLanguage;
  level: CodingExperienceLevel;
  prompt: string;
  sourceCode: string;
  errorMessage: string;
  instructions: string;
  outputTitle: string;
  outputCode: string;
  outputExplanation: string;
  highlights: string[];
  complexityNote: string;
  edgeCases: string[];
  lastModel?: string;
  lastGeneratedAt?: string;
  fromCache?: boolean;
}

export interface CodingSnippetItem {
  id: string;
  title: string;
  mode: CodingMode;
  language: CodingLanguage;
  level: CodingExperienceLevel;
  code: string;
  explanation: string;
  highlights: string[];
  complexityNote: string;
  edgeCases: string[];
  createdAt: string;
}

export type LearningMode =
  | 'explain'
  | 'step-by-step'
  | 'analogy'
  | 'formula'
  | 'practice'
  | 'quiz'
  | 'flashcards'
  | 'summary'
  | 'study-plan';

export type LearningSubject =
  | 'Mathematics'
  | 'Physics'
  | 'Chemistry'
  | 'Biology'
  | 'Computer Science'
  | 'General Knowledge';

export type LearningLevel = 'beginner' | 'intermediate' | 'advanced';
export type LearningDepth = 'concise' | 'balanced' | 'deep';

export interface LearningAnalogyItem {
  title: string;
  comparison: string;
  limitNote: string;
}

export interface LearningFormulaSymbol {
  symbol: string;
  meaning: string;
  unit: string;
}

export interface LearningFormulaItem {
  name: string;
  expression: string;
  symbols: LearningFormulaSymbol[];
  usageExample: string;
}

export interface LearningPracticeQuestion {
  question: string;
  difficulty: string;
  hint: string;
  explanation: string;
}

export interface LearningQuizItem {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  incorrectNotes: string;
}

export interface LearningFlashcardItem {
  id: string;
  front: string;
  back: string;
  hint: string;
}

export interface LearningStudyPlanStep {
  step: string;
  focus: string;
  activities: string[];
  duration: string;
}

export interface LearningMaterial {
  mode: LearningMode;
  subject: LearningSubject;
  level: LearningLevel;
  depth: LearningDepth;
  title: string;
  summary: string;
  explanation: string;
  steps: string[];
  analogies: LearningAnalogyItem[];
  formulas: LearningFormulaItem[];
  practiceQuestions: LearningPracticeQuestion[];
  quiz: LearningQuizItem[];
  flashcards: LearningFlashcardItem[];
  studyPlan: LearningStudyPlanStep[];
  model?: string;
  generatedAt?: string;
  fromCache?: boolean;
}

export interface LearningTutorMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  fromCache?: boolean;
  isErrorNotice?: boolean;
}

export interface SavedLearningItem extends LearningMaterial {
  id: string;
  topic: string;
  savedAt: string;
}

export interface LearningWorkspaceDraft {
  mode: LearningMode;
  subject: LearningSubject;
  level: LearningLevel;
  depth: LearningDepth;
  topic: string;
  goal: string;
  notes: string;
  material: LearningMaterial | null;
}

