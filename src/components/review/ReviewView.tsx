"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EngineLines } from "../EngineLines";
import { SmoothHeight } from "../SmoothHeight";
import { PlayBoard } from "../PlayBoard";
import { Icon } from "../Icon";
import { OutcomeMark } from "./OutcomeMark";
import type { BoardStamp } from "../BoardStage";
import { Invite } from "./Invite";
import { kingSquare } from "@/lib/chess/board";
import { gameOutcome } from "@/lib/review/gameOutcome";
import { PlayerRow } from "./PlayerRow";
import { playerState } from "./playerState";
import { useLiveLines } from "../useLiveLines";
import { EvalBar, EvalChip } from "../analysis/bits";
import { VariationBar } from "../analysis/VariationBar";
import { placementFromFen } from "@/lib/chess/fen";
import { other, type Color, type Square } from "@/lib/chess/types";
import type { Evaluation } from "@/lib/engine/score";
import { emptyMarks, type Marks } from "@/lib/facts/types";
import { ANNOTATION, CLASS_INFO, CLASS_ORDER, type ClassifiedMove, type MoveClass, type PositionAnalysis } from "@/lib/review/classify";
import { explainOpening, explainReviewMove } from "@/lib/review/explain";
import { placeMoves, positionKey, stepSelection, type SideLine } from "@/lib/review/lines";
import type { GameMove, ParsedGame } from "@/lib/review/pgn";
import { classifyLine, lineChecks, quietMoves, tally, type ClassifyCache, type GameReview } from "@/lib/review/review";
import { buildVariation, fenAtPly, moveAtPly, navigate, type NavAction, type Variation } from "@/lib/variation";
import { ClassIcon } from "./ClassIcon";
import { EvalGraph } from "./EvalGraph";
import { PeekOrientation } from "../peek/Peek";
import { MoveInsight } from "./MoveInsight";
import { OpeningCard } from "./OpeningCard";
import { countUse } from "@/lib/usage";
import { useLineAnalysis, type LineRequest } from "./useLineAnalysis";
import { useMoveReasoning } from "./useMoveReasoning";
import { REVIEW_DEPTHS, VERIFY_EXTRA, useReview, type FinishedReview } from "./useReview";
import { useReviewed } from "./useReviewed";
import { ShareReview } from "./ShareReview";
import { depthIndex } from "@/lib/review/depths";

interface Props {
  game: ParsedGame;
  orientation: Color;
  onOrientation: (c: Color) => void;
  /** Open the single-position analysis for this FEN. */
  onDeep: (fen: string) => void;
  /** False while the review is kept alive behind another screen (no keyboard handling). */
  active: boolean;
  showInvite?: boolean;
  /** The search depth to start at (a link from the extension carries its own); else the default. */
  depth?: number;
  /** A review the extension already ran: shown at once instead of searching again. */
  finished?: FinishedReview;
  /** The engine has finished the review here (again after a re-run at another depth). */
  onDone?: (done: FinishedReview) => void;
  /** The review is finished (finished here, or handed over finished): heard once per finished review. */
  onReviewed?: (done: FinishedReview, info: { review: GameReview; accuracy: Record<Color, number | null> }) => void;
}

/** A line being previewed on the board (an engine line, or one from an explanation). */
interface LineView {
  title: string;
  variation: Variation;
  ply: number;
  eval: Evaluation;
  /** Where it starts in the game or a side line, so a move played from it becomes a side line. */
  anchor?: { from: number; prefix: string[] };
}

/** The side line on the board: its id and how many of its moves are played (1…length). */
interface SideAt {
  id: number;
  ply: number;
}

const KEY_CLASSES: MoveClass[] = ["brilliant", "great", "miss", "blunder", "mistake"];
const COLOURED: MoveClass[] = [...KEY_CLASSES, "inaccuracy"];
const TABLE: MoveClass[] = CLASS_ORDER.filter((c) => c !== "forced");

const moveName = (m: { moveNumber: number; color: Color; san: string }) => `${m.moveNumber}${m.color === "w" ? "." : "…"}${m.san}`;
const fenOf = (game: ParsedGame, p: number) => (p > 0 ? game.moves[p - 1].fenAfter : game.startFen);
/** A side line's own label cache, made on first use. */
const cacheFor = (caches: Map<number, ClassifyCache>, id: number): ClassifyCache => {
  let c = caches.get(id);
  if (!c) caches.set(id, (c = new Map()));
  return c;
};

const ACCURACY_NOTE = "Average accuracy per move, on Chess.com's scale (fitted on real Chess.com reviews; usually within about 3–4 points)";
const PERFORMANCE_NOTE = "Performance rating: this game's accuracy against what players of this rating usually manage, in rating points. An estimate from one game.";

/**
 * Accuracy and performance rating as the scorecard's first rows, in the same White / Black
 * columns as the label counts under them: White's accuracy on a light tile, Black's on a dark one.
 */
function ScoreRows({ accuracy, performance }: { accuracy: Record<Color, number | null> | null; performance: Record<Color, number | null> | null }) {
  const acc = (c: Color) => (accuracy?.[c] != null ? accuracy[c]!.toFixed(1) : "–");
  const withPerf = performance?.w != null || performance?.b != null;
  return (
    <div className="rv-scores">
      <div className="rv-table-row" title={ACCURACY_NOTE}>
        <span className="rv-acc rv-acc-w mono" aria-label={`White's accuracy ${acc("w")}`}>
          {acc("w")}
        </span>
        <span className="rv-score-label">Accuracy</span>
        <span className="rv-acc rv-acc-b mono" aria-label={`Black's accuracy ${acc("b")}`}>
          {acc("b")}
        </span>
      </div>
      {withPerf && (
        <div className="rv-table-row" title={PERFORMANCE_NOTE}>
          <span className="rv-perf mono" aria-label={`White's performance rating ${performance?.w ?? "unknown"}`}>
            {performance?.w ?? "–"}
          </span>
          <span className="rv-score-label">Performance</span>
          <span className="rv-perf mono" aria-label={`Black's performance rating ${performance?.b ?? "unknown"}`}>
            {performance?.b ?? "–"}
          </span>
        </div>
      )}
    </div>
  );
}

export function ReviewView({ game, orientation, onOrientation, onDeep, active, showInvite, depth, finished, onDone, onReviewed }: Props) {
  const [depthIdx, setDepthIdx] = useState(() => depthIndex(depth));
  const [run, setRun] = useState(0);
  const r = useReview(game, REVIEW_DEPTHS[depthIdx].depth, run, finished);
  const n = game.moves.length;
  const [overview, setOverview] = useState(true);
  const [pickedPly, setPickedPly] = useState<number | null>(() => r.status === "done" ? 0 : null);
  const [previewPly, setPreviewPly] = useState(0);
  const followingReview = pickedPly === null;
  const ply = pickedPly ?? (r.status === "done" ? n : previewPly);
  const resumeReview = (pickedPly ?? 0) > 0;
  const [line, setLine] = useState<LineView | null>(null);
  // Side lines: moves played on the board instead of the game's, analysed and labelled like the game.
  const [lines, setLines] = useState<SideLine[]>([]);
  const [side, setSide] = useState<SideAt | null>(null);
  const nextId = useRef(1);
  const [hover, setHover] = useState<Marks | null>(null);
  const [animKey, setAnimKey] = useState(0);
  const reviewRef = useRef<HTMLElement>(null);
  const boardSlotRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const depthMenu = useRef<HTMLDetailsElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  // Workers can finish positions out of order. Replay only the analysed prefix,
  // one move at a time, and leave the board at the end once Stockfish is done.
  const firstPending = r.positions.findIndex(position => position === null);
  const replayLimit = firstPending < 0 ? n : Math.max(0, firstPending - 1);
  const canAdvancePreview = active && followingReview && r.status !== "done" && r.status !== "error" && previewPly < replayLimit;
  useEffect(() => {
    if (!canAdvancePreview) return;
    const timer = window.setTimeout(() => setPreviewPly(p => p + 1), 140);
    return () => window.clearTimeout(timer);
  }, [canAdvancePreview, previewPly]);

  const moves = r.review.moves;
  const cm: ClassifiedMove | undefined = ply > 0 ? moves[ply - 1] : undefined;
  const gm = ply > 0 ? game.moves[ply - 1] : undefined;
  const depthNow = REVIEW_DEPTHS[depthIdx].depth;

  // Side lines: their positions come from their own engine (the game position they start from is
  // the review's), and their moves are labelled by the same rules as the game's.
  const la = useLineAnalysis(active);
  const sideLine = side ? (lines.find((l) => l.id === side.id) ?? null) : null;
  const positionIn = useCallback(
    (l: SideLine) =>
      (k: number): PositionAnalysis | null => {
        const key = positionKey(k === 0 ? fenOf(game, l.from) : l.moves[k - 1].fenAfter);
        const own = la.positions.get(key) ?? null;
        const fromGame = k === 0 ? r.positions[l.from] : null;
        const pa = fromGame && (!own || fromGame.depth >= own.depth) ? fromGame : (own ?? fromGame);
        const quiet = la.quiet.get(key);
        return pa && quiet ? { ...pa, quiet } : pa;
      },
    [game, la.positions, la.quiet, r.positions],
  );
  // Per line, so a longer line doesn't re-label the moves it already had.
  const lineCaches = useMemo(() => new Map<number, ClassifyCache>(), []);
  // Counted once each (anonymously): a review the engine finished here (its depth and how long it
  // took), the engine failing, and trying a side line.
  const counted = useRef({ done: !!finished, line: false, broke: false, since: 0 });
  useEffect(() => {
    const c = counted.current;
    if (r.status === "loading" || r.status === "running") c.since ||= performance.now();
    if (r.status === "done" && !c.done) {
      c.done = true;
      const secs = c.since ? Math.round((performance.now() - c.since) / 1000) : undefined;
      countUse("review_done", REVIEW_DEPTHS[depthIdx].label.toLowerCase(), secs !== undefined ? { n: Math.min(secs, 86_400) } : undefined);
    }
    if (r.status === "error" && !c.broke) {
      c.broke = true;
      countUse("error", "engine");
    }
  }, [r.status, depthIdx]);
  // Each time the engine finishes (a review given finished doesn't count), the page hears of it.
  const wasDone = useRef(r.status === "done");
  useEffect(() => {
    const done = r.status === "done";
    if (done && !wasDone.current) onDone?.({ depth: depthNow, positions: r.positions });
    wasDone.current = done;
  }, [r.status, r.positions, depthNow, onDone]);
  // The game is heard of once its review is finished (finished here, or it arrived finished),
  // and again when the review is re-run at another depth.
  useReviewed(r.status, r.accuracy, r.review, r.positions, r.bookSettled, depthNow, onReviewed);
  useEffect(() => {
    if (lines.length && !counted.current.line) {
      counted.current.line = true;
      countUse("side_line");
    }
  }, [lines.length]);
  const lineLabels = useMemo(() => {
    const out = new Map<number, ClassifiedMove[]>();
    for (const l of lines) out.set(l.id, classifyLine(game, l, positionIn(l), r.book, r.review, cacheFor(lineCaches, l.id)));
    return out;
  }, [lines, lineCaches, game, positionIn, r.book, r.review]);
  // What the side lines need from the engine, as the game gets in its two passes: every position at
  // the review's depth, deeper around tactical labels, and the quiet move behind a sacrifice.
  const lineRequests = useMemo((): LineRequest[] => {
    const out: LineRequest[] = [];
    const order = sideLine ? [sideLine, ...lines.filter((l) => l !== sideLine)] : lines;
    for (const l of order) {
      const fenAt = (k: number) => (k === 0 ? fenOf(game, l.from) : l.moves[k - 1].fenAfter);
      for (let k = 1; k <= l.moves.length; k++) out.push({ key: positionKey(fenAt(k)), fen: fenAt(k), depth: depthNow });
      const checks = lineChecks(game, l, lineLabels.get(l.id) ?? [], positionIn(l), r.review, depthNow + VERIFY_EXTRA);
      for (const k of checks.deeper) out.push({ key: positionKey(fenAt(k)), fen: fenAt(k), depth: depthNow + VERIFY_EXTRA });
      for (const k of checks.quiet) {
        const m = l.moves[k];
        const prev: GameMove | null = k > 0 ? l.moves[k - 1] : (game.moves[l.from - 1] ?? null);
        out.push({ key: positionKey(m.fenBefore), fen: m.fenBefore, depth: depthNow + VERIFY_EXTRA, quiet: quietMoves(m, prev) });
      }
    }
    return out;
  }, [lines, sideLine, game, lineLabels, positionIn, r.review, depthNow]);
  const want = la.want;
  useEffect(() => want(lineRequests), [want, lineRequests]);

  // The move the card, stamp and arrows are about: the side line's, else the game's.
  const sideLabels = sideLine ? (lineLabels.get(sideLine.id) ?? []) : [];
  const sideMove = sideLine && side ? sideLine.moves[side.ply - 1] : undefined;
  const shown: ClassifiedMove | undefined = sideLine && side ? sideLabels[side.ply - 1] : cm;
  const shownPrev = sideLine && side ? (side.ply > 1 ? sideLabels[side.ply - 2] : moves[sideLine.from - 1]) : moves[ply - 2];
  const story = useMemo(() => (shown ? explainReviewMove(shown, shownPrev) : null), [shown, shownPrev]);
  // The deeper explanation waits until the review has finished, so it doesn't slow the engines down.
  const reasoning = useMoveReasoning(shown, active && !overview && r.status === "done");

  const go = useCallback(
    (p: number) => {
      const next = Math.max(0, Math.min(n, p));
      if (next > 0) setOverview(false);
      setPickedPly(next);
      setSide(null);
      setLine(null);
      setHover(null);
      setAnimKey((k) => k + 1);
    },
    [n],
  );

  const navLine = useCallback((a: NavAction) => {
    setLine((l) => (l ? { ...l, ply: navigate(l.variation, l.ply, a) } : l));
    setAnimKey((k) => k + 1);
  }, []);

  /** Shows move `k` of a side line (0: the game position it starts from). */
  const pick = useCallback(
    (id: number, k: number, all = lines) => {
      const l = all.find((x) => x.id === id);
      if (!l) return;
      if (k <= 0) return go(l.from);
      setOverview(false);
      setPickedPly(l.from);
      setSide({ id, ply: Math.min(k, l.moves.length) });
      setLine(null);
      setHover(null);
      setAnimKey((x) => x + 1);
    },
    [lines, go],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      if (!side) return go(ply + dir);
      const s = stepSelection(game, lines, { line: side.id, ply: side.ply }, dir);
      if (s.line === null) go(s.ply);
      else pick(s.line, s.ply);
    },
    [side, go, ply, game, lines, pick],
  );

  const removeLine = (id: number) => {
    const l = lines.find((x) => x.id === id);
    setLines((ls) => ls.filter((x) => x.id !== id));
    if (l && side?.id === id) go(l.from);
  };

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, dialog, .rv-depth, [contenteditable=true]")) return;
      if (line) {
        if (e.key === "ArrowRight") navLine("next");
        else if (e.key === "ArrowLeft") navLine("prev");
        else if (e.key === "Escape") setLine(null);
        else return;
      } else if (side && sideLine) {
        if (e.key === "ArrowRight") step(1);
        else if (e.key === "ArrowLeft") step(-1);
        else if (e.key === "Escape") go(sideLine.from);
        else if (e.key === "Home") go(0);
        else if (e.key === "End") pick(sideLine.id, sideLine.moves.length);
        else return;
      } else if (e.key === "ArrowRight") go(ply + 1);
      else if (e.key === "ArrowLeft") go(ply - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(n);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, line, navLine, go, ply, n, side, sideLine, step, pick]);

  // The left column reserves its grid track while the board stays fixed on desktop.
  useEffect(() => {
    const review = reviewRef.current;
    const slot = boardSlotRef.current;
    const header = review?.closest(".shell")?.querySelector(":scope > .topbar");
    if (!active || !review || !slot || !header) return;
    const update = () => {
      review.style.setProperty("--review-header-height", `${header.getBoundingClientRect().height}px`);
      review.style.setProperty("--review-rail-width", `${slot.getBoundingClientRect().width}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    observer.observe(slot);
    return () => observer.disconnect();
  }, [active]);

  // Keep the selected game or side-line move visible without moving the board.
  useEffect(() => {
    const strip = stripRef.current;
    const selector = side ? `[data-side="${side.id}-${side.ply}"]` : `[data-ply="${ply}"]`;
    const item = strip?.querySelector<HTMLElement>(selector);
    if (!strip || !item || strip.scrollWidth <= strip.clientWidth) return;
    const offset = item.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    strip.scrollTo({ left: strip.scrollLeft + offset - (strip.clientWidth - item.offsetWidth) / 2 });
  }, [ply, side]);

  useEffect(() => {
    const strip = stripRef.current;
    const frame = strip?.parentElement;
    if (!strip || !frame) return;
    const update = () => {
      frame.toggleAttribute("data-overflow-start", strip.scrollLeft > 2);
      frame.toggleAttribute("data-overflow-end", strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2);
    };
    update();
    strip.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(strip);
    for (const move of strip.children) resize.observe(move);
    return () => {
      strip.removeEventListener("scroll", update);
      resize.disconnect();
    };
  }, [lines]);

  // What the board shows: a line being previewed, a side line, or the game position.
  const boardFen = line ? fenAtPly(line.variation, line.ply) : sideMove ? sideMove.fenAfter : gm ? gm.fenAfter : game.startFen;
  const boardMove = line ? moveAtPly(line.variation, line.ply) : (sideMove ?? gm);
  const sidePosition = sideLine && side ? positionIn(sideLine)(side.ply) : null;
  const placement = useMemo(() => placementFromFen(boardFen), [boardFen]);
  // Top engine lines for whatever is on the board. During the review the pool's own lines
  // stand in (no extra engine work); afterwards a dedicated engine searches deeper, live.
  const live = useLiveLines(boardFen, { enabled: active && !overview && r.status === "done" });
  const gameLines = line ? [] : sideLine ? (sidePosition?.lines ?? []) : (r.positions[ply]?.lines ?? []);
  // The review's own lines stay up until the live search is at least as deep, so the
  // panel doesn't swap deeper lines for shallower ones (or 2 lines for 1) on every move.
  const useLive = !!live?.lines.length && (live.done || !gameLines.length || live.depth >= (gameLines[0]?.depth ?? 0));
  const shownLines = useLive ? live!.lines : gameLines;
  const linesDepth = useLive ? live!.depth : (gameLines[0]?.depth ?? null);
  const shownEval = line ? (live?.lines[0]?.eval ?? line.eval) : sideLine ? (sidePosition?.eval ?? live?.lines[0]?.eval ?? null) : (r.positions[ply]?.eval ?? null);

  /** Where a previewed line starting at `fen` sits in the game (or the side line on the board). */
  const anchorFor = (fen: string): LineView["anchor"] => {
    const key = positionKey(fen);
    if (sideLine && side)
      for (let k = side.ply; k >= 0; k--)
        if (positionKey(k === 0 ? fenOf(game, sideLine.from) : sideLine.moves[k - 1].fenAfter) === key) return { from: sideLine.from, prefix: sideLine.moves.slice(0, k).map((m) => m.uci) };
    for (let p = ply; p >= 0; p--) if (positionKey(fenOf(game, p)) === key) return { from: p, prefix: [] };
    return undefined;
  };

  /**
   * A move played on the board. The game's move follows the game; a move a side line already has
   * steps into it; anything else starts or extends a side line, which then gets analysed and labelled.
   */
  const userMove = (uci: string) => {
    let res;
    if (line) {
      if (!line.anchor) return;
      const played = line.variation.moves.slice(0, line.ply).map((m) => m.uci);
      res = placeMoves(game, lines, { line: null, ply: line.anchor.from }, [...line.anchor.prefix, ...played, uci], nextId.current);
    } else res = placeMoves(game, lines, side ? { line: side.id, ply: side.ply } : { line: null, ply }, [uci], nextId.current);
    if (!res) return;
    nextId.current = res.nextId;
    if (res.lines !== lines) setLines(res.lines);
    if (res.sel.line === null) go(res.sel.ply);
    else pick(res.sel.line, res.sel.ply, res.lines);
  };

  const marks = useMemo((): Marks => {
    if (hover) return hover;
    const m = emptyMarks();
    if (line) {
      const nx = line.variation.moves[line.ply];
      if (nx) m.arrows.push({ from: nx.from, to: nx.to, tone: "info", thin: true, dashed: true });
      return m;
    }
    if (shown && shown.bestUci && shown.bestUci !== shown.move.uci && !["book", "forced", "best", "brilliant", "great"].includes(shown.cls)) {
      m.arrows.push({ from: shown.bestUci.slice(0, 2) as Square, to: shown.bestUci.slice(2, 4) as Square, tone: "opportunity" });
    }
    if (sideLine && side) {
      const nx = sideLine.moves[side.ply];
      if (nx) m.arrows.push({ from: nx.from, to: nx.to, tone: "info", thin: true, dashed: true });
      return m;
    }
    const next = game.moves[ply];
    if (next && !cm) m.arrows.push({ from: next.from, to: next.to, tone: "info", thin: true, dashed: true });
    return m;
  }, [hover, line, shown, sideLine, side, cm, game.moves, ply]);

  const stamp = !line && shown ? { sq: shown.move.to, node: <ClassIcon cls={shown.cls} size={28} />, key: `${side ? `s${side.id}-${side.ply}` : ply}-${shown.cls}` } : null;

  const counts = useMemo(() => tally(moves), [moves]);
  const revealBoard = () => {
    const board = boardRef.current;
    if (board && board.getBoundingClientRect().top < 0) {
      board.scrollIntoView({ block: "start" });
    }
  };

  const jumpTo = (cls: MoveClass, color: Color) => {
    const list = moves.filter((m) => m.cls === cls && m.move.color === color).map((m) => m.move.ply);
    if (!list.length) return;
    go(list.find((p) => p > ply) ?? list[0]);
    revealBoard();
  };

  const playLine = (title: string, fen: string, pv: string[], e: Evaluation) => {
    const v = buildVariation(fen, pv, 16);
    if (!v.moves.length) return;
    setLine({ title, variation: v, ply: 1, eval: e, anchor: anchorFor(fen) });
    setHover(null);
    setAnimKey((k) => k + 1);
    revealBoard();
  };

  // Keep each side line next to the game position it branches from.
  const linesAt = useMemo(() => {
    const out = new Map<number, SideLine[]>();
    for (const l of lines) out.set(l.from, [...(out.get(l.from) ?? []), l]);
    return out;
  }, [lines]);

  const sideStrip = (l: SideLine) => {
    const labels = lineLabels.get(l.id) ?? [];
    const instead = game.moves[l.from];
    return (
      <div key={l.id} className="rv-side" role="group" aria-label={instead ? `Your line instead of ${moveName(instead)}` : "Your line after the game"}>
        <span className="rv-side-moves">
          {l.moves.map((m, k) => {
            const c = labels[k];
            const on = side?.id === l.id && side.ply === k + 1;
            const num = m.color === "w" ? `${m.moveNumber}.` : k === 0 ? `${m.moveNumber}…` : "";
            return (
              <button
                key={k}
                data-side={`${l.id}-${k + 1}`}
                className={`rv-side-move ${on ? "rv-cell-on" : ""} ${c && COLOURED.includes(c.cls) ? "rv-cell-mark" : ""}`}
                style={c ? { ["--cls-c" as string]: CLASS_INFO[c.cls].color } : undefined}
                onClick={() => pick(l.id, k + 1)}
                aria-label={`${moveName(m)}, ${c ? CLASS_INFO[c.cls].label : "being analysed"}`}
                aria-current={on || undefined}
              >
                {num && <span className="rv-side-num mono">{num}</span>}
                {c ? <ClassIcon cls={c.cls} size={13} /> : <span className="rv-wait-dot" aria-hidden />}
                <span className="rv-san">
                  {m.san}
                  {c && ANNOTATION[c.cls] && c.cls !== "miss" ? ANNOTATION[c.cls] : ""}
                </span>
              </button>
            );
          })}
        </span>
        <button className="rv-side-x" onClick={() => removeLine(l.id)} aria-label="Remove this line" title="Remove this line">
          ×
        </button>
      </div>
    );
  };

  const turnAt = (boardFen.split(" ")[1] as Color) ?? "w";
  const opening = r.review.opening?.name ?? game.opening;
  const gameDate = game.headers.Date && !game.headers.Date.startsWith("?") ? game.headers.Date.replace(/\.\?\?/g, "") : null;
  // Once the move after the book is classified (or the whole game is), the opening's story is complete.
  const openingStory = moves.length > r.review.bookUntil + 1 || r.status === "done" ? explainOpening(r.review) : null;
  const running = r.status === "running" || r.status === "loading" || r.status === "verifying";
  const verifying = r.status === "verifying";
  const top = other(orientation);
  const recordedPly = line?.anchor?.from ?? sideLine?.from ?? ply;
  const branchMoves = sideLine && side ? sideLine.moves.slice(0, side.ply) : [];
  const previewPrefix = line?.anchor ? branchMoves.slice(0, line.anchor.prefix.length) : branchMoves;
  const { clocks, captures } = playerState(game, recordedPly, line
    ? [...previewPrefix, ...line.variation.moves.slice(0, line.ply)]
    : branchMoves);

  const outcome = gameOutcome(game);
  const winnerName = outcome?.kind === "win" ? (outcome.winner === "w" ? game.white : game.black) : null;
  const finalPosition = n > 0 && ply === n && !line && !side && (!followingReview || r.status === "done");
  const outcomeStamps: BoardStamp[] = [];
  if (finalPosition && outcome?.kind === "win") {
    const winnerSquare = kingSquare(placement, outcome.winner);
    const loserSquare = kingSquare(placement, other(outcome.winner));
    if (winnerSquare) outcomeStamps.push({ sq: winnerSquare, key: "winner", node: <OutcomeMark kind="winner" /> });
    if (loserSquare && outcome.reason) {
      outcomeStamps.push({ sq: loserSquare, key: "loser", node: <OutcomeMark kind={outcome.reason} /> });
    }
  }
  const endText = outcome?.kind === "draw" ? "Draw" : outcome?.kind === "win"
    ? `${winnerName} wins${outcome.reason === "time" ? " on time" : outcome.reason ? ` by ${outcome.reason}` : ""}`
    : null;

  const view = (
    <main className="review" ref={reviewRef}>
      <div className="rv-board-slot" ref={boardSlotRef}>
        <section className="board-col rv-board" aria-label="Board">
          {/* A single horizontal move list for the game and any side lines. */}
          <div className="rv-strip-frame">
            <div className="rv-strip" ref={stripRef} role="group" aria-label="Moves" translate="no">
              <button data-ply={0} className={`rv-strip-mv ${ply === 0 && !side ? "rv-strip-on" : ""}`} onClick={() => go(0)} aria-label="Start position" title="Start position" aria-current={(ply === 0 && !side) || undefined}>
                <Icon name="start" />
              </button>
              {linesAt.get(0)?.map(sideStrip)}
              {game.moves.map((m, i) => {
                const c = moves[i];
                const selected = ply === i + 1 && !side;
                const marked = c && COLOURED.includes(c.cls);
                return (
                  <Fragment key={m.ply}>
                    <button
                      data-ply={i + 1}
                      className={`rv-strip-mv ${selected ? "rv-strip-on" : ""} ${marked ? "rv-cell-mark" : ""}`}
                      style={marked ? { ["--cls-c" as string]: CLASS_INFO[c.cls].color } : undefined}
                      onClick={() => go(i + 1)}
                      aria-label={c ? `${moveName(m)}, ${CLASS_INFO[c.cls].label}` : moveName(m)}
                      aria-current={selected || undefined}
                    >
                      {(m.color === "w" || i === 0) && <span className="rv-strip-num">{m.moveNumber}{m.color === "w" ? "." : "…"}</span>}
                      {marked && <ClassIcon cls={c.cls} size={13} />}
                      <span className="rv-san">{m.san}</span>
                    </button>
                    {linesAt.get(i + 1)?.map(sideStrip)}
                  </Fragment>
                );
              })}
            </div>
          </div>
          <PlayerRow game={game} color={top} clock={clocks[top]} captures={captures[top]} active={turnAt === top} />
          <div className="board-wrap" ref={boardRef}>
            <EvalBar e={shownEval} orientation={orientation} />
            <PlayBoard
              fen={boardFen}
              onMove={userMove}
              placement={placement}
              orientation={orientation}
              marks={marks}
              revealKey={`${ply}-${animKey}`}
              lastMove={boardMove ? { from: boardMove.from, to: boardMove.to } : null}
              animate={boardMove && (!followingReview || r.status !== "done" || previewPly === n - 1)
                ? { from: boardMove.from, to: boardMove.to, key: followingReview ? `preview-${ply}` : `${animKey}` }
                : null}
              stamp={outcomeStamps.some(badge => badge.sq === stamp?.sq) ? null : stamp}
              outcomeStamps={outcomeStamps}
              label={sideMove ? `Your line, after ${moveName(sideMove)}` : `Game position after ${gm ? moveName(gm) : "the start"}`}
              dimPieces={!!hover}
            />
          </div>
          <PlayerRow game={game} color={orientation} clock={clocks[orientation]} captures={captures[orientation]} active={turnAt === orientation} />

        </section>
      </div>

      <aside className="desk rv-desk" aria-label="Game review">
        {showInvite && overview && <Invite />}
        {!overview && (
          <div className="rv-toolbar">
            <button type="button" className="step-btn rv-icon" aria-label="Game overview" title="Game overview" onClick={() => setOverview(true)}>
              <Icon name="overview" />
            </button>
            {!line && (
              <div className="rv-nav" role="group" aria-label={sideLine && side ? "Move through your line" : "Move through the game"}>
                <button className="step-btn rv-icon" onClick={() => go(sideLine?.from ?? 0)} disabled={ply === 0 && !side} aria-label={side ? "Back to the game" : "Start of game"} title={side ? "Back to the game" : "Start of game"}>
                  <Icon name="first" />
                </button>
                <button className="step-btn rv-icon" onClick={() => side ? step(-1) : go(ply - 1)} disabled={ply === 0 && !side} aria-label="Previous move" title="Previous move">
                  <Icon name="previous" />
                </button>
                <button className="step-btn rv-icon" onClick={() => side ? step(1) : go(ply + 1)} disabled={side && sideLine ? side.ply >= sideLine.moves.length : ply === n} aria-label="Next move" title="Next move">
                  <Icon name="next" />
                </button>
                <button className="step-btn rv-icon" onClick={() => sideLine ? pick(sideLine.id, sideLine.moves.length) : go(n)} disabled={side && sideLine ? side.ply >= sideLine.moves.length : ply === n} aria-label={side ? "End of your line" : "End of game"} title={side ? "End of your line" : "End of game"}>
                  <Icon name="last" />
                </button>
              </div>
            )}
            <button type="button" className="step-btn rv-icon" aria-label="Flip board" title="Flip board" onClick={() => onOrientation(other(orientation))}>
              <Icon name="flip" />
            </button>
            <button type="button" className="step-btn rv-icon" aria-label="Deep analysis" title="Deep analysis" onClick={() => onDeep(boardFen)}>
              <Icon name="analysis" />
            </button>
          </div>
        )}

        {!overview && line && (
          <VariationBar variation={line.variation} ply={line.ply} onNav={navLine} evals={[]} title={line.title} onClose={() => setLine(null)} />
        )}

        {!overview && <EvalGraph positions={r.positions} moves={moves} ply={ply} onPly={go} />}

        {!overview && finalPosition && endText && <p className="rv-end-result">{endText}</p>}

        {/* No card at the start position: there's no move to explain yet. */}
        {!overview && (ply > 0 || side) && (
          <section className={`rv-card ${cm ? `rv-card-${cm.cls}` : ""}`} aria-live="polite" style={cm ? { ["--cls" as string]: CLASS_INFO[cm.cls].color } : undefined}>
            <SmoothHeight className="rv-card-body" keepHeight={reasoning?.status === "pending"}>
              {!shown || !story ? (
                <>
                  <p className="eyebrow">
                    {sideMove ? `${moveName(sideMove)} · your line` : gm ? moveName(gm) : ""}
                  </p>
                  <p className="rv-headline muted">{sideMove ? "Stockfish is analysing your move…" : "The engine hasn\u2019t reached this move yet…"}</p>
                </>
              ) : (
                <>
                  <div className="rv-card-head">
                    <ClassIcon cls={shown.cls} size={30} />
                    <div>
                      <span className="rv-cls">
                        {CLASS_INFO[shown.cls].label}
                        {sideMove && <span className="rv-side-tag">your line</span>}
                      </span>
                      <h3 className="rv-move">{moveName(shown.move)}</h3>
                    </div>
                    <EvalChip e={shown.evalAfter} />
                  </div>
                  <MoveInsight cm={shown} story={story} entry={reasoning} onHover={setHover} onPlay={playLine} />
                </>
              )}
            </SmoothHeight>
          </section>
        )}

        {overview && (
          <section className="rv-table rv-overview" aria-label="Game overview">
            <header className="rv-head">
              <div className="rv-head-top">
                <div className="rv-head-game">
                  <h2 className="rv-title">
                    {game.white} <span className="muted">vs</span> {game.black}
                  </h2>
                  <p className="rv-sub">
                    <span className="mono">{outcome?.kind === "draw" ? "Draw" : game.result}</span>
                    {opening && <> · {opening}</>}
                    {gameDate && <> · {gameDate}</>}
                  </p>
                </div>
                <div className="rv-overview-actions">
                  <button type="button" className="step-btn rv-icon" aria-label="Flip board" title="Flip board" onClick={() => onOrientation(other(orientation))}>
                    <Icon name="flip" />
                  </button>
                  <details className="rv-depth" ref={depthMenu} onBlur={(e) => {
                    if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
                  }} onKeyDown={(e) => {
                    if (e.key === "Escape" && e.currentTarget.open) {
                      e.stopPropagation();
                      e.currentTarget.open = false;
                      e.currentTarget.querySelector("summary")?.focus();
                    }
                  }}>
                    <summary className="step-btn rv-icon" aria-label="Review depth" title="Review depth">
                      <Icon name="settings" />
                    </summary>
                    <div className="rv-depth-menu" role="group" aria-label="Review depth">
                      {REVIEW_DEPTHS.map((d, i) => (
                        <button key={d.label} type="button" className="rv-depth-option" aria-pressed={i === depthIdx} onClick={() => {
                          if (i !== depthIdx) {
                            countUse("act", "depth");
                            setPreviewPly(0);
                          }
                          setDepthIdx(i);
                          if (depthMenu.current) {
                            depthMenu.current.open = false;
                            depthMenu.current.querySelector("summary")?.focus();
                          }
                        }}>
                          <span className="rv-depth-check">{i === depthIdx && <Icon name="check" />}</span>
                          <span>{d.label}</span>
                          <span className="rv-depth-value">{d.depth}</span>
                        </button>
                      ))}
                    </div>
                  </details>
                  {r.status === "done" && <ShareReview game={game} moves={moves} positions={r.positions} accuracy={r.accuracy} as={orientation} depth={depthNow} opening={opening} />}
                  <button type="button" className="step-btn rv-icon rv-icon-primary" disabled={!n} aria-label={resumeReview ? "Resume review" : "Start review"} title={resumeReview ? "Resume review" : "Start review"} onClick={() => resumeReview ? setOverview(false) : go(1)}>
                    <Icon name="play" />
                  </button>
                </div>
              </div>

              {running && (
                <div className="rv-progress" aria-live="polite">
                  <div className={`rv-progress-bar ${verifying ? "rv-progress-verify" : ""}`}>
                    <span style={{ width: `${Math.round(r.progress * 100)}%` }} />
                  </div>
                  <span className="small muted">
                    {verifying
                      ? `Checking key moments at depth ${REVIEW_DEPTHS[depthIdx].depth + VERIFY_EXTRA}: ${r.verify.done}/${r.verify.total} done`
                      : `Reviewing ${r.analysed}/${r.total} positions · depth ${REVIEW_DEPTHS[depthIdx].depth}`}
                  </span>
                </div>
              )}
              {r.status === "error" && (
                <div className="notice notice-error" role="alert">
                  <p>
                    <b>The review stopped.</b> {r.error}
                  </p>
                  <button className="btn btn-sm" onClick={() => { setPreviewPly(0); setRun(x => x + 1); }}>
                    Try again
                  </button>
                </div>
              )}
            </header>
            <div className="rv-table-head">
              {(["w", "b"] as const).map((color) => {
                const name = color === "w" ? game.white : game.black;
                const winner = outcome?.kind === "win" && outcome.winner === color;
                return (
                  <span key={color} className={`rv-table-player ${winner ? "rv-table-winner" : ""}`} title={name}>
                    <b>{name}</b>
                    {winner && <OutcomeMark kind="winner" compact />}
                  </span>
                );
              })}
            </div>
            <ScoreRows accuracy={r.accuracy} performance={r.performance} />
            {TABLE.map((c) => {
              const t = counts[c] ?? { w: 0, b: 0 };
              return (
                <div key={c} className="rv-table-row" style={{ ["--cls" as string]: CLASS_INFO[c].color }}>
                  <button className="rv-count" disabled={!t.w} onClick={() => jumpTo(c, "w")} aria-label={`${t.w} ${CLASS_INFO[c].label} by White`}>
                    {t.w}
                  </button>
                  <span className="rv-table-label">
                    <ClassIcon cls={c} size={16} />
                    {CLASS_INFO[c].label}
                  </span>
                  <button className="rv-count" disabled={!t.b} onClick={() => jumpTo(c, "b")} aria-label={`${t.b} ${CLASS_INFO[c].label} by Black`}>
                    {t.b}
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {overview && <EvalGraph positions={r.positions} moves={moves} ply={ply} onPly={go} />}

        {!overview && (
          <EngineLines
            fen={boardFen}
            lines={shownLines}
            depth={linesDepth}
            searching={!!live && !live.done}
            onPlay={(pv, upto) => {
              const v = buildVariation(boardFen, pv, 16);
              if (!v.moves.length) return;
              setLine({ title: "Engine line", variation: v, ply: Math.min(upto, v.moves.length), eval: shownLines.find((l) => l.pv === pv)?.eval ?? { kind: "cp", cp: 0 }, anchor: anchorFor(boardFen) });
              setHover(null);
              setAnimKey((k) => k + 1);
              revealBoard();
            }}
            onHover={setHover}
          />
        )}

        {overview && openingStory && <OpeningCard story={openingStory} masters={r.review.masters} onGo={go} onHover={setHover} />}

      </aside>
    </main>
  );
  // Line previews (hover a move in an explanation) use the board's orientation.
  return <PeekOrientation.Provider value={orientation}>{view}</PeekOrientation.Provider>;
}
