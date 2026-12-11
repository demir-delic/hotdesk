// The ways the whole office can be drawn. A style is { title, blurb, paint }, and `paint` is
// nothing but numbers and colours for painter.js, which lists every one of them (PAINT).
//
// The first is the one Hotdesk opens in: the scene in full light, with the shade and the
// glow that only a second look at the finished picture can give it. The second has no `paint`
// and is the scene drawn straight to the screen: the same office for less work. The third is a
// drawing: ink lines, louder colours, dots in the shade.
//
// A style changes how the picture looks and nothing else. Where the walls and desks are is the
// place's (web/places/), who sits where and does what is the people's (web/people/), and
// neither knows there are styles. How people are shaped is a look (web/people/looks.js), the
// colours of the page round the picture are a colour set (web/tokens/): both go with any style.
//
// To add one: an entry here. To see it: ?art=<name> in the address, or G in Hotdesk.

export const ART = {
  lit: {
    title: "Lit",
    blurb: "The office in full light: shade in the corners and under the desks, a glow round what is bright.",
    paint: { ao: 1, aoReach: 0.3, bloom: 0.8, bloomFrom: 1.7, bloomSpread: 0.4 },
  },
  plain: {
    title: "Plain",
    blurb: "The same office drawn straight to the screen, without that shade and glow: less work for the computer.",
  },
  comic: {
    title: "Comic",
    blurb: "Ink outlines, louder colours, dots in the shade.",
    paint: {
      line: 0.92, lineColor: "#16161d", lineWidth: 1.5, crease: 0.55, lineReach: 60,
      saturate: 1.35, contrast: 1.12,
      dots: 0.22, dotSize: 4.5, inkColor: "#1c1c2b",
    },
  },
};

export const ART_NAMES = Object.keys(ART);
/** How the office is drawn until someone picks another style. */
export const DEFAULT_ART = "lit";
// Not "office.art", which is what browsers remembered while "plain" was the first style and
// the office had no other light: whoever chose a style then starts again from the first.
const KEY = "hotdesk.drawn";

/** The style in use: ?art= in the address wins, then what was chosen before, then the default. */
export function currentArt() {
  const asked = new URLSearchParams(location.search).get("art");
  if (ART[asked]) return asked;
  try {
    const saved = localStorage.getItem(KEY);
    if (ART[saved]) return saved;
  } catch { /* private window */ }
  return DEFAULT_ART;
}
export function rememberArt(name) {
  try { localStorage.setItem(KEY, name); } catch { /* private window */ }
}
