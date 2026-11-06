'use client';

import React from 'react';
import { Info, Lightbulb, AlertTriangle, AlertCircle, ShieldAlert } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

function parseInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  // Regex to match code `...`, bold **...** or __...__, italic *...* or _..._, links [text](url)
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*]+\*(?!\*)|(?<!_)_[^_]+_(?!_)|\[([^\]]+)\]\(([^)]+)\))/g;
  
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }

    const matched = match[0];
    const key = `${match.index}-${matched}`;

    if (matched.startsWith('`') && matched.endsWith('`')) {
      tokens.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700/60 font-mono text-xs text-emerald-300"
        >
          {matched.slice(1, -1)}
        </code>
      );
    } else if (
      (matched.startsWith('**') && matched.endsWith('**')) ||
      (matched.startsWith('__') && matched.endsWith('__'))
    ) {
      tokens.push(
        <strong key={key} className="font-semibold text-white">
          {matched.slice(2, -2)}
        </strong>
      );
    } else if (matched.startsWith('[') && match[2] && match[3]) {
      tokens.push(
        <a
          key={key}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
        >
          {match[2]}
        </a>
      );
    } else if (
      (matched.startsWith('*') && matched.endsWith('*')) ||
      (matched.startsWith('_') && matched.endsWith('_'))
    ) {
      tokens.push(
        <em key={key} className="italic text-slate-200">
          {matched.slice(1, -1)}
        </em>
      );
    } else {
      tokens.push(matched);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

type Block =
  | { type: 'header'; level: number; text: string }
  | { type: 'hr' }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'blockquote'; alertType?: 'note' | 'tip' | 'important' | 'warning' | 'caution'; lines: string[] }
  | { type: 'codeblock'; language: string; code: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'paragraph'; text: string };

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // Skip closing ```
      blocks.push({
        type: 'codeblock',
        language,
        code: codeLines.join('\n'),
      });
      continue;
    }

    // Horizontal rule
    if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Headers
    const headerMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headerMatch) {
      blocks.push({
        type: 'header',
        level: headerMatch[1].length,
        text: headerMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Markdown Table: starts with | and next line has |---
    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const secondLine = lines[i + 1].trim();
      if (/^\|?(\s*:?-+:?\s*\|?)+$/.test(secondLine.replace(/\s+/g, ''))) {
        const parseRow = (line: string) =>
          line
            .split('|')
            .map((c) => c.trim())
            .filter((_, idx, arr) => (idx === 0 && line.startsWith('|') ? false : idx === arr.length - 1 && line.endsWith('|') ? false : true));

        const headers = parseRow(trimmed);
        i += 2; // skip header and delimiter line
        const rows: string[][] = [];

        while (i < lines.length && lines[i].trim().startsWith('|')) {
          rows.push(parseRow(lines[i].trim()));
          i++;
        }

        blocks.push({ type: 'table', headers, rows });
        continue;
      }
    }

    // Blockquote & GitHub Alerts
    if (trimmed.startsWith('>')) {
      const bqLines: string[] = [];
      let alertType: 'note' | 'tip' | 'important' | 'warning' | 'caution' | undefined;

      while (i < lines.length && lines[i].trim().startsWith('>')) {
        const lineContent = lines[i].trim().replace(/^>\s?/, '');
        const alertMatch = lineContent.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i);
        if (alertMatch) {
          alertType = alertMatch[1].toLowerCase() as any;
        } else {
          bqLines.push(lineContent);
        }
        i++;
      }

      blocks.push({
        type: 'blockquote',
        alertType,
        lines: bqLines,
      });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Unordered list (- or * or •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Normal paragraph (collect lines until blank line or special block)
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('|') &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^(\*{3,}|-{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      pLines.push(lines[i].trim());
      i++;
    }

    if (pLines.length > 0) {
      blocks.push({ type: 'paragraph', text: pLines.join(' ') });
    }
  }

  return blocks;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content, className = '' }) => {
  if (!content) return null;

  const blocks = parseBlocks(content);

  return (
    <div className={`space-y-4 text-slate-300 ${className}`}>
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'header': {
            if (block.level === 1) {
              return (
                <h1
                  key={idx}
                  className="text-2xl font-extrabold font-mono text-white tracking-tight pt-2 pb-2.5 border-b border-slate-800 flex items-center gap-2"
                >
                  {parseInline(block.text)}
                </h1>
              );
            }
            if (block.level === 2) {
              return (
                <h2
                  key={idx}
                  className="text-lg font-bold font-mono text-emerald-400 mt-6 pt-2 pb-1 border-b border-emerald-500/20 flex items-center gap-2"
                >
                  {parseInline(block.text)}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3 key={idx} className="text-base font-semibold font-mono text-slate-100 mt-4 mb-1">
                  {parseInline(block.text)}
                </h3>
              );
            }
            return (
              <h4 key={idx} className="text-sm font-semibold font-mono text-slate-200 mt-3 mb-1">
                {parseInline(block.text)}
              </h4>
            );
          }

          case 'hr':
            return <hr key={idx} className="border-t border-slate-800 my-6" />;

          case 'paragraph':
            return (
              <p key={idx} className="text-sm text-slate-300 leading-relaxed">
                {parseInline(block.text)}
              </p>
            );

          case 'list': {
            if (block.ordered) {
              return (
                <ol key={idx} className="space-y-2 my-3 pl-1">
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx} className="flex items-start gap-2.5 text-sm text-slate-300 leading-relaxed">
                      <span className="font-mono text-emerald-400 text-xs font-bold pt-0.5 shrink-0">
                        {itemIdx + 1}.
                      </span>
                      <div>{parseInline(item)}</div>
                    </li>
                  ))}
                </ol>
              );
            }
            return (
              <ul key={idx} className="space-y-2 my-3 pl-1">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="flex items-start gap-2.5 text-sm text-slate-300 leading-relaxed">
                    <span className="size-1.5 rounded-full bg-emerald-400 shrink-0 mt-2" />
                    <div>{parseInline(item)}</div>
                  </li>
                ))}
              </ul>
            );
          }

          case 'table':
            return (
              <div key={idx} className="my-5 overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/40">
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/80 text-emerald-400">
                      {block.headers.map((h, hIdx) => (
                        <th key={hIdx} className="px-4 py-3 font-semibold uppercase tracking-wider">
                          {parseInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-900/40 transition-colors">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-4 py-3 text-slate-300">
                            {parseInline(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'blockquote': {
            const alertIcons = {
              note: <Info className="size-4 text-blue-400 shrink-0 mt-0.5" />,
              tip: <Lightbulb className="size-4 text-emerald-400 shrink-0 mt-0.5" />,
              important: <AlertTriangle className="size-4 text-amber-400 shrink-0 mt-0.5" />,
              warning: <AlertCircle className="size-4 text-orange-400 shrink-0 mt-0.5" />,
              caution: <ShieldAlert className="size-4 text-red-400 shrink-0 mt-0.5" />,
            };

            const alertStyles = {
              note: 'bg-blue-500/10 border-blue-500/30 text-blue-200',
              tip: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200',
              important: 'bg-amber-500/10 border-amber-500/30 text-amber-200',
              warning: 'bg-orange-500/10 border-orange-500/30 text-orange-200',
              caution: 'bg-red-500/10 border-red-500/30 text-red-200',
            };

            if (block.alertType) {
              return (
                <div
                  key={idx}
                  className={`p-4 rounded-lg border my-4 flex items-start gap-3 ${alertStyles[block.alertType]}`}
                >
                  {alertIcons[block.alertType]}
                  <div className="text-xs leading-relaxed font-mono">
                    <span className="font-bold uppercase tracking-wider block mb-1">
                      {block.alertType.toUpperCase()}
                    </span>
                    {block.lines.map((l, lIdx) => (
                      <p key={lIdx}>{parseInline(l)}</p>
                    ))}
                  </div>
                </div>
              );
            }

            return (
              <blockquote
                key={idx}
                className="border-l-2 border-emerald-500/50 bg-slate-900/40 pl-4 py-2 my-3 rounded-r text-sm text-slate-300 italic space-y-1"
              >
                {block.lines.map((l, lIdx) => (
                  <p key={lIdx}>{parseInline(l)}</p>
                ))}
              </blockquote>
            );
          }

          case 'codeblock':
            return (
              <div key={idx} className="my-4 rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
                {block.language && (
                  <div className="px-4 py-1.5 bg-slate-900 border-b border-slate-800 text-[10px] font-mono text-slate-400 uppercase tracking-widest">
                    {block.language}
                  </div>
                )}
                <pre className="p-4 text-xs font-mono text-emerald-300 overflow-x-auto leading-relaxed">
                  <code>{block.code}</code>
                </pre>
              </div>
            );

          default:
            return null;
        }
      })}
    </div>
  );
};
