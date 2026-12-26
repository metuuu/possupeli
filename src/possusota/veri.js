// Veri ja liha taistelussa: pisarat, läiskät maassa, irtoavat palat, haavat possuissa ja päästä lentävä kypärä
import * as THREE from "../vendor/three.module.js";
import { inner } from "./gear.js";
import { chunkShape, chunkMats, dressChunk, gashShape, smearShape, shredShape, meatMat } from "./gore.js";
import { gore as setting } from "./asetukset.js";
import * as L from "./lava.js";

const { V, rnd, UP, gy, on } = L, Q = () => new THREE.Quaternion(), FADE = 0.45;   // s: pala häipyy näin nopeasti maahan osuttuaan
export function createGore() {
  const A = L.A, bumpy = A.id === "rintama" || A.id === "takapiha", few = L.reduce ? 0.4 : 1, gory = setting.on;
  // Läiskät leikataan kentän reunaan. Kuoppaisessa maassa ne piirretään kumpujen päälle.
  const onField = (mat) => {
    mat.polygonOffsetUnits = bumpy ? -500 : -4;
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("void main() {", "varying vec2 vTable;\nvoid main() {\n  vTable = (modelMatrix * vec4(position, 1.0)).xz;");
      sh.fragmentShader = sh.fragmentShader.replace("void main() {", `varying vec2 vTable;\nvoid main() {\n  if (pow(abs(vTable.x) / ${(A.hw - 0.1).toFixed(2)}, ${A.n.toFixed(2)}) + pow(abs(vTable.y) / ${(A.hd - 0.1).toFixed(2)}, ${A.n.toFixed(2)}) > 1.0${A.hole ? ` || (abs(vTable.x) < ${A.hole[0].toFixed(2)} && abs(vTable.y) < ${A.hole[1].toFixed(2)})` : ""}) discard;`);
    };
    return mat;
  };
  const blobs = Array.from({ length: 5 }, () => { const g = new THREE.CircleGeometry(1, 18), a = g.attributes.position; for (let i = 1; i < a.count; i++) { const k = rnd(0.7, 1.25); a.setXY(i, a.getX(i) * k, a.getY(i) * k); } return g.rotateX(-Math.PI / 2); });
  const bloodM = new THREE.MeshStandardMaterial({ color: 0x8a0711, roughness: 0.18, metalness: 0.15 }), decalM = onField(new THREE.MeshStandardMaterial({ color: 0x5e030a, roughness: 0.15, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })), sootM = onField(new THREE.MeshStandardMaterial({ color: 0x120705, roughness: 1, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  const pool = (n, f) => { let i = 0; const list = Array.from({ length: n }, (_, k) => { const m = f(k); m.visible = false; L.root.add(m); return { m, v: V(), spin: V(), on: false }; }); return { list, next: () => list[i++ % n] }; };
  const dropG = new THREE.SphereGeometry(1, 6, 5), drops = pool(320, () => new THREE.Mesh(dropG, bloodM)), chunks = pool(44, () => { const m = new THREE.Mesh(chunkShape()[0], chunkMats()); m.castShadow = true; return m; });
  const flat = (mat) => (k) => { const m = new THREE.Mesh(blobs[k % blobs.length], mat); m.receiveShadow = true; m.renderOrder = 1; return m; }, stains = pool(260, flat(decalM)), soot = pool(24, flat(sootM));
  const n0 = V(), q0 = Q(), dv = V();
  function lay(m, x, z, lift, yaw) { m.position.set(x, gy(x, z) + lift, z); m.quaternion.setFromAxisAngle(UP, yaw); if (bumpy) m.quaternion.premultiply(q0.setFromUnitVectors(UP, n0.set(gy(x - 0.2, z) - gy(x + 0.2, z), 0.4, gy(x, z - 0.2) - gy(x, z + 0.2)).normalize())); m.visible = true; }
  function splat(x, z, size, vx = 0, vz = 0) { if (!on(x, z)) return; const { m } = stains.next(), long = 1 + Math.min(2.2, Math.hypot(vx, vz) * 0.35); lay(m, x, z, 0.006, -Math.atan2(vz, vx)); m.scale.set(size * long, 1, size); }
  const scorch = (x, z, r) => { if (!on(x, z)) return; const { m } = soot.next(); lay(m, x, z, 0.008, rnd(0, 6.28)); m.scale.set(r, 1, r); };
  // Roiske pisteestä p suuntaan n. Paloissa on sen possun nahkaa, jonka puoli on side.
  function spray(p, n, dir, count, pieces, side) {
    if (!gory) { L.puff(p, Math.round(count / 5), L.dustOf(), { v: 3, up: 3, s: 0.9, life: 0.5, g: 6 }); return; }
    for (let i = 0; i < count * few; i++) { const d = drops.next(); d.m.position.copy(p); d.m.scale.setScalar(rnd(0.03, 0.08)); d.v.copy(n).multiplyScalar(rnd(1, 3.8)).add(dv.set(rnd(-1.6, 1.6), rnd(1, 3.8), rnd(-1.6, 1.6))).addScaledVector(dir, rnd(0, 2.8)); d.on = d.m.visible = true; }
    for (let i = 0; i < pieces; i++) { const c = chunks.next(), [geo, size] = chunkShape(); c.m.geometry = geo; dressChunk(c.m.material, side); c.size = size * 1.25; c.m.scale.setScalar(c.size); c.m.rotation.set(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)); c.m.position.copy(p); c.v.copy(n).multiplyScalar(rnd(2, 4)).add(dv.set(rnd(-2, 2), rnd(3, 6.5), rnd(-2, 2))); c.spin.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)); Object.assign(c, { on: true, life: 1, landed: false }); c.m.visible = true; }
  }
  // Revennyt haava osumakohtaan, sen ympärille roiskeita ja isoihin haavoihin roikkuvia repaleita
  function wound(u, p, normal, k) {
    const inn = inner(u.p), q = inn.getWorldQuaternion(Q()).invert(), rot = Q().setFromUnitVectors(UP, normal.clone().applyQuaternion(q).normalize()), lp = inn.worldToLocal(p.clone()), tan = V(1, 0, 0).applyQuaternion(rot), bit = V(0, 0, 1).applyQuaternion(rot);
    const add = (geo, mat, r, h, du, dv) => { const m = new THREE.Mesh(geo, mat); m.scale.set(r * rnd(0.85, 1.2), r * h, r); m.quaternion.copy(rot).multiply(q0.setFromAxisAngle(UP, rnd(0, 6.28))); m.position.copy(lp).addScaledVector(tan, du).addScaledVector(bit, dv); inn.add(m); };
    add(gashShape(), meatMat, 0.32 * k, 0.8, 0, 0); for (let i = 0; i < 7 * k; i++) add(smearShape(), bloodM, rnd(0.05, 0.15) * k, 0.4, rnd(-0.6, 0.6) * k, rnd(-0.6, 0.6) * k); if (k >= 0.8) for (let i = 0; i < 3; i++) { const a = rnd(0, 6.28); add(shredShape(), meatMat, rnd(0.1, 0.17) * k, 0.9, Math.cos(a) * 0.24 * k, Math.sin(a) * 0.24 * k); }
  }
  // Osuma possuun u suunnasta a: haava siihen, mihin ammus osuu, ja roiske vahingon mukaan
  const ray = new THREE.Raycaster();
  function flesh(u, a, dmg, cut = true) {
    const dir = V(Math.cos(a), 0, Math.sin(a)); u.g.updateMatrixWorld(true); ray.set(u.at.clone().addScaledVector(dir, -2.6).setY(u.at.y + rnd(-0.1, 0.35)), dir); ray.far = 4;
    const h = ray.intersectObject(u.g, true).find((q) => q.face), p = h ? h.point : u.at.clone(), n = h ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : dir.clone().negate(), k = Math.min(1, dmg / 10);
    if (cut && gory) wound(u, p, n, 0.45 + 0.6 * k); spray(p, n, dir, 16 + 44 * k, dmg > 5 ? Math.round(1 + 4 * k) : 0, u.side); return p;
  }
  const burst = (u) => {
    const p = u.at.clone(); if (!gory) { L.puff(p, 26, 0xe8dcd0, { v: 4, up: 4, s: 2.2, life: 0.9, g: -1, grow: 1.4, r: 0.6 }); return; }   // possu katoaa savupilveen
    spray(p, UP, V(), 110, 14, u.side); for (let i = 0; i < 7; i++) splat(p.x + rnd(-1, 1), p.z + rnd(-1, 1), rnd(0.35, 0.95));
  };
  // Kypärä lentää päästä, kun se on ottanut vastaan sen, minkä kestää
  function helmetOff(u, a) {
    const dome = L.gunOf(u, "helmet")?.children[0]; if (!dome) return; L.root.attach(dome); const v = V(Math.cos(a) * 2.6, 7, Math.sin(a) * 2.6), s = V(rnd(-9, 9), rnd(-6, 6), rnd(-9, 9)); let still = false;
    L.run(3.2, () => { if (still) return; const dt = L.frame; v.y -= 24 * dt; dome.position.addScaledVector(v, dt); dome.rotation.x += s.x * dt; dome.rotation.y += s.y * dt; dome.rotation.z += s.z * dt; const y = gy(dome.position.x, dome.position.z) + 0.3; if (dome.position.y < y && on(dome.position.x, dome.position.z)) { dome.position.y = y; if (v.y < -2) { v.set(v.x * 0.6, v.y * -0.35, v.z * 0.6); s.multiplyScalar(0.5); L.snd("clank", dome.position, 0.7); } else still = true; } });
  }
  function step(dt) {
    for (const d of drops.list) {
      if (!d.on) continue; const p = d.m.position; d.v.y -= 24 * dt; p.addScaledVector(d.v, dt); const sp = d.v.length(), r = d.m.scale.x; d.m.scale.y = r * (1 + Math.min(2.5, sp * 0.3)); if (sp > 0.1) d.m.quaternion.setFromUnitVectors(UP, dv.copy(d.v).divideScalar(sp));
      const y = gy(p.x, p.z); if (p.y < -6) d.on = d.m.visible = false; else if (p.y <= y + 0.02 && p.y > y - 0.6 && on(p.x, p.z)) { d.on = d.m.visible = false; splat(p.x, p.z, r * rnd(1.8, 3.6), d.v.x, d.v.z); }
    }
    for (const c of chunks.list) {                         // maahan osunut pala kutistuu ja häipyy, vain veri jää
      if (!c.on) continue; if (c.landed) { c.life -= dt / FADE; if (c.life <= 0) { c.on = c.m.visible = false; continue; } const k = Math.min(1, c.life * 1.25); c.m.scale.setScalar(c.size * k); for (const m of c.m.material) m.opacity = k; }
      const p = c.m.position; c.v.y -= 26 * dt; p.addScaledVector(c.v, dt); c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt; const y = gy(p.x, p.z) + c.m.geometry.userData.rest * c.m.scale.x;
      if (p.y < -9) c.on = c.m.visible = false; else if (p.y <= y && p.y > y - 0.8 && on(p.x, p.z)) { p.y = y; c.landed = true; if (c.v.y < -3) { splat(p.x, p.z, c.m.scale.x * rnd(1.2, 1.8), c.v.x, c.v.z); c.v.set(c.v.x * 0.5, c.v.y * -0.3, c.v.z * 0.5); c.spin.multiplyScalar(0.4); } else { c.v.set(0, 0, 0); c.spin.set(0, 0, 0); } }
    }
  }
  return { spray, splat, scorch, flesh, burst, helmetOff, step };
}
