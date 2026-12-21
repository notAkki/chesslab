"use client";

import { useId, useRef, useSyncExternalStore, type RefObject } from "react";
import { currentPalette, currentTheme, DEFAULT_PALETTE, DEFAULT_THEME, setPalette, setTheme, subscribeTheme } from "@/lib/theme";
import { moveSoundsEnabled, setMoveSounds, subscribeMoveSounds } from "@/lib/chess/sound";
import { Icon } from "./Icon";

const PALETTES = { sage: "Sage", walnut: "Walnut", slate: "Slate" } as const;

export function openSettings(popover: HTMLDivElement | null, anchor: HTMLElement, above = false) {
  if (!popover) return;
  if (popover.matches(":popover-open")) {
    popover.hidePopover();
    return;
  }
  const rect = anchor.getBoundingClientRect();
  const gap = 8;
  const horizontal = window.innerWidth - rect.right;
  popover.style.insetInlineEnd = `${Math.max(gap, horizontal)}px`;
  popover.style.top = above ? "auto" : `${rect.bottom + gap}px`;
  popover.style.bottom = above ? `${window.innerHeight - rect.top + gap}px` : "auto";
  popover.style.maxHeight = `${Math.max(0, (above ? rect.top : window.innerHeight - rect.bottom) - 2 * gap)}px`;
  popover.showPopover({ source: anchor });
}

export function SettingsPopover({ panelRef }: { panelRef: RefObject<HTMLDivElement | null> }) {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => DEFAULT_THEME);
  const palette = useSyncExternalStore(subscribeTheme, currentPalette, () => DEFAULT_PALETTE);
  const sounds = useSyncExternalStore(subscribeMoveSounds, moveSoundsEnabled, () => false);
  const paletteGroup = useId();
  const modeGroup = useId();

  return (
    <div ref={panelRef} popover="auto" className="settings-popover" role="dialog" aria-label="Settings">
      <fieldset>
        <legend>Color theme</legend>
        <div className="settings-choices settings-palettes">
          {(Object.keys(PALETTES) as (keyof typeof PALETTES)[]).map((option) => (
            <label key={option}>
              <input className="sr-only" type="radio" name={paletteGroup} checked={palette === option} onChange={() => setPalette(option)} />
              <span className="settings-swatch" data-palette={option} aria-hidden="true" />
              {PALETTES[option]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Mode</legend>
        <div className="settings-choices settings-modes">
          {(["light", "dark"] as const).map((option) => (
            <label key={option}>
              <input className="sr-only" type="radio" name={modeGroup} checked={theme === option} onChange={() => setTheme(option)} />
              {option === "light" ? "Light" : "Dark"}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" className="settings-sound" role="switch" aria-checked={sounds} onClick={() => setMoveSounds(!sounds)}>
        Move sounds
        <span className="settings-switch" aria-hidden="true" />
      </button>
    </div>
  );
}

export function Settings() {
  const panel = useRef<HTMLDivElement>(null);
  return (
    <>
      <button type="button" className="settings-toggle" onClick={(event) => openSettings(panel.current, event.currentTarget)}
        aria-label="Settings" aria-haspopup="dialog" title="Settings">
        <Icon name="settings" />
      </button>
      <SettingsPopover panelRef={panel} />
    </>
  );
}
