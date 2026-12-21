"use client";

import { useEffect, useRef } from "react";
import type { Color } from "@/lib/chess/types";
import { playMoveSound, unlockMoveSounds, type AudibleMove } from "@/lib/chess/sound";

/** Sound follows adjacent moves in either direction, including autoplay. */
export function useMoveSound(fen: string, move: AudibleMove | null | undefined, perspective: Color, active = true) {
  const previous = useRef({ fen, move });

  useEffect(() => {
    if (!active) return;
    document.addEventListener("pointerup", unlockMoveSounds, true);
    document.addEventListener("keydown", unlockMoveSounds, true);
    return () => {
      document.removeEventListener("pointerup", unlockMoveSounds, true);
      document.removeEventListener("keydown", unlockMoveSounds, true);
    };
  }, [active]);

  useEffect(() => {
    const last = previous.current;
    previous.current = { fen, move };
    if (!active || last.fen === fen) return;
    if (move?.fenBefore === last.fen) playMoveSound(move, perspective);
    else if (last.move?.fenBefore === fen) playMoveSound(last.move, perspective);
  }, [active, fen, move, perspective]);
}
