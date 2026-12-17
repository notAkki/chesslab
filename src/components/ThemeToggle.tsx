"use client";

import { useId, useRef, useSyncExternalStore } from "react";
import {
  BOARD_PALETTES,
  currentBoardPalette,
  currentTheme,
  DEFAULT_BOARD_PALETTE,
  DEFAULT_THEME,
  setBoardPalette,
  setTheme,
  subscribeTheme,
  type BoardPalette,
  type Theme,
} from "@/lib/theme";
import { countUse } from "@/lib/usage";

/** The page theme in use (the default on the server). */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, currentTheme, () => DEFAULT_THEME);
}

const PAGE_THEMES = { light: "Light", dark: "Dark" } as const;

export function ThemeToggle() {
  const theme = useTheme();
  const palette = useSyncExternalStore(subscribeTheme, currentBoardPalette, () => DEFAULT_BOARD_PALETTE);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  return (
    <>
      <button
        type="button"
        className="theme-toggle"
        onClick={() => dialog.current?.showModal()}
        aria-label="Appearance"
        aria-haspopup="dialog"
        title="Appearance"
      >
        <svg viewBox="0 0 24 24" aria-hidden>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 4v16a8 8 0 0 0 0-16Z" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <dialog ref={dialog} className="appearance" aria-labelledby={heading}>
        <h2 id={heading}>Appearance</h2>
        <fieldset>
          <legend>Page theme</legend>
          <div className="appearance-options">
            {(Object.keys(PAGE_THEMES) as Theme[]).map((option) => (
              <label key={option}>
                <input
                  type="radio"
                  name="page-theme"
                  checked={theme === option}
                  onChange={() => {
                    setTheme(option);
                    countUse("act", "theme");
                  }}
                />
                {PAGE_THEMES[option]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Board colours</legend>
          <div className="appearance-options">
            {(Object.keys(BOARD_PALETTES) as BoardPalette[]).map((option) => (
              <label key={option}>
                <input
                  type="radio"
                  name="board-palette"
                  checked={palette === option}
                  onChange={() => setBoardPalette(option)}
                />
                <span className="appearance-swatch" data-board-palette={option} aria-hidden />
                {BOARD_PALETTES[option]}
              </label>
            ))}
          </div>
        </fieldset>
        <form method="dialog">
          <button type="submit" className="btn btn-primary btn-sm">Done</button>
        </form>
      </dialog>
    </>
  );
}
