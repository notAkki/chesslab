import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, PALETTE_KEY, THEME_BG, THEME_KEY, THEME_SCRIPT } from "./theme";
import { FAQ } from "./faq";
import { SITE_DESCRIPTION } from "./brand";

/** Runs the pre-paint script against a minimal stand-in for the page. */
function run(stored: string | null, throws = false, prefersDark = false, palette: string | null = null) {
  const attrs: Record<string, string> = {};
  const metas = [{ content: String(THEME_BG[DEFAULT_THEME]) }].map((m) => ({ ...m, setAttribute: (_: string, v: string) => (m.content = v), m }));
  const localStorage = {
    getItem: (k: string) => {
      if (throws) throw new Error("blocked");
      if (k === THEME_KEY) return stored;
      if (k === PALETTE_KEY) return palette;
      return null;
    },
  };
  const document = {
    documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) },
    querySelectorAll: () => metas,
  };
  const matchMedia = (query: string) => ({ matches: prefersDark && query === "(prefers-color-scheme: dark)" });
  new Function("localStorage", "document", "matchMedia", THEME_SCRIPT)(localStorage, document, matchMedia);
  return { theme: attrs["data-theme"], palette: attrs["data-theme-palette"], metas: metas.map((x) => x.m.content) };
}

describe("theme script", () => {
  it("applies a stored choice and the browser bar's colour before the first paint", () => {
    expect(run("light", false, true)).toMatchObject({ theme: "light", metas: [THEME_BG.light] });
    expect(run("dark")).toMatchObject({ theme: "dark", metas: [THEME_BG.dark] });
  });

  it("uses the browser preference without a valid stored choice", () => {
    expect(DEFAULT_THEME).toBe("light");
    expect(run(null)).toMatchObject({ theme: "light", metas: [THEME_BG.light] });
    expect(run(null, false, true)).toMatchObject({ theme: "dark", metas: [THEME_BG.dark] });
    expect(run("purple", false, true).theme).toBe("dark");
  });

  it("never breaks the page when storage is blocked", () => {
    expect(run(null, true, true).theme).toBe("dark");
  });

  it("sets the saved palette and matching browser chrome before first paint", () => {
    expect(run(null, false, true, "walnut")).toEqual({ theme: "dark", palette: "walnut", metas: ["#15100e"] });
    expect(run("light", false, true, "slate")).toEqual({ theme: "light", palette: "slate", metas: ["#eef2f6"] });
    expect(run("light", false, false, "constructor").palette).toBe("sage");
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
