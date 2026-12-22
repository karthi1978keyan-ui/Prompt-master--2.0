export interface PromptFields {
  audience: string;
  tone: string;
  context: string;
  task: string;
  outputFormat: string;
}

export interface PromptVariable {
  name: string;
  description: string;
  exampleValue: string;
}

export interface AnalysisDimension {
  name: string;
  score: number;
  feedback: string;
}

export interface PromptAnalysis {
  overallScore: number;
  verdict: string;
  dimensions: AnalysisDimension[];
  strengths: string[];
  gaps: string[];
  analyzedAt: string;
  source?: 'ai' | 'local';
}

export type SuggestionCategory =
  | 'Clarity'
  | 'Context'
  | 'Constraints'
  | 'Variables'
  | 'Format'
  | 'Tone';

export type SuggestionPatchType = 'append' | 'replace' | 'field_update';

export interface SmartSuggestion {
  id: string;
  category: SuggestionCategory;
  title: string;
  description: string;
  patchType: SuggestionPatchType;
  fieldTarget?: keyof PromptFields;
  patchText: string;
  applied?: boolean;
}

export interface PromptChangeItem {
  area: string;
  change: string;
  impact: string;
}

export interface TestRunResult {
  output: string;
  executionTimeMs: number;
  wordCount: number;
  model: string;
  ranAt: string;
}

export interface SavedPrompt {
  id: string;
  title: string;
  category: string;
  fields: PromptFields;
  promptText: string;
  variables: PromptVariable[];
  lastScore?: number;
  updatedAt: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  refinedPrompt?: string;
  suggestedTitle?: string;
  createdAt: string;
  fromCache?: boolean;
  isPacingNotice?: boolean;
}

export interface PromptSuiteResult {
  title: string;
  category: string;
  prompt: string;
  rationale: string;
  changesSummary: PromptChangeItem[];
  suggestedVariables: PromptVariable[];
  analysis: PromptAnalysis;
  suggestions: SmartSuggestion[];
  sampleInput: string;
  variableValues: Record<string, string>;
  testResult: TestRunResult;
}

export type InspectorTab = 'analysis' | 'suggestions' | 'test' | 'chat';
export type MobileSection = 'builder' | 'inspector' | 'library';
