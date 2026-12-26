// Raha-areena: kolikoista kisataan jättikolikon päällä, ostokset tehdään kaupassa ja lopuksi mennään taisteluun.
// Säännöt: raha-saannot.js ja kauppa-saannot.js. Näyttämö, possut ja ajoituspalkki ovat samat kuin taistelussa.
import * as THREE from "../vendor/three.module.js";
import * as L from "./lava.js";
import { STYLES, poseQuat, flight, createSim, pace, LOST, PATTERNS, SPEED, ballAt } from "./heitto.js";
import { zoneOf } from "./saannot.js";
import * as M from "./kauppa-saannot.js";
import { createShop } from "./kauppa.js";
import { tipOnce } from "./vinkit.js";
import { createGearList } from "./varustelista.js";
import { LEVEL, enter, go as leaveTo, newRun, reveal, setPlaying, startSound, sound } from "./run.js";
import { playPair } from "./musiikki.js";
import * as C from "./raha-saannot.js";
import { COIN, coins as spray, createMarks, stepGlow, flashRing } from "./raha-kentta.js";

const { V, clamp, rnd, smooth, wrap, wq, run, wait, snd, puff, view } = L, $ = (id) => document.getElementById(id), body = document.body, PI = Math.PI, Q = () => new THREE.Quaternion(), pause = (ms) => new Promise((r) => setTimeout(r, ms));
const PRACTICE = new URLSearchParams(location.search).has("v"), RUN = PRACTICE ? newRun() : enter("market"); if (!RUN) await new Promise(() => {});      // enter vie jo toiselle sivulle
const ZONE = zoneOf(C.ZONE), other = (d) => (d === "me" ? "ai" : "me");
await Promise.race([document.fonts?.load("800 90px 'Baloo 2'").catch(() => {}), pause(2500)]);   // numerot piirretään kolikon pintaan
L.setScene(COIN);
const sim = createSim(L.A, 5), marks = createMarks();

// ---- Tila ----
const G = M.newMarket(C.START), newShelf = () => { M.sweep(G); shop.refresh(); };

let phase = "off", round = 0, part = 0, first = "me", turn = "me", me = null, done = null, aimP = { x: 0, z: 2 }, goalP = { ...aimP }, plan = null, bar = null, release = null, bought = false, draft = false, touch = matchMedia("(pointer: coarse)").matches, lastPat = -1;
const team = { me: [], ai: [] }, all = () => [...team.me, ...team.ai];
function make(side, i) { const u = L.add(side, [...G.pigs[side][i].gear]); Object.assign(u, { i, where: "bench", acted: false, hand: null, flying: false }); u.at.set(0, -9, 0); u.g.visible = false; return (team[side][i] = u); }
for (const side of ["me", "ai"]) [0, 1].forEach((i) => make(side, i));
function redress(u) { const v = make(u.side, u.i); v.acted = u.acted; L.drop(u); if (me === u) me = v; return v; }   // uudet varusteet possun päälle
const stateOf = (u) => ({ u, side: u.side, x: u.at.x, z: u.at.z, gear: u.gear }), field = (not) => all().filter((u) => u.where === "field" && u !== not), world = (not) => field(not).map(stateOf);

// ---- Yläreuna: kolikot, possut ja kierrokset ----
const shown = { ...G.coins }, restart = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
function coins() { for (const d of ["me", "ai"]) { const b = document.querySelector(`#side-${d} .purse b`); b.textContent = G.coins[d]; if (shown[d] !== G.coins[d]) restart(b, "bump"); shown[d] = G.coins[d]; } }
const deny = () => restart(document.querySelector("#side-me .purse"), "deny");
const ports = [...document.querySelectorAll(".port")], pigOf = (b) => team[b.dataset.side][+b.dataset.i];
const foeGear = createGearList({ root: $("side-ai"), icon: ".port", idOf: (b) => b.dataset.i, gearOf: (b) => G.pigs.ai[b.dataset.i].gear, free: () => place === "table" && phase !== "bar", under: () => $("side-ai") });   // kaupassa vihollinen nousee jalustalle
// Pienoiskuvat piirretään omalle kankaalleen sivun päälle, joten toimineen possun himmennys on vielä sen päällä
const shades = ports.map(() => body.appendChild(Object.assign(document.createElement("i"), { className: "shade" })));
function shade() { ports.forEach((b, k) => { const r = b.getBoundingClientRect(); shades[k].style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${getComputedStyle(b).borderRadius}`; shades[k].classList.toggle("on", b.classList.contains("used")); }); }
addEventListener("resize", shade);
function paint() {
  body.dataset.phase = phase; body.dataset.turn = turn; body.classList.toggle("draft", draft);
  for (const d of ["me", "ai"]) $("side-" + d).classList.toggle("on", turn === d);
  for (const b of ports) { const u = pigOf(b); b.classList.toggle("used", u.acted && !draft); b.classList.toggle("now", !draft && u === me && (turn === u.side)); b.disabled = place === "shop" ? turn === "me" && !draft && u.side === "me" && u !== me && (u.acted || bought) : u.side === "me" && (u.acted || phase !== "aim"); }
  foeGear.refresh();
  shade(); $("rounds").innerHTML = Array.from({ length: C.ROUNDS }, (_, k) => k === round && !draft ? `<span>${C.ORDER.map((o, j) => `<i class="${o ? other(first) : first}${j < part || turn === "none" ? " used" : j === part ? " now" : ""}"></i>`).join("")}</span>` : `<i class="${k < round || draft ? "used" : ""}"></i>`).join(""); $("rounds").setAttribute("aria-label", `Kierros ${Math.min(round + 1, C.ROUNDS)}/${C.ROUNDS}`);
  for (const id of ["throw", "toShop"]) $(id).disabled = phase !== "aim";
  $("low").classList.toggle("off", phase !== "aim"); $("leave").disabled = phase !== "shop"; $("leave").firstElementChild.textContent = draft ? "Taisteluun" : "Areenalle";
}

// ---- Paikat ----
let place = "table", music = null;                       // music: sama kappale kahtena, areenalla ja kaupassa
// Omat possut ovat areenalla alhaalla isoina, kaupassa ylhäällä
async function go(p) {
  if (place === p) return; place = p; music?.(p === "shop" ? 1 : 0); const c = $("curtain"), still = L.reduce; c.style.top = Math.max(...["me", "ai"].map((d) => $("side-" + d).getBoundingClientRect().bottom)) + "px"; if (!still) { c.classList.add("on"); await pause(150); }
  body.dataset.place = p; const own = ports.filter((b) => b.dataset.side === "me"); if (p === "table") { shop.drop(); $("dock").append(...own); } else $("side-me").prepend(...own); paint(); if (still) return; await pause(40); c.classList.remove("on"); await pause(150);
}
const shop = createShop(G, { free: () => phase === "shop" && turn === "me" && (draft || (!me.acted && !bought)), sound, coins, deny, taken: () => { bought = true; if (draft) { const f = done; done = null; phase = "off"; paint(); pause(700).then(f); } else { const u = me; paint(); pause(900).then(() => { if (me === u && bought) leaveShop(); }); } } });   // yksi ostos käyntiä kohden, sitten vuoro päättyy

// ---- Vinkit: kukin kerran, silloin kun asia tulee eteen ----
const box = (id, x0, y0, x1, y1) => { $(id).style.cssText = `left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px`; };
function ringBox(r) { const p = Array.from({ length: 24 }, (_, i) => L.px(V(Math.cos((i / 24) * 2 * PI) * r, 0, Math.sin((i / 24) * 2 * PI) * r))); return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))]; }
function pigBox(u) { const [x, y] = L.px(u.at), s = L.px(V(u.at.x + 1.7, u.at.y, u.at.z))[0] - x; return [x - s, y - s, x + s, y + s]; }
const tip = async (key, list, delay) => { if (!PRACTICE) await tipOnce(key, list, delay); };
const OVAL = "0px;border-radius:50%;--z:0";                 // soikea valokeila
const TIPS = {
  start: () => { box("spot", ...ringBox(6)); return [{ at: "#spot", side: "below", r: OVAL, title: "Kisaa kolikoista", text: `${touch ? "Vedä possua sormella ja heitä keskelle." : "Heitä possu keskelle."} Kullasta saa 5, hopeasta 3 ja kuparista 1.` }, { at: "#rounds", side: "below", r: 24, pad: 10, title: "Viisi kierrosta", text: "Kolikot maksetaan, kun jokainen possu on toiminut kerran. Lopuksi taistellaan." }]; },
  push: (u) => { box("spot", ...pigBox(u)); return [{ at: "#spot", side: "below", r: OVAL, title: "Tönäise pois", text: "Osu vihollisen possuun kärsä edellä. Reunan yli pudonnut ei ansaitse mitään." }]; },
  choice: () => [{ at: "#low button:not([hidden])", side: "above", r: 24, title: "Heitä tai osta", text: "Jokainen possu toimii kerran kierroksessa. Kauppaan menevä ei silloin heitä." }],
  shop: () => [{ at: "#shelf .grp", side: "above", title: "Varustaudu taisteluun", text: "Possu saa yhden tavaran käynnillä. Tavarat vaihtuvat joka kierroksella." }],
};

// ---- Ajoituspalkki ----
const elBar = $("timer"), elBall = $("ball"), WAIT = 0.2, MISS = [0x57c46f, 0xe9cf5c, 0xe8923a, 0xc8413a].map((c) => new THREE.Color(c));
const missColor = (d) => { const k = d <= 0 ? 0 : 1 + Math.min(1.999, d / 2.2), i = Math.floor(k); return `#${MISS[i].clone().lerp(MISS[Math.min(3, i + 1)], k - i).getHexString()}`; };
function restBar() { const z = ZONE * 50, st = []; for (let i = 0; i <= 50; i++) { const v = i / 50; if (v > ZONE) st.push([v, missColor(C.error(v, me.gear).off)]); } $("rail").style.background = `linear-gradient(${[...st].reverse().map(([v, c]) => `${c} ${50 - v * 50}%`).join()}, ${st.map(([v, c]) => `${c} ${50 + v * 50}%`).join()})`; Object.assign($("zone").style, { top: `${50 - z}%`, bottom: `${50 - z}%` }); }
const placeBall = (v) => (elBall.style.top = `${50 - v * 50}%`), ballNow = () => ballAt(bar.p, (performance.now() - bar.t0) / 1000 - WAIT, SPEED);
function startBar() { if (!again) lastPat = (lastPat + 1 + Math.floor(Math.random() * (PATTERNS.length - 1))) % PATTERNS.length; again = false; elBar.className = "timer on run"; bar = { p: PATTERNS[lastPat], t0: performance.now() }; placeBall(-1); phase = "bar"; paint(); }
// Peruttu heitto palaa tähtäykseen. Pallon liike pysyy samana, jotta perumalla ei voi arpoa helpompaa.
let again = false;
function cancel() { if (!bar) return; bar = release = null; again = true; placeBall(-1); elBar.className = "timer on"; setPhase("aim"); }
function stopBar(v) { const good = Math.abs(v) <= ZONE; bar = null; phase = "off"; placeBall(v); elBar.classList.remove("run"); elBar.classList.add(good ? "good" : "bad"); sound.hit("table", 0.25, 0); setTimeout(() => elBar.classList.remove("on", "good", "bad"), 500); release?.(v); }

// ---- Heitto ----
// Kärsä edellä lennetään vain, kun osutaan johonkuhun. Muuten possu lentää ja laskeutuu jaloilleen.
const styleOf = (out) => (out.hits.length ? "nose" : "stand");
const aimPlan = (u, p) => { const S = world(u), goal = C.inside(p), out = C.foresee(S, stateOf(u), goal); return { u, S, goal, out, f: flight(L.A, out.hand, out.at, styleOf(out)) }; };
const calm = (F) => { const e = F[F.length - 1]; let i = F.length - 1; while (i > 0 && F[i - 1].every((v, k) => Math.abs(v - e[k]) < 0.015)) i--; return Math.min(F.length, i + 5); };
// Vapaa kieriminen fysiikalla: asento on sattumaa, paikka ei
async function tumble(u, to, turnV) {
  const a = u.at.clone(), q = u.g.quaternion.clone(), best = sim.stopAt(to, (aim, m) => sim.run([{ position: a, quaternion: q }], 0, { hand: a, aim, launch: sim.toss(a, aim), style: "side", yaw: 0, spin: 0.8, start: q, turn: turnV.clone().multiplyScalar(m) })); if (best.bad > LOST) return L.fly(u, to.x, to.z, { h: 1.4, pose: "side", turns: 1 });
  const n = calm(best.frames), z = best.frames[n - 1], down = best.log.find((h) => h.step > 20)?.step ?? n - 1, ox = to.x - z[0], oz = to.z - z[2]; let li = 0;
  await run(n / 120, (k) => { const i = Math.min(n - 1, Math.floor(k * n)), f = best.frames[i], s = pace(i, down); u.at.set(f[0] + ox * s, f[1], f[2] + oz * s); u.g.quaternion.set(f[3], f[4], f[5], f[6]); for (; li < best.log.length && best.log[li].step <= k * n; li++) if (best.log[li].speed > 2.5) L.land(u, Math.min(0.8, best.log[li].speed / 14)); });
  const { pose } = best.ends[0], c = V(1, 0, 0).applyQuaternion(u.g.quaternion); u.pose = pose === "lean" ? "side" : pose; u.yaw = Math.atan2(-c.z, c.x); if (u.pose === "nose") await L.fly(u, u.at.x, u.at.z, { h: 0.5, pose: "side", turns: 0, hop: 0.1 });
}
const splash = (u) => { spray(V(u.at.x, -1.5, u.at.z), 14, 5, 1.6); snd("clank", u.at, 0.6); sound.cue("pot"); };
async function off(u, x, z, h) { let hit = false; run(1.6, () => { if (!hit && u.at.y < -1.6) { hit = true; splash(u); } }); await L.fly(u, x, z, { h, pose: "side", turns: 1 }); Object.assign(u, { where: "bench", gone: false, flying: false }); u.g.visible = false; }
function clash(p, k = 1) { snd("clank", p); snd("stomp", p, k); L.light(p, 1); L.quake(0.6 * k); puff(p, 16, 0xffe2a0, { v: 7, up: 5, s: 0.5, life: 0.4, g: 10, grow: 0 }); if (k === 1) L.slowMo(0.3, 90); }
// Työnnetyt liikkuvat kaikki samassa ajassa: ketjussa seuraava lähtee juuri sillä hetkellä, kun edellinen osuu siihen
async function shoved({ moves, log }) {
  const list = moves.map((m) => {
    const u = m.t.u, S = [0]; for (let i = 1; i < m.path.length; i++) S.push(S[i - 1] + Math.hypot(m.path[i][0] - m.path[i - 1][0], m.path[i][1] - m.path[i - 1][1])); const len = S[S.length - 1], a = Math.atan2(m.to.z - m.from.z, m.to.x - m.from.x);
    return { m, u, S, len, y: u.at.y, q: u.g.quaternion.clone(), axis: V(Math.sin(a), 0, -Math.cos(a)), turns: m.to.over ? len / 4.4 : Math.round(len / 4.4), yaw: rnd(-0.8, 0.8) * Math.min(1, len / 3), go: false, wet: false };
  }), far = list.some((o) => o.m.to.over), T = Math.max(...list.map((o) => (o.m.to.over ? o.m.end / 120 + 0.75 : (o.m.path.length - 1) / 120)), 0.2); let li = 0; const r = Q();
  await run(T, (_, t) => {
    const f = Math.min(t, T) * 120; for (; li < log.length && log[li].step <= f; li++) { const h = log[li], p = V(h.x, 0.9, h.z), k = Math.min(1, h.speed / 12); snd("clank", p, 0.9 * k); snd("stomp", p, 0.8 * k); L.quake(0.35 * k); puff(p, Math.round(10 * k), 0xffe2a0, { v: 5, up: 4, s: 0.4, life: 0.3, g: 10, grow: 0 }); }
    for (const o of list) {
      const { m, u, S } = o; if (f < m.start) continue; if (!o.go) { o.go = true; u.flying = true; u.flash = 1; snd("squeal", u.at, 0.6, u.side === "me" ? 1.1 : 0.9); }
      const x = Math.min(f, m.to.over ? m.end : m.path.length - 1), i = Math.floor(x), j = Math.min(i + 1, m.path.length - 1), k = x - i, late = m.to.over ? Math.max(0, f - m.end) / 120 : 0, v = Math.hypot(m.vx, m.vz), s = S[i] + (S[j] - S[i]) * k + late * v, turn = o.len > 0.01 ? (s / o.len) * o.turns * 2 * PI : 0, hop = Math.min(1, (f - m.start) / 120 / 0.26), p = m.path;
      u.at.set(p[i][0] + (p[j][0] - p[i][0]) * k + m.vx * late, o.y + 0.34 * Math.sin(turn) ** 2 + 0.55 * Math.min(1, o.len / 3) * 4 * hop * (1 - hop) - (L.G * late * late) / 2, p[i][1] + (p[j][1] - p[i][1]) * k + m.vz * late);
      u.g.quaternion.copy(o.q).premultiply(r.setFromAxisAngle(L.UP, o.yaw * Math.min(1, s / (o.len || 1)))).premultiply(r.setFromAxisAngle(o.axis, -turn)); if (late && !o.wet && u.at.y < -1.6) { o.wet = true; splash(u); }
    }
  });
  for (const { m, u, yaw } of list) { u.yaw += yaw; u.flying = false; if (m.to.over) { u.where = "bench"; u.gone = false; u.g.visible = false; } }
}
async function toss(u, pl, v) {
  const e = C.error(v, u.gear), out = C.foresee(pl.S, stateOf(u), pl.goal, e), { hand, at, D, hits, to } = out, hit = hits.length, dx = Math.cos(D), dz = Math.sin(D), roll = V(dz * 9 + rnd(-1, 1), rnd(-3, 3), -dx * 9 + rnd(-1, 1)), P = styleOf(out), clean = !hit && !to.over && !e.off, cut = hit || to.over || clean ? 0 : 1.1, f = flight(L.A, hand, { x: at.x - dx * cut, z: at.z - dz * cut }, P), a0 = u.at.clone(), q0 = u.g.quaternion.clone(), q1 = wq(poseQuat(P, -D)), tip = Q().setFromAxisAngle(V(dz, 0, -dx), 0.75), wild = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
  marks.clear(); u.hand = null; u.flying = true; snd("grunt", u.at, 0.8, u.side === "me" ? 1.1 : 0.9);
  await run(f.T, (k) => { const s = f.T * k; u.at.set(hand.x + f.v.x * s + (a0.x - hand.x) * (1 - k), hand.y + f.v.y * s - (L.G * s * s) / 2 + (a0.y - hand.y) * (1 - k), hand.z + f.v.z * s); if (!to.over) u.at.y = Math.max(u.at.y, hit ? 0.85 : STYLES[P].y); u.g.quaternion.copy(q0).slerp(q1, smooth(Math.min(1, k * 1.5))); if (hit) u.g.quaternion.premultiply(Q().slerp(tip, smooth(k))); if (e.spin > 0.25) u.g.quaternion.premultiply(Q().setFromAxisAngle(wild, e.spin * 8 * k)); });
  if (hit) { hits.forEach((s, i) => clash(u.at.clone().lerp(s.u.at, 0.5), i ? 0.5 : 1)); u.where = "field"; await Promise.all([shoved(out), tumble(u, to, roll)]); }
  else if (to.over) await off(u, to.x + dx * 1.2, to.z + dz * 1.2, 0.5);
  else if (clean) { L.land(u, 0.9); Object.assign(u, { where: "field", pose: P, yaw: -D }); const y = STYLES[P].y, r = Q(), side = V(dz, 0, -dx); await run(0.38, (k) => { u.at.set(to.x, y + 0.32 * 4 * k * (1 - k), to.z); u.g.quaternion.copy(q1).premultiply(r.setFromAxisAngle(side, Math.sin(k * 2 * PI) * (1 - k) * 0.14)); }); }
  else { L.land(u, 0.9); u.where = "field"; await tumble(u, to, roll); }
  u.flying = false; field().forEach((t) => (t.flying = false));
}

// ---- Palkan jälkeen possut hyppäävät pois, ja seuraava kierros alkaa tyhjältä kolikolta ----
const sideZ = (u) => (u.side === "me" ? 1 : -1) * (C.R + 4);
async function hopOut(u) { u.flying = true; const a = u.at.clone(), q0 = u.g.quaternion.clone(), q1 = wq(poseQuat("stand", u.side === "me" ? PI / 2 : -PI / 2)); snd("grunt", u.at, 0.6); await run(0.55, (k) => { u.at.set(a.x * (1 - 0.3 * k), a.y + (-7 - a.y) * k * k + 20 * k * (1 - k), a.z + (sideZ(u) - a.z) * k); u.g.quaternion.copy(q0).slerp(q1, smooth(k)); }); u.g.visible = false; u.flying = false; u.where = "bench"; }
const leave = () => Promise.all(field().map(async (u, i) => { u.flying = true; await wait(i * 0.08); await hopOut(u); }));

// ---- Oma vuoro ----
const setPhase = (p) => { phase = p; paint(); }, ready = () => { restBar(); placeBall(-1); elBar.className = "timer on"; };
// Tähtäys ei ala oman possun päältä, jotta nopea heitto ei tönäise sitä vahingossa
function fresh() { const own = field(me).filter((t) => t.side === "me"); if (own.every((t) => C.far(goalP, t.at) > C.GAP)) return; const spots = Array.from({ length: 48 }, (_, i) => { const a = i * 2.4, d = 0.75 * Math.sqrt(i); return { x: Math.cos(a) * d, z: Math.sin(a) * d }; }); goalP = spots.find((p) => own.every((t) => C.far(p, t.at) > C.GAP + 0.1)) || goalP; aimP = { ...goalP }; }
function take(u) { me = u; fresh(); ready(); setPhase("aim"); }
function select(u) { if (!done || phase !== "aim" || u === me || u.acted) return; take(u); snd("grunt", V(0, 0, 0), 0.5); }
const finish = () => { marks.clear(); elBar.classList.remove("on"); const f = done; done = null; me.acted = true; setPhase("off"); f(); };
async function throwNow() { if (phase !== "aim") return; aimP = { ...goalP }; plan = aimPlan(me, aimP); marks.draw(plan); release = async (v) => { release = null; paint(); await toss(me, plan, v); finish(); }; startBar(); }
async function enterShop() {
  if (!done || phase !== "aim") return; setPhase("off"); marks.clear(); elBar.className = "timer"; me.where = "shop"; bought = false; shop.select("me", me.i); shop.home(); shop.refresh(); await go("shop"); setPhase("shop"); await tip("shop", TIPS.shop);
}
// Ostajan voi vaihtaa kaupassa, kunnes jotain on ostettu. Areenalle palataan sillä possulla, joka on esillä.
function shopFor(u) { if (u !== me) { if (phase !== "shop" || bought || u.acted) return; me.where = "bench"; me = u; me.where = "shop"; paint(); } shop.select("me", u.i); }
async function leaveShop() {
  if (phase !== "shop") return; if (draft) { const f = done; done = null; passed.me = true; setPhase("off"); return f(); }
  setPhase("off"); me.where = "bench"; if (bought) { me = redress(me); await go("table"); return finish(); }
  await go("table"); take(me);
}
async function myTurn() {
  await go("table"); sound.cue("yourTurn"); const free = team.me.filter((u) => !u.acted), u = free[0], foe = field().find((t) => t.side === "ai");
  me = u; paint(); if (foe) await tip("push", () => TIPS.push(foe));
  const turnDone = new Promise((ok) => { done = ok; take(me); }); if (round) await tip("choice", TIPS.choice, 200);
  return turnDone;
}

// ---- Clauden vuoro ----
async function claudeShops(free) {
  const o = M.claude(G), u = o && free.find((x) => x.i === o.i); if (!u || (round && G.coins.ai < 14 && Math.random() < 0.5)) return false;   // joskus Claude säästää ja heittää
  me = u; paint(); await go("shop"); await shop.claudeTakes(o);
  u.where = "bench"; u.acted = true; redress(u); return true;
}
async function claudeTurn() {
  await go("table"); me = null; paint(); await wait(0.35); const free = team.ai.filter((u) => !u.acted); if (await claudeShops(free)) return;
  const o = C.think(world(), free.map(stateOf), ZONE), u = o.me.u; me = u; paint();
  u.where = "hand"; const S = world(u), goal = o.goal, out = C.foresee(S, stateOf(u), goal), pl = { u, S, goal, out, f: flight(L.A, out.hand, out.at, styleOf(out)) }; u.pose = u.hold = styleOf(out); u.hand = out.hand; await wait(0.5); marks.dashes(u.at, pl.f, out.hand); await wait(0.55); await toss(u, pl, C.miss(ZONE)); u.acted = true;
}

// ---- Palkka: renkaat syttyvät laidalta keskelle, ja kolikot lentävät kukkaroon ----
function float(u, pay) { const el = document.createElement("div"), [x, y] = L.px(u.at, 1.5); el.className = "float" + (pay === 5 ? " big" : ""); el.style.cssText = `left:${clamp(x, 50, innerWidth - 50)}px;top:${Math.max(150, y)}px;--c:${u.side === "me" ? "var(--pink)" : "var(--blue)"}`; el.innerHTML = `<b>+${pay}</b>`; $("floats").append(el); return el; }
function collect(el, side, pay, delay) {
  const to = document.querySelector(`#side-${side} .purse b`).getBoundingClientRect();
  return new Promise((ok) => { const add = () => { G.coins[side] += pay; coins(); sound.cue("pot"); el.remove(); ok(); }; if (L.reduce) return add(); const n = el.firstElementChild, r = n.getBoundingClientRect(), dx = to.left + to.width / 2 - r.left - r.width / 2, dy = to.top + to.height / 2 - r.top - r.height / 2; n.animate([{ transform: "none" }, { transform: `translate(${dx * 0.3}px,${dy * 0.62}px) scale(.8)`, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px) scale(.5)` }], { duration: 560, delay, easing: "cubic-bezier(.45,0,.25,1)", fill: "both" }).onfinish = add; });
}
async function payday() {
  me = null; turn = "none"; paint(); await wait(0.35); const flying = [];
  for (const { pay } of [...C.RINGS].reverse()) { const on = field().filter((u) => C.payAt(u.at) === pay); if (!on.length) continue; flashRing(pay); on.forEach((u, i) => { spray(V(u.at.x, 1, u.at.z), pay * 2 + 1, pay); u.flash = 0.6; flying.push(collect(float(u, pay), u.side, pay, 380 + i * 90)); }); sound.cue(pay === 5 ? "double" : "points", pay * 2); await wait(0.55); }
  await Promise.all(flying); await wait(0.25); await leave();
}

// ---- Peli ----
const passed = { me: false, ai: false };
async function lastShelf(first) {                       // viimeinen hylly: vuorotellen yksi tavara, kunnes kumpikin on valmis
  draft = G.last = true; turn = first; me = null; newShelf(); await go("shop"); shop.home();
  for (let d = first; !(passed.me && passed.ai); d = other(d)) {
    if (passed[d]) continue; turn = d;
    if (d === "me") { shop.home(); await new Promise((ok) => { done = ok; setPhase("shop"); shop.refresh(); }); }
    else { setPhase("off"); await pause(300); const o = M.claude(G); if (o) await shop.claudeTakes(o); else passed.ai = true; }
  }
}
function fight() { RUN.pigs = G.pigs; setPlaying(); leaveTo(RUN, "fight"); }
async function play() {
  await pause(650); await tip("start", TIPS.start); first = "me";
  for (round = 0; round < C.ROUNDS; round++, first = other(first)) {
    all().forEach((u) => (u.acted = false)); G.left = C.ROUNDS - round; if (round) newShelf();
    for (part = 0; part < 4; part++) { turn = C.ORDER[part] ? other(first) : first; paint(); if (turn === "me") await myTurn(); else await claudeTurn(); await wait(0.15); }
    await go("table"); await payday();
  }
  await lastShelf(first); fight();
}

// ---- Silmukka: kädessä oleva possu seuraa tähtäystä ----
function step(dt, real) {
  if (bar) placeBall(ballNow()); const tall = innerWidth / innerHeight < 0.8, k = 1 - Math.exp(-real * 20), h = 1 - Math.exp(-real * 13);
  if (phase === "aim") { aimP.x += (goalP.x - aimP.x) * k; aimP.z += (goalP.z - aimP.z) * k; plan = aimPlan(me, aimP); marks.draw(plan); } else if (phase === "off" && marks.shown && turn === "me") marks.clear();
  for (const u of all()) {
    if (u.flying || u.where === "field" || u.where === "shop") continue; const held = u.hand || (u === me && u.side === "me" && ["aim", "bar"].includes(phase) && plan?.out.hand); if (!held) { u.at.y += (-9 - u.at.y) * h * 0.6; if (u.at.y < -6) u.g.visible = false; continue; }
    if (!u.g.visible) { u.g.visible = true; u.at.set(held.x, -4, held.z); } u.at.x += (held.x - u.at.x) * h; u.at.z += (held.z - u.at.z) * h; u.at.y += (held.y + (L.reduce ? 0 : Math.sin(L.clock * 2.2) * 0.07) - u.at.y) * h; u.g.quaternion.slerp(wq(poseQuat(u.hand ? u.hold : styleOf(plan.out), u.side === "me" ? PI / 2 : -PI / 2)), h);
  }
  Object.assign(view, { x: tall ? 0.95 : 0, z: tall ? 0.6 : 1.9, d: 29.5, w: 11.2, lift: tall ? 0.02 : 0.055 }); stepGlow(real);
}

// ---- Ohjaus ----
// Hiirellä possu on osoittimen kohdalla. Sormella possua vedetään mistä kohtaa ruutua tahansa, eikä se hyppää sormen alle.
const aimAt = (p) => { const d = Math.hypot(p.x, p.z), k = d > C.R - 0.5 ? (C.R - 0.5) / d : 1; goalP = { x: p.x * k, z: p.z * k }; };
let drag = null; const grab = (e) => (drag = { id: e.pointerId, x: e.clientX, y: e.clientY });
function point(e) {
  if (e.pointerType !== "mouse") { if (e.pointerId !== drag?.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; grab(e); if (phase === "aim") aimAt(L.slide(goalP, dx, dy)); return; }
  if (phase !== "aim") return; const p = L.groundAt(e.clientX, e.clientY); if (p.z <= C.R + 1.5) aimAt(p);
}
const press = () => { if (!bar) return false; if ((performance.now() - bar.t0) / 1000 > WAIT * 0.8) stopBar(ballNow()); return true; }, canvas = $("view"); let skip = false;
addEventListener("pointerdown", (e) => { if (e.isPrimary) skip = false; touch = e.pointerType !== "mouse"; if (e.button || e.ctrlKey) { skip = true; if (e.button !== 1) cancel(); return; } if (bar && !e.target.closest?.(".mute, .undo")) { e.preventDefault(); e.stopPropagation(); press(); skip = true; } }, { capture: true });
addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointermove", point);
canvas.addEventListener("pointerdown", (e) => { if (skip) return; if (touch) { if (!drag) grab(e); return; } point(e); throwNow(); skip = true; });
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, (e) => { if (e.pointerId === drag?.id) drag = null; });
const thumb = (id, fn) => $(id).addEventListener("pointerdown", (e) => { if (!e.isPrimary && !bar) fn(); }); thumb("throw", throwNow);   // toinen peukalo: selain ei tee siitä click-tapahtumaa
const click = (id, fn) => $(id).addEventListener("click", (e) => { e.currentTarget.blur(); if (!skip) fn(); }); click("throw", throwNow); click("undo", cancel); click("toShop", enterShop); click("leave", leaveShop);
for (const b of ports) b.addEventListener("click", (e) => { if (e.detail) b.blur(); const u = pigOf(b); if (place === "table") return u.side === "me" && select(u); if (shop.busy) return; if (u.side === "me" && turn === "me" && !draft) shopFor(u); else shop.select(u.side, u.i); });
addEventListener("keydown", (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "Space") { if (e.target.closest?.(".card, .slot, button:focus-visible")) return; e.preventDefault(); if (!press()) { if (phase === "shop") leaveShop(); else throwNow(); } }
  else if (e.key === "Escape") cancel();
  else if ((e.code === "KeyQ" || e.code === "KeyW") && turn === "me" && !draft) { const u = team.me.find((q) => q !== me && !q.acted); if (u) (place === "table" ? select : shopFor)(u); }   // samat näppäimet kuin taistelussa
  else if (e.key === "1" || e.key === "2") { const b = ports.find((q) => q.dataset.side === "me" && +q.dataset.i === +e.key - 1); if (!b.disabled) b.click(); }
});
coins(); paint(); L.R.compile(L.scene, L.cam); L.play(step); startSound(); music = playPair(sound, LEVEL.kauppa); reveal(); play();
if (PRACTICE) window.__raha = { G, C, L, M, team, field, world, shop, aim: (x, z) => { goalP = { x, z }; aimP = { x, z }; }, go: throwNow, enterShop, leaveShop, stopAt: (v) => bar && stopBar(v), get phase() { return phase; }, get round() { return round; }, get turn() { return turn; }, get me() { return me; }, get plan() { return plan; }, get goal() { return goalP; }, get place() { return place; }, get draft() { return draft; }, get bar() { return !!bar; }, fight };   // testejä varten
