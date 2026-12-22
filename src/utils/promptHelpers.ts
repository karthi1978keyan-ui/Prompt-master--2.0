import type { PromptFields } from '../types/prompt';

export function extractTemplateVariables(promptText: string): string[] {
  const matches = promptText.matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g);
  const seen = new Set<string>();
  for (const match of matches) {
    if (match[1]) {
      seen.add(match[1]);
    }
  }
  return Array.from(seen);
}

export function composeDraftFromFields(fields: PromptFields): string {
  const sections: string[] = [];

  if (fields.audience.trim()) {
    sections.push(`Target Audience:\n${fields.audience.trim()}`);
  }
  if (fields.tone.trim()) {
    sections.push(`Tone & Style:\n${fields.tone.trim()}`);
  }
  if (fields.context.trim()) {
    sections.push(`Context:\n${fields.context.trim()}`);
  }
  if (fields.task.trim()) {
    sections.push(`Task:\n${fields.task.trim()}`);
  }
  if (fields.outputFormat.trim()) {
    sections.push(`Output Format:\n${fields.outputFormat.trim()}`);
  }

  return sections.join('\n\n');
}

export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function getScoreLabel(score: number): {
  label: string;
  textClass: string;
  barClass: string;
} {
  if (score >= 8.5) {
    return {
      label: 'Strong',
      textClass: 'text-emerald-400',
      barClass: 'bg-emerald-500',
    };
  }
  if (score >= 6.5) {
    return {
      label: 'Solid',
      textClass: 'text-indigo-400',
      barClass: 'bg-indigo-500',
    };
  }
  if (score >= 4.5) {
    return {
      label: 'Needs Work',
      textClass: 'text-amber-400',
      barClass: 'bg-amber-500',
    };
  }
  return {
    label: 'Weak',
    textClass: 'text-rose-400',
    barClass: 'bg-rose-500',
  };
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
