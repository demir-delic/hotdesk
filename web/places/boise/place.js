// Boise: an office on the Greenbelt, on the upper floor of a building by the river, with the
// foothills behind it. The place Hotdesk opens in, and the proof that a place is one folder: everything that is true
// of this place and of no other is here, and web/office/ builds it as it builds any other.
//
// All of it is invented. There is no plan, no photo and no real building behind it.
import builders, { onDesks } from "./builders.js";
import calendar from "./calendar.js";
import facts from "./facts.js";
import * as layout from "./layout.js";
import phrases from "./phrases.js";
import posters from "./posters.js";
import { decals } from "./signs.js";
import surroundings from "./surroundings.js";

export default {
  ...facts, // id, title, where, latitude, longitude, zone, climate
  layout, // the plan, the rooms, the furniture, where people go
  phrases, // what the office says here
  calendar, // (date) => what is on that day
  posters, // { name: (ctx, w, h) => … } for every `poster` in the layout
  decals, // { name: (ctx, w, h, season) => … } for every `decal` in the layout
  builders, // { kind: (kit, item) => … } furniture only this place has
  onDesks, // (b, { season, top }) => … what the calendar puts on every desk somebody has
  surroundings, // (group, { solid, glow, groundY, season }) => what is outside the windows
};
