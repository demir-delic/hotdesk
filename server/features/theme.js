// The Herdr look of whoever runs it, for Hotdesk's terminal: the font, zoom and terminal colours Herdr itself
// would show, read from Herdr's own files each time it is asked (they are small, and Herdr
// applies edits to them at once, so the office should too).
//
//   GET /api/theme?scheme=light|dark   (light when absent)
//   -> { font: { family, size, zoom }, theme: { name, dark, background, foreground, cursor, selection, palette: [16 "#rrggbb"] } }
//
// `size` is in px at zoom 1, as in Herdr's settings.json; Herdr draws at size * zoom.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Herdr's built-in themes are not files: copied from herdr-app src/settings.rs (GRAPHITE, INK,
// MOSS, PAPER). The dark ones have no cursor colour of their own and use the foreground.
const PRESETS = {
  graphite: {
    background: "#17191d", foreground: "#d2d4d9", selection: "#394454",
    ansi: ["#45484f", "#dc8c95", "#a6bd91", "#d8be87", "#96b2d7", "#b5a2ce", "#8cbdc3", "#d2d4d9",
      "#818793", "#f0a5ad", "#bad5a2", "#ead2a1", "#b0cbef", "#cbb7e6", "#a4d5db", "#f0f0f2"],
  },
  ink: {
    background: "#111720", foreground: "#cdd6e4", selection: "#344861",
    ansi: ["#414b5a", "#e58c9a", "#89c5aa", "#d9be82", "#91b6ee", "#b9a0e2", "#85c4d0", "#cdd6e4",
      "#7f91a7", "#f5a5b2", "#a5dec3", "#edd39c", "#accbfa", "#d0b7f4", "#a0dce5", "#f0f5fc"],
  },
  moss: {
    background: "#151c19", foreground: "#cdd7ce", selection: "#354a40",
    ansi: ["#435248", "#df978d", "#a0c4a2", "#d4bc8b", "#99b9cd", "#bba4c8", "#8bbdb5", "#cdd7ce",
      "#82968a", "#f1afa3", "#b8dab9", "#e9d2a5", "#b1d0e2", "#d1bddc", "#a4d6ca", "#eff5ee"],
  },
  paper: {
    background: "#ffffff", foreground: "#25272c", selection: "#cfdcf5", cursor: "#25272c",
    ansi: ["#25272c", "#c62a2a", "#1a7f37", "#8f5d00", "#1f62d0", "#7a45c8", "#0f6f74", "#5f6068",
      "#7b7e87", "#d1242f", "#1f883d", "#9a6700", "#0969da", "#8250df", "#1b7c83", "#111214"],
  },
};
// What Herdr falls back to (settings.rs): the theme by appearance, JetBrains Mono 14, zoom 1.
const DEFAULT_THEME = { light: "paper", dark: "graphite" };
const DEFAULT_FONT = { family: "JetBrains Mono", size: 14, zoom: 1 };

const colour = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : null);

/** Herdr's home: $HERDR_APP_HOME, else herdr-app under $XDG_CONFIG_HOME or ~/.config (mods.rs, app_dir). */
const herdrHome = () => process.env.HERDR_APP_HOME || join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "herdr-app");

function readJson(file) {
  try {
    const value = JSON.parse(readFileSync(file, "utf8"));
    return value && typeof value === "object" ? value : null;
  } catch {
    return null; // not there, or not valid: Herdr's defaults apply
  }
}

/** A theme by name: a built-in one, or themes/<name>.json. Null when there is no usable one. */
function palette(name, home) {
  if (Object.hasOwn(PRESETS, name)) return { ...PRESETS[name], colors: {} };
  if (!/^[\w.-]+$/.test(name)) return null; // a name, not a path
  const file = readJson(join(home, "themes", `${name}.json`));
  if (!file || !Array.isArray(file.ansi) || file.ansi.length !== 16) return null;
  const ansi = file.ansi.map(colour);
  const [background, foreground, selection] = [colour(file.background), colour(file.foreground), colour(file.selection)];
  if (!background || !foreground || !selection || ansi.includes(null)) return null;
  return { background, foreground, selection, cursor: colour(file.cursor) ?? undefined, ansi, colors: file.colors && typeof file.colors === "object" ? file.colors : {} };
}

/** Whether a colour reads as light, the way Herdr decides it (settings.rs, is_light). */
function isLight(hex) {
  const ch = (at) => parseInt(hex.slice(at, at + 2), 16) / 255;
  return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5) > 0.5;
}

/** His look for one appearance; everything missing or broken falls back as it does in Herdr. */
export function look(scheme, home = herdrHome()) {
  const settings = readJson(join(home, "settings.json")) ?? {};
  // "theme" is one name for both appearances, or { light, dark }.
  const chosen = typeof settings.theme === "string" ? settings.theme : settings.theme?.[scheme];
  let name = typeof chosen === "string" && chosen ? chosen : DEFAULT_THEME[scheme];
  let p = palette(name, home);
  if (!p) {
    name = DEFAULT_THEME[scheme];
    p = palette(name, home);
  }
  // `colors` overrides single theme colours by Herdr's names: the theme file's, then settings.json's.
  const over = { ...p.colors, ...(settings.colors && typeof settings.colors === "object" ? settings.colors : {}) };
  const background = colour(over.background) ?? p.background;
  const foreground = colour(over.terminal_foreground) ?? p.foreground;
  const number = (v, low, high, fallback) => (typeof v === "number" && v >= low && v <= high ? v : fallback);
  return {
    font: {
      family: typeof settings.font === "string" && settings.font.trim() ? settings.font.trim() : DEFAULT_FONT.family,
      size: number(settings.font_size, 6, 72, DEFAULT_FONT.size),
      zoom: number(settings.zoom, 0.25, 5, DEFAULT_FONT.zoom),
    },
    theme: {
      name,
      dark: !isLight(background),
      background,
      foreground,
      cursor: colour(over.cursor) ?? p.cursor ?? foreground,
      selection: colour(over.selection) ?? p.selection,
      palette: p.ansi.map((c, i) => colour(over[`ansi${i}`]) ?? c),
    },
  };
}

export default function install(ctx) {
  ctx.route("GET /api/theme", (req, res, url) => ctx.json(res, 200, look(url.searchParams.get("scheme") === "dark" ? "dark" : "light")));
}
