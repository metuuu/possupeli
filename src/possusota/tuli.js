// Liekit ja salamat
import * as THREE from "../vendor/three.module.js";
import { fx } from "./aseaanet.js";
import { inner, NOZZLE } from "./gear.js";
import * as L from "./lava.js";

const { V, rnd, UP, gy, on } = L, add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
const HEAT = [0xfff1b8, 0xffa030, 0xd8361a, 0x3a0c06].map((c) => new THREE.Color(c));
export function createFire(gore) {
  const geo = new THREE.SphereGeometry(1, 8, 6), list = Array.from({ length: 340 }, () => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial(add)); m.visible = false; m.renderOrder = 4; L.root.add(m); return { m, v: V(), age: 0, life: 0, r: 0, jet: false }; }), patches = []; let i = 0;
  function flame(p, v, life, r, jet = false) { const f = list[i++ % list.length]; f.m.position.copy(p); f.v.copy(v); Object.assign(f, { age: 0, life, r, jet, down: false }); f.m.visible = true; }
  // Suihku suuntaan d niin pitkälle kuin ase kantaa; maahan osuessaan se jättää hetkeksi palavan läikän
  function jet(p, d, range, half, n) { const side = V().crossVectors(d, UP).normalize(); for (let k = 0; k < n; k++) flame(p, d.clone().addScaledVector(side, rnd(-0.75, 0.75) * Math.tan(half)).addScaledVector(UP, rnd(-0.04, 0.12)).normalize().multiplyScalar(rnd(2, 2.5) * range), rnd(0.5, 0.68), rnd(0.1, 0.15), true); }
  // Rakettimoottorin perästä lyövä liekki ja savuvana
  function back(u, n) { const inn = inner(u.p); u.g.updateMatrixWorld(true); const p = inn.localToWorld(V(...NOZZLE)), d = V(-1, 0, 0).transformDirection(inn.matrixWorld); for (let k = 0; k < n * 2; k++) flame(p.clone().add(V(rnd(-0.12, 0.12), rnd(-0.12, 0.12), rnd(-0.12, 0.12))), d.clone().multiplyScalar(rnd(7, 15)).add(V(rnd(-0.7, 0.7), rnd(-0.6, 0.7), rnd(-0.7, 0.7))), rnd(0.18, 0.36), rnd(0.17, 0.3)); L.light(p, 4, 0xff8a30); if (Math.random() < 0.6) L.puff(p, 1, 0xd8d0cc, { v: 0.4, up: 0.4, s: 1.2, life: 0.8, g: -1, r: 0.05 }); }
  function ignite(p) { if (!on(p.x, p.z) || patches.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.6)) return; const r = rnd(0.35, 0.55); patches.push({ x: p.x, z: p.z, r, life: rnd(1.6, 2.6) }); gore.scorch(p.x, p.z, r); }
  const licks = (x, y, z, w, n) => { for (let k = 0; k < n; k++) flame(V(x + rnd(-w, w), y + rnd(0, 0.3), z + rnd(-w, w)), V(rnd(-0.3, 0.3), rnd(1.2, 2.5), rnd(-0.3, 0.3)), rnd(0.4, 0.6), rnd(0.1, 0.17)); };
  function step(dt, burning) {
    for (const f of list) {
      if (f.age >= f.life) continue; f.age += dt; const k = f.age / f.life, p = f.m.position, c = f.m.material.color; if (k >= 1) { f.m.visible = false; continue; }
      f.v.multiplyScalar(Math.exp(-(f.jet ? 1.8 : 1) * dt)); f.v.y += (f.jet ? 1.6 : 3.5) * dt; p.addScaledVector(f.v, dt); c.copy(HEAT[k < 0.2 ? 0 : k < 0.55 ? 1 : 2]).lerp(HEAT[k < 0.2 ? 1 : k < 0.55 ? 2 : 3], k < 0.2 ? k / 0.2 : k < 0.55 ? (k - 0.2) / 0.35 : (k - 0.55) / 0.45);
      f.m.material.opacity = Math.min(1, (1 - k) * 1.4) * 0.8; f.m.scale.setScalar(f.r * (0.5 + k * (f.jet ? 4.2 : 2.4))); if (!f.jet) continue; const y = gy(p.x, p.z) + 0.08; if (p.y < y) { p.y = y; if (!f.down) { const a = rnd(0, 6.28), n = rnd(1.2, 4.5); f.down = true; f.r *= 0.8; f.v.set(f.v.x * 0.35 + Math.cos(a) * n, 0, f.v.z * 0.35 + Math.sin(a) * n); } else { f.v.y = 0; f.v.multiplyScalar(0.9); } if (Math.random() < 0.05) ignite(p); } else if (k > 0.75 && p.y < y + 0.5 && Math.random() < 0.06) ignite(p);
    }
    const rate = dt * 60; let n = burning.length * 2, x = 0;
    for (const u of burning) { licks(u.at.x, u.at.y - 0.1, u.at.z, 0.6, Math.random() < rate * 0.9 ? 2 : 1); x += u.at.x; if (Math.random() < dt * 4) L.puff(u.at, 1, 0x3a3034, { v: 0.4, up: 2, s: 1.4, life: 1, g: -1 }); }
    for (let k = patches.length - 1; k >= 0; k--) { const q = patches[k]; q.life -= dt; if (q.life <= 0) { patches.splice(k, 1); continue; } n++; x += q.x; if (Math.random() < rate * 0.4 * Math.min(1, q.life)) licks(q.x, gy(q.x, q.z), q.z, q.r, 1); }
    if (n) fx.loop("burn", Math.min(1, n * 0.2), 0, L.pan({ x: x / Math.max(1, burning.length + patches.length) }));
  }
  // Salama pisteestä a pisteeseen b: rosoinen polku, joka arvotaan uudelleen joka välähdyksellä
  function bolt(a, b, dur = 0.32, r = 1) {
    const mk = (color, opacity) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ ...add, color, opacity })); m.renderOrder = 5; L.root.add(m); return m; }, core = mk(0xf4fbff, 1), glow = mk(0x58b8ff, 0.4), n = Math.max(6, Math.round(a.distanceTo(b) * 3)), d = b.clone().sub(a), long = d.length(), side = V().crossVectors(d, UP).normalize(), up = V().crossVectors(side, d).normalize(); let last = -1;
    return L.run(dur, (k, t) => {
      if (k >= 1) { for (const m of [core, glow]) { L.root.remove(m); m.geometry.dispose(); m.material.dispose(); } return; } if (t - last < 0.045) return; last = t; const path = new THREE.CurvePath(); let p = a;
      for (let j = 1; j <= n; j++) { const u = j / n, e = Math.sin(Math.PI * u), q = a.clone().addScaledVector(d, u).addScaledVector(UP, e * long * 0.07).addScaledVector(side, rnd(-0.4, 0.4) * e).addScaledVector(up, rnd(-0.4, 0.4) * e); path.add(new THREE.LineCurve3(p, q)); p = q; }
      for (const [m, w] of [[core, 0.035], [glow, 0.12]]) { m.geometry.dispose(); m.geometry = new THREE.TubeGeometry(path, n * 2, w * r, 5); }
    });
  }
  return { flame, jet, back, licks, bolt, step };
}
