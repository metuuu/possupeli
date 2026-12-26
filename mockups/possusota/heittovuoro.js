// Heittovuoro-mockup: tyhjä kenttä, possut yksi kerrallaan, yksi ajoituspalkki koko heitolle. Säännöt ovat saanto.js:ssä, kuva ja liikkeet lava.js:ssä.
import * as THREE from "../../src/vendor/three.module.js";
import { makePigMesh } from "../../src/js/pig-model.js";
import { inner, SPRING_H } from "../../src/possusota/gear.js";
import { picture as drawn } from "../../src/possusota/kuvat.js";
import * as sound from "../../src/js/audio.js";
import { inArena } from "../../src/possusota/areenat.js";
import { STYLES, OFF, offOf, yawOf, poseQuat, flight, handOf, createSim, PATTERNS, SPEED, ballAt } from "../../src/possusota/heitto.js";
import * as L from "./lava.js";
import { createRules, errorOf, zoneOf, far, angle, HP, SPIN, SHOT, REACH, TOUCH, SNAP, LOB, FALL, MINES, actsOf as actsFor, armed } from "./saanto.js";

const { V, clamp, rnd, smooth, out3, wrap, wq, dirOf, run, wait, snd, puff, GOLD, RED, view, gy, on } = L, $ = (id) => document.getElementById(id), PI = Math.PI, canvas = $("view"), Q = () => new THREE.Quaternion();
const TEAMS = [{ me: [["base", "mines", "springs"], ["rifle", "blade", "smoke"]], ai: [["base", "shotguns"], ["base", "smoke", "belt"]] }, { me: [["base", "shotguns", "belt"], ["base", "rockets", "smoke"]], ai: [["rifle", "gyro"], ["base", "blade", "mines"]] }], FIELDS = ["takapiha", "satama", "aamiainen", "rintama"];
let mode = "fight", rules = null, sim = null, phase = "off", active = 0, me = null, aimP = null, goalP = null, plan = null, bar = null, release = null, games = 0, touch = matchMedia("(pointer: coarse)").matches, lastPat = -1, mines = [];
const pigs = () => L.pigs, bench = (side) => pigs().filter((u) => u.side === side && u.where === "bench" && !u.gone), field = () => pigs().filter((u) => u.where === "field" && !u.gone);
const stateOf = (u) => ({ u, side: u.side, x: u.at.x, z: u.at.z, pose: u.pose, yaw: u.yaw, loaded: u.loaded, hp: u.hp, gear: u.gear, gun: u.gun, smoke: !!u.smoke }), world = () => Object.assign(field().map(stateOf), { mines });

// ---- Kuvat asennoista ja possuista: samat kuin pelissä (kuvat.js) ----
const picture = (u, pose, gun) => drawn({ side: u.side, gear: u.gear.map((id) => (id === "base" ? "backgun" : id)) }, pose, pose === "stand" || pose === "side" ? (gun === "base" ? "backgun" : gun) : "");
const NAMES = { standbase: "Jaloillaan, tykki", standrifle: "Jaloillaan, pitkäpiippu", standshotguns: "Jaloillaan, haulikot", sidebase: "Kyljellään, kuula kaaressa", backbase: "Selällään, kaikki aseet", nosebase: "Kärsä edellä" };
const actsOf = (u) => actsFor(u.gear);
function drawActs() {
  $("acts").innerHTML = actsOf(me).map(([p, g], i) => `<button role="radio" data-i="${i}" aria-checked="${p === me.pose && g === me.gun}" aria-label="${NAMES[p + g]}"><img src="${picture(me, p, g)}" alt="" draggable="false"></button>`).join("");
}
// Omat possut ovat aina samassa paikassa ruudulla: kuva, varusteet ja kunto. Heitetty possu himmenee erän loppuun.
function drawTeams() { for (const side of ["me", "ai"]) $(side === "me" ? "team" : "foes").innerHTML = pigs().filter((u) => u.side === side && !u.gone).map((u) => `<${side === "me" ? "button" : "i"} class="pig ${side}" data-u="${pigs().indexOf(u)}"><img src="${picture(u, "team", "")}" alt="" draggable="false"><span class="hp ${side}"><b></b><s></s></span></${side === "me" ? "button" : "i"}>`).join(""); }
function lightTeams() { const loss = phase === "aim" || phase === "bar" ? plan?.out.loss : null; for (const e of document.querySelectorAll(".pig")) { const u = pigs()[e.dataset.u], here = u?.where === "bench" && !u.gone, l = Math.min(u?.hp || 0, Math.max(0, loss?.get(u) || 0)), h = e.lastElementChild.children; e.classList.toggle("on", here && (u === me ? phase === "aim" || phase === "bar" : !!u.hand)); e.classList.toggle("used", !here); if (u?.side === "me") { e.disabled = !here || phase !== "aim"; e.setAttribute("aria-pressed", u === me); e.setAttribute("aria-label", `Possu ${[...e.parentNode.children].indexOf(e) + 1}, kunto ${u.hp}`); } if (u) { h[0].style.width = `${((u.hp - l) / HP) * 100}%`; h[1].style.width = `${(l / HP) * 100}%`; } } }
function choose(i, keep = true) { const a = actsOf(me)[i]; if (!a || phase !== "aim") return; [me.pose, me.gun] = a; if (keep) { me.pick = i; [...$("acts").children].forEach((b, k) => b.setAttribute("aria-checked", k === i)); } restBar(); }

// ---- Merkit ----
let marks = null; const DASH = 26, o3 = new THREE.Object3D();
// Vahtialue: kaikki, minne vahdissa oleva possu ampuu. Esteet jättävät katveen.
function fan(color, op, n = 120) {
  const g = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) { const k = i * 9 + j; ix.push(k, k + 1, k + 9, k + 1, k + 10, k + 9); } g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((n + 1) * 27), 3)); g.setIndex(ix);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false })), e = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 })); m.add(e); m.frustumCulled = e.frustumCulled = false; m.visible = false; L.root.add(m);
  m.lay = (s) => { const p = g.attributes.position, q = e.geometry.attributes.position, r0 = rules.least(s); for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * PI, R = rules.reach(s, a); for (let j = 0; j < 9; j++) { const d = Math.min(R, r0) + (Math.max(0, R - r0) * j) / 8, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; p.setXYZ(i * 9 + j, x, gy(x, z) + 0.07, z); if (j === 8 && i < n) q.setXYZ(i, x, gy(x, z) + 0.1, z); } } p.needsUpdate = q.needsUpdate = true; m.visible = true; }; return m;
}
function buildMarks() {
  const M = (n, f) => Array.from({ length: n }, f); marks = { guards: M(4, () => fan(0xffffff, 0.12)), own: fan(GOLD, 0.16), lines: M(4, () => L.arrow(0.42)), arcs: M(3, () => L.arcLine(16)), cones: M(2, () => L.sector(SHOT.r, SHOT.half, GOLD, 0.3)), rings: M(2, () => L.area(SPIN.r, GOLD, 0.2)), dots: M(4, () => L.area(1.3, GOLD, 0.3)), blasts: M(3, () => L.area(LOB.blast, GOLD, 0.24)), pushes: M(2, () => L.arrow(0.95)), spots: M(2, () => L.area(1.15, GOLD, 0.34)), field: L.area(MINES.ring + MINES.near, GOLD, 0.12), seeds: M(5, () => L.area(0.32, GOLD, 0.8)), haze: L.cloud(), hop: L.arcLine(16) };
  const dash = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), DASH); dash.frustumCulled = false; dash.visible = false; L.root.add(dash); marks.dash = dash;
  const G = (color, op) => { const g = makePigMesh().g, m = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: op }); g.traverse((o) => { if (o.isMesh) { o.material = m; o.castShadow = false; } }); g.visible = false; g.tint = m; L.root.add(g); return g; }; marks.ghost = G(0xffd3de, 0.6); marks.shoves = M(2, () => G(0xc9e0ff, 0.55));
}
const clear = () => { const m = marks; L.dim(m.own, ...m.lines, ...m.arcs, ...m.cones, ...m.rings, ...m.dots, ...m.blasts, ...m.pushes, ...m.spots, m.dash, m.ghost, ...m.shoves, m.field, ...m.seeds, m.hop); m.hazeAt = null; };
function guards() { marks.guards.forEach((f) => (f.visible = false)); field().filter((u) => u.loaded).forEach((u, i) => { const f = marks.guards[i], c = u.side === "ai" ? RED : GOLD; f.material.color.setHex(c); f.children[0].material.color.setHex(c); f.material.opacity = u.side === "ai" ? 0.17 : 0.09; f.lay(stateOf(u)); }); }
function dashes(a, f, hand, till = 1) { const at = (t) => V(hand.x + f.v.x * t, hand.y + f.v.y * t - (L.G * t * (t + 1 / 120)) / 2, hand.z + f.v.z * t), p = (k) => { const q = at(f.T * k); q.x += (a.x - hand.x) * (1 - k); q.y += (a.y - hand.y) * (1 - k); return q; }; for (let i = 0; i < DASH; i++) { const b = p((i / DASH) * till), d = p(((i + 0.55) / DASH) * till).sub(b), n = d.length(); o3.position.copy(b).addScaledVector(d, 0.5); o3.scale.set(1, n, 1); o3.quaternion.setFromUnitVectors(L.UP, d.normalize()); o3.updateMatrix(); marks.dash.setMatrixAt(i, o3.matrix); } marks.dash.instanceMatrix.needsUpdate = true; marks.dash.visible = true; }

// ---- Tähtäys ----
// Lento pisteeseen (x, z). Possun taakse osuttaessa kaari on korkeampi, jotta se menee possun yli.
function flightTo(hand, x, z, pose, high) { const f = flight(L.A, hand, { x, z }, pose); if (high) { f.T += 0.3; f.v.set((f.x - hand.x) / f.T, (f.y - hand.y) / f.T + (L.G * (f.T + 1 / 120)) / 2, (f.z - hand.z) / f.T); } return f; }
// Osoitin possun vieressä: osuma tulee osoittimen puolelle ja possu lähtee vastakkaiseen suuntaan
function aimPlan(u, p) {
  const S = world(), hand = handOf(L.A, u.side, p); if (rules.blocked(p.x, p.z)) return dropPlan(u, p, S, hand); const own = (s) => far(s, p) + (s.side === u.side ? 0.8 : 0), t = S.filter((s) => far(s, p) < REACH).sort((a, b) => own(a) - own(b))[0], spec = { pose: u.pose, gun: u.gun, x: p.x, z: p.z };
  if (t) {
    let a = far(t, p) < 0.4 ? angle(hand, t) : angle(p, t); if (t.loaded && u.pose !== "nose") { const near = S.filter((s) => s !== t && s.side !== u.side).map((s) => wrap(angle(t, s) - a)).sort((x, y) => Math.abs(x) - Math.abs(y))[0]; if (Math.abs(near) < SNAP) a += near; }
    spec.ram = { t, a }; spec.x = t.x - Math.cos(a) * 1.25; spec.z = t.z - Math.sin(a) * 1.25;
  } else Object.assign(spec, rules.free(p.x, p.z));
  const D = angle(hand, spec), high = !!spec.ram && Math.cos(spec.ram.a - D) < 0.1, f = flightTo(hand, spec.x, spec.z, u.pose, high); return { u, S, spec, hand, high, f, out: rules.foresee(S, { ...stateOf(u), side: u.side }, spec) };
}
// Osoitin esineen päällä: siihen ei voi laskeutua. Heitto lasketaan oikealla fysiikalla valmiiksi, ja vihreä heitto toistaa juuri sen, mitä esikatselu näytti.
let drops = { t: 0 };
function dropPlan(u, p, S, hand) {
  const key = u.pose + u.side + pigs().indexOf(u) + field().map((t) => t.at.x.toFixed(1) + t.at.z.toFixed(1)).join(), now = performance.now(), d = drops.key === key ? Math.hypot(drops.at.x - p.x, drops.at.z - p.z) : 9;
  if (d > 0.1 && (d > 1 || now - drops.t > 90)) {
    const others = field().filter((t) => t !== u), h = handOf(L.A, u.side, p), yaw = u.side === "me" ? PI / 2 : -PI / 2, r = sim.run([...others.map((t) => ({ position: t.at.clone(), quaternion: t.g.quaternion.clone() })), { position: V(h.x, h.y, h.z), quaternion: poseQuat(u.pose, yaw) }], others.length, { hand: h, aim: p, style: u.pose, yaw, spin: 0, fixed: true, roll: u.pose === "nose" && !u.gear.includes("blade") ? V(0, 0, 0) : null }), j = others.length * 7;
    const F = r.frames.map((f) => f.slice(j, j + 7)), n = calm(F), e = F[n - 1], end = r.ends[others.length], c = V(1, 0, 0).applyQuaternion(wq({ x: e[3], y: e[4], z: e[5], w: e[6] })), len = [0]; for (let i = Math.max(1, r.touch) + 1; i < n; i++) len.push(len[len.length - 1] + Math.hypot(F[i][0] - F[i - 1][0], F[i][1] - F[i - 1][1], F[i][2] - F[i - 1][2]));
    drops = { t: now, key, at: { ...p }, hand: h, pose: u.pose, F, n, len, touch: Math.max(1, r.touch), log: r.log.filter((q) => q.a === others.length), raw: end.pose, out: end.fell, end: { x: e[0], z: e[2], pose: ["side", "back", "stand"].includes(end.pose) || (end.pose === "nose" && u.gear.includes("blade")) ? end.pose : "side", yaw: Math.atan2(-c.z, c.x) } };
  }
  const D = drops, spec = { x: D.end.x, z: D.end.z, pose: D.end.pose, gun: u.gun, out: D.out, drop: D }; return { u, S, spec, hand: D.hand, high: false, f: flight(L.A, D.hand, D.at, u.pose), out: rules.foresee(S, { ...stateOf(u), side: u.side }, spec) };
}
// Kohta putoamisen reitillä: k = 0 osuma esineeseen, 1 = perillä. Tasavälein matkan, ei ajan mukaan.
const dropAt = (D, k) => { const s = k * D.len[D.len.length - 1]; let i = 0; while (i < D.len.length - 1 && D.len[i] < s) i++; const f = D.F[Math.min(D.n - 1, D.touch + i)]; return V(f[0], f[1], f[2]); };
function drawEvent(ev, n) {
  if (ev.kind === "mine") { if (n.dot < 4) marks.dots[n.dot++].at(ev.mine.x, ev.mine.z, ev.hits[0].t.side === "ai" ? GOLD : RED); return; }
  const c = ev.hits.length && ev.hits.every((h) => h.blocked) ? 0xe9e2e4 : ev.hits.some((h) => h.t.side === "ai") ? GOLD : RED, m = marks, d = { x: Math.cos(ev.a), z: Math.sin(ev.a) }, a = { x: ev.from.x - d.z * 0.3, z: ev.from.z + d.x * 0.3 };   // omalla kaistallaan, jotta vastakkaiset laukaukset erottuvat
  if (ev.kind === "line" || ev.kind === "beam") n.line < 4 && m.lines[n.line++].set(a.x + d.x * 1.2, a.z + d.z * 1.2, a.x + d.x * (ev.d - 0.7), a.z + d.z * (ev.d - 0.7), c);
  if (ev.kind === "cone" && n.cone < 2) { const f = m.cones[n.cone++]; f.children.forEach((o) => o.material.color.setHex(c)); f.at(ev.from.x, ev.from.z, -ev.a); }
  if (ev.kind === "lob" && n.arc < 3) { const q = m.arcs[n.arc++]; q.material.color.setHex(c); q.set(V(a.x, 0.8, a.z), V(ev.at.x - d.z * 0.3, 0.4, ev.at.z + d.x * 0.3), 4); if (n.blast < 3) m.blasts[n.blast++].at(ev.at.x, ev.at.z, c); }
  if (ev.kind === "spin") { if (n.ring < 2) m.rings[n.ring++].at(ev.from.x, ev.from.z, c); ev.rain.forEach((t) => n.dot < 4 && m.dots[n.dot++].at(t.x, t.z, c)); }
}
function drawPlan() {
  clear(); if (!plan) return; const { u, spec, out, f, hand } = plan, n = { line: 0, cone: 0, arc: 0, ring: 0, dot: 0, blast: 0 }, m = marks, D = spec.drop; dashes(u.at, f, hand, D ? Math.min(1, D.touch / 120 / f.T) : 1);
  out.events.forEach((ev) => drawEvent(ev, n)); const hop = out.bounce, end = hop || (out.ram ? out.ram.rest : spec); if (u.gear.includes("mines") && !spec.out) { m.field.at(end.x, end.z); rules.ring({ side: u.side, x: end.x, z: end.z }).forEach((q, i) => m.seeds[i].at(q.x, q.z)); } if (u.gear.includes("smoke") && !spec.out) m.hazeAt = end;
  const y = yawFor(plan), put = (g, x, z, pose, yaw) => { g.position.set(x, gy(x, z) + STYLES[pose].y, z); g.quaternion.copy(wq(poseQuat(pose, yaw))); g.visible = true; };
  // Työntö: leveä kaista possusta sinne, mihin se päätyy, ja sen haamu perillä
  const shove = (r, i) => { if (!r || Math.hypot(r.to.x - r.from.x, r.to.z - r.from.z) < 0.3) return; const g = m.shoves[i]; g.tint.color.setHex(r.t.side === "ai" ? 0xc9e0ff : 0xffd3de); put(g, r.to.x, r.to.z, r.t.pose, r.turned ? -r.a : r.t.yaw); if (r.to.over) g.position.y -= 1.2; const c = r.t.side === "ai" ? GOLD : RED; m.pushes[i].set(r.from.x, r.from.z, r.to.x, r.to.z, c); if (!r.to.over) m.spots[i].at(r.to.x, r.to.z, c); };
  if (out.ram) { const r = out.ram; shove(r, 0); if (hop) { const h = hop.ram, to = h ? h.from : hop; m.hop.material.color.setHex(0xffffff); m.hop.set(V(r.from.x, 1.3, r.from.z), V(to.x, h ? 1.3 : 0.5, to.z), 4); shove(h, 1); put(m.ghost, hop.x, hop.z, "stand", y); if (out.u.loaded) m.own.lay({ ...out.u, x: hop.x, z: hop.z, pose: "stand" }); } }
  else if (D) { m.hop.material.color.setHex(0xffffff); m.hop.path((k) => dropAt(D, k)); if (D.out) { const q = D.F.find((q) => q[1] < -0.8) || D.F[D.n - 1]; m.ghost.position.set(q[0], q[1], q[2]); m.ghost.quaternion.set(q[3], q[4], q[5], q[6]); m.ghost.visible = true; } else { put(m.ghost, spec.x, spec.z, spec.pose, D.end.yaw); if (out.u.loaded) m.own.lay({ ...out.u, x: spec.x, z: spec.z, pose: spec.pose }); } }
  else { put(m.ghost, spec.x, spec.z, spec.pose, y); if (out.u.loaded) m.own.lay({ ...out.u, x: spec.x, z: spec.z, pose: spec.pose }); }
}
// Laskeutuva possu katsoo maaliaan, muuten kentän poikki
const yawFor = ({ u, spec, out }) => { const ev = out.events.find((e) => e.s?.u === u); return ev && ev.kind !== "spin" ? -ev.a - (spec.gun === "shotguns" && spec.pose === "stand" ? PI / 2 : 0) : u.side === "me" ? PI / 2 : -PI / 2; };

// ---- Kuntopalkit ja luvut ----
const tags = new Map();
function drawHp() {
  lightTeams();
  const loss = phase === "aim" || phase === "bar" ? plan?.out.loss : null;
  for (const u of pigs()) {
    let e = tags.get(u); if (!e) { e = document.createElement("i"); e.className = `hp ${u.side}`; e.innerHTML = "<b></b><s></s>"; $("hps").append(e); tags.set(u, e); }
    const hide = u.gone || mode !== "fight" || !u.hp || u.where !== "field"; e.hidden = hide; if (hide) continue; const [x, y] = L.px(u.at, u.pose === "stand" ? 1.75 : 1.5), l = Math.min(u.hp, Math.max(0, loss?.get(u) || 0)); e.style.transform = `translate(${x}px, ${y}px)`; e.children[0].style.width = `${((u.hp - l) / HP) * 100}%`; e.children[1].style.width = `${(l / HP) * 100}%`;
  }
}
function number(u, n) { const e = document.createElement("em"), [x, y] = L.px(u.at, 1.9); e.className = "dmg"; e.textContent = n; e.style.left = `${x}px`; e.style.top = `${y}px`; $("hps").append(e); setTimeout(() => e.remove(), 900); }

// ---- Ajoituspalkki: yksi pysäytys ratkaisee pituuden, suunnan ja kierteen ----
const elBar = $("timer"), elBall = $("ball"), WAIT = 0.2, MISS = [0x57c46f, 0xe9cf5c, 0xe8923a, 0xc8413a].map((c) => new THREE.Color(c));
const missColor = (d) => { const k = d <= 0 ? 0 : 1 + Math.min(1.999, d / 2.2), i = Math.floor(k); return `#${MISS[i].clone().lerp(MISS[Math.min(3, i + 1)], k - i).getHexString()}`; };
function restBar() { const pose = mode === "gear" ? "back" : me.pose, gear = mode === "gear" ? [] : me.gear, z = zoneOf(pose) * 50, st = []; for (let i = 0; i <= 50; i++) { const v = i / 50; if (v <= zoneOf(pose)) continue; const c = missColor(errorOf(v, pose, gear).off); st.push([v, c]); } $("rail").style.background = `linear-gradient(${[...st].reverse().map(([v, c]) => `${c} ${50 - v * 50}%`).join()}, ${st.map(([v, c]) => `${c} ${50 + v * 50}%`).join()})`; Object.assign($("zone").style, { top: `${50 - z}%`, bottom: `${50 - z}%` }); }
const placeBall = (v) => (elBall.style.top = `${50 - v * 50}%`);
function startBar(done, fixed = null) { lastPat = (lastPat + 1 + Math.floor(Math.random() * (PATTERNS.length - 1))) % PATTERNS.length; elBar.className = "timer on run"; bar = { p: fixed === null ? PATTERNS[lastPat] : PATTERNS[2], t0: performance.now(), done, fixed }; placeBall(-1); phase = "bar"; document.body.dataset.phase = "bar"; }
function stopBar(v) { const good = Math.abs(v) <= zoneOf(mode === "gear" ? "back" : me.pose), b = bar; bar = null; phase = "off"; placeBall(v); elBar.classList.remove("run"); elBar.classList.add(good ? "good" : "bad"); sound.hit("table", 0.25, 0); setTimeout(() => elBar.classList.remove("on", "good", "bad"), 500); b.done(v); }
const ballNow = () => ballAt(bar.p, (performance.now() - bar.t0) / 1000 - WAIT, SPEED);
function tick() { if (!bar) return; const v = ballNow(); placeBall(v); if (bar.fixed !== null && (performance.now() - bar.t0) / 1000 > WAIT + 0.45 && Math.abs(v - bar.fixed) < 0.05) stopBar(bar.fixed); }

// ---- Heitto ja sen seuraukset ----
const settle = (u, h = {}) => { u.hp = Math.max(0, u.hp - (h.dmg || 0)); if (h.dmg) number(u, h.dmg); };
async function die(u) { if (u.gone) return; u.gone = true; u.smoke = false; drawTeams(); u.g.visible = false; snd("squeal", u.at, 1); snd("flesh", u.at, 1); L.quake(0.4); L.MEAT.forEach((c) => puff(u.at, 12, c, { v: 5, up: 8, s: 0.8, life: 1, g: 20, grow: 0 })); await wait(0.5); }
// Reunan yli pudonnut on poissa erän loppuun ja kiipeää sitten takaisin laiturille
const fell = (u) => { u.gone = false; u.where = "out"; u.loaded = false; u.g.visible = false; };
// Osuman saanut possu liukuu tai kaatuu sinne, minne sääntö sen vei
async function knock(h, { height = 1.4 } = {}) {
  const u = h.t.u; if (h.blocked) { u.smoke = false; snd("smoke", u.at, 0.9); snd("ping", u.at, 0.4); puff(u.at, 26, 0xf1ecee, { v: 6, up: 3, s: 1.9, life: 0.8, g: -1, grow: 1.4, r: 0.8 }); return wait(0.45); }   // savu nielaisee osuman ja hajoaa
  settle(u, h); u.flash = 1; snd("flesh", u.at, 1); snd("squeal", u.at, 0.7, u.side === "me" ? 1 : 0.85); L.MEAT.forEach((c) => puff(u.at, 5, c, { v: 4, up: 6, s: 0.55, life: 0.8, g: 20, grow: 0 })); L.quake(0.22);
  if (heavy(u)) await rock(u); else await L.fly(u, h.x, h.z, { h: height, pose: h.pose, yaw: h.pose === u.pose ? u.yaw : u.yaw + 0.8, turns: height > 1.6 ? 1 : 0 }); if (u.hp <= 0 && !u.gone) await die(u);
}
// Lyijyvyö: raskas maha keinuttaa possua kuin keinuvaa nukkea, mutta se ei kaadu eikä siirry
const heavy = (u) => u.gear.includes("belt");
async function rock(u, k = 1) { const q = u.g.quaternion.clone(), ax = V(1, 0, 0).applyQuaternion(q), r = Q(); ax.y = 0; ax.normalize(); snd("clank", u.at, 0.6); await run(0.8, (_, t) => u.g.quaternion.copy(q).premultiply(r.setFromAxisAngle(ax, 0.55 * k * Math.sin(t * 13) * Math.exp(-t * 4)))); u.g.quaternion.copy(q); }
// Törmäyksen saanut possu
async function shoved(T, r) {
  if (T.smoke) { T.smoke = false; puff(T.at, 14, 0xf1ecee, { v: 5, up: 2, s: 1.7, life: 0.7, g: -1, grow: 1.3, r: 0.7 }); }
  settle(T, { dmg: r.dmg }); T.flash = 0.8; snd("squeal", T.at, 0.6, 0.85); if (heavy(T) && !r.hard) return rock(T, 0.5);
  await L.fly(T, r.to.x, r.to.z, { h: r.hard ? 2 : 0.7, pose: T.pose, yaw: r.turned ? T.yaw + wrap(-r.a - T.yaw) : T.yaw, turns: r.to.over || (r.hard && !heavy(T)) ? 1 : 0, hop: r.hard ? 0.4 : 0.15 }); if (r.to.crash) { L.quake(0.5); snd("thud", T.at, 1); puff(T.at, 14, L.dustOf(), { v: 5, up: 3, s: 1 }); }
}
// Vapaa kieriminen fysiikalla. Possu saa pyöriä ja kaatua miten vain, mutta se jää aina kohtaan to, jonka esikatselu näytti.
// Kierinnän pitää päättyä kyljelle, selälle tai jaloille. Kärsä on fysiikassakin vakaa asento, joten sellaisen tai estettä vasten jäävän tilalle arvotaan uusi kierähdys ja paras jää voimaan.
const rolled = (go) => { let best = null; for (let i = 0; i < 9 && !(best?.bad < 0.18); i++) { const r = go(i ? 1 + rnd(-0.45, 0.45) : 1), z = r.frames[r.frames.length - 1].slice(-7), { pose } = r.ends[r.ends.length - 1], bad = pose === "nose" || pose === "lean" ? 9 : Math.abs(z[1] - gy(z[0], z[2]) - STYLES[pose].y); if (!best || bad < best.bad) best = Object.assign(r, { bad }); } return best; };
const topple = (u) => (u.pose === "nose" ? L.fly(u, u.at.x, u.at.z, { h: 0.5, pose: "side", turns: 0, hop: 0.1 }) : null);
async function tumble(u, to, turn, touch) {
  const r = rolled((m) => sim.run([{ position: u.at.clone(), quaternion: u.g.quaternion.clone() }], 0, { hand: u.at.clone(), aim: to, style: "side", yaw: u.yaw, spin: 0.8, start: u.g.quaternion, turn: turn.clone().multiplyScalar(m) })), n = calm(r.frames), z = r.frames[n - 1], off = V(to.x - z[0], gy(to.x, to.z) - gy(z[0], z[2]), to.z - z[2]); let li = 0; u.flying = true; const down = r.log.find((h) => h.step > 20)?.step ?? n - 1;   // ensimmäinen kosketus maahan törmäyksen jälkeen
  await run(n / 120, (k) => { const i = Math.min(n - 1, Math.floor(k * n)), f = r.frames[i], s = smooth(k); u.at.set(f[0] + off.x * s, f[1] + off.y * s, f[2] + off.z * s); u.g.quaternion.set(f[3], f[4], f[5], f[6]); if (i >= Math.min(down, n - 1) && touch) { touch(); touch = null; } for (; li < r.log.length && r.log[li].step <= i; li++) if (r.log[li].speed > 2.5) L.land(u, Math.min(0.8, r.log[li].speed / 14)); });
  settled(u, r.ends[0]); await topple(u); u.flying = false;
}
// Kolahdus sen mukaan, mihin possu osui
const METAL = ["tractor", "container", "barrel", "crane", "hedgehog", "ammo"], bump = (u, q, k = 12) => { if (q.speed < 2.5) return; const p = Math.min(1, q.speed / k); if (!q.tag || q.tag === "rail") return L.land(u, p); snd(METAL.includes(q.tag) ? "clank" : "thud", u.at, p); snd("grunt", u.at, 0.5 * p); L.quake(0.18 * p); };
// Putoaminen esineen päältä: esikatselun laskema rata sellaisenaan
async function falls(u, D) {
  const a = u.at.clone(), q0 = u.g.quaternion.clone(), f0 = D.F[0], N = D.out ? D.F.length : D.n; let li = 0, laid = false;
  await run(N / 120, (k) => { const i = Math.min(N - 1, Math.floor(k * N)), f = D.F[i], s = Math.max(0, 1 - i / 24); u.at.set(f[0] + (a.x - f0[0]) * s, f[1] + (a.y - f0[1]) * s, f[2] + (a.z - f0[2]) * s); u.g.quaternion.set(f[3], f[4], f[5], f[6]); if (s) u.g.quaternion.slerp(q0, smooth(s)); for (; li < D.log.length && D.log[li].step <= i; li++) bump(u, D.log[li]); if (!laid && !D.out && i > D.touch && f[1] - gy(f[0], f[2]) < 1) { laid = true; u.where = "field"; deploy(u, D.end); } });
  if (D.out) { settle(u, { dmg: FALL }); fell(u); if (!u.hp) await die(u); return; }
  u.where = "field"; u.pose = D.raw; u.yaw = D.end.yaw; if (D.end.pose !== D.raw) await L.fly(u, D.end.x, D.end.z, { h: 0.5, pose: D.end.pose, turns: 0, hop: 0.1 }); u.pose = D.end.pose; u.loaded = armed(u.gear, u.pose);
}
const calm = (F) => { const e = F[F.length - 1]; let i = F.length - 1; while (i > 0 && F[i - 1].every((v, k) => Math.abs(v - e[k]) < 0.015)) i--; return Math.min(F.length, i + 5); };   // ruutu, jossa possut ovat asettuneet
const settled = (u, end) => { const c = V(1, 0, 0).applyQuaternion(u.g.quaternion); u.pose = end.pose === "lean" ? "side" : end.pose; u.yaw = Math.atan2(-c.z, c.x); };
function clash(b, hard) { snd("clank", b); snd(hard ? "stomp" : "thud", b, 1); L.light(b, 3); L.quake(hard ? 0.7 : 0.45); puff(b, 16, 0xffe2a0, { v: 7, up: 5, s: 0.5, life: 0.4, g: 10, grow: 0 }); L.slowMo(hard ? 0.22 : 0.32, 240); }
// Jouset: ponnahdus toiseen laskeutumiseen, joko vihollisen selkään tai maahan
async function spring(u, hop, yaw) {
  const h = hop.ram; snd("spring", u.at, 1); if (!h) return L.fly(u, hop.x, hop.z, { h: 4, pose: "stand", yaw, turns: 1, hop: 0.7 });
  const T = h.t.u, a = u.at.clone(), b = V(h.from.x - Math.cos(h.a) * 0.7, T.at.y + 1.1, h.from.z - Math.sin(h.a) * 0.7), q0 = u.g.quaternion.clone(), q1 = wq(poseQuat("stand", yaw)), vy = Math.sqrt(2 * L.G * Math.max(4, b.y - a.y + 0.2)), t1 = (vy + Math.sqrt(vy * vy + 2 * L.G * (a.y - b.y))) / L.G;
  await run(t1, (k) => { const t = k * t1; u.at.set(a.x + (b.x - a.x) * k, a.y + vy * t - (L.G * t * t) / 2, a.z + (b.z - a.z) * k); u.g.quaternion.copy(q0).slerp(q1, smooth(Math.min(1, k * 2))); }); clash(b, false); snd("spring", b, 0.8);
  await Promise.all([shoved(T, h), L.fly(u, hop.x, hop.z, { h: 1.8, pose: "stand", yaw, turns: 0, hop: 0.4 })]);
}
const turnGun = (u, y, z = 0, s = 0.3) => { const g = L.turret(u), a = L.aimOf(u), y0 = g.rotation.y, z0 = a.rotation.z, d = wrap(y - y0); return run(s, (k) => { g.rotation.y = y0 + d * smooth(k); a.rotation.z = z0 + (z - z0) * smooth(k); }); };
const droop = (u) => { u.loaded = false; if (u.pose !== "back") turnGun(u, L.turret(u).rotation.y, -0.42, 0.4); };
// Laukaus niin kuin sääntö sen ratkaisi
async function show(ev) {
  if (ev.kind === "mine") { const m = ev.mine; snd("mineTrip", m); if (m.mesh) L.root.remove(m.mesh); mines = mines.filter((q) => q !== m); await wait(0.1); L.blast(V(m.x, gy(m.x, m.z) + 0.2, m.z), 0.7); await Promise.all(ev.hits.map((h) => knock(h, { height: 2 }))); return wait(0.12); }
  const u = ev.s.u, o = u.at.clone(), d = dirOf(-ev.a), all = [], ground = (x, z, up = 0.1) => V(x, gy(x, z) + up, z), dirt = (p, k = 1) => { snd("dirt", p, 0.6 * k); puff(p, Math.round(7 * k), L.dustOf(), { v: 2.6 * k, up: 4 * k, s: 0.7, life: 0.5, g: 14, grow: 0.2 }); }; guards(); snd("lock", o, 0.5);
  if (ev.kind === "line") {                               // yksi kuula suoraan: pysähtyy ensimmäiseen possuun tai esteeseen
    await turnGun(u, -ev.a - u.yaw); await wait(0.14); const h = ev.hits[0], end = h ? h.t.u.at.clone().setY(h.t.u.at.y + 0.1) : V(o.x + d.x * ev.d, gy(o.x, o.z) + 0.8, o.z + d.z * ev.d), m = L.flash(u, "cannon"); kick(u, d, 0.22);
    await L.shot(m, end); if (h) { snd("thud", end, 0.8); puff(end, 8, 0xffe2a0, { v: 5, up: 3, s: 0.35, life: 0.3, g: 10, grow: 0 }); all.push(knock(h, { height: 0.6 })); } else { dirt(end); all.push(wait(0.3)); }
  }
  if (ev.kind === "beam") {                               // pitkäpiippu: ohut tähtäyslanka, terävä laukaus ja luoti, joka menee possun läpi
    await turnGun(u, -ev.a - u.yaw, 0, 0.4); const m0 = L.muzzle(u), end = V(o.x + d.x * ev.d, o.y + 0.25, o.z + d.z * ev.d), last = ev.hits[ev.hits.length - 1]; if (last && ev.hits.length > 1) end.copy(last.t.u.at); L.tracer(m0, end, 0.018, 0.5, 0xff4a4a); await wait(0.42);
    const m = L.flash(u, "rifle", 0.75); kick(u, d, 0.12); L.tracer(m, end, 0.055, 0.32, 0xffffff); ev.hits.forEach((h) => all.push(knock(h, { height: 0.35 }))); if (!last) dirt(end, 0.7); all.push(wait(0.45));
  }
  if (ev.kind === "cone") {                               // haulit lentävät viuhkana ja nostavat tomua sinne, minne osuvat
    const y0 = u.yaw, turn = [PI / 2, -PI / 2].map((q) => wrap(-ev.a + q - y0)).reduce((a, b) => (Math.abs(a) <= Math.abs(b) ? a : b)); await run(0.3, (k) => { u.yaw = y0 + turn * smooth(k); u.g.quaternion.copy(wq(poseQuat("stand", u.yaw))); }); await wait(0.1);
    const m = o.clone().addScaledVector(d, 1.1); L.flash(u, "shotgun", 1.3, m); L.quake(0.4); kick(u, d, 0.3); for (let i = 0; i < 14; i++) { const q = dirOf(-ev.a + ((i - 6.5) / 6.5) * 0.63 + rnd(-0.03, 0.03)), R = SHOT.r * rnd(0.6, 1), b = ground(o.x + q.x * R, o.z + q.z * R); L.shot(m, b, { r: 0.075, speed: 42, trail: 0, color: 0x3a3230 }).then(() => puff(b, 2, L.dustOf(), { v: 1, up: 2.4, s: 0.45, life: 0.4, g: 10, grow: 0.2 })); }
    await wait(0.08); ev.hits.forEach((h) => all.push(knock(h, { height: 2 }))); all.push(wait(0.5));
  }
  if (ev.kind === "lob") {                                // sama kuula lyhyessä kaaressa: putoaa esteen yli ja räjähtää
    await turnGun(u, -1.25); await wait(0.08); const b = ground(ev.at.x, ev.at.z, 0.25), m = L.flash(u, "mortar", 1.1); await L.shot(m, b, { h: 4.2, dur: 0.85, r: 0.26 }); L.blast(b, 0.75); ev.hits.forEach((h) => all.push(knock(h, { height: 1.8 }))); all.push(wait(0.35));
  }
  if (ev.kind === "spin") {                               // selällään pyörivä possu ampuu kaikilla aseillaan joka suuntaan
    const late = [], ringed = new Set(ev.ring.map((t) => t.u)), pellets = u.gear.includes("shotguns"), balls = u.gear.includes("base"); ev.rain.forEach((t, i) => { for (let k = 0; k < Math.ceil(3 / ev.rain.length); k++) late.push(wait(0.35 + (i + k) * 0.18).then(() => rocket(u, V(t.x + rnd(-0.5, 0.5), 0.3, t.z + rnd(-0.5, 0.5))))); }); let last = 0;
    if (balls || pellets) await run(1.25, (k, t) => { const w = 15 * Math.sin(PI * Math.min(1, k)) ** 0.5; u.yaw += w * L.frame; u.g.quaternion.copy(wq(poseQuat("back", u.yaw))).premultiply(Q().setFromAxisAngle(V(Math.cos(t * 9), 0, Math.sin(t * 9)), 0.12)); if (t - last < 0.13 || k > 0.9) return; last = t; const q = dirOf(u.yaw), m = o.clone().addScaledVector(q, 1), at = (a, R) => { const p = dirOf(u.yaw + a); return ground(o.x + p.x * R, o.z + p.z * R); }, hitG = (b, k) => () => puff(b, k, L.dustOf(), { v: 1.6, up: 3, s: 0.6, life: 0.5, g: 12, grow: 0.2 }); L.light(m, 3); L.quake(0.14); puff(m, 3, 0xe8dcd0, { v: 1, up: 1, s: 0.8, g: -1 });
      if (balls) { const b = at(0, SPIN.r); snd("cannon", o, 0.5); L.shot(m, b, { r: 0.19, speed: 26, trail: 0 }).then(hitG(b, 4)); } if (pellets) { if (!balls) snd("shotgun", o, 0.4); for (const a of [PI / 2 - 0.2, PI / 2 + 0.2, -PI / 2 - 0.2, -PI / 2 + 0.2]) { const b = at(a, SPIN.r * rnd(0.7, 1)); L.shot(o, b, { r: 0.075, speed: 38, trail: 0, color: 0x3a3230 }).then(hitG(b, 1)); } } }); else await wait(0.9);
    all.push(Promise.all(late).then(() => Promise.all(ev.hits.filter((h) => !ringed.has(h.t.u)).map((h) => knock(h, { height: 1.8 }))))); ev.hits.filter((h) => ringed.has(h.t.u)).forEach((h) => all.push(knock(h, { height: 1.4 })));
  }
  await Promise.all(all); droop(u); await wait(0.18);
}
// Laukaus potkaisee ampujaa taaksepäin
const kick = (u, d, k) => { const a = u.at.clone(); run(0.3, (t) => { u.at.set(a.x, a.y, a.z).addScaledVector(d, -k * Math.sin(PI * Math.sqrt(t))); }); };
function rocket(u, b) { const a = u.g.localToWorld(V(0, -1.1, 0)), m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.6, 14), new THREE.MeshStandardMaterial({ color: 0xd8342c, roughness: 0.6 })), was = a.clone(); b.y = gy(b.x, b.z) + 0.3; snd("rocket", a, 0.7); L.light(a, 3); return L.once(m, 0.95, (k) => { was.copy(m.position); m.position.lerpVectors(a, b, smooth(k)); m.position.y += 30 * k * (1 - k); const d = m.position.clone().sub(was); if (d.lengthSq() > 1e-6) m.quaternion.setFromUnitVectors(L.UP, d.normalize()); if (k > 0.04 && k < 0.96) puff(was, 1, k < 0.5 ? 0xffc070 : 0xd8d0cc, { v: 0.15, up: 0.1, s: 0.7, life: 0.45, g: 0, r: 0.05 }); if (k >= 1) L.blast(b, 0.55); }); }
// Heti laskeutuessa: miinat hyppäävät kehään ja savu nousee
async function deploy(u, at = u.at) {
  // myös kärsä edellä tullut possu levittää miinat ja savun siihen, mihin se jää
  if (u.laid) return u.laid; if (u.where !== "field" || u.gone || !u.hp) return; if (u.gear.includes("smoke") && !u.smoke) { u.smoke = true; snd("smoke", u.at, 0.8); }
  if (!u.gear.includes("mines")) return; const a = V(at.x, gy(at.x, at.z) + 0.6, at.z), list = rules.ring({ side: u.side, x: a.x, z: a.z }); await (u.laid = Promise.all(list.map(async (q, i) => { const m = Object.assign(q, { mesh: L.mine(q.x, q.z, u.side === "me" ? GOLD : RED) }), b = m.mesh.position.clone(); m.mesh.position.copy(a); await wait(i * 0.035); await run(0.3, (k) => { m.mesh.position.lerpVectors(a, b, k); m.mesh.position.y += 5 * k * (1 - k); }); if (i % 2 === 0) snd("mineDrop", b, 0.8); puff(b, 3, L.dustOf(), { v: 1, up: 0.8, s: 0.5 }); mines.push(m); }))); snd("mineArm", a, 0.7); }
// Kaikki, joilla on nyt joku ulottuvillaan, ampuvat vuorollaan
async function chain(lead) { for (let i = 0; i < 9; i++) { const S = world(), ev = rules.next(S, S.find((s) => s.u === lead) || { u: lead, side: lead.side, hp: 0 }); if (!ev) return; await show(ev); } }

async function toss(u, pl, v) {
  const { spec, hand, high } = pl, drop = spec.drop, P = drop ? drop.pose : spec.pose, goal = drop ? drop.at : spec, e = errorOf(v, P, u.gear), D = angle(hand, goal), dx = Math.cos(D), dz = Math.sin(D), x = goal.x + dx * e.len - dz * e.dir, z = goal.z + dz * e.len + dx * e.dir, q0 = u.g.quaternion.clone(); u.hand = null; u.flying = true; clear(); snd("grunt", u.at, 0.8, u.side === "me" ? 1.1 : 0.9);
  const exact = !e.off && !e.spin; if (exact && drop) { await falls(u, drop); return after(u); }
  const near = exact ? spec.ram?.t.u : field().filter((t) => Math.hypot(t.at.x - x, t.at.z - z) < TOUCH).sort((a, b) => Math.hypot(a.at.x - x, a.at.z - z) - Math.hypot(b.at.x - x, b.at.z - z))[0];
  if (near) {                                             // törmäys: suunta tulee siitä, mihin kohtaan possu oikeasti osui
    const f = flightTo(hand, x, z, P, high), a0 = u.at.clone(), S = world(), t = S.find((s) => s.u === near), a = e.off ? angle({ x, z }, t) : spec.ram ? spec.ram.a : angle({ x, z }, t), r = rules.ram(t, a, P === "nose", S, stateOf(u)), tip = Q().setFromAxisAngle(V(dz, 0, -dx), P === "nose" ? 0.75 : 0), wild = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    await run(f.T, (k) => { const s = f.T * k; u.at.set(hand.x + f.v.x * s + (a0.x - hand.x) * (1 - k), hand.y + f.v.y * s - (L.G * s * s) / 2 + (a0.y - hand.y) * (1 - k), hand.z + f.v.z * s); u.at.y = Math.max(u.at.y, 0.9); u.g.quaternion.copy(q0).premultiply(Q().slerp(tip, smooth(k))).premultiply(Q().setFromAxisAngle(wild, e.spin * 9 * k)); });
    const b = u.at.clone().lerp(near.at, 0.5), upright = heavy(u) || e.spin <= 0.25, hop = rules.springy(u, P) && upright ? (rules.applyRam(r), rules.bounce(r, S, stateOf(u))) : null; clash(b, r.hard); if (r.cut) { snd("stab", b, 1.2); snd("gore", b, 0.8); L.MEAT.forEach((c) => puff(b, 16, c, { v: 6, up: 7, s: 0.7, life: 0.9, g: 20, grow: 0 })); } u.where = "field"; u.loaded = false;
    // Miten törmääjä jää: puukko pitää sen kärsällään kiinni maassa, lyijyvyö jaloillaan, siisti töytäisy asennossaan. Muuten se kierii vapaasti.
    const clean = e.spin <= 0.25, stuck = r.hard && clean && u.gear.includes("blade"), pose = stuck ? "nose" : heavy(u) ? "stand" : !r.hard && clean ? P : null, back = async () => { if (!pose) await tumble(u, r.rest, V(dz * 9 + rnd(-1, 1), rnd(-3, 3), -dx * 9 + rnd(-1, 1)), () => deploy(u, r.rest)); else await L.fly(u, r.rest.x, r.rest.z, { h: 1.6, pose, turns: 0 }); if (stuck) snd("stab", u.at, 0.6); droop(u); };
    await Promise.all([shoved(near, r), hop ? spring(u, hop, yawFor(pl)) : back()]); u.loaded = !!hop; await deploy(u);
    const both = [r, hop?.ram].filter(Boolean); for (const { t: { u: T }, to } of both) { if (to.over) fell(T); if (T.hp <= 0) await die(T); }
    for (const q of both) if (q.fires && q.t.u.hp > 0) { const S = world(), ev = rules.act(S.find((s) => s.u === q.t.u), S, q.a); if (ev) await show(ev); }
  } else {
    const dive = P === "nose" && !u.gear.includes("blade"), tip = heavy(u) && (e.spin > 0.25 || dive), free = dive && !tip, style = tip ? "stand" : P, list = field().concat(u), yaw = yawFor(pl) + (exact || u.gear.includes("gyro") ? 0 : yawOf(v, zoneOf(P))), fall = (m) => sim.run(list.map((t) => ({ position: t.at.clone(), quaternion: t.g.quaternion.clone() })), list.length - 1, { hand: { ...hand, x: u.at.x, y: u.at.y }, aim: { x, z }, style, yaw, spin: heavy(u) ? 0 : e.spin, roll: free ? V(dz * 8 * m, rnd(-2, 2), -dx * 8 * m) : null }), r = exact && free ? rolled(fall) : fall(1), n = calm(r.frames), last = r.frames[n - 1], j0 = (list.length - 1) * 7, off = { x: x - last[j0], z: z - last[j0 + 2] }, wide = r.hopped || Math.hypot(off.x, off.z) > 1.5; const tipped = []; let li = 0;
    const q1 = wq(poseQuat(style, yaw)), early = Math.min(n - 1, tip ? Math.max(30, r.log[0]?.step || 30) : 30); // Vihreä heitto päätyy täsmälleen luvattuun paikkaan ja asentoon: rinteen tai esteen hipaisun pieni ero tasoittuu lennon aikana, iso korvataan piirretyllä kaarella
    if (exact && wide && !free) await run(pl.f.T, (k) => { const s = pl.f.T * k; u.at.set(hand.x + pl.f.v.x * s, hand.y + pl.f.v.y * s - (L.G * s * s) / 2, hand.z + pl.f.v.z * s); u.g.quaternion.copy(q0).slerp(q1, smooth(Math.min(1, k * 2))); }).then(() => L.land(u, 0.8));
    else await run(n / 120, (k) => { const i = Math.min(n - 1, Math.floor(k * n)), f = r.frames[i]; list.forEach((t, j) => { if (exact && t !== u) return; t.at.set(f[j * 7], f[j * 7 + 1], f[j * 7 + 2]); t.g.quaternion.set(f[j * 7 + 3], f[j * 7 + 4], f[j * 7 + 5], f[j * 7 + 6]); }); if (i >= r.touch && u.where !== "field" && !r.ends[list.length - 1].fell) { u.where = "field"; deploy(u, exact ? { x, z } : { x: last[j0], z: last[j0 + 2] }); } if (i < early) u.g.quaternion.copy(q0).slerp(q1, smooth(tip ? clamp(i / early * 1.7 - 0.6, 0, 1) : i / early)); if (exact) { const s = smooth(i / n); u.at.x += off.x * s; u.at.z += off.z * s; if (!free) u.g.quaternion.slerp(q1, clamp((i / n) * 4 - 3, 0, 1)); } for (; li < r.log.length && r.log[li].step <= i; li++) bump(u, r.log[li]); });
    if (exact && free) { u.at.set(x, last[j0 + 1] + gy(x, z) - gy(last[j0], last[j0 + 2]), z); settled(u, r.ends[list.length - 1]); u.where = "field"; await topple(u); } else if (exact) { u.at.set(x, gy(x, z) + STYLES[style].y, z); u.g.quaternion.copy(q1); u.pose = style; u.yaw = yaw; u.where = "field"; } else list.forEach((t, j) => { const end = r.ends[j]; settled(t, end); if (end.pose === "lean" || (end.pose === "nose" && !t.gear.includes("blade"))) tipped.push(t); if (end.fell) { settle(t, { dmg: FALL }); fell(t); } }); await Promise.all(tipped.filter((t) => t.where !== "out").map((t) => { t.pose = "nose"; return topple(t); })); for (const t of list) if (t.where === "out" && !t.hp) await die(t);
    if (u.where !== "out") u.where = "field"; const here = u.where === "field"; u.loaded = here && !(exact && P === "nose") && armed(u.gear, u.pose); if (here && tip) await rock(u);
  }
  return after(u);
}
async function after(u) { u.flying = false; guards(); await deploy(u); await wait(0.15); await chain(u); guards(); }

// ---- Vuorot ----
const other = () => bench("me").find((u) => u !== me);
function take(u) { me = u; const i = Math.min(u.pick || 0, actsOf(u).length - 1); [u.pose, u.gun] = actsOf(u)[i]; drawActs(); restBar(); }
function swap(o = other()) { if (phase !== "aim" || !o || o === me || o.where !== "bench") return; me.pose = "stand"; o.at.copy(me.at).y -= 5; take(o); snd("grunt", o.at, 0.6); }
function myTurn() { return new Promise((ok) => { const list = bench("me"); take(list.find((u) => u === me) || list[0]); aimP ||= { x: 0, z: 1 }; goalP ||= { ...aimP }; phase = "aim"; document.body.dataset.phase = "aim"; elBar.className = "timer on"; placeBall(-1); release = (v) => { release = null; document.body.dataset.phase = "fly"; view.x = plan.spec.x * 0.5; ok([me, plan, v]); }; }); }
async function claudeTurn() {
  phase = "ai"; document.body.dataset.phase = "ai"; const S = world(), it = rules.think(S, bench("ai").map((u) => ({ ...stateOf(u) }))), g = L.gen; let r = it.next(); for (let n = 1; !r.done; n++) { if (n % 5 === 0) { await wait(0.001); if (g !== L.gen) return null; } r = it.next(); }
  const { me: s, spec } = r.value, u = s.u; [u.pose, u.gun] = [spec.pose, spec.gun]; const p = spec.ram ? { x: spec.ram.t.x - Math.cos(spec.ram.a) * 1.4, z: spec.ram.t.z - Math.sin(spec.ram.a) * 1.4 } : spec; u.hand = handOf(L.A, "ai", p); await wait(0.45); const pl = aimPlan(u, p); dashes(u.at, pl.f, pl.hand); view.x = clamp(pl.spec.x * 0.6, -panMax(), panMax()); await wait(0.55);
  const z = zoneOf(u.pose), v = Math.random() < 0.6 ? rnd(-z, z) * 0.9 : Math.sign(rnd(-1, 1)) * (z + rnd(0.02, 0.2)); return [u, pl, v];
}
async function gather() {                                 // erä ohi: possut hyppäävät kentältä oman heittäjänsä luo, miinat ja savut häviävät
  marks.guards.forEach((f) => (f.visible = false)); await wait(0.35); mines.forEach((m) => { puff(m, 3, L.dustOf(), { v: 1, up: 1, s: 0.5 }); L.root.remove(m.mesh); }); mines = [];
  await Promise.all(pigs().filter((u) => !u.gone && (u.where === "field" || u.where === "out")).map(async (u, i) => {
    const me0 = u.side === "me", y = me0 ? PI / 2 : -PI / 2, was = u.where; u.where = "lift"; u.flying = true; u.smoke = u.laid = false;
    if (was === "field") { const a = u.at.clone(), b = V(a.x * 0.7, -7, (me0 ? 1 : -1) * (L.A.hd + 4)), q0 = u.g.quaternion.clone(), q1 = wq(poseQuat("stand", y)); await wait(i * 0.08); snd("grunt", u.at, 0.5); await run(0.75, (k) => { u.at.lerpVectors(a, b, k); u.at.y = a.y + (b.y - a.y) * k * k + 22 * k * (1 - k); u.g.quaternion.copy(q0).slerp(q1, smooth(k)); }); }
    Object.assign(u, { pose: "stand", yaw: y, where: "bench", flying: false, loaded: false }); u.g.visible = false; L.turret(u).rotation.y = 0; L.aimOf(u).rotation.z = 0;
  }));
}
async function fight() {
  // Heitot vuorotellen. Erän avaus on heikoin paikka ja viimeinen heitto vahvin, joten seuraavan erän avaa se, jonka possuilla on enemmän kuntoa.
  const g = L.gen, sum = (d) => pigs().reduce((n, u) => n + (u.side === d && !u.gone ? u.hp : 0), 0); let lead = true;
  for (let round = 0; ; round++) for (let k = 0; k < 4; k++) {
    if (round && !k) { const d = sum("me") - sum("ai"); lead = d ? d > 0 : !lead; }
    const side = lead === !(k % 2) ? "me" : "ai";
     if (!bench(side).length) { if (k === 3) await gather(); continue; } const t = await (side === "me" ? myTurn() : claudeTurn()); if (g !== L.gen || !t) return; phase = "off"; await toss(...t); if (g !== L.gen) return;
    const left = (s) => pigs().some((u) => u.side === s && !u.gone); if (!left("me") || !left("ai")) { await wait(0.5); $("end").textContent = left("me") ? "Voitto" : left("ai") ? "Tappio" : "Tasapeli"; document.body.dataset.phase = "end"; phase = "end"; return; }
    if (k === 3) await gather(); else await wait(0.2);
  }
}

// ---- Kädessä oleva possu nousee kentän reunan takaa, muut odottavat vain ruudun kuvissa ----
const panMax = () => (innerWidth / innerHeight < 0.8 ? L.A.hw * 0.72 : 6);
function stand(dt) {
  const k = 1 - Math.exp(-dt * 14); for (const u of pigs()) {
    if (u.where !== "bench" || u.flying || u.gone) continue; const mine0 = u.side === "me", held = mine0 ? u === me && phase !== "ai" && (phase === "aim" || phase === "bar") : !!u.hand; if (!held) { u.at.y += (-9 - u.at.y) * k * 0.6; if (u.at.y < -6) u.g.visible = false; continue; }
    const h = u.hand || plan?.hand || handOf(L.A, "me", aimP); if (!u.g.visible) { u.g.visible = true; u.at.set(h.x, -4, h.z); } u.at.x += (h.x - u.at.x) * k; u.at.z += (h.z - u.at.z) * k; u.at.y += (h.y + (L.reduce ? 0 : Math.sin(L.clock * 2.2) * 0.07) - u.at.y) * k; u.g.quaternion.slerp(wq(poseQuat(u.pose, mine0 ? PI / 2 : -PI / 2)), k);
  }
  for (const u of pigs()) if (u.gear.includes("springs")) inner(u.p).position.y = (SPRING_H + 0.04) * Math.max(0, V(0, 1, 0).applyQuaternion(u.g.quaternion).y);   // jouset nostavat pystyssä olevaa possua
  for (const u of pigs()) if (u.gear.includes("smoke")) (u.cloud ||= L.cloud()).step(u.at, !!u.smoke && !u.gone && u.where === "field", dt); if (marks) marks.haze.step(marks.hazeAt || marks.haze.position, !!marks.hazeAt, dt, 0.45);
}

// ---- Varusteiden vertailu: sama heitto ja sama virhe neljälle possulle ----
const LANES = [[-7.8, [], ""], [-2.6, ["belt"], "Lyijyvyö"], [2.6, ["gyro"], "Gyro"], [7.8, ["fins"], "Evät"]]; let lanes = [], bareSim = null;
async function gearScene() {
  const g = L.gen, A = { ...L.A, items: [] }; L.A.objs.visible = false; view.x = 0; bareSim = createSim(A, 5); elBar.className = "timer on"; restBar(); placeBall(-1);
  lanes = LANES.map(([x, gear, name]) => { const u = L.add("me", ["base", ...gear]); Object.assign(u, { where: "lane", hp: 0, x0: x }); L.set(u, x, 9.4, PI / 2, "back"); const ring = L.area(1.5, 0xffffff, 0.16); ring.at(x, -2.2); const e = document.createElement("span"); e.className = "lane"; e.textContent = name || "Ei mitään"; $("hps").append(e); u.tag = e; return u; });
  for (let n = 0; ; n++) {
    const v = await new Promise((ok) => { if (!n) { wait(0.8).then(() => startBar(ok, 0.36)); } else { phase = "ready"; document.body.dataset.phase = "aim"; elBar.className = "timer on"; placeBall(-1); release = ok; } }); if (g !== L.gen) return; document.body.dataset.phase = "fly";
    const runs = lanes.map((u) => { const e = errorOf(v, "back", u.gear), hand = { x: u.x0, y: 1.3, z: 9.4 }, gy0 = u.gear.includes("gyro"); u.err = e; u.tip = heavy(u) && e.spin > 0.25; return bareSim.run([{ position: u.at.clone(), quaternion: u.g.quaternion.clone() }], 0, { hand, aim: { x: u.x0 + e.dir, z: -2.2 - e.len }, style: u.tip ? "stand" : "back", yaw: PI / 2 + (gy0 ? 0 : yawOf(v, zoneOf("back"))), spin: heavy(u) ? 0 : e.spin }); });
    await Promise.all(lanes.map(async (u, i) => { const r = runs[i], n = Math.max(1, r.frames.length - 24); let li = 0; await run(n / 120, (k) => { const j = Math.min(n - 1, Math.floor(k * n)), f = r.frames[j]; u.at.set(f[0], f[1], f[2]); u.g.quaternion.set(f[3], f[4], f[5], f[6]); for (; li < r.log.length && r.log[li].step <= j; li++) if (r.log[li].speed > 2.5) L.land(u, 0.6); }); u.pose = r.ends[0].pose; if (u.tip) await rock(u); }));
    await wait(1.5); if (g !== L.gen) return; await Promise.all(lanes.map((u) => { const a = u.at.clone(), q0 = u.g.quaternion.clone(), q1 = wq(poseQuat("back", PI / 2)); return run(0.55, (k) => { u.at.lerpVectors(a, V(u.x0, 0.66, 9.4), smooth(k)); u.at.y += 8 * k * (1 - k); u.g.quaternion.copy(q0).slerp(q1, smooth(k)); }); }));
  }
}

// ---- Kohtaus ----
function start(m = mode) {
  mode = m; phase = "off"; bar = null; plan = null; release = null; me = null; mines = []; aimP = goalP = null; $("hps").replaceChildren(); tags.clear(); document.body.dataset.mode = m; document.body.dataset.phase = "off"; elBar.className = "timer"; [...$("tabs").children].forEach((b) => b.setAttribute("aria-selected", b.dataset.m === m));
  const q = new URLSearchParams(location.search).get("a"), id = m === "gear" ? "takapiha" : FIELDS.includes(q) ? q : FIELDS[games % FIELDS.length]; L.setScene(id); L.A.objs.visible = true; rules = createRules(L.A); L.A.simH ||= createSim(L.A, 5); sim = L.A.simH; buildMarks();
  const tall = innerWidth / innerHeight < 0.8; Object.assign(view, m === "gear" ? { x: 0, z: 2.6, d: 28, w: 10.6, lift: tall ? 0 : 0.03 } : { x: 0, z: 1.2, d: 37, w: tall ? 7.4 : 12, lift: tall ? 0.09 : 0.09 }); view.sx = view.x; view.sz = view.z;
  if (m === "gear") { $("team").replaceChildren(); $("foes").replaceChildren(); return gearScene(); } const T = TEAMS[games++ % TEAMS.length];
  for (const side of ["me", "ai"]) T[side].forEach((gear, i) => { const u = L.add(side, gear); Object.assign(u, { where: "bench", hp: HP, gun: gear[0], loaded: false }); u.at.set(0, -9, 0); u.g.visible = false; u.g.quaternion.copy(wq(poseQuat("stand", u.yaw))); }); drawTeams(); fight();
}
let panIdle = 0;
function step(dt, real) {
  tick(); if (mode === "fight" && L.A) {
    if (phase === "aim") { const k = 1 - Math.exp(-real * 20); aimP.x += (goalP.x - aimP.x) * k; aimP.z += (goalP.z - aimP.z) * k; plan = aimPlan(me, aimP); drawPlan(); const edge = clamp(Math.abs(aimP.x) - (innerWidth / innerHeight < 0.8 ? 0 : 6), 0, 99) * Math.sign(aimP.x) * (innerWidth / innerHeight < 0.8 ? 0.7 : 0.75); view.x = clamp(edge, -panMax(), panMax()); } else if (phase === "off" && marks.dash.visible) clear();
    stand(real);
  }
  drawHp(); if (mode === "gear") for (const u of lanes) if (u.tag) { const [x, y] = L.px({ x: u.x0, y: -0.5, z: 12.5 }); u.tag.style.transform = `translate(${x}px, ${y}px) translateX(-50%)`; }
}

// ---- Ohjaus ----
function point(e) { if (phase !== "aim") return; const p = L.groundAt(e.clientX, e.clientY); canvas.style.cursor = "crosshair"; if (p.z > L.A.hd + 1.5) return; goalP = { x: clamp(p.x, -L.A.hw, L.A.hw), z: clamp(p.z, -L.A.hd, L.A.hd) }; }
const go = () => { if (phase === "aim") { aimP = { ...goalP }; plan = aimPlan(me, aimP); drawPlan(); startBar((v) => release?.(v)); } else if (phase === "ready") { const ok = release; startBar(ok); } else if (phase === "end") start("fight"); };
const press = () => { if (bar) { if (bar.fixed === null && (performance.now() - bar.t0) / 1000 > WAIT * 0.8) stopBar(ballNow()); return true; } return false; };
addEventListener("pointerdown", (e) => { sound.unlock(); sound.claimMusic(); touch = e.pointerType !== "mouse"; document.body.classList.toggle("touch", touch); if (bar && !e.target.closest?.("#mute, #tabs")) { e.preventDefault(); e.stopPropagation(); press(); skip = true; } }, { capture: true }); let skip = false;
canvas.addEventListener("pointermove", point);
canvas.addEventListener("pointerdown", (e) => { if (skip) return; point(e); if (!touch || phase === "end" || phase === "ready") { go(); skip = true; } });
addEventListener("pointerup", () => { skip = false; });
$("go").onclick = () => { if (!skip && !bar) go(); }; $("team").addEventListener("click", (e) => { const b = e.target.closest(".pig"); if (b) { b.blur(); swap(pigs()[b.dataset.u]); } });
const tile = (e) => e.target.closest?.("button[data-i]"); $("acts").addEventListener("click", (e) => { const b = tile(e); if (b) { choose(+b.dataset.i); b.blur(); } }); $("acts").addEventListener("pointerover", (e) => { const b = tile(e); if (b && e.pointerType === "mouse") choose(+b.dataset.i, false); }); $("acts").addEventListener("pointerleave", () => { if (phase === "aim") choose(me.pick || 0); });
addEventListener("keydown", (e) => { sound.unlock(); if (e.repeat || e.metaKey || e.ctrlKey) return; if ((e.code === "Space" || e.code === "Enter") && (e.target === document.body || bar)) { e.preventDefault(); if (!press()) go(); } if (/^[1-5]$/.test(e.key)) choose(+e.key - 1); if (e.code === "KeyQ" || e.code === "KeyW") swap(); });
$("tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { b.blur(); start(b.dataset.m); } });
const mute = () => { $("mute").setAttribute("aria-pressed", sound.prefs.muted); $("mute").setAttribute("aria-label", sound.prefs.muted ? "Palauta äänet" : "Mykistä"); }; sound.onChange(mute); mute(); $("mute").onclick = () => sound.set("muted", !sound.prefs.muted);
document.body.classList.toggle("touch", touch); start(new URLSearchParams(location.search).get("m") === "gear" ? "gear" : "fight"); L.play(step);
window.__vuoro = { L, get plan() { return plan; }, get phase() { return phase; }, get me() { return me; }, get rules() { return rules; }, get mines() { return mines; }, world, stateOf, field, bench, stopAt: (v) => bar && stopBar(v), aim: (x, z) => { goalP = { x, z }; aimP = { x, z }; }, choose, go, swap, start };   // testejä varten
