import { useMemo } from "react";
import { cn } from "@/lib/utils";

/* A tiny, dependency-free markdown renderer for the AI chat bubbles.
 * It supports exactly what the AI co-creator is allowed to emit (see
 * CHAT_SYSTEM_PROMPT in api/_lib/ai.ts):
 *   - paragraphs (single newlines preserved)
 *   - **bold**, *italic*, `inline code`
 *   - bullet lists (-, *, •) and numbered lists (1. / 1)
 *   - small headings (# ## ###)
 *   - TABLES — | col | col | rows with a |---|---| divider — rendered as a
 *     real styled <table> (the reason this component exists: the model was
 *     told it may answer comparisons as a table, and the chat must show it
 *     as a table, not as pipe soup).
 * Anything unrecognized falls through as plain text — a malformed table
 * can never crash the chat. */

/* Parse one row line into its cells: "| a | b |" -> ["a", "b"]. Tolerates
 * missing outer pipes and collapses repeated pipes as cell separators. */
function cellsOf(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

function isDivider(line: string): boolean {
  const s = line.trim();
  return /^\|?[\s:|-]+\|?$/.test(s) && s.includes("-");
}

function isTableStart(lines: string[], i: number): boolean {
  return (
    lines[i].trim().startsWith("|") &&
    i + 1 < lines.length &&
    isDivider(lines[i + 1])
  );
}

/* Inline formatting: `code` first (its content must stay literal), then
 * **bold**, then *italic*. Returns React nodes with stable keys. */
function renderInline(text: string, keyBase: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const codeParts = text.split(/(`[^`]+`)/g);
  codeParts.forEach((chunk, ci) => {
    if (/^`[^`]+`$/.test(chunk)) {
      nodes.push(
        <code key={`${keyBase}c${ci}`} className="rounded bg-secondary/70 px-1 py-0.5 text-[0.85em]">
          {chunk.slice(1, -1)}
        </code>,
      );
      return;
    }
    const boldParts = chunk.split(/(\*\*[^*]+\*\*)/g);
    boldParts.forEach((b, bi) => {
      if (/^\*\*[^*]+\*\*$/.test(b)) {
        nodes.push(
          <strong key={`${keyBase}b${ci}-${bi}`} className="font-semibold text-foreground">
            {b.slice(2, -2)}
          </strong>,
        );
        return;
      }
      const italParts = b.split(/(\*[^*\s][^*]*\*)/g);
      italParts.forEach((it, ii) => {
        if (/^\*[^*\s][^*]*\*$/.test(it)) {
          nodes.push(<em key={`${keyBase}i${ci}-${bi}-${ii}`}>{it.slice(1, -1)}</em>);
        } else if (it) {
          nodes.push(<span key={`${keyBase}t${ci}-${bi}-${ii}`}>{it}</span>);
        }
      });
    });
  });
  return nodes;
}

function parseBlocks(content: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];

    // blank line: paragraph separator
    if (!line.trim()) {
      i++;
      continue;
    }

    // TABLE: a header row followed by a |---| divider — collect rows until
    // a line that is not pipe-prefixed.
    if (isTableStart(lines, i)) {
      const headers = cellsOf(lines[i]);
      i += 2; // skip header + divider
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(cellsOf(lines[i]));
        i++;
      }
      if (headers.length && rows.length) {
        out.push(
          <div key={`tb${k++}`} className="my-1.5 overflow-x-auto rounded-xl border border-border/60">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-secondary/60">
                  {headers.map((h, hi) => (
                    <th key={hi} className="border-b border-border/60 px-3 py-1.5 font-semibold text-foreground">
                      {renderInline(h, `th${hi}-`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, ri) => (
                  <tr key={ri} className="even:bg-secondary/20">
                    {r.map((c, cidx) => (
                      <td
                        key={cidx}
                        className={cn(
                          "border-b border-border/40 px-3 py-1.5 align-top text-muted-foreground",
                          cidx === r.length - 1 && "border-b-0",
                        )}
                      >
                        {renderInline(c, `td${ri}-${cidx}-`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
      }
      continue;
    }

    // HEADING (# ## ###) — small, bold label
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      out.push(
        <p key={`h${k++}`} className="pt-1 font-semibold text-foreground">
          {renderInline(heading[2], `hi${k}-`)}
        </p>,
      );
      i++;
      continue;
    }

    // BULLET LIST — consecutive -/*/• lines
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ""));
        i++;
      }
      out.push(
        <ul key={`ul${k++}`} className="ml-1 space-y-1">
          {items.map((it, idx) => (
            <li key={idx} className="flex gap-2">
              <span className="mt-[0.45em] h-1 w-1 shrink-0 rounded-full bg-accent" />
              <span className="min-w-0">{renderInline(it, `li${idx}-`)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // NUMBERED LIST — consecutive "1." / "1)" lines (numbers kept verbatim)
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].trim());
        i++;
      }
      out.push(
        <ol key={`ol${k++}`} className="ml-1 space-y-1">
          {items.map((it, idx) => {
            const m = it.match(/^(\d+)[.)]\s+(.*)$/);
            return (
              <li key={idx} className="flex gap-2">
                <span className="gold-text shrink-0 font-bold">{m?.[1] ?? idx + 1}.</span>
                <span className="min-w-0">{renderInline(m?.[2] ?? it, `oli${idx}-`)}</span>
              </li>
            );
          })}
        </ol>,
      );
      continue;
    }

    // PARAGRAPH — consecutive plain lines, single newlines preserved
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !(lines[i].trim().startsWith("|") && isTableStart(lines, i))
    ) {
      para.push(lines[i]);
      i++;
    }
    if (para.length) {
      const text = para.join("\n");
      out.push(
        <p key={`p${k++}`} className="whitespace-pre-wrap">
          {renderInline(text, `pi${k}-`)}
        </p>,
      );
    }
  }
  return out;
}

export function ChatMarkdown({ content, className }: { content: string; className?: string }) {
  const blocks = useMemo(() => parseBlocks(content), [content]);
  return <div className={cn("space-y-2", className)}>{blocks}</div>;
}
