// The posters on Boise's walls: the place's `posters`, each a drawing on a 300 x 400 sheet under
// the name a `poster` in layout.js gives as its `art`. Every design hangs once (the build refuses
// a second copy, and a name there is no drawing for). Jokes about working with coding agents,
// and about the place: how its name is said, potatoes, the river, the trails in the foothills.
import { FONT } from "../../office/textures.js";

/** How wide a line may be on the 300 px sheet: one that is longer is set narrower, never cut off by the frame. */
const ROOM = 276;
const centred = (ctx, lines, x, y, step) => lines.forEach((line, i) => ctx.fillText(line, x, y + i * step, ROOM));
/** A ridge line across the sheet: `peaks` are [x 0..1, height above `base`]. */
const ridge = (ctx, w, h, tone, base, peaks) => {
  ctx.fillStyle = tone; ctx.beginPath(); ctx.moveTo(0, h);
  peaks.forEach(([x, y]) => ctx.lineTo(x * w, base - y));
  ctx.lineTo(w, h); ctx.fill();
};

const posters = {
  boysee: (ctx, w, h) => { // how the name is said, which every newcomer gets wrong once
    ctx.fillStyle = "#1f4d3c"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f4efe2"; ctx.textAlign = "center"; ctx.font = `600 20px ${FONT}`;
    ctx.fillText("IT IS PRONOUNCED", w / 2, 56);
    ctx.font = `900 62px ${FONT}`;
    ctx.fillText("BOY-see", w / 2, 150);
    ctx.fillStyle = "#9fbfae"; ctx.font = `900 46px ${FONT}`;
    ctx.fillText("Boy-zee", w / 2, 236);
    ctx.strokeStyle = "#e8643c"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(52, 228); ctx.lineTo(248, 214); ctx.stroke();
    ctx.fillStyle = "#f4efe2"; ctx.font = `400 19px ${FONT}`;
    centred(ctx, ["An S, never a Z.", "The agents got it", "on the first prompt."], w / 2, 300, 26);
  },
  potato: (ctx, w, h) => { // the state's most famous export, and ours
    ctx.fillStyle = "#efe4c8"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#7a4f2a"; ctx.textAlign = "center"; ctx.font = `900 50px ${FONT}`;
    ctx.fillText("IDAHO", w / 2, 70);
    ctx.fillStyle = "#b8894f"; ctx.beginPath(); ctx.ellipse(w / 2, 172, 104, 66, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#c79a60"; ctx.beginPath(); ctx.ellipse(w / 2 - 22, 152, 62, 30, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#8a6238";
    for (const [x, y] of [[96, 160], [150, 204], [196, 150], [222, 190], [128, 126], [176, 178]]) { ctx.beginPath(); ctx.ellipse(x, y, 5, 3, 0.4, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#7a4f2a"; ctx.font = `700 19px ${FONT}`; // the second line is the longer: at 21 px it ran off both edges
    ctx.fillText("baked · mashed · fried", w / 2, 288, ROOM);
    ctx.fillStyle = "#2f5f8f";
    ctx.fillText("reviewed · squashed · merged", w / 2, 326, ROOM);
    ctx.fillStyle = "#7a4f2a"; ctx.font = `400 15px ${FONT}`;
    ctx.fillText("Famous potatoes. Also pull requests.", w / 2, 368, ROOM);
  },
  right: (ctx, w, h) => { // what every agent says first, on a tally sheet
    ctx.fillStyle = "#fbfaf5"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#d8392e"; ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = "#1c2440"; ctx.textAlign = "center"; ctx.font = `900 31px ${FONT}`;
    centred(ctx, ["“You're", "absolutely", "right!”"], w / 2, 66, 38);
    ctx.font = `400 17px ${FONT}`;
    ctx.fillText("times heard today", w / 2, 196);
    ctx.strokeStyle = "#1c2440"; ctx.lineWidth = 4; ctx.lineCap = "round";
    const tally = (x, y, n) => {
      for (let k = 0; k < Math.min(4, n); k++) { ctx.beginPath(); ctx.moveTo(x + k * 11, y); ctx.lineTo(x + k * 11, y + 40); ctx.stroke(); }
      if (n >= 5) { ctx.beginPath(); ctx.moveTo(x - 7, y + 32); ctx.lineTo(x + 40, y + 8); ctx.stroke(); }
    };
    [[38, 216, 5], [104, 216, 5], [170, 216, 5], [236, 216, 5], [38, 276, 5], [104, 276, 5], [170, 276, 3]].forEach((t) => tally(...t));
    ctx.fillStyle = "#6a7186"; ctx.font = `italic 400 15px ${FONT}`;
    ctx.fillText("Please mark each one. It is only 9:40.", w / 2, 370, ROOM);
  },
  trace: (ctx, w, h) => { // the rule of the trails, read as the rule of the repository
    ctx.fillStyle = "#5a3d28"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#f3e9c9"; ctx.lineWidth = 5; ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = "#f3e9c9"; ctx.textAlign = "center"; ctx.font = `900 46px ${FONT}`;
    centred(ctx, ["LEAVE", "NO", "TRACE"], w / 2, 92, 52);
    ctx.fillRect(60, 222, w - 120, 4);
    ctx.font = `600 19px ${FONT}`;
    ctx.fillText("Pack out what you pack in:", w / 2, 262, ROOM - 24);
    ctx.font = `400 19px ${FONT}`;
    centred(ctx, ["stale branches", "debug prints", "the TODO from March"], w / 2, 294, 27);
  },
  wild: (ctx, w, h) => { // the yellow diamond from the roadside
    ctx.fillStyle = "#dfe6e4"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#8a9199"; ctx.fillRect(w / 2 - 7, 190, 14, h);
    ctx.save(); ctx.translate(w / 2, 158); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#f2c230"; ctx.fillRect(-96, -96, 192, 192);
    ctx.strokeStyle = "#1b1b1a"; ctx.lineWidth = 6; ctx.strokeRect(-86, -86, 172, 172);
    ctx.restore();
    ctx.fillStyle = "#1b1b1a"; ctx.textAlign = "center"; ctx.font = `900 30px ${FONT}`;
    centred(ctx, ["AGENTS", "AT WORK"], w / 2, 150, 34);
    ctx.fillStyle = "#f2c230"; ctx.fillRect(w / 2 - 78, 312, 156, 54);
    ctx.strokeStyle = "#1b1b1a"; ctx.lineWidth = 4; ctx.strokeRect(w / 2 - 74, 316, 148, 46);
    ctx.fillStyle = "#1b1b1a"; ctx.font = `900 21px ${FONT}`;
    ctx.fillText("NEXT 5 FILES", w / 2, 346);
  },
  friday: (ctx, w, h) => { // the one rule, with the local reason for it
    const water = ctx.createLinearGradient(0, 0, 0, h);
    water.addColorStop(0, "#2f7f9a"); water.addColorStop(1, "#1f5f7c");
    ctx.fillStyle = water; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 3;
    for (let y = 214; y < 330; y += 22) {
      ctx.beginPath();
      for (let x = -10; x <= w + 10; x += 10) ctx.lineTo(x, y + Math.sin((x + y * 3) / 26) * 5);
      ctx.stroke();
    }
    // an inner tube, going nowhere in particular
    ctx.lineWidth = 26; ctx.strokeStyle = "#f08a3c"; ctx.beginPath(); ctx.arc(w * 0.62, 262, 44, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 5; ctx.strokeStyle = "#f6b27a"; ctx.beginPath(); ctx.arc(w * 0.62, 262, 52, 3.4, 4.6); ctx.stroke();
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "left"; ctx.font = `900 43px ${FONT}`;
    centred(ctx, ["NO", "DEPLOYS", "ON FRIDAY."], 24, 62, 46);
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText("The river is right there.", 24, 372, ROOM - 24);
  },
  trees: (ctx, w, h) => { // a travel poster for where the office stands
    const sky = ctx.createLinearGradient(0, 0, 0, 260);
    sky.addColorStop(0, "#f2a65a"); sky.addColorStop(1, "#fbe3b4");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff3d0"; ctx.beginPath(); ctx.arc(w * 0.3, 96, 34, 0, Math.PI * 2); ctx.fill();
    ridge(ctx, w, h, "#c9a36c", 230, [[0, 46], [0.18, 70], [0.36, 52], [0.5, 84], [0.58, 84], [0.72, 48], [0.88, 66], [1, 40]]); // the flat top is the mesa
    ridge(ctx, w, h, "#b08a55", 250, [[0, 20], [0.22, 44], [0.45, 22], [0.7, 46], [1, 24]]);
    ctx.fillStyle = "#3f8fb0"; ctx.fillRect(0, 262, w, 46);
    ctx.fillStyle = "#6fb2cc"; ctx.fillRect(40, 276, 120, 4); ctx.fillRect(170, 290, 96, 4);
    ctx.fillStyle = "#2f6a3f"; ctx.fillRect(0, 300, w, 100);
    for (const [x, r] of [[30, 30], [84, 38], [150, 28], [214, 40], [272, 30]]) { // cottonwoods along the bank
      ctx.fillStyle = "#4d3a28"; ctx.fillRect(x - 3, 262 - r * 0.2, 6, 60);
      ctx.fillStyle = "#e0a93a"; ctx.beginPath(); ctx.arc(x, 250 - r * 0.4, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#fff8e6"; ctx.textAlign = "center"; ctx.font = `900 56px ${FONT}`;
    ctx.fillText("BOISE", w / 2, 358);
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText("CITY OF TREES · AND OF AGENTS", w / 2, 384, ROOM);
  },
  yield: (ctx, w, h) => { // the triangle from the trailhead, with other traffic on it
    ctx.fillStyle = "#f6f1df"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#3a2c1e"; ctx.textAlign = "center"; ctx.font = `900 30px ${FONT}`;
    ctx.fillText("TRAIL ETIQUETTE", w / 2, 50, ROOM);
    ctx.fillStyle = "#f2c230"; ctx.beginPath(); ctx.moveTo(w / 2, 86); ctx.lineTo(w - 44, 286); ctx.lineTo(44, 286); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#3a2c1e"; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = "#3a2c1e"; ctx.font = `900 24px ${FONT}`;
    ctx.fillText("YIELD", w / 2, 196);
    ctx.fillText("TO", w / 2, 224);
    ctx.font = `900 19px ${FONT}`;
    ctx.fillText("CI", w / 2, 132);
    ctx.fillText("HUMANS", 104, 272);
    ctx.fillText("TESTS", w - 100, 272);
    ctx.font = `400 17px ${FONT}`;
    centred(ctx, ["Agents yield to humans and tests.", "Everybody yields to CI."], w / 2, 330, 26);
  },
  streak: (ctx, w, h, tally) => { // the safety sign from the shop floor, and it counts: the hook hears every push
    ctx.fillStyle = "#fdfdfb"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1f7a4a"; ctx.fillRect(0, 0, w, 78);
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = `900 40px ${FONT}`; ctx.fillText("SAFETY FIRST", w / 2, 54, ROOM);
    ctx.fillStyle = "#1b1b1a"; ctx.font = `800 22px ${FONT}`; ctx.fillText("THIS CREW HAS WORKED", w / 2, 116, ROOM);
    ctx.save(); ctx.translate(w / 2, 196); ctx.rotate(0.03); // the number hangs on two hooks, changed by hand
    ctx.fillStyle = "rgba(0,0,0,0.2)"; ctx.fillRect(-66, -58, 140, 124);
    ctx.fillStyle = "#f6c531"; ctx.fillRect(-70, -62, 140, 124);
    ctx.fillStyle = "#1b1b1a";
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * 44, -50, 5, 0, Math.PI * 2); ctx.fill(); }
    const days = String(tally?.forcePush?.days ?? 0);
    const size = [112, 100, 72, 56][Math.min(days.length, 4) - 1];
    ctx.font = `900 ${size}px ${FONT}`; ctx.fillText(days, 0, 6 + size * 0.36, 128);
    ctx.restore();
    ctx.fillStyle = "#1b1b1a"; ctx.font = `800 22px ${FONT}`;
    centred(ctx, [tally?.forcePush?.days === 1 ? "DAY WITHOUT" : "DAYS WITHOUT", "A FORCE-PUSH"], w / 2, 296, 28);
    ctx.fillStyle = "#1f7a4a"; ctx.fillRect(24, 344, w - 48, 3);
    ctx.fillStyle = "#4a5560"; ctx.font = `500 18px ${FONT}`; ctx.fillText(`Best run so far: ${tally?.forcePush?.record ?? 0}`, w / 2, 376, ROOM);
  },
};
posters.streak.counts = true; // drawn again when Hotdesk's count changes (the poster kind, live.js)

export default posters;
