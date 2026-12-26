// MOCKUP: osuma-alue kuten pelissä, mutta reuna on hieman vahvempi viiva ja sama viiva kulkee myös lähimmän kantaman kohdalla.
// globalThis.__reuna: "nyt" = pelin nykyinen, muuten uusi.
import * as THREE from "../../src/vendor/three.module.js";
import * as L from "../../src/possusota/lava.js";

const { gy } = L, TAU = 2 * Math.PI, N = 120, J = 8, M = 360, HALF = 0.045;   // HALF: viivan puolikas leveys
export const createEdges = (rules) => function fan(color, op) {
  const g = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < N; i++) for (let j = 0; j < J; j++) { const k = i * 9 + j; ix.push(k, k + 1, k + 9, k + 1, k + 10, k + 9); } g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((N + 1) * 27), 3)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false })), old = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 }));
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }), edge = () => { const q = new THREE.BufferGeometry(), id = []; for (let i = 0; i < M; i++) { const k = i * 2; id.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } q.setAttribute("position", new THREE.BufferAttribute(new Float32Array((M + 1) * 6), 3)); q.setIndex(id); return new THREE.Mesh(q, mat); }, outer = edge(), inner = edge();
  m.add(old, outer, inner); for (const o of [m, old, outer, inner]) o.frustumCulled = false; m.visible = false; L.root.add(m);
  m.tint = (c) => [m, old, outer].forEach((o) => o.material.color.setHex(c)); m.fade = (a, k) => { m.material.opacity = a; old.material.opacity = 0.75 * k; mat.opacity = 0.9 * k; };
  // Viiva pisteiden kautta, sama leveys joka suuntaan
  const trace = (e, pts) => { const p = e.geometry.attributes.position; for (let i = 0; i <= M; i++) { const [x, z] = pts[i % M], a = pts[(i + M - 1) % M], b = pts[(i + 1) % M], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * HALF, nz = (dx / l) * HALF, y = gy(x, z) + 0.1; p.setXYZ(i * 2, x + nx, y, z + nz); p.setXYZ(i * 2 + 1, x - nx, y, z - nz); } p.needsUpdate = true; };
  // Säännöt mittaavat neljännesmitan askelin. Kentän laidalla viiva haetaan tarkasti ja muualla porrastus tasoitetaan; katveen jyrkkä reuna säilyy.
  const clip = (s, a, r) => { const on = (d) => L.on(s.x + Math.cos(a) * (d + 0.2), s.z + Math.sin(a) * (d + 0.2)); if (on(r)) return r; let lo = Math.max(0, r - 1.5), hi = r; for (let k = 0; k < 7; k++) { const q = (lo + hi) / 2; if (on(q)) lo = q; else hi = q; } return lo; };
  const smooth = (R) => R.map((r, i) => { let sum = r, n = 1; for (let k = 1; k < 6; k++) { const a = R[(i + k) % M], b = R[(i + M - k) % M]; if (Math.abs(a - r) > 0.45 || Math.abs(b - r) > 0.45) break; sum += a + b; n += 2; } return sum / n; });
  m.lay = (s) => {
    const now = globalThis.__reuna === "nyt", r0 = rules.least(s), p = g.attributes.position, q = old.geometry.attributes.position;
    for (let i = 0; i <= N; i++) { const a = (i / N) * TAU, R = rules.reach(s, a); for (let j = 0; j < 9; j++) { const d = Math.min(R, r0) + (Math.max(0, R - r0) * j) / 8, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; p.setXYZ(i * 9 + j, x, gy(x, z) + 0.07, z); if (j === 8 && i < N) q.setXYZ(i, x, gy(x, z) + 0.1, z); } } p.needsUpdate = q.needsUpdate = true;
    old.visible = now; outer.visible = !now; inner.visible = !now && r0 > 0; if (!now) { const R = smooth(Array.from({ length: M }, (_, i) => clip(s, (i / M) * TAU, rules.reach(s, (i / M) * TAU)))), at = (i, r) => [s.x + Math.cos((i / M) * TAU) * r, s.z + Math.sin((i / M) * TAU) * r]; trace(outer, R.map((r, i) => at(i, r))); if (r0) trace(inner, R.map((r, i) => at(i, Math.min(r, r0)))); } m.visible = true;
  };
  return m;
};
