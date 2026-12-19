"use client";

import { useMemo } from "react";
import type { EngineLine } from "@/lib/engine/client";
import { emptyMarks, type Marks } from "@/lib/facts/types";
import { buildVariation } from "@/lib/variation";
import { EvalChip } from "./analysis/bits";

interface Props {
  /** The position the lines start from. */
  fen: string;
  lines: EngineLine[];
  depth: number | null;
  /** Still searching (the lines will improve). */
  searching?: boolean;
  /** Play the line on the board up to (and including) move `ply` (1-based). */
  onPlay: (pv: string[], ply: number) => void;
  onHover?: (m: Marks | null) => void;
  max?: number;
}

/**
 * The engine's top lines for the position on the board, next to it: the evaluation and
 * the moves, each move clickable to play the line up to there. It always has `max`
 * rows of one line each (placeholders until a line arrives), so its height never
 * changes and the cards below it stay put.
 */
export function EngineLines({ fen, lines, depth, searching, onPlay, onHover, max = 3 }: Props) {
  const rows = useMemo(
    () =>
      lines.slice(0, max).map((l) => ({
        line: l,
        moves: buildVariation(fen, l.pv, 12).moves,
      })).filter(({ moves }) => moves.length > 0),
    [fen, lines, max],
  );
  return (
    <section className="elines" aria-label="Engine lines" translate="no">
      <header className="elines-head">
        <span>Engine lines</span>
        <span className="muted">
          <i className="elines-dot" role="img" aria-label="Searching" aria-hidden={!searching} />
          Stockfish 19{depth ? ` · depth ${depth}` : ""}
        </span>
      </header>
      <ol className="elines-list">
        {rows.map(({ line, moves }, i) => (
          <li
            key={i}
            onMouseEnter={() => moves[0] && onHover?.({ ...emptyMarks(), arrows: [{ from: moves[0].from, to: moves[0].to, tone: "opportunity" }] })}
            onMouseLeave={() => onHover?.(null)}
          >
            <EvalChip e={line.eval} />
            <span className="elines-moves">
              {moves.map((m, k) => (
                <button key={k} className="elines-mv" onClick={() => onPlay(line.pv, k + 1)} title="Play the line to here">
                  {m.color === "w" ? `${m.moveNumber}.` : k === 0 ? `${m.moveNumber}…` : ""}
                  {m.san}
                </button>
              ))}
            </span>
          </li>
        ))}
        {Array.from({ length: Math.max(0, max - rows.length) }, (_, i) => (
          <li key={`wait-${i}`} className="elines-wait" aria-hidden={searching || rows.length > 0 || i > 0}>
            {searching ? (
              <>
                <span className="elines-skel elines-skel-score" />
                <span className="elines-skel" />
              </>
            ) : rows.length === 0 && i === 0 ? (
              <span className="muted elines-empty">No lines for this position.</span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
