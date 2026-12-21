"use client";

import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import type { Color } from "@/lib/chess/types";
import type { ClassifiedMove, PositionAnalysis } from "@/lib/review/classify";
import { gamePgn, type ParsedGame } from "@/lib/review/pgn";
import { packReview } from "@/lib/review/share";
import { summarize } from "@/lib/review/shareCard";

type State = { kind: "making" } | { kind: "copied" | "ready" | "idle"; url: string } | { kind: "error"; message: string };
const COPY_CONFIRMATION_MS = 2500;

export function ShareReview({ game, moves, positions, accuracy, as, depth, opening }: {
  game: ParsedGame;
  moves: ClassifiedMove[];
  positions: (PositionAnalysis | null)[];
  accuracy: Record<Color, number | null> | null;
  as: Color;
  depth: number;
  opening?: string;
}) {
  const key = `${depth}:${as}:${positions.length}:${positions.at(-1)?.depth ?? 0}`;
  const [shown, setShown] = useState<{ key: string; state: State }>();
  const state = shown?.key === key ? shown.state : undefined;
  const setState = (next: State) => setShown({ key, state: next });

  useEffect(() => {
    if (state?.kind !== "copied") return;
    const timer = window.setTimeout(() => {
      setShown((current) => current?.state === state ? { ...current, state: { kind: "idle", url: state.url } } : current);
    }, COPY_CONFIRMATION_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  const share = async () => {
    try {
      let link = state && "url" in state ? state.url : undefined;
      if (!link) {
        setState({ kind: "making" });
        const body = {
          pgn: gamePgn(game), as, depth, data: await packReview(positions, depth),
          summary: summarize(game, moves, accuracy, as, opening),
        };
        const res = await fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const out = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!res.ok || !out.url) throw new Error(out.error ?? "Couldn't make the link. Try again in a minute.");
        link = out.url;
      }
      try {
        await navigator.clipboard.writeText(link);
        setState({ kind: "copied", url: link });
      } catch {
        setState({ kind: "ready", url: link });
      }
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : "Couldn't make the link." });
    }
  };

  return (
    <>
      <button type="button" className="step-btn rv-icon rv-share-button" onClick={share} disabled={state?.kind === "making"} aria-label="Copy public review link" title="Copy public review link">
        <span className="rv-share-glyph" data-visible={state?.kind !== "making" && state?.kind !== "copied"}>
          <Icon name="share" />
        </span>
        <span className="rv-share-glyph rv-share-spinner" data-visible={state?.kind === "making"}>
          <Icon name="loading" />
        </span>
        <span className="rv-share-glyph" data-visible={state?.kind === "copied"}>
          <Icon name="check" />
        </span>
      </button>
      <span className="sr-only" role="status">
        {state?.kind === "making" ? "Making link" : state?.kind === "copied" ? "Link copied" : ""}
      </span>
      {(state?.kind === "error" || state?.kind === "ready") && (
        <span className="rv-share-feedback rv-share-error small" role="status">
          {state.kind === "error" ? state.message : "Couldn’t copy the link. Try again."}
        </span>
      )}
    </>
  );
}
