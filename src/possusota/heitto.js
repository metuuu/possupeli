// Taistelun heitto: tähdätty kaari, ajoituspalkit ja possun putoaminen areenalle. Vain laskenta, toimii myös Nodessa.
// Lento seuraa katkoviivaa tarkasti: onnella ei ole osuutta hyvään heittoon. Vihreästä ohi menee aina selvästi: pituus ja suunta
// vievät possun ainakin mittansa verran sivuun, kierre kääntää sen ja voi kaataa väärään asentoon.
import * as CANNON from "../vendor/cannon-es.js";
import { createWorld, G, DT, PIG } from "../js/physics.js";
import { inArena, hits } from "./areenat.js";
import { boxesOf } from "./muodot.js";

const PI = Math.PI, C3 = (x = 0, y = 0, z = 0) => new CANNON.Vec3(x, y, z), UP = C3(0, 1, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// up: mikä possun suunta osoittaa ylös, y: keskipisteen korkeus levossa, zone: vihreän alueen puolikas kierteen palkista (−1…1)
export const STYLES = {
  side: { name: "Kyljellään", up: [0, 0, 1], y: 0.68, zone: 0.18, slot: 0 },
  back: { name: "Selällään", up: [0, -1, 0], y: 0.66, zone: 0.15, slot: 1 },
  stand: { name: "Jaloillaan", up: [0, 1, 0], y: 0.87, zone: 0.12, slot: 2 },
  nose: { name: "Kärsällään", up: [-0.56, 0.83, 0], y: 0.95, zone: 0.09, slot: 3 },
};
// Pituuden ja suunnan vihreä alue ja se, montako mittaa possu lentää ohi: vihreällä enintään near, palkin päässä lähes far.
// Vihreän reunalta virhe kasvaa ilman hyppyä (steep = mittaa palkin yksikköä kohti). Pallo on nopea: jyrkempi näyttäisi taas hypyltä.
export const GOOD = 0.085, OFF = { near: 0.3, far: 8, steep: 14 };
export const SPEED = 1;                                  // pallon hitaus palkissa, suurempi on hitaampi
export const offOf = (v, zone = GOOD) => { const a = Math.abs(v), r = OFF.far - OFF.near; return Math.sign(v) * (a <= zone ? (a / zone) * OFF.near : OFF.near + r * Math.tanh((OFF.steep * (a - zone)) / r)); };

// Asento levossa. Kärsällään = nojaa eteen kärsän ja etujalkojen varassa (taistelun poseOf laskee tämän vielä seisomiseksi).
export function poseOf(q) {
  const u = new CANNON.Quaternion(q.x, q.y, q.z, q.w).conjugate().vmult(UP);
  if (Math.abs(u.z) > 0.6) return "side"; if (u.y < -0.6) return "back"; if (u.x < -0.35) return "nose"; return u.y > 0.6 ? "stand" : "lean";
}
export function poseQuat(style, yaw) {
  const q = new CANNON.Quaternion().setFromAxisAngle(UP, yaw), u = STYLES[style].up, p = new CANNON.Quaternion();
  if (style === "back") p.setFromAxisAngle(C3(1, 0, 0), PI); else if (style === "side") p.setFromAxisAngle(C3(1, 0, 0), -PI / 2);
  else if (style === "nose") p.setFromAxisAngle(C3(0, 0, 1), -Math.atan2(-u[0], u[1]));
  return q.mult(p);
}
// Heittäjän käsi on kentän ulkopuolella omalla laidalla ja siirtyy tähtäyksen mukana sivusuunnassa
export const HAND_Y = 1.3; // matalalla, jotta possu ei peitä kenttää
export const handOf = (A, side, aim) => ({ x: clamp(aim.x * 0.45, -A.hw * 0.5, A.hw * 0.5), y: HAND_Y, z: (side === "me" ? 1 : -1) * (A.hd + 2.2) });

// Lautasen reuna on loiva kaukalo, muuten maasto on kentän oma
const plate = (r) => (r < 1.9 ? 0.03 : r < 3 ? 0.03 + 0.4 * ((r - 1.9) / 1.1) ** 1.4 : r < 3.5 ? 0.43 * (1 - (r - 3) / 0.5) : 0);
export const ground = (A, x, z) => A.h(x, z) + (A.id === "aamiainen" ? plate(Math.hypot(x, z)) : 0);

// Esineet eivät pysäytä heittoa: kaari nousee matkalla olevien yli. Vain korkeimpien taakse ei yllä, ja sen tähtäys näyttää punaisella.
const HIGH = 1.75, FROM = 0.25, LOW = 0.45;            // matalampi esine (lautanen) on maastoa
// pisin lentoaika ja kohta, josta alkaen esineet otetaan huomioon
function over(A, hand, x, y, z, T) {
  for (const o of A.items || []) {
    if (!(o.h > LOW) || hits(o, x, z, 0.35)) continue; const low = (o.y || 0) + (o.lift || 0) - 0.5, top = (o.y || 0) + o.h + 0.6;
    for (let k = FROM; k < 0.97; k += 0.03) {
      if (!hits(o, hand.x + (x - hand.x) * k, hand.z + (z - hand.z) * k, 0.75)) continue; const base = hand.y + (y - hand.y) * k, half = (G / 2) * k * (1 - k), now = base + half * T * T;
      if (now < top && now > low) T = Math.min(HIGH, Math.max(T, Math.sqrt((top - base) / half)));
    }
  }
  return T;
}
// Lentorata: len ja dir ovat palkkien lukemat (−1…1, 0 = täydellinen)
export function flight(A, hand, aim, style, len = 0, dir = 0) {
  const dx = aim.x - hand.x, dz = aim.z - hand.z, d0 = Math.hypot(dx, dz), l = Math.max(2, d0 + offOf(len)), s = offOf(dir) * (hand.z > 0 ? 1 : -1), d = Math.hypot(l, s);
  const x = hand.x + (dx * l - dz * s) / d0, z = hand.z + (dz * l + dx * s) / d0, y = (inArena(A, x, z) ? ground(A, x, z) : 0) + STYLES[style].y, T = over(A, hand, x, y, z, 0.8 + 0.022 * d);
  return { T, x, y, z, v: C3((x - hand.x) / T, (y - hand.y) / T + (G * (T + DT)) / 2, (z - hand.z) / T), out: !inArena(A, x, z) };
}
// Rakettimoottorin rata pisteestä a pisteeseen b: ensin jyrkästi ylös kaiken yläpuolelle, sitten suoraan kohteeseen. Suoja kohteen edessä
// jyrkentää syöksyä, joten mikään esine ei ole tiellä. Palauttaa n + 1 pistettä tasaisin välein.
const TOP = 7.5, CLIMB = 3, DIVE = [0.35, 6], BEND = 2;    // lentokorkeus (reilusti kaiken yli), nousun pituus maata pitkin, syöksyn loivin ja jyrkin kulma ja mutkan pituus
export function rocket(A, a, b, n = 48) {
  const L = Math.hypot(b.x - a.x, b.z - a.z) || 0.01, up = Math.min(CLIMB, L * 0.4), top = Math.max(TOP, b.y + 1.5), at = (d, y) => [a.x + ((b.x - a.x) * d) / L, y, a.z + ((b.z - a.z) * d) / L]; let m = DIVE[0];
  for (const o of A.items) { if (!(o.h > LOW) || hits(o, b.x, b.z, 0.35)) continue; for (let d = 0.2; d < L - up; d += 0.2) { const [x, , z] = at(L - d, 0); if (hits(o, x, z, 0.6)) { m = Math.max(m, ((o.y || 0) + o.h + 0.55 - b.y) / d); break; } } }
  const dive = Math.min(L - up, (top - b.y) / Math.min(DIVE[1], m)), P = [[0, a.y], [up, top], [L - dive, top], [L, b.y]].filter(([d], i, p) => i !== 2 || d - p[1][0] > 0.05), out = [P[0]], len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]), mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  for (let i = 1; i < P.length - 1; i++) { const r = Math.min(BEND, len(P[i - 1], P[i]) / 2, len(P[i], P[i + 1]) / 2), p = mix(P[i], P[i - 1], r / len(P[i - 1], P[i])), q = mix(P[i], P[i + 1], r / len(P[i], P[i + 1])); for (let k = 0; k <= 8; k++) out.push(mix(mix(p, P[i], k / 8), mix(P[i], q, k / 8), k / 8)); }
  out.push(P[P.length - 1]); const sum = [0]; for (let i = 1; i < out.length; i++) sum.push(sum[i - 1] + len(out[i - 1], out[i])); const all = sum[sum.length - 1]; let j = 1;
  return { length: all, p: Array.from({ length: n + 1 }, (_, i) => { const s = (all * i) / n; while (j < out.length - 1 && sum[j] < s) j++; return at(...mix(out[j - 1], out[j], Math.min(1, (s - sum[j - 1]) / (sum[j] - sum[j - 1] || 1)))); }) };
}
// Kaaren pisteet katkoviivaa varten. Loppuu esineeseen, jos sellainen on tiellä.
export function arc(A, hand, f, n = 60) {
  const p = []; let hit = null;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * f.T, x = hand.x + f.v.x * t, z = hand.z + f.v.z * t, y = hand.y + f.v.y * t - (G * t * (t + DT)) / 2; p.push([x, y, z]);
    if (i > n * FROM) hit = A.items.find((o) => o.h > LOW && y - 0.45 < (o.y || 0) + o.h && y + 0.4 > (o.y || 0) + (o.lift || 0) && hits(o, x, z, 0.35)); if (hit) break;
  }
  // tight: laskeutumiskohdassa possun kyljet osuvat esineeseen
  const tight = !hit && !f.out && A.items.find((o) => o.h > LOW && f.y < (o.y || 0) + o.h && f.y > (o.y || 0) + (o.lift || 0) - 0.5 && hits(o, f.x, f.z, 1.15));
  return { p, hit, tight };
}
// Kuinka paljon kierrettä: 0 vihreän sisällä, siitä ulospäin nopeasti mutta tasaisesti kohti yhtä.
// Kierre myös kääntää possua lennossa: yawOf kertoo paljonko, pallon puoli kertoo suunnan.
export const yawOf = (v, zone) => { const m = missOf(v, zone); return Math.sign(v) * 1.85 * m; };
export const missOf = (v, zone) => 1 - Math.exp(-4 * Math.max(0, Math.abs(v) - zone));

// Pallon liikekuviot. Jokainen on aina samanlainen, joten sen voi oppia; vuorossa on aina eri kuvio kuin viimeksi.
// Askel: [kesto sekunteina, minne (−1…1), kiihtyvyys]. Kierros alkaa ja päättyy alareunaan (−1).
const lin = (x) => x, fast = (x) => x ** 2.2, brake = (x) => 1 - (1 - x) ** 2.2, soft = (x) => (1 - Math.cos(PI * x)) / 2;
const both = (steps) => [...steps, ...steps.map(([t, v, e]) => [t, -v, e])];
export const PATTERNS = [
  { id: "kiihtyvä", steps: both([[0.95, 1, fast]]) },
  { id: "nykäys", steps: both([[0.32, -0.5, soft], [0.28, -0.5, lin], [0.3, 0.5, lin], [0.28, 0.5, lin], [0.32, 1, soft]]) },
  { id: "heiluri", steps: both([[1.05, 1, soft]]) },
  { id: "harhautus", steps: both([[0.4, -0.25, brake], [0.32, -0.75, soft], [0.55, 1, lin], [0.12, 1, lin]]) },
  { id: "jarrutus", steps: both([[0.95, 1, brake]]) },
  { id: "portaat", steps: [...[-0.6, -0.2, 0.2, 0.6, 1].flatMap((v) => [[0.09, v, soft], [0.13, v, lin]]), ...[0.5, 0, -0.5, -1].flatMap((v) => [[0.09, v, soft], [0.12, v, lin]])] },
  { id: "hidas ja nopea", steps: [[1.0, 1, lin], [0.1, 1, lin], [0.48, -1, lin], [0.1, -1, lin]] },
].map((p) => ({ ...p, T: p.steps.reduce((n, [t]) => n + t, 0) }));
// Pallon paikka hetkellä sec. Jokainen kierros on edellistä nopeampi, joten odottaminen ei auta. slow > 1 hidastaa kaikkea.
export const HURRY = 0.9, FASTEST = 0.65;
export function ballAt(p, sec, slow = 1) {
  let t = Math.max(0, sec) / slow, k = 1; while (t >= p.T * k) { t -= p.T * k; k = Math.max(FASTEST, k * HURRY); }
  t /= k; let v = -1; for (const [d, to, ease] of p.steps) { if (t < d) return v + (to - v) * ease(t / d); t -= d; v = to; } return v;
}
// Hetket, jolloin pallo on kohdassa v (Clauden heittoon ja testeihin)
export function whenAt(p, v, slow = 1, max = 4) { const out = []; let a = ballAt(p, 0, slow) - v; for (let t = 0.005; t < max; t += 0.005) { const b = ballAt(p, t, slow) - v; if (a * b < 0 || (b === 0 && a !== 0)) out.push(t); a = b; } return out; }

export const STOMP_R = 3;
export function createSim(A, count = 4) {
  const W = createWorld(), { w, ground: g0, wall } = W, table = g0.material, mp = W.pigs[0].material; w.removeBody(g0); w.removeBody(wall);
  const bodies = [...W.pigs]; while (bodies.length < count) bodies.push(...createWorld().pigs);
  // Esineiden pinta on liukas, jotta possu valuu niiden päältä maahan. Heinä ei kimmota.
  const soft = new CANNON.Material("soft"), slick = new CANNON.Material("slick"); w.addContactMaterial(new CANNON.ContactMaterial(soft, mp, { friction: 0.2, restitution: 0 })); w.addContactMaterial(new CANNON.ContactMaterial(slick, mp, { friction: 0.1, restitution: 0.15 }));
  const still = (shape, x, y, z, q, m = table, tag, group = THING) => { const b = new CANNON.Body({ mass: 0, material: m, collisionFilterGroup: group, collisionFilterMask: 1 }); b.addShape(shape); b.position.set(x, y, z); if (q) b.quaternion.copy(q); b.tag = tag; w.addBody(b); return b; };
  const FLOOR = 2, THING = 8, ALL = 1 | FLOOR | 4 | THING; // törmäysryhmät: possut, kiinteä lattia, maaston tasot ja esineet
  const Box = (x, y, z) => new CANNON.Box(C3(x / 2, y / 2, z / 2)), yawQ = (a) => new CANNON.Quaternion().setFromAxisAngle(UP, a);
  // Maa: jokaisella possulla on oma taso, joka seuraa maaston kaltevuutta sen alla
  const planes = bodies.map((b, i) => {
    b.material = mp; b.collisionFilterGroup = 1 | (16 << i); b.collisionFilterMask = ALL; if (b.world) w.removeBody(b);
    const p = new CANNON.Body({ mass: 0, material: table, collisionFilterGroup: 4, collisionFilterMask: 16 << i }); p.addShape(new CANNON.Plane()); w.addBody(p); return p;
  });
  const flat = new CANNON.Quaternion().setFromAxisAngle(C3(1, 0, 0), -PI / 2), n = C3(), Z = C3(0, 0, 1);
  if (A.hole) { const [a, b] = A.hole, s = (x0, x1, z0, z1) => still(Box(x1 - x0, 2, z1 - z0), (x0 + x1) / 2, -1, (z0 + z1) / 2, null, table, undefined, FLOOR); s(-A.hw, -a, -A.hd, A.hd); s(a, A.hw, -A.hd, A.hd); s(-a, a, b, A.hd); s(-a, a, -A.hd, -b); }
  const bodyOf = new Map();
  for (const o of A.items) {
    if (o.key === "plank") { still(Box(o.w, 0.1, o.d), o.x, 0.05, o.z, null, table, undefined, FLOOR); continue; }
    if (o.key === "toast") {                             // alempi siivu ja sen reunaan nojaava ramppi
      const q = yawQ(o.rot), at = (z, y) => { const v = q.vmult(C3(0, y, z)); return [o.x + v.x, v.y, o.z + v.z]; }, L = 1.225, tilt = q.mult(new CANNON.Quaternion().setFromAxisAngle(C3(1, 0, 0), 0.25));
      still(Box(2.5, 0.36, 2.45), ...at(-0.72, 0.18), q, slick); still(Box(2.5, 0.36, 2.45), ...at(1.91 - L * Math.cos(0.25) + 0.045, L * Math.sin(0.25) + 0.175), tilt, slick); continue;
    }
    if (!(o.h > 0.3) || o.key === "plate") continue;
    const parts = o.key !== "crane" && !o.r && boxesOf(o); if (parts) { const b = new CANNON.Body({ mass: 0, material: o.key === "hay" ? soft : slick, collisionFilterGroup: THING, collisionFilterMask: 1 }); for (const p of parts) b.addShape(Box(p.w, p.h, p.d), C3(p.x, p.h / 2, p.z)); b.position.set(o.x, o.y || 0, o.z); b.quaternion.copy(yawQ(o.rot)); b.tag = o.key; w.addBody(b); bodyOf.set(o, b); continue; }
    const s = o.key === "butter" ? { ...o, w: 2.1, d: 1.05, h: 0.96 } : o, lift = s.lift || 0, y = (s.y || 0) + (s.h + lift) / 2, h = s.h - lift;
    bodyOf.set(o, still(s.r ? new CANNON.Cylinder(s.r, s.r, h, 14) : Box(s.w, h, s.d), s.x, y, s.z, yawQ(s.rot), o.key === "hay" ? soft : slick, o.key));
  }
  for (const [x0, z0, x1, z1] of A.rails || []) still(Box(Math.hypot(x1 - x0, z1 - z0) + 0.1, 0.95, 0.16), (x0 + x1) / 2, 0.475, (z0 + z1) / 2, yawQ(-Math.atan2(z1 - z0, x1 - x0)), table, "rail", FLOOR);
  const sticky = A.items.filter((o) => o.key === "mud" || o.key === "jam");
  // Lähin paikka, jossa possu mahtuu maahan: ei esineen eikä toisen possun päällä. dx, dz: suunta, johon se on jo menossa.
  const things = A.items.filter((o) => o.h > LOW && o.key !== "plate");
  function floorNear(x, z, dx, dz, others, safe = false) {
    let best = null; for (let r = 0; r < 7 && !(best && r > best.r + 1.2); r += 0.4) for (let k = 0; k < 20; k++) { const a = (k / 20) * 2 * PI, c = Math.cos(a), s = Math.sin(a), X = x + c * r, Z = z + s * r; if (things.some((o) => hits(o, X, Z, 0.95)) || others.some((b) => Math.hypot(b.position.x - X, b.position.z - Z) < 1.7) || (safe && !inArena(A, X, Z, 1.05))) continue; const v = r - 0.25 * (c * dx + s * dz); if (!best || v < best.v) best = { v, r, x: X, z: Z }; }
    return best;
  }
  let log = [], step = 0, on = [];
  for (const b of bodies) b.addEventListener("collide", (e) => { const a = on.indexOf(b); if (a < 0) return; const o = on.indexOf(e.body), speed = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (speed > 1.2 && (o < 0 || a < o)) log.push({ step, speed, a, b: o, tag: e.body.tag }); });

  // springs: jousisorkkien paineaalto heittää lähellä olevat viholliset (foes, paikat listassa) ilmaan.
  // list: possut kentällä (position, quaternion), k: heitettävä. opt: { hand, aim, style, yaw, len, dir, spin }. spin 0…1 = kuinka paha kierre
  // fixed: muut possut pysyvät paikallaan osuttaessakin.
  // launch: valmis lentorata (toss) aim-kohdan sijaan. start, turn: lähtöasento ja pyöriminen, jos muu kuin tyylin mukainen. roll: vapaa kieriminen kosketuksesta, asentoa ei pidetä.
  function run(list, k, { hand, aim, style, yaw, len = 0, dir = 0, spin = 0, springs = false, foes = [], start = null, turn = null, roll = null, fixed = false, launch = null }) {
    for (const [o, b] of bodyOf) if (o.key === "crane") { b.position.x = o.x; b.position.z = o.z; b.quaternion.copy(yawQ(o.rot)); b.aabbNeedsUpdate = true; }
    on = list.map((_, i) => bodies[i]);
    bodies.forEach((b, i) => {
      if (b.world) w.removeBody(b); if (i >= list.length) return;
      b.velocity.setZero(); b.angularVelocity.setZero(); b.force.setZero(); b.torque.setZero(); b.linearDamping = PIG.ld2; b.angularDamping = PIG.ad2;
      b.type = i === k ? CANNON.Body.DYNAMIC : CANNON.Body.KINEMATIC;   // muut seisovat paikallaan, kunnes niihin osutaan; muuten ne valuisivat rinteestä
      if (i !== k) { b.position.copy(list[i].position); b.quaternion.copy(list[i].quaternion); } b.aabbNeedsUpdate = true; w.addBody(b);
    });
    const p = bodies[k], f = launch || flight(A, hand, aim, style, len, dir), clear = !arc(A, hand, f).hit, want = C3(...STYLES[style].up).unit(), u = C3(), t = C3();
    on.forEach((b) => (b.collisionFilterMask = ALL)); p.collisionFilterMask = ALL & ~THING;   // vapaaksi näytetyllä reitillä mikään esine ei voi pysäyttää lentoa
    p.position.set(hand.x, hand.y, hand.z); p.quaternion.copy(poseQuat(style, yaw)); p.velocity.copy(f.v); p.linearDamping = 0; p.angularDamping = 0;
    const ax = C3(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).unit(), om = 1.6 * spin + 11 * spin * spin; p.angularVelocity.set(ax.x * om, ax.y * om, ax.z * om); if (start) p.quaternion.set(start.x, start.y, start.z, start.w); if (turn) p.angularVelocity.set(turn.x, turn.y, turn.z);
    const hold = roll || turn ? 0 : (1 - spin) ** 3, frames = []; log = []; let calm = 0, touch = -1, stuck = false, stomp = null; const perch = on.map(() => ({ up: false, n: 0, goal: null, wait: 0, tries: 0, sum: 0, hop: null, fall: false })), solid = (b) => b.collisionFilterGroup === THING || b.tag === "rail" || on.includes(b);
    for (step = 0; step < 120 * 7 && calm < 40; step++) {
      on.forEach((b, i) => {
        const { x, y, z } = b.position, pl = planes[i], here = !A.hole && inArena(A, x, z) && y > ground(A, x, z) - 0.6;
        if (here) { const e = 0.3, h = ground(A, x, z); n.set(ground(A, x - e, z) - ground(A, x + e, z), 2 * e, ground(A, x, z - e) - ground(A, x, z + e)); n.normalize(); pl.position.set(x, h, z); if (n.y > 0.9999) pl.quaternion.copy(flat); else pl.quaternion.setFromVectors(Z, n); } else { pl.position.set(0, -60, 0); pl.quaternion.copy(flat); }
        pl.aabbNeedsUpdate = true;
        if (i === k && touch < 0) return;
        const slow = y > -0.9 && b.velocity.length() < 1.4 && b.angularVelocity.length() < 4.5; b.linearDamping = slow ? PIG.ld2 : PIG.ld; b.angularDamping = slow ? PIG.ad2 : PIG.ad;
      });
      if (touch >= 0 && step - touch < 400 && hold > 0.01 && !perch[k].fall) {   // hyvä heitto: possu pitää valitun asennon laskeutuessaan
        p.quaternion.vmult(want, u); u.cross(UP, t); const s = 60 * hold * DT; p.angularVelocity.x += t.x * s; p.angularVelocity.y *= 1 - 3 * hold * DT; p.angularVelocity.z += t.z * s; p.angularVelocity.scale(1 - 5 * hold * DT, p.angularVelocity);
        if (step - touch < 60) p.velocity.y = Math.min(p.velocity.y, 1.2 + 20 * (1 - hold));   // eikä ponnahda jyrkästä seinämästä
        p.velocity.x *= 1 - 9 * hold * DT; p.velocity.z *= 1 - 9 * hold * DT;   // eikä liu'u kumpua alas. Mikään ei vedä possua takaisin tähdättyyn kohtaan.
      }
      if (touch >= 0 || (!clear && step > f.T * 120 * FROM)) p.collisionFilterMask = ALL;
      // Possu ei jää minkään päälle eikä nojaamaan. Esineen päältä se valuu kohti lähintä vapaata maata, ja esinettä vasten jäänyt saa tönäisyn irti. Loput hoitaa painovoima.
      if (touch >= 0 && step % 3 === 0) on.forEach((b, i) => {
        const q = perch[i], { x, z } = b.position; q.up = false; if (b.type !== CANNON.Body.DYNAMIC || b.position.y < -0.5) return; const hold = w.contacts.find((c) => (c.bi === b && solid(c.bj)) || (c.bj === b && solid(c.bi))); if (q.hop) return; if (!hold) { q.n = 0; q.goal = null; return; }
        b.updateAABB(); const land = inArena(A, x, z), g = land ? ground(A, x, z) : 0, pose = poseOf(b.quaternion), high = b.aabb.lowerBound.y > g + 0.13; if (!high && land && STYLES[pose] && pose !== "nose" && b.position.y - g < STYLES[pose].y + 0.14) return; q.up = q.fall = true; q.n += 1; q.since ||= step;   // fall: asentoa ei enää pidetä, possu putoaa vapaasti
        if (++q.sum > 42 || step - q.since > 170) {                               // ahdas väli: ei päässyt irti reilussa sekunnissa, joten se ponnistaa itse vapaaseen paikkaan
          const to = floorNear(x, z, 0, 0, on.filter((o) => o !== b), true); if (to) { const e = b.quaternion.vmult(C3(1, 0, 0)), end = STYLES[pose] && pose !== "nose" ? pose : "side"; q.hop = { t: 0, a: b.position.clone(), b: C3(to.x, ground(A, to.x, to.z) + STYLES[end].y, to.z), q0: b.quaternion.clone(), q1: poseQuat(end, Math.atan2(-e.z, e.x)) }; b.type = CANNON.Body.KINEMATIC; b.velocity.setZero(); b.angularVelocity.setZero(); return; }
        }
        if (high) {
          q.goal ||= floorNear(x, z, b.velocity.x, b.velocity.z, on.filter((o) => o !== b)); if (!q.goal || q.n < 4) return; const dx = q.goal.x - x, dz = q.goal.z - z, d = Math.hypot(dx, dz) || 1, c = dx / d, k = dz / d, t = 3 * DT, a = Math.min(24, 8 + q.n * 0.2);
          if (b.velocity.x * c + b.velocity.z * k < 3.6) { b.velocity.x += c * a * t; b.velocity.z += k * a * t; } if (b.angularVelocity.x * k - b.angularVelocity.z * c < 4) { b.angularVelocity.x += k * 16 * t; b.angularVelocity.z -= c * 16 * t; } if (q.n % 45 === 44) { b.velocity.y += 3; q.goal = null; }
        } else if (b.velocity.length() < 1 && step > q.wait) {
          const m = hold.bj === b ? 1 : -1; let c = hold.ni.x * m, k = hold.ni.z * m; const l = Math.hypot(c, k); if (l > 0.2) { c /= l; k /= l; } else { const a = Math.random() * 2 * PI; c = Math.cos(a); k = Math.sin(a); } const f = 1.8 + 0.5 * q.tries++; b.velocity.x += c * f; b.velocity.z += k * f; b.velocity.y += 1 + 0.3 * q.tries; b.angularVelocity.x += k * 2.5; b.angularVelocity.z -= c * 2.5; q.wait = step + 50;
        }
      });
      on.forEach((b, i) => { const h = perch[i].hop; if (!h && perch[i].fall && !perch[i].up && b.position.y > -0.5 && b.velocity.length() < 0.9 && b.angularVelocity.length() < 1.6) { b.velocity.scale(0.95, b.velocity); b.angularVelocity.scale(0.95, b.angularVelocity); } if (!h || h.t >= 1) return; h.t = Math.min(1, h.t + DT / 0.5); const k = h.t; b.position.set(h.a.x + (h.b.x - h.a.x) * k, h.a.y + (h.b.y - h.a.y) * k + 5 * k * (1 - k), h.a.z + (h.b.z - h.a.z) * k); h.q0.slerp(h.q1, k * k * (3 - 2 * k), b.quaternion); if (k >= 1) { perch[i].up = false; log.push({ step, speed: 5, a: i, b: -1 }); } else perch[i].up = true; });
      // Pyllähtävä possu ei jää sekunniksi keikkumaan kärsänsä tai kylkensä varaan: hidas kaatuminen saa vauhtia siihen suuntaan, johon se on jo menossa
      if (touch >= 0 && step - touch > 30 && step - touch < 400) for (const b of on) {
        const o = b.angularVelocity.length(); if (b.type !== CANNON.Body.DYNAMIC || o < 0.05 || o > 2.5 || Math.abs(b.velocity.y) > 1.5 || !inArena(A, b.position.x, b.position.z)) continue; const pose = poseOf(b.quaternion);
        if (b === p && hold > 0.01 && !perch[k].fall) continue; if (!STYLES[pose] || pose === "nose" || Math.abs(b.position.y - ground(A, b.position.x, b.position.z) - STYLES[pose].y) > 0.12) b.angularVelocity.scale(1 + (9 * DT) / o, b.angularVelocity);
      }
      const v0 = C3(p.velocity.x, p.velocity.y, p.velocity.z), seen = log.length; w.step(DT);
      for (const h of fixed ? [] : log.slice(seen)) if (h.b >= 0) for (const i of [h.a, h.b]) if (i !== k && on[i].type !== CANNON.Body.DYNAMIC) { on[i].type = CANNON.Body.DYNAMIC; on[i].velocity.set(v0.x * 0.4, 1.5, v0.z * 0.4); }
      const mine = log.find((h) => (h.a === k || h.b === k) && (!launch || h.step > 20));   // törmäyksestä irtoava possu voi vielä hipoa maata lähtiessään
      if (touch < 0 && (!launch || step > 20) && (mine || p.position.y < 0.3)) { touch = step; const g = 0.1 + 0.5 * spin; p.velocity.x *= g; p.velocity.z *= g; p.angularVelocity.scale(0.25 + 0.75 * spin, p.angularVelocity); if (p.velocity.y > 0) p.velocity.y *= 0.4 + 0.6 * spin; if (roll) { p.angularVelocity.set(roll.x, roll.y, roll.z); p.velocity.y = Math.max(p.velocity.y, 2.6); }
        if (springs && inArena(A, p.position.x, p.position.z)) {
          stomp = { step, x: p.position.x, z: p.position.z, hit: [] };
          for (const i of foes) { const b = bodies[i], dx = b.position.x - stomp.x, dz = b.position.z - stomp.z, d = Math.hypot(dx, dz) || 1, m = list[i].heavy ? 0.5 : 1; if (d > STOMP_R || Math.abs(b.position.y - p.position.y) > 2) continue; stomp.hit.push(i); b.type = CANNON.Body.DYNAMIC; b.velocity.set((dx / d) * 4.5 * m, 6 * m, (dz / d) * 4.5 * m); b.angularVelocity.set((dz / d) * 7 * m, 0, (-dx / d) * 7 * m); }
        }
      }
      if (touch >= 0 && !stuck) {                          // heinä, muta ja hillo pysäyttävät
        const hay = log.find((h) => h.tag === "hay" && (h.a === k || h.b === k)), wet = p.position.y < 1.1 && sticky.find((o) => hits(o, p.position.x, p.position.z));
        if (hay || wet) { stuck = (hay ? "hay" : wet.key); p.velocity.scale(0.15, p.velocity); p.angularVelocity.scale(0.15, p.angularVelocity); }
      }
      for (const b of on) if (b.position.y < -14) { b.velocity.setZero(); b.angularVelocity.setZero(); b.position.y = -14; }
      const quiet = on.every((b) => b.position.y < -10 || (b.velocity.length() < 0.12 && b.angularVelocity.length() < 0.3)); calm = touch >= 0 && step > touch + 20 && quiet && !perch.some((q) => q.up) ? calm + 1 : 0;
      frames.push(on.flatMap(({ position: a, quaternion: q }) => [a.x, a.y, a.z, q.x, q.y, q.z, q.w]));
    }
    const ends = on.map((b) => ({ x: b.position.x, y: b.position.y, z: b.position.z, pose: poseOf(b.quaternion), fell: b.position.y < -1.6 }));
    return { frames, log, ends, touch, stuck, stomp, perched: perch.some((q) => q.up), hopped: perch.some((q) => q.hop), f, miss: Math.hypot(ends[k].x - aim.x, ends[k].z - aim.z) };
  }
  // Pieni pomppu pisteestä a pisteeseen to: törmäyksestä irtoavan possun lähtö
  function toss(a, to) { const T = 0.7, y = ground(A, to.x, to.z) + 0.7; return { T, x: to.x, y, z: to.z, v: C3((to.x - a.x) / T, (y - a.y) / T + (G * (T + DT)) / 2, (to.z - a.z) / T), out: false }; }
  // Vapaasti kierivän possun on pysähdyttävä kohtaan to omalla vauhdillaan. go(aim, m) ajaa fysiikan, ja tähtäystä siirretään, kunnes
  // possu jää lähelle oikeaa paikkaa (loput hoitaa pace) tasaiselle maalle eikä kärsälleen.
  // Jos bad on yli LOST, sopivaa kierimistä ei löytynyt (reunan tai esteen vieressä), ja possu hyppää kohtaan piirretyssä kaaressa. m vaihtelee kierrettä, kun asento oli väärä.
  function stopAt(to, go) {
    let best = null, x = to.x, z = to.z, m = 1;
    for (let i = 0; i < 6 && !(best?.bad < 1); i++) {
      const r = go({ x, z }, m), e = r.frames[r.frames.length - 1].slice(-7), { pose } = r.ends[r.ends.length - 1], dx = e[0] - to.x, dz = e[2] - to.z, wrong = pose === "nose" || pose === "lean", tilt = wrong ? 9 : 4 * Math.max(0, Math.abs(e[1] - ground(A, e[0], e[2]) - STYLES[pose].y) - 0.13), bad = Math.hypot(dx, dz) + tilt;
      if (!best || bad < best.bad) best = Object.assign(r, { bad }); if (tilt > 0.2) m = 0.55 + Math.random() * 0.9; const k = 0.8 * Math.min(1, 2 / (Math.hypot(dx, dz) || 1)); x -= dx * k; z -= dz * k;
    }
    return best;
  }
  return { run, toss, stopAt };
}
// Kuinka suuri osa laskun jäännösvirheestä on tasoitettu ruudussa i. down: ensimmäinen kosketus maahan. Koko virhe katoaa ilmassa, jolloin
// pomppu on vain hiukan pidempi tai lyhyempi, ja maassa possu liikkuu täsmälleen niin kuin fysiikka sen vie.
export const LOST = 2.5, pace = (i, down) => Math.min(1, i / Math.max(1, down));
