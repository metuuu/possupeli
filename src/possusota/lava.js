// Taistelun näyttämö: valot, savu, merkit kentällä, possut ja niiden lennot, kamera ja piirtosilmukka.
import * as THREE from "../vendor/three.module.js";
import { makePigMesh, colorPig } from "../js/pig-model.js";
import { equip, inner, makeMine, spinAll } from "./gear.js";
import { face } from "./ilme.js";
import { fx } from "./aseaanet.js";
import { ARENAS, buildArena, inArena } from "./areenat.js";
import { STYLES, poseQuat, ground } from "./heitto.js";

const PI = Math.PI, canvas = document.getElementById("view"); export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a), smooth = (k) => k * k * (3 - 2 * k), out3 = (k) => 1 - (1 - k) ** 3, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const GOLD = 0xffb52e, RED = 0xff4a38, G = 30;

// ---- Näyttämö ----
export const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
export const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, 0.3, 220), hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight();
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 21, bottom: -21, near: 1, far: 66 });
const fill = new THREE.DirectionalLight(0xffffff, 0.2); fill.position.set(5, 6, 14); const lamp = new THREE.PointLight(0xff9a40, 0, 12); scene.add(hemi, sun, fill, lamp);
export let A = null, root = new THREE.Group(), pigs = [], clock = 0, frame = 0, gen = 0; let slow = 1, shake = 0; scene.add(root);
export const slowMo = (k, ms) => { slow = k; setTimeout(() => (slow = 1), ms); }, quake = (k) => (shake = Math.max(shake, k));
export const gy = (x, z) => ground(A, x, z), on = (x, z) => inArena(A, x, z);

// ---- Aikajana: run kestää dur sekuntia peliaikaa. Kohtauksen vaihto tyhjentää kaikki. ----
let jobs = [];
export const run = (dur, fn) => new Promise((ok) => jobs.push({ t: 0, dur, fn, ok })), wait = (s) => run(s);
function runJobs(dt) { const g = gen; for (const j of [...jobs]) { j.t += dt; const k = Math.min(1, j.t / j.dur); j.fn?.(k, j.t); if (g !== gen) return; if (k >= 1) { jobs.splice(jobs.indexOf(j), 1); j.ok(); } } }
export const pan = (p) => clamp((p.x - view.x) / 14, -0.8, 0.8), snd = (name, p, k = 1, x = 1) => fx.play(name, pan(p), k, x);

// ---- Savu, roiskeet, välähdykset ----
const bitG = new THREE.SphereGeometry(0.16, 8, 6), bits = Array.from({ length: 220 }, () => { const m = new THREE.Mesh(bitG, new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false })); m.visible = false; scene.add(m); return { m, v: V(), t: 1, life: 1, s: 1, g: 9, grow: 0 }; }); let bitI = 0;
export function puff(p, n, color, { v = 2.5, up = 2, s = 1, life = 0.7, g = 6, grow = 0.6, r = 0.3 } = {}) {
  if (reduce) n = Math.ceil(n / 3);
  for (let i = 0; i < n; i++) { const b = bits[bitI++ % bits.length], a = rnd(0, 2 * PI), q = rnd(0.3, 1) * v; b.m.position.set(p.x + Math.cos(a) * r, p.y + rnd(0, r), p.z + Math.sin(a) * r); b.m.material.color.setHex(color); b.v.set(Math.cos(a) * q, rnd(0.4, 1) * up, Math.sin(a) * q); Object.assign(b, { t: 0, life: life * rnd(0.7, 1.2), s: s * rnd(0.6, 1.3), g, grow }); b.m.visible = true; }
}
export const MEAT = [0xb8293a, 0xe0647a, 0x8e1626], dustOf = () => ({ takapiha: 0xc9b07c, satama: 0xb9bab8, rintama: 0x8a725a, aamiainen: 0xfff6e2, raha: 0xc9b07c })[A.id];
const glowM = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
export function light(p, k, color = 0xff9a40) { lamp.position.copy(p).y += 0.8; lamp.color.setHex(color); lamp.intensity = A.id === "aamiainen" ? k * 0.35 : k; }
export const once = (m, dur, fn) => { root.add(m); return run(dur, (k) => { fn(k); if (k >= 1) { root.remove(m); m.geometry.dispose(); m.material.dispose(); } }); };
export function tracer(a, b, w = 0.07, dur = 0.2, color = 0xffe7a0) { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(w, w, d.length(), 8), glowM(color)); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); once(m, dur, (k) => { m.material.opacity = 1 - k; m.scale.x = m.scale.z = 1 - k * 0.7; }); }
export function blast(p, k = 1) {
  const c = p.clone(); snd("boom", c, k); light(c, 5 * k); shake = Math.max(shake, 0.5 * k); const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 2), glowM(0xffa040)); m.position.copy(c); once(m, 0.32, (t) => { m.scale.setScalar(1 + out3(t) * 4 * k); m.material.opacity = 1 - t; });
  const w = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-PI / 2), glowM(0xffe2b0)); w.position.set(c.x, gy(c.x, c.z) + 0.15, c.z); once(w, 0.45, (t) => { w.scale.setScalar(0.5 + out3(t) * 5 * k); w.material.opacity = 0.8 * (1 - t); });
  puff(c, 16, 0x4a3f40, { v: 4 * k, up: 5 * k, s: 2.6, life: 1, g: 2, grow: 1.6 }); puff(c, 14, dustOf(), { v: 5 * k, up: 7 * k, s: 0.9, life: 0.8, g: 18, grow: 0 });
}

// ---- Merkit kentällä: nuoliviiva, alue ja rengas ----
const chev = (() => { const c = document.createElement("canvas"); c.width = 64; c.height = 64; const x = c.getContext("2d"); x.fillStyle = "rgba(255,255,255,.3)"; x.fillRect(0, 0, 64, 64); x.strokeStyle = "#fff"; x.lineWidth = 13; x.beginPath(); x.moveTo(14, -6); x.lineTo(46, 32); x.lineTo(14, 70); x.stroke(); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; })();
const SEG = 48;
export function arrow(w = 0.55) {
  const g = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < SEG; i++) ix.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array((SEG + 1) * 4), 2)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: chev, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.frustumCulled = false; m.renderOrder = 2; m.visible = false; root.add(m);
  m.set = (x0, z0, x1, z1, color, op = 0.95) => {
    const L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (-(z1 - z0) / L) * w, nz = ((x1 - x0) / L) * w, p = g.attributes.position, t = g.attributes.uv;
    for (let i = 0; i <= SEG; i++) { const k = i / SEG, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k; for (const s of [0, 1]) { const X = x + nx * (s * 2 - 1), Z = z + nz * (s * 2 - 1); p.setXYZ(2 * i + s, X, gy(X, Z) + 0.12, Z); t.setXY(2 * i + s, (k * L) / 1.15, s); } }
    p.needsUpdate = t.needsUpdate = true; m.material.color.setHex(color); m.material.opacity = op; m.visible = true;
  }; return m;
}
export function area(r, color, op = 0.3) { const g = new THREE.Group(), f = new THREE.Mesh(new THREE.CircleGeometry(r, 64).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })), e = new THREE.Mesh(new THREE.RingGeometry(r - 0.09, r, 64).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false })); g.add(f, e); g.visible = false; g.at = (x, z, c) => { g.position.set(x, gy(x, z) + 0.13, z); if (c) { f.material.color.setHex(c); e.material.color.setHex(c); } g.visible = true; }; root.add(g); return g; }
// Haulikon keila: sektori possusta suuntaan yaw
export function sector(rad, half, color, op = 0.3) { const g = new THREE.Group(), f = new THREE.Mesh(new THREE.CircleGeometry(rad, 48, -half, 2 * half).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })), e = new THREE.Mesh(new THREE.RingGeometry(rad - 0.09, rad, 48, 1, -half, 2 * half).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false })); g.add(f, e); g.visible = false; root.add(g); g.at = (x, z, yaw) => { g.position.set(x, gy(x, z) + 0.1, z); g.rotation.y = yaw; g.visible = true; }; return g; }
const dotG = new THREE.SphereGeometry(0.11, 10, 8);
export function arcLine(n = 22) { const m = new THREE.InstancedMesh(dotG, new THREE.MeshBasicMaterial({ color: 0xffffff }), n), o = new THREE.Object3D(); m.frustumCulled = false; m.visible = false; root.add(m); m.set = (a, b, h) => { for (let i = 0; i < n; i++) { const k = (i + 1) / (n + 1); o.position.lerpVectors(a, b, k); o.position.y += 4 * h * k * (1 - k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; m.visible = true; }; m.path = (fn) => { for (let i = 0; i < n; i++) { o.position.copy(fn((i + 1) / (n + 1))); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.instanceMatrix.needsUpdate = true; m.visible = true; }; return m; }

// ---- Savupilvi: pehmeitä hattaroita possun ympärillä. k kasvaa ja hälvenee liukuen. ----
export const wisp = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"); for (let i = 0; i < 26; i++) { const a = i * 2.4, d = 30 * Math.sqrt(i / 26), px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d, r = 30 - d * 0.35, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, "rgba(255,255,255,.2)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } return new THREE.CanvasTexture(c); })();
export function cloud() {
  const g = new THREE.Group(), lumps = Array.from({ length: 22 }, (_, i) => { const top = i > 13, a = (i / (top ? 8 : 14)) * 2 * PI + (top ? 0.4 : 0), m = new THREE.SpriteMaterial({ map: wisp, color: [0xf4f0f1, 0xe2dcdf, 0xd2cbd0][i % 3], transparent: true, depthWrite: false, rotation: i * 1.7 }), o = new THREE.Sprite(m); o.renderOrder = 5; g.add(o); return { o, m, a, r: top ? 0.8 : 1.65 + (i % 2) * 0.35, y: top ? 1.75 : 0.95 + (i % 3) * 0.18, s: top ? 2.5 : 2.7 + (i % 3) * 0.35, w: i % 2 ? 0.16 : -0.12 }; }); g.visible = false; g.k = 0; root.add(g);
  g.step = (at, want, dt, op = 0.85) => { g.k += ((want ? 1 : 0) - g.k) * (1 - Math.exp(-dt * (want ? 6 : 2.6))); g.visible = g.k > 0.02; if (!g.visible) return; if (want) g.position.set(at.x, gy(at.x, at.z), at.z); const w = want ? g.k : 1 + (1 - g.k) * 0.8; for (const l of lumps) { const a = l.a + clock * 0.16, b = reduce ? 0 : Math.sin(clock * 1.1 + l.a * 3) * 0.1; l.m.opacity = op * Math.min(1, g.k * 1.1); l.m.rotation += dt * l.w; l.o.position.set(Math.cos(a) * l.r * w, l.y + b + (want ? 0 : (1 - g.k) * 1.4), Math.sin(a) * l.r * w); l.o.scale.setScalar(l.s * (0.4 + 0.6 * w) * (1 + b * 0.5)); } }; return g;
}
export function mine(x, z, color) { const g = makeMine(), lit = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color })), halo = new THREE.Mesh(new THREE.CircleGeometry(0.3, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false })); lit.position.y = 0.1; halo.position.y = -0.015; g.add(lit, halo); halo.onBeforeRender = () => (halo.material.opacity = reduce ? 0.6 : 0.55 + 0.3 * Math.sin(clock * 4)); g.scale.setScalar(2.1); g.position.set(x, gy(x, z) + 0.08, z); g.traverse((o) => { if (o.isMesh && o !== halo) o.castShadow = true; }); root.add(g); return g; }

// ---- Possut ----
export const yawTo = (a, b) => -Math.atan2(b.z - a.z, b.x - a.x), dirOf = (yaw) => V(Math.cos(yaw), 0, -Math.sin(yaw)), wq = (q) => new THREE.Quaternion(q.x, q.y, q.z, q.w);
export function add(side, gear, face0 = side === "me" ? "happy" : "evil") {
  const p = makePigMesh(); colorPig(p, side === "me" ? "pink" : "blue"); face(p, face0, { blue: side === "ai" }); p.gear = gear; gear.forEach((id) => equip(p, id)); p.g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const u = { p, g: p.g, side, gear, yaw: side === "me" ? PI / 2 : -PI / 2, pose: "stand", flash: 0, gone: false, at: p.g.position }; root.add(p.g); pigs.push(u); return u;
}
export function set(u, x, z, yaw = u.yaw, pose = u.pose) { u.yaw = yaw; u.pose = pose; u.g.position.set(x, gy(x, z) + STYLES[pose].y, z); u.g.quaternion.copy(wq(poseQuat(pose, yaw))); }
// Heitto tai lento kaaressa. h: kuinka korkealle lähtöpaikasta, turns: kuperkeikat. Kentän ulkopuolelle päätyvä putoaa.
export async function fly(u, x, z, { h = 4, pose = "stand", yaw = u.yaw, turns = 1, hop = 0.45, axis = null } = {}) {
  u.flying = true; const a = u.at.clone(), q0 = u.g.quaternion.clone(), q1 = wq(poseQuat(pose, yaw)), off = !on(x, z), b = V(x, (off ? 0 : gy(x, z)) + STYLES[pose].y, z), dx = b.x - a.x, dz = b.z - a.z, ax = axis || V(dz, 0, -dx).normalize(), r = new THREE.Quaternion();
  const vy = Math.sqrt(2 * G * Math.max(h, b.y - a.y + 0.2)), T = (vy + Math.sqrt(vy * vy + 2 * G * (a.y - b.y))) / G; u.pose = pose; u.yaw = yaw;
  const move = (t) => { const k = t / T; u.at.set(a.x + dx * k, a.y + vy * t - (G * t * t) / 2, a.z + dz * k); u.g.quaternion.copy(q0).slerp(q1, smooth(Math.min(1, k))).premultiply(r.setFromAxisAngle(ax, turns * 2 * PI * k)); };
  await run(T, (k) => move(k * T));
  if (off) { u.gone = true; let wet = false; await run(1.1, (k) => { move(T + k * 1.1); if (!wet && u.at.y < -1.6) { wet = true; if (A.id === "satama") { puff(u.at, 22, 0xcfeaf0, { v: 3, up: 8, s: 1.1, life: 0.9, g: 16 }); snd("dirt", u.at); } snd("squeal", u.at, 0.9); } }); u.g.visible = false; return; }
  land(u, Math.min(1, h / 4)); await run(0.4, (k) => { const w = Math.sin(k * 2 * PI) * (1 - k) * 0.3; u.at.y = b.y + hop * Math.min(1, h / 3) * 4 * k * (1 - k); u.g.quaternion.copy(q1).premultiply(r.setFromAxisAngle(ax, w)); }); u.flying = false;
}
export function land(u, k = 1) { const p = V(u.at.x, gy(u.at.x, u.at.z) + 0.1, u.at.z); snd("thud", p, k); snd("grunt", p, 0.5, u.side === "me" ? 1 : 0.8); puff(p, 12, dustOf(), { v: 3.4, up: 1.4, s: 1.1, r: 0.8, g: 2 }); shake = Math.max(shake, 0.16 * k); }
// Aseen osat: turret kääntyy sivusuunnassa, aimOf kallistuu ja kantaa piipun, muzzle on piipun suu maailmassa
export const TIP = { backgun: V(0.72, 0, 0), rifle: V(1.55, 0.02, 0), mortar: V(0, 0.58, 0), gatling: V(-0.86, 0, 0), flamer: V(0.48, 0, 0), harpoon: V(0.55, 0, 0) };
export const gunOf = (u, id) => inner(u.p).getObjectByName(id), turret = (u, id) => gunOf(u, id)?.getObjectByName("yaw"), aimOf = (u, id) => { const g = gunOf(u, id); return g?.getObjectByName("aim") || g?.getObjectByName("tube"); }, muzzle = (u, id) => { u.g.updateMatrixWorld(true); return aimOf(u, id).localToWorld(TIP[id].clone()); };
export const restZ = (id) => (id === "mortar" ? -0.45 : 0);   // piipun kallistus levossa
export const topGun = (u) => ["backgun", "rifle", "mortar"].find((id) => u.gear.includes(id));
// Suuliekki: leimahdus, savurengas ja piipun rekyyli
export function flash(u, name, k = 1, m, gun = null) {
  snd(name, m, k); light(m, 4 * k); shake = Math.max(shake, 0.2 * k); const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34 * k, 1), glowM(0xffd890)); f.position.copy(m); once(f, 0.1, (t) => { f.scale.setScalar(1 + t * 1.3); f.material.opacity = 1 - t; }); puff(m, Math.round(9 * k), 0xe8dcd0, { v: 1.4, up: 1.1, s: 1.1 * k, life: 0.9, g: -1 });
  const a = gun && aimOf(u, gun); if (!a) return m; const x0 = (a.userData.x0 ??= a.position.x); run(0.3, (t) => { a.position.x = x0 - 0.3 * k * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8); }); return m;
}
// Näkyvä ammus: rautakuula, hauli tai muu pallo. h: kaaren korkeus, 0 = suoraan.
export function shot(a, b, { h = 0, speed = 34, dur = 0, r = 0.24, color = 0x2b2e33, trail = 1 } = {}) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.25 })); m.castShadow = true; m.position.copy(a); let last = 0;
  return once(m, dur || Math.max(0.09, a.distanceTo(b) / speed), (k) => { m.position.lerpVectors(a, b, k); m.position.y += 4 * h * k * (1 - k); if (trail && k - last > 0.07 && k < 0.95) { last = k; puff(m.position, 1, 0xe4dcd6, { v: 0.1, up: 0.15, s: 0.55, life: 0.4, g: 0, r: 0.04 }); } });
}
export const dim = (...m) => m.forEach((o) => (o.visible = false));

// ---- Kohtaus ja kuva ----
export const view = { x: 0, z: 0, w: 14, d: 30, sx: 0, sz: 0, lift: 0.075, rate: 4 };   // rate: kuinka nopeasti kamera siirtyy kohtaansa
export function setScene(id) {                            // taisteluareenan tunnus tai valmis areena (raha-areena)
  gen++; jobs = []; slow = 1; shake = 0; scene.remove(root); root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); root = new THREE.Group(); scene.add(root); pigs = []; bits.forEach((b) => { b.t = b.life; b.m.visible = false; });
  const a = id.build ? id : ARENAS.find((x) => x.id === id); if (A !== a) { if (A) scene.remove(A.root); A = a; scene.add(buildArena(A)); }
  document.body.style.background = A.sky; hemi.color.setHex(A.hemi[0]); hemi.groundColor.setHex(A.hemi[1]); hemi.intensity = A.hemi[2]; sun.color.setHex(A.sun[0]); sun.intensity = A.sun[1]; sun.position.set(...A.sun[2]).multiplyScalar(1.7);
}
export function drop(u) { root.remove(u.g); pigs = pigs.filter((v) => v !== u); }
const caster = new THREE.Raycaster(), floor = new THREE.Plane(UP, -0.6), hitAt = V();
export const groundAt = (x, y) => { caster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), cam); return caster.ray.intersectPlane(floor, hitAt) || hitAt; };
const pv = V(); export const px = (p, up = 0) => { pv.set(p.x, p.y + up, p.z).project(cam); return [((pv.x + 1) / 2) * innerWidth, ((1 - pv.y) / 2) * innerHeight]; };
// Kentän kohta p siirrettynä ruudulla dx, dy pikseliä: sormella vedetty possu kulkee yhtä pitkän matkan kuin sormi
export const slide = (p, dx, dy) => { const [x, y] = px({ x: p.x, y: 0.6, z: p.z }); return groundAt(x + dx, y + dy); };
// Montako pikseliä yksi kentän mitta sivusuunnassa on kohdassa p
export const scaleAt = (p) => px({ x: p.x + 1, y: p.y ?? 0.6, z: p.z })[0] - px({ x: p.x, y: p.y ?? 0.6, z: p.z })[0];
let size = "", last = performance.now();
function resize() { const s = `${innerWidth}x${innerHeight}:${view.lift}`; if (s === size) return; size = s; R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.setViewOffset(innerWidth, innerHeight, 0, Math.round(innerHeight * view.lift), innerWidth, innerHeight); }
let on1 = true, rate = 1; export const halt = () => (on1 = false), speed = (n) => (rate = n);     // loppunäkymä ottaa piirtäjän haltuunsa
export function play(step) {
  // speed(n): testeissä sama aikajana kulkee n-kertaisella nopeudella
  const advance = (dt) => {
    frame = dt * slow; clock += dt; runJobs(frame); step(frame, dt);
    for (const u of pigs) { u.flash = Math.max(0, u.flash - dt * 4); for (const m of u.p.mats) { m.emissive.setHex(0xffffff); m.emissiveIntensity = u.flash * 0.7; } }
    for (const b of bits) { if (b.t >= b.life) continue; b.t += frame; const k = b.t / b.life; b.v.y -= b.g * frame; b.m.position.addScaledVector(b.v, frame); b.m.scale.setScalar(b.s * (1 + b.grow * k)); b.m.material.opacity = 0.85 * (1 - k); if (k >= 1) b.m.visible = false; }
  };
  const loop = (now) => {
    if (!on1) return;
    const real = Math.min(0.05, (now - last) / 1000); last = now; for (let i = 0; i < rate; i++) advance(real); const dt = real;
    spinAll(root, dt); chev.offset.x = (-clock * 1.1) % 1; lamp.intensity *= Math.exp(-dt * 11); shake *= Math.exp(-dt * 7);
    const t = Math.tan((cam.fov * PI) / 360), D = Math.max(view.d, view.w / (t * cam.aspect)), k = 1 - Math.exp(-dt * view.rate), s = reduce ? 0 : shake; view.sx += (view.x - view.sx) * k; view.sz += (view.z - view.sz) * k;
    cam.position.set(view.sx + rnd(-s, s) * 0.4, D * 0.6 + rnd(-s, s) * 0.4, view.sz + D * 0.8); cam.lookAt(view.sx + rnd(-s, s) * 0.2, 0, view.sz); resize(); R.render(scene, cam); requestAnimationFrame(loop);
  }; requestAnimationFrame(loop);
}
