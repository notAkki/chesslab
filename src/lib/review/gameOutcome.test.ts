import { describe, expect, it } from "vitest";
import { gameOutcome } from "./gameOutcome";
import { parseGame } from "./pgn";

describe("game outcome", () => {
  it("recognizes checkmate from the final move", () => {
    expect(gameOutcome(parseGame("1. f3 e5 2. g4 Qh4# 0-1"))).toEqual({ kind: "win", winner: "b", reason: "checkmate" });
  });

  it("recognizes explicit resignation and time forfeiture", () => {
    expect(gameOutcome(parseGame('[Termination "Alice won by resignation"]\n\n1. e4 1-0'))).toEqual({ kind: "win", winner: "w", reason: "resignation" });
    expect(gameOutcome(parseGame('[Termination "Bob won on time"]\n\n1. e4 0-1'))).toEqual({ kind: "win", winner: "b", reason: "time" });
  });

  it("distinguishes draws, unfinished games, and wins with an unknown reason", () => {
    expect(gameOutcome(parseGame("1. e4 1/2-1/2"))).toEqual({ kind: "draw" });
    expect(gameOutcome(parseGame("1. e4 *"))).toBeNull();
    expect(gameOutcome(parseGame('[Termination "Normal"]\n\n1. e4 1-0'))).toEqual({ kind: "win", winner: "w" });
  });
});
