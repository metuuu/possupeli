// Heiton mockup: tähtää, käännä, valitse asento, pysäytä palkit. Laskenta on heitto.js:ssä ja kentät areenat.js:ssä.
import * as THREE from "../../src/vendor/three.module.js";
import { makePigMesh, colorPig } from "../../src/js/pig-model.js";
import { GEAR, equip, spinAll } from "../../src/possusota/gear.js";
import { ARMS, STANDING, SPINNING } from "../../src/possusota/saannot.js";
import * as sound from "../../src/js/audio.js";
import { ARENAS, buildArena, inArena, hits, room } from "../../src/possusota/areenat.js";
import { STYLES, poseQuat, handOf, flight, arc, ground, missOf, createSim, PATTERNS, ballAt, whenAt } from "../../src/possusota/heitto.js";

const $ = (id) => document.getElementById(id), PI = Math.PI, canvas = $("view"), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const params = new URLSearchParams(location.search), cfg = { arena: params.get("a") || "takapiha", speed: 0.9, belt: false, fins: false };
await document.fonts?.load("800 90px 'Baloo 2'").catch(() => {});

// ---- Näyttämö ----
const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); R.shadowMap.enabled = true; R.shadowMap.autoUpdate = false; R.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, 0.3, 220), hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight();
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 21, bottom: -21, near: 1, far: 66 });
const fill = new THREE.DirectionalLight(0xffffff, 0.2); fill.position.set(5, 6, 14); scene.add(hemi, sun, fill);

// ---- Aseiden alueet: suunta possun nokasta, puolikas kulma, kantama. Isompi kenttä vaatii pidemmän kantaman. ----
const REACH = 1, D = PI / 180;
const AREA = { broadside: [[90, 25], [-90, 25]], shotguns: [[90, 40], [-90, 40]], harpoon: [[0, 45]], flamer: [[0, 50]], gatling: [[180, 75]], mortar: [[0, 180]], rifle: [[0, 180]] };
const guns = (u) => u.gear.filter((id) => GEAR[id].kind === "ase");
const EYE = { side: 0.55, back: 0.6, stand: 1.35, nose: 1.1, lean: 0.8 };
function sight(x0, z0, eye, a, max, y1 = eye) {
  const c = Math.cos(a), s = Math.sin(a), stops = (d) => {
    const x = x0 + c * d, z = z0 + s * d, y = eye + ((y1 - eye) * d) / max; if (A.h(x, z) > y || (!A.hole && !inArena(A, x, z))) return true;
    return A.items.some((o) => o.h && !o.thin && (o.y || 0) + o.h > y && (o.y || 0) + (o.lift || 0) < y && hits(o, x, z) && !hits(o, x0, z0));
  };
  for (let d = 0.3; d < max; d += 0.3) if (stops(d)) { let lo = d - 0.3, hi = d; for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (stops(m)) hi = m; else lo = m; } return lo; } // puolitus tekee alueen reunasta sileän
  return max;
}
// Montako vihollista ase tavoittaa paikasta (x, z)
function targets(u, id, x, z, yaw, style) {
  const eye = A.h(x, z) + EYE[style], r = (ARMS[id]?.r || 8);
  return units.filter((t) => t.side !== u.side && t.thrown && !t.fell).filter((t) => { const p = t.mesh.g.position, d = Math.hypot(p.x - x, p.z - z), a = Math.atan2(p.z - z, p.x - x); if (d > r) return false; const rel = ((a + yaw) / D + 900) % 360 - 180; return AREA[id].some(([c, h]) => Math.abs(((rel - c + 540) % 360) - 180) <= h || h >= 180) && sight(x, z, eye, a, d, p.y + 0.2) >= d; }).length;
}
const RAYS = 48, STEPS = 24, fans = Array.from({ length: 4 }, () => { const g = new THREE.BufferGeometry(), idx = []; for (let i = 0; i < RAYS; i++) for (let j = 0; j < STEPS; j++) { const k = i * (STEPS + 1) + j; idx.push(k, k + 1, k + STEPS + 1, k + 1, k + STEPS + 2, k + STEPS + 1); } g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((RAYS + 1) * (STEPS + 1) * 3), 3)); g.setIndex(idx); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 })); m.frustumCulled = false; m.visible = false; m.renderOrder = 2; scene.add(m); const e = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array((RAYS + 3) * 3), 3)), new THREE.LineBasicMaterial({ color: 0xffe2a0 })); e.frustumCulled = false; m.add(e); m.userData.edge = e; return m; });
// Missä possu on tai mihin se on menossa: ennen heittoa tähtäys, heiton jälkeen todellinen paikka, suunta ja asento
function stance(u) {
  if (!u.thrown) return { x: u.aim.x, z: u.aim.z, yaw: u.yaw, style: u.style };
  const p = u.mesh.g.position, f = V(1, 0, 0).applyQuaternion(u.mesh.g.quaternion); return { x: p.x, z: p.z, yaw: -Math.atan2(f.z, f.x), style: u.pose };
}
const can = (id, style) => (style === "stand" ? STANDING : style === "back" ? SPINNING.concat("rockets") : ["backgun", "tesla"]).includes(id);
const works = (id, style) => (style === "lean" ? false : can(id, style));
function drawFans(u) {
  fans.forEach((f) => (f.visible = false)); if (!u || u.fell) return; let n = 0; const { x, z, yaw, style } = stance(u);
  for (const id of guns(u)) if (works(id, style)) for (const [c, h] of AREA[id]) {
    const f = fans[n++], p = f.geometry.attributes.position, r = (ARMS[id]?.r || 8), eye = A.h(x, z) + EYE[style]; if (!f) return;
    for (let i = 0; i <= RAYS; i++) { const a = -yaw + (c - h + (2 * h * i) / RAYS) * D, L = sight(x, z, eye, a, r); for (let j = 0; j <= STEPS; j++) { const d = Math.min(L, (r * j) / STEPS), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; p.setXYZ(i * (STEPS + 1) + j, X, A.h(X, Z) + 0.08, Z); } }
    const e = f.userData.edge.geometry.attributes.position, end = RAYS * (STEPS + 1); for (let i = 0; i <= RAYS + 2; i++) { const k = i === 0 ? 0 : i === RAYS + 2 ? end : (i - 1) * (STEPS + 1) + STEPS; e.setXYZ(i, p.getX(k), p.getY(k) + 0.03, p.getZ(k)); } e.needsUpdate = true;
    p.needsUpdate = true; f.visible = true;
  }
}

// ---- Katkoviiva, haamupossu ja rengas ----
const DASH = 26, dashM = new THREE.MeshBasicMaterial({ color: 0xffffff }), dashes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.075, 1, 8), dashM, DASH); dashes.frustumCulled = false; scene.add(dashes);
const ghost = makePigMesh(), ghostM = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: true }); ghost.g.traverse((o) => { if (o.isMesh) { o.material = ghostM; o.castShadow = false; } }); scene.add(ghost.g);
const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.6, 64).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false })); ring.renderOrder = 4; scene.add(ring);
const cross = new THREE.Group(), crossM = new THREE.MeshBasicMaterial({ color: 0xff5a48, depthTest: false }); for (const a of [PI / 4, -PI / 4]) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.24, 0.06), crossM); m.rotation.z = a; m.renderOrder = 6; cross.add(m); } scene.add(cross);
const o3 = new THREE.Object3D(), Y = V(0, 1, 0), WHITE = 0xffffff, AMBER = 0xffc24a, RED = 0xff5a48;
let plan = null;
const wob = new THREE.Quaternion(), wobA = V();
function drawPlan(len = 0, dir = 0, live = false, spin = 0) {
  const u = cur; dashes.visible = ghost.g.visible = ring.visible = !!u; cross.visible = false; if (!u) return;
  const f = flight(A, u.hand, u.aim, u.style, len, dir), c = arc(A, u.hand, f), p = c.p, n = p.length - 1; plan = { f, ...c };
  const col = c.hit || f.out ? RED : c.tight ? AMBER : WHITE; dashM.color.setHex(col); ghostM.color.setHex(col === WHITE ? (u.side === "me" ? 0xffd3de : 0xc9e0ff) : col); ring.material.color.setHex(live ? 0x4fb466 : col);
  for (let i = 0; i < DASH; i++) { const a = p[Math.round((i / DASH) * n)], b = p[Math.round(((i + 0.55) / DASH) * n)], d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); o3.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); o3.scale.set(1, L || 0.001, 1); if (L) o3.quaternion.setFromUnitVectors(Y, d.normalize()); o3.updateMatrix(); dashes.setMatrixAt(i, o3.matrix); } dashes.instanceMatrix.needsUpdate = true;
  ghost.g.visible = !c.hit; ghost.g.position.set(f.x, f.y, f.z); ghost.g.quaternion.copy(poseQuat(u.style, u.yaw)); if (spin) ghost.g.quaternion.premultiply(wob.setFromAxisAngle(wobA.set(Math.cos(clock * 5), 0, Math.sin(clock * 5)), Math.abs(spin) * 1.3)); ring.position.set(u.aim.x, ground(A, u.aim.x, u.aim.z) + 0.12, u.aim.z);
  if (c.hit || f.out) { cross.visible = true; const e = p[n]; cross.position.set(e[0], Math.max(0.8, e[1]), e[2]); }
}

// ---- Pöly ja roiskeet ----
const bits = [], bitG = new THREE.SphereGeometry(0.16, 8, 6);
function puff(x, y, z, color, n, k = 1) { if (reduce) return; for (let i = 0; i < n; i++) { const m = new THREE.Mesh(bitG, new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.8 })), a = Math.random() * 2 * PI, s = (1 + Math.random() * 2.5) * k; m.position.set(x + Math.cos(a) * 0.5, y, z + Math.sin(a) * 0.5); m.scale.setScalar(0.5 + Math.random()); m.userData = { v: V(Math.cos(a) * s, (1 + Math.random() * 3) * k, Math.sin(a) * s), t: 0 }; scene.add(m); bits.push(m); } }
function updateBits(dt) { for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i], u = b.userData; u.t += dt; u.v.y -= 9 * dt; b.position.addScaledVector(u.v, dt); b.material.opacity = 0.8 * (1 - u.t / 0.7); if (u.t > 0.7) { scene.remove(b); b.material.dispose(); bits.splice(i, 1); } } }

// ---- Erä ----
const isTall = () => innerWidth / innerHeight < 0.8, EYE_Z = () => (isTall() ? 13 : 14), panMax = () => A.hw * (isTall() ? 0.8 : 0.45);
let snap = true, pan = 0; // pan: kameran sivuttaissiirtymä omalla heittovuorolla
let A = null, sim = null, units = [], order = [], turn = 0, cur = null, phase = "aim", t0 = 0, bar = null, res = {}, track = null, ti = 0, aiPlan = null, clock = 0, crane = 0;
const SQUAD = [["me", "Possu I", ["broadside", "helmet"]], ["ai", "Clauden possu I", ["broadside", "helmet"]], ["me", "Possu II", ["harpoon", "gatling"]], ["ai", "Clauden possu II", ["gatling"]]];
const DUST = { takapiha: 0xc9b07c, satama: 0xb9bab8, rintama: 0x8a725a, aamiainen: 0xfff6e2 };
function dress(u) { if (u.mesh) scene.remove(u.mesh.g); u.mesh = makePigMesh(); colorPig(u.mesh, u.side === "me" ? "pink" : "blue"); for (const id of [...u.gear, ...(u.side === "me" ? ["belt", "fins"].filter((k) => cfg[k]) : [])]) equip(u.mesh, id); u.mesh.g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); u.mesh.g.visible = false; scene.add(u.mesh.g); if (u.last) { u.mesh.g.position.copy(u.last.p); u.mesh.g.quaternion.copy(u.last.q); u.mesh.g.visible = !u.fell; } }
function newRound(id = cfg.arena) {
  if (A) scene.remove(A.root); A = ARENAS.find((a) => a.id === id) || ARENAS[0]; cfg.arena = A.id; scene.add(buildArena(A)); sim = A.sim ||= createSim(A);
  document.body.style.background = A.sky; hemi.color.setHex(A.hemi[0]); hemi.groundColor.setHex(A.hemi[1]); hemi.intensity = A.hemi[2]; sun.color.setHex(A.sun[0]); sun.intensity = A.sun[1]; sun.position.set(...A.sun[2]).multiplyScalar(1.7);
  for (const u of units) scene.remove(u.mesh.g); const s = A.spots.filter(([, z]) => z > 0)[0] || [0, 6];
  units = SQUAD.map(([side, name, gear]) => { const u = { side, name, gear, style: "stand", yaw: side === "me" ? PI / 2 : -PI / 2, aim: { x: s[0], z: s[1] }, thrown: false, fell: false }; dress(u); return u; });
  order = units; turn = 0; $("end").hidden = true; history.replaceState(null, "", `?a=${A.id}`); track = null; start();
}
const shadows = (u, on) => u.mesh.g.traverse((o) => { if (o.isMesh) o.castShadow = on; }); // kädessä oleva possu ei varjosta kenttää
const zoneOf = (u) => STYLES[u.style].zone * (u.side === "me" && cfg.belt && u.style === "stand" ? 1.7 : 1), sweep = (u) => cfg.speed * (u.side === "me" && cfg.fins ? 1.5 : 1);
function start() {
  cur = order[turn]; if (!cur) return finish(); res = {}; phase = "aim"; t0 = clock; track = null; $("bar").classList.remove("on", "hit", "good", "bad");
  const prev = units.filter((u) => u.side === cur.side && u.thrown).pop(); if (prev && cur.side === "me") { cur.style = prev.style; }
  if (cur.side === "ai") aiPlan = think(cur); else if (prev) { const free = A.spots.filter(([x, z]) => units.every((u) => !u.thrown || u.fell || Math.hypot(u.mesh.g.position.x - x, u.mesh.g.position.z - z) > 4)); if (free[0]) cur.aim = { x: free[0][0], z: free[0][1] }; }
  if (cur.side === "me") { pan = clamp(cur.aim.x * 0.4, -panMax(), panMax()); cur.hand = myHand(); } else cur.hand = handOf(A, "ai", cur.aim);
  shadows(cur, false); cur.mesh.g.visible = true; cur.mesh.g.position.set(cur.hand.x, cur.hand.y, cur.hand.z); cur.mesh.g.quaternion.copy(poseQuat(cur.style, cur.yaw)); refresh(); hud();
}
function finish() {
  cur = null; phase = "end"; drawPlan(); drawFans(null); hud(); $("end").hidden = false;
}
// Käsi kulkee kuvassa suoraan tähtäyspisteen alla, joten possu seuraa osoitinta
function myHand() { const h = handOf(A, "me", cur.aim), z = A.hd + EYE_Z(); return { ...h, x: clamp(pan + ((cur.aim.x - pan) * (h.z - z)) / (cur.aim.z - z), -A.hw, A.hw) }; }
function refresh() { cur.hand = cur.side === "me" ? myHand() : handOf(A, "ai", cur.aim); drawPlan(); drawFans(cur); }

// Claude: paikka, josta aseet yltävät viholliseen, ja asento, jossa ne toimivat
function think(u) {
  const foes = units.filter((t) => t.side !== u.side && t.thrown && !t.fell); let best = null, top = -1e9;
  for (let i = 0; i < 90; i++) {
    const [x, z] = i % 3 ? [(Math.random() * 2 - 1) * A.hw * 0.85, (Math.random() * 2 - 1) * A.hd * 0.8] : A.spots[Math.floor(Math.random() * A.spots.length)]; if (!inArena(A, x, z, 1.5) || room(A, x, z, 2) < 1.6 || units.some((t) => t.thrown && !t.fell && Math.hypot(t.mesh.g.position.x - x, t.mesh.g.position.z - z) < 3)) continue;
    const style = Math.random() < 0.5 ? "stand" : Math.random() < 0.5 ? "back" : "side", face = foes[0] ? -Math.atan2(foes[0].mesh.g.position.z - z, foes[0].mesh.g.position.x - x) : -PI / 2, yaw = face + AREA[guns(u)[0]][0][0] * D, aim = { x, z }, c = arc(A, handOf(A, "ai", aim), flight(A, handOf(A, "ai", aim), aim, style)); if (c.hit || c.tight) continue;
    const s = guns(u).reduce((n, id) => n + (can(id, style) ? 4 * targets(u, id, x, z, yaw, style) : -3), 0) + (style === "stand" ? 1 : 0) - (foes.length ? 0 : Math.abs(z + 3) * 0.1) + Math.random(); if (s > top) { top = s; best = { x, z, yaw, style }; }
  }
  best ||= { x: 0, z: -7, yaw: u.yaw, style: "side" }; u.aim = { x: best.x, z: best.z }; u.yaw = best.yaw; u.style = best.style;
  const e = () => clamp((Math.random() + Math.random() + Math.random() - 1.5) * 0.52, -0.9, 0.9); return { len: e(), dir: e(), spin: e() };
}

// ---- Palkit: pallo kulkee reunasta reunaan tasaisella nopeudella ----
const NEXT = { len: "dir", dir: "spin" }, WAIT = 0.25, GOOD = 0.18; // GOOD: vihreä alue pituudessa ja suunnassa, kierteessä se riippuu asennosta
// Seuraava kuvio jatkaa siitä, mihin viimeksi jäätiin, joten myös uusi erä alkaa eri kuviolla
let turnNo = 0; try { turnNo = +localStorage.getItem("possusota.kuvio") || 0; } catch { /* yksityinen tila */ }
const nextPattern = () => { const p = PATTERNS[turnNo % PATTERNS.length]; turnNo = (turnNo + 1) % PATTERNS.length; try { localStorage.setItem("possusota.kuvio", turnNo); } catch { /* yksityinen tila */ } return p; };
const ball = (sec) => ballAt(bar.p, sec - WAIT, bar.slow);
let ballWas = -1;
function placeBall(v) { const b = $("ball"), jump = reduce ? 0 : Math.min(0.9, Math.abs(v - ballWas) * 5); ballWas = v; b.style.top = `${50 - v * 50}%`; b.style.transform = `scale(${1 - jump * 0.35}, ${1 + jump})`; } // venyy vauhdissa
let folded = false;
function openBar(kind) {
  if (!folded) { folded = true; $("set").open = false; } // säädöt pois kentän päältä ensimmäisen heiton ajaksi
  const zone = kind === "spin" ? zoneOf(cur) : GOOD, z = 50 - zone * 50; Object.assign($("zone").style, { top: `${z}%`, bottom: `${z}%` });
  $("bar").dataset.kind = kind; $("bar").classList.add("on"); $("bar").classList.remove("hit", "good", "bad"); bar = { kind, zone, p: nextPattern(), slow: sweep(cur), t0: performance.now() }; ballWas = -1; phase = "bar"; placeBall(-1); drawFans(null); hud();
  if (cur.side === "ai") { const at = whenAt(bar.p, aiPlan[kind], bar.slow); bar.stopAt = WAIT + (at[Math.floor(Math.random() * Math.min(2, at.length))] ?? 0.5); }
}
function stopBar(stamp) {
  const sec = (stamp - bar.t0) / 1000; if (sec < WAIT * 0.8) return; const v = ball(sec), k = bar.kind; res[k] = v; placeBall(v); $("ball").style.transform = ""; $("bar").classList.add("hit", Math.abs(v) <= bar.zone ? "good" : "bad"); if (Math.abs(v) < bar.zone * 0.35) say("Täydellinen!"); sound.hit("table", 0.25, cur.side === "ai" ? 1 : 0);
  phase = "gap"; preview(); setTimeout(() => (NEXT[k] ? openBar(NEXT[k]) : release()), 380);
}
// Haamupossu näyttää jokaisen palkin vaikutuksen: pituus, suunta ja viimeisenä huojunta
const preview = (v = null) => { const at = (k) => (v !== null && bar.kind === k ? v : res[k] || 0); drawPlan(at("len"), at("dir"), true, at("spin")); };
function release() {
  const spin = missOf(res.spin, zoneOf(cur));
  shadows(cur, true);
  const list = units.filter((u) => u === cur || (u.thrown && !u.fell)), k = list.indexOf(cur);
  track = sim.run(list.map((u) => ({ position: u.mesh.g.position, quaternion: u.mesh.g.quaternion })), k, { hand: cur.hand, aim: cur.aim, style: cur.style, yaw: cur.yaw, len: res.len, dir: res.dir, spin }); Object.assign(track, { list, k, li: 0, done: 0 });
  ti = 0; phase = "fly"; drawPlan(res.len, res.dir, true); ghost.g.visible = false; $("bar").classList.remove("on", "hit", "good", "bad"); hud();
}
let sayT = 0; const say = (t, hold = 0.8) => { $("say").textContent = t; $("say").classList.add("on"); sayT = clock + hold; };
function put(u, f, i) { const o = i * 7; u.mesh.g.position.set(f[o], f[o + 1], f[o + 2]); u.mesh.g.quaternion.set(f[o + 3], f[o + 4], f[o + 5], f[o + 6]); }
function landed() {
  const T = track; phase = "rest"; t0 = clock; dashes.visible = ring.visible = cross.visible = false;
  T.list.forEach((u, i) => { const e = T.ends[i]; u.thrown = true; u.pose = e.pose; u.fell = e.fell; if (e.fell) u.mesh.g.visible = false; u.last = { p: u.mesh.g.position.clone(), q: u.mesh.g.quaternion.clone() }; }); drawFans(cur); hud();
  if (T.ends[T.k].fell) say("Putosi!", 1.6);
}

// ---- Ohjaimet ----
$("styles").innerHTML = Object.entries(STYLES).map(([k, s]) => `<button role="radio" data-s="${k}" aria-checked="false">${s.name}<div class="z"><i></i></div></button>`).join("");
$("arena").innerHTML = ARENAS.map((a) => `<button role="radio" data-v="${a.id}">${a.name.replace("Ei kenenkään maa", "Rintama")}</button>`).join("");
function hud() {
  const mine = cur?.side === "me", aiming = phase === "aim"; $("throw").hidden = !(mine && aiming); $("card").hidden = !cur; canvas.classList.toggle("idle", !(mine && aiming));
  $("order").innerHTML = order.map((u, i) => `<i class="${u.side}${i === turn ? " now" : i < turn ? " done" : ""}"></i>`).join("");
  for (const [id, v] of [["speed", cfg.speed], ["arena", cfg.arena]]) $(id).querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", b.dataset.v === String(v))); $("augs").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", cfg[b.dataset.v]));
  if (!cur) return; $("card").className = `pig box ${cur.side}`; $("who").textContent = cur.name;
  $("styles").querySelectorAll("button").forEach((b) => { const s = b.dataset.s, on = s === cur.style, z = STYLES[s].zone * (cfg.belt && s === "stand" ? 1.7 : 1) * 50; b.setAttribute("aria-checked", on); Object.assign(b.querySelector(".z i").style, { left: `${50 - z}%`, right: `${50 - z}%` }); });
}
const mineAim = () => cur?.side === "me" && phase === "aim";
function pose(k) { if (mineAim() && STYLES[k]) { cur.style = k; refresh(); hud(); } }
function spinBy(a) { if (mineAim()) { cur.yaw += a; refresh(); } }
$("styles").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pose(b.dataset.s); });
$("go").addEventListener("click", () => { if (mineAim()) openBar("len"); });
for (const [id, s] of [["ccw", 1], ["cw", -1]]) { let h; const b = $(id), stop = () => clearInterval(h); b.addEventListener("pointerdown", () => { spinBy(s * 0.1); clearInterval(h); h = setInterval(() => spinBy(s * 0.06), 33); }); for (const n of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(n, stop); b.addEventListener("click", (e) => { if (!e.detail) spinBy(s * 0.26); }); }
$("again").addEventListener("click", () => newRound());
$("arena").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b && phase !== "fly" && phase !== "gap") { $("bar").classList.remove("on", "hit", "good", "bad"); newRound(b.dataset.v); snap = true; } });
$("speed").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { cfg.speed = +b.dataset.v; hud(); } });

$("augs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; cfg[b.dataset.v] = !cfg[b.dataset.v]; for (const u of units) if (u.side === "me") { dress(u); if (u === cur) { u.mesh.g.visible = true; if (phase !== "rest") shadows(u, false); } } hud(); });

const ray = new THREE.Raycaster(), floor = new THREE.Plane(V(0, 1, 0), 0), at = V(), cast = (p) => ray.setFromCamera(new THREE.Vector2((p.x / innerWidth) * 2 - 1, 1 - (p.y / innerHeight) * 2), cam);
let mouse = null, drag = null; // mouse: osoittimen paikka kentän päällä, drag: painettuna oleva osoitin
function setAim(x, z) {
  x = clamp(x, 0.8 - A.hw, A.hw - 0.8); z = clamp(z, 0.8 - A.hd, A.hd - 0.8); let k = 1; if (!A.hole) while (k > 0.05 && !inArena(A, x * k, z * k, 0.8)) k -= 0.01;
  x *= k; z *= k; if (Math.abs(x - cur.aim.x) + Math.abs(z - cur.aim.z) < 0.004) return; cur.aim = { x, z }; refresh();
}
// Osoittimen alla oleva kohta. Kentän takana olevasta osoittimesta tulee kentän takareuna.
function aimAt(p) { cast(p); const { origin: o, direction: d } = ray.ray, far = d.z < 0 ? (-A.hd - o.z) / d.z : Infinity, hit = ray.ray.intersectPlane(floor, at) ? at.distanceTo(o) : Infinity, t = Math.min(far, hit); if (t < Infinity) setAim(o.x + d.x * t, o.z + d.z * t); }
const touchMode = (on) => document.body.classList.toggle("touch", on); touchMode(matchMedia("(hover: none)").matches);
// Palkki pysähtyy mistä tahansa painalluksesta, paitsi säädöistä
addEventListener("pointerdown", (e) => { sound.unlock(); touchMode(e.pointerType === "touch"); if (phase === "bar" && cur.side === "me" && !e.target.closest(".set")) { e.preventDefault(); e.stopPropagation(); stopBar(e.timeStamp || performance.now()); } }, { capture: true });
// Hiiri: liike tähtää, veto kääntää, napsautus heittää. Kosketus: veto kentällä tähtää, veto possusta kääntää.
canvas.addEventListener("pointerdown", (e) => { if (!mineAim() || e.button) return; canvas.setPointerCapture(e.pointerId); const p = { x: e.clientX, y: e.clientY }, touch = e.pointerType === "touch"; if (touch) mouse = null; cast(p); drag = { ...p, x0: p.x, y0: p.y, touch, turn: touch && ray.intersectObject(cur.mesh.g, true).length > 0 }; });
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "touch") mouse = { x: e.clientX, y: e.clientY }; if (!drag || !mineAim()) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.touch && !drag.turn && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
  drag.x = e.clientX; drag.y = e.clientY; if (!drag.touch) drag.turn = true; if (drag.turn) spinBy(dx * 0.013); else setAim(cur.aim.x + dx * 0.055, cur.aim.z + dy * 0.075);
});
canvas.addEventListener("pointerup", () => { const d = drag; drag = null; if (d && !d.touch && !d.turn && mineAim()) openBar("len"); });
canvas.addEventListener("pointercancel", () => (drag = null)); canvas.addEventListener("pointerleave", () => { if (!drag) mouse = null; });
canvas.addEventListener("wheel", (e) => { e.preventDefault(); spinBy(-clamp((e.deltaY || e.deltaX) * (e.deltaMode ? 0.05 : 0.0022), -0.24, 0.24)); }, { passive: false });
addEventListener("keydown", (e) => {
  if (e.target.closest?.(".set") && phase !== "bar") return;
  if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); if (e.repeat) return; sound.unlock(); if (phase === "bar" && cur.side === "me") stopBar(e.timeStamp || performance.now()); else if (mineAim()) openBar("len"); else if (phase === "end") newRound(); return; }
  if (!mineAim()) return; const mv = { ArrowLeft: [-0.4, 0], ArrowRight: [0.4, 0], ArrowUp: [0, -0.4], ArrowDown: [0, 0.4] }[e.key];
  if (mv) { e.preventDefault(); mouse = null; setAim(cur.aim.x + mv[0], cur.aim.z + mv[1]); } else if (e.key === "q") spinBy(0.12); else if (e.key === "e") spinBy(-0.12); else pose(Object.keys(STYLES)[e.key - 1]);
});

// ---- Kamera ----
const eye = V(0, 14, 30), look = V(), eyeG = V(), lookG = V();
// Kartta liukuu sivulle, kun osoitin (tai kosketuksella ja näppäimillä tähtäyspiste) on lähellä kuvan reunaa
const EDGE = 0.2, PAN = 17, probe = V();
function edgePan(dt) {
  if (drag?.turn) return; let sx = mouse?.x / innerWidth; if (!mouse) { probe.set(cur.aim.x, 0, cur.aim.z).project(cam); sx = (probe.x + 1) / 2; }
  const f = sx < EDGE ? sx / EDGE - 1 : sx > 1 - EDGE ? (sx - 1) / EDGE + 1 : 0, was = pan; pan = clamp(pan + Math.sign(f) * Math.min(1, Math.abs(f)) ** 1.5 * PAN * dt, -panMax(), panMax());
  if (mouse) aimAt(mouse); if (pan !== was) refresh();
}
let ratio = Math.min(devicePixelRatio, 2);
function fit() { R.setPixelRatio(ratio); R.shadowMap.needsUpdate = true; const w = innerWidth, h = innerHeight, tall = w < 821; R.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < 0.8 ? 56 : 38; cam.setViewOffset(w, h, 0, tall && w < h ? h * 0.13 : 0, w, h); cam.updateProjectionMatrix(); }
function camera(dt) {
  const tall = isTall();
  if ((phase === "aim" || phase === "bar" || phase === "gap") && cur) {
    if (cur.side === "me") { eyeG.set(pan, tall ? 13 : 11.5, A.hd + EYE_Z()); lookG.set(pan, 0, tall ? 2 : 4.5); }
    else { eyeG.set(0, tall ? 27 : 19, A.hd + (tall ? 20 : 13)); lookG.set(0, 0, -2.5); }
  } else if (phase === "fly" || phase === "rest") { const p = cur.mesh.g.position, near = phase === "rest" || ti / 120 > track.f.T ? 1 : 0; if (p.y > -3) { eyeG.set(p.x * 0.95, near ? 7 : 9.5, p.z + (near ? 10.5 : 13)); lookG.set(p.x, Math.max(0.4, p.y * 0.7), p.z - 0.6); } }
  else { eyeG.set(0, tall ? 34 : 24, A.hd + (tall ? 24 : 15)); lookG.set(0, 0, 3.5); }
  const k = snap || reduce ? 1 : 1 - Math.exp(-dt * (phase === "fly" ? 6 : phase === "aim" && cur?.side === "me" && clock - t0 > 0.9 ? 16 : 4)); snap = false; eye.lerp(eyeG, k); look.lerp(lookG, k); cam.position.copy(eye); cam.lookAt(look);
}
addEventListener("resize", fit);

// ---- Silmukka ----
const tq = new THREE.Quaternion(); // poseQuat palauttaa cannonin kvaternion, slerp vaatii threen oman
let last = performance.now(), shade = "", slow = 0, seen = 0;
// Hidas laite: piirtotarkkuus laskee, kunnes kuva kulkee vähintään noin 50 kertaa sekunnissa
function pace(ms) { if (ms > 250) return; slow += ms; if (++seen < 45) return; const avg = slow / seen; slow = seen = 0; if (avg > 20 && ratio > 1 && phase !== "bar") { ratio = Math.max(1, ratio - 0.25); fit(); } }
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); pace((now - last)); last = now; clock += dt;
  if (A.tick) { if (phase === "rest" || phase === "end") crane += dt * 2.2; A.tick(reduce ? 0 : clock, crane); }
  if (cur && (phase === "aim" || phase === "bar" || phase === "gap")) {
    const g = cur.mesh.g, k = 1 - Math.exp(-dt * 24); g.position.lerp(V(cur.hand.x, cur.hand.y + (reduce || phase !== "aim" ? 0 : Math.sin(clock * 2.2) * 0.08), cur.hand.z), k); g.quaternion.slerp(tq.copy(poseQuat(cur.style, cur.yaw)), k);
    if (mineAim()) edgePan(dt);
    if (cur.side === "ai" && phase === "aim" && clock - t0 > 1.3) openBar("len");
  }
  if (phase === "bar") { const sec = (now - bar.t0) / 1000; if (bar.stopAt && sec >= bar.stopAt) stopBar(bar.t0 + bar.stopAt * 1000); else { const v = ball(sec); placeBall(v); preview(v); } }
  if (phase === "fly") {
    ti += dt * 120; const T = track; if (T.touch >= 0 && ti > T.touch) dashes.visible = cross.visible = false; const end = T.frames.length - 1, i = Math.min(end, Math.floor(ti)); T.list.forEach((u, j) => put(u, T.frames[i], j));
    for (; T.li < T.log.length && T.log[T.li].step <= i; T.li++) { const h = T.log[T.li], p = T.list[h.a].mesh.g.position; sound.hit(h.b < 0 ? "table" : "pigs", Math.min(1, h.speed / 14), T.list[h.a].side === "ai" ? 1 : 0); if (h.speed > 3) puff(p.x, Math.max(0.1, p.y - 0.6), p.z, DUST[A.id], h.speed > 8 ? 8 : 3); }
    if (A.hole && !T.splash && cur.mesh.g.position.y < -1.1) { T.splash = true; const p = cur.mesh.g.position; puff(p.x, -1, p.z, 0xbfe6ee, 34, 2.2); }
    if (T.ends[T.k].fell && cur.mesh.g.position.y < -9) ti = end; if (Math.floor(ti) >= end) { T.list.forEach((u, j) => put(u, T.frames[end], j)); landed(); }
  }
  if (phase === "rest") { if (clock - t0 > 1.9) { turn++; start(); } }
  if (sayT && clock > sayT) { $("say").classList.remove("on"); sayT = 0; }
  updateBits(dt); spinAll(scene, dt * 0.15); camera(dt);

  // Varjot piirretään uudelleen vain, kun jokin liikkuu: palkkien aikana kaikki on paikallaan ja pallo kulkee sulavasti
  let sig = crane.toFixed(2) + A.id; for (const u of units) { if (u === cur && phase !== "fly" && phase !== "rest") continue; const { position: p, quaternion: q, visible: v } = u.mesh.g; sig += `${v}${p.x.toFixed(2)},${p.y.toFixed(1)},${p.z.toFixed(2)},${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)};`; } if (sig !== shade) { shade = sig; R.shadowMap.needsUpdate = true; }
  R.render(scene, cam); requestAnimationFrame(loop);
}
fit(); newRound(); window.__h = { cfg, R, scene, cam, sun, loop, get units() { return units; }, get pan() { return pan; }, get phase() { return phase; }, get cur() { return cur; }, whenAt, WAIT, get bar() { return bar; }, get track() { return track; }, get res() { return res; }, stopBar, refresh, get A() { return A; } };
requestAnimationFrame(loop);
