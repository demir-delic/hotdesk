// The group photo for a postcard: whoever has nothing to do comes together where the place has
// its pictures taken, the view goes round to face them, and when the last one stands the
// picture is saved with the name tags on it (postcard.js draws and keeps it). With nobody free
// it is the picture as it is, at once.
//
// The page (web/main.js) hands over what this needs as one object, read at the moment of use:
//
//   people, office, place    getters: whichever they are right now
//   hud, camera, controls, painter, scene, renderer, wall
//   busy()                   true while no picture can be taken (a flight, an office being made ready)
//   gliding()                true while the view is still on its way
//   faceThem(target, from)   lets go of whoever is followed and glides the view to look at `target` from `from`
//
// and the render loop calls `develop(ts)` after every frame while `waiting`.
import * as THREE from "three";
import { keep, postcard } from "./postcard.js";

const SHOT = { wait: 32_000, hold: 900, after: 2500, polar: 1.02 }; // ms to wait for them at most, to hold still before it, and to stay after; the tilt it is taken at

export function photographer(page) {
  let shot = null; // a picture that is being stood for: { due, ready }, in the frame's time

  /** Calls everybody with nothing to do together for the picture; asked again while they come: now. @returns false when no picture can be taken right now */
  function take() {
    if (page.busy()) return false;
    if (shot) { shot.due = 0; return true; } // asked again while they come: now
    const { people, camera, controls } = page;
    const n = people.tell?.("photo") ?? 0, f = n ? people.staged?.frame : null;
    shot = { due: performance.now() + (n ? SHOT.wait : 0), ready: 0 };
    if (!f) return true;
    const hfov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const far = Math.min(controls.maxDistance, Math.max(11, (f.wide + 3) / 2 / Math.tan(hfov / 2)));
    const target = new THREE.Vector3(f.x, 0, f.z);
    page.faceThem(target, new THREE.Vector3().setFromSphericalCoords(far, SHOT.polar, f.rot).add(target));
    page.hud.toast(`${n === 1 ? "One comes" : `${n} come together`} for the picture…`);
    return true;
  }
  /** Once a frame, after it has been drawn, while a picture is being stood for: takes it when everybody stands, or when it has been waited for long enough. */
  function develop(ts) {
    const { people, office, place, hud, painter } = page;
    const posed = people.posed ?? null; // true: everybody stands; null: nobody is left to stand for it
    if (posed === true && !page.gliding()) shot.ready ||= ts;
    else shot.ready = 0;
    if (ts < shot.due && posed !== null && !(shot.ready && ts - shot.ready >= SHOT.hold)) return;
    shot = null;
    painter.render(page.scene, page.camera, { moving: false, wait: 0 }); // at rest and at full size, whatever the view was doing
    const day = new Date(page.wall());
    const made = postcard(page.renderer.domElement, document.getElementById("labels"), {
      left: (office.phrases.postcard ?? ((title) => title))(place.title),
      right: day.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
    });
    const name = `hotdesk-${place.id}-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}.jpg`;
    keep(made, name);
    window.hotdesk.card = made; // the last one, for whoever wants to look at it
    people.wrap?.(SHOT.after);
    const flash = document.createElement("div");
    flash.style.cssText = "position:fixed;inset:0;background:#fff;pointer-events:none;z-index:99;opacity:0.85;transition:opacity 0.5s ease-out";
    document.body.append(flash);
    requestAnimationFrame(() => { flash.style.opacity = "0"; });
    setTimeout(() => flash.remove(), 700);
    hud.toast(`Postcard saved: ${name}`);
  }

  return {
    take, develop,
    /** Nobody is waited for any more: no picture. */
    cancel() { shot = null; },
    /** Whether a picture is being stood for. */
    get waiting() { return Boolean(shot); },
  };
}
