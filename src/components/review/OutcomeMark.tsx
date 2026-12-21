import { CLASS_INFO } from "@/lib/review/classify";

const glyphs = {
  winner: "m5 7 4 3 3-5 3 5 4-3-1.6 9H6.6L5 7Zm2 10h10v2H7z",
  checkmate: "M11 4h2v2h2v2h-2v2c2.8-2.1 6-.6 6 2 0 1.8-1 3.2-2.3 4H7.3C6 15.2 5 13.8 5 12c0-2.6 3.2-4.1 6-2V8H9V6h2V4Zm-4 13h10v3H7z",
  resignation: "M6 4h2v1c2.1-1 3.9-.5 5.5.2 1.5.6 2.8 1.2 5.5-.2v9c-2.7 1.4-4.5.7-6.2 0-1.6-.6-2.9-1-4.8 0v6H6V4Z",
  time: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm1 3v4.6l3 2-1.1 1.7L11 12.6V7h2Z",
} as const;

export function DrawMark() {
  return (
    <svg className="cls-icon" width={28} height={28} viewBox="0 0 24 24" role="img" aria-label="Draw">
      <circle cx="12" cy="12" r="11.5" fill="#626874" />
      <text x="12" y="12" dominantBaseline="central" textAnchor="middle" fill="#fff" fontFamily="system-ui, sans-serif" fontSize="16" fontWeight="700">½</text>
    </svg>
  );
}

const labels = {
  winner: "Winner",
  checkmate: "Checkmated",
  resignation: "Resigned",
  time: "Lost on time",
} as const;

export function OutcomeMark({ kind, compact = false, neutral = false }: { kind: keyof typeof glyphs; compact?: boolean; neutral?: boolean }) {
  const size = compact || neutral ? 14 : 28;
  const color = CLASS_INFO[kind === "winner" ? "best" : "blunder"].color;
  const transform = kind === "winner" ? undefined
    : `translate(12 12) ${kind === "checkmate" ? "rotate(-90) " : ""}scale(.78) translate(-12 -12)`;
  return (
    <svg className="cls-icon" width={size} height={size} viewBox={neutral ? "3 3 18 18" : compact ? "4 5 16 16" : "0 0 24 24"} role="img" aria-label={labels[kind]}>
      {!compact && !neutral && <circle cx="12" cy="12" r="11.5" fill={color} />}
      <path d={glyphs[kind]} fill={neutral ? "currentColor" : compact ? color : "#fff"} fillRule="evenodd" transform={transform} />
    </svg>
  );
}
