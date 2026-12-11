// The kinds of furniture every office has, by the `t` of an item of a place's FURNITURE. Each
// is `kind(kit, item)`, exactly as a place's own builders are, and build.js looks here first.
// One file per sort of thing, so that work on the sofas does not meet work on the kitchen.
import fittings from "./fittings.js";
import seating from "./seating.js";
import storage from "./storage.js";
import tables from "./tables.js";

export const KINDS = { ...seating, ...tables, ...storage, ...fittings };
