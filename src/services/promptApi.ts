import type {
  PromptAnalysis,
  PromptChangeItem,
  PromptFields,
  PromptSuiteResult,
  PromptVariable,
  SmartSuggestion,
  TestRunResult,
} from '../types/prompt';
import type { UsageSnapshot } from '../types/studio';
import { buildNormalizedCacheKey, getCachedAiResult } from '../utils/aiCache';
import {
  ApiClientError,
  type CachedResponseMeta,
  getAuthedJson,
  postWithLocalCache,
} from './apiClient';

export { ApiClientError, type CachedResponseMeta };

export interface GeneratePromptResponse {
  title: string;
  category: string;
  prompt: string;
  rationale: string;
  suggestedVariables: PromptVariable[];
  usage?: UsageSnapshot;
}

export interface ImprovePromptResponse {
  improvedPrompt: string;
  changesSummary: PromptChangeItem[];
  suggestedVariables: PromptVariable[];
  usage?: UsageSnapshot;
}

export interface SuggestionsResponse {
  suggestions: SmartSuggestion[];
  usage?: UsageSnapshot;
}

export interface SampleInputResponse {
  variableValues: Array<{ name: string; value: string }>;
  sampleUserInput: string;
  usage?: UsageSnapshot;
}

export interface ChatResponse {
  reply: string;
  refinedPrompt: string;
  suggestedTitle: string;
  usage?: UsageSnapshot;
}

export type PromptSuiteApiResult = PromptSuiteResult & { usage?: UsageSnapshot };
export type PromptAnalysisApiResult = PromptAnalysis & { usage?: UsageSnapshot };
export type TestRunApiResult = TestRunResult & { usage?: UsageSnapshot };

export function checkSuiteCache(
  payload: PromptFields & {
    mode: 'generate' | 'improve';
    currentPrompt?: string;
    extraNotes?: string;
  }
): (PromptSuiteApiResult & CachedResponseMeta) | null {
  const key = buildNormalizedCacheKey('suite', payload);
  const cached = getCachedAiResult<PromptSuiteApiResult>(key);
  return cached ? { ...cached, fromCache: true } : null;
}

export function hasCachedAiAction(action: string, payload: unknown): boolean {
  const key = buildNormalizedCacheKey(action, payload);
  return getCachedAiResult(key) !== null;
}

export function fetchUsageSnapshotApi(): Promise<UsageSnapshot> {
  return getAuthedJson<UsageSnapshot>('/api/prompts/usage');
}

export function runPromptSuiteApi(
  payload: PromptFields & {
    mode: 'generate' | 'improve';
    currentPrompt?: string;
    extraNotes?: string;
  }
): Promise<PromptSuiteApiResult & CachedResponseMeta> {
  return postWithLocalCache<PromptSuiteApiResult>('suite', '/api/prompts/suite', payload);
}

export function generatePromptApi(
  fields: PromptFields & { extraNotes?: string }
): Promise<GeneratePromptResponse & CachedResponseMeta> {
  return postWithLocalCache<GeneratePromptResponse>(
    'generate',
    '/api/prompts/generate',
    fields
  );
}

export function improvePromptApi(
  payload: PromptFields & { currentPrompt: string; improvementGoal?: string }
): Promise<ImprovePromptResponse & CachedResponseMeta> {
  return postWithLocalCache<ImprovePromptResponse>(
    'improve',
    '/api/prompts/improve',
    payload
  );
}

export function analyzePromptApi(
  payload: PromptFields & { prompt: string }
): Promise<PromptAnalysisApiResult & CachedResponseMeta> {
  return postWithLocalCache<PromptAnalysisApiResult>(
    'analyze',
    '/api/prompts/analyze',
    payload
  );
}

export function suggestPromptApi(
  payload: PromptFields & { prompt: string }
): Promise<SuggestionsResponse & CachedResponseMeta> {
  return postWithLocalCache<SuggestionsResponse>(
    'suggest',
    '/api/prompts/suggest',
    payload
  );
}

export function generateSampleInputApi(payload: {
  prompt: string;
  variables: string[];
  audience: string;
  task: string;
}): Promise<SampleInputResponse & CachedResponseMeta> {
  return postWithLocalCache<SampleInputResponse>(
    'sample-input',
    '/api/prompts/sample-input',
    payload
  );
}

export function testPromptApi(payload: {
  prompt: string;
  sampleInput: string;
  variableValues: Record<string, string>;
}): Promise<TestRunApiResult & CachedResponseMeta> {
  return postWithLocalCache<TestRunApiResult>(
    'test',
    '/api/prompts/test',
    payload
  );
}

export function sendChatMessageApi(payload: {
  message: string;
  recentHistory: Array<{ role: 'user' | 'assistant'; text: string }>;
  currentPrompt: string;
  fields: PromptFields;
}): Promise<ChatResponse & CachedResponseMeta> {
  return postWithLocalCache<ChatResponse>(
    'chat',
    '/api/prompts/chat',
    payload
  );
}
