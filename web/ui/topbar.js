// The top bar's own parts: the clock and the date, the time and the weather where the office
// is, the compass, the buttons for the view and the colour set, and what is said of herdr-core.
// The day's bill, the place switch and the notices are in the top bar too and have files of
// their own (roster.js, place.js, notify.js).
import { $, setText } from "./dom.js";
import { timeThere } from "./place.js";
import { COLOURS, currentColours, nextColours } from "../tokens/theme.js";

const WEATHER_WORD = { rain: "rain", snow: "snow", fog: "fog", cloudy: "cloudy", clear: "clear" };

export class TopBar {
  /** @param on `{ view(name), turn(angle, to), toast(text), remeasure() }`: what its buttons ask for */
  constructor(on) {
    this.heading = null;
    $("view-team").onclick = () => on.view("team");
    $("view-floor").onclick = () => on.view("floor");
    $("turn-left").onclick = () => on.turn(-Math.PI / 4);
    $("turn-right").onclick = () => on.turn(Math.PI / 4);
    $("compass").onclick = () => on.turn(0, 0);
    // The switch between the colour sets (web/tokens/theme.js keeps the choice).
    const colours = $("colours");
    const name = () => {
      colours.title = `Colours: ${COLOURS[currentColours()]}. Click for the next set.`;
      colours.setAttribute("aria-label", colours.title);
    };
    colours.onclick = () => {
      on.toast(`Colours: ${COLOURS[nextColours()]}`);
      name();
      on.remeasure();
    };
    name();
    // The sets have different fonts, and a font may arrive after the page: every tag changes width.
    document.fonts?.addEventListener?.("loadingdone", () => on.remeasure());
  }

  /**
   * The clock and the date. `wall` is the time of day, which may be another than the real
   * clock's (`now`), set by hand (ui/timeofday.js): then it says so.
   */
  clock(now, wall) {
    const byHand = Math.abs(wall - now) > 1000;
    const date = new Date(wall);
    setText($("clock"), date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) + (byHand ? " (test)" : ""));
    $("clock").title = byHand ? "A time of day set by hand: T is the next one, Shift+T the real time again" : "";
    setText($("date"), date.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" }));
  }

  /**
   * The weather beside the clock: `{ kind, temp, invented }`, or null for none. `test` marks an
   * override. Weather Hotdesk has made up is named, but gets no temperature: an invented
   * number would read as a fact.
   */
  weather(w, test = false) {
    const node = $("weather");
    const temp = w && !w.invented && Number.isFinite(w.temp) ? `${Math.round(w.temp)}°` : null;
    const words = w ? [temp, WEATHER_WORD[w.kind] ?? null].filter(Boolean) : [];
    node.hidden = words.length === 0;
    setText(node, words.join(" ") + (test && words.length ? " (test)" : ""));
    node.title = w?.invented && words.length ? "Made up by Hotdesk: nobody was asked what the weather really is" : "";
  }

  /**
   * The time of day where the office is (`place`), beside the clock, when the two differ. The clock, the
   * date and working hours stay the computer's: this only says why it may be dark outside.
   */
  there(now, place) {
    const node = $("there");
    const there = place?.zone ? timeThere(now, place.zone) : null;
    node.hidden = !there || there.same;
    if (node.hidden) { node.title = ""; return; }
    setText(node, `${there.text} there`);
    node.title = `The time in ${place.title}. The clock, the date and working hours are this computer's.`;
  }

  /** Points the compass needle north; `azimuth` is where the camera stands, clockwise from south. */
  compass(azimuth) {
    if (this.heading !== null && Math.abs(azimuth - this.heading) < 0.003) return;
    this.heading = azimuth;
    $("needle").style.transform = `rotate(${azimuth}rad)`;
  }

  /** What is said of herdr-core: nothing while it is up, unless these are the demo's agents. */
  core(note, demo) {
    const node = $("core");
    const down = note !== "up" && note !== "demo";
    node.hidden = !down && !demo;
    node.textContent = demo ? "Demo agents" : note === "connecting" ? "Connecting to herdr-core…" : `herdr-core ${note}`;
    node.classList.toggle("warn", down);
  }
}
