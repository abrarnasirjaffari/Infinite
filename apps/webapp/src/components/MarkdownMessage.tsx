"use client";

import React from "react";

function isSafeHttpUrl(url: string | undefined): url is string {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Renders inline markdown safely as React nodes without raw asterisks:
 * supports `code`, [links](url), ***bold italic***, **bold**, __bold__,
 * *italic*, _italic_, and ~~strikethrough~~.
 */
function renderInline(raw: string, keyPrefix: string): React.ReactNode[] {
  // Tokenize inline markdown in priority order.
  // Note: bold (**..**) is matched before single-asterisk italic (*..*),
  // and underscore emphasis avoids matching snake_case identifiers.
  const tokenRe =
    /(`[^`\n]+`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*\*([^*\n]+?)\*\*\*|\*\*((?:(?!\*\*).)+?)\*\*|(?<!\w)__((?:(?!__).)+?)__(?!\w)|~~((?:(?!~~).)+?)~~|(?<!\*)\*([^*\n]+?)\*(?!\*)|(?<!\w)_([^_\n]+?)_(?!\w))/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRe.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(raw.slice(lastIndex, match.index));
    }

    const full = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (full.startsWith("`") && full.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded-[5px] bg-[var(--bg-subtle)] px-[5px] py-[1px] font-mono text-[0.88em] text-[var(--ink-bubble-agent)]"
        >
          {full.slice(1, -1)}
        </code>
      );
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
      if (isSafeHttpUrl(href)) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--accent-blue)] underline decoration-[var(--accent-blue)]/40 underline-offset-2 hover:decoration-[var(--accent-blue)]"
          >
            {renderInline(label, `${key}-lnk`)}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (match[4] !== undefined) {
      nodes.push(
        <strong
          key={key}
          className="font-semibold italic text-[var(--ink-bubble-agent)]"
        >
          {renderInline(match[4], `${key}-bi`)}
        </strong>
      );
    } else if (match[5] !== undefined || match[6] !== undefined) {
      const inner = match[5] ?? match[6] ?? "";
      nodes.push(
        <strong
          key={key}
          className="font-semibold text-[var(--ink-bubble-agent)]"
        >
          {renderInline(inner, `${key}-b`)}
        </strong>
      );
    } else if (match[7] !== undefined) {
      nodes.push(
        <del key={key} className="opacity-75">
          {renderInline(match[7], `${key}-del`)}
        </del>
      );
    } else if (match[8] !== undefined || match[9] !== undefined) {
      const inner = match[8] ?? match[9] ?? "";
      nodes.push(
        <em key={key} className="italic">
          {renderInline(inner, `${key}-i`)}
        </em>
      );
    } else {
      nodes.push(full);
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < raw.length) {
    nodes.push(raw.slice(lastIndex));
  }

  return nodes;
}

interface MarkdownMessageProps {
  text: string;
  isStreaming?: boolean;
}

/**
 * XSS-safe Markdown renderer for Infinite chat & assistant bubbles.
 * Handles headings, bullet & numbered lists, fenced code blocks, blockquotes,
 * horizontal rules, inline code, links, bold, italic, and strikethrough.
 */
export function MarkdownMessage({
  text,
  isStreaming = false,
}: MarkdownMessageProps) {
  // Normalize CRLF and optionally trim a dangling unclosed bold/italic marker while streaming
  let normalized = (text || "").replace(/\r\n/g, "\n");
  if (isStreaming) {
    normalized = normalized.replace(/(\*{1,3}|_{1,2})$/, "");
  }

  const lines = normalized.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (line.trim() === "") {
      i++;
      continue;
    }

    // Fenced code block ```lang
    const fenceMatch = line.match(/^\s*```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing fence
      blocks.push(
        <div
          key={`code-${blocks.length}`}
          className="my-[8px] overflow-x-auto rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
        >
          {lang && (
            <div className="border-b border-[var(--border-subtle)] px-[10px] py-[4px] font-mono text-[10.5px] uppercase tracking-wider text-[var(--ink-secondary)]">
              {lang}
            </div>
          )}
          <pre className="p-[10px] font-mono text-[12.5px] leading-[1.5] text-[var(--ink-bubble-agent)]">
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push(
        <hr
          key={`hr-${blocks.length}`}
          className="my-[10px] border-t border-[var(--border-subtle)]"
        />
      );
      i++;
      continue;
    }

    // Heading (#, ##, ###, ####)
    const headingMatch = line.match(/^\s*(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2].trim();
      const cls =
        level === 1
          ? "mt-[10px] mb-[4px] text-[16px] font-semibold leading-[1.35]"
          : level === 2
            ? "mt-[10px] mb-[4px] text-[15px] font-semibold leading-[1.35]"
            : "mt-[8px] mb-[2px] text-[14.5px] font-semibold leading-[1.4]";
      blocks.push(
        <div
          key={`h-${blocks.length}`}
          className={blocks.length === 0 ? cls.replace(/mt-\[\d+px\]\s*/, "") : cls}
        >
          {renderInline(content, `h-${blocks.length}`)}
        </div>
      );
      i++;
      continue;
    }

    // Blockquote (> ...)
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${blocks.length}`}
          className="my-[8px] border-l-2 border-[var(--accent-blue)]/50 pl-[10px] text-[var(--ink-secondary)]"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx} className={idx > 0 ? "mt-[4px]" : undefined}>
              {renderInline(ql, `bq-${blocks.length}-${idx}`)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list (* item, - item, • item)
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: Array<{ indent: number; text: string }> = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)[-*•]\s+(.*)$/);
        if (m) {
          items.push({
            indent: Math.min(2, Math.floor(m[1].length / 2)),
            text: m[2],
          });
        }
        i++;
      }
      blocks.push(
        <ul
          key={`ul-${blocks.length}`}
          className={`list-disc space-y-[4px] pl-[18px] ${blocks.length > 0 ? "mt-[8px]" : ""}`}
        >
          {items.map((item, idx) => (
            <li
              key={idx}
              style={item.indent > 0 ? { marginLeft: `${item.indent * 14}px` } : undefined}
            >
              {renderInline(item.text, `ul-${blocks.length}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. item, 2. item)
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${blocks.length}`}
          className={`list-decimal space-y-[4px] pl-[20px] ${blocks.length > 0 ? "mt-[8px]" : ""}`}
        >
          {items.map((itemText, idx) => (
            <li key={idx}>
              {renderInline(itemText, `ol-${blocks.length}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Standard paragraph (collect consecutive non-block lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^\s*```/.test(lines[i]) &&
      !/^\s*([-*_])\1{2,}\s*$/.test(lines[i]) &&
      !/^\s*#{1,4}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p
        key={`p-${blocks.length}`}
        className={blocks.length > 0 ? "mt-[10px]" : undefined}
      >
        {paraLines.map((pl, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(pl, `p-${blocks.length}-${idx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="space-y-0">{blocks}</div>;
}
