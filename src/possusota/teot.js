// Mitä kentällä näkyy, kun sääntö on ratkaistu: laukaukset, osumat, työnnöt, putoamiset ja kuolemat.
// Tapahtumat (ev) tulevat saannot.js:stä. Täällä ei päätetä osumista eikä vahingosta.
import * as THREE from "../vendor/three.module.js";
import { inner } from "./gear.js";
import { fx } from "./aseaanet.js";
import { poseQuat } from "./heitto.js";
import { ARMS, BURN } from "./saannot.js";
import * as L from "./lava.js";

const { V, rnd, smooth, wrap, wq, dirOf, run, wait, snd, puff, GOLD, RED, gy } = L, PI = Math.PI, Q = () => new THREE.Quaternion();
const DARK = 0x3a3230, SPARK = 0xffe2a0, HAZE = 0xf1ecee;
export const heavy = (u) => u.gear.includes("belt");
const ropeM = new THREE.MeshStandardMaterial({ color: 0x4a2a1c, roughness: 0.8 });
// W: { rules, gore, fire, mines, world(), refresh(), look(kohdat), hit(kohta) }
export function createShow(W) {
  const { gore, fire } = W, voice = (u) => (u.side === "me" ? 1 : 0.85), ground = (x, z, up = 0.1) => V(x, gy(x, z) + up, z);
  const dirt = (p, k = 1) => { snd("dirt", p, 0.6 * k); puff(p, Math.round(7 * k), L.dustOf(), { v: 2.6 * k, up: 4 * k, s: 0.7, life: 0.5, g: 14, grow: 0.2 }); };
  const sparks = (p, n = 8, k = 1) => puff(p, n, SPARK, { v: 5 * k, up: 3 * k, s: 0.35, life: 0.3, g: 10, grow: 0 });

  // ---- Vahinko ----
  // h: { dmg, guard }. a: suunta, josta isku tuli. Kypärän ottama osa kilahtaa, muu vuotaa.
  function hurt(u, { dmg = 0, guard = 0 }, a = null, { out = false, cut = true } = {}) {
    if (guard) { u.shield -= guard; snd("clank", u.at, 0.9); sparks(u.at.clone().setY(u.at.y + 0.7), 10); if (u.shield <= 0) gore.helmetOff(u, a ?? rnd(0, 6.28)); }
    if (!dmg) return; u.hp = Math.max(0, u.hp - dmg); u.flash = 1; W.number(u, dmg); if (u.gear.includes("plates") && a !== null) snd("plate", u.at, 0.7);
    if (a !== null) { gore.flesh(u, a, dmg, cut); snd("flesh", u.at, Math.min(1, 0.4 + dmg / 12)); } snd(u.hp ? (dmg > 2 ? "squeal" : "grunt") : "death", u.at, Math.min(1, dmg / 10), voice(u));
    if (!u.hp && !out && !u.blown && u.gear.includes("deadman")) u.bomb = true;
  }
  // Kuollut possu hajoaa. Kuolinpanos odottaa hetken, ja vasta räjähdys vie possun.
  async function die(u) { if (u.gone || u.bomb) return; u.gone = true; u.smoke = false; u.burn = 0; W.refresh(); snd("gore", u.at, 1); L.quake(0.4); gore.burst(u); u.g.visible = false; await wait(0.55); }
  const fell = (u) => { u.where = "out"; u.loaded = 0; u.burn = 0; u.g.visible = false; };   // reunan yli pudonnut on poissa erän loppuun
  const mist = (u) => { u.smoke = false; snd("smoke", u.at, 0.9); puff(u.at, 26, HAZE, { v: 6, up: 3, s: 1.9, life: 0.8, g: -1, grow: 1.4, r: 0.8 }); };
  // Lyijyvyö: raskas maha keinuttaa possua kuin keinuvaa nukkea, mutta se ei kaadu
  async function rock(u, k = 1) { const q = u.g.quaternion.clone(), ax = V(1, 0, 0).applyQuaternion(q), r = Q(); ax.y = 0; ax.normalize(); snd("clank", u.at, 0.6); await run(0.8, (_, t) => u.g.quaternion.copy(q).premultiply(r.setFromAxisAngle(ax, 0.55 * k * Math.sin(t * 13) * Math.exp(-t * 4)))); u.g.quaternion.copy(q); }
  // Pieni nytkähdys iskun suuntaan, kun isku tuskin siirtää possua. to: mihin sääntö sen siirsi
  async function flinch(u, a, k = 1, to = u.at) { const mx = to.x - u.at.x, mz = to.z - u.at.z, q = u.g.quaternion.clone(), p = u.at.clone(), ax = V(Math.sin(a), 0, -Math.cos(a)).multiplyScalar(-1), r = Q(); await run(0.32, (t) => { const w = Math.sin(PI * Math.sqrt(t)); u.g.quaternion.copy(q).premultiply(r.setFromAxisAngle(ax, -0.32 * k * w)); u.at.set(p.x + mx * t + Math.cos(a) * 0.16 * k * w, p.y + 0.12 * k * w, p.z + mz * t + Math.sin(a) * 0.16 * k * w); }); u.g.quaternion.copy(q); u.at.set(p.x + mx, p.y + gy(p.x + mx, p.z + mz) - gy(p.x, p.z), p.z + mz); }
  // Osuman saanut possu liukuu tai kaatuu sinne, minne sääntö sen vei
  // Samaan possuun voi osua kaksi asiaa peräkkäin, esimerkiksi törmäys ja lennosta ammuttu laukaus: jälkimmäinen odottaa vuoroaan
  const hold = (u, fn) => { const p = Promise.resolve(u.busy).then(fn).finally(() => { if (u.busy === p) u.busy = null; }); return (u.busy = p); }, knock = (h, o) => hold(h.t.u, () => knocked(h, o)), shoved = (T, r) => hold(T, () => rammed(T, r));
  async function knocked(h, { height = 1.4, cut = true } = {}) {
    const u = h.t.u; W.hit(u.at); if (h.blocked) { mist(u); snd("ping", u.at, 0.4); return wait(0.45); }   // savu nielaisee osuman ja hajoaa
    hurt(u, h, h.a, { cut }); L.quake(0.22); if (h.burn) { u.burn = h.burn; u.fresh = true; }
    const far = Math.hypot(h.x - u.at.x, h.z - u.at.z), same = h.pose === u.pose;
    if (heavy(u)) await rock(u); else if (u.settled) await flinch(u, h.a); else if (same && far < 0.35) await flinch(u, h.a, 1, h);   // settled: myöhempi törmäys ehti jo siirtää possun paikalleen
    else await L.fly(u, h.x, h.z, { h: height, pose: h.pose, yaw: same ? u.yaw : u.yaw + 0.8, turns: height > 1.6 ? 1 : 0 });
    if (!same && u.loaded) u.loaded = Math.min(u.loaded, W.rules.charge(u.gear, u.pose, u.gun)); if (!u.hp) await die(u);
  }
  // Törmäyksen saanut possu
  async function rammed(T, r) {
    W.hit(T.at); if (T.smoke) mist(T); hurt(T, r, r.a, { out: r.to.over, cut: !!r.cut || !!r.spike }); if (heavy(T) && !r.hard) return rock(T, 0.5);
    await L.fly(T, r.to.x, r.to.z, { h: r.hard ? 2 : 0.7, pose: T.pose, yaw: r.turned ? T.yaw + wrap(-r.a - T.yaw) : T.yaw, turns: r.to.over || (r.hard && !heavy(T)) ? 1 : 0, hop: r.hard ? 0.4 : 0.15 });
    if (r.to.crash) { L.quake(0.5); snd("thud", T.at, 1); puff(T.at, 14, L.dustOf(), { v: 5, up: 3, s: 1 }); }
  }
  function clash(b, r) {
    snd("clank", b); snd(r.hard ? "stomp" : "thud", b, 1); L.light(b, 3); L.quake(r.hard ? 0.7 : 0.45); puff(b, 16, SPARK, { v: 7, up: 5, s: 0.5, life: 0.4, g: 10, grow: 0 }); L.slowMo(r.hard ? 0.22 : 0.32, 240);
    if (r.cut || r.spike || r.back) { snd("stab", b, 1.2); if (r.cut) snd("gore", b, 0.8); gore.spray(b, V(0, 1, 0), V(Math.cos(r.a), 0, Math.sin(r.a)), r.cut ? 60 : 30, r.cut ? 5 : 1, r.t.side); }
  }

  // ---- Aseiden liikkeet ----
  // u.quick: jousilla pomppaava possu ampuu lennosta, joten se ei pysähdy kääntymään eikä tähtäämään
  const swivel = async (u, yaw, s = 0.3) => { if (u.quick) return; const y0 = u.yaw, t = wrap(yaw - y0); if (Math.abs(t) < 0.04) return; await run(s, (k) => { u.yaw = y0 + t * smooth(k); u.g.quaternion.copy(wq(poseQuat(u.pose, u.yaw))); }); };
  const nearSide = (u, a) => [PI / 2, -PI / 2].map((q) => wrap(-a + q - u.yaw)).reduce((p, q) => (Math.abs(p) <= Math.abs(q) ? p : q)) + u.yaw;   // kumpi kylki on lähempänä suuntaa a
  const turnGun = (u, id, y, z = L.restZ(id), s = 0.3) => { const g = L.turret(u, id), a = L.aimOf(u, id); if (u.quick) s = 0.05; if (!g) return wait(s); const y0 = g.rotation.y, z0 = a.rotation.z, d = wrap(y - y0); return run(s, (k) => { g.rotation.y = y0 + d * smooth(k); a.rotation.z = z0 + (z - z0) * smooth(k); }); };
  // Kyljellään tykin torni on vaakasuorassa: piippu suuntaan d (maailmassa), makasi possu miten päin tahansa
  const pointGun = (u, id, d, s) => { const l = d.clone().normalize().applyQuaternion(Q().copy(u.g.quaternion).conjugate()); return turnGun(u, id, Math.atan2(-l.z, l.x), Math.asin(Math.max(-1, Math.min(1, l.y))) - (id === "mortar" ? PI / 2 : 0), s); };
  const droop = (u) => { const id = L.topGun(u); if (id && id !== "mortar" && u.pose !== "back") turnGun(u, id, L.turret(u, id).rotation.y, -0.42, 0.4); };
  const pause = (u, s) => (u.quick ? null : wait(s)), kick = (u, d, k) => { if (u.quick) return; const a = u.at.clone(); run(0.3, (t) => { u.at.set(a.x, a.y, a.z).addScaledVector(d, -k * Math.sin(PI * Math.sqrt(t))); }); };   // laukaus potkaisee ampujaa taaksepäin
  const bodyOf = (h) => h.t.u.at.clone().setY(h.t.u.at.y + 0.1), rim = (ev, d, a = ev.a) => { const x = ev.from.x + Math.cos(a) * d, z = ev.from.z + Math.sin(a) * d; return V(x, gy(ev.from.x, ev.from.z) + 0.8, z); };
  const casing = (p, side) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.14, 8), new THREE.MeshStandardMaterial({ color: 0xd3a24a, metalness: 0.6, roughness: 0.35 })), v = side.clone().multiplyScalar(rnd(1.5, 2.8)).setY(rnd(2.4, 3.8)), a = p.clone(), w = rnd(9, 20); L.once(m, 0.7, (k) => { const t = k * 0.7; m.position.set(a.x + v.x * t, Math.max(gy(a.x, a.z) + 0.05, a.y + v.y * t - 12 * t * t), a.z + v.z * t); m.rotation.set(w * t, w * t * 0.6, 0); }); };
  const SHOWS = {
    // selkätykki: yksi kuula suoraan, pysähtyy ensimmäiseen possuun tai esteeseen
    async line(ev, u, d, all) {
      await turnGun(u, "backgun", -ev.a - u.yaw); await pause(u, 0.14); const h = ev.hits[0], end = h ? bodyOf(h) : rim(ev, ev.d), m = L.flash(u, "cannon", 1, L.muzzle(u, "backgun"), "backgun"); kick(u, d, 0.22);
      await L.shot(m, end); if (h) { snd("thud", end, 0.8); sparks(end); all.push(knock(h, { height: 0.6 })); } else { dirt(end); all.push(wait(0.3)); }
    },
    // pitkäpiippu: ohut tähtäyslanka, terävä laukaus ja luoti, joka menee possun läpi
    async beam(ev, u, d, all) {
      await turnGun(u, "rifle", -ev.a - u.yaw, 0, 0.4); const o = u.at, end = V(o.x + d.x * ev.d, o.y + 0.25, o.z + d.z * ev.d), last = ev.hits[ev.hits.length - 1]; if (last && ev.hits.length > 1) end.copy(last.t.u.at); L.tracer(L.muzzle(u, "rifle"), end, 0.018, 0.5, 0xff4a4a); snd("lock", o, 0.6); await pause(u, 0.42);
      const m = L.flash(u, "rifle", 0.75, L.muzzle(u, "rifle"), "rifle"); kick(u, d, 0.12); L.tracer(m, end, 0.055, 0.32, 0xffffff); casing(m.clone().addScaledVector(d, -1.4), V(-d.z, 0, d.x)); ev.hits.forEach((h) => all.push(knock(h, { height: 0.35 }))); if (!last) dirt(end, 0.7); all.push(wait(0.45));
    },
    // laitatykit: molemmat kyljet yhtä aikaa vastakkaisiin suuntiin
    async pair(ev, u, d, all) {
      await swivel(u, nearSide(u, ev.a)); await pause(u, 0.1); const o = u.at.clone(); L.quake(0.35); for (const [s, dist] of [[1, ev.d], [-1, ev.d2]]) { const h = ev.hits.find((q) => !!q.back === (s < 0)), e = d.clone().multiplyScalar(s), m = o.clone().addScaledVector(e, 1.15), end = h ? bodyOf(h) : rim(ev, dist, ev.a + (s < 0 ? PI : 0)); L.flash(u, "cannon", 1, m); all.push(L.shot(m, end, { r: 0.21 }).then(() => { if (!h) { dirt(end); return wait(0.2); } snd("thud", end, 0.8); sparks(end); return knock(h, { height: 1.2 }); })); }
      all.push(wait(0.45));
    },
    // haulikot: haulit lentävät viuhkana ja nostavat tomua sinne, minne osuvat
    async cone(ev, u, d, all) {
      await swivel(u, nearSide(u, ev.a)); await pause(u, 0.1); const o = u.at.clone(), m = o.clone().addScaledVector(d, 1.1), W0 = ARMS.shotguns; L.flash(u, "shotgun", 1.3, m); L.quake(0.4); kick(u, d, 0.3);
      for (let i = 0; i < 14; i++) { const q = dirOf(-ev.a + ((i - 6.5) / 6.5) * W0.half * 0.92 + rnd(-0.03, 0.03)), r = ev.r * rnd(0.6, 1), b = ground(o.x + q.x * r, o.z + q.z * r); L.shot(m, b, { r: 0.075, speed: 42, trail: 0, color: DARK }).then(() => puff(b, 2, L.dustOf(), { v: 1, up: 2.4, s: 0.45, life: 0.4, g: 10, grow: 0.2 })); }
      await wait(0.08); ev.hits.forEach((h) => all.push(knock(h, { height: 2 }))); all.push(wait(0.5));
    },
    // pyörretykki: piiput pyörivät käyntiin, sitten yhtämittainen valojuovien suihku ja lentävät hylsyt
    async burst(ev, u, d, all) {
      const aim = L.aimOf(u, "gatling"), spin = aim.getObjectByName("spin"), hot = spin.userData.hot, h = ev.hits[0], side = V(-d.z, 0, d.x); await swivel(u, -ev.a + PI); if (!u.quick) await run(0.22, (k) => { spin.rotation.x += L.frame * 40 * k; fx.loop("motor", 0.7, k, L.pan(u.at)); });
      let last = 0, n = 0, hit = null; await run(u.quick ? 0.45 : 0.62, (k, t) => { spin.rotation.x += L.frame * 40; hot.emissiveIntensity = Math.min(1.5, hot.emissiveIntensity + L.frame * 2.4); fx.loop("motor", 0.7, 1, L.pan(u.at)); if (t - last < 0.05) return; last = t; n++; const m = L.muzzle(u, "gatling"), end = (h ? bodyOf(h) : rim(ev, ev.d)).add(V(rnd(-0.35, 0.35), rnd(-0.25, 0.35), rnd(-0.35, 0.35))); snd("gatling", m, 0.8); L.light(m, 2.4, 0xffb050); L.quake(0.1); L.tracer(m, end, 0.045, 0.09); casing(u.at.clone().addScaledVector(d, 1.3).setY(u.at.y + 0.2), side); if (h && !h.blocked) { h.t.u.flash = 0.6; if (n % 2) gore.spray(end, V(0, 1, 0), d, 5, 0, h.t.side); } else if (!h) puff(end, 2, L.dustOf(), { v: 1.4, up: 2.4, s: 0.45, life: 0.4, g: 10, grow: 0.2 }); if (n === 5 && h) hit = knock(h, { height: 0.3 }); });
      run(1.2, (k) => (hot.emissiveIntensity *= 1 - 0.06 * k)).then(() => (hot.emissiveIntensity = 0)); all.push(hit || wait(0.1));
    },
    // teslakela: kela latautuu, ja salama hyppää possusta seuraavaan
    async bolt(ev, u, d, all) {
      const ball = () => inner(u.p).localToWorld(V(-1.92, -0.05, 0)); u.g.updateMatrixWorld(true); if (!u.quick) await run(0.4, (k) => { const p = ball(); fx.loop("charge", 0.8 * k, k, L.pan(p)); L.light(p, 2.5 * k, 0x7fd0ff); if (Math.random() < 0.3) fire.bolt(p, p.clone().add(V(rnd(-0.7, 0.7), rnd(-0.3, 0.8), rnd(-0.7, 0.7))), 0.07, 0.5); });
      let p = ball(); for (const h of ev.hits) { const q = bodyOf(h); snd("zap", q); L.light(q, 4, 0x7fd0ff); L.quake(0.25); fire.bolt(p, q, 0.34, 1.2); fire.bolt(p, q, 0.22, 0.7); puff(q, 8, 0xbfe8ff, { v: 5, up: 3, s: 0.35, life: 0.35, g: 8, grow: 0 }); all.push(knock(h, { height: 0.5, cut: false })); p = q; await wait(0.16); } all.push(wait(0.3));
    },
    // liekinheitin: suihku pyyhkii keilan, ja osuneet jäävät palamaan
    async fire(ev, u, d, all) {
      await swivel(u, -ev.a); let last = 0, hit = false; await run(1, (k, t) => { const m = L.muzzle(u, "flamer"), s = Math.sin(k * 9) * ARMS.flamer.half * 0.5, q = u.quick ? V(1, 0, 0).transformDirection(L.aimOf(u, "flamer").matrixWorld) : dirOf(-ev.a + s);   // ilmassa pyörivän possun liekki kulkee sen mukana
      fire.jet(m, q, ev.r, ARMS.flamer.half * 0.55, Math.max(1, Math.round(L.frame * 170))); fx.loop("flame", 1, 0, L.pan(m)); L.light(m.clone().addScaledVector(d, 1.5), 3 + rnd(-0.6, 0.6), 0xff8a30); if (t > 0.42 && !hit) { hit = true; ev.hits.forEach((h) => all.push(knock(h, { height: 0.4, cut: false }))); } if (t - last > 0.1 && !u.quick) { last = t; u.at.addScaledVector(d, -0.008); } }); all.push(wait(0.3));
    },
    // harppuuna: keihäs köyden päässä, isku ja kelaus
    async hook(ev, u, d, all) {
      await swivel(u, -ev.a); await pause(u, 0.1); const h = ev.hits[0], held = L.aimOf(u, "harpoon").getObjectByName("spear"), drum = L.gunOf(u, "harpoon").getObjectByName("drum"), m = L.muzzle(u, "harpoon"), spear = held.clone(); held.visible = false; L.root.add(spear); const rope = new THREE.Mesh(new THREE.BufferGeometry(), ropeM); rope.castShadow = true; L.root.add(rope);
      const put = (tip, dir) => { spear.quaternion.setFromUnitVectors(V(1, 0, 0), dir); spear.position.copy(tip).addScaledVector(dir, -1.05); }, string = (b, sag) => { const a = L.muzzle(u, "harpoon"), c = a.clone().lerp(b, 0.5); c.y = Math.max(gy(c.x, c.z) + 0.05, c.y - sag * a.distanceTo(b) * 0.3); rope.geometry.dispose(); rope.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, c, b), 14, 0.035, 5); };
      const end = h ? bodyOf(h) : rim(ev, ev.d), dir = end.clone().sub(m).normalize(), T = h?.t.u; snd("harpoon", m); kick(u, d, 0.2); puff(m, 6, 0xe8dcd0, { v: 1.2, up: 0.8, s: 0.8, g: -1 }); await run(Math.max(0.12, m.distanceTo(end) / 36), (k) => { const p = m.clone().lerp(end, k); put(p, dir); string(p.addScaledVector(dir, -1), 0.12); });
      if (!h) { dirt(end); await wait(0.35); } else if (h.blocked) { await knock(h); } else {
        snd("stab", end); hurt(T, h, h.a + PI); T.flash = 1; await wait(0.2);
        if (heavy(T)) await rock(T); else if (h.pull) { const a = T.at.clone(), b = V(h.x, gy(h.x, h.z) + a.y - gy(a.x, a.z), h.z), L0 = a.distanceTo(b), s = Q(), q0 = T.g.quaternion.clone(), ax = V(-d.z, 0, d.x); let tick = 0; await run(0.25 + L0 / 11, (k, t) => { const w = smooth(k); T.at.lerpVectors(a, b, w); T.at.y += Math.abs(Math.sin(t * 11)) * 0.22 * (1 - k); T.g.quaternion.copy(q0).premultiply(s.setFromAxisAngle(ax, 0.3 * Math.sin(PI * Math.min(1, k * 1.2)) + 0.1 * Math.sin(t * 17) * (1 - k))); const tip = bodyOf(h).addScaledVector(d, 0.1); if (u.quick) dir.copy(tip).sub(L.muzzle(u, "harpoon")).normalize(); put(tip, dir); string(tip.clone().addScaledVector(dir, -1), 0); if (drum) drum.rotation.z += L.frame * 16; if (t - tick > 0.07) { tick = t; snd("ratchet", u.at, 0.7); if (T.hp) gore.splat(T.at.x + rnd(-0.3, 0.3), T.at.z + rnd(-0.3, 0.3), rnd(0.15, 0.3), -d.x * 4, -d.z * 4); } fx.loop("drag", 0.7, 1 - k, L.pan(T.at)); }); T.at.copy(b); T.g.quaternion.copy(q0); } else await flinch(T, h.a);
        if (!T.hp) await die(T);
      }
      L.root.remove(spear, rope); rope.geometry.dispose(); run(0.5, (k) => { if (k >= 1) held.visible = true; });
    },
    // kaari: selkätykin kuula kyljeltään lyhyessä kaaressa tai mörssärin kranaatti korkealta
    async lob(ev, u, d, all) {
      const id = ev.gun, far = Math.hypot(ev.at.x - ev.from.x, ev.at.z - ev.from.z); const b = ground(ev.at.x, ev.at.z, 0.25), h = ev.big ? 5 + far * 0.25 : 4.2; await (ev.big ? turnGun(u, id, -ev.a - u.yaw) : pointGun(u, id, b.clone().sub(u.at).setY(4 * h))); await pause(u, 0.08); const m = L.flash(u, "mortar", ev.big ? 1.4 : 1.1, L.muzzle(u, id), id), dur = ev.big ? 1.05 + far * 0.02 : 0.85; if (ev.big) { L.quake(0.3); run(dur, (k) => k > 0.45 && fx.loop("whistle", 0.8 * k, k, L.pan(b))); }
      await L.shot(m, b, { h, dur, r: ev.big ? 0.32 : 0.26 }); L.blast(b, ev.big ? 1.1 : 0.75); gore.scorch(b.x, b.z, ev.big ? 1.2 : 0.8); ev.hits.forEach((h) => all.push(knock(h, { height: ev.big ? 2.4 : 1.8 }))); all.push(wait(0.35));
    },
    // selällään pyörivä possu ampuu kaikilla aseillaan joka suuntaan
    async spin(ev, u, d, all) {
      const o = u.at.clone(), late = [], ringed = new Set(ev.ring.map((t) => t.u)), has = (id) => u.gear.includes(id); let balls = has("backgun"); const wide = has("broadside"), pellets = has("shotguns"), rounds = has("gatling"), coil = has("tesla"), jet = has("flamer"); let last = 0, n = 0; if (!wide && !pellets && !rounds && !coil && !jet && !has("rockets")) balls = true;
      ev.rain.forEach((t, i) => { for (let k = 0; k < Math.ceil(ARMS.rockets.n / ev.rain.length); k++) late.push(wait(0.35 + (i + k) * 0.18).then(() => rocket(u, V(t.x + rnd(-0.5, 0.5), 0.3, t.z + rnd(-0.5, 0.5))))); });
      if (ev.ring.length || !ev.rain.length) await run(1.25, (k, t) => {
        u.yaw += 15 * Math.sin(PI * Math.min(1, k)) ** 0.5 * L.frame; u.g.quaternion.copy(wq(poseQuat("back", u.yaw))).premultiply(Q().setFromAxisAngle(V(Math.cos(t * 9), 0, Math.sin(t * 9)), 0.12)); if (jet && k < 0.9) { u.g.updateMatrixWorld(true); fire.jet(L.muzzle(u, "flamer"), dirOf(u.yaw), ev.r, 0.12, 3); fx.loop("flame", 0.8, 0, L.pan(o)); }
        if (t - last < 0.13 || k > 0.9) return; last = t; n++; const at = (a, r) => { const p = dirOf(u.yaw + a); return ground(o.x + p.x * r, o.z + p.z * r); }, out = (b, c) => () => puff(b, c, L.dustOf(), { v: 1.6, up: 3, s: 0.6, life: 0.5, g: 12, grow: 0.2 }), m = o.clone().addScaledVector(dirOf(u.yaw), 1); L.light(m, 3); L.quake(0.14); puff(m, 3, 0xe8dcd0, { v: 1, up: 1, s: 0.8, g: -1 });
        if (balls) { const b = at(0, ev.r); snd("cannon", o, 0.5); L.shot(m, b, { r: 0.19, speed: 26, trail: 0 }).then(out(b, 4)); } if (wide && n % 2) for (const a of [PI / 2, -PI / 2]) { const b = at(a, ev.r); snd("cannon", o, 0.4); L.shot(o, b, { r: 0.17, speed: 26, trail: 0 }).then(out(b, 3)); }
        if (pellets) { snd("shotgun", o, 0.35); for (const a of [PI / 2 - 0.2, PI / 2 + 0.2, -PI / 2 - 0.2, -PI / 2 + 0.2]) { const b = at(a, ev.r * rnd(0.7, 1)); L.shot(o, b, { r: 0.075, speed: 38, trail: 0, color: DARK }).then(out(b, 1)); } } if (rounds) for (const a of [PI - 0.08, PI + 0.08]) { const b = at(a, ev.r); snd("gatling", o, 0.6); L.tracer(o, b, 0.04, 0.12); out(b, 1)(); }
        if (coil && n % 2) { const q = ev.ring[n % Math.max(1, ev.ring.length)]?.u.at, b = q ? q.clone() : at(PI, ev.r * 0.8); snd("zap", o, 0.4); fire.bolt(o.clone(), b, 0.16, 0.8); }
      }); else await wait(0.9);
      all.push(Promise.all(late).then(() => Promise.all(ev.hits.filter((h) => !ringed.has(h.t.u)).map((h) => knock(h, { height: 1.8 }))))); ev.hits.filter((h) => ringed.has(h.t.u)).forEach((h) => all.push(knock(h, { height: 1.4 })));
    },
  };
  function rocket(u, b) { const a = u.g.localToWorld(V(0, -1.1, 0)), m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.6, 14), new THREE.MeshStandardMaterial({ color: 0xd8342c, roughness: 0.6 })), was = a.clone(); b.y = gy(b.x, b.z) + 0.3; snd("rocket", a, 0.7); L.light(a, 3); return L.once(m, 0.95, (k) => { was.copy(m.position); m.position.lerpVectors(a, b, smooth(k)); m.position.y += 30 * k * (1 - k); const d = m.position.clone().sub(was); if (d.lengthSq() > 1e-6) m.quaternion.setFromUnitVectors(L.UP, d.normalize()); if (k > 0.04 && k < 0.96) puff(was, 1, k < 0.5 ? 0xffc070 : 0xd8d0cc, { v: 0.15, up: 0.1, s: 0.7, life: 0.45, g: 0, r: 0.05 }); if (k >= 1) { L.blast(b, 0.55); gore.scorch(b.x, b.z, 0.6); } }); }

  // Torvi: puhallus, ääniaallot kaverin luo, ja kaveri hypähtää valmiiksi
  async function call({ by: { u }, t: { u: T }, a, loaded, fires }) {
    const bell = L.gunOf(u, "horn").getObjectByName("bell"), d = Math.hypot(T.at.x - u.at.x, T.at.z - u.at.z), y = Math.max(u.at.y, T.at.y) + 0.2, c = u.side === "me" ? GOLD : RED; u.horn = false; snd("horn", u.at, 1, u.side === "me" ? 1 : 0.84);
    run(0.62, (k, t) => bell.scale.setScalar(k >= 1 ? 1 : 1 + 0.3 * Math.sin(PI * k) + 0.05 * Math.sin(t * 45)));
    const waves = [0, 0.12, 0.24].map(async (s) => { await wait(s); const m = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.68, 32, 1, -0.55, 1.1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, side: THREE.DoubleSide })), far = Math.max(0.3, d - 2.6); m.rotation.y = -a; await L.once(m, 0.2 + d * 0.018, (k) => { m.position.set(u.at.x + Math.cos(a) * far * k, y, u.at.z + Math.sin(a) * far * k); m.material.opacity = Math.min(1, 4 * k, 4 * (1 - k)); }); });
    await waves[0]; T.loaded = loaded; T.called = fires; const y0 = T.at.y; await run(0.24, (k) => (T.at.y = y0 + 0.5 * Math.sin(PI * k))); T.at.y = y0; await Promise.all(waves);
  }

  // Laukaus tai räjähdys niin kuin sääntö sen ratkaisi
  async function show(ev) {
    const by = ev.s?.u || ev.who?.u || ev.by?.u, at = [by?.at || ev.mine, ev.t?.u.at, ...(ev.hits || []).map((h) => h.t.u.at)].filter(Boolean); if (by?.quick) at.forEach(W.hit); else await W.look(at);   // kamera ehtii ampujan luo ennen laukausta
    if (ev.kind === "mine") { const m = ev.mine; snd("mineTrip", m); if (m.mesh) L.root.remove(m.mesh); W.mines = W.mines.filter((q) => q !== m); await wait(0.1); L.blast(V(m.x, gy(m.x, m.z) + 0.2, m.z), 0.7); gore.scorch(m.x, m.z, 0.7); await Promise.all(ev.hits.map((h) => knock(h, { height: 2 }))); return wait(0.12); }
    if (ev.kind === "dead") { const u = ev.who.u, p = u.at.clone(); for (const s of [0.2, 0.15, 0.11, 0.08]) { snd("lock", p, 1); u.flash = 1; L.light(p, 2, 0xff4a30); await wait(s); } u.bomb = false; u.blown = true; L.blast(p, 1.7); gore.scorch(p.x, p.z, 1.8); await Promise.all([die(u), ...ev.hits.map((h) => knock(h, { height: 2.2 }))]); return; }
    if (ev.kind === "horn") return call(ev);
    if (ev.kind === "burn") { await Promise.all(ev.hits.map(async ({ t: { u } }) => { u.burn--; fire.licks(u.at.x, u.at.y, u.at.z, 0.7, 14); hurt(u, { dmg: BURN }); await flinch(u, rnd(0, 6.28), 0.8); if (!u.hp) await die(u); })); return wait(0.12); }
    const u = ev.s.u, all = []; W.refresh(); snd("lock", u.at, 0.5); await SHOWS[ev.kind](ev, u, dirOf(-ev.a), all); await Promise.all(all); u.loaded = Math.max(0, u.loaded - 1); if (!u.loaded) droop(u); if (!u.quick) await wait(0.18);
  }
  // Heti laskeutuessa: miinat hyppäävät kehään ja savu nousee. Myös kärsä edellä tullut possu levittää ne siihen, mihin se jää.
  async function deploy(u, at = u.at) {
    if (u.laid) return u.laid; if (u.where !== "field" || u.gone || !u.hp) return; if (u.gear.includes("smoke") && !u.smoke) { u.smoke = true; snd("smoke", u.at, 0.8); }
    if (!u.gear.includes("mines")) return; const a = V(at.x, gy(at.x, at.z) + 0.6, at.z), list = W.rules.ring({ side: u.side, x: a.x, z: a.z });
    await (u.laid = Promise.all(list.map(async (q, i) => { const m = Object.assign(q, { mesh: L.mine(q.x, q.z, u.side === "me" ? GOLD : RED) }), b = m.mesh.position.clone(); m.mesh.position.copy(a); await wait(i * 0.035); await run(0.3, (k) => { m.mesh.position.lerpVectors(a, b, k); m.mesh.position.y += 5 * k * (1 - k); }); if (i % 2 === 0) snd("mineDrop", b, 0.8); puff(b, 3, L.dustOf(), { v: 1, up: 0.8, s: 0.5 }); W.mines.push(m); }))); snd("mineArm", a, 0.7);
  }
  // Kaikki, joilla on nyt joku ulottuvillaan, toimivat vuorollaan, ja lopuksi tuli puree palavia
  async function chain(lead) { let lit = false; for (let i = 0; i < 14; i++) { const S = W.world(); let ev = W.rules.next(S, S.find((s) => s.u === lead) || { u: lead, side: lead.side, hp: 0 }); if (!ev && !lit) { lit = true; ev = W.rules.fire(S); } if (!ev) return; await show(ev); } }
  // Pomppaava possu tähtää jo tullessaan, jotta laukaus lähtee heti kosketuksesta
  const ready = (u, ev, yaw, s) => { const id = { line: "backgun", beam: "rifle", lob: "mortar" }[ev?.kind]; if (id) turnGun(u, id, -ev.a - yaw, undefined, s); };
  return { show, shoved, clash, hurt, die, fell, rock, deploy, chain, droop, ready };
}
