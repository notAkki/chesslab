import { describe, expect, it } from "vitest";
import { BOARD_PALETTE_KEY, DEFAULT_THEME, THEME_BG, THEME_KEY, THEME_SCRIPT } from "./theme";
import { FAQ } from "./faq";
import { SITE_DESCRIPTION } from "./brand";

/** Runs the pre-paint script against a minimal stand-in for the page. */
function run(stored: string | null, throws = false, palette: string | null = null, prefersDark = false) {
  const attrs: Record<string, string> = {};
  const metas = [{ content: THEME_BG[DEFAULT_THEME] }].map((m) => ({ ...m, setAttribute: (_: string, v: string) => (m.content = v), m }));
  const localStorage = {
    getItem: (k: string) => {
      if (throws) throw new Error("blocked");
      if (k === THEME_KEY) return stored;
      return k === BOARD_PALETTE_KEY ? palette : null;
    },
  };
  const document = {
    documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
    querySelectorAll: () => metas,
  };
  const matchMedia = (query: string) => ({ matches: prefersDark && query === "(prefers-color-scheme: dark)" });
  new Function("localStorage", "document", "matchMedia", THEME_SCRIPT)(localStorage, document, matchMedia);
  return { theme: attrs["data-theme"], palette: attrs["data-board-palette"], metas: metas.map((x) => x.m.content) };
}

describe("theme script", () => {
  it("applies a stored choice and the browser bar's colour before the first paint", () => {
    expect(run("light", false, null, true)).toMatchObject({ theme: "light", metas: [THEME_BG.light] });
    expect(run("dark")).toMatchObject({ theme: "dark", metas: [THEME_BG.dark] });
  });

  it("uses the browser preference without a valid stored choice", () => {
    expect(DEFAULT_THEME).toBe("light");
    expect(run(null)).toMatchObject({ theme: "light", metas: [THEME_BG.light] });
    expect(run(null, false, null, true)).toMatchObject({ theme: "dark", metas: [THEME_BG.dark] });
    expect(run("purple", false, null, true).theme).toBe("dark");
  });

  it("never breaks the page when storage is blocked", () => {
    expect(run(null, true, null, true).theme).toBe("dark");
  });

  it("applies a valid board palette independently of the page theme", () => {
    expect(run(null, false, "walnut").palette).toBe("walnut");
    expect(run("dark", false, "toString").palette).toBeUndefined();
  });
});

describe("search metadata", () => {
  it("keeps the description short enough not to be cut off in results", () => {
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it("has a question and an answer for every FAQ entry", () => {
    expect(FAQ.length).toBeGreaterThan(3);
    for (const { q, a } of FAQ) {
      expect(q.endsWith("?")).toBe(true);
      expect(a.length).toBeGreaterThan(40);
    }
  });
});
