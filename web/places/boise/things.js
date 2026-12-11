// What is drawn both indoors (builders.js) and out (surroundings.js): a bicycle, and a goose.
// `into` is a batch of web/office/geo.js; `y` is the height they stand on.
import * as THREE from "three";
import { paint, shapeOf } from "../../office/geo.js";
import { bicycle } from "../../office/outdoors/bicycle.js";

/**
 * A bicycle, its front wheel towards +z of the frame it is turned into, standing on height `y`:
 * the one every place has (web/office/outdoors/bicycle.js), which is the size of the office's
 * people. Every third one has a basket.
 */
export function bike(into, x, z, ry, color, y = 0) {
  into.in(x, z, ry, (c) => bicycle(c, color, { y, basket: Math.round(x * 4) % 3 === 0 }));
}

/** A ball of eighty triangles, round to the light (every point of a ball faces the way it lies from the middle): a goose is small, and there is a flock of them. */
const BEAD = (() => {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.setAttribute("normal", g.attributes.position.clone());
  return shapeOf(g);
})();
const BROWN = paint("#8d8576", 0.9), WING = paint("#6f6759", 0.9), BREAST = paint("#c9c2b2", 0.9);
const BLACK = paint("#1d1f22", 0.7), WHITE = paint("#f1f1ee", 0.85), FOOT = paint("#3b3e43", 0.7);

/**
 * A Canada goose looking towards +z: they are here all year, and they go where they like. A
 * round body with a paler breast and folded wings, white under the tail, a long black neck
 * with the white strap under the chin, a bill. `swimming` ones lie in the water to their wings.
 */
export function goose(into, x, z, ry, y = 0, swimming = false) {
  const up = swimming ? y - 0.24 : y;
  into.in(x, z, ry, (g) => {
    g.put(BROWN, BEAD, 0, up + 0.37, -0.06, { size: [0.2, 0.156, 0.2] });
    g.put(BREAST, BEAD, 0, up + 0.37, 0.12, { size: [0.165, 0.142, 0.165] });
    for (const s of [-1, 1]) g.put(WING, BEAD, s * 0.135, up + 0.39, -0.12, { ry: s * 0.14, size: [0.05, 0.085, 0.21] }); // a folded wing, lying along the body
    g.box(WHITE, 0, up + 0.3, -0.34, 0.14, 0.1, 0.1);
    g.box(BLACK, 0, up + 0.38, -0.42, 0.12, 0.035, 0.14, 0, -0.25); // the tail
    g.rod(BLACK, [0, up + 0.46, 0.2], [0, up + 0.72, 0.28], 0.05, { top: 0.8 }); // the neck, bent once
    g.rod(BLACK, [0, up + 0.7, 0.28], [0, up + 0.87, 0.265], 0.04, { top: 0.9 });
    g.put(BLACK, BEAD, 0, up + 0.88, 0.28, { size: 0.07 });
    g.box(WHITE, 0, up + 0.825, 0.265, 0.15, 0.05, 0.06); // the strap under the chin
    g.rod(BLACK, [0, up + 0.875, 0.33], [0, up + 0.855, 0.43], 0.028, { seg: 4, top: 0.45 }); // the bill
    if (swimming) return;
    for (const s of [-1, 1]) {
      g.rod(FOOT, [s * 0.07, y + 0.24, -0.02], [s * 0.07, y + 0.015, 0.01], 0.016, { seg: 4 });
      g.slab(FOOT, s * 0.07, y, 0.04, 0.09, 0.014, 0.12);
    }
  });
}
