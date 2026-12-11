// A part of `npm run check` (tools/check/run.mjs says what a part is handed): the starter,
// web/places/starter/, is the folder a new place is copied from, and it is in no list, so no
// other check opens it. It is built here as the office builds a place, and held to what a
// place has to be: it builds, its plan has no fault, there is a desk to book, a room to meet
// in and a lift, and every seat and spot can be walked to from the lift.
//
// It is also held to staying the least there is: the three files, and nothing a place may
// leave out.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILES = ["facts.js", "layout.js", "place.js"];
const OPTIONAL = ["phrases", "calendar", "posters", "decals", "builders", "onDesks", "surroundings"];

const IN_THE_PAGE = `(async () => {
  const [{ default: place }, { buildOffice }, { audit }] = await Promise.all([import("/places/starter/place.js"), import("/office/build.js"), import("/office/audit.js")]);
  const o = buildOffice(place), from = o.spots.lifts[0]?.wait, far = [];
  for (const s of o.seats) if (!from || !o.nav.path(from, s.access)) far.push("seat " + s.id);
  for (const [kind, list] of Object.entries(o.spots)) if (kind !== "lifts") for (const s of list ?? []) if (!from || !o.nav.path(from, s)) far.push("spot " + kind);
  const result = {
    id: place.id, listed: hotdesk.places.some((p) => p.id === place.id), brings: Object.keys(place),
    faults: audit(place, o), far, lifts: o.spots.lifts.length, desks: o.desks.filter((d) => d.bookable).length,
    meeting: o.seats.filter((s) => s.role === "meeting").length, rooms: place.layout.MEETING_ROOMS ?? [],
  };
  o.dispose();
  return result;
})()`;

export default async ({ check, q, page, open, problems }) => {
  if (!(await open(""))) { check("starter: Hotdesk opens", false, problems.join(" | ")); return; }
  const quiet = problems.length;
  const r = await page(IN_THE_PAGE).catch((err) => ({ threw: String(err?.message ?? err) }));
  check("the starter (web/places/starter/) builds as a place of its own, though it is in no list", !r.threw && r.id === "starter" && r.listed === false, q(r.threw ?? [r.id, r.listed]));
  if (r.threw) return;
  check("its plan has no fault: nothing stands in a wall or in something else, hangs across a door or leads nowhere", r.faults.length === 0, q(r.faults));
  check("it has a lift, a desk to book and a room to meet in with seats", r.lifts >= 1 && r.desks >= 1 && r.rooms.length >= 1 && r.meeting >= 2, q({ lifts: r.lifts, desks: r.desks, rooms: r.rooms, meeting: r.meeting }));
  check("every seat and spot of it can be walked to from the lift", r.far.length === 0, q(r.far));
  const files = readdirSync(fileURLToPath(new URL("../../../web/places/starter/", import.meta.url))).filter((name) => !name.startsWith(".")).sort();
  check("and it stays the least a place can be: three files, and nothing a place may leave out", q(files) === q(FILES) && !OPTIONAL.some((key) => r.brings.includes(key)), q({ files, brings: r.brings }));
  check("nothing of this threw or was logged as an error", problems.length === quiet, [...new Set(problems.slice(quiet))].join(" | "));
};
