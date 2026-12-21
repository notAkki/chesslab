/**
 * Appearance preferences are kept in localStorage and set on <html> before
 * the first paint (THEME_SCRIPT, inlined in the root layout).
 */
export type Theme = "light" | "dark";

export const THEME_KEY = "wtp-theme";
/** Fallback for server rendering and browsers without a color preference. */
export const DEFAULT_THEME: Theme = "light";
/** Fired on window when the visitor switches theme. */
export const THEME_EVENT = "wtp:theme";
/** Page backgrounds, for the browser's theme-color. */
export const THEME_BG: Record<Theme, string> = { dark: "#0c110f", light: "#f2f4f1" };
export const BOARD_PALETTES = { sage: "Sage", walnut: "Walnut", slate: "Slate" } as const;
export type BoardPalette = keyof typeof BOARD_PALETTES;
export const DEFAULT_BOARD_PALETTE: BoardPalette = "sage";
export const BOARD_PALETTE_KEY = "wtp-board-palette";

/**
 * Runs before the page paints: applies a stored choice or the browser preference, and gives the browser's bar the
 * matching colour (the theme-color tags come before it in <head>). Plain ES5, no dependencies.
 */
export const THEME_SCRIPT = `(function(){
  var t,b,c=${JSON.stringify(THEME_BG)};
  try{
    t=localStorage.getItem("${THEME_KEY}");
    b=localStorage.getItem("${BOARD_PALETTE_KEY}");
  }catch(e){}
  if(t!=="light"&&t!=="dark"){
    t=typeof matchMedia==="function"&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"${DEFAULT_THEME}";
  }
  document.documentElement.setAttribute("data-theme",t);
  var m=document.querySelectorAll('meta[name="theme-color"]');
  for(var i=0;i<m.length;i++)m[i].setAttribute("content",c[t]);
  if(${JSON.stringify(Object.keys(BOARD_PALETTES))}.indexOf(b)!==-1)document.documentElement.setAttribute("data-board-palette",b);
})();`;

/** The theme in use: the visitor's choice, else the default. */
export function currentTheme(): Theme {
  const set = document.documentElement.getAttribute("data-theme");
  return set === "light" || set === "dark" ? set : DEFAULT_THEME;
}

export function setTheme(t: Theme) {
  document.documentElement.setAttribute("data-theme", t);
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute("content", THEME_BG[t]);
  saveAppearance(THEME_KEY, t);
}

export function currentBoardPalette(): BoardPalette {
  const set = document.documentElement.getAttribute("data-board-palette");
  return set && Object.hasOwn(BOARD_PALETTES, set) ? (set as BoardPalette) : DEFAULT_BOARD_PALETTE;
}

export function setBoardPalette(palette: BoardPalette) {
  document.documentElement.setAttribute("data-board-palette", palette);
  saveAppearance(BOARD_PALETTE_KEY, palette);
}

function saveAppearance(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* With storage blocked, the choice lasts for this page only. */
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

/** For useSyncExternalStore: listen for appearance changes. */
export function subscribeTheme(cb: () => void) {
  window.addEventListener(THEME_EVENT, cb);
  return () => window.removeEventListener(THEME_EVENT, cb);
}
