// Heittovuoro-mockupin säännöt. Vain laskenta, toimii myös Nodessa. Sama laskenta tekee esikatselun, Clauden päätöksen ja oikean tuloksen.
//
// Kenttä on erän alussa tyhjä ja possut heitetään vuorotellen. Possu ampuu kerran: heti, kun vihollinen on sen ulottuvilla.
// Selkätykki ampuu yhden kuulan: jaloillaan suoraan ja kauas, kyljellään lyhyessä kaaressa esteiden yli, selällään joka suuntaan lähelle.
// Pitkäpiippu on tykin paikalla ja ampuu vain jaloillaan, mutta kentän poikki ja possun läpi.
// Kärsä edellä osunut työntää vihollisen aina kauas. Puukko lisää siihen vain vahinkoa ja jää kiinni maahan, muuten possu kierii vapaasti.
// Lyijyvyö pitää possun jaloillaan: laukaukset, miinat ja kevyt töytäisy eivät siirrä tai kaada sitä. Jousisorkilla jalat edellä
// osunut possu pomppaa vastakkaiseen suuntaan ja laskeutuu toisen kerran: vihollisen päälle tai maahan. Sen jälkeen se vielä ampuu.
// Miinat ja savu tulevat aina, kun possu päätyy maahan, myös kärsä edellä. Savu torjuu yhden vihollisen aseen osuman ja hälvenee siitä. Törmäys menee savun läpi ja hajottaa sen.
// Jos ketään ei ole, se jää vahtiin. Törmäys kääntää possun poispäin osumakohdasta, ja vahdissa ollut ase laukeaa siihen suuntaan.
import { inArena, hits } from "../../src/possusota/areenat.js";
import { OFF, offOf, missOf, STYLES } from "../../src/possusota/heitto.js";

const PI = Math.PI;
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), far = (a, b) => Math.hypot(b.x - a.x, b.z - a.z), angle = (a, b) => Math.atan2(b.z - a.z, b.x - a.x);
export const HP = 22, GUN = { r: 11, dmg: 7, push: 1.4 }, SHOT = { r: 6, half: 0.7, dmg: 14, push: 3 }, RIFLE = { r: 18, dmg: 11, push: 0.5 }, LOB = { min: 2.4, r: 6.5, blast: 1.9, dmg: 8, push: 0.9 }, SPIN = { r: 4.3, dmg: 4, push: 1.6 }, RAIN = { r: 9, dmg: 2, n: 3 }, MINES = { n: 5, ring: 2.4, near: 1.6, dmg: 4, push: 1.8 }, BLADE = 5, HOP = { far: 5.2, min: 2.4, max: 7.5, wide: 1.4 };
export const RAM = { dmg: 3, push: 1.2 }, HARD = { dmg: 4, push: 4.5 }, CRASH = 2, FALL = 7, TOUCH = 1.55, REACH = 2.1, SNAP = 0.22;   // CRASH: kovasti työnnetty possu törmää esteeseen. FALL: reunan yli pudonnut on poissa erän loppuun
const WIDE = 0.95, FINS = 0.35;

// Yksi lukema −1…1 ratkaisee koko heiton. Vihreällä virhe on nolla, sen ulkopuolella kasvaa ilman hyppyä: yli = pitkä ja oikealle, ali = lyhyt ja vasemmalle.
// Evät pienentävät ohimenoa, gyro poistaa kierteen kokonaan. Lyijyvyöllä huti laskeutuu aina jaloilleen.
export const zoneOf = (pose) => STYLES[pose].zone;
export function errorOf(v, pose, gear = []) {
  const zone = zoneOf(pose), m = Math.sign(v) * Math.max(0, Math.abs(offOf(v, zone)) - OFF.near) * (gear.includes("fins") ? FINS : 1);
  return { off: Math.abs(m), len: m * 0.8, dir: m * 0.6, spin: gear.includes("gyro") ? 0 : missOf(v, zone), sign: Math.sign(v) };
}

// Mitä possu voi varusteillaan tehdä: [asento, ase]
export const actsOf = (gear) => { const has = (id) => gear.includes(id), base = has("base"); return [...(base ? [["stand", "base"]] : []), ...(has("rifle") ? [["stand", "rifle"]] : []), ...(has("shotguns") ? [["stand", "shotguns"]] : []), ...(base ? [["side", "base"]] : []), ...(base || has("shotguns") || has("rockets") ? [["back", "base"]] : []), ["nose", "base"]]; };
export const armed = (gear, pose) => pose !== "nose" && actsOf(gear).some(([p]) => p === pose);

export function createRules(A) {
  const RIM = { ...A, hole: null }, walls = A.items.filter((o) => o.h > 1 && !o.thin && (o.lift || 0) < 0.9), solid = A.items.filter((o) => o.h > 0.45), planks = A.items.filter((o) => o.key === "plank");
  const sight = (x, z, a, max) => { const c = Math.cos(a), n = Math.sin(a); for (let d = 0.8; d < max; d += 0.25) { const X = x + c * d, Z = z + n * d; if (!inArena(RIM, X, Z) || walls.some((o) => hits(o, X, Z))) return d; } return max; };
  const alive = (S) => S.filter((s) => s.hp > 0 && !s.out), foes = (s, S) => alive(S).filter((t) => t.side !== s.side), near = (list, s) => list.reduce((b, t) => (!b || far(s, t) < far(s, b) ? t : b), null);
  // Suoralla linjalla olevat possut lähimmästä alkaen, enintään n
  function first(s, a, R, S, n = 1) {
    const c = Math.cos(a), k = Math.sin(a), L = sight(s.x, s.z, a, R), on = alive(S).filter((t) => t !== s).map((t) => { const dx = t.x - s.x, dz = t.z - s.z; return { t, d: dx * c + dz * k, w: Math.abs(dx * k - dz * c) }; }).filter((q) => q.d > 0.5 && q.d < L + 0.4 && q.w < WIDE).sort((p, q) => p.d - q.d).slice(0, n);
    return { who: on[0]?.t || null, all: on.map((q) => q.t), d: on.length === n ? on[n - 1].d : L };
  }
  const seen = (s, t, R) => { const d = far(s, t); return d <= R && sight(s.x, s.z, angle(s, t), d) >= d - 0.9; };
  // Liuku suuntaan a: pysähtyy esteeseen, toiseen possuun tai reunaan. Kova työntö vie reunan yli.
  function slide(t, a, dist, S, hard) {
    const c = Math.cos(a), n = Math.sin(a), at = (d) => [t.x + c * d, t.z + n * d]; let d = 0, over = false, crash = false;
    for (; d < dist; d += 0.2) { const [x, z] = at(d + 0.2); if (!inArena(A, x, z, 0.5)) { over = hard; break; } if (solid.some((o) => hits(o, x, z, 0.8) && !hits(o, t.x, t.z, 0.8)) || alive(S).some((q) => q !== t && Math.hypot(q.x - x, q.z - z) < 1.6 && far(q, t) > Math.hypot(q.x - x, q.z - z))) { crash = hard; break; } }
    if (over) { const e = [1.6, 2, 1.2, 2.6].find((e) => { const [x, z] = at(d + e); return !inArena(A, x, z, -0.35) && !planks.some((o) => hits(o, x, z, 0.7)); }); if (e) d += e; else over = false; }
    const [x, z] = at(d); return { x, z, over, crash };
  }
  // Miinakehä laskeutumispaikan ympärille. Esteen kohdalle tuleva miina jää lähemmäs tai kokonaan pois.
  function ring(s) { const out = []; for (let i = 0; i < MINES.n; i++) { const a = PI / 2 + (i / MINES.n) * 2 * PI, r = [1, 0.8, 0.62].map((k) => k * MINES.ring).find((r) => { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; return inArena(A, x, z, 0.4) && !solid.some((o) => hits(o, x, z, 0.35)); }); if (r) out.push({ x: s.x + Math.cos(a) * r, z: s.z + Math.sin(a) * r, side: s.side, cx: s.x, cz: s.z }); } return out; }
  function deploy(s, S) { if (s.gear.includes("smoke")) s.smoke = true; if (s.gear.includes("mines")) (S.mines ||= []).push(...ring(s)); }
  // Miina, jonka vieressä on vihollinen
  function trip(S) { for (const m of S.mines || []) { const t = near(alive(S).filter((t) => t.side !== m.side && far(m, t) < MINES.near), m); if (t) return { s: null, kind: "mine", mine: m, a: 0, from: m, hits: [hit(m, t, angle({ x: m.cx, z: m.cz }, t), MINES.dmg, MINES.push, "side", S)] }; } return null; }
  const heavy = (t) => t.gear.includes("belt"), stay = (t) => ({ x: t.x, z: t.z, over: false, crash: false });
  // s: ampuja tai miina. Savu torjuu vihollisen osuman kokonaan.
  const hit = (s, t, a, dmg, push, pose, S) => (t.smoke && s.side !== t.side ? { t, dmg: 0, a, blocked: true, ...stay(t), pose: t.pose } : { t, dmg, a, ...(heavy(t) ? stay(t) : slide(t, a, push, S)), pose: heavy(t) ? t.pose : pose || t.pose });

  // Mitä possu s tekee nyt. a: pakotettu suunta törmäyksen jälkeen. null: ei maalia, possu jää vahtiin.
  function act(s, S, a) {
    const force = a !== undefined, all = foes(s, S), from = { x: s.x, z: s.z };
    if (s.pose === "stand" && s.gun === "shotguns") {
      const close = alive(S).filter((t) => t !== s && seen(s, t, SHOT.r)), inside = (a) => close.filter((t) => Math.abs(wrap(angle(s, t) - a)) < SHOT.half);
      if (!force) { const as = close.filter((t) => t.side !== s.side).map((t) => angle(s, t)); let best = null; for (const p of as) for (const q of as) { const m = p + wrap(q - p) / 2, n = inside(m).reduce((k, t) => k + (t.side === s.side ? -1.5 : 1), 0); if (n > 0 && (!best || n > best.n)) best = { m, n }; } if (!best) return null; a = best.m; }
      return { s, kind: "cone", a, from, hits: inside(a).map((t) => hit(s, t, angle(s, t), Math.round(SHOT.dmg * (1.15 - (0.6 * far(s, t)) / SHOT.r)), SHOT.push, "back", S)) };
    }
    if (s.pose === "stand") {
      const far0 = s.gun === "rifle", W = far0 ? RIFLE : GUN; if (!force) { const t = near(all.filter((t) => seen(s, t, W.r) && first(s, angle(s, t), W.r, S).who === t), s); if (!t) return null; a = angle(s, t); }
      const r = first(s, a, W.r, S, far0 ? 2 : 1); return { s, kind: far0 ? "beam" : "line", a, d: r.d, from, hits: r.all.map((t) => hit(s, t, a, W.dmg, W.push, null, S)) };
    }
    if (s.pose === "side") {
      if (!s.gear.includes("base")) return null; const ok = (t) => far(s, t) >= LOB.min && far(s, t) <= LOB.r, t = force ? near(alive(S).filter((t) => t !== s && ok(t) && Math.abs(wrap(angle(s, t) - a)) < 0.45), s) : near(all.filter(ok), s); if (!t && !force) return null;
      const p = t ? { x: t.x, z: t.z } : { x: s.x + Math.cos(a) * 5, z: s.z + Math.sin(a) * 5 }, out = [];
      for (const q of alive(S)) { if (q === s) continue; const d = far(p, q); if (d < LOB.blast) out.push(hit(s, q, d < 0.1 ? angle(s, q) : angle(p, q), Math.round(LOB.dmg * (1 - (0.5 * d) / LOB.blast)), LOB.push, "side", S)); }
      return { s, kind: "lob", a: angle(s, p), at: p, from, hits: out };
    }
    if (s.pose === "back") {
      const rain = s.gear.includes("rockets") ? all.filter((t) => far(s, t) < RAIN.r).sort((p, q) => far(s, p) - far(s, q)) : [], D = SPIN.dmg * (["base", "shotguns"].filter((id) => s.gear.includes(id)).length), ring = D ? alive(S).filter((t) => t !== s && far(s, t) < SPIN.r) : []; if (!D && !s.gear.includes("rockets")) return null; if (!force && !rain.length && !ring.some((t) => t.side !== s.side)) return null;
      const sum = new Map(ring.map((t) => [t, D])); if (rain.length) for (let i = 0; i < RAIN.n; i++) { const t = rain[i % rain.length]; sum.set(t, (sum.get(t) || 0) + RAIN.dmg); }
      return { s, kind: "spin", a: 0, from, ring, rain, hits: [...sum].map(([t, dmg]) => hit(s, t, angle(s, t), dmg, ring.includes(t) ? SPIN.push : 0.4, "back", S)) };
    }
    return null;
  }
  function apply(ev, S) { if (ev.s) ev.s.loaded = false; else S.mines = S.mines.filter((m) => m !== ev.mine); for (const h of ev.hits) { if (h.blocked) h.t.smoke = false; h.t.hp -= h.dmg; h.t.x = h.x; h.t.z = h.z; h.t.pose = h.pose; } }
  // Seuraava tapahtuma: ensin miinat, sitten juuri heitetty possu ja sen viholliset
  const next = (S, lead) => { const boom = trip(S); if (boom) return boom; const order = [lead, ...S.filter((s) => s !== lead && s.side !== lead.side), ...S.filter((s) => s !== lead && s.side === lead.side)]; for (const s of order) if (s.loaded && s.hp > 0 && !s.out) { const ev = act(s, S); if (ev) return ev; } return null; };

  // Törmäys possuun t suuntaan a. Kärsä edellä se lentää aina kauas, muuten se kääntyy ja liukuu vähän. Raskas possu ei käänny, ja vain kärsä edellä sen saa liikkeelle.
  function ram(t, a, hard, S, by) {
    const cut = hard && by.gear.includes("blade") ? BLADE : 0, K = hard ? HARD : RAM, to = heavy(t) && !hard ? stay(t) : slide(t, a, K.push, S, hard), x = t.x, z = t.z, turned = !t.gear.includes("gyro") && !heavy(t), dmg = cut + (to.over ? FALL : K.dmg + (to.crash ? CRASH : 0)), rest = { x, z };
    for (const [b, d] of [[0, 1.9], [0.5, 2], [-0.5, 2], [0, 1.4], [1, 2.2], [-1, 2.2], [0, 0.6]]) { const X = x - Math.cos(a + b) * d, Z = z - Math.sin(a + b) * d; if (inArena(A, X, Z, 0.8) && !solid.some((o) => hits(o, X, Z, 0.9)) && alive(S).every((q) => q === t || Math.hypot(q.x - X, q.z - Z) > 1.5)) { Object.assign(rest, { x: X, z: Z }); break; } }
    return { t, a, hard, cut, to, dmg, rest, turned, from: { x, z }, fires: turned && t.loaded && !to.over && dmg < t.hp };
  }
  function applyRam(r) { const { t } = r; t.smoke = false; t.hp -= r.dmg; t.x = r.to.x; t.z = r.to.z; t.out = r.to.over; if (r.turned) t.yaw = -r.a; }

  // Jousien pomppu törmäyksestä r: vastakkaiseen suuntaan vihollisen päälle, jos sellainen on tiellä, muuten vapaaseen maahan. x, z: mihin possu jää.
  const springy = (u, pose) => u.gear.includes("springs") && pose === "stand";
  function bounce(r, S, u) {
    const o = r.from, b = r.a + PI, c = Math.cos(b), n = Math.sin(b), on = (q) => { const dx = q.x - o.x, dz = q.z - o.z; return { q, d: dx * c + dz * n, w: Math.abs(dx * n - dz * c) }; };
    const hit = alive(S).filter((q) => q !== r.t && q.u !== u.u && q.side !== u.side).map(on).filter((h) => h.d > HOP.min && h.d < HOP.max && h.w < HOP.wide).sort((p, q) => p.d - q.d)[0];
    if (hit) { const two = ram(hit.q, angle(o, hit.q), false, S, u); return { from: o, ram: two, ...two.rest }; }
    for (let d = HOP.far; d > 2; d -= 0.3) { const x = o.x + c * d, z = o.z + n * d; if (fits(x, z) && alive(S).every((q) => q.u === u.u || Math.hypot(q.x - x, q.z - z) > 1.9)) return { from: o, ram: null, x, z }; }
    return { from: o, ram: null, ...r.rest };
  }

  // Koko heiton seuraus. spec: { x, z, pose, gun, ram: { t, a } }
  function foresee(S0, me, spec) {
    const S = S0.map((s) => ({ ...s, was: s.loaded, mist: s.smoke })), u = { ...me, pose: spec.pose, gun: spec.gun, loaded: armed(me.gear, spec.pose), x: spec.x, z: spec.z }, events = []; let r = null, b = null; S.mines = [...(S0.mines || [])];
    if (spec.out) { u.hp -= FALL; u.out = true; u.loaded = false; S.push(u); }
    else if (spec.ram) { const t = S.find((s) => s.u === spec.ram.t.u); r = ram(t, spec.ram.a, spec.pose === "nose", S, me); applyRam(r); u.loaded = false; Object.assign(u, r.rest);
      if (springy(me, spec.pose)) { b = bounce(r, S, u); if (b.ram) applyRam(b.ram); u.loaded = true; u.x = b.x; u.z = b.z; }
      S.push(u); deploy(u, S); for (const q of [r, b?.ram]) if (q?.fires && q.t.hp > 0) { const ev = act(q.t, S, q.a); if (ev) { apply(ev, S); events.push(ev); } } } else { S.push(u); deploy(u, S); }
    for (let i = 0; i < 9; i++) { const ev = next(S, u); if (!ev) break; apply(ev, S); events.push(ev); }
    return { S, u, ram: r, bounce: b, events, loss: new Map(S.map((s) => [s.u, Math.min(1e3, ((S0.find((q) => q.u === s.u) || me).hp) - s.hp)])) };
  }
  // Esine, jonka päälle osoitetaan: siihen ei voi laskeutua, vaan possu putoaa siitä
  const blocked = (x, z, m = 0.15) => solid.find((o) => hits(o, x, z, m));
  // Lähin kohta, johon possu mahtuu
  const fits = (x, z) => inArena(A, x, z, 1.1) && !solid.some((o) => hits(o, x, z, 1.15));
  function free(x, z) { if (fits(x, z)) return { x, z }; for (let r = 0.25; r < 9; r += 0.25) for (let i = 0; i < 20; i++) { const a = (i / 20) * 2 * PI, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (fits(X, Z)) return { x: X, z: Z }; } return { x: 0, z: 6 }; }
  // Kuinka kauas possu s ylettyy suuntaan a (vahtialueen piirto)
  const inside = (s, a, R) => { for (let d = 0.5; d < R; d += 0.5) if (!inArena(RIM, s.x + Math.cos(a) * d, s.z + Math.sin(a) * d)) return d; return R; };
  const least = (s) => (s.pose === "side" ? LOB.min : 0), reach = (s, a) => (!armed(s.gear, s.pose) ? 0 : s.pose === "stand" ? sight(s.x, s.z, a, { shotguns: SHOT, rifle: RIFLE, base: GUN }[s.gun].r) : s.pose === "side" ? inside(s, a, LOB.r) : s.pose === "back" ? inside(s, a, s.gear.includes("rockets") ? RAIN.r : SPIN.r) : 0);

  // ---- Claude ----
  const worth = (f, side) => { let n = 0; for (const s of f.S) { const d = f.loss.get(s.u); n += (s.side === side ? -1.1 : 1) * (Math.min(d, s.hp + d) + (s.hp <= 0 ? 12 : 0)); if (s.side !== side && s.was && !s.loaded) n += 3; if (s.mist && !s.smoke) n += s.side === side ? -2 : 2; } return n; };
  const watch = (u) => { let n = 0; for (let i = 0; i < 16; i++) n += reach(u, (i / 16) * 2 * PI); return n / 16; };
  function* think(S, bench, rnd = Math.random) {
    const out = [], live = alive(S);
    for (const me of bench) {
      const acts = actsOf(me.gear), opts = acts.filter(([p]) => p !== "nose"), feet = acts.filter(([p]) => p === "stand");
      const put = (spec) => { const f = foresee(S, me, spec), v = worth(f, me.side) + (f.u.loaded && f.u.hp > 0 ? 1.5 + watch(f.u) * 0.25 : 0) + (f.S.mines.length - (S.mines || []).length > 2 ? 1.5 : 0) + rnd() * 1.5; out.push({ me, spec, v, f }); };
      for (let i = 0; i < 26; i++) { const q = free((rnd() * 2 - 1) * A.hw, (rnd() * 1.5 - 1) * A.hd); if (live.some((t) => far(t, q) < REACH)) continue; for (const [pose, gun] of opts) put({ ...q, pose, gun }); yield; }
      for (const t of live) for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * PI; if (blocked(t.x - Math.cos(a) * 1.4, t.z - Math.sin(a) * 1.4, 0.4)) continue; for (const [pose, gun] of [...(me.gear.includes("springs") ? feet : feet.slice(0, 1)), ["nose", "base"]]) put({ x: t.x, z: t.z, pose, gun, ram: { t, a } }); yield; }
    }
    return out.sort((a, b) => b.v - a.v)[0];
  }
  return { sight, ring, springy, bounce, act, apply, next, ram, applyRam, foresee, free, blocked, reach, least, think, alive };
}
