"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { EngineLines } from "../EngineLines";
import { SmoothHeight } from "../SmoothHeight";
import { PlayBoard } from "../PlayBoard";
import { Icon } from "../Icon";
import { openSettings, SettingsPopover } from "../Settings";
import { useMoveSound } from "../useMoveSound";
import { DrawMark, OutcomeMark } from "./OutcomeMark";
import type { BoardStamp } from "../BoardStage";
import { kingSquare } from "@/lib/chess/board";
import { gameOutcome } from "@/lib/review/gameOutcome";
import { PlayerRow } from "./PlayerRow";
import { playerState } from "./playerState";
import { useLiveLines } from "../useLiveLines";
import { EvalBar, EvalChip } from "../analysis/bits";
import { placementFromFen } from "@/lib/chess/fen";
import { other, type Color, type Square } from "@/lib/chess/types";
import type { Evaluation } from "@/lib/engine/score";
import { emptyMarks, type Marks } from "@/lib/facts/types";
import { CLASS_INFO, CLASS_ORDER, KEY_MOMENT_CLASSES, type ClassifiedMove, type MoveClass, type PositionAnalysis } from "@/lib/review/classify";
import { explainOpening, explainReviewMove } from "@/lib/review/explain";
import { movesFrom, placeMoves, positionKey, stepSelection, type SideLine } from "@/lib/review/lines";
import type { GameMove, ParsedGame } from "@/lib/review/pgn";
import { classifyLine, lineChecks, quietMoves, tally, type ClassifyCache, type GameReview } from "@/lib/review/review";
import { buildVariation, fenAtPly, formatLine, moveAtPly, navigate, type NavAction, type Variation } from "@/lib/variation";
import { ClassIcon } from "./ClassIcon";
import { EvalGraph } from "./EvalGraph";
import { PeekOrientation } from "../peek/Peek";
import { MoveInsight } from "./MoveInsight";
import { OpeningCard } from "./OpeningCard";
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
  /** The search depth to start at (a link from the extension carries its own); else the default. */
  depth?: number;
  /** A review the extension already ran: shown at once instead of searching again. */
  finished?: FinishedReview;
  /** The engine has finished the review here (again after a re-run at another depth). */
  onDone?: (done: FinishedReview) => void;
  /** The review is finished (finished here, or handed over finished): heard once per finished review. */
  onHome: () => void;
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

const PHONE_REVIEW = "(max-width: 760px)";
const isPhoneReview = () => window.matchMedia(PHONE_REVIEW).matches;
const desktopReview = () => false;
function subscribePhoneReview(update: () => void) {
  const media = window.matchMedia(PHONE_REVIEW);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

const COLOURED: MoveClass[] = [...KEY_MOMENT_CLASSES, "inaccuracy"];
const PLAYBACK_STEP_MS = 500;
const TABLE: MoveClass[] = CLASS_ORDER.filter((c) => c !== "forced");

const moveName = (m: { moveNumber: number; color: Color; san: string }) => `${m.moveNumber}${m.color === "w" ? "." : "…"}${m.san}`;
const fenOf = (game: ParsedGame, p: number) => (p > 0 ? game.moves[p - 1].fenAfter : game.startFen);
/** A side line's own label cache, made on first use. */
const cacheFor = (caches: Map<number, ClassifyCache>, id: number): ClassifyCache => {
  let c = caches.get(id);
  if (!c) caches.set(id, (c = new Map()));
  return c;
};

function StripMove({ move, classified, index, lineId, selected, onPick }: {
  move: GameMove;
  classified?: ClassifiedMove;
  index: number;
  lineId?: number;
  selected: boolean;
  onPick: () => void;
}) {
  const marked = classified && COLOURED.includes(classified.cls);
  return (
    <button
      data-ply={lineId === undefined ? index + 1 : undefined}
      data-side={lineId === undefined ? undefined : `${lineId}-${index + 1}`}
      className={`rv-strip-mv ${selected ? "rv-strip-on" : ""} ${marked ? "rv-cell-mark" : ""}`}
      style={marked ? { ["--cls-c" as string]: CLASS_INFO[classified.cls].color } : undefined}
      onClick={onPick}
      aria-label={classified ? `${moveName(move)}, ${CLASS_INFO[classified.cls].label}` : moveName(move)}
      aria-current={selected || undefined}
    >
      {(move.color === "w" || index === 0) && <span className="rv-strip-num">{move.moveNumber}{move.color === "w" ? "." : "…"}</span>}
      {marked && <ClassIcon cls={classified.cls} size={13} />}
      <span className="rv-san">{move.san}</span>
    </button>
  );
}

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

export function ReviewView({ game, orientation, onOrientation, onHome, onDeep, active, depth, finished, onDone, onReviewed }: Props) {
  const [depthIdx, setDepthIdx] = useState(() => depthIndex(depth));
  const [run, setRun] = useState(0);
  const r = useReview(game, REVIEW_DEPTHS[depthIdx].depth, run, finished);
  const n = game.moves.length;
  const [overview, setOverview] = useState(true);
  const phone = useSyncExternalStore(subscribePhoneReview, isPhoneReview, desktopReview);
  const mobileOptions = useRef<HTMLDetailsElement>(null);
  const settingsPanel = useRef<HTMLDivElement>(null);

  const [pickedPly, setPickedPly] = useState<number | null>(() => r.status === "done" ? 0 : null);
  const [previewPly, setPreviewPly] = useState(0);
  const [playUntil, setPlayUntil] = useState<number | null>(null);
  const followingReview = pickedPly === null;
  const ply = pickedPly ?? (r.status === "done" ? n : previewPly);
  const resumeReview = (pickedPly ?? 0) > 0;
  const [line, setLine] = useState<LineView | null>(null);
  // The current temporary variation, stored in the form the line helpers accept.
  const [lines, setLines] = useState<SideLine[]>([]);
  const [side, setSide] = useState<SideAt | null>(null);
  const nextId = useRef(1);
  const [hover, setHover] = useState<Marks | null>(null);
  const [animKey, setAnimKey] = useState(0);
  const reviewRef = useRef<HTMLElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const depthMenu = useRef<HTMLDetailsElement>(null);
  const coachingPane = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!phone || !active || overview) return;
    const closeOutside = (event: PointerEvent) => {
      const options = mobileOptions.current;
      if (options?.open && event.target instanceof Node && !options.contains(event.target)) options.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [phone, active, overview]);

  // Workers can finish positions out of order. Replay only the analysed prefix,
  // one move at a time, and leave the board at the end once Stockfish is done.
  const firstPending = r.positions.findIndex(position => position === null);
  const replayLimit = firstPending < 0 ? n : Math.max(0, firstPending - 1);
  const running = r.status === "running" || r.status === "loading" || r.status === "verifying";
  const replaying = followingReview && running;
  const canAdvancePreview = active && (!phone || !overview) && replaying && previewPly < replayLimit;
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
  const previewVariation = line?.variation;
  const previewAnchor = line?.anchor;
  const previewBranch = useMemo((): SideLine | null => {
    if (!previewVariation || !previewAnchor) return null;
    const { from, prefix } = previewAnchor;
    const moves = movesFrom(fenOf(game, from), [...prefix, ...previewVariation.moves.map((move) => move.uci)], from);
    return moves ? { id: 0, from, moves } : null;
  }, [game, previewVariation, previewAnchor]);
  const previewIndex = line ? (previewAnchor?.prefix.length ?? 0) + line.ply : 0;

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
  const previewLabels = useMemo(
    () => previewBranch ? classifyLine(game, previewBranch, positionIn(previewBranch), r.book, r.review) : [],
    [game, previewBranch, positionIn, r.book, r.review],
  );
  const lineLabels = useMemo(() => {
    const out = new Map<number, ClassifiedMove[]>();
    for (const l of lines) out.set(l.id, classifyLine(game, l, positionIn(l), r.book, r.review, cacheFor(lineCaches, l.id)));
    return out;
  }, [lines, lineCaches, game, positionIn, r.book, r.review]);
  // What the side lines need from the engine, as the game gets in its two passes: every position at
  // the review's depth, deeper around tactical labels, and the quiet move behind a sacrifice.
  const lineRequests = useMemo((): LineRequest[] => {
    const out: LineRequest[] = [];
    const sideOrder = sideLine ? [sideLine, ...lines.filter((l) => l !== sideLine)] : lines;
    const order = previewBranch ? [previewBranch, ...sideOrder] : sideOrder;
    for (const l of order) {
      const fenAt = (k: number) => (k === 0 ? fenOf(game, l.from) : l.moves[k - 1].fenAfter);
      const requestPosition = (k: number) => {
        const fen = fenAt(k);
        out.push({ key: positionKey(fen), fen, depth: depthNow });
      };
      if (l === previewBranch && previewIndex > 0) {
        if (previewIndex > 1 || !r.positions[l.from]) requestPosition(previewIndex - 1);
        requestPosition(previewIndex);
      }
      for (let k = 1; k <= l.moves.length; k++) requestPosition(k);
      const labels = l === previewBranch ? previewLabels : lineLabels.get(l.id) ?? [];
      const checks = lineChecks(game, l, labels, positionIn(l), r.review, depthNow + VERIFY_EXTRA);
      for (const k of checks.deeper) out.push({ key: positionKey(fenAt(k)), fen: fenAt(k), depth: depthNow + VERIFY_EXTRA });
      for (const k of checks.quiet) {
        const m = l.moves[k];
        const prev: GameMove | null = k > 0 ? l.moves[k - 1] : (game.moves[l.from - 1] ?? null);
        out.push({ key: positionKey(m.fenBefore), fen: m.fenBefore, depth: depthNow + VERIFY_EXTRA, quiet: quietMoves(m, prev) });
      }
    }
    return out;
  }, [lines, sideLine, previewBranch, previewIndex, previewLabels, game, lineLabels, positionIn, r.positions, r.review, depthNow]);
  const want = la.want;
  useEffect(() => want(lineRequests), [want, lineRequests]);

  // The card follows the selected preview, side line, or recorded move.
  const sideLabels = sideLine ? (lineLabels.get(sideLine.id) ?? []) : [];
  const sideMove = sideLine && side ? sideLine.moves[side.ply - 1] : undefined;
  const previewMove = line && line.ply > 0 ? line.variation.moves[line.ply - 1] : undefined;
  const shownMove = line ? previewMove : sideMove ?? gm;
  const shown: ClassifiedMove | undefined = line ? (previewMove ? previewLabels[previewIndex - 1] : undefined) : side ? sideLabels[side.ply - 1] : cm;
  const shownPrev = line && previewBranch
    ? (previewIndex > 1 ? previewLabels[previewIndex - 2] : moves[previewBranch.from - 1])
    : sideLine && side ? (side.ply > 1 ? sideLabels[side.ply - 2] : moves[sideLine.from - 1]) : moves[ply - 2];
  const story = useMemo(() => (shown ? explainReviewMove(shown, shownPrev) : null), [shown, shownPrev]);
  // The deeper explanation waits until the review has finished, so it doesn't slow the engines down.
  const reasoning = useMoveReasoning(shown, active && !overview && r.status === "done");

  const go = useCallback(
    (p: number, keepPlaying = false) => {
      const next = Math.max(0, Math.min(n, p));
      if (!keepPlaying) setPlayUntil(null);
      if (next > 0) setOverview(false);
      setPickedPly(next);
      setSide(null);
      setLines([]);
      setLine(null);
      setHover(null);
      setAnimKey((k) => k + 1);
    },
    [n, setHover],
  );

  const nextKeyMoment = moves.find(move => move.move.ply > ply && KEY_MOMENT_CLASSES.includes(move.cls));
  const playLabel = playUntil !== null ? "Pause playback" : nextKeyMoment ? "Play to next key moment" : "Play to end";
  useEffect(() => {
    if (!active || overview || playUntil === null || ply >= playUntil) return;
    const next = ply + 1;
    const timer = window.setTimeout(() => go(next, next < playUntil), PLAYBACK_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [active, go, overview, playUntil, ply]);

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
      setPlayUntil(null);
      setOverview(false);
      setPickedPly(l.from);
      setSide({ id, ply: Math.min(k, l.moves.length) });
      setLine(null);
      setHover(null);
      setAnimKey((x) => x + 1);
    },
    [lines, go, setHover],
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

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, dialog, .settings-popover, .rv-depth, .rv-mobile-options, [contenteditable=true]")) return;
      if (line) {
        if (e.key === "ArrowRight") navLine("next");
        else if (e.key === "ArrowLeft") navLine("prev");
        else if (e.key === "Home") navLine("first");
        else if (e.key === "End") navLine("last");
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

  // Size the board against the actual header height, including when the window resizes.
  useEffect(() => {
    const review = reviewRef.current;
    const header = review?.closest(".shell")?.querySelector(":scope > .topbar");
    if (!active || !review || !header) return;
    const update = () => {
      review.style.setProperty("--review-header-height", `${header.getBoundingClientRect().height}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, [active]);

  // Keep the selected game or side-line move visible without moving the board.
  useEffect(() => {
    const strip = stripRef.current;
    const selector = line ? `[data-preview="${line.ply}"]` : side ? `[data-side="${side.id}-${side.ply}"]` : `[data-ply="${ply}"]`;
    const item = strip?.querySelector<HTMLElement>(selector);
    if (!strip || !item || strip.scrollWidth <= strip.clientWidth) return;
    const offset = item.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    strip.scrollTo({ left: strip.scrollLeft + offset - (strip.clientWidth - item.offsetWidth) / 2 });
  }, [ply, side, line]);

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
  }, [lines, line?.variation]);

  // What the board shows: a line being previewed, a side line, or the game position.
  const boardFen = line ? fenAtPly(line.variation, line.ply) : sideMove ? sideMove.fenAfter : gm ? gm.fenAfter : game.startFen;
  useEffect(() => {
    if (phone && active && !overview) coachingPane.current?.scrollTo({ top: 0 });
  }, [phone, active, overview, boardFen]);
  const boardMove = line ? moveAtPly(line.variation, line.ply) : (sideMove ?? gm);
  const soundOnBoard = !overview || (!phone && replaying);
  useMoveSound(soundOnBoard ? boardFen : game.startFen, soundOnBoard ? boardMove : null, orientation, active && soundOnBoard);
  const sidePosition = sideLine && side ? positionIn(sideLine)(side.ply) : null;
  const placement = useMemo(() => placementFromFen(boardFen), [boardFen]);
  // Top engine lines for whatever is on the board. During the review the pool's own lines
  // stand in (no extra engine work); afterwards a dedicated engine searches deeper, live.
  const liveEnabled = active && !overview && r.status === "done";
  const live = useLiveLines(boardFen, { enabled: liveEnabled });
  const linesSearching = r.status !== "error" && (r.status !== "done" || (liveEnabled && !live?.done));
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
    if (res.sel.line === null) {
      go(res.sel.ply);
    } else {
      if (res.lines !== lines) setLines(res.lines.filter(variation => variation.id === res.sel.line));
      pick(res.sel.line, res.sel.ply, res.lines);
    }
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

  const playLine = (title: string, fen: string, pv: string[], e: Evaluation, upto = 1) => {
    const previewMoves = line?.variation.moves.slice(0, line.ply) ?? [];
    const key = positionKey(fen);
    const parentIndex = previewMoves.findLastIndex((move) => positionKey(move.fenAfter) === key);
    const continuation = line && (parentIndex >= 0 || positionKey(line.variation.startFen) === key) ? line : null;
    const prefix = continuation ? previewMoves.slice(0, parentIndex + 1) : [];
    const v = buildVariation(continuation?.variation.startFen ?? fen, [...prefix.map((m) => m.uci), ...pv], prefix.length + 16);
    if (v.moves.length <= prefix.length) return;
    setPlayUntil(null);
    setLine({ title, variation: v, ply: Math.min(prefix.length + upto, v.moves.length), eval: e, anchor: continuation ? continuation.anchor : anchorFor(fen) });
    setHover(null);
    setAnimKey((k) => k + 1);
    revealBoard();
  };

  const turnAt = (boardFen.split(" ")[1] as Color) ?? "w";
  const opening = r.review.opening?.name ?? game.opening;
  const gameDate = game.headers.Date && !game.headers.Date.startsWith("?") ? game.headers.Date.replace(/\.\?\?/g, "") : null;
  // Once the move after the book is classified (or the whole game is), the opening's story is complete.
  const openingStory = moves.length > r.review.bookUntil + 1 || r.status === "done" ? explainOpening(r.review) : null;
  const verifying = r.status === "verifying";
  const reviewPercent = Math.round(r.progress * 100);
  const reviewStatusText = verifying
    ? `Checking key moments · ${r.verify.done}/${r.verify.total}`
    : `Reviewing ${r.analysed}/${r.total} positions`;
  const top = other(orientation);
  const recordedPly = line?.anchor?.from ?? sideLine?.from ?? ply;
  const branchMoves = sideLine && side ? sideLine.moves.slice(0, side.ply) : [];
  const previewPrefix = line?.anchor ? branchMoves.slice(0, line.anchor.prefix.length) : branchMoves;
  const { clocks, captures } = playerState(game, recordedPly, line
    ? [...previewPrefix, ...line.variation.moves.slice(0, line.ply)]
    : branchMoves);

  const outcome = gameOutcome(game);
  const winner = outcome?.kind === "win" ? outcome.winner : null;
  const winnerName = winner === "w" ? game.white : game.black;
  const finalPosition = n > 0 && ply === n && !line && !side && (!followingReview || r.status === "done");
  const outcomeStamps: BoardStamp[] = [];
  if (finalPosition && outcome?.kind === "win") {
    const winnerSquare = kingSquare(placement, outcome.winner);
    const loserSquare = kingSquare(placement, other(outcome.winner));
    if (winnerSquare) outcomeStamps.push({ sq: winnerSquare, key: "winner", node: <OutcomeMark kind="winner" /> });
    if (loserSquare && outcome.reason) {
      outcomeStamps.push({ sq: loserSquare, key: "loser", node: <OutcomeMark kind={outcome.reason} /> });
    }
  } else if (finalPosition && outcome?.kind === "draw") {
    for (const color of ["w", "b"] as const) {
      const king = kingSquare(placement, color);
      if (king) outcomeStamps.push({ sq: king, key: `draw-${color}`, node: <DrawMark /> });
    }
  }
  const winReason = outcome?.kind === "win" && outcome.reason
    ? (outcome.reason === "time" ? " on time" : ` by ${outcome.reason}`) : "";
  const overviewDetails = [outcome?.kind === "draw" ? null : game.result, opening, gameDate].filter(Boolean).join(" · ");

  const previewPlyOnGame = line?.anchor?.from ?? recordedPly;
  const previewPlyOnSide = line?.anchor?.prefix.length ?? 0;
  const previewStrip = line && (
    <div className="rv-inline-variation rv-inline-preview" role="group" aria-label={line.title}>
      <button type="button" className={`rv-strip-mv ${line.ply === 0 ? "rv-strip-on" : ""}`}
        data-preview={0} aria-current={line.ply === 0 || undefined}
        onClick={() => navLine("first")} aria-label="Start of engine preview" title={line.title}>
        <Icon name="engine" />
      </button>
      {formatLine(line.variation).map(({ label, ply: previewStep }) => (
        <button type="button" key={previewStep} data-preview={previewStep}
          className={`rv-strip-mv ${line.ply === previewStep ? "rv-strip-on" : ""}`}
          aria-current={line.ply === previewStep || undefined}
          onClick={() => navLine({ goto: previewStep })}>
          {label}
        </button>
      ))}
      <button type="button" className="rv-strip-mv rv-strip-return" onClick={() => setLine(null)}
        aria-label="Close engine preview" title="Close engine preview">
        <Icon name="return" />
      </button>
    </div>
  );

  const variationStrip = sideLine && (
    <div className="rv-inline-variation" role="group" aria-label="Variation moves">
      {sideLine.moves.map((move, i) => (
        <Fragment key={move.ply}>
          <StripMove move={move} classified={sideLabels[i]} index={i}
            lineId={sideLine.id} selected={!line && side?.ply === i + 1} onPick={() => pick(sideLine.id, i + 1)} />
          {previewPlyOnSide === i + 1 && previewStrip}
        </Fragment>
      ))}
      <button type="button" className="rv-strip-mv rv-strip-return" onClick={() => go(sideLine.from)} aria-label="Back to game" title="Back to game">
        <Icon name="return" />
      </button>
    </div>
  );

  const atNavStart = line ? line.ply === 0 : ply === 0 && !side;
  const atNavEnd = line ? line.ply === line.variation.moves.length
    : side && sideLine ? side.ply >= sideLine.moves.length : ply === n;
  const firstLabel = line ? "Start of engine preview" : side ? "Back to the game" : "Start of game";
  const lastLabel = line ? "End of engine preview" : side ? "End of your line" : "End of game";

  const startLabel = resumeReview ? "Resume review" : "Start review";
  const startReview = () => {
    if (resumeReview) setOverview(false);
    else go(1);
    if (phone) window.scrollTo({ top: 0 });
  };
  const openOverview = () => {
    if (sideLine || line) go(ply);
    setPlayUntil(null);
    setOverview(true);
    if (phone) requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };
  const navFirst = () => line ? navLine("first") : go(sideLine?.from ?? 0);
  const navLast = () => line ? navLine("last") : sideLine ? pick(sideLine.id, sideLine.moves.length) : go(n);
  const flipBoard = () => onOrientation(other(orientation));
  const deepAnalysis = () => {
    setPlayUntil(null);
    onDeep(boardFen);
  };

  const view = (
    <main className="review" data-overview={overview} ref={reviewRef}>
      {phone && <SettingsPopover panelRef={settingsPanel} />}
      <div className="rv-board-slot">
        <section className="board-col rv-board" aria-label="Board">
          <div className="rv-strip-frame">
            <div className="rv-strip" ref={stripRef} role="group" aria-label="Moves" translate="no">
              <button data-ply={0} className={`rv-strip-mv ${ply === 0 && !side && !line ? "rv-strip-on" : ""}`} onClick={() => go(0)} aria-label="Start position" title="Start position" aria-current={(ply === 0 && !side && !line) || undefined}>
                <Icon name="start" />
              </button>
              {previewPlyOnGame === 0 && !previewPlyOnSide && previewStrip}
              {sideLine?.from === 0 && variationStrip}
              {game.moves.map((move, i) => (
                <Fragment key={move.ply}>
                  <StripMove move={move} classified={moves[i]} index={i}
                    selected={!side && !line && ply === i + 1} onPick={() => go(i + 1)} />
                  {previewPlyOnGame === i + 1 && !previewPlyOnSide && previewStrip}
                  {sideLine?.from === i + 1 && variationStrip}
                </Fragment>
              ))}
            </div>
          </div>
          <PlayerRow game={game} color={top} clock={clocks[top]} captures={captures[top]} active={turnAt === top} winner={winner === top} />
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
              label={line ? `${line.title}, ${boardMove ? `after ${moveName(boardMove)}` : "starting position"}` : sideMove ? `Your line, after ${moveName(sideMove)}` : `Game position after ${gm ? moveName(gm) : "the start"}`}
              dimPieces={!!hover}
            />
          </div>
          <PlayerRow game={game} color={orientation} clock={clocks[orientation]} captures={captures[orientation]} active={turnAt === orientation} winner={winner === orientation} />

        </section>
      </div>

      <aside className="desk rv-desk" aria-label={overview ? "Game overview and stats" : "Move analysis"}
        ref={coachingPane} tabIndex={phone && !overview ? 0 : undefined}>
        {overview && (
          <div className="rv-mobile-start">
            {running ? (
              <div className="rv-start-progress" role="progressbar" aria-label="Game review progress"
                aria-valuenow={reviewPercent} aria-valuetext={reviewStatusText}>
                <span className="rv-start-progress-fill" style={{ width: `${reviewPercent}%` }} />
                <span>{verifying ? "Checking key moments" : "Reviewing game"}</span>
                <span>{reviewPercent}%</span>
              </div>
            ) : (
              <button type="button" className="btn btn-primary" disabled={!n} onClick={startReview}>
                <Icon name="play" /> {startLabel}
              </button>
            )}
          </div>
        )}
        {!overview && (
          <div className="rv-toolbar">
            <button type="button" className="step-btn rv-icon rv-desktop-control" aria-label="Game overview" title="Game overview" onClick={openOverview}>
              <Icon name="overview" />
            </button>
            <button type="button" className="step-btn rv-icon rv-toolbar-return" disabled={!line && !side}
              onClick={() => go(sideLine?.from ?? ply)} aria-label="Return to main line" title="Return to main line">
              <Icon name="return" />
            </button>
            <div className="rv-nav" role="group" aria-label={line ? "Move through the engine preview" : side ? "Move through your line" : "Move through the game"}>
              <button className="step-btn rv-icon rv-desktop-control" onClick={navFirst} disabled={atNavStart} aria-label={firstLabel} title={firstLabel}>
                <Icon name="first" />
              </button>
              <button className="step-btn rv-icon" onClick={() => line ? navLine("prev") : step(-1)} disabled={atNavStart} aria-label="Previous move" title="Previous move">
                <Icon name="previous" />
              </button>
              <button type="button" className="step-btn rv-icon rv-icon-primary" onClick={() => setPlayUntil(playUntil === null ? nextKeyMoment?.move.ply ?? n : null)}
                disabled={playUntil === null && (!!side || !!line || r.status !== "done" || ply >= n)} aria-label={playLabel} title={playLabel}>
                <Icon name={playUntil === null ? "play" : "pause"} />
              </button>
              <button className="step-btn rv-icon" onClick={() => line ? navLine("next") : step(1)} disabled={atNavEnd} aria-label="Next move" title="Next move">
                <Icon name="next" />
              </button>
              <button className="step-btn rv-icon rv-desktop-control" onClick={navLast} disabled={atNavEnd} aria-label={lastLabel} title={lastLabel}>
                <Icon name="last" />
              </button>
            </div>
            <button type="button" className="step-btn rv-icon rv-desktop-control" aria-label="Flip board" title="Flip board" onClick={flipBoard}>
              <Icon name="flip" />
            </button>
            <button type="button" className="step-btn rv-icon rv-desktop-control" aria-label="Deep analysis" title="Deep analysis" onClick={deepAnalysis}>
              <Icon name="analysis" />
            </button>
            <details className="rv-mobile-options" ref={mobileOptions} onKeyDown={(e) => {
              if (e.key !== "Escape" || !e.currentTarget.open) return;
              e.preventDefault();
              e.currentTarget.querySelector("summary")?.focus({ preventScroll: true });
              e.currentTarget.open = false;
            }}>
              <summary className="step-btn rv-icon" aria-label="Board options" title="Board options"><Icon name="more" /></summary>
              <div className="rv-mobile-options-menu">
                {([
                  { label: "Game overview", icon: "overview", action: openOverview },
                  { label: firstLabel, icon: "first", action: navFirst, disabled: atNavStart },
                  { label: lastLabel, icon: "last", action: navLast, disabled: atNavEnd },
                  { label: "Flip board", icon: "flip", action: flipBoard },
                  { label: "Deep analysis", icon: "analysis", action: deepAnalysis },
                  { label: "Settings", icon: "settings" },
                  { label: "Home", icon: "home", action: () => { setPlayUntil(null); onHome(); } },
                ] satisfies { label: string; icon: "overview" | "first" | "last" | "flip" | "analysis" | "settings" | "home"; action?: () => void; disabled?: boolean }[]).map(({ label, icon, action, disabled }) => (
                  <button type="button" key={icon} disabled={disabled} onClick={() => {
                    const options = mobileOptions.current;
                    const trigger = options?.querySelector("summary");
                    if (options) {
                      trigger?.focus({ preventScroll: true });
                      options.open = false;
                    }
                    if (icon === "settings" && trigger) openSettings(settingsPanel.current, trigger, true);
                    else action?.();
                  }}>
                    <Icon name={icon} /> {label}
                  </button>
                ))}
              </div>
            </details>
          </div>
        )}

        {!overview && finalPosition && outcome && (
          <p className="rv-end-result">
            <span className="rv-end-result-icon" aria-hidden="true">
              {outcome.kind === "draw" ? <DrawMark /> : <OutcomeMark kind={outcome.reason ?? "winner"} compact={!outcome.reason} neutral={!!outcome.reason} />}
            </span>
            <span>{outcome.kind === "draw" ? <strong>Draw</strong> : <><strong>{winnerName} wins</strong>{winReason}</>}</span>
          </p>
        )}

        {/* No card at the start position: there's no move to explain yet. */}
        {!overview && shownMove && (
          <section className={`rv-card ${shown ? `rv-card-${shown.cls}` : ""}`} aria-live="polite" style={shown ? { ["--cls" as string]: CLASS_INFO[shown.cls].color } : undefined}>
            <SmoothHeight className="rv-card-body" keepHeight={reasoning?.status === "pending"}>
              {!shown || !story ? (
                <>
                  <p className="eyebrow">
                    {moveName(shownMove)}
                  </p>
                  <p className="rv-headline muted">{line && !previewBranch ? "Analysis is unavailable for this preview." : line ? "Stockfish is analysing the preview move…" : sideMove ? "Stockfish is analysing your move…" : "The engine hasn\u2019t reached this move yet…"}</p>
                </>
              ) : (
                <>
                  <div className="rv-card-head">
                    <span aria-hidden="true"><ClassIcon cls={shown.cls} size={24} /></span>
                    <h3 className="rv-cls">{CLASS_INFO[shown.cls].label}</h3>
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
                  <p className="rv-sub rv-overview-status" title={overviewDetails}>
                    {overviewDetails}
                  </p>
                </div>
                <div className="rv-overview-actions">
                  <button type="button" className="step-btn rv-icon rv-desktop-control" aria-label="Flip board" title="Flip board" onClick={flipBoard}>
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
                  {r.status === "done"
                    ? <ShareReview game={game} moves={moves} positions={r.positions} accuracy={r.accuracy} as={orientation} depth={depthNow} opening={opening} />
                    : <span className="rv-icon rv-share-placeholder" aria-hidden="true" />}
                  {running ? (
                    <span className="rv-icon rv-desktop-control rv-start-progress-compact" role="progressbar"
                      aria-label="Game review progress" aria-valuenow={reviewPercent} aria-valuetext={reviewStatusText} title={reviewStatusText}>
                      {reviewPercent}%
                    </span>
                  ) : (
                    <button type="button" className="step-btn rv-icon rv-icon-primary rv-desktop-control" disabled={!n} aria-label={startLabel} title={startLabel} onClick={startReview}>
                      <Icon name="play" />
                    </button>
                  )}
                </div>
              </div>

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

        <div className="rv-engine-details">
          <EvalGraph positions={r.positions} moves={moves} ply={ply} onPly={go} />
          {!overview && (
            <EngineLines
              fen={boardFen}
              lines={shownLines}
              depth={linesDepth}
              searching={linesSearching}
              onPlay={(pv, upto) => playLine("Engine line", boardFen, pv, shownLines.find((l) => l.pv === pv)?.eval ?? { kind: "cp", cp: 0 }, upto)}
              onHover={setHover}
            />
          )}
        </div>

        {overview && openingStory && <OpeningCard story={openingStory} masters={r.review.masters} onGo={go} onHover={setHover} />}

      </aside>
    </main>
  );
  // Line previews (hover a move in an explanation) use the board's orientation.
  return <PeekOrientation.Provider value={orientation}>{view}</PeekOrientation.Provider>;
}
