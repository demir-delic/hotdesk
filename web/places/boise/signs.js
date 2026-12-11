// The print that stands and hangs in Boise: the lobby's roll-up banner, the trailhead board
// where whoever has to log in signs the register, and the small notices on doors and walls,
// none of which change while Hotdesk runs; and the Eddy's sandwich board, on which the
// day's tab is chalked up again as it grows. builders.js puts up the banner and the two
// boards; the notices are the place's `decals`.
import { seeded } from "../../office/geo.js";
import { today } from "../../office/seasons.js";
import { FONT, canvasTexture as texture } from "../../office/textures.js";

const PINE = "#234b3a", CREAM = "#f6f1df", BARK = "#5a3d28", RUST = "#c2552d";
/** What is chalked up, and the sticks of chalk there are. */
const CHALKED = `"Chalkboard SE", "Chalkboard", "Marker Felt", "Comic Sans MS", ${FONT}`;
const CHALK = { white: "#f2efe4", dim: "#b9c0b4", yellow: "#f2c230", blue: "#9fd0e8", amber: "#f0a850", red: "#ff8f7d" };

/** The lobby's roll-up banner: the rules of the trail, as they apply to agents. */
export function bannerTexture() {
  return texture(512, 1200, (ctx, w, h) => {
    ctx.fillStyle = CREAM; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = PINE; ctx.fillRect(0, 0, w, 150);
    ctx.fillStyle = CREAM; ctx.font = `300 44px ${FONT}`;
    ctx.fillText("Welcome to the", 40, 68);
    ctx.font = `700 54px ${FONT}`;
    ctx.fillText("Greenbelt", 40, 126);
    ctx.fillStyle = PINE; ctx.font = `700 30px ${FONT}`;
    ctx.fillText("Trail rules for agents", 40, 226);
    ctx.fillRect(40, 240, 320, 4);
    ctx.font = `400 23px ${FONT}`;
    const rules = [
      ["Stay on your branch."],
      ["Yield to tests. Uphill", "traffic has the right of way."],
      ["Pack out what you pack in.", "That means the debug prints."],
      ["Wave at the geese. Do not", "negotiate with the geese."],
      ["Ask before you force-push.", "Then do not force-push."],
    ];
    let y = 300;
    rules.forEach((lines, i) => {
      ctx.fillStyle = RUST; ctx.font = `700 23px ${FONT}`;
      ctx.fillText(`${i + 1}.`, 40, y);
      ctx.fillStyle = "#26323d"; ctx.font = `400 23px ${FONT}`;
      for (const line of lines) { ctx.fillText(line, 76, y); y += 30; }
      y += 14;
    });
    // the picture: the foothills, the river, one cottonwood
    const top = 720;
    const sky = ctx.createLinearGradient(0, top, 0, top + 240);
    sky.addColorStop(0, "#9fd0e8"); sky.addColorStop(1, "#e6f1f2");
    ctx.fillStyle = sky; ctx.fillRect(0, top, w, h - top);
    const hill = (tone, base, peaks) => {
      ctx.fillStyle = tone; ctx.beginPath(); ctx.moveTo(0, h);
      peaks.forEach(([x, up]) => ctx.lineTo(x * w, base - up));
      ctx.lineTo(w, h); ctx.fill();
    };
    hill("#cdb07c", 930, [[0, 60], [0.2, 110], [0.42, 70], [0.55, 130], [0.68, 130], [0.82, 76], [1, 100]]);
    hill("#b3955f", 960, [[0, 30], [0.3, 70], [0.6, 36], [0.85, 64], [1, 30]]);
    ctx.fillStyle = "#3f8fb0"; ctx.fillRect(0, 960, w, 90);
    ctx.fillStyle = "#74b6cf"; ctx.fillRect(60, 986, 190, 6); ctx.fillRect(290, 1012, 160, 6);
    ctx.fillStyle = "#3f7a48"; ctx.fillRect(0, 1050, w, 150);
    ctx.fillStyle = "#4d3a28"; ctx.fillRect(384, 930, 14, 150);
    ctx.fillStyle = "#5f9a4f"; ctx.beginPath(); ctx.arc(391, 900, 74, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#6faa5c"; ctx.beginPath(); ctx.arc(360, 880, 46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = CREAM; ctx.textAlign = "center"; ctx.font = `400 19px ${FONT}`;
    ctx.fillText("powered by ♥ herdr", w / 2, 1166);
    ctx.textAlign = "left";
  });
}

/**
 * The trailhead board: the register to sign and its hours. With `closed`, a much larger note
 * across it: somebody ran into a usage limit and the trail is shut.
 */
export function trailheadTexture(closed = false) {
  return texture(420, 600, (ctx, w, h) => {
    ctx.fillStyle = "#d9c7a0"; ctx.fillRect(0, 0, w, h); // the plywood of the board
    ctx.fillStyle = BARK; ctx.fillRect(0, 0, w, 120);
    ctx.fillStyle = CREAM; ctx.textAlign = "center"; ctx.font = `900 58px ${FONT}`;
    ctx.fillText("TRAILHEAD", w / 2, 68);
    ctx.font = `600 25px ${FONT}`;
    ctx.fillText("BADGES · LOGINS · PERMITS", w / 2, 104);
    const sheet = (x, y, sw, sh, rot = 0) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = "rgba(0,0,0,0.14)";
      ctx.fillRect(3, 4, sw, sh);
      ctx.fillStyle = "#fdfdfb";
      ctx.fillRect(0, 0, sw, sh);
      ctx.fillStyle = RUST; ctx.beginPath(); ctx.arc(sw / 2, 9, 5, 0, Math.PI * 2); ctx.fill(); // the pin
      return () => ctx.restore();
    };
    ctx.textAlign = "left";
    let done = sheet(30, 146, 360, 196, -0.01);
    ctx.fillStyle = "#1c2440"; ctx.font = `700 31px ${FONT}`;
    ctx.fillText("Sign the register", 24, 54);
    ctx.fillRect(24, 62, 250, 3);
    ctx.font = `400 22px ${FONT}`;
    ctx.fillText("before you head out:", 24, 96);
    ctx.fillText("who you are, where you are", 24, 130);
    ctx.fillText("going, when you will be back.", 24, 160);
    done();
    done = sheet(30, 362, 220, 210, 0.012);
    ctx.fillStyle = "#1c2440"; ctx.font = `700 26px ${FONT}`;
    ctx.fillText("Ranger on duty", 20, 50);
    ctx.font = `700 24px ${FONT}`;
    ctx.fillText("Mon – Fri", 20, 92);
    ctx.fillText("9 – 12 · 1 – 3", 20, 126);
    ctx.fillStyle = RUST; ctx.font = `700 18px ${FONT}`;
    ctx.fillText("12 – 1 out to lunch", 20, 164);
    ctx.fillText("(on the deck)", 20, 188);
    done();
    done = sheet(266, 380, 128, 170, -0.03);
    ctx.fillStyle = "#1c2440"; ctx.font = `700 15px ${FONT}`;
    ctx.fillText("TRAIL REPORT", 12, 38);
    ctx.font = `400 13px ${FONT}`;
    ["main: clear", "staging: muddy", "legacy: washed", "out since 2019"].forEach((line, i) => ctx.fillText(line, 12, 66 + i * 22));
    done();
    if (!closed) return;
    done = sheet(22, 226, 376, 250, -0.07);
    ctx.strokeStyle = "#cf3327"; ctx.lineWidth = 8;
    ctx.strokeRect(10, 14, 356, 226);
    ctx.fillStyle = "#cf3327"; ctx.textAlign = "center";
    ctx.font = `900 46px ${FONT}`;
    ctx.fillText("TRAIL CLOSED", 188, 84);
    ctx.fillStyle = "#1c2440";
    ctx.font = `700 25px ${FONT}`;
    ctx.fillText("Usage limit reached.", 188, 128);
    ctx.font = `400 21px ${FONT}`;
    ctx.fillText("Come back when it resets,", 188, 164);
    ctx.fillText("or ask about an upgrade.", 188, 190);
    ctx.font = `italic 400 19px ${FONT}`;
    ctx.fillText("Your ranger", 188, 224);
    ctx.textAlign = "left";
    done();
  });
}

/** A face of the Eddy's sandwich board in pixels: 62 cm by 88, a pixel a millimetre. */
export const TAB = [620, 880];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const money = (usd) => `$${usd.toFixed(2)}`;
const clock = (date) => `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")} ${date.getHours() < 12 ? "am" : "pm"}`;

/**
 * The Eddy's sandwich board: the day's bill, chalked up as a café chalks up a tab. A line for
 * each of the people with what they have run up today, whoever owes most first; the total,
 * and what the sessions have cost since they began; then the two limits as how much of each
 * is used and when it starts anew. `bill` is what `office.setBill` was told
 * (web/office/live.js), null while nothing is known:
 * `{ rows: [{ name, usd, today }], usd, today, gone, usage }`.
 */
export function tabBoard(ctx, w, h, bill) {
  const [wide, high] = TAB, left = 38, right = wide - 38, rows = bill?.rows ?? [], usage = bill?.usage ?? {};
  const chalk = (px, weight = 700) => `${weight} ${px}px ${CHALKED}`;
  const text = (words, x, y, align = "left", room = undefined) => { ctx.textAlign = align; ctx.fillText(words, x, y, room); };
  const at = (date) => `${DAYS[date.getDay()]} ${clock(date)}`;
  // the limits there are word of: what each is called, how it stands, and how the day it starts over is said
  const limits = [["5-hour limit", usage.fiveHour, clock], ["7-day limit", usage.sevenDay, at], ["spend cap", usage.spend, at]].filter(([, limit]) => limit);
  ctx.save();
  ctx.scale(w / wide, h / high); // drawn in the board's own pixels, whatever size it is handed
  ctx.fillStyle = "#26302b"; ctx.fillRect(0, 0, wide, high);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const dust = seeded("the eddy's board"); // where yesterday's tab was wiped off with a sleeve
  ctx.strokeStyle = "rgba(242,239,228,0.035)"; ctx.lineWidth = 46;
  for (let k = 0; k < 9; k++) {
    const y = dust.range(60, high - 60), x = dust.range(0, wide * 0.5);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dust.range(160, 380), y + dust.range(-50, 50)); ctx.stroke();
  }

  // the head: whose board it is, a line of river under it, what it is and the day
  const day = today();
  ctx.fillStyle = CHALK.white; ctx.font = chalk(66); text("THE EDDY", wide / 2, 86, "center");
  ctx.strokeStyle = CHALK.blue; ctx.lineWidth = 4; ctx.beginPath();
  for (let x = 150; x <= wide - 150; x += 8) ctx.lineTo(x, 108 + Math.sin(x / 17) * 5);
  ctx.stroke();
  ctx.fillStyle = CHALK.yellow; ctx.font = chalk(34); text("today's tab", left, 156);
  ctx.fillStyle = CHALK.dim; ctx.font = chalk(27, 400); text(`${DAYS[day.getDay()]}, ${MONTHS[day.getMonth()]} ${day.getDate()}`, right, 154, "right");

  // Where the limits begin, from the foot of the board up; the lines have what is left above them and the total.
  const first = 754 - Math.max(0, limits.length - 1) * 84, room = (limits.length ? first - 146 : 694) - 174;
  const top = 174, lines = Math.floor(room / 55), row = Math.min(58, room / lines), size = Math.min(35, row * 0.62);
  const gone = bill?.gone > 0 ? 1 : 0; // a line for whoever has left since the morning
  const shown = rows.length + gone > lines ? rows.slice(0, lines - 1 - gone) : rows, rest = rows.slice(shown.length);
  // a line: a name, dots, what it comes to
  const line = (words, usd, k, tone) => {
    const base = top + k * row + row * 0.7, owed = usd === null ? "?" : money(usd);
    ctx.fillStyle = tone; ctx.font = chalk(size);
    text(owed, right, base, "right");
    const until = right - ctx.measureText(owed).width - 14;
    text(words, left, base, "left", 290);
    const from = left + Math.min(290, ctx.measureText(words).width) + 14;
    ctx.fillStyle = CHALK.dim;
    for (let x = from; x < until; x += 13) ctx.fillRect(x, base - 5, 4, 4);
  };
  shown.forEach((who, k) => line(who.name, who.today, k, CHALK.white));
  if (rest.length) {
    const known = rest.filter((who) => who.today !== null);
    line(`and ${rest.length} more`, known.length ? known.reduce((sum, who) => sum + who.today, 0) : null, shown.length, CHALK.dim);
  }
  if (gone) line("headed out", bill.gone, shown.length + (rest.length ? 1 : 0), CHALK.dim);
  const taken = shown.length + (rest.length ? 1 : 0) + gone;
  let foot = top + taken * row; // where what is chalked up so far ends
  if (!taken) {
    ctx.fillStyle = CHALK.white; ctx.font = chalk(40); text("Nothing on the tab yet.", wide / 2, top + 70, "center");
    ctx.fillStyle = CHALK.dim; ctx.font = chalk(29, 400); text("First round is on the house.", wide / 2, top + 118, "center");
    foot = top + 140;
  } else { // the total, under two lines drawn with the side of the chalk
    ctx.fillStyle = CHALK.white; ctx.fillRect(left, foot + 8, right - left, 3); ctx.fillRect(left, foot + 16, right - left, 3);
    ctx.fillStyle = CHALK.yellow; ctx.font = chalk(42); text("TOTAL", left, foot + 70);
    ctx.font = chalk(56); text(bill.today == null ? "?" : money(bill.today), right, foot + 74, "right");
    ctx.fillStyle = CHALK.dim; ctx.font = chalk(22, 400);
    text(rows.length ? `estimated at list price · the sessions so far: ${money(bill.usd ?? 0)}` : "estimated at list price", left, foot + 104, "left", right - left);
    foot += 116;
  }

  // the limits: how much of each is used, and when it starts over
  limits.forEach(([label, limit, when], i) => {
    const y = first + i * 84, long = right - left - 104, used = Math.max(0, limit.used), hand = seeded(`limit:${label}`);
    ctx.fillStyle = CHALK.white; ctx.font = chalk(30); text(label, left, y);
    const said = [limit.usd != null && limit.limit != null ? `${money(limit.usd)} of ${money(limit.limit)}` : null, limit.resets ? `starts over ${when(new Date(limit.resets))}` : null].filter(Boolean).join(" · ");
    if (said) { ctx.fillStyle = CHALK.dim; ctx.font = chalk(24, 400); text(said, right, y, "right", right - left - 190); }
    ctx.strokeStyle = used >= 0.9 ? CHALK.red : used >= 0.75 ? CHALK.amber : CHALK.blue; ctx.lineWidth = 5; // scribbled in as far as it is used,
    ctx.beginPath();
    for (let s = 4; s < long * Math.min(1, used) - 2; s += 8) { ctx.moveTo(left + s + 8, y + 15 + hand.range(0, 2)); ctx.lineTo(left + s - 6, y + 43 - hand.range(0, 2)); }
    ctx.stroke();
    ctx.strokeStyle = CHALK.white; ctx.lineWidth = 3.5; ctx.strokeRect(left, y + 12, long, 34); // in a box of white
    ctx.fillStyle = used > 1 ? CHALK.red : CHALK.white; ctx.font = chalk(38); text(`${Math.round(used * 100)}%`, right, y + 43, "right");
  });

  // Where the board is left bare, somebody has drawn the goose. It has an opinion.
  const bare = (limits.length ? first - 44 : high - 74) - foot;
  if (bare >= 190) {
    const x = wide / 2 + 40, y = foot + bare / 2 + 34, s = Math.min(1.25, bare / 230);
    ctx.save();
    ctx.translate(x, y); ctx.scale(s, s);
    ctx.strokeStyle = CHALK.white; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(0, 0, 74, 40, -0.08, 0, Math.PI * 2); ctx.stroke(); // the body, and a wing folded on it
    ctx.beginPath(); ctx.moveTo(-40, -6); ctx.quadraticCurveTo(0, 26, 52, -4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-70, -12); ctx.lineTo(-96, -30); ctx.lineTo(-72, 6); ctx.stroke(); // the tail
    ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(56, -22); ctx.quadraticCurveTo(64, -70, 84, -98); ctx.stroke(); // the neck, chalked in solid
    ctx.fillStyle = CHALK.white; ctx.beginPath(); ctx.arc(90, -106, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#26302b"; ctx.beginPath(); ctx.arc(95, -110, 3.5, 0, Math.PI * 2); ctx.fill(); // an eye,
    ctx.fillRect(74, -101, 14, 7); // the strap under its chin
    ctx.fillStyle = CHALK.yellow; ctx.beginPath(); ctx.moveTo(104, -112); ctx.lineTo(132, -103); ctx.lineTo(104, -96); ctx.fill(); // the bill
    ctx.strokeStyle = CHALK.yellow; ctx.lineWidth = 5;
    for (const leg of [-14, 22]) { ctx.beginPath(); ctx.moveTo(leg, 38); ctx.lineTo(leg + 2, 70); ctx.lineTo(leg + 22, 74); ctx.moveTo(leg + 2, 70); ctx.lineTo(leg - 12, 76); ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = CHALK.white; ctx.font = chalk(26 * s); text("put it on my tab", x - 62 * s, y - 72 * s, "center", 300);
  }

  // and what the house has to say
  ctx.fillStyle = CHALK.blue; ctx.font = chalk(25, 400); text("The tab starts over at midnight. The geese do not.", wide / 2, high - 34, "center", right - left);
  ctx.restore();
}

/**
 * The small notices stuck flat on a wall or a door: the place's `decals`. A `decal` in layout.js
 * names one as its `art`; each is drawn on a sheet of the notice's own proportions, and is told
 * what the calendar says.
 */
export const decals = {
  /** On the glass by the deck door. They do walk in. */
  geese(ctx, w, h) {
    ctx.fillStyle = "#fdfdfb"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = PINE; ctx.lineWidth = Math.max(2, h * 0.04); ctx.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
    // four lines, each kept inside the border: at one size for the whole sheet they ran off both its edges
    const room = w - h * 0.26;
    ctx.fillStyle = PINE; ctx.textAlign = "center"; ctx.font = `900 ${h * 0.17}px ${FONT}`;
    ctx.fillText("KEEP THIS", w / 2, h * 0.28, room);
    ctx.fillText("DOOR SHUT", w / 2, h * 0.47, room);
    ctx.fillStyle = "#26323d"; ctx.font = `600 ${h * 0.11}px ${FONT}`;
    ctx.fillText("The geese walk in.", w / 2, h * 0.68, room);
    ctx.font = `400 ${h * 0.095}px ${FONT}`;
    ctx.fillText("They do not walk out.", w / 2, h * 0.84, room);
  },
  /** In the Rapids, chalked up by whoever won last. Nobody has seen an agent hold a bat. */
  score(ctx, w, h) {
    ctx.fillStyle = "#27332d"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = BARK; ctx.lineWidth = h * 0.07; ctx.strokeRect(h * 0.035, h * 0.035, w - h * 0.07, h * 0.93);
    ctx.fillStyle = "#f4f1e6"; ctx.textAlign = "center"; ctx.font = `700 ${h * 0.13}px ${FONT}`;
    ctx.fillText("TABLE TENNIS", w / 2, h * 0.24);
    ctx.fillRect(w * 0.14, h * 0.29, w * 0.72, h * 0.012);
    ctx.font = `600 ${h * 0.15}px ${FONT}`; ctx.textAlign = "left";
    ctx.fillText("HUMANS", w * 0.12, h * 0.5);
    ctx.fillText("AGENTS", w * 0.12, h * 0.7);
    ctx.textAlign = "right"; ctx.font = `900 ${h * 0.17}px ${FONT}`;
    ctx.fillText("3", w * 0.88, h * 0.5);
    ctx.fillStyle = "#f2c230";
    ctx.fillText("11", w * 0.88, h * 0.7);
    ctx.fillStyle = "#c9cfc4"; ctx.textAlign = "center"; ctx.font = `italic 400 ${h * 0.085}px ${FONT}`;
    ctx.fillText("Rematch after the build.", w / 2, h * 0.88);
  },
  /** On the Tributary's wall, towards the team area: whose room it is, and whose people these are not. */
  tributary(ctx, w, h) {
    ctx.fillStyle = PINE; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = CREAM; ctx.lineWidth = Math.max(2, h * 0.02); ctx.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
    const room = w - h * 0.24;
    ctx.fillStyle = CREAM; ctx.textAlign = "center"; ctx.font = `900 ${h * 0.2}px ${FONT}`;
    ctx.fillText("THE TRIBUTARY", w / 2, h * 0.3, room);
    ctx.strokeStyle = "#9fd0e8"; ctx.lineWidth = Math.max(2, h * 0.024); ctx.beginPath(); // a side stream, joining
    for (let x = w * 0.2; x <= w * 0.8; x += w * 0.01) ctx.lineTo(x, h * 0.4 + Math.sin(x / (h * 0.05)) * h * 0.016);
    ctx.stroke();
    ctx.font = `600 ${h * 0.105}px ${FONT}`;
    ctx.fillText("coworking · desks by the month", w / 2, h * 0.57, room);
    ctx.fillStyle = "#f2c230"; ctx.font = `700 ${h * 0.1}px ${FONT}`;
    ctx.fillText("These are not your agents.", w / 2, h * 0.74, room);
    ctx.fillStyle = CREAM; ctx.font = `400 ${h * 0.085}px ${FONT}`;
    ctx.fillText("Please do not prompt the members.", w / 2, h * 0.87, room);
  },
  /** On its glass towards the corridor: the house rules. */
  members(ctx, w, h) {
    ctx.fillStyle = "#fdfdfb"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = PINE; ctx.fillRect(0, 0, w, h * 0.26);
    const room = w - h * 0.16;
    ctx.fillStyle = CREAM; ctx.textAlign = "center"; ctx.font = `900 ${h * 0.14}px ${FONT}`;
    ctx.fillText("THE TRIBUTARY", w / 2, h * 0.18, room);
    ctx.fillStyle = RUST; ctx.font = `700 ${h * 0.095}px ${FONT}`;
    ctx.fillText("Members only", w / 2, h * 0.4, room);
    ctx.fillStyle = "#26323d"; ctx.font = `400 ${h * 0.078}px ${FONT}`;
    ["They have their own deadlines.", "They do not take tickets.", "They cannot see your terminal.", "The coffee is next door, for all."].forEach((line, i) => ctx.fillText(line, w / 2, h * (0.54 + i * 0.115), room));
  },
  /** On the door of the server closet. */
  serverroom(ctx, w, h) {
    const s = Math.min(w, h);
    ctx.fillStyle = "#f2c230"; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = "#1b1b1a"; ctx.lineWidth = s * 0.05; ctx.strokeRect(s * 0.0375, s * 0.0375, s * 0.925, s * 0.925);
    // every line is kept inside the border: one that is too long for the plate is set narrower
    ctx.fillStyle = "#1b1b1a"; ctx.textAlign = "center"; ctx.font = `900 ${s * 0.13}px ${FONT}`;
    ctx.fillText("SERVER ROOM", s / 2, s * 0.28, s * 0.8);
    ctx.font = `600 ${s * 0.1}px ${FONT}`;
    ctx.fillText("Authorized staff", s / 2, s * 0.5, s * 0.8);
    ctx.fillText("and shells only", s / 2, s * 0.63, s * 0.8);
    ctx.font = `400 ${s * 0.075}px ${FONT}`;
    ctx.fillText("Not a break room. We checked.", s / 2, s * 0.84, s * 0.8);
  },
};
