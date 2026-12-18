import type { Color } from "../chess/types";
import type { ParsedGame } from "./pgn";

type EndReason = "checkmate" | "resignation" | "time";

export type GameOutcome =
  | { kind: "draw" }
  | { kind: "win"; winner: Color; reason?: EndReason };

export function gameOutcome(game: ParsedGame): GameOutcome | null {
  if (game.result === "1/2-1/2") return { kind: "draw" };
  const winner = game.result === "1-0" ? "w" : game.result === "0-1" ? "b" : null;
  if (!winner) return null;

  const termination = game.headers.Termination?.trim().toLowerCase() ?? "";
  const last = game.moves.at(-1);
  if ((last?.isMate && last.color === winner) || /^(?:.* won by )?checkmate$/.test(termination)) {
    return { kind: "win", winner, reason: "checkmate" };
  }
  if (/^(?:.* won by )?resignation$/.test(termination)) return { kind: "win", winner, reason: "resignation" };
  if (/^(?:.* won on time|time forfeit|timeout)$/.test(termination)) return { kind: "win", winner, reason: "time" };
  return { kind: "win", winner };
}
