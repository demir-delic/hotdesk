// Furniture only Bangkok has: one kind, and the example of what a kind of a place's own is.
// A kind is `kind(kit, item)`, exactly as the ones every office has (web/office/furniture/);
// the top of web/office/build.js says what the kit holds. An item of the layout's FURNITURE
// with `type: "stage"` is built here.
import { paint } from "../../office/geo.js";

// A colour that is always the same stuff gets its finish where it is named.
const GLOSS = paint("#f3f5f8", 0.25); // white laminate
const INLAY = paint("#5b6472", 0.9); // the grey carpet let into the top

export default {
  /**
   * The round stage of the co-lab: a low white drum with a step round it, a line of light
   * under its lip and carpet let into the top. `center` is its middle, `radius` its radius, both in
   * plan pixels. People walk round it.
   */
  stage({ b, glow, wx, wz, wlen, blockAt }, it) {
    const x = wx(it.center[0]), z = wz(it.center[1]), r = wlen(it.radius);
    b.cyl(GLOSS, x, 0, z, r + 0.28, 0.1, { seg: 40 }); // the step
    b.cyl(GLOSS, x, 0.1, z, r, 0.14, { seg: 40 });
    b.cyl(INLAY, x, 0.24, z, r * 0.74, 0.006, { seg: 40 });
    glow.cyl("#cfe0ff", x, 0.1, z, r + 0.012, 0.022, { seg: 40 }); // the light under the lip
    blockAt(x, z, r + 0.28);
  },
};
