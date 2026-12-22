import type {
  AnalysisDimension,
  PromptAnalysis,
  PromptFields,
  SmartSuggestion,
} from '../types/prompt';
import { countWords, extractTemplateVariables } from './promptHelpers';

function clamp(n: number): number {
  return Math.round(Math.min(10, Math.max(1, n)) * 10) / 10;
}

/**
 * Deterministic, zero-API-call prompt evaluation used for instant local checks.
 */
export function evaluatePromptLocally(
  promptText: string,
  fields: PromptFields
): PromptAnalysis {
  const text = promptText.trim();
  const lower = text.toLowerCase();
  const words = countWords(text);
  const vars = extractTemplateVariables(text);

  const hasRole =
    /\b(you are|act as|as a|role:|persona:)\b/i.test(text);
  const hasContext =
    /\b(context:|background:|scenario:|given that)\b/i.test(text) ||
    Boolean(fields.context.trim());
  const hasAudience =
    /\b(audience|reader|for senior|for executive|for beginner|for team)\b/i.test(text) ||
    Boolean(fields.audience.trim());
  const hasConstraints =
    /\b(constraint|must not|do not|never|avoid|only|limit|at most|strictly|if missing)\b/i.test(
      text
    );
  const hasFormat =
    /\b(format|markdown|json|table|bullet|numbered|schema|section|output)\b/i.test(
      text
    ) || Boolean(fields.outputFormat.trim());
  const hasStepStructure =
    /(^|\n)\s*(\d+\.|-|\*)\s+/m.test(text) || words >= 35;

  const clarityScore = clamp(
    4.5 +
      (words >= 25 ? 1.5 : words >= 12 ? 0.8 : 0) +
      (hasStepStructure ? 1.5 : 0) +
      (!/\b(maybe|kind of|sort of|etc\.|things|stuff)\b/i.test(lower) ? 1.2 : 0) +
      (vars.length > 0 ? 0.6 : 0)
  );

  const contextScore = clamp(
    3.5 +
      (hasRole ? 2.5 : 0) +
      (hasContext ? 2.2 : 0) +
      (hasAudience ? 1.3 : 0)
  );

  const taskScore = clamp(
    4.0 +
      (fields.task.trim() ? 1.6 : 0) +
      (words >= 30 ? 1.8 : 0.7) +
      (hasStepStructure ? 1.6 : 0)
  );

  const constraintsScore = clamp(
    3.0 +
      (hasConstraints ? 3.5 : 0) +
      (/\b(do not fabricate|do not invent|if unknown|null|tbd)\b/i.test(lower) ? 2.0 : 0) +
      (/\b(word|sentence|length|max|under \d+)\b/i.test(lower) ? 0.8 : 0)
  );

  const formatScore = clamp(
    3.5 +
      (hasFormat ? 3.0 : 0) +
      (/\b(markdown|json|table|schema|headings|sections)\b/i.test(lower) ? 2.2 : 0) +
      (fields.outputFormat.trim() ? 0.8 : 0)
  );

  const dimensions: AnalysisDimension[] = [
    {
      name: 'Clarity & Precision',
      score: clarityScore,
      feedback:
        clarityScore >= 7.5
          ? 'Instructions read cleanly with specific terminology and low ambiguity.'
          : 'Break the instructions into numbered steps and replace broad phrasing with concrete verbs.',
    },
    {
      name: 'Context & Role Framing',
      score: contextScore,
      feedback:
        contextScore >= 7.5
          ? 'Includes clear role framing and situational context.'
          : 'Add an explicit expert persona and target audience so the model calibrates depth.',
    },
    {
      name: 'Task Specificity',
      score: taskScore,
      feedback:
        taskScore >= 7.5
          ? 'Core task scope is well defined.'
          : 'Specify the exact inputs, evaluation criteria, or sub-tasks expected.',
    },
    {
      name: 'Constraints & Guardrails',
      score: constraintsScore,
      feedback:
        constraintsScore >= 7.5
          ? 'Contains explicit boundaries and negative constraints.'
          : 'Add explicit rules for missing data, scope limits, and what the model should avoid.',
    },
    {
      name: 'Output Format Alignment',
      score: formatScore,
      feedback:
        formatScore >= 7.5
          ? 'Output structure and formatting expectations are clearly stated.'
          : 'Define the exact response layout (sections, JSON keys, or table columns).',
    },
  ];

  const avg =
    dimensions.reduce((sum, d) => sum + d.score, 0) / dimensions.length;
  const overallScore = Math.round(avg * 10) / 10;

  const strengths: string[] = [];
  const gaps: string[] = [];

  if (hasRole) strengths.push('Establishes a clear role or perspective.');
  else gaps.push('Missing an explicit persona or role instruction.');

  if (hasConstraints) strengths.push('Includes behavioral constraints or boundaries.');
  else gaps.push('Lacks negative constraints or missing-data guardrails.');

  if (hasFormat) strengths.push('Specifies an expected output structure.');
  else gaps.push('Output format or section structure is not yet pinned down.');

  if (vars.length > 0) {
    strengths.push(`Parameterized with ${vars.length} reusable {{variable}} placeholder(s).`);
  } else {
    gaps.push('Consider adding {{variable}} placeholders for reusable inputs.');
  }

  const verdict =
    overallScore >= 8
      ? 'Instant local check: well-structured draft ready for testing or final AI calibration.'
      : overallScore >= 6
      ? 'Instant local check: solid foundation—tightening constraints and formatting will lift consistency.'
      : 'Instant local check: draft is currently brief; add role framing, constraints, and an explicit output layout.';

  return {
    overallScore,
    verdict,
    dimensions,
    strengths: strengths.slice(0, 3),
    gaps: gaps.slice(0, 3),
    analyzedAt: new Date().toISOString(),
    source: 'local',
  };
}

/**
 * Deterministic, zero-API-call smart suggestions based on missing prompt elements.
 */
export function getLocalSuggestions(
  promptText: string,
  fields: PromptFields
): SmartSuggestion[] {
  const text = promptText.trim();
  const suggestions: SmartSuggestion[] = [];

  if (!/\b(you are|act as|role:)\b/i.test(text)) {
    const audienceHint = fields.audience.trim() || 'technical stakeholders';
    suggestions.push({
      id: 'local-sug-role',
      category: 'Context',
      title: 'Add explicit expert role framing',
      description:
        'Opening with a focused role helps anchor domain vocabulary and reasoning depth for zero extra API cost.',
      patchType: 'replace',
      patchText: `You are a Principal Domain Specialist preparing work tailored for ${audienceHint}.\n\n${text}`.trim(),
    });
  }

  if (!/\b(must not|do not|never|avoid|if missing|fabricate)\b/i.test(text)) {
    suggestions.push({
      id: 'local-sug-guardrails',
      category: 'Constraints',
      title: 'Add anti-hallucination guardrails',
      description:
        'Prevents the model from inventing metrics or assumptions when source details are incomplete.',
      patchType: 'append',
      patchText: `Constraints:\n- Base claims strictly on the provided input; do not fabricate figures or citations.\n- If required details are missing, flag them explicitly as [Missing Input].`,
    });
  }

  if (extractTemplateVariables(text).length === 0) {
    suggestions.push({
      id: 'local-sug-variable',
      category: 'Variables',
      title: 'Parameterize with {{input_data}} placeholder',
      description:
        'Separating instructions from dynamic input makes this prompt reusable in your library and Test Sandbox.',
      patchType: 'append',
      patchText: `Input Data:\n{{input_data}}`,
    });
  }

  if (!/\b(output format|markdown|json|table|sections)\b/i.test(text)) {
    const fmt = fields.outputFormat.trim() || 'Structured Markdown';
    suggestions.push({
      id: 'local-sug-format',
      category: 'Format',
      title: 'Pin explicit output layout',
      description:
        'Explicit section headings and length caps produce much more predictable sample outputs.',
      patchType: 'append',
      patchText: `Output Format (${fmt}):\n- Executive Summary (2 sentences max)\n- Key Findings or Action Items (concise bullet list)\n- Next Steps`,
    });
  }

  if (!fields.tone.trim()) {
    suggestions.push({
      id: 'local-sug-tone',
      category: 'Tone',
      title: 'Set a clear analytical tone',
      description:
        'Populating the Tone parameter keeps future AI generation and improvements aligned.',
      patchType: 'field_update',
      fieldTarget: 'tone',
      patchText: 'Direct & Analytical',
    });
  }

  return suggestions;
}
