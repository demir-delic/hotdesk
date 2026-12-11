// Bangkok: a small office on one floor of a tower on Ploenchit Road. It is a small place on
// purpose, and the one to read after the starter (web/places/starter/, the folder to copy for
// a place of your own; web/places/README.md walks through it): it shows one of each thing a
// place may add to its plan, and no more. A few words of its own (phrases.js), one piece of
// furniture of its own (builders.js: the stage), and grounds (surroundings.js: a tile of the
// city round the tower, with the road, the Skytrain over it, a soi of shophouses and the rain;
// that file is no longer short, and is the one to read for traffic and a train that come and
// go at a tile's edge). No calendar, no posters, no signs of its own: web/places/boise/ has those.
import builders from "./builders.js";
import facts from "./facts.js";
import * as layout from "./layout.js";
import phrases from "./phrases.js";
import surroundings from "./surroundings.js";

export default {
  ...facts, // id, title, where, latitude, longitude, zone, climate
  layout, // the plan, the rooms, the furniture, where people go
  phrases, // the few words the office says differently here; the rest is plain English (web/office/words.js)
  builders, // { kind: (kit, item) => … } furniture only this place has: the stage
  surroundings, // (group, { solid, glow, groundY, season }) => what is outside the windows
};
