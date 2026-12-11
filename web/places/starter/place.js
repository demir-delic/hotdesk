// The starter: the least a place can be, and the folder to copy for a place of your own.
// Three files: `facts.js` (where it is), `layout.js` (the plan) and this one. It is in no list,
// so nobody travels here; `npm run check` builds it all the same, so that it stays sound.
//
// web/places/README.md walks through making a place from it. In short: copy this folder under
// another name, give `facts.js` that name as its `id`, and add a line to web/places/index.js.
//
// Everything a place may bring beside its plan goes into the object below, and all of it may
// be left out (the top of web/office/build.js says what each is handed):
//
//   phrases       the few words the office says differently here      bangkok/phrases.js
//   builders      furniture only this place has                       bangkok/builders.js
//   surroundings  what is outside the windows                         bangkok/surroundings.js
//   calendar, posters, decals, onDesks                                boise/
//
// Without surroundings the floor stands by itself in the sky, which is a fair place to start.
import facts from "./facts.js";
import * as layout from "./layout.js";

export default {
  ...facts, // id, title, where, latitude, longitude, zone, climate
  layout, // the plan, the rooms, the furniture, where people go
};
