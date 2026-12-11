// The office's colours, and what each is made of.
import { paint } from "./geo.js";

// The palette. A colour that is always the same stuff has its finish with it (geo.js, `paint`):
// how rough, and whether it is metal. Wall paint and anything not said is 0.85 and no metal.
const CLOTH = 0.96, LAMINATE = 0.42, PLASTIC = 0.5, LEAF = 0.55;
export const C = {
  wall: "#efede8", wallTop: "#4d566b", facade: "#e7e6e1",
  frame: paint("#e4e6e8", PLASTIC), rail: paint("#868e96", 0.35, 1), parapet: "#f0efec",
  deskTop: paint("#f6f5f1", LAMINATE), deskLeg: paint("#d2d4d6", PLASTIC), white: paint("#f3f3f0", PLASTIC), cabinet: paint("#eeeeea", 0.55),
  chair: paint("#33363b", CLOTH), chairLight: paint("#4b5057", CLOTH), steel: paint("#a9b1b9", 0.3, 1), monitor: paint("#202327", 0.38),
  black: paint("#202124", PLASTIC), ply: paint("#d6b88b", 0.6), anthracite: paint("#3b3e43", 0.6), worktop: paint("#2a2c30", 0.22),
  green: paint("#437260", CLOTH), greenDark: paint("#365c4b", CLOTH), greenLight: paint("#7fa18b", CLOTH), sage: paint("#b9c9bc", CLOTH),
  terracotta: paint("#bb6a50", CLOTH), red: paint("#e23b40", CLOTH), redDark: paint("#c22f35", CLOTH),
  plant: paint("#4f8c4b", LEAF), plantDark: paint("#3a6f3d", LEAF), plantLight: paint("#6ea65e", LEAF), soil: paint("#4b3a2d", 1),
  door: paint("#e9e4da", PLASTIC), skirting: paint("#aeb1b4", 0.5),
  panel: paint("#c5cbd1", 0.4, 0.55), // brushed steel sheet: a lift's walls and doors
};
