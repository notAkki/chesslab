/** Appearance preferences are applied before first paint by THEME_SCRIPT. */
export type Theme = "light" | "dark";

export const THEME_KEY = "wtp-theme";
export const PALETTE_KEY = "wtp-board-palette";
export const DEFAULT_THEME: Theme = "light";
export const THEME_EVENT = "wtp:theme";

/** Matches the page backgrounds in globals.css, including the browser's theme color. */
const PALETTE_BG = {
  sage: { light: "#f2f4f1", dark: "#0c110f" },
  walnut: { light: "#f6f1e9", dark: "#15100e" },
  slate: { light: "#eef2f6", dark: "#0e141c" },
} as const;
export type ThemePalette = keyof typeof PALETTE_BG;
export const DEFAULT_PALETTE: ThemePalette = "sage";
export const THEME_BG = PALETTE_BG[DEFAULT_PALETTE];

/** Plain ES5 so the first frame uses the saved palette and color scheme. */
export const THEME_SCRIPT = `(function(){
  var t,p,c=${JSON.stringify(PALETTE_BG)};
  try{
    t=localStorage.getItem("${THEME_KEY}");
    p=localStorage.getItem("${PALETTE_KEY}");
  }catch(e){}
  if(t!=="light"&&t!=="dark"){
    t=typeof matchMedia==="function"&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"${DEFAULT_THEME}";
  }
  if(!Object.prototype.hasOwnProperty.call(c,p))p="${DEFAULT_PALETTE}";
  document.documentElement.setAttribute("data-theme",t);
  document.documentElement.setAttribute("data-theme-palette",p);
  var m=document.querySelectorAll('meta[name="theme-color"]');
  for(var i=0;i<m.length;i++)m[i].setAttribute("content",c[p][t]);
})();`;

export function currentTheme(): Theme {
  const value = document.documentElement.getAttribute("data-theme");
  return value === "light" || value === "dark" ? value : DEFAULT_THEME;
}

export function currentPalette(): ThemePalette {
  const value = document.documentElement.getAttribute("data-theme-palette");
  return value && Object.hasOwn(PALETTE_BG, value) ? value as ThemePalette : DEFAULT_PALETTE;
}

export function setTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  saveAppearance(THEME_KEY, theme);
}

export function setPalette(palette: ThemePalette) {
  document.documentElement.setAttribute("data-theme-palette", palette);
  saveAppearance(PALETTE_KEY, palette);
}

function saveAppearance(key: string, value: string) {
  const background = PALETTE_BG[currentPalette()][currentTheme()];
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute("content", background);
  try {
    localStorage.setItem(key, value);
  } catch {
    /* With storage blocked, the choice lasts for this page only. */
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

export function subscribeTheme(update: () => void) {
  window.addEventListener(THEME_EVENT, update);
  return () => window.removeEventListener(THEME_EVENT, update);
}
