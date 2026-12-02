import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeSanitize from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import { Copy, Check } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  isStreaming?: boolean;
}

interface CodeProps extends React.HTMLAttributes<HTMLElement> {
  inline?: boolean;
  className?: string;
  children?: React.ReactNode;
}

const MARKS_REGEX = /(\[\d+\s*Marks?\]|\[\d+M\]|\(\d+\s*Marks?\))/gi;

const renderWithMarksHighlight = (node: React.ReactNode): React.ReactNode => {
  if (typeof node === 'string') {
    if (!MARKS_REGEX.test(node)) {
      return node;
    }
    const parts = node.split(/(\[\d+\s*Marks?\]|\[\d+M\]|\(\d+\s*Marks?\))/i);
    return parts.map((part, idx) => {
      if (/^(\[\d+\s*Marks?\]|\[\d+M\]|\(\d+\s*Marks?\))$/i.test(part)) {
        return (
          <span
            key={idx}
            className="text-yellow-400 font-mono font-bold mr-1"
          >
            {part}
          </span>
        );
      }
      return part;
    });
  }
  if (Array.isArray(node)) {
    return node.map((child, idx) => (
      <React.Fragment key={idx}>{renderWithMarksHighlight(child)}</React.Fragment>
    ));
  }
  return node;
};

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, isStreaming }) => {
  // Streaming buffer guard: Ensure unclosed math delimiters do not break rendering
  const safeContent = React.useMemo(() => {
    if (!content) return '';
    if (!isStreaming) return content;

    // Check for unclosed display math '$$'
    const doubleDollarCount = (content.match(/\$\$/g) || []).length;
    if (doubleDollarCount % 2 !== 0) {
      return content + '\n$$';
    }

    // Check for unclosed inline math '$'
    const cleaned = content.replace(/\$\$/g, '').replace(/\\\$/g, '');
    const singleDollarCount = (cleaned.match(/\$/g) || []).length;
    if (singleDollarCount % 2 !== 0) {
      return content + '$';
    }

    return content;
  }, [content, isStreaming]);

  return (
    <div className="prose prose-invert max-w-none text-zinc-300 text-sm leading-relaxed overflow-hidden font-sans select-text cursor-text">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          rehypeSanitize,
          [rehypeKatex, { throwOnError: false, strict: false }],
        ]}
        components={{
          code({ inline, className, children, ...props }: CodeProps) {
            const match = /language-(\w+)/.exec(className || '');
            const language = match ? match[1] : '';
            const codeString = String(children).replace(/\n$/, '');

            if (!inline && language) {
              return <CodeBlock language={language} code={codeString} />;
            }
            return (
              <code
                className="bg-yellow-400/10 text-yellow-300/90 px-1.5 py-0.5 rounded text-[12px] font-mono border border-yellow-400/20"
                {...props}
              >
                {children}
              </code>
            );
          },
          table({ children }) {
            return (
              <div className="overflow-x-auto my-4 rounded-xl border border-zinc-800/80 bg-zinc-950/40 shadow-md">
                <table className="min-w-full divide-y divide-zinc-800 text-left text-xs">
                  {children}
                </table>
              </div>
            );
          },
          th({ children }) {
            return (
              <th className="bg-zinc-900/80 px-4 py-2.5 font-semibold text-yellow-400 uppercase tracking-wider text-[11px] font-mono border-b border-zinc-800/80">
                {children}
              </th>
            );
          },
          td({ children }) {
            return <td className="px-4 py-2 text-zinc-300 border-t border-zinc-800/60 font-sans">{renderWithMarksHighlight(children)}</td>;
          },
          strong({ children }) {
            const text = React.Children.toArray(children).map(c => typeof c === 'string' ? c : '').join('').trim();
            if (/^(\[\d+\s*Marks?\]|\[\d+M\]|\(\d+\s*Marks?\))$/i.test(text)) {
              return (
                <span className="text-yellow-400 font-mono font-bold mr-1">
                  {children}
                </span>
              );
            }
            return (
              <strong className="font-semibold text-zinc-100">
                {renderWithMarksHighlight(children)}
              </strong>
            );
          },
          blockquote({ children }) {
            return (
              <blockquote className="border-l-2 border-yellow-400/70 bg-gradient-to-r from-yellow-500/5 via-zinc-900/30 to-transparent pl-4 py-2.5 my-3 rounded-r text-zinc-300 italic">
                {children}
              </blockquote>
            );
          },
          h1({ children }) {
            return <h1 className="text-lg font-bold text-zinc-100 mt-6 mb-3 border-b border-zinc-800/80 pb-2 tracking-tight">{renderWithMarksHighlight(children)}</h1>;
          },
          h2({ children }) {
            return <h2 className="text-base font-semibold text-zinc-100 mt-5 mb-2 tracking-tight">{renderWithMarksHighlight(children)}</h2>;
          },
          h3({ children }) {
            return <h3 className="text-sm font-semibold text-yellow-400/90 mt-4 mb-2 font-mono">{renderWithMarksHighlight(children)}</h3>;
          },
          ul({ children }) {
            return <ul className="list-disc pl-5 space-y-1.5 my-2.5 text-zinc-300">{children}</ul>;
          },
          ol({ children }) {
            return <ol className="list-decimal pl-5 space-y-1.5 my-2.5 text-zinc-300">{children}</ol>;
          },
          li({ children }) {
            return <li className="leading-relaxed text-zinc-300">{renderWithMarksHighlight(children)}</li>;
          },
          p({ children }) {
            return <p className="my-2.5 leading-relaxed text-zinc-300">{renderWithMarksHighlight(children)}</p>;
          },
        }}
      >
        {safeContent}
      </ReactMarkdown>
    </div>
  );
};

interface CodeBlockProps {
  language: string;
  code: string;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group my-4 rounded-xl border border-zinc-800/80 bg-[#070709] overflow-hidden shadow-lg">
      <div className="flex items-center justify-between px-4 py-1.5 bg-zinc-900/60 border-b border-zinc-800/80 text-[11px] text-yellow-400/80 font-mono select-none">
        <span className="uppercase font-semibold tracking-wider">{language || 'code'}</span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-yellow-300 transition-colors px-2 py-0.5 rounded bg-zinc-800/40 hover:bg-zinc-800/80 border border-zinc-700/40"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-4 text-xs font-mono overflow-x-auto text-zinc-200 leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
};
