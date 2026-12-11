// The edge of the world and what is out of doors, in every place (run by run.mjs, whose top
// says what `h` is).
//
// The view is not to be moved without end: a place is dressed as far as its `reach`, and
// what is drawn out there must not make a frame dearer than it was.
//
// Held here: each place has a `reach` round its floor; the point the view looks at cannot be
// put, dragged or sent past it, and the camera keeps its distance when it is stopped;
// somebody is out there and moves, wherever the place brings grounds of its own (one that
// brings none stands in the sky, and nobody walks there), casts a shadow, and walks into
// nothing and nobody; and what is out of doors (drawn
// whole in every frame) is built of no more triangles and meshes than BUDGET allows, in
// winter and in summer.

/**
 * What the grounds of a place may cost on each of DAYS: triangles they are built of, and meshes
 * (a mesh is a draw). The triangles are what stood there before the round of 2026-12-06
 * brought the cars, bikes, people and ground up to the rest; the meshes are what stood there
 * plus what the round was allowed (one a passer-by, one a kind of ground). A place that is
 * not listed is held to `any`, unless an add-on's checks say what its own may cost (`budgets`,
 * tools/check/run.mjs). Whoever raises a number says in notes/drawing.md what a frame costs now.
 */
const BUDGET = {
  // Boise: a tile with nothing past its edges since 2026-12-08, which is to cost no more than what stood there before
  // (144,000 in 85 and 172,000 in 96). Set to what was built that day and a little: 118,748 in 68 and 144,958 in 79
  // (twenty cottonwoods in leaf are 30,000 of the summer's).
  boise: { "2026-12-06": { triangles: 120_000, meshes: 69 }, "2026-07-15": { triangles: 146_500, meshes: 80 } },
  // Bangkok: a tile of 72 m by 70 m and nothing past it, set on 2026-12-08 when the tile was dressed as the street it
  // stands in (78,400 in 73 then), and 36 meshes more the same day for what drives: of the meshes 60 are the traffic (a
  // body, its lamps, two axles that turn and the shade under it, each a draw only while it is on the tile) and 16 the train.
  // Raised by 5,000 triangles the same day for ten scooters that are no longer boxes (800 to 878 each, where one was some 250):
  // 85,600 in 111 built, two of the meshes the shade under whoever is on foot.
  bangkok: { "2026-12-06": { triangles: 87_000, meshes: 112 }, "2026-07-15": { triangles: 87_000, meshes: 112 } },
  any: { triangles: 130_000, meshes: 60 },
};
/** The days the grounds are counted on: a winter's and a summer's (leaves, riders, parasols). */
const DAYS = ["2026-12-06", "2026-07-15"];

const COST = `(() => {
  let triangles = 0, meshes = 0, afoot = 0;
  hotdesk.office.group.traverse((node) => {
    if (node.userData.passerby) afoot++;
    if (!node.isMesh || !node.userData.outdoors) return; // (shown or not: whoever is away just now comes back, and snow lies when it snows)
    const g = node.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
    meshes++;
  });
  return { triangles: Math.round(triangles), meshes, afoot };
})()`;
/** Where everything out of doors is, as one string per thing: two of these a moment apart say what moved. */
const WHERE = `(() => {
  const at = [], v = new (hotdesk.camera.position.constructor)();
  hotdesk.office.group.traverse((node) => { if (node.userData.outdoors && node.visible && (node.isMesh || node.isGroup)) { node.getWorldPosition(v); at.push([v.x, v.y, v.z].map((n) => n.toFixed(2)).join()); } });
  return at;
})()`;
/** How long everybody out of doors is rehearsed for, in seconds: long enough that one meeting in a narrow place, some four seconds in each other, is no fault by itself. */
const SPAN = 3600;
/** Whoever is out of doors: how many cast a shadow, and what an hour of each lot comes to as they heed each other (and five minutes heedless, to compare). */
const WALK = `(() => {
  const lots = [];
  let all = 0, cast = 0, shades = 0;
  hotdesk.office.group.traverse((node) => {
    if (node.userData.afoot) lots.push(...node.userData.afoot);
    if (node.isMesh && node.material.polygonOffset && node.material.vertexColors) shades++;
    if (!node.userData.passerby || node.userData.passerby === "work") return;
    all++;
    if (node.layers.mask & 4) cast++; // (surface.js, MOVING)
  });
  return { all, cast, shades, lots: lots.map((lot) => {
    const told = lot.rehearse(${SPAN}), blind = lot.rehearse(300, { heed: false }); // (heeding first: the heedless leave them standing in each other)
    return { unsettled: lot.unsettled, blind: blind.people + blind.things, people: told.people, things: told.things, worst: told.worst, where: told.where };
  }) };
})()`;
/** Is [x, z] inside a reach (a rectangle with round corners), give or take `slack` metres? */
const inside = ({ x: [x0, x1], z: [z0, z1], round }, x, z, slack = 0.01) => {
  const r = Math.min(round, (x1 - x0) / 2, (z1 - z0) / 2);
  const cx = Math.min(x1 - r, Math.max(x0 + r, x)), cz = Math.min(z1 - r, Math.max(z0 + r, z));
  return Math.hypot(x - cx, z - cz) <= r + slack;
};

export default async ({ check, until, sleep, q, page, send, open, places, budgets = {} }) => {
  for (const place of places) {
    for (const day of DAYS) {
      if (!(await open(`&place=${place}&weather=clear&date=${day}`))) { check(`${place} opens for a look out of doors on ${day}`, false); continue; }
      const cost = await page(COST), budget = (BUDGET[place] ?? budgets[place])?.[day] ?? BUDGET.any;
      check(`${place}, ${day}: what is out of doors is built of no more than ${budget.triangles} triangles in ${budget.meshes} meshes`,
        cost.triangles > 0 && cost.triangles <= budget.triangles && cost.meshes <= budget.meshes, q(cost));
      if (day !== DAYS[0]) continue;

      // the edge: a rectangle round the floor, and not the whole world
      const { reach, extent } = await page(`({ reach: hotdesk.office.reach, extent: hotdesk.office.extent })`);
      const wide = reach.x[1] - reach.x[0], deep = reach.z[1] - reach.z[0];
      check(`${place} has an edge: a reach that holds its whole floor and is no more than 150 m past it on any side`,
        reach.x[0] <= -extent.x && reach.x[1] >= extent.x && reach.z[0] <= -extent.z && reach.z[1] >= extent.z
          && Math.max(-reach.x[0], reach.x[1]) <= extent.x + 150 && Math.max(-reach.z[0], reach.z[1]) <= extent.z + 150 && wide > 0 && deep > 0, q({ reach, extent }));

      // put far out in eight directions, as a long drag would: it is back on the edge with the next frame that is drawn (none is
      // while the card makes its programs ready, as it does when a page has just opened), the camera as far from it as before
      const put = [];
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const far = await page(`(() => {
          const o = hotdesk, t = o.controls.target, c = o.camera.position;
          o.view("floor", true);
          const far = c.distanceTo(t), dx = ${Math.sin(a) * 900}, dz = ${Math.cos(a) * 900};
          t.x += dx; t.z += dz; c.x += dx; c.z += dz;
          return far;
        })()`);
        const at = () => page(`({ x: hotdesk.controls.target.x, z: hotdesk.controls.target.z, far: hotdesk.camera.position.distanceTo(hotdesk.controls.target) })`);
        const back = await until(async () => { const now = await at(); return inside(reach, now.x, now.z) ? now : null; }, 6000, 40);
        put.push(back ? { ...back, kept: Math.abs(back.far - far) } : { ...(await at()), kept: Infinity });
      }
      check(`${place}: the view put 900 m out in any of eight directions is back on the edge of the reach, and the camera has kept its distance`,
        put.every((p) => inside(reach, p.x, p.z) && !inside(reach, p.x, p.z, -0.5) && p.kept < 0.01), q(put.map((p) => [Math.round(p.x), Math.round(p.z), p.kept < 0.01])));

      // sent there by name, with the glide the office makes of it
      await page(`hotdesk.run("lookAt", 800, -700)`);
      const sent = await until(async () => {
        const at = await page(`({ x: hotdesk.controls.target.x, z: hotdesk.controls.target.z })`);
        return inside(reach, at.x, at.z) && Math.hypot(at.x, at.z) > Math.min(extent.x, extent.z) ? at : null;
      }, 4000);
      await sleep(900); // the glide is over by now: where is it when it has come to rest?
      const rest = await page(`({ x: hotdesk.controls.target.x, z: hotdesk.controls.target.z })`);
      check(`${place}: a look at a point far outside comes to rest on the edge`, Boolean(sent) && inside(reach, rest.x, rest.z), q({ sent, rest }));

      // dragged with the mouse, at the far zoom, from a spot where nothing lies over the picture
      const drag = await page(`(() => {
        const o = hotdesk, canvas = o.renderer.domElement;
        o.view("floor", true);
        for (let y = 140; y < innerHeight - 60; y += 40) for (let x = innerWidth - 80; x > innerWidth / 2; x -= 40) {
          if (document.elementFromPoint(x, y) === canvas && document.elementFromPoint(x - 400, y) === canvas) return { x, y };
        }
        return null;
      })()`);
      if (!drag) check(`${place}: there is a clear spot of the picture to drag`, false);
      else {
        for (let pass = 0; pass < 14; pass++) { // each pass drags the ground 400 px to the left: the view goes east
          await send("Input.dispatchMouseEvent", { type: "mousePressed", x: drag.x, y: drag.y, button: "left", clickCount: 1 });
          for (let step = 1; step <= 8; step++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: drag.x - step * 50, y: drag.y, button: "left", buttons: 1 });
          await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: drag.x - 400, y: drag.y, button: "left", clickCount: 1 });
        }
        await sleep(700); // the drag's own run-on
        const end = await page(`({ x: hotdesk.controls.target.x, z: hotdesk.controls.target.z })`);
        check(`${place}: dragged east for as long as one likes, the view stops at the edge of the reach`,
          inside(reach, end.x, end.z) && end.x > reach.x[1] - Math.max(reach.round, 1) - 0.5, q({ end, reach }));
      }

      // somebody is out, and something moves: where there are grounds
      if (!(await page(`typeof hotdesk.place.surroundings === "function"`))) continue;
      await page(`hotdesk.view("floor", true)`);
      const before = await page(WHERE);
      await sleep(1500);
      const after = await page(WHERE);
      const moved = after.filter((at, i) => at !== before[i]).length;
      check(`${place}: somebody is out of doors on foot or on a bicycle, and they move`, cost.afoot >= 1 && moved >= 1, q({ afoot: cost.afoot, moved }));

      // They cast a shadow, and they look where they are going: an hour of every lot of them gone through at once
      // (`rehearse`, web/office/outdoors/passerby.js). Two who meet where neither can step aside go through each other
      // for some four seconds, so it is a share of a long time that is held, not of a few minutes: one meeting is not a fault.
      const walk = await page(WALK);
      check(`${place}: everybody out of doors casts a shadow with whatever moves, and has a shade under them`, walk.all > 0 && walk.cast === walk.all && walk.shades >= 1, q({ all: walk.all, cast: walk.cast, shades: walk.shades }));
      check(`${place}: no route out of doors leads through a thing that no way was found round`, walk.lots.every((lot) => lot.unsettled.length === 0), q(walk.lots.map((lot) => lot.unsettled)));
      check(`${place}: in an hour nobody out of doors is in a thing, and they are in each other for fewer than one step in a hundred`,
        walk.lots.every((lot) => lot.things === 0 && lot.people <= SPAN * 30 / 100), q(walk.lots.map(({ blind, people, things, worst, where }) => ({ blind, people, things, worst, where }))));
    }
  }
};
