"use client";

import { formatEval, type Evaluation } from "@/lib/engine/score";
import type { InsightPoint } from "@/lib/facts/explain";
import type { Marks, PeekLine } from "@/lib/facts/types";
import type { Alternative, MoveReasoning } from "@/lib/reason/types";
import { isBad, type ClassifiedMove } from "@/lib/review/classify";
import type { MoveStory } from "@/lib/review/explain";
import { Peek, PeekText } from "../peek/Peek";
import { Icon } from "../Icon";
import { WhyBrilliant } from "./WhyBrilliant";
import type { ReasoningEntry } from "./useMoveReasoning";

interface Props {
  cm: ClassifiedMove;
  story: MoveStory;
  entry: ReasoningEntry | null;
  onHover: (m: Marks | null) => void;
  onPlay: (title: string, fen: string, pv: string[], e: Evaluation) => void;
}

type Point = Pick<InsightPoint, "text" | "tone" | "marks" | "line" | "lines">;

const toneLabel: Record<Point["tone"], string> = {
  danger: "Threat or downside",
  opportunity: "Opportunity",
  white: "White",
  black: "Black",
  idea: "Strategic idea",
  info: "Information",
};

const hasMarks = (m: Marks) => m.arrows.length > 0 || m.squares.length > 0 || (m.bands?.length ?? 0) > 0;

export function Points({ items, onHover, showTone = true, opening = false }: { items: Point[]; onHover: (m: Marks | null) => void; showTone?: boolean; opening?: boolean }) {
  if (!items.length) return null;
  return (
    <ul className={`rv-points${showTone ? "" : " rv-points-unmarked"}${opening ? " rv-points-opening" : ""}`}>
      {items.map((p, i) => (
        <li key={i} onMouseEnter={() => onHover(hasMarks(p.marks) ? p.marks : null)} onMouseLeave={() => onHover(null)}>
          {showTone && <span className={`rv-point-dot t-${p.tone}`} title={opening ? "Opening theory" : toneLabel[p.tone]} aria-hidden="true" />}
          <span>
            {showTone && <span className="sr-only">{opening ? "Opening theory" : toneLabel[p.tone]}: </span>}
            <PeekText text={p.text} line={p.line} lines={p.lines} />
          </span>
        </li>
      ))}
    </ul>
  );
}

const engineNote = (text: string, marks: Marks, line?: PeekLine): Point => ({ text, marks, line, tone: "danger" });

function alternativeHeading({ kind, san }: Alternative) {
  switch (kind) {
    case "weaker": return `Why not ${san}?`;
    case "comparable": return `${san} is also playable`;
    case "preferred": return `Engine prefers ${san}`;
  }
}

/** Opening theory: what strong players do here (book moves) or play instead (the move that left the book). */
function Opening({ story, onHover }: { story: MoveStory; onHover: (m: Marks | null) => void }) {
  if (!story.opening?.length) return null;
  return <Points items={story.opening} onHover={onHover} opening />;
}

/** An engine line as a sentence, hoverable to watch it. */
const LineNote = ({ line }: { line: { text: string; line?: PeekLine } }) => (
  <p className="rv-line">
    <PeekText text={line.text} line={line.line} />
  </p>
);

/** Ideas worth listing: strongest first, no near-duplicates, downsides only when they matter. */
function listIdeas(r: MoveReasoning, max: number) {
  const seen = new Set<string>();
  return r.ideas
    .filter((i) => i.tone !== "danger" || i.weight >= 6)
    .filter((i) => {
      const k = i.kind + i.phrase.split(" ").slice(0, 2).join(" ");
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, max);
}

export function MoveInsight({ cm, story, entry, onHover, onPlay }: Props) {
  const r = entry?.status === "done" ? entry.data : null;
  const thinking = entry?.status === "pending";
  const bad = isBad(cm.cls);

  // Until the deeper look is ready (or if it fails), the quick explanation stands in.
  if (!r?.played) {
    return (
      <>
        <p className="rv-headline">{story.headline}</p>
        <Points items={story.points} onHover={onHover} />
        <Opening story={story} onHover={onHover} />
        {thinking && (
          <p className="rv-thinking">
            {cm.cls === "brilliant"
              ? "Working out why the sacrifice works: what happens if it's taken, and why the obvious move falls short…"
              : "Looking deeper: what the move threatens, what it stops, and how the opponent answers…"}
          </p>
        )}
        <Actions cm={cm} better={story.better ? { san: story.better.san, pv: story.better.pv } : null} onPlay={onPlay} />
      </>
    );
  }

  const p = r.played;
  if (cm.cls === "brilliant" && r.sacrifice?.steps.length) {
    return (
      <>
        <p className="rv-headline">{r.sacrifice.headline}</p>
        <WhyBrilliant x={r.sacrifice} onHover={onHover} />
        <Opening story={story} onHover={onHover} />
        <Actions cm={cm} better={null} onPlay={onPlay} />
        <span className="small muted">Hover a step to see it on the board; hover the moves to watch the line.</span>
      </>
    );
  }
  if (!bad) {
    const headline = cm.cls === "brilliant" ? story.headline : p.headline;
    const items = cm.cls === "brilliant" ? [...story.points.slice(0, 2), ...listIdeas(p, 3)] : listIdeas(p, 5);
    const alternative = p.alternatives[0];
    const preferred = alternative?.kind === "preferred" && r.better?.uci === alternative.pv[0] ? r.better : null;
    const preferredIdeas = preferred ? listIdeas(preferred, 2) : [];
    return (
      <>
        <p className="rv-headline">{headline}</p>
        <Points items={items} onHover={onHover} />
        {p.line && <LineNote line={p.line} />}
        {alternative && (
          <section className="rv-explanation-group rv-alternative">
            <h4><Peek line={alternative.line}>{alternativeHeading(alternative)}</Peek></h4>
            {alternative.kind === "preferred" ? (
              <>
                <Points items={preferredIdeas} onHover={onHover} />
                {preferred?.line && <LineNote line={preferred.line} />}
                {!preferredIdeas.length && !preferred?.line && (
                  <p className="rv-line">Stockfish evaluates the alternative at {formatEval(alternative.eval)} and the played move at {formatEval(cm.evalAfter)}.</p>
                )}
              </>
            ) : <Points items={[{ ...alternative, tone: "info" }]} onHover={onHover} showTone={false} />}
          </section>
        )}
        <Opening story={story} onHover={onHover} />
        <Actions cm={cm} better={null} onPlay={onPlay} alt={alternative} />
      </>
    );
  }

  // A mistake: what goes wrong first, then what it was going for, then the better move and why.
  const wrong: Point[] = [];
  if (p.refutation) wrong.push(engineNote(p.refutation.text, p.refutation.marks, p.refutation.line));
  if (p.opponentThreat && !p.opponentThreat.parried)
    wrong.push(
      engineNote(`It doesn't deal with the threat: ${p.opponentThreat.text.charAt(0).toLowerCase()}${p.opponentThreat.text.slice(1)}`, p.opponentThreat.marks, p.opponentThreat.line),
    );
  wrong.push(...p.ideas.filter((i) => i.tone === "danger" && i.weight >= 5).slice(0, 2));
  const intent = p.ideas.find((i) => i.tone !== "danger" && i.weight >= 10 && i.kind !== "prepare");
  if (intent) wrong.push({
    ...intent,
    tone: "info",
    text: `The idea was that it ${intent.phrase}${p.refutation ? ", but the reply above comes first" : ""}.`,
  });
  const b = r.better;
  return (
    <>
      <p className="rv-headline">{story.headline}</p>
      {(wrong.length > 0 || p.line) && (
        <section className="rv-explanation-group">
          <Points items={wrong} onHover={onHover} />
          {p.line && <LineNote line={p.line} />}
        </section>
      )}
      {b && (
        <section className="rv-explanation-group rv-recommendation">
          <h4>
            Try{" "}
            <Peek line={cm.bestLine ? { fen: cm.move.fenBefore, pv: cm.bestLine.pv } : null}>{b.label}</Peek>
          </h4>
          <p className="rv-better">{b.headline}</p>
          <Points items={listIdeas(b, 3)} onHover={onHover} />
          {b.line && <LineNote line={b.line} />}
        </section>
      )}
      <Opening story={story} onHover={onHover} />
      <Actions cm={cm} better={b && cm.bestLine ? { san: b.san, pv: cm.bestLine.pv } : null} onPlay={onPlay} />
    </>
  );
}

function Actions({ cm, better, alt, onPlay }: { cm: ClassifiedMove; better: { san: string; pv: string[] } | null; alt?: Alternative | null; onPlay: Props["onPlay"] }) {
  return (
    <div className="rv-actions">
      {cm.replyLine && (
        <button className="btn btn-sm btn-ghost" onClick={() => onPlay("What happens next (engine)", cm.move.fenAfter, cm.replyLine!.pv, cm.evalAfter)}>
          <Icon name="engine" /> Engine&apos;s follow-up
        </button>
      )}
      {better && (
        <button className="btn btn-sm btn-ghost" onClick={() => onPlay(`Better was ${better.san}`, cm.move.fenBefore, better.pv, cm.evalBefore)}>
          <Icon name="variation" /> Play {better.san} instead
        </button>
      )}
      {alt && (
        <button className="btn btn-sm btn-ghost" onClick={() => onPlay(`If ${alt.san} instead`, cm.move.fenBefore, alt.pv, alt.eval)}>
          <Icon name="variation" /> Try {alt.san}
        </button>
      )}
    </div>
  );
}
