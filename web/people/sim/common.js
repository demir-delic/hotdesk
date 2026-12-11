// What every part of the simulation uses: the dice, a distance, which way to turn, which states
// are work, and the two things somebody can be asked to do, sit on a seat or stand on a spot.

export const BUSY = new Set(["working", "blocked", "done", "error"]);

export const rand = (lo, hi) => lo + Math.random() * (hi - lo);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const turnTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

// What somebody is to do is an act: where, and in which pose. Its `key` says both, so that an
// act that is wanted again in the next frame is known to be the one they are at already.

export function sitOn(seat, pose) {
  return { type: "seat", key: `seat:${seat.id}:${pose}`, seat, pose };
}

export function standAt(spot, pose, rot = spot.rot) {
  return { type: "spot", key: `spot:${spot.x.toFixed(2)},${spot.z.toFixed(2)}:${pose}`, x: spot.x, z: spot.z, rot, pose };
}
