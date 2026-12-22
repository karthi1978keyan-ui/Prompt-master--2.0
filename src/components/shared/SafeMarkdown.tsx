import React from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { SafeCodeBlock } from './SafeCodeBlock';

interface SafeMarkdownProps {
  content: string;
  className?: string;
}

const SAFE_LINK_SCHEMES = /^(https?:|mailto:|#|\/)/i;

function sanitizeMarkdownUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (SAFE_LINK_SCHEMES.test(trimmed)) {
    return trimmed;
  }
  return '';
}

const CodeBlock: React.FC<{
  className?: string;
  children?: React.ReactNode;
}> = ({ className, children }) => {
  const text = String(children ?? '').replace(/\n$/, '');
  const langMatch = /language-([a-zA-Z0-9_+-]+)/.exec(className || '');
  const lang = langMatch?.[1] || 'code';
  return <SafeCodeBlock code={text} language={lang} showLineNumbers={false} />;
};

/**
 * Renders untrusted/AI Markdown strictly as React elements without raw HTML support.
 * Links are validated to block javascript:, data:, and vbscript: URLs.
 */
export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({ content, className }) => {
  return (
    <div className={`space-y-3 text-sm leading-relaxed text-slate-200 ${className || ''}`}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={sanitizeMarkdownUrl}
        components={{
          h1: ({ children }) => (
            <h1 className="text-lg font-semibold tracking-tight text-slate-100">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-semibold tracking-tight text-slate-100">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold text-slate-100">{children}</h3>
          ),
          p: ({ children }) => <p className="leading-relaxed text-slate-200">{children}</p>,
          ul: ({ children }) => (
            <ul className="list-disc space-y-1.5 pl-5 text-slate-200">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1.5 pl-5 text-slate-200">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="rounded-xl border border-white/[0.08] bg-[#0B0F19]/65 px-4 py-2.5 text-slate-300">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="border-white/[0.08]" />,
          a: ({ href, children }) => {
            if (!href) return <span className="text-slate-300">{children}</span>;
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="font-medium text-indigo-300 underline decoration-indigo-400/50 underline-offset-2 hover:text-indigo-200"
              >
                {children}
              </a>
            );
          },
          pre: ({ children }) => <>{children}</>,
          code: ({ className: codeClass, children }) => {
            const isBlock = Boolean(codeClass) || String(children ?? '').includes('\n');
            if (isBlock) {
              return <CodeBlock className={codeClass}>{children}</CodeBlock>;
            }
            return (
              <code className="rounded bg-[#1E293B] px-1.5 py-0.5 font-mono text-xs text-indigo-200">
                {children}
              </code>
            );
          },
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
              <table className="w-full border-collapse text-left text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-white/[0.08] bg-[#0B0F19] text-slate-300">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 font-semibold">{children}</th>
          ),
          td: ({ children }) => (
            <td className="border-t border-white/[0.06] px-3 py-2 text-slate-200 tabular-nums">
              {children}
            </td>
          ),
        }}
      >
        {content}
      </Markdown>
    </div>
  );
};
