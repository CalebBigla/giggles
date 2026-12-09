import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Reads the real palette from src/styles.css and checks that text stays readable
 * (WCAG contrast) in light AND dark mode. If a later change makes a pair too faint,
 * this fails and says which pair, in which mode.
 */
const css = readFileSync(join(import.meta.dir, "../src/styles.css"), "utf8");
const block = (selector: string) => {
  const m = css.match(new RegExp(`\\n${selector} \\{([\\s\\S]*?)\\n\\}`));
  if (!m) throw new Error(`${selector} block not found`);
  return Object.fromEntries([...m[1]!.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((x) => [x[1]!, x[2]!.trim()]));
};
const LIGHT = block(":root");
const DARK = block("\\.dark");

type RGB = [number, number, number];
function resolve(tokens: Record<string, string>, name: string, depth = 0): string {
  const v = tokens[name];
  if (!v) throw new Error(`--${name} is not defined`);
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  return ref && depth < 10 ? resolve(tokens, ref[1]!, depth + 1) : v;
}
function oklchToRgb(value: string): RGB {
  const m = value.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  if (!m) throw new Error(`not an opaque oklch colour: ${value}`);
  const [L, C, H] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin: RGB = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ];
  return lin.map((c) => Math.min(1, Math.max(0, c))) as RGB;
}
const luminance = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function contrast(tokens: Record<string, string>, fg: string, bg: string) {
  const [a, b] = [luminance(oklchToRgb(resolve(tokens, fg))), luminance(oklchToRgb(resolve(tokens, bg)))];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// [text, background, minimum]: 4.5 is WCAG AA for body text.
const PAIRS: [string, string, number][] = [
  ["foreground", "background", 4.5],
  ["card-foreground", "card", 4.5],
  ["popover-foreground", "popover", 4.5],
  ["muted-foreground", "background", 4.5],
  ["muted-foreground", "card", 4.5],
  ["muted-foreground", "muted", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["primary", "background", 4.5],
  ["primary", "card", 4.5],
  ["primary", "primary-soft", 4.5],
  ["accent-foreground", "accent", 4.5],
  ["secondary-foreground", "secondary", 4.5],
  ["destructive-foreground", "destructive", 4.5],
  ["success", "success-soft", 4.5],
  ["warning", "warning-soft", 4.5],
  ["destructive", "danger-soft", 4.5],
  ["info", "info-soft", 4.5],
  ["success", "card", 4.5],
  ["warning", "card", 4.5],
  ["destructive", "card", 4.5],
  ["info", "card", 4.5],
  ["sidebar-foreground", "sidebar", 4.5],
  ["sidebar-accent-foreground", "sidebar-accent", 4.5],
  ["sidebar-primary-foreground", "sidebar-primary", 4.5],
  // The bright turquoise accent always carries dark text (brief, Part C1).
  ["accent-bright-foreground", "accent-bright", 4.5],
];

describe("every token exists in both modes", () => {
  test("light and dark define the same token names", () => {
    expect(Object.keys(DARK).sort()).toEqual(Object.keys(LIGHT).filter((k) => k !== "radius").sort());
  });
});

for (const [mode, tokens] of [
  ["light", LIGHT],
  ["dark", DARK],
] as const) {
  describe(`${mode} mode text is readable`, () => {
    for (const [fg, bg, min] of PAIRS) {
      test(`${fg} on ${bg} ≥ ${min}:1`, () => {
        expect(Number(contrast(tokens, fg, bg).toFixed(2))).toBeGreaterThanOrEqual(min);
      });
    }
  });
}

describe("the brief's colours are used", () => {
  test("light primary is deep turquoise #08706C and dark primary is #3DD6C6", () => {
    expect(LIGHT["primary"]).toContain("oklch(0.493 0.083 190.4)");
    expect(DARK["primary"]).toContain("oklch(0.794 0.126 184.7)");
  });
  test("the bright turquoise accent is #2EC4B6 (light) and #3DD6C6 (dark)", () => {
    expect(LIGHT["accent-bright"]).toContain("oklch(0.742 0.121 185.4)");
    expect(DARK["accent-bright"]).toContain("oklch(0.794 0.126 184.7)");
  });
  test("no olive is left in the palette", () => {
    expect(css).not.toMatch(/olive|#4E5D2A|#A7B86E/i);
  });
  test("dark page is charcoal #141414", () => {
    expect(DARK["background"]).toContain("oklch(0.191 0 0)");
  });
});
