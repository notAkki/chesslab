import Image from "next/image";
import { other, type Color, type PieceSymbol } from "@/lib/chess/types";
import type { ParsedGame } from "@/lib/review/pgn";
import { OutcomeMark } from "./OutcomeMark";

const capturedOrder = ["p", "n", "b", "r", "q"] as const;
const pieceNames = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen" };

function clockText(seconds: number) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const secs = String(total % 60).padStart(2, "0");
  if (minutes >= 60) return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${secs}`;
  if (seconds < 10) return `0:${secs}.${Math.floor(seconds * 10 + 1e-8) % 10}`;
  return `${minutes}:${secs}`;
}

export function PlayerRow({ game, color, clock, captures, active, winner }: {
  game: ParsedGame;
  color: Color;
  clock: number | undefined;
  captures: PieceSymbol[];
  active: boolean;
  winner: boolean;
}) {
  const name = color === "w" ? game.white : game.black;
  const elo = color === "w" ? game.whiteElo : game.blackElo;
  const pieces = captures.filter(piece => piece !== "k").sort((a, b) => capturedOrder.indexOf(a) - capturedOrder.indexOf(b));
  const clockLabel = clock === undefined ? "—" : clockText(clock);

  return (
    <div className={`rv-player ${active ? "rv-player-on" : ""}`}>
      <div className="rv-player-info">
        <div className="rv-player-name">
          <b title={name}>{name}</b>
          {elo && <span className="muted">({elo})</span>}
          {winner && <OutcomeMark kind="winner" compact />}
        </div>
        <span
          className="rv-captures"
          role={pieces.length ? "img" : undefined}
          aria-label={pieces.length ? `Captured: ${pieces.map(piece => pieceNames[piece]).join(", ")}` : undefined}
        >
          {pieces.map((piece, i) => (
            <span className="rv-captured-piece" key={i}>
              <Image className={color === "w" ? "rv-captured-black" : undefined} src={`/pieces/${other(color)}${piece.toUpperCase()}.svg`} alt="" width={18} height={18} unoptimized />
              {color === "w" && <Image className="rv-captured-inverted" src={`/pieces/w${piece.toUpperCase()}.svg`} alt="" width={18} height={18} unoptimized />}
            </span>
          ))}
        </span>
      </div>
      <span className="rv-clock" aria-label={clock === undefined ? `${name}: clock unavailable` : `${name}: ${clockLabel} remaining`}>
        {clockLabel}
      </span>
    </div>
  );
}
