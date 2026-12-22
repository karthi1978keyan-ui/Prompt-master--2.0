import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '../../utils/promptHelpers';

interface SafeCodeBlockProps {
  code: string;
  language?: string;
  showLineNumbers?: boolean;
  maxHeightClass?: string;
  headerRight?: React.ReactNode;
}

type TokenKind =
  | 'plain'
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'type'
  | 'tag'
  | 'attr';

interface Token {
  kind: TokenKind;
  text: string;
}

const LANGUAGE_KEYWORDS: Record<string, Set<string>> = {
  js: new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'default', 'delete', 'do', 'else', 'export', 'extends', 'false', 'finally',
    'for', 'from', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new',
    'null', 'of', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true',
    'try', 'typeof', 'undefined', 'var', 'void', 'while', 'yield',
  ]),
  ts: new Set([
    'abstract', 'any', 'as', 'async', 'await', 'boolean', 'break', 'case', 'catch',
    'class', 'const', 'continue', 'declare', 'default', 'delete', 'else', 'enum',
    'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'if',
    'implements', 'import', 'in', 'infer', 'instanceof', 'interface', 'keyof',
    'let', 'module', 'namespace', 'never', 'new', 'null', 'number', 'object', 'of',
    'private', 'protected', 'public', 'readonly', 'return', 'static', 'string',
    'super', 'switch', 'this', 'throw', 'true', 'try', 'type', 'typeof',
    'undefined', 'unknown', 'var', 'void', 'while', 'yield',
  ]),
  python: new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
    'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global',
    'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass',
    'raise', 'return', 'self', 'True', 'try', 'while', 'with', 'yield',
  ]),
  java: new Set([
    'abstract', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
    'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends',
    'false', 'final', 'finally', 'float', 'for', 'if', 'implements', 'import',
    'instanceof', 'int', 'interface', 'long', 'new', 'null', 'package', 'private',
    'protected', 'public', 'record', 'return', 'short', 'static', 'super',
    'switch', 'this', 'throw', 'throws', 'true', 'try', 'var', 'void', 'while',
  ]),
  cpp: new Set([
    'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const',
    'constexpr', 'continue', 'default', 'delete', 'do', 'double', 'else', 'enum',
    'explicit', 'false', 'float', 'for', 'if', 'include', 'inline', 'int', 'long',
    'namespace', 'new', 'noexcept', 'nullptr', 'override', 'private', 'protected',
    'public', 'return', 'short', 'signed', 'sizeof', 'static', 'std', 'struct',
    'switch', 'template', 'this', 'throw', 'true', 'try', 'typename', 'unsigned',
    'using', 'virtual', 'void', 'while',
  ]),
  sql: new Set([
    'add', 'all', 'alter', 'and', 'as', 'asc', 'between', 'by', 'case', 'create',
    'delete', 'desc', 'distinct', 'drop', 'else', 'end', 'exists', 'from', 'full',
    'group', 'having', 'in', 'index', 'inner', 'insert', 'into', 'is', 'join',
    'left', 'like', 'limit', 'not', 'null', 'offset', 'on', 'or', 'order', 'outer',
    'primary', 'references', 'right', 'select', 'set', 'table', 'then', 'union',
    'unique', 'update', 'values', 'view', 'when', 'where', 'with',
  ]),
};

function normalizeLang(raw?: string): string {
  const lower = (raw || 'text').toLowerCase().trim();
  if (lower === 'javascript' || lower === 'jsx' || lower === 'mjs' || lower === 'cjs') return 'js';
  if (lower === 'typescript' || lower === 'tsx') return 'ts';
  if (lower === 'py') return 'python';
  if (lower === 'c++' || lower === 'cc' || lower === 'cxx' || lower === 'c' || lower === 'h') return 'cpp';
  if (lower === 'htm' || lower === 'xml' || lower === 'svg') return 'html';
  if (lower === 'scss' || lower === 'sass') return 'css';
  return lower;
}

function tokenizeLine(line: string, langKey: string): Token[] {
  const tokens: Token[] = [];
  if (!line) return tokens;

  const isHtml = langKey === 'html';
  const isCss = langKey === 'css';
  const isSql = langKey === 'sql';
  const isPy = langKey === 'python';
  const keywords = LANGUAGE_KEYWORDS[langKey] ?? LANGUAGE_KEYWORDS.ts;

  let i = 0;
  const n = line.length;

  const pushPlain = (ch: string) => {
    const last = tokens[tokens.length - 1];
    if (last && last.kind === 'plain') {
      last.text += ch;
    } else {
      tokens.push({ kind: 'plain', text: ch });
    }
  };

  while (i < n) {
    const rest = line.slice(i);

    // Line comments
    if (
      (isPy && line[i] === '#') ||
      (isSql && rest.startsWith('--')) ||
      (!isPy && !isSql && !isHtml && rest.startsWith('//')) ||
      (langKey === 'cpp' && i === 0 && line.trimStart().startsWith('#'))
    ) {
      if (langKey === 'cpp' && line.trimStart().startsWith('#include')) {
        tokens.push({ kind: 'keyword', text: line.slice(i) });
      } else {
        tokens.push({ kind: 'comment', text: rest });
      }
      break;
    }

    // Block / HTML comments (single-line)
    if (isHtml && rest.startsWith('<!--')) {
      const end = rest.indexOf('-->');
      const chunk = end !== -1 ? rest.slice(0, end + 3) : rest;
      tokens.push({ kind: 'comment', text: chunk });
      i += chunk.length;
      continue;
    }
    if (!isPy && !isHtml && rest.startsWith('/*')) {
      const end = rest.indexOf('*/');
      const chunk = end !== -1 ? rest.slice(0, end + 2) : rest;
      tokens.push({ kind: 'comment', text: chunk });
      i += chunk.length;
      continue;
    }

    // Strings
    const ch = line[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < n) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      tokens.push({ kind: 'string', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // HTML tags
    if (isHtml && ch === '<') {
      const tagMatch = /^<\/?[a-zA-Z0-9:-]+/.exec(rest);
      if (tagMatch) {
        tokens.push({ kind: 'tag', text: tagMatch[0] });
        i += tagMatch[0].length;
        continue;
      }
    }

    // CSS property name or selector hint
    if (isCss && /^[a-zA-Z-]+(?=\s*:)/.test(rest)) {
      const propMatch = /^[a-zA-Z-]+/.exec(rest);
      if (propMatch) {
        tokens.push({ kind: 'attr', text: propMatch[0] });
        i += propMatch[0].length;
        continue;
      }
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z0-9_]/.test(line[i - 1]))) {
      const numMatch = /^(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)/.exec(rest);
      if (numMatch) {
        tokens.push({ kind: 'number', text: numMatch[0] });
        i += numMatch[0].length;
        continue;
      }
    }

    // Identifiers / keywords / types
    if (/[a-zA-Z_$]/.test(ch)) {
      const wordMatch = /^[a-zA-Z0-9_$]+/.exec(rest);
      if (wordMatch) {
        const word = wordMatch[0];
        const lookup = isSql ? word.toLowerCase() : word;
        if (keywords.has(lookup)) {
          tokens.push({ kind: 'keyword', text: word });
        } else if (isHtml && /^[a-zA-Z-:]+(?=\s*=)/.test(rest)) {
          tokens.push({ kind: 'attr', text: word });
        } else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word) && !isSql) {
          tokens.push({ kind: 'type', text: word });
        } else {
          tokens.push({ kind: 'plain', text: word });
        }
        i += word.length;
        continue;
      }
    }

    pushPlain(ch);
    i += 1;
  }

  return tokens;
}

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: 'text-slate-200',
  keyword: 'text-violet-300 font-medium',
  string: 'text-emerald-300',
  comment: 'text-slate-500 italic',
  number: 'text-amber-300',
  type: 'text-sky-300',
  tag: 'text-rose-300',
  attr: 'text-indigo-300',
};

/**
 * Pure React syntax-highlighted code block.
 * Zero dangerouslySetInnerHTML or raw HTML injection — safe for untrusted user & AI code.
 */
export const SafeCodeBlock: React.FC<SafeCodeBlockProps> = ({
  code,
  language = 'code',
  showLineNumbers = true,
  maxHeightClass = 'max-h-[540px]',
  headerRight,
}) => {
  const [copied, setCopied] = useState(false);
  const langKey = normalizeLang(language);
  const lines = useMemo(() => code.split('\n'), [code]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0F19]">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#111827] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2 text-[11px] text-slate-400">
          <span className="font-mono font-medium text-slate-300">{language}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{lines.length} lines</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {headerRight}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[30px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>Copy Code</span>
              </>
            )}
          </button>
        </div>
      </div>
      <div className={`overflow-auto ${maxHeightClass}`}>
        <pre className="min-w-max p-3.5 font-mono text-xs leading-relaxed">
          <code>
            {lines.map((line, idx) => {
              const tokens = tokenizeLine(line, langKey);
              return (
                <div key={idx} className="flex">
                  {showLineNumbers && (
                    <span
                      aria-hidden="true"
                      className="mr-4 inline-block w-7 shrink-0 select-none text-right text-slate-600 tabular-nums"
                    >
                      {idx + 1}
                    </span>
                  )}
                  <span className="flex-1 whitespace-pre">
                    {tokens.length === 0
                      ? ' '
                      : tokens.map((tok, tIdx) => (
                          <span key={tIdx} className={TOKEN_CLASSES[tok.kind]}>
                            {tok.text}
                          </span>
                        ))}
                  </span>
                </div>
              );
            })}
          </code>
        </pre>
      </div>
    </div>
  );
};
