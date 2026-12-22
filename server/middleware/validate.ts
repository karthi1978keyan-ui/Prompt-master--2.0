import { INPUT_LIMITS } from '../config/constants.ts';

export class ValidationError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export interface PromptFieldsPayload {
  audience?: string;
  tone?: string;
  context?: string;
  task?: string;
  outputFormat?: string;
}

export function assertPlainObject(
  value: unknown,
  label = 'Request body'
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ValidationError(`${label} must be a JSON object.`);
  }
  return value as Record<string, unknown>;
}

export function validateOptionalString(
  value: unknown,
  fieldName: string,
  maxLength: number
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new ValidationError(`Field "${fieldName}" must be a string.`);
  }
  if (value.length > maxLength) {
    throw new ValidationError(
      `Field "${fieldName}" exceeds the maximum length of ${maxLength.toLocaleString()} characters.`
    );
  }
  return value;
}

export function validateRequiredString(
  value: unknown,
  fieldName: string,
  maxLength: number,
  emptyMessage?: string
): string {
  if (value === undefined || value === null) {
    throw new ValidationError(emptyMessage || `Field "${fieldName}" is required.`);
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`Field "${fieldName}" must be a string.`);
  }
  if (value.length > maxLength) {
    throw new ValidationError(
      `Field "${fieldName}" exceeds the maximum length of ${maxLength.toLocaleString()} characters.`
    );
  }
  if (!value.trim()) {
    throw new ValidationError(emptyMessage || `Field "${fieldName}" cannot be empty.`);
  }
  return value;
}

export function validatePromptFields(raw: Record<string, unknown>): PromptFieldsPayload {
  return {
    audience: validateOptionalString(raw.audience, 'audience', INPUT_LIMITS.shortField),
    tone: validateOptionalString(raw.tone, 'tone', INPUT_LIMITS.shortField),
    context: validateOptionalString(raw.context, 'context', INPUT_LIMITS.mediumField),
    task: validateOptionalString(raw.task, 'task', INPUT_LIMITS.mediumField),
    outputFormat: validateOptionalString(
      raw.outputFormat,
      'outputFormat',
      INPUT_LIMITS.shortField
    ),
  };
}

export function validateStringArray(
  value: unknown,
  fieldName: string,
  maxItems: number,
  maxItemLength: number
): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new ValidationError(`Field "${fieldName}" must be an array of strings.`);
  }
  if (value.length > maxItems) {
    throw new ValidationError(
      `Field "${fieldName}" cannot contain more than ${maxItems} items.`
    );
  }
  return value.map((item, index) => {
    if (typeof item !== 'string') {
      throw new ValidationError(`Item ${index + 1} in "${fieldName}" must be a string.`);
    }
    if (item.length > maxItemLength) {
      throw new ValidationError(
        `Item ${index + 1} in "${fieldName}" exceeds ${maxItemLength} characters.`
      );
    }
    return item;
  });
}

export function validateVariableValues(
  value: unknown
): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  const obj = assertPlainObject(value, 'Field "variableValues"');
  const entries = Object.entries(obj);
  if (entries.length > INPUT_LIMITS.variablesMaxCount) {
    throw new ValidationError(
      `Field "variableValues" cannot have more than ${INPUT_LIMITS.variablesMaxCount} entries.`
    );
  }
  const validated: Record<string, string> = {};
  for (const [key, val] of entries) {
    if (key.length > INPUT_LIMITS.variableName) {
      throw new ValidationError(
        `Variable name "${key.slice(0, 24)}..." exceeds ${INPUT_LIMITS.variableName} characters.`
      );
    }
    if (typeof val !== 'string') {
      throw new ValidationError(`Value for variable "${key}" must be a string.`);
    }
    if (val.length > INPUT_LIMITS.variableValue) {
      throw new ValidationError(
        `Value for variable "${key}" exceeds ${INPUT_LIMITS.variableValue.toLocaleString()} characters.`
      );
    }
    validated[key] = val;
  }
  return validated;
}

export function validateAllowlistEnum<T extends string>(
  value: unknown,
  fieldName: string,
  allowed: readonly T[],
  fallback?: T
): T {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw new ValidationError(`Field "${fieldName}" is required.`);
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ValidationError(
      `Field "${fieldName}" must be one of: ${allowed.join(', ')}.`
    );
  }
  return value as T;
}

export function validateChatHistory(
  value: unknown,
  fieldName = 'recentHistory',
  maxTurnChars = 500
): Array<{ role: 'user' | 'assistant'; text: string }> {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new ValidationError(`Field "${fieldName}" must be an array.`);
  }
  if (value.length > INPUT_LIMITS.chatHistoryMaxItems) {
    throw new ValidationError(
      `Conversation history cannot exceed ${INPUT_LIMITS.chatHistoryMaxItems} turns.`
    );
  }
  return value.map((turn, index) => {
    const obj = assertPlainObject(turn, `History item ${index + 1}`);
    if (obj.role !== 'user' && obj.role !== 'assistant') {
      throw new ValidationError(
        `History item ${index + 1} "role" must be "user" or "assistant".`
      );
    }
    if (typeof obj.text !== 'string') {
      throw new ValidationError(`History item ${index + 1} "text" must be a string.`);
    }
    if (obj.text.length > INPUT_LIMITS.chatTurnText) {
      throw new ValidationError(
        `History item ${index + 1} "text" exceeds ${INPUT_LIMITS.chatTurnText.toLocaleString()} characters.`
      );
    }
    return {
      role: obj.role,
      text: obj.text.trim().slice(0, maxTurnChars),
    };
  });
}

export function buildFieldSummary(fields: PromptFieldsPayload): string {
  const parts: string[] = [];
  if (fields.audience?.trim()) parts.push(`Audience: ${fields.audience.trim()}`);
  if (fields.tone?.trim()) parts.push(`Tone: ${fields.tone.trim()}`);
  if (fields.context?.trim()) parts.push(`Context: ${fields.context.trim()}`);
  if (fields.task?.trim()) parts.push(`Task: ${fields.task.trim()}`);
  if (fields.outputFormat?.trim()) {
    parts.push(`Output Format: ${fields.outputFormat.trim()}`);
  }
  return parts.length > 0 ? parts.join('\n') : 'No structured fields provided.';
}
