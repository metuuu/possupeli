// Taistelun säännöt. Vain laskenta, toimii myös Nodessa. Sama laskenta tekee esikatselun, Clauden päätöksen ja oikean tuloksen.
//
// Kenttä on erän alussa tyhjä ja possut heitetään vuorotellen. Possu ampuu heti, kun vihollinen on sen ulottuvilla, muuten se jää vahtiin.
// Asento valitsee aseen. Jaloillaan ampuu yksi valittu ase, kyljellään selkätykki kaaressa esteiden yli, selällään kaikki aseet joka suuntaan.
// Kärsä edellä possu törmää: osuma työntää vihollisen kauas. Muissakin asennoissa osuma kääntää vihollisen, ja sen ase laukeaa uuteen suuntaan.
//
// Aseet: selkätykki yksi kuula · pitkäpiippu kentän poikki ja possun läpi · mörssäri kauas esteiden yli, ei lähelle · laitatykit molempiin
// suuntiin · haulikot lyhyt leveä keila · pyörretykki kaksi sarjaa · teslakela hyppii possusta toiseen ja toimii joka asennossa ·
// liekinheitin sytyttää · harppuuna vetää luokse · raketit vain selällään, esteiden yli · miinat kehään laskeutuessa · puukko syöksyssä, ja
// se jää kiinni maahan mutta ei possuun. Jousisorkilla jaloilleen tuleva possu ampuu heti, kun se koskee maahan tai viholliseen, ja pomppaa pois.
// Torvi: kun possu on laskeutunut ja ampunut, se puhaltaa, ja kentällä oleva kaveri ampuu uudelleen ennen vihollisia tai palaa vahtiin.
// Rakettimoottorilla possu lentää suoraan: se osuu ensimmäiseen possuun tai esteeseen, joka on linjalla, ja työntää kärsä edellä kauemmas.
import { inArena, hits } from "./areenat.js";
import { OFF, offOf, missOf, STYLES, handOf, ground, rocket } from "./heitto.js";

const PI = Math.PI;
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), far = (a, b) => Math.hypot(b.x - a.x, b.z - a.z), angle = (a, b) => Math.atan2(b.z - a.z, b.x - a.x);
export const HP = 25;
// r: kantama, push: kuinka kauas osuma siirtää, half: keilan puolikas kulma, blast: räjähdyksen säde
export const ARMS = {
  backgun: { r: 11, dmg: 7, push: 1.4 },
  rifle: { r: 18, dmg: 11, push: 0.5 },
  mortar: { min: 4, r: 14, blast: 2.6, dmg: 13, push: 1.6 },
  broadside: { r: 10, dmg: 11, push: 2.4 },
  shotguns: { r: 6, half: 0.7, dmg: 14, push: 3 },
  gatling: { r: 9, dmg: 6, push: 0.5, shots: 2 },
  tesla: { r: 7, jump: 4.5, dmg: 10, fade: 2, push: 0.3 },
  flamer: { r: 6.5, half: 0.55, dmg: 9, push: 0.2, burn: 2 },
  harpoon: { r: 12, dmg: 10, push: 0, near: 1.9 },
  rockets: { r: 8.5, dmg: 3, n: 3 },
  mines: { n: 5, ring: 2.4, near: 1.6, dmg: 4, push: 1.8 },
  blade: { dmg: 5 },
};
export const LOB = { min: 2.4, r: 7.5, blast: 1.9, dmg: 8, push: 0.9 }, SPIN = { r: 4.3, dmg: 4, more: 3, push: 1.6 }, BURN = 3, DEAD = { r: 6.5, dmg: 15, push: 3 };
export const HELMET = 8, PLATES = 2, SPIKES = 4, SCOPE = 1.5, HOP = { far: 5.2, min: 2.4, max: 7.5, wide: 1.4 };
export const RAM = { dmg: 3, push: 1.2 }, HARD = { dmg: 4, push: 4.5, boost: { push: 4, dmg: 5 } }, CRASH = 2, FALL = 7, TOUCH = 1.55, REACH = 2.1, SNAP = 0.22;   // CRASH: kovasti työnnetty possu törmää esteeseen. FALL: reunan yli pudonnut on poissa erän loppuun
const WIDE = 0.95, FINS = 0.35, JET = 0.5;   // JET: suora lento harhautuu vähemmän kuin kaari
// Luku, jonka kauppa näyttää: kaikki vahinko, jonka yksi possu voi aseesta saada (puukolla koko syöksy, tulella myös palaminen). Miinalla yksi miina.
export const numberOf = (id) => ({ blade: HARD.dmg + ARMS.blade.dmg, motor: HARD.dmg + HARD.boost.dmg, rockets: ARMS.rockets.dmg * ARMS.rockets.n, gatling: ARMS.gatling.dmg * ARMS.gatling.shots, flamer: ARMS.flamer.dmg + ARMS.flamer.burn * BURN, helmet: HELMET, plates: PLATES, spikes: SPIKES, deadman: DEAD.dmg })[id] ?? ARMS[id]?.dmg;

// Yksi lukema −1…1 ratkaisee koko heiton. Vihreällä virhe on nolla, sen ulkopuolella kasvaa ilman hyppyä: yli = pitkä ja oikealle, ali = lyhyt ja vasemmalle.
// Evät pienentävät ohimenoa, gyro poistaa kierteen kokonaan. Lyijyvyöllä huti laskeutuu aina jaloilleen.
export const zoneOf = (pose) => STYLES[pose].zone;
export function errorOf(v, pose, gear = []) {
  const zone = zoneOf(pose), m = Math.sign(v) * Math.max(0, Math.abs(offOf(v, zone)) - OFF.near) * (gear.includes("fins") ? FINS : 1) * (gear.includes("motor") ? JET : 1);
  return { off: Math.abs(m), len: m * 0.8, dir: m * 0.6, spin: gear.includes("gyro") ? 0 : missOf(v, zone), sign: Math.sign(v) };
}

// Mitä possu voi varusteillaan tehdä: [asento, ase]
export const STANDING = ["backgun", "rifle", "mortar", "broadside", "shotguns", "gatling", "tesla", "flamer", "harpoon"], SPINNING = ["backgun", "broadside", "shotguns", "gatling", "tesla", "flamer"];
const spins = (gear) => SPINNING.filter((id) => gear.includes(id));
export const actsOf = (gear) => { const has = (id) => gear.includes(id); return [...STANDING.filter(has).map((id) => ["stand", id]), ...(has("backgun") ? [["side", "backgun"]] : []), ...(spins(gear).length || has("rockets") ? [["back", ""]] : []), ["nose", ""]]; };
// Ase, joka laukeaa, kun possu on asennossa pose. Kumoon mennyt possu ei menetä laukaustaan, vaan ampuu uuden asentonsa tapaan:
// kyljellään selkäase lobbaa ja selällään possu pyörii, vaikka se ei voisi valita asentoa heittoon (pitkäpiippu, mörssäri).
export function gunIn(gear, pose, gun) {
  const own = (pose === "stand" ? STANDING : pose === "side" ? ["backgun", "tesla", "rifle", "mortar"] : []).filter((id) => gear.includes(id));
  return pose === "back" ? (gear.some((id) => STANDING.includes(id) || id === "rockets") ? "spin" : null) : own.includes(gun) ? gun : own[0] || null;
}
export const armed = (gear, pose) => !!gunIn(gear, pose), charge = (gear, pose, gun) => { const g = gunIn(gear, pose, gun); return !g ? 0 : ARMS[g]?.shots || 1; };

export function createRules(A) {
  const RIM = { ...A, hole: null }, walls = A.items.filter((o) => o.h > 1 && !o.thin && (o.lift || 0) < 0.9), solid = A.items.filter((o) => o.h > 0.45), planks = A.items.filter((o) => o.key === "plank"), M = ARMS.mines;
  const sight = (x, z, a, max) => { const c = Math.cos(a), n = Math.sin(a); for (let d = 0.8; d < max; d += 0.25) { const X = x + c * d, Z = z + n * d; if (!inArena(RIM, X, Z) || walls.some((o) => hits(o, X, Z))) return d; } return max; };
  const alive = (S) => S.filter((s) => s.hp > 0 && !s.out), foes = (s, S) => alive(S).filter((t) => t.side !== s.side), near = (list, s) => list.reduce((b, t) => (!b || far(s, t) < far(s, b) ? t : b), null);
  const R = (s, r) => r * (s.gear.includes("periscope") ? SCOPE : 1);
  // Suoralla linjalla olevat possut lähimmästä alkaen, enintään n
  function first(s, a, r, S, n = 1) {
    const c = Math.cos(a), k = Math.sin(a), L = sight(s.x, s.z, a, r), on = alive(S).filter((t) => t !== s).map((t) => { const dx = t.x - s.x, dz = t.z - s.z; return { t, d: dx * c + dz * k, w: Math.abs(dx * k - dz * c) }; }).filter((q) => q.d > 0.5 && q.d < L + 0.4 && q.w < WIDE).sort((p, q) => p.d - q.d).slice(0, n);
    return { who: on[0]?.t || null, all: on.map((q) => q.t), d: on.length === n ? on[n - 1].d : L };
  }
  const seen = (s, t, r) => { const d = far(s, t); return d <= r && sight(s.x, s.z, angle(s, t), d) >= d - 0.9; };
  // Liuku suuntaan a: pysähtyy esteeseen, toiseen possuun tai reunaan. Kova työntö vie reunan yli.
  function slide(t, a, dist, S, hard) {
    const c = Math.cos(a), n = Math.sin(a), at = (d) => [t.x + c * d, t.z + n * d]; let d = 0, over = false, crash = false;
    for (; d < dist; d += 0.2) { const [x, z] = at(d + 0.2); if (!inArena(A, x, z, 0.5)) { over = hard; break; } if (solid.some((o) => hits(o, x, z, 0.8) && !hits(o, t.x, t.z, 0.8)) || alive(S).some((q) => q !== t && Math.hypot(q.x - x, q.z - z) < 1.6 && far(q, t) > Math.hypot(q.x - x, q.z - z))) { crash = hard; break; } }
    if (over) { const e = [1.6, 2, 1.2, 2.6].find((e) => { const [x, z] = at(d + e); return !inArena(A, x, z, -0.35) && !planks.some((o) => hits(o, x, z, 0.7)); }); if (e) d += e; else over = false; }
    const [x, z] = at(d); return { x, z, over, crash };
  }
  // Miinakehä laskeutumispaikan ympärille. Esteen kohdalle tuleva miina jää lähemmäs tai kokonaan pois.
  function ring(s) { const out = []; for (let i = 0; i < M.n; i++) { const a = PI / 2 + (i / M.n) * 2 * PI, r = [1, 0.8, 0.62].map((k) => k * M.ring).find((r) => { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; return inArena(A, x, z, 0.4) && !solid.some((o) => hits(o, x, z, 0.35)); }); if (r) out.push({ x: s.x + Math.cos(a) * r, z: s.z + Math.sin(a) * r, side: s.side, cx: s.x, cz: s.z }); } return out; }
  function deploy(s, S) { if (s.gear.includes("smoke")) s.smoke = true; if (s.gear.includes("mines")) (S.mines ||= []).push(...ring(s)); }
  const heavy = (t) => t.gear.includes("belt"), stay = (t) => ({ x: t.x, z: t.z, over: false, crash: false });
  // Levyt vähentävät joka osumaa, ja kypärä ottaa vastaan ensimmäiset 8
  const soak = (t, n) => { const m = n && t.gear.includes("plates") ? Math.max(1, n - PLATES) : n, guard = Math.min(m, t.shield || 0); return { dmg: m - guard, guard }; };
  // s: ampuja tai miina. Savu torjuu vihollisen osuman kokonaan.
  const hit = (s, t, a, dmg, push, pose, S) => (t.smoke && s.side !== t.side ? { t, dmg: 0, guard: 0, a, blocked: true, ...stay(t), pose: t.pose } : { t, ...soak(t, dmg), a, ...(heavy(t) ? stay(t) : slide(t, a, push, S)), pose: heavy(t) ? t.pose : pose || t.pose });
  // Räjähdys pisteessä p: vahinko puolittuu reunaa kohti
  const burst = (s, p, W, S, pose, from = p) => alive(S).filter((q) => q !== s && far(p, q) < W.blast).map((q) => { const d = far(p, q); return hit(s, q, d < 0.1 ? angle(from, q) : angle(p, q), Math.round(W.dmg * (1 - (0.5 * d) / W.blast)), W.push, pose, S); });
  // Miina, jonka vieressä on vihollinen, ja kuolleen possun panos
  function trip(S) {
    const b = S.find((s) => s.bomb); if (b) return { s: null, kind: "dead", who: b, a: 0, from: { x: b.x, z: b.z }, hits: burst(b, b, { blast: DEAD.r, dmg: DEAD.dmg, push: DEAD.push }, S, "side") };
    for (const m of S.mines || []) { const t = near(alive(S).filter((t) => t.side !== m.side && far(m, t) < M.near), m); if (t) return { s: null, kind: "mine", mine: m, a: 0, from: m, hits: [hit(m, t, angle({ x: m.cx, z: m.cz }, t), M.dmg, M.push, "side", S)] }; } return null;
  }
  // Tuli puree jokaisen heiton jälkeen. Tällä heitolla syttynyt palaa vasta seuraavasta alkaen.
  const fire = (S) => { const on = alive(S).filter((t) => t.burn > 0 && !t.fresh); return on.length ? { s: null, kind: "burn", a: 0, from: on[0], hits: on.map((t) => ({ t, dmg: BURN, guard: 0, a: 0, ...stay(t), pose: t.pose })) } : null; };

  // Keila lähimpiä vihollisia kohti: suunta, jossa on eniten vihollisia ja vähiten omia
  function cone(s, S, W, a) {
    const r = R(s, W.r), close = alive(S).filter((t) => t !== s && seen(s, t, r)), inside = (a) => close.filter((t) => Math.abs(wrap(angle(s, t) - a)) < W.half);
    if (a === undefined) { const as = close.filter((t) => t.side !== s.side).map((t) => angle(s, t)); let best = null; for (const p of as) for (const q of as) { const m = p + wrap(q - p) / 2, n = inside(m).reduce((k, t) => k + (t.side === s.side ? -1.5 : 1), 0); if (n > 0 && (!best || n > best.n)) best = { m, n }; } if (!best) return null; a = best.m; }
    return { a, r, who: inside(a) };
  }
  // Mitä possu s tekee nyt. a: pakotettu suunta törmäyksen jälkeen. null: ei maalia, possu jää vahtiin.
  function act(s, S, a) {
    const gun = gunIn(s.gear, s.pose, s.gun), W = ARMS[gun], force = a !== undefined, all = foes(s, S), from = { x: s.x, z: s.z }, me = { s, from, gun }; if (!gun) return null;
    if (gun === "spin") {
      const K = ARMS.rockets, rr = R(s, K.r), r = R(s, SPIN.r), n = spins(s.gear).length || (s.gear.includes("rockets") ? 0 : 1), rain = s.gear.includes("rockets") ? all.filter((t) => far(s, t) < rr).sort((p, q) => far(s, p) - far(s, q)) : [], D = n && SPIN.dmg + SPIN.more * (n - 1), round = D ? alive(S).filter((t) => t !== s && far(s, t) < r) : [];
      if (!force && !rain.length && !round.some((t) => t.side !== s.side)) return null; if (!D && !rain.length) return null;
      const sum = new Map(round.map((t) => [t, D])); if (rain.length) for (let i = 0; i < K.n; i++) { const t = rain[i % rain.length]; sum.set(t, (sum.get(t) || 0) + K.dmg); }
      return { ...me, kind: "spin", a: 0, r, ring: round, rain, hits: [...sum].map(([t, dmg]) => hit(s, t, angle(s, t), dmg, round.includes(t) ? SPIN.push : 0.4, "back", S)) };
    }
    if (gun === "tesla") {                                 // lähimpään viholliseen ja siitä aina seuraavaan, omaankin. Savuun salama pysähtyy.
      const r = R(s, W.r), t = near(force ? alive(S).filter((t) => t !== s && far(s, t) < r) : all.filter((t) => far(s, t) < r), s); if (!t) return null;
      const hits = [], done = new Set([s]); for (let p = s, q = t, d = W.dmg; q && d > 0; d -= W.fade) { hits.push(hit(s, q, angle(p, q), d, W.push, null, S)); done.add(q); if (hits[hits.length - 1].blocked) break; p = q; q = near(alive(S).filter((t) => !done.has(t) && far(p, t) < W.jump), p); }
      return { ...me, kind: "bolt", a: angle(s, t), hits };
    }
    if (s.pose === "side" || gun === "mortar") {           // kaari esteiden yli
      const big = gun === "mortar" && s.pose === "stand", Q = big ? W : LOB, r = R(s, Q.r), ok = (t) => far(s, t) >= Q.min && far(s, t) <= r, t = force ? near(alive(S).filter((t) => t !== s && ok(t) && Math.abs(wrap(angle(s, t) - a)) < 0.45), s) : near(all.filter(ok), s); if (!t && !force) return null;
      const p = t ? { x: t.x, z: t.z } : { x: s.x + Math.cos(a) * (Q.min + 2.6), z: s.z + Math.sin(a) * (Q.min + 2.6) }; return { ...me, kind: "lob", big, blast: Q.blast, a: angle(s, p), at: p, hits: burst(s, p, Q, S, "side", s) };
    }
    if (gun === "shotguns" || gun === "flamer") {
      const c = cone(s, S, W, a); if (!c) return null; const fire = gun === "flamer";
      return { ...me, kind: fire ? "fire" : "cone", a: c.a, r: c.r, hits: c.who.map((t) => ({ ...hit(s, t, angle(s, t), fire ? W.dmg : Math.round(W.dmg * (1.15 - (0.6 * far(s, t)) / c.r)), W.push, fire ? null : "back", S), burn: fire ? W.burn : 0 })) };
    }
    const r = R(s, W.r);
    if (gun === "broadside") {                             // kaksi kuulaa vastakkaisiin suuntiin
      const pair = (a) => [first(s, a, r, S), first(s, a + PI, r, S)]; if (!force) { let best = null; for (const t of all) { if (!seen(s, t, r)) continue; const b = angle(s, t), n = pair(b).reduce((k, q) => k + (!q.who ? 0 : q.who.side === s.side ? -1.5 : 1), 0) - far(s, t) * 0.01; if (n > 0 && (!best || n > best.n)) best = { b, n }; } if (!best) return null; a = best.b; }
      const [p, q] = pair(a); return { ...me, kind: "pair", a, d: p.d, d2: q.d, hits: [[p, a], [q, a + PI]].flatMap(([h, b]) => (h.who ? [{ ...hit(s, h.who, b, W.dmg, W.push, null, S), back: b !== a }] : [])) };
    }
    if (!force) { const t = near(all.filter((t) => seen(s, t, r) && first(s, angle(s, t), r, S).who === t), s); if (!t) return null; a = angle(s, t); }
    const f = first(s, a, r, S, gun === "rifle" ? 2 : 1), kind = { rifle: "beam", gatling: "burst", harpoon: "hook" }[gun] || "line";
    return { ...me, kind, a, d: f.d, hits: f.all.map((t) => { if (gun !== "harpoon") return hit(s, t, a, W.dmg, W.push, null, S); const h = hit(s, t, a + PI, W.dmg, Math.max(0, far(s, t) - W.near), null, S); return { ...h, pull: !h.blocked && far(h, t) > 0.3 }; }) };
  }
  // Kuollut possu, jolla on kuolinpanos, räjähtää
  const check = (t) => { if (t.hp <= 0 && !t.out && !t.blown && t.gear.includes("deadman")) t.bomb = true; };
  function apply(ev, S) {
    if (ev.s) ev.s.loaded = Math.max(0, ev.s.loaded - 1); else if (ev.kind === "horn") { ev.by.horn = false; ev.t.loaded = ev.loaded; ev.t.called = ev.fires; } else if (ev.kind === "mine") S.mines = S.mines.filter((m) => m !== ev.mine); else if (ev.kind === "dead") { ev.who.bomb = false; ev.who.blown = true; }
    for (const h of ev.hits) { const t = h.t; if (h.blocked) t.smoke = false; if (ev.kind === "burn") t.burn--; t.shield = (t.shield || 0) - h.guard; t.hp -= h.dmg; t.x = h.x; t.z = h.z; if (h.pose !== t.pose) { t.pose = h.pose; t.loaded = Math.min(t.loaded, charge(t.gear, t.pose, t.gun)); } if (h.burn && !h.blocked) { t.burn = h.burn; t.fresh = true; } check(t); }
  }
  // Torvi kutsuu kaveria: sillä on maali, joten se ampuu ylimääräisen kerran (fires), tai se on jo ampunut ja palaa vahtiin. Muuten torvi odottaa.
  function blow(S, by) {
    const t = by.horn && by.hp > 0 && !by.out && alive(S).find((t) => t !== by && t.side === by.side), n = t ? charge(t.gear, t.pose, t.gun) : 0; if (!n) return null;
    const fires = !!act(t, S); return fires || t.loaded < n ? { s: null, kind: "horn", by, t, fires, loaded: fires ? t.loaded + n : n, a: angle(by, t), from: { x: by.x, z: by.z }, hits: [] } : null;
  }
  // Seuraava tapahtuma: ensin miinat ja panokset, sitten juuri heitetty possu, sen torvi ja torven kutsuma kaveri, ja vasta sitten viholliset
  function next(S, lead) {
    const boom = trip(S); if (boom) return boom; const shoot = (list) => { for (const s of list) if (s.loaded && s.hp > 0 && !s.out) { const ev = act(s, S); if (ev) return ev; } return null; }, rest = S.filter((s) => s !== lead), foe = (s) => s.side !== lead.side;
    return shoot([lead]) || blow(S, lead) || shoot([...rest.filter((s) => s.called), ...rest.filter(foe), ...rest.filter((s) => !foe(s))]);
  }

  // Törmäys possuun t suuntaan a. Kärsä edellä se lentää aina kauas, muuten se kääntyy ja liukuu vähän. Raskas possu ei käänny, ja vain kärsä edellä sen saa liikkeelle.
  function ram(t, a, hard, S, by) {
    const cut = hard && by.gear.includes("blade") ? ARMS.blade.dmg : 0, spike = by.gear.includes("spikes") ? SPIKES : 0, K = hard ? HARD : RAM, jet = hard && by.gear.includes("motor") ? HARD.boost : { push: 0, dmg: 0 }, to = heavy(t) && !hard ? stay(t) : slide(t, a, (K.push + jet.push) * (heavy(t) ? 0.5 : 1), S, hard), x = t.x, z = t.z, turned = !t.gear.includes("gyro") && !heavy(t); let rest = null;
    const { dmg: d0, guard } = soak(t, cut + spike + K.dmg + jet.dmg + (to.crash ? CRASH : 0)), dmg = to.over ? cut + spike + jet.dmg + FALL : d0, back = t.gear.includes("spikes") ? SPIKES : 0;
    // Törmääjä jää siihen, missä se osui. Syöksy vie sen vielä vähän eteenpäin, ja takaisin se ponnahtaa vain, jos osuman saanut possu ei väistynyt.
    for (const [b, d] of [...(hard ? [[0, 0.7]] : []), [0, 1.3], [0, 1.9], [0.5, 2], [-0.5, 2], [1, 2.2], [-1, 2.2], [1.6, 2.2], [-1.6, 2.2], [2.4, 2.2], [-2.4, 2.2]]) { const X = x - Math.cos(a + b) * d, Z = z - Math.sin(a + b) * d; if (inArena(A, X, Z, 0.8) && !solid.some((o) => hits(o, X, Z, 0.9)) && alive(S).every((q) => (q === t ? to.over || Math.hypot(to.x - X, to.z - Z) > 1.7 : Math.hypot(q.x - X, q.z - Z) > 1.5))) { rest = { x: X, z: Z }; break; } }
    rest ||= free(x - Math.cos(a) * 1.9, z - Math.sin(a) * 1.9); return { t, a, hard, cut, spike, back, to, dmg, guard: to.over ? 0 : guard, rest, turned, from: { x, z }, fires: turned && t.loaded && !to.over && dmg < t.hp };
  }
  function applyRam(r) { const { t } = r; t.smoke = false; t.shield = (t.shield || 0) - r.guard; t.hp -= r.dmg; t.x = r.to.x; t.z = r.to.z; t.out = r.to.over; if (r.turned) t.yaw = -r.a; check(t); }

  // Jouset: jaloilleen tuleva possu ampuu ensimmäisestä kosketuskohdasta ja pomppaa saman tien pois. Maasta se jatkaa heiton suuntaan, viholliseen osuttuaan takaisin.
  const springy = (u, pose) => u.gear.includes("springs") && pose === "stand", onward = (side, q) => angle(handOf(A, side, q), q), touchOf = (r) => ({ x: r.from.x - Math.cos(r.a) * 0.9, z: r.from.z - Math.sin(r.a) * 0.9 });
  // Pomppu pisteestä o suuntaan b: vihollisen päälle, jos sellainen on tiellä, muuten vapaaseen maahan. x, z: mihin possu jää. skip: possu, josta juuri ponnistettiin
  function bounce(o, b, S, u, skip = null) {
    const c = Math.cos(b), n = Math.sin(b), foe = alive(S).filter((q) => q !== skip && q.u !== u.u && q.side !== u.side).map((q) => { const dx = q.x - o.x, dz = q.z - o.z; return { q, d: dx * c + dz * n, w: Math.abs(dx * n - dz * c) }; }).filter((h) => h.d > HOP.min && h.d < HOP.max && h.w < HOP.wide).sort((p, q) => p.d - q.d)[0];
    if (foe) { const two = ram(foe.q, angle(o, foe.q), false, S, u); return { from: o, ram: two, ...two.rest }; }
    for (const w of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) for (let d = HOP.far; d > 2.4; d -= 0.4) { const x = o.x + Math.cos(b + w) * d, z = o.z + Math.sin(b + w) * d; if (fits(x, z) && alive(S).every((q) => q.u === u.u || Math.hypot(q.x - x, q.z - z) > 1.9)) return { from: o, ram: null, x, z }; }
    return null;
  }
  // Pomppaava possu pyörii ilmassa sattumanvaraisesti, joten sen asento selviää vasta maassa. Gyrolla ja lyijyvyöllä se tulee varmasti jaloilleen.
  const steady = (u) => u.gear.includes("gyro") || u.gear.includes("belt");
  // Kosketus jousilla: laukaukset heti (evs), sitten pomppu (hop). u on jo joukossa S kosketuskohdassaan. Mikä jää ampumatta, sitä ei ennusteta, kun asento on arpa.
  function spring(u, b, S, skip = null) { const o = { x: u.x, z: u.z }, evs = []; for (let ev; u.loaded && (ev = act(u, S)); ) { ev.quick = true; apply(ev, S); evs.push(ev); } const hop = u.hp > 0 ? bounce(o, b, S, u, skip) : null; if (hop) { if (hop.ram) { applyRam(hop.ram); u.hp -= hop.ram.back; } u.x = hop.x; u.z = hop.z; hop.sure = steady(u); if (!hop.sure) { hop.left = u.loaded; u.loaded = 0; } } return { evs, hop }; }

  // Koko heiton seuraus. spec: { x, z, pose, gun, ram: { t, a }, out }
  function foresee(S0, me, spec) {
    const S = S0.map((s) => ({ ...s, x0: s.x, z0: s.z, was: s.loaded, mist: s.smoke, fresh: false, horn: false, called: false, hp0: s.hp, sh0: s.shield || 0 })), u = { ...me, pose: spec.pose, gun: spec.gun, loaded: charge(me.gear, spec.pose, spec.gun), x: spec.x, z: spec.z, fresh: false, horn: me.gear.includes("horn"), called: false, hp0: me.hp, sh0: me.shield || 0 }, events = []; let r = null, b = null, lit = false; S.mines = [...(S0.mines || [])];
    const leap = (dir, skip) => { const q = spring(u, dir, S, skip); events.push(...q.evs); b = q.hop; };
    if (spec.out) { u.hp -= FALL; u.out = true; u.loaded = 0; S.push(u); }
    else if (spec.ram) {
      const t = S.find((s) => s.u === spec.ram.t.u), jump = springy(me, spec.pose); r = ram(t, spec.ram.a, spec.pose === "nose", S, me); applyRam(r); u.hp -= r.back; S.push(u);
      if (jump && u.hp > 0) { Object.assign(u, touchOf(r)); leap(r.a + PI, t); } else u.loaded = 0; if (!b) Object.assign(u, r.rest); check(u);
      if (u.hp > 0) deploy(u, S); for (const q of [r, b?.ram]) if (q?.fires && q.t.hp > 0) { const ev = act(q.t, S, q.a); if (ev) { apply(ev, S); events.push(ev); } }
    } else {
      S.push(u); if (springy(me, spec.pose) && !spec.drop) { leap(onward(me.side, spec), null); check(u); } if (u.hp > 0) deploy(u, S); if (b?.ram?.fires && b.ram.t.hp > 0) { const ev = act(b.ram.t, S, b.ram.a); if (ev) { apply(ev, S); events.push(ev); } }
    }
    for (let i = 0; i < 14; i++) { const ev = next(S, u) || (!lit && (lit = true) && fire(S)); if (!ev) break; apply(ev, S); events.push(ev); }
    return { S, u, ram: r, bounce: b, events, loss: new Map(S.map((s) => [s.u, s.hp0 - s.hp])) };
  }
  // Rakettimoottorin lento: mihin heitto spec oikeasti päätyy. Possu nousee esineiden yli ja syöksyy suoraan kohteeseen; juuri kohteen edessä seisova possu saa osuman.
  const jet = (u) => u.gear.includes("motor"), swing = (d) => Math.max(-0.9, Math.min(0.9, wrap(d)));
  function direct(me, spec, S) {
    const goal = spec.ram ? { x: spec.ram.t.x, z: spec.ram.t.z } : inArena(A, spec.x, spec.z) ? free(spec.x, spec.z) : { x: spec.x, z: spec.z }, hand = handOf(A, me.side, goal), D = angle(hand, goal), out = { ...spec, ...goal, ram: null, hand, jet: true }, on = alive(S).filter((s) => s.u !== me.u);
    if (on.length) for (const [x, y, z] of rocket(A, hand, { ...goal, y: ground(A, goal.x, goal.z) + STYLES.stand.y }).p) {
      const p = { x, z }, t = on.find((s) => far(s, p) < 1.2 && y - ground(A, s.x, s.z) < 1.75); if (!t) continue;
      const a = D + swing((spec.ram?.t.u === t.u ? spec.ram.a : angle(p, t)) - D); return { ...out, ram: { t, a }, x: t.x - Math.cos(a) * 1.25, z: t.z - Math.sin(a) * 1.25 };
    }
    return out;
  }
  // Esine, jonka päälle osoitetaan: siihen ei voi laskeutua, vaan possu putoaa siitä
  const blocked = (x, z, m = 0.15) => solid.find((o) => hits(o, x, z, m));
  // Lähin kohta, johon possu mahtuu
  const fits = (x, z) => inArena(A, x, z, 1.1) && !solid.some((o) => hits(o, x, z, 1.15));
  function free(x, z) { if (fits(x, z)) return { x, z }; for (let r = 0.25; r < 9; r += 0.25) for (let i = 0; i < 20; i++) { const a = (i / 20) * 2 * PI, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (fits(X, Z)) return { x: X, z: Z }; } return { x: 0, z: 6 }; }
  // Suoja aivan kohdan vieressä: seinän tai aidan suunta kulmana, tai null. Possu, jolla ei ole maalia, asettuu sen viereen pitkittäin.
  const covers = A.items.filter((o) => o.h > 0.8 && !o.thin && !o.lift && (o.r || Math.max(o.w, o.d) / 2) > 0.58), SIDE = 2;
  function cover(x, z) {
    let best = null; const put = (d, a) => { if (d < SIDE && (!best || d < best.d)) best = { d, a }; };
    for (const o of covers) {
      const dx = x - o.x, dz = z - o.z; if (o.r) { put(Math.hypot(dx, dz) - o.r, Math.atan2(dz, dx) + PI / 2); continue; }
      const c = Math.cos(o.rot), n = Math.sin(o.rot), u = Math.abs(c * dx - n * dz) - o.w / 2, v = Math.abs(n * dx + c * dz) - o.d / 2; put(Math.hypot(Math.max(0, u), Math.max(0, v)), -o.rot + (u > v ? PI / 2 : 0));   // u > v: possu on päädyn puolella
    }
    for (const [x0, z0, x1, z1] of A.rails || []) { const p = x1 - x0, q = z1 - z0, k = Math.max(0, Math.min(1, ((x - x0) * p + (z - z0) * q) / (p * p + q * q))); put(Math.hypot(x - x0 - p * k, z - z0 - q * k), Math.atan2(q, p)); }
    return best && best.a;
  }
  // Kuinka kauas possu s ylettyy suuntaan a (vahtialueen piirto). least: kuinka lähelle se ei ylety.
  const inside = (s, a, r) => { for (let d = 0.5; d < r; d += 0.5) if (!inArena(RIM, s.x + Math.cos(a) * d, s.z + Math.sin(a) * d)) return d; return r; }, gunOf = (s) => gunIn(s.gear, s.pose, s.gun);
  const least = (s) => { const g = gunOf(s); return g === "tesla" ? 0 : s.pose === "side" ? LOB.min : g === "mortar" ? ARMS.mortar.min : 0; };
  const reach = (s, a) => { const g = gunOf(s); if (!g) return 0; if (g === "spin") return inside(s, a, R(s, s.gear.includes("rockets") ? ARMS.rockets.r : SPIN.r)); if (g === "tesla" || (g === "mortar" && s.pose === "stand")) return inside(s, a, R(s, ARMS[g].r)); return s.pose === "side" ? inside(s, a, R(s, LOB.r)) : sight(s.x, s.z, a, R(s, ARMS[g].r)); };
  return { sight, ring, springy, onward, touchOf, spring, steady, fits, jet, direct, act, apply, next, fire, ram, applyRam, foresee, free, blocked, cover, reach, least, alive, charge };
}
