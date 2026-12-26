// Taistelu. Kenttä on erän alussa tyhjä, ja possut heitetään vuorotellen yksi kerrallaan. Yksi pysäytys ajoituspalkissa ratkaisee heiton.
// saannot.js päättää, mitä heitosta seuraa, ja sama laskenta tekee esikatselun. claude.js pelaa vastustajan.
// teot.js näyttää laukaukset ja osumat, merkit.js esikatselun, lava.js on näyttämö. Täällä ovat vuorot, heitto, ohjaus ja pelin loppu.
import * as THREE from "../vendor/three.module.js";
import { inner, SPRING_H } from "./gear.js";
import { STYLES, yawOf, poseQuat, flight, handOf, createSim, pace, LOST, PATTERNS, SPEED, ballAt, rocket } from "./heitto.js";
import { createRules, errorOf, zoneOf, far, angle, actsOf, HP, HELMET, FALL, REACH, TOUCH, SNAP } from "./saannot.js";
import { createMind } from "./claude.js";
import { createMarks } from "./merkit.js";
import { createShow, heavy } from "./teot.js";
import { createGore } from "./veri.js";
import { createFire } from "./tuli.js";
import { picture } from "./kuvat.js";
import { createGearList } from "./varustelista.js";
import { enter, save, toMenu, reveal, startSound, sound } from "./run.js";
import { tipOnce, FIGHT } from "./vinkit.js";
import { RESULTS, createResult, onAnyKey } from "./tulos.js";
import { loadTrack } from "./musiikki.js";
import { fx } from "./aseaanet.js";
import * as L from "./lava.js";

const { V, clamp, rnd, smooth, wrap, wq, run, wait, snd, puff, view, gy } = L, $ = (id) => document.getElementById(id), PI = Math.PI, canvas = $("view"), body = document.body, Q = () => new THREE.Quaternion();
// Keskeneräinen peli. ?v=1…6 avaa sen sijaan irrallisen harjoituksen, ?a= valitsee sen areenan, ?me=backgun,springs|rifle ja ?ai= varusteet, ja ?auto panee Clauden pelaamaan molemmat puolet.
const params = new URLSearchParams(location.search), AUTO = params.has("auto"), RUN = params.has("v") ? null : enter("fight", "over");
const DRILLS = [
  { me: [["backgun", "shotguns"], ["backgun", "harpoon", "mines"]], ai: [["backgun", "broadside"], ["backgun", "smoke"]] },
  { me: [["rifle", "gatling"], ["backgun", "flamer", "springs"]], ai: [["backgun", "tesla", "helmet"], ["mortar", "plates"]] },
  { me: [["mortar", "blade"], ["backgun", "rockets", "broadside"]], ai: [["backgun", "gatling", "deadman"], ["backgun", "flamer", "spikes"]] },
  { me: [["backgun", "tesla", "springs", "gyro"], ["backgun", "shotguns", "belt"]], ai: [["rifle", "mines"], ["backgun", "blade", "rockets"]] },
  { me: [["backgun", "harpoon", "springs"], ["backgun", "gatling", "springs", "belt"]], ai: [["backgun", "harpoon", "fins"], ["backgun", "shotguns", "periscope"]] },
  { me: [["backgun"], ["backgun"]], ai: [["backgun"], ["backgun"]] },
], drill = DRILLS[clamp((parseInt(params.get("v")) || 1) - 1, 0, DRILLS.length - 1)], team = (d) => params.get(d)?.split("|").map((g) => g.split(",")) || drill[d], TEAMS = RUN ? { me: RUN.pigs.me.map((p) => p.gear), ai: RUN.pigs.ai.map((p) => p.gear) } : { me: team("me"), ai: team("ai") };
await document.fonts?.load("800 90px 'Baloo 2'").catch(() => {});   // esineiden tekstit piirretään tekstuureihin

let phase = "off", me = null, aimP = null, goalP = null, plan = null, bar = null, release = null, touch = matchMedia("(pointer: coarse)").matches, lastPat = -1, rules, mind, sim, marks, W, acts;
const setPhase = (p) => { phase = p; body.dataset.phase = p; foeGear.refresh(); }, pigs = () => L.pigs, bench = (side) => pigs().filter((u) => u.side === side && u.where === "bench" && !u.gone), field = () => pigs().filter((u) => u.where === "field" && !u.gone);
const stateOf = (u) => ({ u, side: u.side, x: u.at.x, z: u.at.z, pose: u.pose, yaw: u.yaw, loaded: u.loaded, hp: u.hp, shield: u.shield, burn: u.burn, fresh: u.fresh, bomb: u.bomb, blown: u.blown, gear: u.gear, gun: u.gun, smoke: !!u.smoke, horn: !!u.horn, called: !!u.called }), world = () => Object.assign(field().map(stateOf), { mines: W.mines });
// Vahtialue näkyy vain paikallaan olevalla possulla. Liikkeelle lähtenyt menettää sen heti ja saa sen takaisin pysähdyttyään.
// rest: missä possu viimeksi seisoi. Laukauksen potku ja pieni nytkähdys eivät vielä ole liikettä.
function guards(dt, real) {
  const list = []; for (const u of pigs()) {
    if (u.where !== "field" || u.gone || !u.hp) { u.rest = u.was = null; continue; } const v = u.was && dt > 0 ? u.was.distanceTo(u.at) / dt : 9; (u.was ||= V()).copy(u.at); u.calm = u.flying || v > 0.3 ? 0 : (u.calm || 0) + dt;
    if (u.calm > 0.1) (u.rest ||= V()).copy(u.at); else if (u.rest && (u.flying || u.rest.distanceTo(u.at) > 0.35)) u.rest = null; if (u.rest && u.loaded) list.push({ ...stateOf(u), x: u.rest.x, z: u.rest.z });
  }
  marks.guards(list, real);
}

// ---- Omat possut ja niiden asennot ruudulla ----
const POSE = { stand: "Jaloillaan", side: "Kyljellään", back: "Selällään, kaikki aseet", nose: "Kärsä edellä" }, GUN = { backgun: "tykki", rifle: "pitkäpiippu", mortar: "mörssäri", broadside: "laitatykit", shotguns: "haulikot", gatling: "pyörretykki", tesla: "teslakela", flamer: "liekinheitin", harpoon: "harppuuna" };
function drawActs() { $("acts").innerHTML = actsOf(me.gear).map(([p, g], i) => `<button role="radio" data-i="${i}" aria-checked="${p === me.pose && g === me.gun}" aria-label="${POSE[p]}${g ? `, ${GUN[g]}` : ""}"><img src="${picture(me, p, g)}" alt="" draggable="false"></button>`).join(""); }
// Omat possut ovat aina samassa paikassa ruudulla: kuva, varusteet ja kunto. Heitetty possu himmenee erän loppuun.
function drawTeams() { $("acts").style.setProperty("--n", Math.max(...pigs().filter((u) => u.side === "me" && !u.gone).map((u) => actsOf(u.gear).length), 1)); for (const side of ["me", "ai"]) { $(side === "me" ? "team" : "foes").innerHTML = pigs().filter((u) => u.side === side && !u.gone).map((u) => `<button class="pig ${side}" data-u="${pigs().indexOf(u)}"><img src="${picture(u, "team", "")}" alt="" draggable="false"><span class="hp ${side}"><b></b><s></s><u></u></span></button>`).join(""); } foeGear.refresh(); }
const foeGear = createGearList({ root: $("foes"), icon: ".pig", idOf: (e) => e.dataset.u, gearOf: (e) => pigs()[e.dataset.u].gear, free: () => phase !== "bar" });   // vihollisen varusteet kuvaketta painamalla
const forecast = () => (phase === "aim" || phase === "bar" ? plan?.out.loss : null), most = (u) => HP + (u.gear.includes("helmet") ? HELMET : 0);
function fill(e, u, loss) { const l = Math.min(u.hp, Math.max(0, loss?.get(u) || 0)), all = most(u) / 100; e[0].style.width = `${(u.hp - l) / all}%`; e[1].style.width = `${l / all}%`; e[2].style.width = `${Math.max(0, u.shield) / all}%`; }
function lightTeams(loss) {
  for (const e of document.querySelectorAll(".pig")) {
    const u = pigs()[e.dataset.u]; if (!u) continue; const here = u.where === "bench" && !u.gone; e.classList.toggle("on", here && (u === me && (phase === "aim" || phase === "bar") || !!u.hand)); e.classList.toggle("used", !here); fill(e.lastElementChild.children, u, loss);
    if (u.side === "me") { e.disabled = !here || phase !== "aim"; e.setAttribute("aria-pressed", u === me); } e.setAttribute("aria-label", `${u.side === "me" ? "Possu" : "Vihollisen possu"} ${[...e.parentNode.children].indexOf(e) + 1}, kunto ${u.hp}`);
  }
}
const tags = new Map();
function drawHp() {
  const loss = forecast(); lightTeams(loss);
  for (const u of pigs()) { let e = tags.get(u); if (!e) { e = document.createElement("i"); e.className = `hp ${u.side}`; e.innerHTML = "<b></b><s></s><u></u>"; e.style.setProperty("--k", most(u) / HP); $("hps").append(e); tags.set(u, e); } const hide = u.gone || !u.hp || u.where !== "field"; e.hidden = hide; if (hide) continue; const [x, y] = L.px(u.at, u.pose === "stand" ? 1.75 : 1.5); e.style.transform = `translate(${x}px, ${y}px)`; fill(e.children, u, loss); }
}
function number(u, n) { const e = document.createElement("em"), [x, y] = L.px(u.at, 1.9); e.className = "dmg"; e.textContent = n; e.style.left = `${x}px`; e.style.top = `${y}px`; $("hps").append(e); setTimeout(() => e.remove(), 900); }
function choose(i, keep = true) { const a = actsOf(me.gear)[i]; if (!a || phase !== "aim") return; [me.pose, me.gun] = a; if (keep) { me.pick = i; [...$("acts").children].forEach((b, k) => b.setAttribute("aria-checked", k === i)); } restBar(); }

// ---- Tähtäys ----
// Lento pisteeseen (x, z). Possun taakse osuttaessa kaari on korkeampi, jotta se menee possun yli.
function flightTo(hand, x, z, pose, high) { const f = flight(L.A, hand, { x, z }, pose); if (high) { f.T += 0.3; f.v.set((f.x - hand.x) / f.T, (f.y - hand.y) / f.T + (L.G * (f.T + 1 / 120)) / 2, (f.z - hand.z) / f.T); } return f; }
// Osoitin possun vieressä: osuma tulee osoittimen puolelle ja possu lähtee vastakkaiseen suuntaan
function aimPlan(u, p) {
  const S = world(), jet = rules.jet(stateOf(u)); let hand = handOf(L.A, u.side, p); if (!jet && rules.blocked(p.x, p.z)) return dropPlan(u, p, S, hand); const own = (s) => far(s, p) + (s.side === u.side ? 0.8 : 0), t = S.filter((s) => s.hp > 0 && far(s, p) < REACH).sort((a, b) => own(a) - own(b))[0], spec = { pose: u.pose, gun: u.gun, x: p.x, z: p.z };
  if (t) {
    let a = far(t, p) < 0.4 ? angle(hand, t) : angle(p, t); if (t.loaded && u.pose !== "nose") { const near = S.filter((s) => s !== t && s.side !== u.side).map((s) => wrap(angle(t, s) - a)).sort((x, y) => Math.abs(x) - Math.abs(y))[0]; if (Math.abs(near) < SNAP) a += near; }
    spec.ram = { t, a }; spec.x = t.x - Math.cos(a) * 1.25; spec.z = t.z - Math.sin(a) * 1.25;
  } else if (!jet) Object.assign(spec, rules.free(p.x, p.z));
  if (jet) { Object.assign(spec, rules.direct(stateOf(u), spec, S)); ({ hand } = spec); }
  const D = angle(hand, spec), high = !!spec.ram && Math.cos(spec.ram.a - D) < 0.1; return { u, S, spec, hand, high, f: flightTo(hand, spec.x, spec.z, u.pose, high), out: rules.foresee(S, stateOf(u), spec) };
}
// Rakettimoottorin lento kädestä pisteeseen to (x, z ja korkeus y): nokka ylös, nousu ja suora syöksy. brake: loppu jarrutetaan, ja possu kääntyy vasta silloin asentoonsa q1.
async function streak(u, to, q1, brake = true) {
  const a = u.at.clone(), { p, length } = rocket(L.A, a, to), N = p.length - 1, D = Math.atan2(to.z - a.z, to.x - a.x), q0 = u.g.quaternion.clone(), at = (s) => { const i = Math.min(N - 1, Math.floor(s * N)); return V(...p[i]).lerp(V(...p[i + 1]), s * N - i); };
  const nose = (s) => { const d = at(Math.min(1, s + 0.03)).sub(at(Math.max(0, s - 0.03))); return wq(poseQuat("stand", -D)).multiply(Q().setFromAxisAngle(V(0, 0, 1), Math.atan2(d.y, Math.hypot(d.x, d.z)))); }, up = nose(0), back = at(0.05).sub(a).normalize();
  snd("rocket", a, 1); L.quake(0.25); await run(0.2, (k) => { u.g.quaternion.copy(q0).slerp(up, smooth(k)); W.fire.back(u, 2); u.at.copy(a).addScaledVector(back, -0.4 * Math.sin(k * PI)); });
  await run(Math.max(0.4, length / 30), (k) => { const s = brake ? 1 - (1 - k ** 1.2) ** 1.3 : k ** 1.2; u.at.copy(at(s)); u.g.quaternion.copy(nose(s)); if (brake && k > 0.7) u.g.quaternion.slerp(q1, smooth((k - 0.7) / 0.3)); if (!brake || k < 0.75) W.fire.back(u, 5); fx.loop("jet", 1, k, L.pan(u.at)); });
}
// Moottorilla huti esineen o päälle: kova kolahdus, ja possu putoaa sen viereen
async function smack(u, x, z, o, to) {
  await streak(u, { x, z, y: (o.y || 0) + o.h + 0.6 }, null, false); snd(METAL.includes(o.key) ? "clank" : "thud", u.at, 1); snd("squeal", u.at, 0.6, sign(u)); L.quake(0.6); puff(u.at, 18, L.dustOf(), { v: 5, up: 4, s: 1 }); u.where = "field"; await L.fly(u, to.x, to.z, { h: 1.2, pose: heavy(u) ? "stand" : "side", turns: 0, hop: 0.25 }); u.loaded = rules.charge(u.gear, u.pose, u.gun);
}
// Osoitin esineen päällä: siihen ei voi laskeutua. Heitto lasketaan oikealla fysiikalla valmiiksi, ja vihreä heitto toistaa juuri sen, mitä esikatselu näytti.
let drops = { t: 0 };
function dropPlan(u, p, S, hand) {
  const key = u.pose + u.side + pigs().indexOf(u) + field().map((t) => t.at.x.toFixed(1) + t.at.z.toFixed(1)).join(), now = performance.now(), d = drops.key === key ? Math.hypot(drops.at.x - p.x, drops.at.z - p.z) : 9, sticks = u.gear.includes("blade");
  if (d > 0.1 && (d > 1 || now - drops.t > 90)) {
    const others = field().filter((t) => t !== u), h = handOf(L.A, u.side, p), yaw = u.side === "me" ? PI / 2 : -PI / 2, r = sim.run([...others.map((t) => ({ position: t.at.clone(), quaternion: t.g.quaternion.clone() })), { position: V(h.x, h.y, h.z), quaternion: poseQuat(u.pose, yaw) }], others.length, { hand: h, aim: p, style: u.pose, yaw, spin: 0, fixed: true, roll: u.pose === "nose" && !sticks ? V(0, 0, 0) : null }), j = others.length * 7;
    const F = r.frames.map((f) => f.slice(j, j + 7)), n = calm(F), e = F[n - 1], end = r.ends[others.length], c = V(1, 0, 0).applyQuaternion(wq({ x: e[3], y: e[4], z: e[5], w: e[6] })), len = [0]; for (let i = Math.max(1, r.touch) + 1; i < n; i++) len.push(len[len.length - 1] + Math.hypot(F[i][0] - F[i - 1][0], F[i][1] - F[i - 1][1], F[i][2] - F[i - 1][2]));
    drops = { t: now, key, at: { ...p }, hand: h, pose: u.pose, F, n, len, touch: Math.max(1, r.touch), log: r.log.filter((q) => q.a === others.length), raw: end.pose, out: end.fell, end: { x: e[0], z: e[2], pose: ["side", "back", "stand"].includes(end.pose) || (end.pose === "nose" && sticks) ? end.pose : "side", yaw: Math.atan2(-c.z, c.x) } };
  }
  const D = drops, spec = { x: D.end.x, z: D.end.z, pose: D.end.pose, gun: u.gun, out: D.out, drop: D }; return { u, S, spec, hand: D.hand, high: false, f: flight(L.A, D.hand, D.at, u.pose), out: rules.foresee(S, stateOf(u), spec) };
}
// Kohta putoamisen reitillä: k = 0 osuma esineeseen, 1 = perillä. Tasavälein matkan, ei ajan mukaan.
const dropAt = (D, k) => { const s = k * D.len[D.len.length - 1]; let i = 0; while (i < D.len.length - 1 && D.len[i] < s) i++; const f = D.F[Math.min(D.n - 1, D.touch + i)]; return V(f[0], f[1], f[2]); };
// Laskeutuva possu tulee valmiiksi asennossa, josta se ampuu: kylkiaseet kylki edellä, pyörretykki perä edellä, muut kärsä kohti.
// Ilman maalia se katsoo vihollisen laitaa kohti, mutta seinän vieressä se asettuu suojaan pitkittäin seinää vasten.
const yawFor = ({ u, S, spec, out }) => {
  const ev = out.events.find((e) => e.s?.u === u); if (ev && ev.kind !== "spin") return -ev.a + ({ cone: -PI / 2, pair: -PI / 2, burst: PI }[ev.kind] || 0);
  const ahead = u.side === "me" ? -PI / 2 : PI / 2, p = out.bounce || spec, wall = ev || spec.pose === "nose" ? null : rules.cover(p.x, p.z); if (wall === null) return -ahead;
  const foe = S.filter((s) => s.side !== u.side && s.hp > 0).sort((a, b) => far(p, a) - far(p, b))[0], to = foe ? angle(p, foe) : angle(p, { x: 0, z: Math.sin(ahead) * L.A.hd }); return -(Math.cos(wall - to) < 0 ? wall + PI : wall);
};

// ---- Ajoituspalkki: yksi pysäytys ratkaisee pituuden, suunnan ja kierteen ----
const elBar = $("timer"), elBall = $("ball"), WAIT = 0.2, MISS = [0x57c46f, 0xe9cf5c, 0xe8923a, 0xc8413a].map((c) => new THREE.Color(c));
const missColor = (d) => { const k = d <= 0 ? 0 : 1 + Math.min(1.999, d / 2.2), i = Math.floor(k); return `#${MISS[i].clone().lerp(MISS[Math.min(3, i + 1)], k - i).getHexString()}`; };
function restBar() { const z0 = zoneOf(me.pose), z = z0 * 50, st = []; for (let i = 0; i <= 50; i++) { const v = i / 50; if (v > z0) st.push([v, missColor(errorOf(v, me.pose, me.gear).off)]); } $("rail").style.background = `linear-gradient(${[...st].reverse().map(([v, c]) => `${c} ${50 - v * 50}%`).join()}, ${st.map(([v, c]) => `${c} ${50 + v * 50}%`).join()})`; Object.assign($("zone").style, { top: `${50 - z}%`, bottom: `${50 - z}%` }); }
const placeBall = (v) => (elBall.style.top = `${50 - v * 50}%`), ballNow = () => ballAt(bar.p, (performance.now() - bar.t0) / 1000 - WAIT, SPEED);
function startBar() { if (!again) lastPat = (lastPat + 1 + Math.floor(Math.random() * (PATTERNS.length - 1))) % PATTERNS.length; again = false; elBar.className = "timer on run"; bar = { p: PATTERNS[lastPat], t0: performance.now() }; placeBall(-1); setPhase("bar"); }
// Peruttu heitto palaa tähtäykseen. Pallon liike pysyy samana, jotta perumalla ei voi arpoa helpompaa.
let again = false;
function cancel() { if (!bar) return; bar = null; again = true; placeBall(-1); elBar.className = "timer on"; setPhase("aim"); }
function stopBar(v) { const good = Math.abs(v) <= zoneOf(me.pose); bar = null; phase = "off"; placeBall(v); elBar.classList.remove("run"); elBar.classList.add(good ? "good" : "bad"); sound.hit("table", 0.25, 0); setTimeout(() => elBar.classList.remove("on", "good", "bad"), 500); release?.(v); }

// ---- Heitto ----
const sign = (u) => (u.side === "me" ? 1.1 : 0.9), calm = (F) => { const e = F[F.length - 1]; let i = F.length - 1; while (i > 0 && F[i - 1].every((v, k) => Math.abs(v - e[k]) < 0.015)) i--; return Math.min(F.length, i + 5); };   // ruutu, jossa possut ovat asettuneet
const settled = (u, end) => { const c = V(1, 0, 0).applyQuaternion(u.g.quaternion); u.pose = end.pose === "lean" ? "side" : end.pose; u.yaw = Math.atan2(-c.z, c.x); };
const topple = (u) => (u.pose === "nose" ? L.fly(u, u.at.x, u.at.z, { h: 0.5, pose: "side", turns: 0, hop: 0.1 }) : null);
// Possu saa pyöriä ja kaatua miten vain, mutta se jää aina kohtaan to, jonka esikatselu näytti
async function tumble(u, to, turn, down1) {
  const a = u.at.clone(), r = sim.stopAt(to, (aim, m) => sim.run([{ position: a, quaternion: u.g.quaternion.clone() }], 0, { hand: a, aim, launch: sim.toss(a, aim), style: "side", yaw: u.yaw, spin: 0.8, start: u.g.quaternion, turn: turn.clone().multiplyScalar(m) })); if (r.bad > LOST) { down1?.(); return L.fly(u, to.x, to.z, { h: 1.4, pose: "side", turns: 1 }); }
  const n = calm(r.frames), z = r.frames[n - 1], off = V(to.x - z[0], gy(to.x, to.z) - gy(z[0], z[2]), to.z - z[2]); let li = 0; u.flying = true; const down = r.log.find((h) => h.step > 20)?.step ?? n - 1;   // ensimmäinen kosketus maahan törmäyksen jälkeen
  await run(n / 120, (k) => { const i = Math.min(n - 1, Math.floor(k * n)), f = r.frames[i], s = pace(i, down); u.at.set(f[0] + off.x * s, f[1] + off.y * s, f[2] + off.z * s); u.g.quaternion.set(f[3], f[4], f[5], f[6]); if (i >= Math.min(down, n - 1) && down1) { down1(); down1 = null; } for (; li < r.log.length && r.log[li].step <= i; li++) if (r.log[li].speed > 2.5) L.land(u, Math.min(0.8, r.log[li].speed / 14)); });
  settled(u, r.ends[0]); await topple(u); u.flying = false;
}
// Kolahdus sen mukaan, mihin possu osui
const METAL = ["tractor", "container", "barrel", "crane", "hedgehog", "ammo"], bump = (u, q) => { if (q.speed < 2.5) return; const p = Math.min(1, q.speed / 12); if (!q.tag || q.tag === "rail") return L.land(u, p); snd(METAL.includes(q.tag) ? "clank" : "thud", u.at, p); snd("grunt", u.at, 0.5 * p); L.quake(0.18 * p); };
const lost = async (u) => { acts.hurt(u, { dmg: FALL }, null, { out: true }); acts.fell(u); if (!u.hp) await acts.die(u); };
// Putoaminen esineen päältä: esikatselun laskema rata sellaisenaan
async function falls(u, D) {
  const a = u.at.clone(), q0 = u.g.quaternion.clone(), f0 = D.F[0], N = D.out ? D.F.length : D.n; let li = 0, laid = false;
  await run(N / 120, (k) => { const i = Math.min(N - 1, Math.floor(k * N)), f = D.F[i], s = Math.max(0, 1 - i / 24); u.at.set(f[0] + (a.x - f0[0]) * s, f[1] + (a.y - f0[1]) * s, f[2] + (a.z - f0[2]) * s); u.g.quaternion.set(f[3], f[4], f[5], f[6]); if (s) u.g.quaternion.slerp(q0, smooth(s)); for (; li < D.log.length && D.log[li].step <= i; li++) bump(u, D.log[li]); if (!laid && !D.out && i > D.touch && f[1] - gy(f[0], f[2]) < 1) { laid = true; u.where = "field"; acts.deploy(u, D.end); } });
  if (D.out) return lost(u); u.where = "field"; u.pose = D.raw; u.yaw = D.end.yaw; if (D.end.pose !== D.raw) await L.fly(u, D.end.x, D.end.z, { h: 0.5, pose: D.end.pose, turns: 0, hop: 0.1 }); u.pose = D.end.pose; u.loaded = rules.charge(u.gear, u.pose, u.gun);
}
// Jousisorkat: laukaus lähtee heti kosketuksesta, ja possu on jo matkalla pois. Se pyörii ilmassa ja jää mihin asentoon sattuu, ellei gyro tai lyijyvyö pidä sitä pystyssä.
// S: kenttä kosketushetkellä, dir: pompun suunta, skip: possu, josta ponnistettiin. Palauttaa pompun.
async function leap(u, at, dir, S, skip, rest) {
  const s0 = { ...stateOf(u), ...at, pose: "stand", loaded: rules.charge(u.gear, "stand", u.gun) }; S.push(s0); u.pose = "stand"; u.loaded = s0.loaded; u.quick = true; u.squash = 1; snd("spring", u.at, 1);
  const { evs, hop } = rules.spring(s0, dir, S, skip), shots = (async () => { for (const ev of evs) await acts.show(ev); })(), sure = !hop || hop.sure, pose = sure ? "stand" : ["stand", "side", "back"][Math.floor(Math.random() * 3)], spin = sure ? { turns: 0, yaw: u.yaw } : { turns: 1, yaw: rnd(0, 2 * PI), axis: V(rnd(-1, 1), rnd(-0.6, 0.6), rnd(-1, 1)).normalize() };
  const jump = async () => {
    const h = hop?.ram; if (!h) return L.fly(u, (hop || rest).x, (hop || rest).z, { h: hop ? 4 : 0.8, pose, hop: 0.4, ...spin });
    const T = h.t.u, a = u.at.clone(), b = V(h.from.x - Math.cos(h.a) * 0.7, gy(h.from.x, h.from.z) + STYLES[h.t.pose].y + 1.1, h.from.z - Math.sin(h.a) * 0.7), q0 = u.g.quaternion.clone(), r = Q(), vy = Math.sqrt(2 * L.G * Math.max(4, b.y - a.y + 0.2)), t1 = (vy + Math.sqrt(vy * vy + 2 * L.G * (a.y - b.y))) / L.G;
    await run(t1, (k) => { const t = k * t1; u.at.set(a.x + (b.x - a.x) * k, a.y + vy * t - (L.G * t * t) / 2, a.z + (b.z - a.z) * k); u.g.quaternion.copy(q0); if (!sure) u.g.quaternion.premultiply(r.setFromAxisAngle(spin.axis, 2 * PI * k)); }); acts.clash(b, h); snd("spring", b, 0.8); if (h.back) acts.hurt(u, { dmg: h.back }, h.a + PI);
    T.settled = true; await Promise.all([acts.shoved(T, h), L.fly(u, hop.x, hop.z, { h: 1.8, pose, yaw: spin.yaw, turns: 0, hop: 0.4 })]);
  };
  await Promise.all([shots, jump()]); u.quick = false; if (hop?.ram) hop.ram.t.u.settled = false; if (!sure) u.loaded = !hop.left ? 0 : evs.length ? Math.min(hop.left, rules.charge(u.gear, pose, u.gun)) : rules.charge(u.gear, pose, u.gun); return hop;
}
// Törmäys: suunta tulee siitä, mihin kohtaan possu oikeasti osui
async function collide(u, T, pl, { P, e, x, z, hand, dx, dz }) {
  const { spec, high } = pl, f = flightTo(hand, x, z, P, high), a0 = u.at.clone(), q0 = u.g.quaternion.clone(), S = world(), t = S.find((s) => s.u === T), a = !e.off && spec.ram ? spec.ram.a : angle({ x, z }, t), r = rules.ram(t, a, P === "nose", S, stateOf(u)), tip = Q().setFromAxisAngle(V(dz, 0, -dx), P === "nose" ? 0.75 : 0), wild = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
  if (rules.jet(stateOf(u))) await streak(u, { x: x + (t.x - x) * 0.25, z: z + (t.z - z) * 0.25, y: T.at.y + 0.25 }, null, false);
  else await run(f.T, (k) => { const s = f.T * k; u.at.set(hand.x + f.v.x * s + (a0.x - hand.x) * (1 - k), hand.y + f.v.y * s - (L.G * s * s) / 2 + (a0.y - hand.y) * (1 - k), hand.z + f.v.z * s); u.at.y = Math.max(u.at.y, 0.9); u.g.quaternion.copy(q0).premultiply(Q().slerp(tip, smooth(k))).premultiply(Q().setFromAxisAngle(wild, e.spin * 9 * k)); });
  const clean = e.spin <= 0.25; acts.clash(u.at.clone().lerp(T.at, 0.5), r); u.where = "field"; u.loaded = 0; if (r.back) acts.hurt(u, { dmg: r.back }, a + PI);
  let hop = null; const shove = acts.shoved(T, r);
  if (rules.springy(u, P) && (heavy(u) || clean) && u.hp) { rules.applyRam(r); hop = await leap(u, rules.touchOf(r), a + PI, S, t, r.rest); await shove; }
  else {                                                  // lyijyvyö pitää törmääjän jaloillaan ja siisti töytäisy asennossaan. Kärsä edellä tullut kierii irti, puukkokaan ei jää possuun.
    const pose = heavy(u) ? "stand" : !r.hard && clean ? P : null; await Promise.all([shove, pose ? L.fly(u, r.rest.x, r.rest.z, { h: 1.6, pose, turns: 0 }) : tumble(u, r.rest, V(dz * 9 + rnd(-1, 1), rnd(-3, 3), -dx * 9 + rnd(-1, 1)), () => acts.deploy(u, r.rest))]); acts.droop(u);
  }
  if (!u.hp) await acts.die(u); await acts.deploy(u); await sort([r, hop?.ram]);
}
// Törmäysten jälkiselvittely: putoajat, kuolleet ja kääntyneet possut, joiden ase laukeaa uuteen suuntaan
async function sort(list) {
  const both = list.filter(Boolean); for (const { t: { u: T }, to } of both) { if (to.over) { L.pigs.includes(T) && acts.fell(T); T.gone = false; } if (!T.hp) await acts.die(T); }
  for (const q of both) if (q.fires && q.t.u.hp > 0 && !q.t.u.gone) { const S = world(), s = S.find((s) => s.u === q.t.u), ev = s && rules.act(s, S, q.a); if (ev) await acts.show(ev); }
}
// Laskeutuminen vapaaseen maahan. Vihreä heitto päätyy täsmälleen luvattuun paikkaan ja asentoon, muu sinne, minne fysiikka sen vie.
async function touchDown(u, pl, { P, e, x, z, hand, dx, dz, exact, v }) {
  const q0 = u.g.quaternion.clone(), blade = u.gear.includes("blade"), dive = P === "nose" && !blade, tip = heavy(u) && (e.spin > 0.25 || dive), free = dive && !tip, style = tip ? "stand" : P, list = field().concat(u), yaw = yawFor(pl) + (exact || u.gear.includes("gyro") ? 0 : yawOf(v, zoneOf(P))), q1 = wq(poseQuat(style, yaw)), a0 = u.at.clone(), jet = rules.jet(stateOf(u));
  const arc = (f) => jet ? streak(u, { x, z, y: gy(x, z) + STYLES[style].y }, q1) : run(f.T, (k) => { const s = f.T * k; u.at.set(hand.x + f.v.x * s + (a0.x - hand.x) * (1 - k), hand.y + f.v.y * s - (L.G * s * s) / 2 + (a0.y - hand.y) * (1 - k), hand.z + f.v.z * s); u.g.quaternion.copy(q0).slerp(q1, smooth(Math.min(1, k * 2))); });
  if (P !== "nose" && rules.springy(u, style) && (exact || e.spin <= 0.25 || heavy(u)) && rules.fits(x, z)) { const f = flightTo(hand, x, z, P), S = world(); u.yaw = yaw; if (exact) acts.ready(u, pl.out.events[0]?.quick ? pl.out.events[0] : null, yaw, f.T * 0.8); await arc(f); u.at.set(x, gy(x, z) + STYLES.stand.y, z); L.land(u, 0.8); u.where = "field"; const hop = await leap(u, { x, z }, rules.onward(u.side, { x, z }), S, null, { x, z }); if (!u.hp) await acts.die(u); await acts.deploy(u); return sort([hop?.ram]); }
  if (jet) {                                              // moottorilla ei ole kaarta: siisti lento päättyy asentoonsa, huti kierii loppuun tai kolahtaa esineeseen, ja reunan yli lentänyt putoaa
    if (!L.on(x, z)) { await arc(); await L.fly(u, x + dx * 2.5, z + dz * 2.5, { h: 0.6, pose: "side", turns: 1 }); u.gone = false; return lost(u); }
    const to = rules.free(x, z), lid = rules.blocked(x, z); if (lid) return smack(u, x, z, lid, to); const rolls = !tip && (e.spin > 0.25 || free), cut = rolls ? [1.6, 1.1, 0.6].find((c) => !rules.blocked(x - dx * c, z - dz * c, 0.8)) || 0 : 0, hx = x - dx * cut, hz = z - dz * cut; await (rolls ? streak(u, { x: hx, z: hz, y: gy(hx, hz) + 0.8 }, null, false) : arc()); u.where = "field"; L.land(u, 0.8);
    if (rolls) await tumble(u, to, V(dz * 8 + rnd(-1, 1), rnd(-3, 3), -dx * 8 + rnd(-1, 1)), () => acts.deploy(u, to));
    else { u.pose = style; u.yaw = yaw; if (Math.hypot(to.x - x, to.z - z) > 0.05) await L.fly(u, to.x, to.z, { h: 0.5, pose: style, yaw, turns: 0, hop: 0.1 }); else { u.at.set(x, gy(x, z) + STYLES[style].y, z); u.g.quaternion.copy(q1); } if (tip) await acts.rock(u); else if (P === "nose") snd("stab", u.at, 0.8); }
    u.loaded = exact && P === "nose" ? 0 : rules.charge(u.gear, u.pose, u.gun); return;
  }
  const fall = (aim, m) => sim.run(list.map((t) => ({ position: t.at.clone(), quaternion: t.g.quaternion.clone() })), list.length - 1, { hand: { ...hand, x: u.at.x, y: u.at.y }, aim, style, yaw, spin: heavy(u) ? 0 : e.spin, roll: free ? V(dz * 8 * m, rnd(-2, 2), -dx * 8 * m) : null }), r = exact && free ? sim.stopAt({ x, z }, fall) : fall({ x, z }, 1), n = calm(r.frames), last = r.frames[n - 1], j0 = (list.length - 1) * 7, off = { x: x - last[j0], z: z - last[j0 + 2] }, wide = r.hopped || Math.hypot(off.x, off.z) > 1.5, tipped = [], early = Math.min(n - 1, tip ? Math.max(30, r.log[0]?.step || 30) : 30); let li = 0;
  // rinteen tai esteen hipaisun pieni ero tasoittuu lennon aikana, iso korvataan piirretyllä kaarella
  const lone = exact && free && r.bad > LOST; if (lone) { await arc(pl.f); L.land(u, 0.8); u.where = "field"; acts.deploy(u, { x, z }); await L.fly(u, x, z, { h: 1.4, pose: "side", turns: 1 }); }
  else if (exact && wide && !free) { await arc(pl.f); L.land(u, 0.8); }
  else await run(n / 120, (k) => {
    const i = Math.min(n - 1, Math.floor(k * n)), f = r.frames[i]; list.forEach((t, j) => { if (exact && t !== u) return; t.at.set(f[j * 7], f[j * 7 + 1], f[j * 7 + 2]); t.g.quaternion.set(f[j * 7 + 3], f[j * 7 + 4], f[j * 7 + 5], f[j * 7 + 6]); });
    if (i >= r.touch && u.where !== "field" && !r.ends[list.length - 1].fell) { u.where = "field"; acts.deploy(u, exact ? { x, z } : { x: last[j0], z: last[j0 + 2] }); } if (i < early) u.g.quaternion.copy(q0).slerp(q1, smooth(tip ? clamp((i / early) * 1.7 - 0.6, 0, 1) : i / early));
    if (exact) { const s = pace(i, r.touch); u.at.x += off.x * s; u.at.z += off.z * s; if (!free) u.g.quaternion.slerp(q1, clamp((i / n) * 4 - 3, 0, 1)); } for (; li < r.log.length && r.log[li].step <= i; li++) bump(u, r.log[li]);
  });
  if (lone) snd("grunt", u.at, 0.4);
  else if (exact && free) { u.at.set(x, last[j0 + 1] + gy(x, z) - gy(last[j0], last[j0 + 2]), z); settled(u, r.ends[list.length - 1]); u.where = "field"; await topple(u); }
  else if (exact) { u.at.set(x, gy(x, z) + STYLES[style].y, z); u.g.quaternion.copy(q1); u.pose = style; u.yaw = yaw; u.where = "field"; if (P === "nose" && blade) { snd("stab", u.at, 0.8); puff(u.at.clone().setY(gy(x, z) + 0.1), 8, L.dustOf(), { v: 2, up: 3, s: 0.7, g: 12 }); } }   // puukko uppoaa maahan ja pitää possun kärsällään
  else { const out = []; list.forEach((t, j) => { const end = r.ends[j]; settled(t, end); if (end.pose === "lean" || (end.pose === "nose" && !t.gear.includes("blade"))) tipped.push(t); if (end.fell) out.push(t); }); for (const t of out) await lost(t); }
  await Promise.all(tipped.filter((t) => t.where !== "out").map((t) => { t.pose = "nose"; return topple(t); }));
  if (u.where !== "out") u.where = "field"; const here = u.where === "field"; u.loaded = here && !(exact && P === "nose") ? rules.charge(u.gear, u.pose, u.gun) : 0; if (here && tip) await acts.rock(u);
}
async function toss(u, pl, v) {
  const { spec, hand } = pl, drop = spec.drop, P = drop ? drop.pose : spec.pose, goal = drop ? drop.at : spec, e = errorOf(v, P, u.gear), D = angle(hand, goal), dx = Math.cos(D), dz = Math.sin(D), x = goal.x + dx * e.len - dz * e.dir, z = goal.z + dz * e.len + dx * e.dir, exact = !e.off && !e.spin; u.hand = null; u.flying = true; focus = [u.at, { x: clamp(x, -L.A.hw, L.A.hw), z }]; field().forEach((t) => (t.fresh = t.horn = t.called = false)); u.horn = u.gear.includes("horn"); u.called = false; marks.clear(); snd("grunt", u.at, 0.8, sign(u));
  const way = rules.jet(stateOf(u)) ? (exact ? spec : rules.direct(stateOf(u), { x, z, pose: P, gun: u.gun, ram: null }, world())) : null;
  if (exact && drop) await falls(u, drop);
  else { const near = exact ? spec.ram?.t.u : way ? way.ram?.t.u :  field().filter((t) => t.hp && Math.hypot(t.at.x - x, t.at.z - z) < TOUCH).sort((a, b) => Math.hypot(a.at.x - x, a.at.z - z) - Math.hypot(b.at.x - x, b.at.z - z))[0], how = { P, e, x, z, hand, dx, dz, exact, v }; await (near ? collide(u, near, pl, how) : touchDown(u, pl, how)); }
  u.flying = false; if (!u.gone) await acts.deploy(u); await wait(u.gear.includes("springs") ? 0.02 : 0.15); await acts.chain(u);
}

// ---- Vuorot ----
const other = () => bench("me").find((u) => u !== me), tall = () => innerWidth / innerHeight < 0.8, panMax = () => (tall() ? L.A.hw * 0.72 : 6);
// Pystyruudulla kamera pysyy paikallaan, kun possua vedetään, ja lähtee mukaan vasta, kun possu on lähellä ruudun reunaa
function follow() { const p = { x: aimP.x, y: 0.6, z: aimP.z }, m = (0.24 * innerWidth) / L.scaleAt(p); return clamp(clamp(view.x, aimP.x - m, aimP.x + m), -panMax(), panMax()); }
// Muulloin kamera seuraa tapahtumia: focus = kohdat tärkeimmästä alkaen. Ensimmäinen pysyy ruudun keskivaiheilla ja muut mahdollisuuksien mukaan näkyvissä.
// Kamera liikkuu vain sen verran kuin on pakko. Sormella siirretty näkymä pysyy pelaajan valitsemassa kohdassa seuraavaan heittoon asti.
let focus = [], held = false;
function film() {
  let lo = -Infinity, hi = Infinity; focus.forEach((p, i) => { const m = ((i ? 0.4 : 0.26) * innerWidth) / L.scaleAt({ x: p.x, y: 0.6, z: p.z }), a = p.x - m, b = p.x + m; if (b < lo) hi = lo; else if (a > hi) lo = hi; else { lo = Math.max(lo, a); hi = Math.min(hi, b); } });
  view.x = clamp(clamp(view.x, lo, hi), -panMax(), panMax());
}
const hit = (p) => (focus = [p, ...focus.filter((q) => q !== p)]), seen = (p) => { const x = L.px({ x: p.x, y: 0.6, z: p.z })[0]; return x > innerWidth * 0.08 && x < innerWidth * 0.92; };
async function look(list) { focus = list; for (let i = 0; i < 12 && list.length && !held && !seen(list[0]); i++) await wait(0.05); }
function pull(dx) { held = true; view.x = view.sx = clamp(view.sx - dx / L.scaleAt({ x: view.sx, z: 0 }), -panMax(), panMax()); }
function take(u) { me = u; const all = actsOf(u.gear); body.style.setProperty("--rows", Math.ceil(all.length / 5)); [u.pose, u.gun] = all[Math.min(u.pick || 0, all.length - 1)]; drawActs(); restBar(); }
function swap(o = other()) { if (phase !== "aim" || !o || o === me || o.where !== "bench") return; me.pose = "stand"; o.at.copy(me.at).y -= 5; take(o); snd("grunt", o.at, 0.6); }
function myTurn() { return new Promise((ok) => { const list = bench("me"); take(list.find((u) => u === me) || list[0]); aimP ||= { x: 0, z: 1 }; goalP ||= { ...aimP }; if (tall() && !drag?.pan) view.x = clamp(aimP.x * 0.7, -panMax(), panMax()); held = false; setPhase("aim"); elBar.className = "timer on"; placeBall(-1); release = (v) => { release = null; held = false; setPhase("fly"); ok([me, plan, v]); }; }); }
async function claudeTurn(side = "ai") {
  held = !!drag?.pan; focus = []; setPhase("ai"); const S = world(), it = mind.think(S, bench(side).map(stateOf), bench(side === "ai" ? "me" : "ai").map(stateOf)); let r = it.next(); for (let n = 1; !r.done; n++) { if (n % 4 === 0) await wait(0.001); r = it.next(); }
  const { me: s, spec } = r.value, u = s.u; [u.pose, u.gun] = [spec.pose, spec.gun]; const p = spec.ram ? { x: spec.ram.t.x - Math.cos(spec.ram.a) * 1.4, z: spec.ram.t.z - Math.sin(spec.ram.a) * 1.4 } : spec; u.hand = handOf(L.A, side, p); focus = [p, u.hand]; await wait(0.45); const pl = aimPlan(u, p); if (pl.spec.jet) marks.straight(u.at, pl.spec, pl.out.ram); else marks.dashes(u.at, pl.f, pl.hand); await wait(0.55); return [u, pl, mind.miss(u.pose)];
}
async function gather() {                                 // erä ohi: possut hyppäävät kentältä oman heittäjänsä luo, miinat, savut ja liekit häviävät
  await wait(0.35); W.mines.forEach((m) => { puff(m, 3, L.dustOf(), { v: 1, up: 1, s: 0.5 }); L.root.remove(m.mesh); }); W.mines = [];
  await Promise.all(pigs().filter((u) => !u.gone && (u.where === "field" || u.where === "out")).map(async (u, i) => {
    const mine0 = u.side === "me", y = mine0 ? PI / 2 : -PI / 2, was = u.where; Object.assign(u, { where: "lift", flying: true, smoke: false, laid: null, burn: 0 });
    if (was === "field") { const a = u.at.clone(), b = V(a.x * 0.7, -7, (mine0 ? 1 : -1) * (L.A.hd + 4)), q0 = u.g.quaternion.clone(), q1 = wq(poseQuat("stand", y)); await wait(i * 0.08); snd("grunt", u.at, 0.5); await run(0.75, (k) => { u.at.lerpVectors(a, b, k); u.at.y = a.y + (b.y - a.y) * k * k + 22 * k * (1 - k); u.g.quaternion.copy(q0).slerp(q1, smooth(k)); }); }
    Object.assign(u, { pose: "stand", yaw: y, where: "bench", flying: false, loaded: 0 }); u.g.visible = false; const id = L.topGun(u); if (id) { L.turret(u, id).rotation.y = 0; L.aimOf(u, id).rotation.z = L.restZ(id); }
  }));
}
const left = (side) => pigs().some((u) => u.side === side && !u.gone);
async function fight() {
  // Heitot vuorotellen. Erän avaus on heikoin paikka ja viimeinen heitto vahvin, joten seuraavan erän avaa se, jonka possuilla on enemmän kuntoa.
  const sum = (d) => pigs().reduce((n, u) => n + (u.side === d && !u.gone ? u.hp : 0), 0); let lead = true;
  for (let round = 0; ; round++) for (let k = 0; k < 4; k++) {
    if (round && !k) { const d = sum("me") - sum("ai"); lead = d ? d > 0 : !lead; }
    const side = lead === !(k % 2) ? "me" : "ai"; if (bench(side).length) { const t = await (side === "me" && !AUTO ? myTurn() : claudeTurn(side)); phase = "off"; await toss(...t); watch?.(...t); if (!left("me") || !left("ai")) return; }
    if (k === 3) await gather(); else await wait(0.2);
  }
}

// ---- Kädessä oleva possu nousee kentän reunan takaa, muut odottavat vain ruudun kuvissa ----
function stand(dt) {
  const k = 1 - Math.exp(-dt * 14); for (const u of pigs()) {
    if (u.where !== "bench" || u.flying || u.gone) continue; const mine0 = u.side === "me", held = u.hand || (mine0 && u === me && (phase === "aim" || phase === "bar")); if (!held) { u.at.y += (-9 - u.at.y) * k * 0.6; if (u.at.y < -6) u.g.visible = false; continue; }
    const h = u.hand || plan?.hand || handOf(L.A, "me", aimP); if (!u.g.visible) { u.g.visible = true; u.at.set(h.x, -4, h.z); } u.at.x += (h.x - u.at.x) * k; u.at.z += (h.z - u.at.z) * k; u.at.y += (h.y + (L.reduce ? 0 : Math.sin(L.clock * 2.2) * 0.07) - u.at.y) * k; u.g.quaternion.slerp(wq(poseQuat(u.pose, mine0 ? PI / 2 : -PI / 2)), k);
  }
  for (const u of pigs()) {
    if (u.gear.includes("springs")) { u.squash = Math.max(0, (u.squash || 0) - dt * 5); inner(u.p).position.y = (SPRING_H + 0.04) * Math.max(0, V(0, 1, 0).applyQuaternion(u.g.quaternion).y) * (1 - 0.9 * (u.squash || 0)); }   // jouset nostavat pystyssä olevaa possua ja painuvat kasaan ponnistaessa
    if (u.gear.includes("smoke")) (u.cloud ||= L.cloud()).step(u.at, !!u.smoke && !u.gone && u.where === "field", dt);
  }
  marks.step(dt);
}
function step(dt, real) {
  if (bar) placeBall(ballNow());
  if (phase === "aim") { const k = 1 - Math.exp(-real * 20); aimP.x += (goalP.x - aimP.x) * k; aimP.z += (goalP.z - aimP.z) * k; plan = aimPlan(me, aimP); marks.draw(plan, yawFor(plan)); if (!drag?.pan) view.x = tall() ? follow() : clamp(clamp(Math.abs(aimP.x) - 6, 0, 99) * Math.sign(aimP.x) * 0.75, -panMax(), panMax()); } else if (phase === "off" && marks.shown) marks.clear();
  view.rate = phase === "aim" ? 4 : 6; if (phase !== "aim" && phase !== "bar" && !held) film();
  stand(real); guards(dt, real); W.gore.step(dt); W.fire.step(dt, field().filter((u) => u.burn > 0)); drawHp();
}

// ---- Alku ja loppu ----
function begin() {
  L.setScene(RUN ? RUN.arena : ["takapiha", "satama", "rintama", "aamiainen"].includes(params.get("a")) ? params.get("a") : "takapiha"); rules = createRules(L.A); mind = createMind(L.A, rules); sim = L.A.simH ||= createSim(L.A, 5);
  const gore = createGore(); W = { rules, gore, fire: createFire(gore), mines: [], world, refresh: drawTeams, number, look, hit }; acts = createShow(W); marks = createMarks(rules, dropAt); $("hps").replaceChildren(); tags.clear(); me = plan = bar = release = aimP = goalP = null;
  const tall = innerWidth / innerHeight < 0.8; focus = []; held = false; Object.assign(view, { x: 0, z: 1.2, d: 37, w: tall ? 7.4 : 12, lift: 0.09, sx: 0, sz: 1.2 });
  for (const side of ["me", "ai"]) TEAMS[side].forEach((gear) => { const u = L.add(side, gear); Object.assign(u, { where: "bench", hp: HP, shield: gear.includes("helmet") ? HELMET : 0, burn: 0, gun: L.topGun(u) || "", loaded: 0 }); const s = L.gunOf(u, "gatling")?.getObjectByName("spin"); if (s) s.userData.manual = true; u.at.set(0, -9, 0); u.g.visible = false; u.g.quaternion.copy(wq(poseQuat("stand", u.yaw))); }); drawTeams(); L.R.compile(L.scene, L.cam);
}
const loadEnd = () => loadTrack(RESULTS[RUN.result].track); let result = null, ending = null;
// Taistelu ratkesi. Tulos talteen heti, joten sivun lataus ei peru sitä.
function finish() {
  const won = left("me"), lost0 = left("ai"); sound.cue(won ? "win" : "lose"); if (!RUN) return;
  RUN.phase = "over"; RUN.result = won ? "me" : lost0 ? "ai" : "draw"; save(RUN); ending = loadEnd(); sound.fadeMusic(1.5);
}
// Peitto kiinni, kenttä pois ja loppunäkymä tilalle. Mikä tahansa näppäin vie päävalikkoon.
async function showResult() {
  const veil = $("veil"), music = ending || loadEnd(); veil.classList.remove("off"); await new Promise((ok) => setTimeout(ok, L.reduce ? 0 : 340)); L.halt(); L.cam.clearViewOffset(); if (L.A) L.R.clear();
  body.classList.add("over"); const el = $("result"); el.hidden = false; const r = createResult({ R: L.R, el, id: RUN.result, gears: Object.fromEntries(["me", "ai"].map((side) => [side, RUN.pigs[side].map((p) => p.gear)])) }); r.prepare();
  requestAnimationFrame((ms) => { result = r; r.start(ms, music); veil.classList.add("off"); const loop = (t) => { r.step(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop); });
  onAnyKey(() => { if (!result?.ready() || RUN.phase !== "over") return; RUN.phase = "menu"; toMenu(); }, ".mute");
}
addEventListener("resize", () => result?.resize());
async function play() { for (;;) { begin(); await fight(); await wait(0.5); finish(); if (RUN) { await wait(0.9); return showResult(); } $("end").textContent = left("me") ? "Voitto" : left("ai") ? "Tappio" : "Tasapeli"; setPhase("end"); await (AUTO ? wait(1.5) : new Promise((ok) => (release = ok))); games++; } }
let games = 0, watch = null;

// ---- Ohjaus ----
// Hiirellä possu on osoittimen kohdalla. Sormella possua vedetään mistä kohtaa ruutua tahansa, eikä se hyppää sormen alle. Kun ei ole oma heitto, sormi siirtää näkymää.
const aimAt = (p) => { goalP = { x: clamp(p.x, -L.A.hw, L.A.hw), z: clamp(p.z, -L.A.hd, L.A.hd) }; };
let drag = null; const grab = (e) => (drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pan: drag ? drag.pan : phase !== "aim" });
function point(e) {
  if (e.pointerType !== "mouse") { if (e.pointerId !== drag?.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; grab(e); if (drag.pan) { if (phase !== "end") pull(dx); } else if (phase === "aim") aimAt(L.slide(goalP, dx, dy)); return; }
  if (phase !== "aim") return; const p = L.groundAt(e.clientX, e.clientY); canvas.style.cursor = "crosshair"; if (p.z <= L.A.hd + 1.5) aimAt(p);
}
const throwIt = () => { if (phase === "aim") { aimP = { ...goalP }; plan = aimPlan(me, aimP); marks.draw(plan, yawFor(plan)); startBar(); } else if (phase === "end") release?.(); };
const press = () => { if (!bar) return false; if ((performance.now() - bar.t0) / 1000 > WAIT * 0.8) stopBar(ballNow()); return true; };
let skip = false;
addEventListener("pointerdown", (e) => { if (e.isPrimary) skip = false; touch = e.pointerType !== "mouse"; body.classList.toggle("touch", touch); if (e.button || e.ctrlKey) { skip = true; if (e.button !== 1) cancel(); return; } if (bar && !e.target.closest?.(".mute, .undo")) { e.preventDefault(); e.stopPropagation(); press(); skip = true; } }, { capture: true });
addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointermove", point);
canvas.addEventListener("pointerdown", (e) => { if (skip) return; if (touch && phase !== "end") { if (!drag) grab(e); return; } point(e); throwIt(); skip = true; });
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, (e) => { skip = false; if (e.pointerId === drag?.id) drag = null; });
const thumb = (id, fn) => $(id).addEventListener("pointerdown", (e) => { if (!e.isPrimary && !bar) fn(); }); thumb("go", throwIt);   // toinen peukalo: selain ei tee siitä click-tapahtumaa
$("go").onclick = () => { if (!skip && !bar) throwIt(); }; $("undo").onclick = (e) => { e.currentTarget.blur(); cancel(); }; $("team").addEventListener("click", (e) => { const b = e.target.closest(".pig"); if (b) { b.blur(); swap(pigs()[b.dataset.u]); } });
const tile = (e) => e.target.closest?.("button[data-i]"); $("acts").addEventListener("click", (e) => { const b = tile(e); if (b) { choose(+b.dataset.i); b.blur(); } }); $("acts").addEventListener("pointerover", (e) => { const b = tile(e); if (b && e.pointerType === "mouse") choose(+b.dataset.i, false); }); $("acts").addEventListener("pointerleave", () => { if (phase === "aim") choose(me.pick || 0); });
addEventListener("keydown", (e) => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || body.classList.contains("over")) return; if ((e.code === "Space" || e.code === "Enter") && (e.target === body || bar)) { e.preventDefault(); if (!press()) throwIt(); } if (/^[1-9]$/.test(e.key)) choose(+e.key - 1); if (e.code === "KeyQ" || e.code === "KeyW") swap(); if (e.key === "Escape") cancel(); });
body.classList.toggle("touch", touch);
if (RUN?.phase === "over") { startSound(); showResult(); }   // sivu ladattiin uudelleen ottelun jälkeen
else { play(); L.play(step); startSound("taistelu"); reveal(); if (RUN && !AUTO) tipOnce("fight", FIGHT, 800); }
if (!RUN || AUTO) window.__sota = { L, set watch(f) { watch = f; }, get plan() { return plan; }, get goal() { return goalP; }, get phase() { return phase; }, get me() { return me; }, get rules() { return rules; }, get show() { return acts; }, get mind() { return mind; }, get mines() { return W.mines; }, get games() { return games; }, world, stateOf, field, bench, aimPlan, acts: actsOf, stopAt: (v) => bar && stopBar(v), aim: (x, z) => { goalP = { x, z }; aimP = { x, z }; }, choose, go: throwIt, swap };   // testejä varten
