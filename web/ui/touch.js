// Fingers on the 3D view. The map controls already do most of it: one finger pans, two
// fingers pinch to zoom, and two fingers dragged together turn (sideways) and tilt (up and
// down). Added here: twisting two fingers turns the view, as in a map app.
//
// Tried in Chrome's device emulation only, never on a real phone or tablet.

const TWIST_START = 0.09; // rad: below this, two fingers that are only pinching do not turn the view

/**
 * @param canvas the 3D view
 * @param orbit  (azimuth) => void, turning the office clockwise on screen for a positive angle
 * @returns `{ count }`: how many fingers are on the view right now
 */
export function fingers(canvas, orbit) {
  const down = new Map(); // pointer id -> where that finger is
  let angle = 0; // of the line between the two fingers, as last seen
  let slack = 0; // twist not yet acted on; turning starts once it is more than TWIST_START
  let turning = false;
  const between = () => {
    const [a, b] = [...down.values()];
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  const restart = () => {
    slack = 0;
    turning = false;
    if (down.size === 2) angle = between();
  };

  canvas.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "touch") return;
    down.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    restart();
  });
  canvas.addEventListener("pointermove", (ev) => {
    const finger = down.get(ev.pointerId);
    if (!finger) return;
    finger.x = ev.clientX;
    finger.y = ev.clientY;
    if (down.size !== 2) return;
    const next = between();
    const step = Math.atan2(Math.sin(next - angle), Math.cos(next - angle)); // the short way round
    angle = next;
    if (turning) orbit(step);
    else if (Math.abs(slack += step) > TWIST_START) turning = true;
  });
  const lift = (ev) => {
    if (down.delete(ev.pointerId)) restart();
  };
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);

  return { get count() { return down.size; } };
}
