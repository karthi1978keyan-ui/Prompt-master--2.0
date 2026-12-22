import express from 'express';
import type { Request, Response } from 'express';
import { ThinkingLevel, Type } from '@google/genai';
import { INPUT_LIMITS, MODEL_NAME } from '../config/constants.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import {
  getUidUsageSnapshot,
  reserveUpstreamQuota,
} from '../middleware/rateLimit.ts';
import {
  assertPlainObject,
  ValidationError,
  validateAllowlistEnum,
  validateChatHistory,
  validateOptionalString,
  validateRequiredString,
} from '../middleware/validate.ts';
import {
  formatApiError,
  getGeminiClient,
  getServerCache,
  makeServerCacheKey,
  parseJsonSafe,
  setServerCache,
  withRetry,
} from '../services/gemini.ts';
import { registerCodingRoutes } from './coding.ts';
import { registerLearningRoutes } from './learning.ts';

const CHAT_PERSONAS = [
  'assistant',
  'strategist',
  'coder',
  'tutor',
  'editor',
] as const;
type ChatPersona = (typeof CHAT_PERSONAS)[number];

const PERSONA_INSTRUCTIONS: Record<ChatPersona, string> = {
  assistant:
    'You are a clear, practical, general-purpose AI productivity assistant inside Prompt Master 2.0. Answer accurately with clean Markdown formatting when helpful.',
  strategist:
    'You are a sharp Product & Business Strategist inside Prompt Master 2.0. Structure recommendations into clear trade-offs, options, and actionable next steps.',
  coder:
    'You are a Senior Software Engineer assistant inside Prompt Master 2.0. Provide clean, well-reasoned explanations and copy-ready code examples in fenced Markdown code blocks.',
  tutor:
    'You are a patient, crystal-clear Tutor inside Prompt Master 2.0. Break concepts down step by step using intuitive examples and short check-in points.',
  editor:
    'You are a crisp Editorial Writing Coach inside Prompt Master 2.0. Focus on clarity, structure, tone, and concise wording.',
};

export const WRITING_MODES = [
  'article',
  'email',
  'rewrite',
  'grammar',
  'summarize',
] as const;
type WritingMode = (typeof WRITING_MODES)[number];

export const WRITING_TONES = [
  'Professional',
  'Conversational',
  'Executive',
  'Persuasive',
  'Empathetic',
  'Technical',
  'Academic',
] as const;
type WritingTone = (typeof WRITING_TONES)[number];

export const WRITING_AUDIENCES = [
  'General readers',
  'Executives & Decision Makers',
  'Customers & Clients',
  'Software Engineers',
  'Students & Learners',
  'Internal Team',
] as const;
type WritingAudience = (typeof WRITING_AUDIENCES)[number];

export const WRITING_LENGTHS = ['short', 'medium', 'long'] as const;
type WritingLength = (typeof WRITING_LENGTHS)[number];

const LENGTH_GUIDANCE: Record<WritingLength, string> = {
  short: 'Concise output (roughly 80-180 words unless source requires even less).',
  medium: 'Balanced output (roughly 200-420 words with clear structure).',
  long: 'Comprehensive output (roughly 450-800 words with well-organized sections).',
};

function getRequestUid(req: Request): string {
  return (req as AuthenticatedRequest).uid || 'anonymous';
}

export function createStudiosRouter(): express.Router {
  const router = express.Router();

  // Studio readiness manifest (requires Firebase Auth via mount middleware)
  router.get('/status', (_req: Request, res: Response) => {
    res.json({
      activePhase: 3,
      studios: {
        'prompt-lab': 'active',
        chat: 'active',
        writing: 'active',
        coding: 'active',
        learning: 'active',
        documents: 'planned-phase-4',
        creative: 'planned-phase-5',
        workflow: 'planned-phase-6',
      },
    });
  });

  // Phase 2A: AI Chat Studio — multi-turn Gemini conversation
  router.post('/chat', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);

      const message = validateRequiredString(
        body.message,
        'message',
        INPUT_LIMITS.studioChatMessage,
        'Please enter a message to send.'
      );
      const persona = validateAllowlistEnum(
        body.persona,
        'persona',
        CHAT_PERSONAS,
        'assistant'
      );
      const customSystemHint =
        validateOptionalString(
          body.customSystemHint,
          'customSystemHint',
          INPUT_LIMITS.studioChatSystemHint
        )?.trim() || '';
      const history = validateChatHistory(body.history, 'history', 1600);
      const compactHistory = history.slice(-12);

      // Check UID-scoped server cache BEFORE reserving upstream Gemini quota/pacing
      const cacheKey = makeServerCacheKey('studio-chat', uid, {
        message,
        persona,
        customSystemHint,
        compactHistory,
      });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({
          ...cached,
          cachedOnServer: true,
          usage: getUidUsageSnapshot(uid),
        });
        return;
      }

      const reservation = reserveUpstreamQuota(req);
      if (!reservation.ok) {
        res.setHeader('Retry-After', String(reservation.retryAfterSec));
        res.status(reservation.status).json({
          error: reservation.error,
          retryAfterSec: reservation.retryAfterSec,
          usage: reservation.usage,
        });
        return;
      }
      releaseReservation = reservation.release;

      let ai;
      try {
        ai = getGeminiClient();
      } catch (err) {
        reservation.refundPrecheckFailure();
        throw err;
      }

      const systemInstruction = customSystemHint
        ? `${PERSONA_INSTRUCTIONS[persona]}\n\nAdditional Conversation Context: ${customSystemHint}`
        : PERSONA_INSTRUCTIONS[persona];

      const geminiHistory = compactHistory
        .filter((turn) => turn.text.length > 0)
        .map((turn) => ({
          role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
          parts: [{ text: turn.text }],
        }));

      const response = await withRetry(async () => {
        const chat = ai.chats.create({
          model: MODEL_NAME,
          history: geminiHistory,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        return chat.sendMessage({ message: message.trim() });
      });

      const reply = (response.text ?? '').trim();
      if (!reply) {
        throw new Error('Empty response returned by Gemini.');
      }

      const payload = {
        reply,
        model: MODEL_NAME,
        createdAt: new Date().toISOString(),
      };

      setServerCache(cacheKey, payload);
      res.json({ ...payload, usage: reservation.usage });
    } catch (err) {
      const { status, message, retryAfterSec } = formatApiError(err);
      res.status(status).json({ error: message, retryAfterSec });
    } finally {
      releaseReservation?.();
    }
  });

  // Phase 2B: AI Writing Studio — article, email, rewrite, grammar, summarize
  router.post('/writing', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);

      const mode = validateAllowlistEnum<WritingMode>(
        body.mode,
        'mode',
        WRITING_MODES,
        'article'
      );
      const topic =
        validateOptionalString(body.topic, 'topic', INPUT_LIMITS.writingTopic)?.trim() ||
        '';
      const sourceText =
        validateOptionalString(
          body.sourceText,
          'sourceText',
          INPUT_LIMITS.writingSourceText
        )?.trim() || '';
      const tone = validateAllowlistEnum<WritingTone>(
        body.tone,
        'tone',
        WRITING_TONES,
        'Professional'
      );
      const audience = validateAllowlistEnum<WritingAudience>(
        body.audience,
        'audience',
        WRITING_AUDIENCES,
        'General readers'
      );
      const length = validateAllowlistEnum<WritingLength>(
        body.length,
        'length',
        WRITING_LENGTHS,
        'medium'
      );
      const instructions =
        validateOptionalString(
          body.instructions,
          'instructions',
          INPUT_LIMITS.writingInstructions
        )?.trim() || '';

      if (mode === 'rewrite' || mode === 'grammar' || mode === 'summarize') {
        if (!sourceText) {
          throw new ValidationError(
            `Please paste source text before running ${mode === 'grammar' ? 'Grammar & Clarity' : mode === 'rewrite' ? 'Rewrite' : 'Summarize'}.`
          );
        }
      } else if (!topic && !sourceText) {
        throw new ValidationError(
          `Please enter a topic or brief before generating ${mode === 'email' ? 'an email' : 'an article'}.`
        );
      }

      // Check UID-scoped server cache BEFORE reserving upstream Gemini quota/pacing
      const cacheKey = makeServerCacheKey('studio-writing', uid, {
        mode,
        topic,
        sourceText,
        tone,
        audience,
        length,
        instructions,
      });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({
          ...cached,
          cachedOnServer: true,
          usage: getUidUsageSnapshot(uid),
        });
        return;
      }

      const reservation = reserveUpstreamQuota(req);
      if (!reservation.ok) {
        res.setHeader('Retry-After', String(reservation.retryAfterSec));
        res.status(reservation.status).json({
          error: reservation.error,
          retryAfterSec: reservation.retryAfterSec,
          usage: reservation.usage,
        });
        return;
      }
      releaseReservation = reservation.release;

      let ai;
      try {
        ai = getGeminiClient();
      } catch (err) {
        reservation.refundPrecheckFailure();
        throw err;
      }

      const modeDirectiveMap: Record<WritingMode, string> = {
        article:
          'Write a well-structured, engaging article or blog post with a compelling headline, clear subheadings, strong opening hook, and concrete takeaways.',
        email:
          'Write a crisp, ready-to-send professional email. Put a clear Email Subject line in "title" and the complete email body (greeting through sign-off) in "content".',
        rewrite:
          'Rewrite and paraphrase the source text so it flows naturally for the specified tone, audience, and target length while preserving factual meaning.',
        grammar:
          'Proofread and polish the source text for grammar, punctuation, clarity, flow, and conciseness without altering the author’s intent. List the key fixes made in "highlights".',
        summarize:
          'Summarize the source text accurately into an executive overview followed by clean bullet points of key insights. List top 3 takeaways in "highlights".',
      };

      const promptContent = `TASK MODE: ${mode.toUpperCase()}
${modeDirectiveMap[mode]}

PARAMETERS:
- Tone: ${tone}
- Target Audience: ${audience}
- Length Guidance: ${LENGTH_GUIDANCE[length]}
${topic ? `- Topic / Brief:\n${topic}` : ''}
${instructions ? `- Extra Instructions:\n${instructions}` : ''}
${
  sourceText
    ? `\nSOURCE TEXT:\n"""\n${sourceText}\n"""`
    : ''
}

Return a JSON object with:
1. "title": A strong headline, email subject line, or concise document title.
2. "content": The complete finished text in clean Markdown or prose (ready to edit or copy).
3. "highlights": 2 to 4 brief bullet strings summarizing key edits, takeaways, or structural choices.`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: promptContent,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are a Principal Editorial Writer and Communications Strategist. Deliver accurate, clean, ready-to-use writing without filler commentary.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                content: { type: Type.STRING },
                highlights: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['title', 'content', 'highlights'],
            },
          },
        })
      );

      const parsed = parseJsonSafe<{
        title: string;
        content: string;
        highlights: string[];
      }>(response.text, {
        title: 'Untitled Draft',
        content: '',
        highlights: [],
      });

      const finalContent = (parsed.content || '').trim();
      const wordCount = finalContent
        ? finalContent.split(/\s+/).filter(Boolean).length
        : 0;

      const payload = {
        mode,
        title: (parsed.title || 'Untitled Draft').trim(),
        content: finalContent,
        highlights: Array.isArray(parsed.highlights)
          ? parsed.highlights
              .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
              .slice(0, 6)
          : [],
        wordCount,
        model: MODEL_NAME,
        generatedAt: new Date().toISOString(),
      };

      setServerCache(cacheKey, payload);
      res.json({ ...payload, usage: reservation.usage });
    } catch (err) {
      const { status, message, retryAfterSec } = formatApiError(err);
      res.status(status).json({ error: message, retryAfterSec });
    } finally {
      releaseReservation?.();
    }
  });

  // Phase 3A & 3B studio endpoints
  registerCodingRoutes(router);
  registerLearningRoutes(router);

  // Remaining Phase 4-6 studio endpoints remain explicitly unimplemented
  router.all('*', (_req: Request, res: Response) => {
    res.status(501).json({
      error: 'This studio endpoint will be enabled in an upcoming Prompt Master 2.0 phase.',
    });
  });

  return router;
}
