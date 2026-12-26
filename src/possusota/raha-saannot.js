// Raha-areenan säännöt. Vain laskenta: sama tekee esikatselun, oikean tuloksen ja Clauden päätöksen.
// Kierros alkaa tyhjältä kolikolta. Possun teko on heitto tai kauppa, ja kun kaikki neljä ovat toimineet, jokainen kentällä oleva
// ansaitsee renkaansa arvon ja lähtee pois.
import { errorOf } from "./saannot.js";
import { handOf } from "./heitto.js";
import { hard } from "./asetukset.js";

const PI = Math.PI;
export const R = 9.6, RINGS = [{ r: 2.7, pay: 5 }, { r: 6, pay: 3 }, { r: R, pay: 1 }], ROUNDS = 5, START = 10, ZONE = "back";   // ZONE: vihreän koko on sama kuin selällään heitossa
// Possut ovat kiekkoja (säde SIZE), jotka liukuvat ja kolahtelevat toisiinsa. HIT: näin lähelle laskeutuva osuu viholliseen, OWN: omaan vain, jos tähtää suoraan siihen.
export const PUSH = 4.5, BOOST = 4, SIZE = 0.75, GAP = 1.55, HIT = 1.35, OWN = 0.6, EDGE = 0.3, TWO = 0.75, STEP = 1 / 120;
const DRAG = 26, SOFT = 0.86, HEAVY = 2;                  // TWO: kahteen yhtä aikaa osuessa työntö jakautuu. HEAVY: lyijyvyön paino
const FIELD = { hw: R, hd: R - 0.9 };                    // heittäjä seisoo lähellä reunaa, jotta possu ei jää nappien taakse
export const far = (a, b) => Math.hypot(b.x - a.x, b.z - a.z), angle = (a, b) => Math.atan2(b.z - a.z, b.x - a.x), payAt = (p) => (p.over ? 0 : RINGS.find((q) => Math.hypot(p.x, p.z) < q.r)?.pay || 0);
export const error = (v, gear) => errorOf(v, ZONE, gear), handAt = (side, aim) => handOf(FIELD, side, aim), heavy = (s) => s.gear.includes("belt");
export const inside = (p, m = 1) => { const d = Math.hypot(p.x, p.z), k = d > R - m ? (R - m) / d : 1; return { x: p.x * k, z: p.z * k }; };

// Liuku: osuman saaneet lähtevät liikkeelle, ja tielle jäävä saa vauhdin juuri kosketuksen hetkellä. go: [{ s, a, dist }]
// Palauttaa siirrot { t, from, to, path, start, v } ja kolahdukset { step, x, z, speed }. path: paikka joka askeleella.
export function slide(S, go) {
  const B = S.map((s) => ({ s, x: s.x, z: s.z, vx: 0, vz: 0, m: heavy(s) ? HEAVY : 1, path: [[s.x, s.z]], start: -1, over: -1 })), log = [];
  for (const { s, a, dist } of go) { const b = B.find((q) => q.s === s), v = Math.sqrt(2 * DRAG * dist * (heavy(s) ? 0.5 : 1)); b.vx = Math.cos(a) * v; b.vz = Math.sin(a) * v; b.start = 0; }
  for (let i = 1; i < 260 && B.some((b) => b.over < 0 && (b.vx || b.vz)); i++) {
    for (const b of B) {
      const v = Math.hypot(b.vx, b.vz); if (b.over >= 0 || !v) { b.path.push([b.x, b.z]); continue; } const k = Math.max(0, v - DRAG * STEP) / v; b.vx *= k; b.vz *= k; b.x += b.vx * STEP; b.z += b.vz * STEP; b.path.push([b.x, b.z]); if (Math.hypot(b.x, b.z) > R - EDGE) b.over = i;
    }
    for (let p = 0; p < B.length; p++) for (let q = p + 1; q < B.length; q++) {
      const a = B[p], b = B[q]; if (a.over >= 0 || b.over >= 0) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01; if (d > 2 * SIZE) continue;
      const nx = dx / d, nz = dz / d, w = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (w <= 0) continue; const j = ((1 + SOFT) * w) / (1 / a.m + 1 / b.m); a.vx -= (j / a.m) * nx; a.vz -= (j / a.m) * nz; b.vx += (j / b.m) * nx; b.vz += (j / b.m) * nz;
      if (w > 1.5) log.push({ step: i, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, speed: w }); for (const c of [a, b]) if (c.start < 0) c.start = i;
    }
  }
  const moves = B.filter((b) => b.start >= 0).map((b) => { const v = Math.hypot(b.vx, b.vz) || 1, over = b.over >= 0; return { t: b.s, from: { x: b.s.x, z: b.s.z }, to: { x: b.x + (over ? (b.vx / v) * 1.6 : 0), z: b.z + (over ? (b.vz / v) * 1.6 : 0), over }, path: b.path, start: b.start, end: over ? b.over : b.path.length - 1, vx: b.vx, vz: b.vz }; });
  return { moves, log };
}
// Lähin kohta, johon possu mahtuu muiden viereen
function beside(p, others) { let q = { ...p }; for (let i = 0; i < 12; i++) { let ok = true; for (const s of others) { const d = far(s, q); if (d >= GAP - 0.01) continue; ok = false; const a = d < 0.05 ? PI / 2 : angle(s, q); q = { x: s.x + Math.cos(a) * GAP, z: s.z + Math.sin(a) * GAP }; } q = inside(q, 0.8); if (ok) break; } return q; }

// Koko heiton seuraus. Possu laskeutuu siihen, mihin osoitetaan, ja työntää poispäin kaikki, joihin se osuu.
// e: errorOf-virhe. to: mihin heitetty possu jää, moves: muiden siirrot, hits: osuman saaneet
const NONE = { off: 0, len: 0, dir: 0 };
export function foresee(S, me, goal, e = NONE) {
  const hand = handAt(me.side, goal), D = angle(hand, goal), dx = Math.cos(D), dz = Math.sin(D), at = { x: goal.x + dx * e.len - dz * e.dir, z: goal.z + dz * e.len + dx * e.dir };
  const hits = S.filter((s) => far(s, at) < (s.side === me.side ? OWN : HIT)), out = { hand, at, D, hits, moves: [], log: [], to: null };
  if (hits.length) { const dist = (PUSH + (me.gear.includes("motor") ? BOOST : 0)) * (hits.length > 1 ? TWO : 1); Object.assign(out, slide(S, hits.map((s) => ({ s, dist, a: far(s, at) < 0.25 ? D : angle(at, s) })))); out.to = beside(inside(at, 0.8), after(S, out)); }
  else if (Math.hypot(at.x, at.z) > R - EDGE) out.to = { x: at.x + dx * 1.4, z: at.z + dz * 1.4, over: true };
  else out.to = out.at = beside(at, S);
  return out;
}
// Kenttä heiton jälkeen
export const after = (S, out, me = null) => { const L = S.map((s) => { const m = out.moves.find((q) => q.t === s); return m ? { ...s, ...m.to } : s; }).filter((s) => !s.over); if (me && out.to && !out.to.over) L.push({ ...me, x: out.to.x, z: out.to.z }); return L; };
// Kierroksen vuorot: aloittaja heittää myös viimeisenä. Näin kummankin possuihin ehditään vastata yhtä monta kertaa ennen palkanmaksua.
export const ORDER = [0, 1, 1, 0];

// ---- Claude ----
// good: kuinka usein Claude osuu vihreälle, miss: kuinka kauas vihreästä huti enintään jää, whim: arvonnan osuus valinnassa
export const LEVELS = { normal: { good: 0.45, miss: 0.28, whim: 2 }, hard: { good: 0.62, miss: 0.2, whim: 0.9 } };
const SKILL = LEVELS[hard.on ? "hard" : "normal"];
const lead = (S, side) => S.reduce((n, s) => n + (s.side === side ? 1 : -0.9) * payAt(s), 0);
// Paras teko possuista free (vielä toimimattomat). S: kaikki kentällä olevat. Palauttaa { me, goal }
export function think(S, free, zone, rnd = Math.random) {
  const out = [];
  for (const me of free) {
    const errs = [zone + 0.05, zone + 0.14].flatMap((v) => [error(v, me.gear), error(-v, me.gear)]), put = (goal) => { const v = (e) => lead(after(S, foresee(S, me, goal, e), me), me.side); out.push({ me, goal, v: SKILL.good * v(NONE) + ((1 - SKILL.good) * errs.reduce((n, e) => n + v(e), 0)) / errs.length + rnd() * SKILL.whim }); };
    const foes = S.filter((s) => s.side !== me.side);
    for (let i = 0; i < 10; i++) { const a = rnd() * 2 * PI, d = i < 5 ? rnd() * 2 : rnd() * 5, p = { x: Math.cos(a) * d, z: Math.sin(a) * d }; if (S.every((s) => far(s, p) > GAP)) put(p); }
    for (const t of S) for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * PI, d = t.side === me.side ? 0.45 : 0.95; put(inside({ x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d }, 0.6)); }
    if (foes.length > 1 && far(foes[0], foes[1]) < 2 * HIT) put({ x: (foes[0].x + foes[1].x) / 2, z: (foes[0].z + foes[1].z) / 2 });
  }
  return out.sort((a, b) => b.v - a.v)[0] || null;
}
export const miss = (zone, rnd = Math.random) => { const s = rnd() < 0.5 ? -1 : 1; return rnd() < SKILL.good ? s * rnd() * zone * 0.9 : s * (zone + 0.02 + rnd() * (SKILL.miss - 0.02)); };
