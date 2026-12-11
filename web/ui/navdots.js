// Where people can walk, as dots on the floor (?nav): for whoever works on a place's plan.
import * as THREE from "three";

/** Dots on every walkable cell, tinted by how much room there is around it. */
export function navOverlay(nav) {
  const free = [];
  for (let i = 0; i < nav.w * nav.h; i++) if (!nav.blocked[i]) free.push(i);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(nav.cell * 0.7, nav.cell * 0.7), new THREE.MeshBasicMaterial(), free.length);
  const m = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  const color = new THREE.Color();
  free.forEach((i, k) => {
    const { x, z } = nav.point(i);
    m.setPosition(x, 0.03, z);
    mesh.setMatrixAt(k, m);
    mesh.setColorAt(k, color.set(nav.clearance[i] >= 3 ? "#22c55e" : nav.clearance[i] === 2 ? "#eab308" : "#ef4444"));
  });
  return mesh;
}
