// Taistelun ideat -mockup: neljä erilaista tapaa pelata yksi heitto. Possut, aseet, areenat ja äänet ovat pelin omia.
// Temput, Ilmalaukaus ja Ketju ovat lavastettuja: liikkeet lasketaan yksinkertaisilla kaarilla.
// Käännytys on oikea heitto: palkit, lentorata ja ohi menneen possun laskeutuminen tulevat pelin heitto.js:stä.
import * as THREE from "../../src/vendor/three.module.js";
import { makePigMesh, colorPig } from "../../src/js/pig-model.js";
import { equip, MAT } from "../../src/possusota/gear.js";
import { face } from "../../src/possusota/ilme.js";
import * as sound from "../../src/js/audio.js";
import { fx } from "../../src/possusota/aseaanet.js";
import { ARENAS, buildArena, inArena, hits } from "../../src/possusota/areenat.js";
import { STYLES, GOOD, OFF, offOf, missOf, yawOf, poseQuat, ground, flight, arc, createSim, PATTERNS, SPEED, ballAt } from "../../src/possusota/heitto.js";

const $ = (id) => document.getElementById(id), PI = Math.PI, canvas = $("view"), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a), smooth = (k) => k * k * (3 - 2 * k), out3 = (k) => 1 - (1 - k) ** 3;
const GOLD = 0xffb52e, RED = 0xff4a38, G = 30;

// ---- Näyttämö ----
const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, 0.3, 220), hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight();
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 21, bottom: -21, near: 1, far: 66 });
const fill = new THREE.DirectionalLight(0xffffff, 0.2); fill.position.set(5, 6, 14); const lamp = new THREE.PointLight(0xff9a40, 0, 12); scene.add(hemi, sun, fill, lamp);
let A = null, root = new THREE.Group(), pigs = [], cur = null, clock = 0, slow = 1, shake = 0, held = null, busy = false, gen = 0; scene.add(root);
const gone = (o, x) => x > 0 && !!cur?.hide?.includes(o), gy = (x, z) => ground(A, x, z), on = (x, z) => inArena(A, x, z);

// ---- Aikajana: run kestää dur sekuntia peliaikaa. Kohtauksen vaihto tyhjentää kaikki. ----
let jobs = [];
const run = (dur, fn) => new Promise((ok) => jobs.push({ t: 0, dur, fn, ok })), wait = (s) => run(s);
function runJobs(dt) { const g = gen; for (const j of [...jobs]) { j.t += dt; const k = Math.min(1, j.t / j.dur); j.fn?.(k, j.t); if (g !== gen) return; if (k >= 1) { jobs.splice(jobs.indexOf(j), 1); j.ok(); } } }
const pan = (p) => clamp((p.x - view.x) / 14, -0.8, 0.8), snd = (name, p, k = 1, x = 1) => fx.play(name, pan(p), k, x);

// ---- Savu, roiskeet, välähdykset ----
const bitG = new THREE.SphereGeometry(0.16, 8, 6), bits = Array.from({ length: 220 }, () => { const m = new THREE.Mesh(bitG, new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false })); m.visible = false; scene.add(m); return { m, v: V(), t: 1, life: 1, s: 1, g: 9, grow: 0 }; }); let bitI = 0;
function puff(p, n, color, { v = 2.5, up = 2, s = 1, life = 0.7, g = 6, grow = 0.6, r = 0.3 } = {}) {
  if (reduce) n = Math.ceil(n / 3);
  for (let i = 0; i < n; i++) { const b = bits[bitI++ % bits.length], a = rnd(0, 2 * PI), q = rnd(0.3, 1) * v; b.m.position.set(p.x + Math.cos(a) * r, p.y + rnd(0, r), p.z + Math.sin(a) * r); b.m.material.color.setHex(color); b.v.set(Math.cos(a) * q, rnd(0.4, 1) * up, Math.sin(a) * q); Object.assign(b, { t: 0, life: life * rnd(0.7, 1.2), s: s * rnd(0.6, 1.3), g, grow }); b.m.visible = true; }
}
const MEAT = [0xb8293a, 0xe0647a, 0x8e1626], dustOf = () => ({ takapiha: 0xc9b07c, satama: 0xb9bab8, rintama: 0x8a725a, aamiainen: 0xfff6e2 })[A.id];
const glowM = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
function light(p, k, color = 0xff9a40) { lamp.position.copy(p).y += 0.8; lamp.color.setHex(color); lamp.intensity = A.id === "aamiainen" ? k * 0.35 : k; }
const once = (m, dur, fn) => { root.add(m); return run(dur, (k) => { fn(k); if (k >= 1) { root.remove(m); m.geometry.dispose(); m.material.dispose(); } }); };
function tracer(a, b, w = 0.07, dur = 0.2) { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(w, w, d.length(), 8), glowM(0xffe7a0)); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); once(m, dur, (k) => { m.material.opacity = 1 - k; m.scale.x = m.scale.z = 1 - k * 0.7; }); }
function blast(p, k = 1) {
  const c = p.clone(); snd("boom", c, k); light(c, 5 * k); shake = Math.max(shake, 0.5 * k); const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 2), glowM(0xffa040)); m.position.copy(c); once(m, 0.32, (t) => { m.scale.setScalar(1 + out3(t) * 4 * k); m.material.opacity = 1 - t; });
  const w = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-PI / 2), glowM(0xffe2b0)); w.position.set(c.x, gy(c.x, c.z) + 0.15, c.z); once(w, 0.45, (t) => { w.scale.setScalar(0.5 + out3(t) * 5 * k); w.material.opacity = 0.8 * (1 - t); });
  puff(c, 16, 0x4a3f40, { v: 4 * k, up: 5 * k, s: 2.6, life: 1, g: 2, grow: 1.6 }); puff(c, 14, dustOf(), { v: 5 * k, up: 7 * k, s: 0.9, life: 0.8, g: 18, grow: 0 });
}

// ---- Merkit kentällä: nuoliviiva, alue ja rengas ----
const chev = (() => { const c = document.createElement("canvas"); c.width = 64; c.height = 64; const x = c.getContext("2d"); x.fillStyle = "rgba(255,255,255,.3)"; x.fillRect(0, 0, 64, 64); x.strokeStyle = "#fff"; x.lineWidth = 13; x.beginPath(); x.moveTo(14, -6); x.lineTo(46, 32); x.lineTo(14, 70); x.stroke(); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; })();
const SEG = 48;
function arrow(w = 0.55) {
  const g = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < SEG; i++) ix.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array((SEG + 1) * 4), 2)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: chev, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.frustumCulled = false; m.renderOrder = 2; m.visible = false; root.add(m);
  m.set = (x0, z0, x1, z1, color, op = 0.95) => {
    const L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (-(z1 - z0) / L) * w, nz = ((x1 - x0) / L) * w, p = g.attributes.position, t = g.attributes.uv;
    for (let i = 0; i <= SEG; i++) { const k = i / SEG, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k; for (const s of [0, 1]) { const X = x + nx * (s * 2 - 1), Z = z + nz * (s * 2 - 1); p.setXYZ(2 * i + s, X, gy(X, Z) + 0.12, Z); t.setXY(2 * i + s, (k * L) / 1.15, s); } }
    p.needsUpdate = t.needsUpdate = true; m.material.color.setHex(color); m.material.opacity = op; m.visible = true;
  }; return m;
}
function area(r, color, op = 0.3) { const g = new THREE.Group(), f = new THREE.Mesh(new THREE.CircleGeometry(r, 64).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })), e = new THREE.Mesh(new THREE.RingGeometry(r - 0.09, r, 64).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false })); g.add(f, e); g.visible = false; g.at = (x, z, c) => { g.position.set(x, gy(x, z) + 0.13, z); if (c) { f.material.color.setHex(c); e.material.color.setHex(c); } g.visible = true; }; root.add(g); return g; }
// Haulikon keila: sektori possusta suuntaan yaw
function sector(rad, half, color, op = 0.3) { const g = new THREE.Group(), f = new THREE.Mesh(new THREE.CircleGeometry(rad, 48, -half, 2 * half).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })), e = new THREE.Mesh(new THREE.RingGeometry(rad - 0.09, rad, 48, 1, -half, 2 * half).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false })); g.add(f, e); g.visible = false; root.add(g); g.at = (x, z, yaw) => { g.position.set(x, gy(x, z) + 0.1, z); g.rotation.y = yaw; g.visible = true; }; return g; }
const dotG = new THREE.SphereGeometry(0.11, 10, 8);
function arcLine(n = 22) { const m = new THREE.InstancedMesh(dotG, new THREE.MeshBasicMaterial({ color: 0xffffff }), n), o = new THREE.Object3D(); m.frustumCulled = false; m.visible = false; root.add(m); m.set = (a, b, h) => { for (let i = 0; i < n; i++) { const k = (i + 1) / (n + 1); o.position.lerpVectors(a, b, k); o.position.y += 4 * h * k * (1 - k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; m.visible = true; }; m.path = (fn) => { for (let i = 0; i < n; i++) { o.position.copy(fn((i + 1) / (n + 1))); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; m.visible = true; }; return m; }

// ---- Selkätykki: uusi perusase. Kiväärin torni, jossa on lyhyt ja paksu putki. ----
function backGun(p) {
  const g = equip(p, "rifle"), aim = g.getObjectByName("aim"), put = (geo, mat, x, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0); aim.add(m); }, tube = (r0, r1, h) => new THREE.CylinderGeometry(r1, r0, h, 28).rotateZ(-PI / 2);
  aim.clear(); put(new THREE.SphereGeometry(0.17, 24, 16), MAT.dark, -0.06); put(tube(0.165, 0.125, 0.56), MAT.steel, 0.22); put(tube(0.19, 0.19, 0.07), MAT.brass, 0.02); put(tube(0.13, 0.19, 0.16), MAT.dark, 0.56); put(new THREE.TorusGeometry(0.185, 0.026, 10, 32).rotateY(PI / 2), MAT.brass, 0.64); put(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), MAT.brass, -0.1, 0.2);
  aim.userData.tip = V(0.72, 0, 0); return g;
}

// ---- Possut ----
const yawTo = (a, b) => -Math.atan2(b.z - a.z, b.x - a.x), dirOf = (yaw) => V(Math.cos(yaw), 0, -Math.sin(yaw)), wq = (q) => new THREE.Quaternion(q.x, q.y, q.z, q.w);
function add(side, x, z, { yaw = side === "me" ? PI / 2 : -PI / 2, pose = "stand", gear = ["base"] } = {}) {
  const p = makePigMesh(); colorPig(p, side === "me" ? "pink" : "blue"); face(p, side === "me" ? "happy" : "evil", { blue: side === "ai" }); p.gear = gear; gear.forEach((id) => (id === "base" ? backGun(p) : equip(p, id))); p.g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const u = { p, g: p.g, side, yaw, pose, flash: 0, gone: false, ko: false, loaded: true, at: p.g.position }; root.add(p.g); pigs.push(u); set(u, x, z, yaw, pose); return u;
}
function set(u, x, z, yaw = u.yaw, pose = u.pose) { u.yaw = yaw; u.pose = pose; u.g.position.set(x, gy(x, z) + STYLES[pose].y, z); u.g.quaternion.copy(wq(poseQuat(pose, yaw))); }
function hold(u, x, z, pose = "stand") { held = { u, x, z }; u.pose = pose; u.yaw = PI / 2; u.g.position.set(x, 1.3, z); u.g.quaternion.copy(wq(poseQuat(pose, PI / 2))); }
// Heitto tai lento kaaressa. h: kuinka korkealle lähtöpaikasta, turns: kuperkeikat. Kentän ulkopuolelle päätyvä putoaa.
async function fly(u, x, z, { h = 4, pose = "stand", yaw = u.yaw, turns = 1, hop = 0.45 } = {}) {
  if (held?.u === u) held = null; u.flying = true; const a = u.at.clone(), q0 = u.g.quaternion.clone(), q1 = wq(poseQuat(pose, yaw)), off = !on(x, z), b = V(x, (off ? 0 : gy(x, z)) + STYLES[pose].y, z), dx = b.x - a.x, dz = b.z - a.z, ax = V(dz, 0, -dx).normalize(), r = new THREE.Quaternion();
  const vy = Math.sqrt(2 * G * Math.max(h, b.y - a.y + 0.2)), T = (vy + Math.sqrt(vy * vy + 2 * G * (a.y - b.y))) / G; u.pose = pose; u.yaw = yaw;
  const move = (t) => { const k = t / T; u.at.set(a.x + dx * k, a.y + vy * t - (G * t * t) / 2, a.z + dz * k); u.g.quaternion.copy(q0).slerp(q1, smooth(Math.min(1, k))).premultiply(r.setFromAxisAngle(ax, turns * 2 * PI * k)); };
  await run(T, (k) => move(k * T));
  if (off) { u.gone = true; let wet = false; await run(1.1, (k) => { move(T + k * 1.1); if (!wet && u.at.y < -1.6) { wet = true; if (A.id === "satama") { puff(u.at, 22, 0xcfeaf0, { v: 3, up: 8, s: 1.1, life: 0.9, g: 16 }); snd("dirt", u.at); } snd("squeal", u.at, 0.9); } }); u.g.visible = false; return; }
  land(u, Math.min(1, h / 4)); await run(0.4, (k) => { const w = Math.sin(k * 2 * PI) * (1 - k) * 0.3; u.at.y = b.y + hop * Math.min(1, h / 3) * 4 * k * (1 - k); u.g.quaternion.copy(q1).premultiply(r.setFromAxisAngle(ax, w)); }); u.flying = false;
}
function land(u, k = 1) { const p = V(u.at.x, gy(u.at.x, u.at.z) + 0.1, u.at.z); snd("thud", p, k); snd("grunt", p, 0.5, u.side === "me" ? 1 : 0.8); puff(p, 12, dustOf(), { v: 3.4, up: 1.4, s: 1.1, r: 0.8, g: 2 }); shake = Math.max(shake, 0.16 * k); }
// Osuma: possu välähtää ja lentää suuntaan d
function hurt(u, d, far = 3, { h = 0.7 + far * 0.35, pose = "side", turns = 1, yaw = u.yaw + 1.7 } = {}) { u.flash = 1; u.ko = true; snd("flesh", u.at, 1); snd("squeal", u.at, 0.8, u.side === "me" ? 1 : 0.85); MEAT.forEach((c) => puff(u.at, 6, c, { v: 4, up: 6, s: 0.6, life: 0.8, g: 20, grow: 0 })); shake = Math.max(shake, 0.25); return fly(u, u.at.x + d.x * far, u.at.z + d.z * far, { h, pose, turns, yaw }); }
const aimOf = (u) => u.g.getObjectByName("aim"), turret = (u) => u.g.getObjectByName("yaw"), muzzle = (u) => { u.g.updateMatrixWorld(true); return aimOf(u).localToWorld((aimOf(u).userData.tip || V(1.55, 0.02, 0)).clone()); };
function bang(u, end, name = "cannon") { const m = muzzle(u); snd(name, m); light(m, 4); tracer(m, end, 0.1); puff(m, 7, 0xe8d8c8, { v: 1.2, up: 1, s: 0.9, g: -1 }); puff(end, 6, 0xffd27a, { v: 3, up: 4, s: 0.35, life: 0.35, g: 14, grow: 0 }); shake = Math.max(shake, 0.18); }
// Ensimmäinen, johon luoti osuu: possu tai yli metrin korkuinen este
function ray(x, z, yaw, skip, far = 24, list = pigs) {
  const d = dirOf(yaw); let L = far, who = null; for (let s = 0.8; s < far; s += 0.2) { const X = x + d.x * s, Z = z + d.z * s; if (!on(X, Z) && !(A.hole && Math.abs(X) < 5 && Math.abs(Z) < 4) || A.items.some((o) => o.h > 1 && !o.thin && !gone(o.key, o.x) && hits(o, X, Z))) { L = s; break; } }
  for (const t of list) { if (t.u === skip || t === skip || t.gone) continue; const p = t.at, s = (p.x - x) * d.x + (p.z - z) * d.z, off = Math.abs((p.x - x) * d.z - (p.z - z) * d.x); if (s > 0.8 && s < L && off < 0.95) { L = s; who = t; } }
  return { L, who, x: x + d.x * L, z: z + d.z * L };
}
const dim = (...m) => m.forEach((o) => (o.visible = false));

// ---- Mitä selkätykki tekee laskeutuneen possun asennossa. Asento on se, johon possu oikeasti jäi. ----
const SPIN_R = 4, foesOf = (u) => pigs.filter((t) => t.side !== u.side && !t.gone && !t.ko);
const nearest = (list, x, z) => list.reduce((a, b) => (!a || Math.hypot(b.at.x - x, b.at.z - z) < Math.hypot(a.at.x - x, a.at.z - z) ? b : a), null);
const inSight = (u, x, z) => nearest(foesOf(u).filter((t) => ray(x, z, yawTo({ x, z }, t.at), u, 24, pigs.filter((o) => o !== u)).who === t), x, z);
const turnGun = (u, y, z = 0, s = 0.35) => { const g = turret(u), a = aimOf(u), y0 = g.rotation.y, z0 = a.rotation.z, d = ((((y - y0 + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI; return run(s, (k) => { g.rotation.y = y0 + d * smooth(k); a.rotation.z = z0 + (z - z0) * smooth(k); }); };
// Haulikon keila suunnataan sinne, missä se osuu useimpaan vastustajaan (omia väistellen)
const CONE = { r: 5.4, half: 0.7 };
function coneAt(u, x, z) {
  const o = { x, z }, near = pigs.filter((t) => t !== u && !t.gone && !t.ko && Math.hypot(t.at.x - x, t.at.z - z) < CONE.r + 0.3 && ray(x, z, yawTo(o, t.at), u, 24, [t]).who === t), ys = near.filter((t) => t.side !== u.side).map((t) => yawTo(o, t.at));
  if (!ys.length) { const t = nearest(foesOf(u), x, z); return { yaw: t ? yawTo(o, t.at) : u.yaw, list: [] }; } let best = null;
  for (const a of ys) for (const b of ys) { const yaw = a + wrap(b - a) / 2, list = near.filter((t) => Math.abs(wrap(yawTo(o, t.at) - yaw)) < CONE.half), n = list.reduce((q, t) => q + (t.side === u.side ? -1.5 : 1), 0); if (!best || n > best.n) best = { yaw, list, n }; } return best;
}
// Vatsaraketti: ylös taivaalle ja alas maalin niskaan
const shellG = new THREE.CylinderGeometry(0.13, 0.13, 0.6, 14), noseG = new THREE.ConeGeometry(0.14, 0.26, 14).translate(0, 0.42, 0);
function rocketUp(u, i, goal) {
  const a = u.g.localToWorld(V(-0.22 + (i % 3) * 0.22, -1.1, i < 3 ? -0.1 : 0.1)), m = new THREE.Mesh(shellG.clone(), new THREE.MeshStandardMaterial({ color: 0x59683c, roughness: 0.6 })), n = new THREE.Mesh(noseG.clone(), new THREE.MeshStandardMaterial({ color: 0xd8342c, roughness: 0.5 })), was = a.clone(); m.add(n); m.castShadow = true; m.position.copy(a); snd("rocket", a, 0.7); light(a, 3); puff(a, 5, 0xe8d8c8, { v: 1.4, up: 1, s: 0.9, g: 0 });
  return once(m, 1.45, (k) => {
    const b = goal(); was.copy(m.position); m.position.lerpVectors(a, b, smooth(k)); m.position.y += 4 * 8.5 * k * (1 - k); const d = m.position.clone().sub(was); if (d.lengthSq() > 1e-6) m.quaternion.setFromUnitVectors(UP, d.normalize()); if (k > 0.03 && k < 0.96) puff(was, 1, k < 0.5 ? 0xffc070 : 0xd8d0cc, { v: 0.15, up: 0.1, s: 0.7, life: 0.45, g: 0, r: 0.05 });
    if (k >= 1) { blast(b, 0.55); for (const v of pigs) if (v !== u && !v.gone && !v.flying && Math.hypot(v.at.x - b.x, v.at.z - b.z) < 1.6) hurt(v, v.at.clone().sub(u.at).setY(0).normalize(), 2, { pose: "back", h: 2.4 }); }
  });
}
async function act(u, pose, gun = "base") {
  const o = u.at;
  if (pose === "stand" && gun === "shotguns") {           // haulikot ovat kyljissä: possu kääntää kylkensä ja pyyhkäisee koko keilan
    const c = coneAt(u, o.x, o.z), y0 = u.yaw, turn = [c.yaw + PI / 2, c.yaw - PI / 2].map((y) => wrap(y - y0)).reduce((a, b) => (Math.abs(a) <= Math.abs(b) ? a : b)), d = dirOf(c.yaw); await run(0.35, (k) => { u.yaw = y0 + turn * smooth(k); u.g.quaternion.copy(wq(poseQuat("stand", u.yaw))); }); await wait(0.15);
    const m = o.clone().addScaledVector(d, 1.1), from = o.clone(); snd("shotgun", m); light(m, 5); puff(m, 14, 0xe8d8c8, { v: 2.4, up: 1.5, s: 1.2, g: -1 }); shake = 0.45; for (let i = 0; i < 9; i++) { const q = dirOf(c.yaw + ((i - 4) / 4) * CONE.half * 0.9), L = CONE.r * rnd(0.85, 1); tracer(m, from.clone().addScaledVector(q, L).setY(gy(from.x, from.z) + 0.4), 0.05, 0.18); }
    fly(u, from.x - d.x * 1.3, from.z - d.z * 1.3, { h: 0.35, pose, turns: 0, hop: 0 }); return Promise.all([wait(0.8), ...c.list.map((t) => { const q = t.at.clone().sub(from).setY(0), L = q.length(); return hurt(t, q.normalize(), 4.2 - L * 0.35, { h: 2, pose: "back" }); })]);
  }
  if (pose === "stand") {                                 // yksi tarkka laukaus lähimpään näkyvään
    const t = inSight(u, o.x, o.z); if (!t) { await turnGun(u, 0.8); return turnGun(u, -0.8); } const yaw = yawTo(o, t.at), d = dirOf(yaw); await turnGun(u, yaw - u.yaw); await wait(0.15);
    bang(u, t.at.clone()); fly(u, o.x - d.x * 0.5, o.z - d.z * 0.5, { h: 0.12, pose, turns: 0, hop: 0 }); return hurt(t, d, 1.8, { pose: "back" });
  }
  if (pose === "side" || pose === "lean") {               // putki kohti taivasta: kolme kranaattia suojien yli
    const t = nearest(foesOf(u), o.x, o.z), q = t?.at.clone(); await turnGun(u, -1.25); if (!q) return; const all = [];
    for (let i = 0; i < 3; i++) {
      const a = muzzle(u), b = V(q.x + [0, 0.9, -0.8][i], 0.2, q.z + [0, 0.5, 0.7][i]), m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.4 })); b.y = gy(b.x, b.z) + 0.2; m.castShadow = true; snd("mortar", a); light(a, 4); puff(a, 7, 0xe8d8c8, { v: 0.8, up: 3, s: 1, g: 0 }); shake = 0.2;
      all.push(once(m, 1.05, (k) => { m.position.lerpVectors(a, b, k); m.position.y += 4 * 4 * k * (1 - k); if (k > 0.1 && k < 0.95) puff(m.position, 1, 0xd8d0cc, { v: 0.1, up: 0.1, s: 0.5, life: 0.35, g: 0, r: 0.05 }); if (k >= 1) { blast(b, 0.5); for (const v of pigs) if (v !== u && !v.gone && !v.ko && Math.hypot(v.at.x - b.x, v.at.z - b.z) < 1.7) hurt(v, v.at.clone().sub(V(o.x, v.at.y, o.z)).normalize(), 1.6, { pose: "back", h: 1.8 }); } })); await wait(0.24);
    } await Promise.all(all); return wait(0.7);
  }
  if (pose === "back") {                                  // kaikki aseet kerralla: tykki pyörittää, haulikot pyyhkivät ja vatsaraketit satavat niskaan. Omatkin saavat osansa.
    const left = new Set(pigs.filter((t) => t !== u && !t.gone && Math.hypot(t.at.x - o.x, t.at.z - o.z) < SPIN_R + 0.4)), marks = [...left].filter((t) => t.side !== u.side), has = (id) => u.p.gear.includes(id), sg = has("shotguns"), roc = has("rockets") ? 6 : 0, rain = [], c0 = o.clone(); let last = 0, shots = 0;
    await run(2.2, (k, t) => {
      const w = 14 * Math.sin(PI * Math.min(1, k * 1.02)) ** 0.5; u.yaw += w * frame; u.g.quaternion.copy(wq(poseQuat("back", u.yaw))).premultiply(new THREE.Quaternion().setFromAxisAngle(V(Math.cos(t * 9), 0, Math.sin(t * 9)), 0.12));
      if (rain.length < roc && t > 0.55 + rain.length * 0.15) { const n = rain.length, v = marks[n % (marks.length || 1)], a = n * 2.4, L = 2.2 + (n % 3), spot = V(c0.x + Math.cos(a) * L, 0, c0.z + Math.sin(a) * L), far = n >= marks.length * 2; rain.push(rocketUp(u, n, () => { const q = v && !far ? v.at : spot; return V(q.x, gy(q.x, q.z) + 0.3, q.z); })); }
      if (k > 0.9 || w < 6) return; const dirs = (sg ? [0, PI / 2, -PI / 2] : [0]).map((q) => dirOf(u.yaw + q)); let hit = null, hd = null; for (const v of left) for (const d of dirs) if (v.at.clone().sub(o).setY(0).normalize().dot(d) > 0.95) { hit = v; hd = d; }
      if (!hit && t - last < 0.1) return; last = t; shots++; shake = Math.max(shake, 0.16); snd(sg && shots % 2 ? "shotgun" : "cannon", o, 0.6);
      for (const d of dirs) { const m = o.clone().addScaledVector(d, 1).setY(o.y - 0.3), end = o.clone().addScaledVector(d, d === hd ? hit.at.distanceTo(o) : SPIN_R).setY(gy(o.x + d.x * 3, o.z + d.z * 3) + 0.4); if (d === dirs[0]) light(m, 3); tracer(m, end, 0.08, 0.14); puff(end, 3, dustOf(), { up: 3, s: 0.7 }); }
      if (hit) { left.delete(hit); if (!hit.ko) hurt(hit, hd, 1.6, { pose: "back" }); }
    }); await Promise.all(rain); return wait(0.8);
  }
  snd("lock", o); puff(o.clone().setY(gy(o.x, o.z) + 0.2), 8, dustOf(), { up: 2, s: 0.8 }); return wait(0.7);   // kärsä maassa: tykki osoittaa maahan eikä laukea
}

// ---- 1 Temput ----
const FULL = ["base", "shotguns", "rockets"];
const temput = {
  tab: "Temput", name: "Temput", pitch: "Asento on temppu. Sama tilanne, neljä ihan eri heittoa.", arena: "aamiainen", hide: ["cereal", "sugar", "butter"], view: [9.4, -1.6, 11, 23],
  moves: [["stand", "Jaloillaan", "yksi tarkka laukaus"], ["side", "Kyljellään", "kranaatit suojan yli"], ["back", "Selällään", "kaikki aseet kerralla"], ["nose", "Kärsällään", "syöksy päin possua"]],
  build() {
    this.open = add("ai", 14.6, -0.8, { yaw: 2.9 }); this.hid = add("ai", 10.8, -6.7, { yaw: -2.2, gear: ["shotguns"] }); this.pal = add("me", 9.8, 2.6, { yaw: 0.9, gear: ["mortar"], pose: "side" }); this.me = add("me", 6, 12.4, { gear: FULL }); hold(this.me, 8.6, 7.4);
    this.P = { stand: [4, 1.2], side: [5.4, -0.6], back: [11.8, -2.7], nose: [14.6, -0.8] }; this.line = arrow(); this.arc = arcLine(); this.rain = arcLine(16); this.big = area(SPIN_R, GOLD, 0.26); this.small = area(2, GOLD, 0.34); this.spot = area(1.25, 0xffffff, 0.12);
  },
  clear() { dim(this.line, this.arc, this.rain, this.big, this.small, this.spot); },
  show(k) {
    this.clear(); if (!k || busy) return; const [x, z] = this.P[k], e = this.open.at, h = this.hid.at, to = V(x, 0.8, z); this.arc.set(this.me.at.clone(), to, 4); this.me.pose = k; this.me.g.quaternion.copy(wq(poseQuat(k, PI / 2)));
    if (k !== "nose") this.spot.at(x, z); if (k === "stand") this.line.set(x + 1, z - 0.17, e.x - 0.9, e.z + 0.15, GOLD);
    if (k === "side") { this.small.at(h.x, h.z); this.rain.set(to, V(h.x, 0.3, h.z), 3.6); } if (k === "back") this.big.at(x, z); if (k === "nose") this.line.set(e.x + 0.6, e.z - 0.1, e.x + 4.4, e.z - 0.9, RED);
  },
  choose(k) { $("moves").dataset.busy = 1; this.play(k); },
  async play(k) {
    const { me, open } = this, [x, z] = this.P[k]; this.show(k); busy = true; await wait(0.45); dim(this.arc, this.spot);
    if (k !== "nose") { await fly(me, x, z, { h: 5, pose: k, yaw: k === "stand" ? yawTo(V(x, 0, z), open.at) : 0.5, turns: 1 }); await wait(0.2); this.clear(); if (k === "back") this.big.at(me.at.x, me.at.z); await act(me, k); this.clear(); }
    if (k === "nose") {
      this.clear(); held = null; const a = me.at.clone(), b = open.at.clone().add(V(-0.7, 0.5, 0.5)), q0 = me.g.quaternion.clone(), q1 = wq(poseQuat("stand", yawTo(a, b))).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -1.15));
      await run(0.95, (q) => { me.at.lerpVectors(a, b, q); me.at.y += 4 * 6 * q * (1 - q); me.g.quaternion.copy(q0).slerp(q1, smooth(q)); if (q > 0.35) puff(me.at, 1, 0xffffff, { v: 0.2, up: 0.2, s: 0.8, life: 0.4, g: 0 }); });
      snd("stomp", b); snd("clank", b); light(b, 3); shake = 0.7; puff(b, 16, 0xffe2a0, { v: 7, up: 5, s: 0.5, life: 0.4, g: 10, grow: 0 }); slow = 0.25; setTimeout(() => (slow = 1), 260); fly(me, 13.4, 0, { h: 1.6, pose: "side", yaw: 0.4, turns: 0 }); await hurt(open, V(0.98, 0, -0.18), 6.2, { h: 2.6, turns: 2 }); await wait(0.3);
    }
    await wait(1); again();
  },
};

// ---- 2 Ilmalaukaus ----
const ilma = {
  tab: "Ilmalaukaus", name: "Ilmalaukaus", pitch: "Possu pyörii hidastettuna, ja sinä painat liipaisinta. Rekyyli heittää sen uuteen paikkaan.", arena: "satama", view: [-3.4, -0.6, 14, 26],
  build() {
    this.foes = [add("ai", -10.8, 0.6, { yaw: -0.8, gear: ["broadside"] }), add("ai", 2.9, -5.1, { yaw: -2.3, gear: ["mortar"] })]; this.drums = A.items.filter((o) => o.key === "barrel" && o.x > 0).map((o) => ({ at: V(o.x, 0.6, o.z), o })); this.meshes = A.objs.children.filter((m) => m.userData.key === "barrel" && m.position.x > 0); this.meshes.forEach((m) => (m.visible = true)); this.boomed = false;
    this.me = add("me", -7, 13, {}); hold(this.me, -3, 9.4); this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0), glowM(0xff5a40)); this.dot = area(0.75, RED, 0.5); this.beam.visible = false; root.add(this.beam); this.air = null; hint("Napauta ja heitä");
  },
  press() {
    if (!this.air) { if (busy) return; busy = true; held = null; const vy = Math.sqrt(2 * G * 5.8), T = (2 * vy) / G; this.air = { v: V(0.2 / T, vy, -16.6 / T), w: 9.2, shots: 2, t: 0, yaw: PI / 2, D: 8 }; hint("Napauta, kun säde osuu possuun"); return; }
    const a = this.air; if (!a.shots || a.t < 0.12 || a.done) return; a.shots--; const m = muzzle(this.me), d = dirOf(a.yaw), t = a.lock; bang(this.me, a.end.clone()); snd("casing", m); a.v.x -= d.x * 6; a.v.z -= d.z * 6; a.v.y += 2.2; a.w *= 1.12; a.kick = 1; if (!a.shots) hint("");
    if (t?.o) this.boom(); else if (t) hurt(t, d, 3.4, { h: 2.2, pose: "back" }); else puff(a.end, 8, dustOf(), { up: 4, s: 0.8, g: 14 });
  },
  boom() { if (this.boomed) return; this.boomed = true; const p = V(5, 0.8, -6.7); blast(p, 1.4); this.meshes.forEach((m) => (m.visible = false)); for (const u of this.foes) { const d = u.at.clone().sub(p).setY(0); if (!u.gone && d.length() < 4.5) hurt(u, d.normalize(), 5.5, { h: 4, pose: "back", turns: 2 }); } },
  step(dt, real) {
    const a = this.air, me = this.me; if (!a || a.done) return; a.t += dt; const want = a.shots && a.t > 0.1 && !(a.v.y < 0 && me.at.y < 2) ? 0.24 : 0.75; slow += (want - slow) * Math.min(1, real * 9);
    a.v.y -= G * dt; me.at.addScaledVector(a.v, dt); a.yaw += a.w * dt; a.kick = Math.max(0, (a.kick || 0) - real * 3); me.g.quaternion.copy(wq(poseQuat("stand", a.yaw))).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 0.1 * Math.sin(a.t * 9) + a.kick * 0.6));
    // piippu laskee itse oikeaan kulmaan: pelaaja ajoittaa vain suunnan
    const d = dirOf(a.yaw), list = [...this.foes.filter((u) => !u.ko), ...(this.boomed ? [] : this.drums)]; let best = -1, near = null; for (const t of list) { const q = t.at.clone().sub(me.at).setY(0), c = q.normalize().dot(d); if (c > best) { best = c; near = t; } }
    const D = near && best > 0.5 ? Math.hypot(near.at.x - me.at.x, near.at.z - me.at.z) : 8; a.D += (D - a.D) * Math.min(1, real * 10); a.lock = near && Math.acos(clamp(best, -1, 1)) < Math.atan(1.45 / D) ? near : null;
    a.end = V(me.at.x + d.x * a.D, 0, me.at.z + d.z * a.D); a.end.y = on(a.end.x, a.end.z) ? 0.3 : -1.5; aimOf(me).rotation.z = -Math.atan2(me.at.y + 0.6 - a.end.y, a.D) - a.kick * 0.6; me.g.updateMatrixWorld(true);
    const m = muzzle(me), L = a.end.clone().sub(m), live = a.shots > 0; this.beam.visible = live; this.beam.position.copy(m); this.beam.quaternion.setFromUnitVectors(UP, L.clone().normalize()); this.beam.scale.set(a.lock ? 0.09 : 0.035, L.length(), a.lock ? 0.09 : 0.035); this.beam.material.color.setHex(a.lock ? GOLD : 0xff5a40); this.dot.at(a.end.x, a.end.z, a.lock ? GOLD : RED); this.dot.visible = live && a.end.y > 0;
    view.lookX = me.at.x * 0.55 + view.x * 0.45; view.lookZ = view.z - Math.max(0, me.at.y - 1) * 0.75; view.near = 0.94;
    const inside = on(me.at.x, me.at.z); if (a.v.y < 0 && me.at.y < (inside ? STYLES.stand.y + 0.05 : 0.4)) { a.done = true; dim(this.beam, this.dot); hint(""); aimOf(me).rotation.z = 0; slow = 1; view.lookZ = view.z; this.end(inside); }
  },
  async end(inside) { const me = this.me, v = this.air.v; me.yaw = this.air.yaw; if (inside) { land(me); await fly(me, me.at.x + v.x * 0.06, me.at.z + v.z * 0.06, { h: 0.8, pose: this.foes.every((u) => u.ko) ? "stand" : "side", turns: 0 }); } else await fly(me, me.at.x + v.x * 0.1, me.at.z + v.z * 0.1, { h: 0.05, turns: 0.5 }); await wait(1.3); again(); },
};

// ---- 3 Käännytys ----
// Törmäys kääntää possua osumakohdan mukaan ja laukaisee sen aseen. Se, johon laukaus osuu, ei enää laukea.
// Raaka fysiikka kääntäisi possua vain muutaman asteen ja sattumanvaraisesti, joten kääntö lasketaan säännöllä: TURN radiaania osuman sivusiirtymää kohti.
const TURN = 1.92, SNAP = 0.2, TOUCH = 1.3, WAIT = 0.25, ORDER = { len: "dir", dir: "spin" }, elBar = $("timer"), elBall = $("ball"); let lastP = 0;
const miss = (v) => Math.sign(v) * Math.max(0, Math.abs(offOf(v)) - OFF.near), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));   // vihreällä heitto on täsmälleen se, mitä tähtäys näytti
const kaannytys = {
  tab: "Käännytys", name: "Käännytys", pitch: "Törmää possuun, niin se kääntyy ja sen ase laukeaa. Jos heität ohi, oma possusi tekee sen, mihin asentoon se putoaa.", arena: "takapiha", hide: ["crate"], view: [6.8, -0.3, 10.5, 22, 7.6, 9],
  moves: [["stand", "Jaloillaan", "yksi ase, valitse"], ["side", "Kyljellään", "kranaatit suojan yli"], ["back", "Selällään", "kaikki aseet kerralla"], ["nose", "Kärsällään", "kova töytäisy, ei ammu"]],
  guns: [["base", "Tykki", "yksi, vaikka kaukaa"], ["shotguns", "Haulikot", "kaikki läheltä"]],
  build() {
    this.pal = add("me", 4, 5.6, { yaw: 0.95 }); const e1 = add("ai", 4.3, -4), e2 = add("ai", 11.8, 0.2), e3 = add("ai", 12.8, -4.6); this.foes = [e1, e2, e3]; for (const e of this.foes) set(e, e.at.x, e.at.z, yawTo(e.at, this.pal.at));
    this.me = add("me", 8, 9, { gear: FULL }); hold(this.me, 8, 7); this.lines = new Map([this.pal, e1, e2, e3].map((u) => [u, arrow()])); this.shot = arrow(0.4); this.mark = area(1.35, RED, 0.25); this.arc = arcLine(); this.rain = arcLine(14); this.spot = area(1.25, 0xffffff, 0.12); this.big = area(SPIN_R, GOLD, 0.22); this.small = area(1.7, GOLD, 0.34); this.cone = sector(CONE.r, CONE.half, GOLD, 0.24);
    this.B = { ...A, items: A.items.filter((o) => !gone(o.key, o.x)) }; A.simK ||= createSim(this.B, 6); this.style ||= "stand"; this.gun ||= "base"; this.aim = this.goal = null; this.bar = null; this.err = {}; this.choose(this.style); this.arm(this.gun); hint("Osoita possua ja napauta");
  },
  choose(k) { if (busy || this.bar) return; this.style = k; this.me.pose = k; this.me.g.quaternion.copy(wq(poseQuat(k, PI / 2))); [...$("moves").children].forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === k)); $("guns").classList.toggle("off", k !== "stand"); this.draw(); },
  arm(k) { if (busy || this.bar) return; this.gun = k; [...$("guns").children].forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === k)); this.draw(); },
  // Heiton tulos palkkien lukemilla: joko törmäys (u, uusi paikka ja suunta) tai laskeutumiskohta
  plan({ len = 0, dir = 0, spin = 0 } = {}) {
    const zone = STYLES[this.style].zone, hand = { x: this.handX(), y: 1.3, z: 7 }, D = V(this.aim.x - hand.x, 0, this.aim.z - hand.z).normalize(), side = V(-D.z, 0, D.x);
    const go = (a, b) => { const aim = { x: this.aim.x + D.x * a + side.x * b, z: this.aim.z + D.z * a + side.z * b }, f = flight(this.B, hand, aim, this.style), c = arc(this.B, hand, f), end = c.hit ? ((c.p.length - 1) / 60) * f.T : f.T, at = (t) => V(hand.x + f.v.x * t, hand.y + f.v.y * t - (G * t * (t + 1 / 120)) / 2, hand.z + f.v.z * t); let hit = null;
      for (let t = f.T * 0.12; t < end && !hit; t += f.T / 80) for (const u of pigs) if (u !== this.me && !u.gone && u.at.distanceTo(at(t)) < TOUCH) { const o = at(t).sub(u.at); hit = { u, t, lever: clamp(o.x * side.x + o.z * side.z, -1.15, 1.15) }; break; } return { aim, f, at, end, hit }; };
    const ideal = go(0, 0), r = go(miss(len), miss(dir)); Object.assign(r, { hand, zone, D, side, spin }); if (!r.hit) return r;
    const { u, lever } = r.hit, to = (l) => { let push = (this.style === "nose" ? 2.6 : 1.1) - Math.abs(l) * 0.6; const p = () => V(u.at.x + D.x * push, u.at.y, u.at.z + D.z * push); while (push > 0.2 && (!inArena(A, p().x, p().z, 1) || this.B.items.some((o) => o.h > 0.5 && hits(o, p().x, p().z, 0.8)))) push -= 0.2; return p(); };
    r.to = to(lever); r.yaw = u.yaw + lever * TURN + yawOf(spin, zone) * 0.6; let w = 1.8 * Math.tanh(lever * 5); const rest = () => V(u.at.x - D.x * 2.4 - side.x * w, 0, u.at.z - D.z * 2.4 - side.z * w); while (Math.abs(w) > 0.1 && this.B.items.some((o) => o.h > 0.3 && hits(o, rest().x, rest().z, 0.9))) w *= 0.8; r.rest = rest();   // oma possu kimpoaa sivuun, pois tulilinjalta
    if (ideal.hit?.u === u) { const l = ideal.hit.lever, y = u.yaw + l * TURN, t = pigs.filter((q) => q.side === "ai" && q !== u).map((q) => wrap(yawTo(to(l), q.at) - y)).reduce((a, d) => (Math.abs(d) < Math.abs(a) ? d : a), SNAP); if (Math.abs(t) < SNAP) r.yaw += t; }   // tähtäysapu: suunta napsahtaa Clauden possuun
    const world = pigs.filter((q) => q !== u && q !== this.me).concat({ at: r.rest, u: this.me, side: "me" }); r.ray = ray(r.to.x, r.to.z, r.yaw, u, 24, world); r.world = world; return r;
  },
  handX() { return clamp(this.aim.x, 7, 14.5); },
  draw(err) {
    dim(this.shot, this.mark, this.arc, this.rain, this.spot, this.big, this.small, this.cone, this.lines.get(this.pal)); const p = this.aim && this.plan(err), hit = p?.hit;
    for (const e of this.foes) { const me = hit?.u === e, r = me ? p.ray : ray(e.at.x, e.at.z, e.yaw, e, 24, pigs.filter((q) => q !== e && q !== this.me)), at = me ? p.to : e.at; this.line(e, at, me ? p.yaw : e.yaw, r, !p || me ? 1 : 0.6); }
    if (!p) return; held.x = this.handX(); const a = this.me.at.clone(), tEnd = hit ? hit.t : p.end; this.arc.path((k) => { const q = p.at(tEnd * k); q.x += (a.x - p.hand.x) * (1 - k); return q; });
    if (hit) { if (hit.u === this.pal) this.line(this.pal, p.to, p.yaw, p.ray, 1); const w = p.ray.who; if (w) this.mark.at(w.at.x, w.at.z, w.side === "ai" ? GOLD : RED); return; }
    const { x, z } = p.aim, sure = Math.abs(p.spin) <= p.zone; if (on(x, z)) this.spot.at(x, z); if (!sure || !on(x, z)) return; const me = this.me;   // kierre ohi vihreän: asento on arvoitus, joten vaikutusta ei luvata
    if (this.style === "stand" && this.gun === "shotguns") this.cone.at(x, z, coneAt(me, x, z).yaw); else if (this.style === "stand") { const t = inSight(me, x, z); if (t) { const d = dirOf(yawTo({ x, z }, t.at)); this.shot.set(x + d.x * 1.2, z + d.z * 1.2, t.at.x - d.x, t.at.z - d.z, GOLD); } }
    if (this.style === "side") { const t = nearest(foesOf(me), x, z); if (t) { this.small.at(t.at.x, t.at.z); this.rain.set(V(x, 0.8, z), V(t.at.x, 0.3, t.at.z), 4); } } if (this.style === "back") this.big.at(x, z);
  },
  line(u, at, yaw, r, op) { const d = dirOf(yaw), w = r.who; this.lines.get(u).set(at.x + d.x * 1.3, at.z + d.z * 1.3, r.x - (w ? d.x : 0), r.z - (w ? d.z : 0), w?.side === "ai" ? GOLD : RED, op); },
  // Possun päällä tai jalkojen juuressa osoitin tarkoittaa possua; sivusuunta valitsee osumakohdan. Tähtäys liukuu perässä.
  move(p) { if (busy || this.bar) return; let x = clamp(p.x, -3, 16.5), z = clamp(p.z, -10.5, 4.6); const u = pigs.filter((q) => q !== this.me && !q.gone && Math.abs(p.x - q.at.x) < 1.5 && p.z - q.at.z > -1.3 && p.z - q.at.z < 1.9).reduce((a, q) => (!a || Math.abs(q.at.x - p.x) < Math.abs(a.at.x - p.x) ? q : a), null); if (u) { z = u.at.z; x = u.at.x + clamp(p.x - u.at.x, -1.05, 1.05); } this.goal = { x, z }; if (!this.aim) { this.aim = { x, z }; hint(""); } },
  tap() { if (!this.bar) return busy; if (this.bar.done) return true; const b = this.bar, t = (performance.now() - b.t0) / 1000; if (t < WAIT * 0.8) return true; const v = ballAt(b.p, t - WAIT, SPEED), good = Math.abs(v) <= b.zone; this.err[b.kind] = v; this.ball(v); b.done = clock; elBar.classList.add("hit", good ? "good" : "bad"); sound.hit("table", 0.25, 0); this.draw(this.err); return true; },
  ball(v) { elBall.style.top = `${50 - v * 50}%`; },
  open(kind) { const zone = kind === "spin" ? STYLES[this.style].zone : GOOD, z = 50 - zone * 50; Object.assign($("zone").style, { top: `${z}%`, bottom: `${z}%` }); lastP = (lastP + 1 + Math.floor(Math.random() * (PATTERNS.length - 1))) % PATTERNS.length; elBar.dataset.kind = kind; elBar.classList.remove("hit", "good", "bad"); elBar.classList.add("on"); this.bar = { kind, zone, p: PATTERNS[lastP], t0: performance.now(), done: 0 }; this.ball(-1); },
  press() { if (busy || this.bar) return; if (!this.aim) this.move({ x: this.foes[0].at.x + 0.55, z: this.foes[0].at.z }); this.aim = { ...this.goal }; this.err = {}; $("moves").dataset.busy = $("guns").dataset.busy = 1; hint(""); this.open("len"); },
  step() {
    const b = this.bar; if (!b) { if (busy || !this.aim) return; const k = 1 - Math.exp(-frame * 22); this.aim.x += (this.goal.x - this.aim.x) * k; this.aim.z += (this.goal.z - this.aim.z) * k; return this.draw(); }
    if (b.done) { if (clock - b.done > 0.4) { if (ORDER[b.kind]) this.open(ORDER[b.kind]); else { this.bar = null; this.go(); } } return; }
    const t = (performance.now() - b.t0) / 1000, v = ballAt(b.p, t - WAIT, SPEED), g = smooth(Math.min(1, t / WAIT)); this.ball(v); this.draw({ ...this.err, [b.kind]: v * g });
  },
  async go() {
    busy = true; const p = this.plan(this.err), me = this.me, k = this.style, zone = p.zone; elBar.classList.remove("on"); dim(this.arc, this.spot, this.mark, this.shot, this.rain, this.big, this.small, this.cone); held = null; me.at.set(p.hand.x, p.hand.y, p.hand.z);
    if (p.hit) await this.ram(p); else {
      const list = pigs.filter((u) => u !== me && !u.gone).concat(me), r = A.simK.run(list.map((u) => ({ position: u.at.clone(), quaternion: u.g.quaternion.clone() })), list.length - 1, { hand: p.hand, aim: p.aim, style: k, yaw: PI / 2 + yawOf(p.spin, zone), spin: missOf(p.spin, zone) }), n = Math.max(1, r.frames.length - 24); let li = 0;
      await run(n / 120, (q) => { const i = Math.min(n - 1, Math.floor(q * n)), f = r.frames[i]; list.forEach((u, j) => { u.at.set(f[j * 7], f[j * 7 + 1], f[j * 7 + 2]); u.g.quaternion.set(f[j * 7 + 3], f[j * 7 + 4], f[j * 7 + 5], f[j * 7 + 6]); }); for (; li < r.log.length && r.log[li].step <= i; li++) if (r.log[li].speed > 2.5) land(me, Math.min(1, r.log[li].speed / 12)); });
      list.forEach((u, j) => { const f = V(1, 0, 0).applyQuaternion(u.g.quaternion), e = r.ends[j]; u.pose = e.pose; u.yaw = Math.atan2(-f.z, f.x); u.gone = e.fell; if (u !== me && e.pose !== "stand") { u.ko = true; dim(this.lines.get(u)); } });
      this.landed = me.gone ? "fell" : me.pose; if (!me.gone) { await wait(0.25); if (me.pose === "back") this.big.at(me.at.x, me.at.z); await act(me, me.pose, this.gun); dim(this.big); }
    }
    await wait(0.45); for (const f of this.foes) { if (f.ko || f.spent || f.gone) { dim(this.lines.get(f)); continue; } const d = dirOf(f.yaw), r = ray(f.at.x, f.at.z, f.yaw, f); dim(this.lines.get(f)); bang(f, V(r.x, 1, r.z)); if (r.who) await hurt(r.who, d, 2.6, { h: 1.8, pose: "back" }); else await wait(0.4); await wait(0.3); }
    dim(...this.lines.values()); await wait(1); again();
  },
  async ram(p) {
    const me = this.me, { u, t, lever } = p.hit, q0 = me.g.quaternion.clone(), tilt = new THREE.Quaternion().setFromAxisAngle(V(p.D.z, 0, -p.D.x), 0.9), p0 = u.at.clone(), y0 = u.yaw; this.landed = "ram";
    await run(t, (k) => { me.at.copy(p.at(t * k)); me.g.quaternion.copy(q0); if (this.style !== "stand") return; me.g.quaternion.premultiply(new THREE.Quaternion().slerp(tilt, smooth(k))); });
    const b = me.at.clone().lerp(u.at, 0.5); snd("clank", b); snd("thud", b, 1); snd("squeal", u.at, 0.5, 0.85); shake = 0.5; light(b, 3); u.flash = 0.7; puff(b, 14, 0xffe2a0, { v: 6, up: 4, s: 0.5, life: 0.4, g: 10, grow: 0 }); slow = 0.3; setTimeout(() => (slow = 1), 240); fly(me, p.rest.x, p.rest.z, { h: 1.5, pose: Math.abs(p.spin) <= p.zone ? this.style : "side", turns: 0 });
    await run(0.5, (k) => { const s = out3(k); u.yaw = y0 + (p.yaw - y0) * s; u.at.lerpVectors(p0, p.to, s); u.at.y = gy(u.at.x, u.at.z) + STYLES.stand.y + 2 * k * (1 - k); u.g.quaternion.copy(wq(poseQuat("stand", u.yaw))).premultiply(new THREE.Quaternion().setFromAxisAngle(V(p.D.z, 0, -p.D.x), 0.3 * Math.sin(k * PI))); this.line(u, u.at, u.yaw, ray(u.at.x, u.at.z, u.yaw, u, 24, p.world), 1); });
    snd("mineArm", u.at); await wait(0.12); dim(this.lines.get(u)); u.spent = true; const r = p.ray, who = r.who?.u || r.who; bang(u, V(r.x, 1, r.z)); if (who) { if (this.lines.has(who)) dim(this.lines.get(who)); await hurt(who, dirOf(u.yaw), 3, { h: 2, pose: "back" }); } else await wait(0.5);
  },
};

// ---- 4 Ketju ----
const ketju = {
  tab: "Ketju", name: "Ketju", pitch: "Osuma laukaisee possun aseen. Yksi hyvä heitto voi räjäyttää koko kentän.", arena: "rintama", view: [0.2, -0.8, 13, 26, 11.6],
  build() {
    const m1 = add("me", -8.2, 3.2), e1 = add("ai", 2.8, 3.6), e2 = add("ai", 8.7, -5), e3 = add("ai", -3.6, -6.3); this.crate = { at: V(-0.8, 0.5, -7.4), crate: true }; this.box = A.objs.children.find((o) => o.userData.key === "ammo" && o.position.z < 0); this.box.visible = true;
    this.next = new Map([[m1, e1], [e1, e2], [e2, this.crate], [e3, m1]]); for (const [u, t] of this.next) set(u, u.at.x, u.at.z, yawTo(u.at, t.at)); this.lines = new Map([...this.next.keys()].map((u) => [u, arrow(0.42)])); this.mark = area(1.35, GOLD, 0.3); this.boomR = area(3.6, RED, 0.16);
    this.me = add("me", 0, 11, { gear: ["shotguns", "helmet"] }); hold(this.me, 0, 9.4); this.arc = arcLine(); this.pick = m1; this.draw(); hint("Valitse, mihin possuun heität");
  },
  chain(u) { const out = []; let t = u; while (t && !out.includes(t) && !t.crate) { out.push(t); t = this.next.get(t); } return out; },
  draw() { const c = this.chain(this.pick); for (const [u, t] of this.next) { const d = t.at.clone().sub(u.at).setY(0).normalize(), i = c.indexOf(u); this.lines.get(u).set(u.at.x + d.x * 1.3, u.at.z + d.z * 1.3, t.at.x - d.x, t.at.z - d.z, i < 0 ? 0xd9cfc4 : GOLD, i < 0 ? 0.35 : 1); } const p = this.pick.at; this.mark.at(p.x, p.z); this.arc.set(this.me.at.clone(), V(p.x, p.y + 0.4, p.z), 4); if (held) held.x = clamp(p.x * 0.5, -6, 6); },
  step() { if (!busy) this.arc.set(this.me.at, V(this.pick.at.x, this.pick.at.y + 0.4, this.pick.at.z), 4); },
  move(p) { if (busy) return; const u = [...this.next.keys()].reduce((a, b) => (a.at.distanceTo(p) < b.at.distanceTo(p) ? a : b)); if (u !== this.pick) { this.pick = u; this.draw(); } },
  async go(u, d) {                                        // possuun osuu: ase laukeaa ensin, sitten possu lentää
    if (u.crate) { this.box.visible = false; blast(u.at, 1.6); slow = 0.4; setTimeout(() => (slow = 1), 420); for (const t of pigs) { const v = t.at.clone().sub(u.at).setY(0); if (!t.gone && t !== this.me && v.length() < 4.4) hurt(t, V(-0.55, 0, -0.84), 8, { h: 5, turns: 3 }); } return wait(1.2); }
    const t = this.next.get(u), p = V(t.at.x, t.at.y + 0.1, t.at.z), first = !d; u.flash = 1; snd("mineArm", u.at); await wait(0.16); if (!u.loaded || u.gone) return first ? 0 : hurt(u, d, 1.5); u.loaded = false; dim(this.lines.get(u)); const f = dirOf(u.yaw); bang(u, p); const nxt = this.go(t, f);
    if (first) fly(u, u.at.x - f.x * 0.9, u.at.z - f.z * 0.9, { h: 0.5, turns: 0 }); else hurt(u, d, 2, { h: 1.6, pose: "back" }); return nxt;
  },
  async press() { if (busy) return; busy = true; hint(""); const u = this.pick, p = u.at; dim(this.arc, this.mark); const L = p.clone().sub(this.me.at).setY(0).normalize(); await fly(this.me, p.x - L.x * 0.9, p.z - L.z * 0.9, { h: 5, pose: "stand", turns: 1, hop: 0 }); snd("clank", p); shake = 0.5; puff(p, 12, 0xffe2a0, { v: 6, up: 4, s: 0.5, life: 0.4, g: 10, grow: 0 }); fly(this.me, p.x - L.x * 3, p.z - L.z * 3, { h: 1.4, pose: "side", turns: 0 }); await this.go(u); await wait(1.4); again(); },
};

// ---- Kohtausten vaihto ----
const IDEAS = [temput, ilma, kaannytys, ketju], view = { x: 0, z: 0, w: 14, d: 26, lookX: 0, lookZ: 0, near: 1, sx: 0, sz: 0, sn: 1 };
const hint = (t) => { $("hint").textContent = t; $("hint").hidden = !t; };
function start(i) {
  gen++; jobs = []; slow = 1; busy = false; held = null; shake = 0; scene.remove(root); root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } }); root = new THREE.Group(); scene.add(root); pigs = []; bits.forEach((b) => { b.t = b.life; b.m.visible = false; });
  cur = IDEAS[i]; const a = ARENAS.find((x) => x.id === cur.arena); if (A !== a) { if (A) scene.remove(A.root); A = a; scene.add(buildArena(A)); }
  A.objs.children.forEach((o) => (o.visible = !gone(o.userData.key, o.position.x)));   // hide: esineet, jotka peittäisivät tapahtumat
  document.body.style.background = A.sky; hemi.color.setHex(A.hemi[0]); hemi.groundColor.setHex(A.hemi[1]); hemi.intensity = A.hemi[2]; sun.color.setHex(A.sun[0]); sun.intensity = A.sun[1]; sun.position.set(...A.sun[2]).multiplyScalar(1.7);
  [view.x, view.z, view.w, view.d, view.tall = view.w * 0.72, view.tx = view.x] = cur.view; if (innerWidth / innerHeight < 0.8) view.x = view.tx;   // tall ja tx: puolikas leveys ja keskikohta pystynäytöllä
  view.lookX = view.sx = view.x; view.lookZ = view.sz = view.z; view.near = view.sn = 1; hint(""); elBar.classList.remove("on", "hit", "good", "bad"); for (const id of ["moves", "guns"]) { $(id).innerHTML = (cur[id] || []).map(([k, n, t]) => `<button data-k="${k}"><b>${n}</b><span>${t}</span></button>`).join(""); $(id).hidden = !cur[id]; delete $(id).dataset.busy; } cur.build(); $("name").textContent = cur.name; $("pitch").textContent = cur.pitch;
  [...$("tabs").children].forEach((b, n) => b.setAttribute("aria-selected", n === i)); history.replaceState(null, "", `?i=${i + 1}`);
}
function again() { const g = gen; canvas.classList.add("dip"); setTimeout(() => { if (g === gen) start(IDEAS.indexOf(cur)); canvas.classList.remove("dip"); }, 240); }
$("tabs").innerHTML = IDEAS.map((s) => `<button role="tab">${s.tab}</button>`).join(""); [...$("tabs").children].forEach((b, i) => (b.onclick = () => { b.blur(); start(i); }));
const moveBtn = (e) => e.target.closest?.("button[data-k]");
$("moves").addEventListener("pointerover", (e) => { const b = moveBtn(e); if (b && !busy && e.pointerType !== "touch") cur.show?.(b.dataset.k); }); $("moves").addEventListener("pointerleave", () => { if (!busy) cur.show?.(null); }); $("moves").addEventListener("focusin", (e) => { if (!busy && moveBtn(e)) cur.show?.(moveBtn(e).dataset.k); });
$("moves").addEventListener("click", (e) => { const b = moveBtn(e); if (!b || busy) return; b.blur(); cur.choose(b.dataset.k); }); $("guns").addEventListener("click", (e) => { const b = moveBtn(e); if (b && !busy) { b.blur(); cur.arm(b.dataset.k); } });

// ---- Ohjaus ----
const caster = new THREE.Raycaster(), floor = new THREE.Plane(UP, -0.6), at = V(), groundAt = (e) => { caster.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), cam); return caster.ray.intersectPlane(floor, at) || at; };
addEventListener("pointerdown", () => { sound.unlock(); sound.claimMusic(); }, { capture: true }); addEventListener("keydown", () => { sound.unlock(); sound.claimMusic(); }, { capture: true });
canvas.addEventListener("pointermove", (e) => cur.move?.(groundAt(e)));
let tapped = false; canvas.addEventListener("pointerdown", (e) => { tapped = !!cur.tap?.(); if (tapped) return; cur.move?.(groundAt(e)); if (!cur.move) cur.press?.(); }); canvas.addEventListener("pointerup", () => { if (cur.move && !tapped) cur.press(); });   // osoitettavissa kohtauksissa heitto lähtee, kun sormi nousee
addEventListener("keydown", (e) => { if ((e.code === "Space" || e.code === "Enter") && !e.repeat && e.target === document.body) { e.preventDefault(); if (!cur.tap?.()) cur.press?.(); } });
const mute = () => { $("mute").setAttribute("aria-pressed", sound.prefs.muted); $("mute").setAttribute("aria-label", sound.prefs.muted ? "Palauta äänet" : "Mykistä"); }; sound.onChange(mute); mute(); $("mute").onclick = () => sound.set("muted", !sound.prefs.muted);

// ---- Ruudunpäivitys ----
let last = performance.now(), frame = 0, size = "";
function resize() { const s = `${innerWidth}x${innerHeight}`; if (s === size) return; size = s; R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.setViewOffset(innerWidth, innerHeight, 0, Math.round(innerHeight * 0.075), innerWidth, innerHeight); }   // alapalkki jää possun alle
function draw(dt) {
  frame = dt * slow; clock += dt; runJobs(frame); cur.step?.(frame, dt);
  if (held) { const { u, x, z } = held, k = 1 - Math.exp(-dt * 16); u.at.x += (x - u.at.x) * k; u.at.z += (z - u.at.z) * k; u.at.y = 1.3 + (reduce ? 0 : Math.sin(clock * 2.2) * 0.08); }
  for (const u of pigs) { u.flash = Math.max(0, u.flash - dt * 4); for (const m of u.p.mats) { m.emissive.setHex(0xffffff); m.emissiveIntensity = u.flash * 0.7; } }
  for (const b of bits) { if (b.t >= b.life) continue; b.t += frame; const k = b.t / b.life; b.v.y -= b.g * frame; b.m.position.addScaledVector(b.v, frame); b.m.scale.setScalar(b.s * (1 + b.grow * k)); b.m.material.opacity = 0.85 * (1 - k); if (k >= 1) b.m.visible = false; }
  chev.offset.x = (-clock * 1.1) % 1; lamp.intensity *= Math.exp(-dt * 11); shake *= Math.exp(-dt * 7);
  const t = Math.tan((cam.fov * PI) / 360), d = Math.max(view.d, (cam.aspect < 0.8 ? view.tall : view.w) / (t * cam.aspect)), k = 1 - Math.exp(-dt * 3); view.sx += (view.lookX - view.sx) * k; view.sz += (view.lookZ - view.sz) * k; view.sn += (view.near - view.sn) * k; const D = d * view.sn, s = reduce ? 0 : shake;
  cam.position.set(view.sx + rnd(-s, s) * 0.4, D * 0.6 + rnd(-s, s) * 0.4, view.sz + 1.5 + D * 0.8); cam.lookAt(view.sx + rnd(-s, s) * 0.2, 0, view.sz + 1.5); resize(); R.render(scene, cam);
}
const loop = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; draw(dt); requestAnimationFrame(loop); };
start(clamp((+new URLSearchParams(location.search).get("i") || 1) - 1, 0, 3)); requestAnimationFrame(loop);
window.__ideat = { px: (p) => { const v = V(p.x, p.y, p.z).project(cam); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; }, get cur() { return cur; }, get pigs() { return pigs; }, get busy() { return busy; }, get slow() { return slow; } };   // testejä varten
