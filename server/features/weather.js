// The weather outside the windows, for every place the office can be in (web/places/index.js):
// invented unless the real one is asked for.
//
//   HOTDESK_WEATHER unset   invented here, per place, from the date and the hour there and from
//                          that place's climate. Nothing calls out.
//   HOTDESK_WEATHER=1       the current conditions at every listed place from Open-Meteo (no key,
//                          no account), one request per place every 15 minutes.
//   HOTDESK_WEATHER=0       no weather: the page gets `weather: null` and `weathers: null`.
//
// Either way the page gets
//
//   weathers: { <place id>: { kind: "clear" | "cloudy" | "rain" | "snow" | "fog", intensity: 0..1, temp: °C } }
//   weather:  the same for the first place listed, which is all an older page reads
//
// with `invented: true` when it is made up, so that the page can keep from showing an invented
// temperature as a fact. A place nothing is known of (the service did not answer) has null.
//
// A real request carries one place's coordinates to two decimals and nothing else.
// HOTDESK_WEATHER_URL names another address to ask (a stand-in for tests, another service that
// answers in the same shape); the coordinates and what is asked for are added to it as its
// query, exactly as they are to Open-Meteo's. With `--demo`, `1` and no such address nothing is
// fetched either: the demo then runs through every kind of weather, one step every 40 s, the
// same in every place.
//
// The places are read once, when the server starts. `--watch-path=server` does not see `web/`,
// so a change to a place's `facts.js` (its zone, its coordinates, its climate) only shows after
// the server has been restarted.
import { PLACES } from "../../web/places/index.js";

const SERVICE = "https://api.open-meteo.com/v1/forecast";
const ASKED = "temperature_2m,weather_code,cloud_cover";
const EVERY = 15 * 60_000;
const STALE = 60 * 60_000; // after an hour of failed tries the last answer is no longer "now"

const clamp = (n) => Math.min(1, Math.max(0, n));

/** The address that says what the weather is at a place. Throws for a place that does not say where it is. */
export function request(place, service = SERVICE) {
  if (!Number.isFinite(place?.latitude) || !Number.isFinite(place?.longitude)) throw new Error("the place has no coordinates");
  return `${service}${service.includes("?") ? "&" : "?"}latitude=${place.latitude.toFixed(2)}&longitude=${place.longitude.toFixed(2)}&current=${ASKED}`;
}

// WMO weather interpretation codes, as Open-Meteo reports them -> [kind, intensity].
const CODES = {
  0: ["clear", 0], 1: ["clear", 0.2], 2: ["cloudy", 0.5], 3: ["cloudy", 1],
  45: ["fog", 0.7], 48: ["fog", 1],
  51: ["rain", 0.15], 53: ["rain", 0.3], 55: ["rain", 0.45], 56: ["rain", 0.2], 57: ["rain", 0.45], // drizzle
  61: ["rain", 0.35], 63: ["rain", 0.65], 65: ["rain", 1], 66: ["rain", 0.35], 67: ["rain", 1],
  71: ["snow", 0.35], 73: ["snow", 0.65], 75: ["snow", 1], 77: ["snow", 0.3],
  80: ["rain", 0.4], 81: ["rain", 0.7], 82: ["rain", 1], // showers
  85: ["snow", 0.5], 86: ["snow", 1],
  95: ["rain", 1], 96: ["rain", 1], 99: ["rain", 1], // thunderstorms
};

/** Open-Meteo's answer as what the office shows; null when it is not such an answer. */
export function conditions(body) {
  const now = body?.current;
  const found = CODES[now?.weather_code];
  if (!found || typeof now.temperature_2m !== "number") return null;
  let [kind, intensity] = found;
  // For a dry sky the cloud cover says more than the code's three steps.
  if ((kind === "clear" || kind === "cloudy") && typeof now.cloud_cover === "number") intensity = clamp(now.cloud_cover / 100);
  return { kind, intensity: Math.round(clamp(intensity) * 100) / 100, temp: Math.round(now.temperature_2m * 10) / 10 };
}

// --- invented weather ----------------------------------------------------------------------------
//
// Made up from the date and the hour at the place and nothing else, so every browser and every
// restart of the server see the same sky there. It is worked out from three slow waves (a
// pressure system that takes a day or two to pass, clouds that come and go over hours, showers),
// read once per spell: a day is cut into spells of 60 to 120 minutes and the weather holds for
// a spell. What makes it this place's weather is its `climate` (in the place's `facts.js`):
// twelve numbers, January first, for each of
//
//   mean      °C over day and night
//   swing     °C from the mean to the afternoon's high (cloud flattens it)
//   cloud     how much of the sky is covered on an ordinary day, 0 to 1
//   wet       rain or snow falls when the wave is above this: 0.7 is about one hour in ten, 0.9 hardly ever
//   showers   0 steady rain, 1 short heavy showers late in the day
//   fog       how many calm mornings start in fog, 0 to 1
//   lingers   1 where some foggy days of that month never clear, 0 where fog is gone by late morning (may be left out)
//
// and `dice`, a whole number that gives the place a run of weather of its own: two places with
// the same number have the same lows and showers at the same hour of their own clocks. Left out,
// it is worked out from the place's id. A day between two months gets a share of both. A place
// without a climate gets a temperate one.
const LINES = ["mean", "swing", "cloud", "wet", "showers", "fog"];
const TEMPERATE = { // somewhere mild in the middle latitudes of the north
  mean: [3, 4, 7, 10, 14, 17, 19, 19, 16, 11, 7, 4],
  swing: [3, 3.5, 4.5, 5, 5.5, 5.5, 5.5, 5.5, 5, 4, 3, 3],
  cloud: [0.7, 0.66, 0.62, 0.58, 0.55, 0.52, 0.5, 0.5, 0.54, 0.6, 0.68, 0.72],
  wet: [0.71, 0.71, 0.72, 0.73, 0.73, 0.73, 0.74, 0.74, 0.73, 0.72, 0.71, 0.71],
  showers: [0.1, 0.1, 0.2, 0.4, 0.6, 0.8, 0.9, 0.9, 0.5, 0.3, 0.1, 0.1],
  fog: [0.2, 0.15, 0.06, 0.02, 0, 0, 0, 0.02, 0.1, 0.2, 0.25, 0.22],
};
const NEVER = new Array(12).fill(0);
const twelve = (line) => Array.isArray(line) && line.length === 12 && line.every(Number.isFinite);

/** A number from 0 to 1 that depends on these whole numbers and nothing else. */
function rand(...ints) {
  let h = 0x9e3779b9;
  for (const n of ints) {
    h = Math.imul(h ^ (n | 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}
/** A wave over the hours `t` that takes about `period` hours from one value to the next. */
function wave(t, period, salt) {
  const k = Math.floor(t / period), f = t / period - k;
  const a = rand(k, salt), b = rand(k + 1, salt);
  return a + (b - a) * f * f * (3 - 2 * f);
}

const climates = new WeakMap(); // place -> its climate, checked once
/** A place's climate as the weather is made from it: its own where that is sound, else the temperate one. */
function climateOf(place) {
  let climate = climates.get(place);
  if (climate) return climate;
  const given = place.climate, sound = Boolean(given) && LINES.every((line) => twelve(given[line]));
  if (given && !sound) console.error(`weather: the climate of ${place.id} needs twelve numbers for each of ${LINES.join(", ")}: a temperate one is used instead`);
  const lines = sound ? given : TEMPERATE;
  // The dice: every wave and every throw below is salted with a small number, and each place's
  // run of them is 16 further on than the last one's.
  let dice = given?.dice;
  if (!Number.isInteger(dice)) dice = 1 + [...String(place.id)].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)) >>> 0, 7) % 9973;
  climate = { ...lines, lingers: twelve(lines.lingers) ? lines.lingers : NEVER, salt: dice * 16 };
  climates.set(place, climate);
  return climate;
}

const clocks = new Map(); // time zone -> a clock that tells the time there
function clockOf(zone = "UTC") {
  let clock = clocks.get(zone);
  if (clock) return clock;
  const parts = { hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" };
  try {
    clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, ...parts });
  } catch {
    console.error(`weather: "${zone}" is not a time zone: UTC is used instead`);
    clock = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...parts });
  }
  clocks.set(zone, clock);
  return clock;
}
/** The date and time of day in a time zone: the day as a count of days, the minute of that day. */
function there(date, zone) {
  const p = Object.fromEntries(clockOf(zone).formatToParts(date).map((part) => [part.type, Number(part.value)]));
  return { day: Math.round(Date.UTC(p.year, p.month - 1, p.day) / 86_400_000), month: p.month - 1, date: p.day, minute: p.hour * 60 + p.minute };
}
/** The spell of the day that `minute` falls into, as [first minute, minute after the last]. */
function spell(day, minute, salt) {
  for (let from = 0, k = 0; ; k++) {
    let to = from + 60 + 30 * Math.floor(rand(day, k, 7 + salt) * 3); // 60, 90 or 120 minutes
    if (to > 1440 - 60) to = 1440 - from > 120 ? from + 60 : 1440; // the last one ends at midnight, and none is a stub
    if (minute < to) return [from, to];
    from = to;
  }
}

/** The made-up weather at `date` in a place (one of PLACES; the first, if none is given): `{ kind, intensity, temp, invented: true }`. */
export function invented(date = new Date(), place = PLACES[0]) {
  const climate = climateOf(place), salt = climate.salt;
  const { day, month, date: dayOfMonth, minute } = there(date, place.zone);
  const [from, to] = spell(day, minute, salt);
  const hour = (from + to) / 120; // the middle of the spell, in hours of the day
  const t = day * 24 + hour;

  // Between the middle of this month and the middle of the nearer neighbour.
  const lean = (dayOfMonth - 15.5) / 30, other = (month + (lean < 0 ? 11 : 1)) % 12;
  const of = (what) => climate[what][month] + (climate[what][other] - climate[what][month]) * Math.abs(lean);

  const low = 1 - wave(t + 11, 38, 1 + salt); // 1: a low is overhead, 0: high pressure
  const cover = clamp(of("cloud") + (low - 0.5) * 1.2 + (wave(t, 5, 2 + salt) - 0.5) * 0.5);
  const showers = of("showers");
  const lateDay = Math.max(0, Math.cos(((hour - 17) / 24) * 2 * Math.PI)); // thunder comes late in the day
  // Steady rain follows the low; showers follow a quicker wave of their own.
  const falling = low * (0.62 - 0.26 * showers) + wave(t + 1, 3.2 - 1.2 * showers, 3 + salt) * (0.38 + 0.26 * showers) + showers * 0.1 * (lateDay - 0.3);
  const wet = Math.max(0, (falling - of("wet")) / (1 - of("wet")));

  // Colder under a winter high and warmer under a summer one; cloud flattens the day's swing.
  const summer = clamp((of("mean") - 2) / 15);
  let temp = of("mean") + (wave(t, 60, 4 + salt) - 0.5) * 9 + (0.5 - low) * (summer * 9 - 4)
    + of("swing") * (1 - 0.6 * cover) * Math.cos(((hour - 15) / 24) * 2 * Math.PI);

  let kind, intensity;
  if (wet > 0) {
    intensity = clamp(0.15 + wet * (1.5 + showers));
    temp -= intensity * (0.5 + 1.5 * summer);
    kind = temp <= 1 ? "snow" : "rain";
  } else {
    // Fog on a calm morning, gone by late morning; where it lingers, some days never clear.
    const calm = low < 0.5, foggy = rand(day, 5 + salt) < of("fog") * 1.6;
    const lasts = climate.lingers[month] ? 10.5 + 5 * rand(day, 6 + salt) ** 2 : 9 + 2 * rand(day, 6 + salt);
    if (calm && foggy && hour >= 3.5 && hour < lasts) {
      kind = "fog";
      intensity = clamp(0.45 + 0.55 * rand(day, 8 + salt) * Math.min(1, (lasts - hour) / 2.5));
      temp = Math.min(temp, of("mean") + 1);
    } else {
      kind = cover < 0.4 ? "clear" : "cloudy";
      intensity = cover;
    }
  }
  return { kind, intensity: Math.round(intensity * 20) / 20, temp: Math.round(temp), invented: true };
}

// An afternoon's worth of weather for the demo, one step every 40 s.
const MADE_UP = [
  { kind: "clear", intensity: 0.1, temp: 4.5 }, { kind: "cloudy", intensity: 0.6, temp: 3.8 }, { kind: "rain", intensity: 0.35, temp: 3.1 },
  { kind: "rain", intensity: 0.9, temp: 2.4 }, { kind: "snow", intensity: 0.5, temp: -0.5 }, { kind: "snow", intensity: 1, temp: -1.2 },
  { kind: "fog", intensity: 0.8, temp: 0.3 }, { kind: "cloudy", intensity: 1, temp: 1.9 },
].map((step) => ({ ...step, invented: true }));

export default function install(ctx) {
  /** For every place, what `of` says of it. */
  const everywhere = (of) => Object.fromEntries(PLACES.map((place) => [place.id, of(place)]));
  const mode = process.env.HOTDESK_WEATHER;
  let weathers = mode === "0" ? null : everywhere(() => null);
  ctx.extra("weather", () => weathers?.[PLACES[0]?.id] ?? null);
  ctx.extra("weathers", () => weathers);
  if (mode === "0") return;

  const set = (next) => {
    if (JSON.stringify(next) === JSON.stringify(weathers)) return;
    weathers = next;
    ctx.changed();
  };

  if (mode !== "1") {
    // Looked at every 20 s rather than timed to the spell's end: the Mac may have slept through it.
    const look = () => { const now = new Date(); set(everywhere((place) => invented(now, place))); };
    look();
    setInterval(look, 20_000).unref();
    return;
  }

  const url = process.env.HOTDESK_WEATHER_URL || null;
  if (ctx.DEMO && !url) {
    let step = 0;
    set(everywhere(() => MADE_UP[0]));
    setInterval(() => { step++; set(everywhere(() => MADE_UP[step % MADE_UP.length])); }, 40_000).unref();
    return;
  }

  // The real service, asked about each place by itself: one that fails says nothing of the others.
  const lastGood = new Map(); // place id -> when it last answered
  async function look(place, where) {
    try {
      const res = await fetch(where, { signal: AbortSignal.timeout(10_000), headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(`the service answered ${res.status}`);
      const found = conditions(await res.json());
      if (!found) throw new Error("the answer had no current conditions");
      lastGood.set(place.id, Date.now());
      set({ ...weathers, [place.id]: found });
    } catch (err) {
      console.error(`weather: ${place.id}: ${err.message}`);
      if (Date.now() - (lastGood.get(place.id) ?? 0) > STALE) set({ ...weathers, [place.id]: null });
    }
  }
  for (const place of PLACES) {
    let where;
    try {
      where = request(place, url ?? SERVICE);
    } catch (err) {
      console.error(`weather: ${place.id}: ${err.message}`); // said once: it is never asked about
      continue;
    }
    look(place, where);
    setInterval(() => look(place, where), EVERY).unref();
  }
}
