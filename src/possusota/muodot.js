// Esineen törmäysmuoto sen näkyvästä mallista: malli luodataan ylhäältä ruudukkona ja samankorkuiset ruudut yhdistetään laatikoiksi.
// Näin traktorin matala konepelti on fysiikassakin matala, eikä possu jää näkymättömän nurkan varaan.
import * as THREE from "../vendor/three.module.js";

const CELL = 0.3, STEP = 0.12, LOW = 0.2, caster = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);

// Palauttaa laatikot esineen omissa koordinaateissa: { x, z, w, d, h }. null: malli on niin harva (piikkilanka, panssarieste), että karkea muoto on parempi.
export function boxesOf(o) {
  if (o.boxes !== undefined) return o.boxes; if (!o.node) return (o.boxes = null);
  const W = o.r ? 2 * o.r : o.w, D = o.r ? 2 * o.r : o.d, nx = Math.max(1, Math.round(W / CELL)), nz = Math.max(1, Math.round(D / CELL)), cw = W / nx, cd = D / nz, c = Math.cos(o.rot), s = Math.sin(o.rot), H = [];
  o.node.updateWorldMatrix(true, true); const y0 = o.y || 0, at = new THREE.Vector3();
  const top = (x, z) => { at.set(o.x + c * x + s * z, y0 + 9, o.z - s * x + c * z); caster.set(at, DOWN); const h = caster.intersectObject(o.node, true)[0]; return h ? h.point.y - y0 : 0; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {   // viidestä luotauksesta keskimmäinen: ohuet osat, kuten pakoputki, jäävät pois
    const x = (i + 0.5) * cw - W / 2, z = (j + 0.5) * cd - D / 2, q = [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]].map(([a, b]) => top(x + a * cw, z + b * cd)).sort((a, b) => a - b)[2]; H.push(q < LOW ? 0 : Math.round(q / STEP) * STEP);
  }
  if (H.filter(Boolean).length < 0.45 * H.length) return (o.boxes = null);
  const used = H.map((h) => !h), out = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (used[k]) continue; const h = H[k], same = (a, b) => !used[b * nx + a] && Math.abs(H[b * nx + a] - h) < 1e-6; let a = i + 1, b = j + 1; while (a < nx && same(a, j)) a++;
    for (; b < nz; b++) { let ok = true; for (let q = i; q < a; q++) ok &&= same(q, b); if (!ok) break; }
    for (let q = j; q < b; q++) for (let p = i; p < a; p++) used[q * nx + p] = true;
    out.push({ x: ((i + a) / 2) * cw - W / 2, z: ((j + b) / 2) * cd - D / 2, w: (a - i) * cw, d: (b - j) * cd, h });
  }
  return (o.boxes = out);
}
