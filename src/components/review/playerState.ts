import type { Color, PieceSymbol } from "@/lib/chess/types";
import type { GameMove, ParsedGame } from "@/lib/review/pgn";

export function playerState(game: ParsedGame, gamePly: number, variation: Pick<GameMove, "color" | "captured">[]) {
  const base = /^(\d+)(?:\+\d+)?$/.exec(game.headers.TimeControl ?? "");
  const initial = base ? Number(base[1]) : undefined;
  const clocks: Record<Color, number | undefined> = { w: initial, b: initial };
  const captures: Record<Color, PieceSymbol[]> = { w: [], b: [] };

  for (const move of game.moves.slice(0, gamePly)) {
    clocks[move.color] = move.clock;
    if (move.captured) captures[move.color].push(move.captured);
  }
  for (const move of variation) {
    if (move.captured) captures[move.color].push(move.captured);
  }
  return { clocks, captures };
}
