"use client";

import Link from "@/components/Link";
import { countUse } from "@/lib/usage";
import { useRef, useState } from "react";
import { parseFen, validateSetup } from "@/lib/chess/fen";
import type { Color, PositionSetup } from "@/lib/chess/types";
import { PgnError, parseFirstGame, type ParsedGame } from "@/lib/review/pgn";
import { GameImport } from "../review/GameImport";
import { InstallApp } from "../InstallApp";

import styles from "./Workspace.module.css";

interface Props {
  onGame: (game: ParsedGame, orientation?: Color) => void;
  onPhoto: (file: File) => void;
  onFen: (setup: PositionSetup, complete: boolean) => void;
  onHand: () => void;
}

type DropHandlers = Pick<React.DOMAttributes<HTMLElement>, "onDragOver" | "onDragLeave" | "onDrop">;

/** A board picture, a FEN, or a board set up by hand. */
function PositionInputs({ drag, onPhoto, onFen, onHand }: Pick<Props, "onPhoto" | "onFen" | "onHand"> & { drag: boolean }) {
  const [fen, setFen] = useState("");
  const [fenError, setFenError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const submitFen = () => {
    const r = parseFen(fen);
    if (!r.ok) {
      setFenError(r.issues[0].message);
      return;
    }
    setFenError(null);
    onFen(r.setup, validateSetup(r.setup).length === 0);
  };

  return (
    <>
      <div className="position-grid">
        <button className={drag ? "drop drop-on" : "drop"} onClick={() => input.current?.click()}>
          <span className="drop-icon" aria-hidden>
            <svg viewBox="0 0 24 24">
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
          </span>
          <span>
            <span className="drop-title">Board screenshot or photo</span>
            <span className="drop-sub">Drop it here or choose a file. It&apos;s read on your device.</span>
          </span>
        </button>
        <div className="position-side">
          <form
            className="dock-fen"
            onSubmit={(e) => {
              e.preventDefault();
              submitFen();
            }}
          >
            <input className="input input-code" placeholder="Paste a FEN" value={fen} onChange={(e) => setFen(e.target.value)} aria-label="FEN" spellCheck={false} />
            <button className="btn" disabled={!fen.trim()}>
              Analyse
            </button>
          </form>
          {fenError && <p className="hero-issue">{fenError}</p>}
          <div className="dock-row">
            <button className="chip" onClick={onHand}>
              Set up a board
            </button>
          </div>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPhoto(f);
        }}
      />
    </>
  );
}

function useHomeDrop({ onGame, onPhoto }: Pick<Props, "onGame" | "onPhoto">) {
  const [drag, setDrag] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  /** A dropped .pgn is reviewed; a dropped image is read as a board photo. */
  const dropFile = async (f: File) => {
    setDropError(null);
    if (f.type.startsWith("image/")) return onPhoto(f);
    if (/\.pgn$|\.txt$/i.test(f.name) || f.type.startsWith("text/")) {
      try {
        const g = parseFirstGame(await f.text());
        countUse("review", "file");
        onGame(g);
      } catch (e) {
        setDropError(e instanceof PgnError ? e.message : "That file couldn't be read as a game.");
      }
      return;
    }
    setDropError("Drop a board photo (JPEG, PNG, WebP) or a .pgn file.");
  };
  const dropHandlers: DropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(true);
    },
    onDragLeave: () => setDrag(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(false);
      const f = e.dataTransfer.files[0];
      if (f) void dropFile(f);
    },
  };

  return { drag, dropHandlers, dropError };
}

export function Home(props: Props) {
  const drop = useHomeDrop(props);

  const { onGame, onPhoto, onFen, onHand } = props;
  const { drag, dropHandlers, dropError } = drop;
  return (
    <main className={styles.workspace} {...dropHandlers}>
      <section aria-labelledby="workspace-title">
        <h1 id="workspace-title">Review a game</h1>
        <div className={`hero-box${drag ? ` ${styles.receiving}` : ""}`}>
          <GameImport onGame={onGame} compact />
          {dropError && <p className="hero-issue" role="alert">{dropError}</p>}
        </div>
      </section>

      <details className={styles.position}>
        <summary>Analyse a position</summary>
        <PositionInputs drag={drag} onPhoto={onPhoto} onFen={onFen} onHand={onHand} />
      </details>

      <nav className={styles.references} aria-label="Resources">
        <Link href="/credits">How it works and credits</Link>
        <InstallApp className="linkish" />
      </nav>
    </main>
  );
}
