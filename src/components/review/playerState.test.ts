import { describe, expect, it } from "vitest";
import { parseGame } from "@/lib/review/pgn";
import { buildVariation } from "@/lib/variation";
import { playerState } from "./playerState";

const game = parseGame(`[TimeControl "180+2"]

1. e4 {[%clk 0:03:00]} d5 {[%clk 0:02:58.5]}
2. exd5 {[%clk 0:02:57]} Qxd5 *`);

describe("review player rows", () => {
  it("uses the starting clock and each player's clock at the selected move", () => {
    expect(playerState(game, 0, []).clocks).toEqual({ w: 180, b: 180 });
    expect(playerState(game, 3, []).clocks).toEqual({ w: 177, b: 178.5 });
    expect(playerState(game, 4, []).clocks).toEqual({ w: 177, b: undefined });
  });

  it("shows captures from the preview while preserving its recorded starting clocks", () => {
    const preview = buildVariation(game.moves[2].fenAfter, ["d8d5"]);
    expect(playerState(game, 3, preview.moves)).toEqual({
      clocks: { w: 177, b: 178.5 },
      captures: { w: ["p"], b: ["p"] },
    });
    expect(playerState(game, 2, []).captures).toEqual({ w: [], b: [] });
  });

  it("uses capture metadata for en passant and leaves missing clocks blank", () => {
    const enPassant = parseGame("1. e4 a6 2. e5 d5 3. exd6 *");
    expect(playerState(enPassant, 5, [])).toEqual({
      clocks: { w: undefined, b: undefined },
      captures: { w: ["p"], b: [] },
    });
  });
});
