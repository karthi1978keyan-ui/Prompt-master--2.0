import type {
  ChatPersonaId,
  CodingExperienceLevel,
  CodingLanguage,
  CodingMode,
  LearningAnalogyItem,
  LearningDepth,
  LearningFlashcardItem,
  LearningFormulaItem,
  LearningLevel,
  LearningMode,
  LearningPracticeQuestion,
  LearningQuizItem,
  LearningStudyPlanStep,
  LearningSubject,
  UsageSnapshot,
  WritingLength,
  WritingMode,
} from '../types/studio';
import { buildNormalizedCacheKey, getCachedAiResult } from '../utils/aiCache';
import {
  type CachedResponseMeta,
  postWithLocalCache,
} from './apiClient';

export interface StudioChatApiRequest {
  message: string;
  persona: ChatPersonaId;
  customSystemHint?: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}

export interface StudioChatApiResponse {
  reply: string;
  model: string;
  createdAt: string;
  cachedOnServer?: boolean;
  usage?: UsageSnapshot;
}

export interface StudioWritingApiRequest {
  mode: WritingMode;
  topic?: string;
  sourceText?: string;
  tone: string;
  audience: string;
  length: WritingLength;
  instructions?: string;
}

export interface StudioWritingApiResponse {
  mode: WritingMode;
  title: string;
  content: string;
  highlights: string[];
  wordCount: number;
  model: string;
  generatedAt: string;
  cachedOnServer?: boolean;
  usage?: UsageSnapshot;
}

export interface StudioCodingApiRequest {
  mode: CodingMode;
  language: CodingLanguage;
  level: CodingExperienceLevel;
  prompt?: string;
  sourceCode?: string;
  errorMessage?: string;
  instructions?: string;
}

export interface StudioCodingApiResponse {
  mode: CodingMode;
  language: CodingLanguage;
  level: CodingExperienceLevel;
  title: string;
  code: string;
  explanation: string;
  highlights: string[];
  complexityNote: string;
  edgeCases: string[];
  model: string;
  generatedAt: string;
  cachedOnServer?: boolean;
  usage?: UsageSnapshot;
}

export interface StudioLearningApiRequest {
  mode: LearningMode;
  subject: LearningSubject;
  level: LearningLevel;
  depth: LearningDepth;
  topic?: string;
  notes?: string;
  goal?: string;
}

export interface StudioLearningApiResponse {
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
  model: string;
  generatedAt: string;
  cachedOnServer?: boolean;
  usage?: UsageSnapshot;
}

export interface StudioLearningChatApiRequest {
  message: string;
  subject: LearningSubject;
  level: LearningLevel;
  depth: LearningDepth;
  topic?: string;
  contextSummary?: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}

export interface StudioLearningChatApiResponse {
  reply: string;
  model: string;
  createdAt: string;
  cachedOnServer?: boolean;
  usage?: UsageSnapshot;
}

export function hasCachedStudioAction(action: string, payload: unknown): boolean {
  const key = buildNormalizedCacheKey(action, payload);
  return getCachedAiResult(key) !== null;
}

export function sendStudioChatApi(
  payload: StudioChatApiRequest
): Promise<StudioChatApiResponse & CachedResponseMeta> {
  return postWithLocalCache<StudioChatApiResponse>(
    'studio-chat',
    '/api/studios/chat',
    payload
  );
}

export function runStudioWritingApi(
  payload: StudioWritingApiRequest
): Promise<StudioWritingApiResponse & CachedResponseMeta> {
  return postWithLocalCache<StudioWritingApiResponse>(
    'studio-writing',
    '/api/studios/writing',
    payload
  );
}

export function runStudioCodingApi(
  payload: StudioCodingApiRequest
): Promise<StudioCodingApiResponse & CachedResponseMeta> {
  return postWithLocalCache<StudioCodingApiResponse>(
    'studio-coding',
    '/api/studios/coding',
    payload
  );
}

export function runStudioLearningApi(
  payload: StudioLearningApiRequest
): Promise<StudioLearningApiResponse & CachedResponseMeta> {
  return postWithLocalCache<StudioLearningApiResponse>(
    'studio-learning',
    '/api/studios/learning',
    payload
  );
}

export function sendStudioLearningChatApi(
  payload: StudioLearningChatApiRequest
): Promise<StudioLearningChatApiResponse & CachedResponseMeta> {
  return postWithLocalCache<StudioLearningChatApiResponse>(
    'studio-learning-chat',
    '/api/studios/learning/chat',
    payload
  );
}

