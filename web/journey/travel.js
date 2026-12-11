// Travelling: the office moves to another place of web/places/ without the page being loaded
// again, and on the way there is a flight (flight.js) drawn in the place of the office.
//
// The people are the same ones afterwards: who they are hangs on their terminals, not on the
// building, so a new `People` in the new office, told the last word from the server at once,
// has everybody in it again, seated by the same rule. Whoever is selected never stops existing
// in between, so their card stays open on the same terminal, and whoever is followed stays followed.
//
// This module holds a journey's order and what of it is on screen. It builds no office and
// owns no camera: the page (web/main.js) hands it what it needs as one object, `page`, read at
// the moment of use, since a journey replaces the place, the office and the people:
//
//   params, canvas, painter, controls       as the page has them
//   place, people, hud, look, shifted       getters: whichever they are right now (`shifted`: how far an open card moves the picture, px)
//   unveil()                                resolves once the office has been seen for the first time
//   openPlace(id, pieces)                   loads and builds a place: { place, office }; rejects in words
//   moveIn(next, { arriving })              swaps the office on screen for the built one, everybody in it
//   makeReady()                             the graphics card makes ready what the new office's first frame needs
//   aheadIn(where)                          how far ahead of the real clock the time of day is at a place, ms
//   makeRoom(dt)                            keeps the picture clear of an open card
//
// and the page's render loop calls back three times a frame (`waited`, `fly` or `after`).
//
// The flight is a few seconds in the air with everybody aboard. The one picture dissolves
// into the other, half a second each way, with no blank screen between and no cut. The
// picture that goes is kept as it was last drawn and fades off the one that comes
// (`hud.journey.dissolve`). So the order is:
//
//   the picture begins to come nearer              travel()    at the word to go (`hud.journey.depart`), and the route is said
//   the flight is made, the office still drawn     takeOff()   the card makes its programs ready meanwhile
//   the new place is loaded and built, likewise    travel()    a few ms to a frame (the page's `openPlace`)
//   the office is kept as a picture                kept()      and from here on stands
//   the old office goes, the new one is moved into moveIn()    under the kept picture (the page's)
//   the new office is drawn once, and put by       after()     under it still (`hud.journey.store`)
//   the kept office fades off the flight           aloft()     once the flight has been drawn twice under it
//   the flight, to its end or until it is skipped              Flight.seconds; nothing else is at work
//   the new office's picture fades in over it      fly()       in the flight's last half second: it flies on meanwhile
//   the new office is what is drawn                touchDown() and everybody comes out of the lifts
//
// The new office moves in before the flight, not after it: moving in and a first frame are
// 100 to 200 ms in which the picture stands, and at the end that was the aircraft standing in
// the air before it faded. Nobody in the new office moves while the flight is drawn. What is
// long at work is so under a kept picture or under the office at rest: frames of 30 to 100 ms
// while a dissolve runs are seen, at the start and at the end.
//
// Throughout, the top bar, the roster and an open card are as they always are, and the keyboard
// stays where it is: a terminal that is being typed into is typed into in the air too.
import { lights } from "../office/surface.js";
import { sunPosition } from "../office/sky.js";
import { placeFacts } from "../places/index.js";

/** Where the browser remembers which place the office is in. */
export const PLACE_KEY = "hotdesk.place";
const RISE = 500; // the new office fades in over the last of the flight for this long, ms

/** The next frame but one has been drawn, or `ms` have gone by (a window nobody looks at draws nothing). */
export const drawn = (ms = 250) => new Promise((done) => {
  const late = setTimeout(done, ms);
  requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(late); done(); }));
});

/** The office's journeys, for one page. `page` is described at the top of this file. */
export function journeys(page) {
  let underWay = null; // a journey that has not arrived yet
  let air = null; // the flight on screen in the place of the office: { flight, held, rise, rising, landed }
  let boarding = null; // what `after` is to do for a journey with the office that has just been drawn: { kept } keep its picture, { air } put it by and draw the flight from now on
  let fadeIn = 0; // frames of the flight still to be drawn under the kept office before that fades off them
  let clearIn = 0; // frames of the office still to be drawn under its own picture before that is taken away
  let timing = null; // the journey under way, as numbers (see `last`)
  let timed = false; // true once it is over and only its last frame is still to be measured
  let last = null; // what the last journey took, in ms: { to, flight, place, aloft, moveIn, total, longestFrame }

  // No flight where motion is unwelcome (the system says so, or the address), nor in a window nobody is looking at: it would wait there to be drawn.
  const flightWanted = () => page.params.get("journey") !== "0" && !matchMedia("(prefers-reduced-motion: reduce)").matches && document.visibilityState === "visible";

  /**
   * Moves the office to the place `id`. Resolves with the place once the office is there; rejects
   * in words when the place cannot be opened, and then nothing has changed.
   * @param journey false for no journey at all: everybody is simply found there
   * @param again true to build the place anew although the office is in it already (a journey to where you are: tests use it)
   */
  async function travel(id, { journey = true, again = false } = {}) {
    await page.unveil(); // not before the office has been seen once: the cloud over it is the opening's
    while (underWay) await underWay.catch(() => {}); // one journey at a time: the next starts where this one ends
    if (id === page.place.id && !again) return page.place;
    const hud = page.hud;
    underWay = (async () => {
      const to = placeFacts(id), times = { to: id, flight: 0, place: 0, aloft: 0, moveIn: 0, longestFrame: 0 };
      const began = performance.now();
      timing = times;
      timed = false;
      hud.setJourney(to); // the top bar says where the office is going, and offers no second journey
      // With a flight, the flight is made first, and the place is built a little to a frame with
      // the office still the picture: nothing is left to do while the flight is seen.
      const flying = journey && to && flightWanted();
      if (flying) { // an answer at once: name tags out of the way, and the picture begins to come nearer (`depart`)
        hud.journey.board();
        hud.journey.depart();
        page.controls.enabled = false; // dragging must not move the camera from here on
      }
      const trip = flying ? await takeOff(to, times) : null;
      if (trip) hud.journey.board(trip.caption); // the route, while the place is built
      else if (flying) callOff(null); // (the flight cannot be shown: a journey without one)
      let next;
      try {
        const t0 = performance.now();
        if (trip) lights.park(); // its lamps' and rooms' light are not laid over the office that is still drawn
        next = await page.openPlace(id, Boolean(trip));
        times.place = Math.round(performance.now() - t0);
      } catch (err) {
        lights.drop();
        if (trip) callOff(trip);
        throw err;
      }
      if (trip) await kept(); // the office as it stands, as a picture: the new one moves in under it
      const t1 = performance.now();
      // After a flight everybody comes out of the lifts; without one they are simply found there.
      page.moveIn(next, { arriving: Boolean(trip) });
      times.moveIn = Math.round(performance.now() - t1);
      // A place may be made of stuff the last one had none of. The graphics card makes the
      // programs for that ready before the place is drawn: with a flight, under the old office's picture.
      await page.makeReady();
      if (trip) {
        await aloft(trip, times); // in the air, until it comes down or is cut short
        touchDown(trip);
      }
      try { localStorage.setItem(PLACE_KEY, page.place.id); } catch { /* private window: it holds until the page is closed */ }
      times.total = Math.round(performance.now() - began);
      last = times;
      return page.place;
    })();
    try {
      return await underWay;
    } finally {
      underWay = null;
      timed = true; // the frame that follows still belongs to it: moving in happens between two frames
      hud.setJourney(null);
    }
  }

  /** How light it is at a place right now going by the sun alone, 0 (night) to 1 (day), as the sky reckons it. */
  function daylight(where) {
    const { elevation } = sunPosition(new Date(Date.now() + page.aheadIn(where)), where);
    const t = Math.min(1, Math.max(0, (elevation + 0.1) / 0.2));
    return t * t * (3 - 2 * t);
  }
  /** Everybody who travels: you, and whoever is on this floor (a colleague on another machine stays where they are). */
  function aboard() {
    const people = page.people;
    const list = [{ name: people.me.name, seed: people.me.fig.seed, state: null, you: true }];
    for (const p of people.people.values()) if (!p.remote && !p.leaving) list.push({ name: p.name, seed: p.seed, state: p.agent.state, visitor: p.visitor });
    return list;
  }
  /**
   * How far above the middle a flight is drawn, in px. Beside an open card the roster covers the
   * bottom of what is left of the window, and the aircraft would fly behind it. Without a card
   * the aircraft has the width of the window and the roster only a corner of it.
   */
  function flightRise() {
    if (!page.shifted) return 0;
    const box = document.getElementById("rosterbox")?.getBoundingClientRect();
    return box?.height ? Math.max(0, Math.min(innerHeight * 0.2, (innerHeight - box.top) / 2)) : 0;
  }
  /**
   * Builds the flight to `to`, with the office still what is drawn: `aloft` puts the flight in
   * its place, and from there until `touchDown` it is what is drawn. Null when the flight cannot be shown:
   * a journey without its picture is still a journey.
   */
  async function takeOff(to, times) {
    const painter = page.painter;
    let trip;
    try {
      const { Flight } = await import("./flight.js");
      const t0 = performance.now();
      trip = new Flight({ from: page.place, to, passengers: aboard(), look: page.look, day: { from: daylight(page.place), to: daylight(to) }, cloud: false });
      times.flight = Math.round(performance.now() - t0);
    } catch (err) {
      console.warn("The flight cannot be shown:", err);
      return null;
    }
    // The flight is made of other stuff than the office (nothing in it mirrors a sky), so other
    // programs draw it, and on the first flight the graphics card has to make them: it does
    // while Hotdesk is still drawn, and the page goes on. The flight is asked to draw itself
    // on a stand-in for the painter that makes ready instead of drawing.
    await new Promise((made) => trip.render({ domElement: painter.domElement, render: (its, eye) => painter.warm(its, eye).catch(() => {}).then(made) }));
    return trip;
  }
  /** The office as the next frame draws it is kept as a picture over the canvas, name tags and bubbles out of the way. Resolves in that frame. */
  function kept() {
    return new Promise((done) => { boarding = { kept: done, air: null }; });
  }
  /** The flight itself, from the next frame on. Resolves when it is over and the new office's picture has faded in over it. */
  function aloft(trip, times) {
    page.hud.journey.board(trip.caption);
    const t0 = performance.now();
    return new Promise((landed) => {
      boarding = { kept: null, air: { flight: trip, held: false, rise: flightRise(), rising: 0, landed: () => {
        times.aloft = Math.round(performance.now() - t0);
        landed();
      } } };
    });
  }
  /** The flight is over and the office is what is drawn again, under its own picture for a frame or two. */
  function touchDown(trip) {
    const hud = page.hud;
    page.controls.enabled = true;
    trip.dispose();
    hud.journey.land();
    drawn().then(() => hud.journey.reveal(0)); // once the new office has been drawn, name tags in their places
  }
  /** The place could not be opened after all: back to the office as it was. */
  function callOff(trip) {
    const hud = page.hud;
    air = boarding = null;
    page.controls.enabled = true;
    trip?.dispose();
    hud.journey.settle();
    hud.journey.land();
    hud.journey.reveal(0);
    hud.journey.fade(0);
    hud.journey.clear();
  }
  /** Cuts a flight short: it is over at the next frame. */
  function skip() {
    air?.flight.skip();
  }
  /** A journey asked for in the page. A place that cannot be opened says why in a toast, and nothing has changed. */
  function go(id) {
    return travel(id).catch((err) => {
      console.warn(err);
      page.hud.toast(err.message, 7000);
      return null;
    });
  }
  // The place is the browser's, not the window's: when another window of the office travels, this
  // one comes along (with the flight if somebody is looking at it), unless its address says where it is.
  addEventListener("storage", (ev) => {
    if (ev.key !== PLACE_KEY || page.params.get("place") || !placeFacts(ev.newValue) || ev.newValue === page.place.id) return;
    go(ev.newValue);
  });

  // --- the render loop's three calls ---------------------------------------------------------
  /** A frame the browser asked for is about to be drawn, `ms` after the one before: a journey measures its longest wait from one frame to the next. */
  function waited(ms) {
    if (!timing) return;
    timing.longestFrame = Math.max(timing.longestFrame, Math.round(ms));
    if (timed) timing = null;
  }
  /** Draws this frame's flight in the place of the office. Only while `air` is set. */
  function fly(dt) {
    const hud = page.hud;
    page.makeRoom(dt); // a card may open or close meanwhile: the aircraft stays in the middle of what is left
    const going = air.held || air.flight.update(dt);
    air.rise += (flightRise() - air.rise) * (1 - Math.exp(-dt * 8)); // the roster grows and shrinks: follow it, do not jump
    air.flight.render(page.painter, { width: innerWidth, height: innerHeight, shift: page.shifted, rise: air.rise });
    hud.journey.shift(page.shifted);
    if (fadeIn && !--fadeIn) hud.journey.fade();
    // In its last half second the new office's picture fades in over it (the browser does that; the flight flies on).
    const clock = performance.now();
    if (!air.rising && (!going || air.flight.t >= air.flight.seconds - RISE / 1000 - 0.05)) {
      air.rising = clock;
      hud.journey.rise(RISE);
    }
    if (!going && air.rising && clock - air.rising >= RISE + 30) { // over, and nothing of it is seen any more: the office is drawn from the next frame on
      const landed = air.landed;
      air = null;
      clearIn = 3;
      landed();
    }
  }
  /** The office has just been drawn: what a journey does with that picture. */
  function after() {
    if (boarding?.kept) { // this picture is kept, and stands while the new office moves in under it
      const done = boarding.kept;
      boarding = null;
      page.hud.journey.keep(page.canvas);
      done();
    } else if (boarding?.air) { // the new office has been drawn: its picture is put by for the flight's end, and the flight is drawn from here on
      page.hud.journey.store(page.canvas);
      page.hud.journey.settle(); // the canvas as it always is, for the flight: the kept picture goes on coming nearer over it
      air = boarding.air;
      boarding = null;
      fadeIn = 3;
    }
    if (clearIn && !--clearIn) page.hud.journey.clear(); // a journey has arrived: the office is drawn under its own picture, which goes
  }

  return {
    travel, go, skip, waited, fly, after,
    /** The flight on screen while a journey is in the air: `{ flight, … }`, else null. */
    get air() { return air; },
    /** Whether a journey has set off and not arrived. */
    get underWay() { return Boolean(underWay); },
    /** What the last journey took, in ms: the flight's build, the place's, the time aloft, moving in, the longest frame. */
    get last() { return last; },
  };
}
