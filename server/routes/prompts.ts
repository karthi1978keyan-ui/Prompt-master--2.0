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
  buildFieldSummary,
  ValidationError,
  validateChatHistory,
  validateOptionalString,
  validatePromptFields,
  validateRequiredString,
  validateStringArray,
  validateVariableValues,
} from '../middleware/validate.ts';
import {
  clampScore,
  formatApiError,
  getGeminiClient,
  getServerCache,
  makeServerCacheKey,
  parseJsonSafe,
  setServerCache,
  withRetry,
} from '../services/gemini.ts';

function getRequestUid(req: Request): string {
  return (req as AuthenticatedRequest).uid || 'anonymous';
}

export function createPromptsRouter(): express.Router {
  const router = express.Router();

  // Usage snapshot for signed-in users (hourly/daily budget + 12s pacing info)
  router.get('/usage', (req: Request, res: Response) => {
    const uid = getRequestUid(req);
    res.json({
      ...getUidUsageSnapshot(uid),
      scope: 'single-instance-in-memory',
    });
  });

  // 0. Unified Batched Studio Suite
  router.post('/suite', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);
      const rawMode = body.mode === undefined ? 'generate' : body.mode;
      if (rawMode !== 'generate' && rawMode !== 'improve') {
        throw new ValidationError('Field "mode" must be "generate" or "improve".');
      }
      const mode = rawMode;
      const isImprove = mode === 'improve';

      const { audience, tone, context, task, outputFormat } = validatePromptFields(body);
      const extraNotes = validateOptionalString(
        body.extraNotes,
        'extraNotes',
        INPUT_LIMITS.mediumField
      );
      const currentPrompt = isImprove
        ? validateRequiredString(
            body.currentPrompt,
            'currentPrompt',
            INPUT_LIMITS.prompt,
            'Prompt text is required to run AI improvement.'
          )
        : validateOptionalString(body.currentPrompt, 'currentPrompt', INPUT_LIMITS.prompt);

      if (!isImprove && !task?.trim() && !context?.trim()) {
        throw new ValidationError(
          'Please provide at least a Task or Context to generate a prompt.'
        );
      }

      // Check UID-scoped server cache BEFORE reserving upstream Gemini budget/pacing
      const cacheKey = makeServerCacheKey('suite', uid, {
        mode,
        currentPrompt,
        audience,
        tone,
        context,
        task,
        outputFormat,
        extraNotes,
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

      const fieldSummary = buildFieldSummary({ audience, tone, context, task, outputFormat });
      const startedAt = Date.now();

      const actionDirective = isImprove
        ? `MODE: IMPROVE EXISTING PROMPT
Upgrade and refine the draft below while preserving its core intent. Provide 3 concrete items in changesSummary.

Current Draft:
"""
${currentPrompt!.trim()}
"""`
        : `MODE: GENERATE NEW PROMPT
Create a high-precision, production-ready AI prompt from the specification below. Return an empty array [] for changesSummary.`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `${actionDirective}

Target Parameters:
${fieldSummary}
${extraNotes?.trim() ? `Steering Instructions: ${extraNotes.trim()}` : ''}

Produce ALL FOUR studio deliverables in this single response:
1. PROMPT CRAFTING:
   - title (concise), category (Engineering, Product, Operations, Marketing, Research, Writing, or General), prompt (full polished prompt with {{variable_name}} placeholders where dynamic input belongs), rationale (1-2 sentences), changesSummary (3 items if improving, [] if generating), suggestedVariables (name, description, realistic exampleValue).
2. QUALITY ANALYSIS (out of 10, calibrated honestly):
   - Evaluate the FINAL resulting prompt across these 5 exact dimensions (0.0 to 10.0):
     "Clarity & Precision", "Context & Role Framing", "Task Specificity", "Constraints & Guardrails", "Output Format Alignment"
   - Include overallScore, 1-sentence verdict, 2-3 strengths, and 1-3 remaining gaps.
3. SMART SUGGESTIONS:
   - 3 concise, copy-ready follow-up suggestions (category one of Clarity/Context/Constraints/Variables/Format/Tone, title, description, patchType one of append/replace/field_update, optional fieldTarget, exact patchText).
4. SAMPLE TEST RUN:
   - Using the suggestedVariables' exampleValues (and a brief sampleUserInput if helpful), produce a realistic, concise sampleOutput (100-180 words) demonstrating what the final prompt outputs in practice.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are a Principal Prompt Engineer. Deliver prompt crafting, calibrated scoring out of 10, concrete patches, and a realistic sample test output in one compact, accurate JSON payload.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                prompt: { type: Type.STRING },
                rationale: { type: Type.STRING },
                changesSummary: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      area: { type: Type.STRING },
                      change: { type: Type.STRING },
                      impact: { type: Type.STRING },
                    },
                    required: ['area', 'change', 'impact'],
                  },
                },
                suggestedVariables: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      description: { type: Type.STRING },
                      exampleValue: { type: Type.STRING },
                    },
                    required: ['name', 'description', 'exampleValue'],
                  },
                },
                analysis: {
                  type: Type.OBJECT,
                  properties: {
                    overallScore: { type: Type.NUMBER },
                    verdict: { type: Type.STRING },
                    dimensions: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          name: { type: Type.STRING },
                          score: { type: Type.NUMBER },
                          feedback: { type: Type.STRING },
                        },
                        required: ['name', 'score', 'feedback'],
                      },
                    },
                    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                    gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['overallScore', 'verdict', 'dimensions', 'strengths', 'gaps'],
                },
                suggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      category: { type: Type.STRING },
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      patchType: { type: Type.STRING },
                      fieldTarget: { type: Type.STRING },
                      patchText: { type: Type.STRING },
                    },
                    required: ['id', 'category', 'title', 'description', 'patchType', 'patchText'],
                  },
                },
                sampleUserInput: { type: Type.STRING },
                sampleOutput: { type: Type.STRING },
              },
              required: [
                'title',
                'category',
                'prompt',
                'rationale',
                'changesSummary',
                'suggestedVariables',
                'analysis',
                'suggestions',
                'sampleUserInput',
                'sampleOutput',
              ],
            },
          },
        })
      );

      const parsed = parseJsonSafe<{
        title: string;
        category: string;
        prompt: string;
        rationale: string;
        changesSummary: Array<{ area: string; change: string; impact: string }>;
        suggestedVariables: Array<{ name: string; description: string; exampleValue: string }>;
        analysis: {
          overallScore: number;
          verdict: string;
          dimensions: Array<{ name: string; score: number; feedback: string }>;
          strengths: string[];
          gaps: string[];
        };
        suggestions: Array<{
          id: string;
          category: string;
          title: string;
          description: string;
          patchType: string;
          fieldTarget?: string;
          patchText: string;
        }>;
        sampleUserInput: string;
        sampleOutput: string;
      }>(response.text, {
        title: 'Untitled Prompt',
        category: 'General',
        prompt: currentPrompt || '',
        rationale: '',
        changesSummary: [],
        suggestedVariables: [],
        analysis: {
          overallScore: 0,
          verdict: 'Unable to score.',
          dimensions: [],
          strengths: [],
          gaps: [],
        },
        suggestions: [],
        sampleUserInput: '',
        sampleOutput: '',
      });

      const executionTimeMs = Date.now() - startedAt;
      const now = new Date().toISOString();
      const sampleOut = (parsed.sampleOutput || '').trim();
      const wordCount = sampleOut ? sampleOut.split(/\s+/).filter(Boolean).length : 0;

      const variableValues: Record<string, string> = {};
      for (const v of parsed.suggestedVariables || []) {
        variableValues[v.name] = v.exampleValue;
      }

      const payload = {
        title: parsed.title || 'Untitled Prompt',
        category: parsed.category || 'General',
        prompt: parsed.prompt || '',
        rationale: parsed.rationale || '',
        changesSummary: parsed.changesSummary || [],
        suggestedVariables: parsed.suggestedVariables || [],
        analysis: {
          overallScore: clampScore(parsed.analysis?.overallScore ?? 0),
          verdict: parsed.analysis?.verdict || '',
          dimensions: (parsed.analysis?.dimensions || []).map((d) => ({
            ...d,
            score: clampScore(d.score),
          })),
          strengths: parsed.analysis?.strengths || [],
          gaps: parsed.analysis?.gaps || [],
          analyzedAt: now,
          source: 'ai' as const,
        },
        suggestions: (parsed.suggestions || []).map((s, idx) => ({
          ...s,
          id: s.id || `sug-${Date.now()}-${idx}`,
        })),
        sampleInput: parsed.sampleUserInput || '',
        variableValues,
        testResult: {
          output: sampleOut,
          executionTimeMs,
          wordCount,
          model: MODEL_NAME,
          ranAt: now,
        },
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

  // 1. Generate a complete structured prompt
  router.post('/generate', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);
      const { audience, tone, context, task, outputFormat } = validatePromptFields(body);
      const extraNotes = validateOptionalString(
        body.extraNotes,
        'extraNotes',
        INPUT_LIMITS.mediumField
      );

      if (!task?.trim() && !context?.trim()) {
        throw new ValidationError(
          'Please provide at least a Task or Context to generate a prompt.'
        );
      }

      const cacheKey = makeServerCacheKey('generate', uid, {
        audience,
        tone,
        context,
        task,
        outputFormat,
        extraNotes,
      });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({ ...cached, cachedOnServer: true, usage: getUidUsageSnapshot(uid) });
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

      const fieldSummary = buildFieldSummary({ audience, tone, context, task, outputFormat });

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Create a high-precision, production-ready AI prompt based on the following specification:

${fieldSummary}
${extraNotes?.trim() ? `Additional Instructions: ${extraNotes.trim()}` : ''}

Requirements:
1. Assign a sharp, domain-authentic persona or role matching the task and audience.
2. Incorporate all provided Audience, Tone, Context, Task, and Output Format instructions faithfully.
3. Add clear execution constraints and edge-case guardrails (e.g., avoid fabricating missing data, follow formatting strictly).
4. Use clean {{variable_name}} placeholders wherever the user will supply dynamic input during reuse.
5. Return a concise title, category label (e.g. Engineering, Product, Writing, Operations, Research, Marketing), the full prompt text, a brief 1-2 sentence rationale, and suggested variables with realistic example values.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are a Principal Prompt Engineer. Craft crisp, unambiguous, modular prompts without fluff or filler.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                prompt: { type: Type.STRING },
                rationale: { type: Type.STRING },
                suggestedVariables: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      description: { type: Type.STRING },
                      exampleValue: { type: Type.STRING },
                    },
                    required: ['name', 'description', 'exampleValue'],
                  },
                },
              },
              required: ['title', 'category', 'prompt', 'rationale', 'suggestedVariables'],
            },
          },
        })
      );

      const result = parseJsonSafe(response.text, {
        title: 'Untitled Prompt',
        category: 'General',
        prompt: '',
        rationale: '',
        suggestedVariables: [],
      });

      setServerCache(cacheKey, result);
      res.json({ ...result, usage: reservation.usage });
    } catch (err) {
      const { status, message, retryAfterSec } = formatApiError(err);
      res.status(status).json({ error: message, retryAfterSec });
    } finally {
      releaseReservation?.();
    }
  });

  // 2. Improve an existing prompt
  router.post('/improve', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);
      const currentPrompt = validateRequiredString(
        body.currentPrompt,
        'currentPrompt',
        INPUT_LIMITS.prompt,
        'Prompt text is required to run AI improvement.'
      );
      const { audience, tone, context, task, outputFormat } = validatePromptFields(body);
      const improvementGoal = validateOptionalString(
        body.improvementGoal,
        'improvementGoal',
        INPUT_LIMITS.improvementGoal
      );

      const cacheKey = makeServerCacheKey('improve', uid, {
        currentPrompt,
        audience,
        tone,
        context,
        task,
        outputFormat,
        improvementGoal,
      });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({ ...cached, cachedOnServer: true, usage: getUidUsageSnapshot(uid) });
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

      const fieldSummary = buildFieldSummary({ audience, tone, context, task, outputFormat });

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Upgrade and refine the following draft prompt while preserving its core intent.

Current Prompt:
"""
${currentPrompt.trim()}
"""

Structured Target Parameters:
${fieldSummary}
${improvementGoal?.trim() ? `Specific Improvement Goal: ${improvementGoal.trim()}` : ''}

Instructions:
- Eliminate ambiguity, vague adjectives, and conflicting instructions.
- Strengthen role framing, step-by-step task clarity, guardrails, and output formatting alignment.
- Preserve existing {{variable}} placeholders and introduce helpful ones only if clearly missing.
- Provide 3 to 5 concrete items in changesSummary detailing what was improved and why.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are a Principal Prompt Engineer optimizing prompts for deterministic, high-signal LLM outputs.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                improvedPrompt: { type: Type.STRING },
                changesSummary: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      area: { type: Type.STRING },
                      change: { type: Type.STRING },
                      impact: { type: Type.STRING },
                    },
                    required: ['area', 'change', 'impact'],
                  },
                },
                suggestedVariables: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      description: { type: Type.STRING },
                      exampleValue: { type: Type.STRING },
                    },
                    required: ['name', 'description', 'exampleValue'],
                  },
                },
              },
              required: ['improvedPrompt', 'changesSummary', 'suggestedVariables'],
            },
          },
        })
      );

      const result = parseJsonSafe(response.text, {
        improvedPrompt: currentPrompt,
        changesSummary: [],
        suggestedVariables: [],
      });

      setServerCache(cacheKey, result);
      res.json({ ...result, usage: reservation.usage });
    } catch (err) {
      const { status, message, retryAfterSec } = formatApiError(err);
      res.status(status).json({ error: message, retryAfterSec });
    } finally {
      releaseReservation?.();
    }
  });

  // 3. Analyze prompt with scores out of 10
  router.post('/analyze', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);
      const prompt = validateRequiredString(
        body.prompt,
        'prompt',
        INPUT_LIMITS.prompt,
        'Prompt text is required for analysis.'
      );
      const { audience, tone, context, task, outputFormat } = validatePromptFields(body);

      const cacheKey = makeServerCacheKey('analyze', uid, {
        prompt,
        audience,
        tone,
        context,
        task,
        outputFormat,
      });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({ ...cached, cachedOnServer: true, usage: getUidUsageSnapshot(uid) });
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

      const fieldSummary = buildFieldSummary({ audience, tone, context, task, outputFormat });

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Evaluate the following prompt rigorously and return calibrated scores out of 10 (e.g. 7.5, 8.8, 4.2 — do not inflate scores; reserve 9+ for genuinely airtight prompts).

Prompt Under Review:
"""
${prompt.trim()}
"""

Intended Metadata Fields:
${fieldSummary}

Score each of these 5 exact dimensions from 0.0 to 10.0:
1. Clarity & Precision
2. Context & Role Framing
3. Task Specificity
4. Constraints & Guardrails
5. Output Format Alignment

Calculate overallScore (0.0 to 10.0) reflecting the weighted quality of all 5 dimensions, write a crisp 1-sentence verdict, list 2-3 specific strengths, and list 2-3 specific gaps.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are an objective Prompt Evaluation Auditor. Give honest, calibrated scores out of 10 with concrete technical feedback.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                overallScore: { type: Type.NUMBER },
                verdict: { type: Type.STRING },
                dimensions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      score: { type: Type.NUMBER },
                      feedback: { type: Type.STRING },
                    },
                    required: ['name', 'score', 'feedback'],
                  },
                },
                strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['overallScore', 'verdict', 'dimensions', 'strengths', 'gaps'],
            },
          },
        })
      );

      const parsed = parseJsonSafe<{
        overallScore: number;
        verdict: string;
        dimensions: Array<{ name: string; score: number; feedback: string }>;
        strengths: string[];
        gaps: string[];
      }>(response.text, {
        overallScore: 0,
        verdict: 'Unable to evaluate prompt.',
        dimensions: [],
        strengths: [],
        gaps: [],
      });

      const payload = {
        ...parsed,
        overallScore: clampScore(parsed.overallScore),
        dimensions: (parsed.dimensions || []).map((d) => ({
          ...d,
          score: clampScore(d.score),
        })),
        analyzedAt: new Date().toISOString(),
        source: 'ai' as const,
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

  // 4. Smart prompt suggestions
  router.post('/suggest', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);
      const prompt = validateOptionalString(body.prompt, 'prompt', INPUT_LIMITS.prompt);
      const { audience, tone, context, task, outputFormat } = validatePromptFields(body);

      if (!prompt?.trim() && !task?.trim() && !context?.trim()) {
        throw new ValidationError(
          'Provide a prompt draft or task/context fields to get smart suggestions.'
        );
      }

      const cacheKey = makeServerCacheKey('suggest', uid, {
        prompt,
        audience,
        tone,
        context,
        task,
        outputFormat,
      });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({ ...cached, cachedOnServer: true, usage: getUidUsageSnapshot(uid) });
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

      const fieldSummary = buildFieldSummary({ audience, tone, context, task, outputFormat });

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Inspect the prompt and its structured fields below, then generate 4 to 5 high-impact, directly applicable Smart Suggestions.

Current Prompt:
"""
${prompt?.trim() || '(No prompt drafted yet — suggest additions based on fields below.)'}
"""

Structured Fields:
${fieldSummary}

For each suggestion:
- category: one of "Clarity", "Context", "Constraints", "Variables", "Format", "Tone"
- title: concise action-oriented title (max 7 words)
- description: 1-2 sentences explaining the measurable benefit
- patchType: "append" (a concrete block/clause to append to the prompt), "replace" (a full upgraded prompt if structural change is needed), or "field_update" (updates one of the structured fields)
- fieldTarget: required ONLY when patchType is "field_update", one of "audience", "tone", "context", "task", "outputFormat"
- patchText: exact ready-to-insert text, clause, or field value (never placeholder advice like "Add more context here")`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You provide concrete, copy-ready prompt patches—never vague advice.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                suggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      category: { type: Type.STRING },
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      patchType: { type: Type.STRING },
                      fieldTarget: { type: Type.STRING },
                      patchText: { type: Type.STRING },
                    },
                    required: ['id', 'category', 'title', 'description', 'patchType', 'patchText'],
                  },
                },
              },
              required: ['suggestions'],
            },
          },
        })
      );

      const parsed = parseJsonSafe<{
        suggestions: Array<{
          id: string;
          category: string;
          title: string;
          description: string;
          patchType: string;
          fieldTarget?: string;
          patchText: string;
        }>;
      }>(response.text, { suggestions: [] });

      const payload = {
        suggestions: (parsed.suggestions || []).map((item, idx) => ({
          ...item,
          id: item.id || `sug-${Date.now()}-${idx}`,
        })),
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

  // 5. Generate realistic sample input values for testing
  router.post('/sample-input', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);
      const prompt = validateOptionalString(body.prompt, 'prompt', INPUT_LIMITS.prompt);
      const audience = validateOptionalString(body.audience, 'audience', INPUT_LIMITS.shortField);
      const task = validateOptionalString(body.task, 'task', INPUT_LIMITS.mediumField);
      const variables = validateStringArray(
        body.variables,
        'variables',
        INPUT_LIMITS.variablesMaxCount,
        INPUT_LIMITS.variableName
      );

      if (!prompt?.trim() && !task?.trim()) {
        throw new ValidationError('Provide a prompt first to generate sample test inputs.');
      }

      const cacheKey = makeServerCacheKey('sample-input', uid, {
        prompt,
        variables,
        audience,
        task,
      });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({ ...cached, cachedOnServer: true, usage: getUidUsageSnapshot(uid) });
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

      const varList = variables;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Generate realistic, domain-authentic sample test data to test the prompt below.

Prompt:
"""
${prompt?.trim() || task?.trim()}
"""
${audience ? `Target Audience: ${audience}` : ''}
${varList.length > 0 ? `Template Variables Found: ${varList.join(', ')}` : 'No {{variable}} placeholders found; generate a realistic sampleUserInput scenario.'}

Return both:
- variableValues: array of { name, value } for each template variable (empty if none)
- sampleUserInput: a realistic user message / payload if the prompt expects follow-up input (or a brief test scenario note)`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                variableValues: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      value: { type: Type.STRING },
                    },
                    required: ['name', 'value'],
                  },
                },
                sampleUserInput: { type: Type.STRING },
              },
              required: ['variableValues', 'sampleUserInput'],
            },
          },
        })
      );

      const parsed = parseJsonSafe(response.text, {
        variableValues: [],
        sampleUserInput: '',
      });

      setServerCache(cacheKey, parsed);
      res.json({ ...parsed, usage: reservation.usage });
    } catch (err) {
      const { status, message, retryAfterSec } = formatApiError(err);
      res.status(status).json({ error: message, retryAfterSec });
    } finally {
      releaseReservation?.();
    }
  });

  // 6. Test prompt with sample inputs and return real sample output
  router.post('/test', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);
      const prompt = validateRequiredString(
        body.prompt,
        'prompt',
        INPUT_LIMITS.prompt,
        'Prompt text is required to run a test.'
      );
      const sampleInput = validateOptionalString(
        body.sampleInput,
        'sampleInput',
        INPUT_LIMITS.mediumField
      );
      const variableValues = validateVariableValues(body.variableValues);

      const cacheKey = makeServerCacheKey('test', uid, { prompt, sampleInput, variableValues });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({ ...cached, cachedOnServer: true, usage: getUidUsageSnapshot(uid) });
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

      let compiledPrompt = prompt.trim();
      if (variableValues && typeof variableValues === 'object') {
        for (const [key, val] of Object.entries(variableValues)) {
          const safeKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const regex = new RegExp(`\\{\\{\\s*${safeKey}\\s*\\}\\}`, 'g');
          compiledPrompt = compiledPrompt.replace(regex, val || `[${key}]`);
        }
      }

      const combinedContents = sampleInput?.trim()
        ? `${compiledPrompt}\n\n---\nInput Data:\n${sampleInput.trim()}`
        : compiledPrompt;

      const startedAt = Date.now();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: combinedContents,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      const output = (response.text ?? '').trim();
      const executionTimeMs = Date.now() - startedAt;
      const wordCount = output ? output.split(/\s+/).filter(Boolean).length : 0;

      const payload = {
        output,
        executionTimeMs,
        wordCount,
        model: MODEL_NAME,
        ranAt: new Date().toISOString(),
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

  // 7. Compact Conversation with Gemini (recent turns + current prompt context)
  router.post('/chat', async (req: Request, res: Response) => {
    let releaseReservation: (() => void) | null = null;
    try {
      const uid = getRequestUid(req);
      const body = assertPlainObject(req.body);
      const message = validateRequiredString(
        body.message,
        'message',
        INPUT_LIMITS.chatMessage,
        'Please enter a message to send to Gemini.'
      );
      const validatedHistory = validateChatHistory(body.recentHistory);
      const currentPrompt =
        validateOptionalString(body.currentPrompt, 'currentPrompt', INPUT_LIMITS.prompt) ?? '';
      const fieldsObj =
        body.fields === undefined ? {} : assertPlainObject(body.fields, 'Field "fields"');
      const fields = validatePromptFields(fieldsObj);

      const compactHistory = validatedHistory.slice(-6);
      const compactPrompt = currentPrompt.trim().slice(0, 3000);
      const compactFields = buildFieldSummary(fields);

      const cacheKey = makeServerCacheKey('chat', uid, {
        message,
        compactHistory,
        compactPrompt,
        compactFields,
      });
      const cached = getServerCache<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json({ ...cached, cachedOnServer: true, usage: getUidUsageSnapshot(uid) });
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

      const historyBlock =
        compactHistory.length > 0
          ? compactHistory
              .map((m) => `${m.role === 'user' ? 'User' : 'Gemini'}: ${m.text}`)
              .join('\n')
          : 'No prior messages.';

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Current Prompt Draft in Builder:
"""
${compactPrompt || '(Empty draft)'}
"""

Builder Parameters:
${compactFields}

Recent Conversation:
${historyBlock}

Latest User Message:
${message.trim()}

Respond concisely and helpfully:
- If the user asks to modify, rewrite, tighten, or adapt the prompt, explain briefly in "reply" and put the full updated prompt in "refinedPrompt" (and an optional concise "suggestedTitle").
- If the user is only asking a question or brainstorming without needing a draft rewrite, answer clearly in "reply" and leave "refinedPrompt" and "suggestedTitle" as empty strings "".`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'You are a collaborative Prompt Engineering Partner. Give crisp, practical answers and clean prompt revisions without filler.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                refinedPrompt: { type: Type.STRING },
                suggestedTitle: { type: Type.STRING },
              },
              required: ['reply', 'refinedPrompt', 'suggestedTitle'],
            },
          },
        })
      );

      const parsed = parseJsonSafe<{
        reply: string;
        refinedPrompt: string;
        suggestedTitle: string;
      }>(response.text, {
        reply: 'Here is a suggested refinement based on your draft.',
        refinedPrompt: '',
        suggestedTitle: '',
      });

      const payload = {
        reply: (parsed.reply || '').trim(),
        refinedPrompt: (parsed.refinedPrompt || '').trim(),
        suggestedTitle: (parsed.suggestedTitle || '').trim(),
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

  return router;
}
