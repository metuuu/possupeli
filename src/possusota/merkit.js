// Merkit kentällä heittoa tähdätessä: lentorata, vahtialueet, laukausten linjat, osuma-alueet ja haamut siitä, mihin possut päätyvät
import * as THREE from "../vendor/three.module.js";
import { makePigMesh } from "../js/pig-model.js";
import { STYLES, poseQuat, rocket } from "./heitto.js";
import { ARMS, SPIN, DEAD } from "./saannot.js";
import * as L from "./lava.js";

const { V, wq, GOLD, RED, gy } = L, PI = Math.PI, DASH = 26, o3 = new THREE.Object3D();
// Alueen reunaviiva: suljettu nauha, joka on joka suuntaan yhtä leveä. R: etäisyys kussakin RIM suunnassa.
const RIM = 360, HALF = 0.045;
function edge(material) { const g = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < RIM; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((RIM + 1) * 6), 3)); g.setIndex(ix); const m = new THREE.Mesh(g, material); m.frustumCulled = false; return m; }
function trace(e, s, R) { const p = e.geometry.attributes.position, at = (i) => { const k = (i + RIM) % RIM, a = (k / RIM) * 2 * PI; return [s.x + Math.cos(a) * R[k], s.z + Math.sin(a) * R[k]]; }; for (let i = 0; i <= RIM; i++) { const [x, z] = at(i), a = at(i - 1), b = at(i + 1), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * HALF, nz = (dx / l) * HALF, y = gy(x, z) + 0.1; p.setXYZ(i * 2, x + nx, y, z + nz); p.setXYZ(i * 2 + 1, x - nx, y, z - nz); } p.needsUpdate = true; }
const smooth = (R) => R.map((r, i) => { let sum = r, n = 1; for (let k = 1; k < 6; k++) { const a = R[(i + k) % RIM], b = R[(i + RIM - k) % RIM]; if (Math.abs(a - r) > 0.45 || Math.abs(b - r) > 0.45) break; sum += a + b; n += 2; } return sum / n; });
// dropAt(D, k): kohta esineen päältä putoavan possun reitillä
export function createMarks(rules, dropAt) {
  // Vahtialue: kaikki, minne vahdissa oleva possu ampuu. Esteet jättävät katveen. Reunaviiva kulkee myös lähimmän kantaman kohdalla.
  function fan(color, op, n = 120) {
    const g = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) { const k = i * 9 + j; ix.push(k, k + 1, k + 9, k + 1, k + 10, k + 9); } g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((n + 1) * 27), 3)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false })), pen = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }), outer = edge(pen), inner = edge(pen); m.add(outer, inner); m.frustumCulled = m.visible = false; L.root.add(m);
    m.tint = (c) => { m.material.color.setHex(c); pen.color.setHex(c); }; m.fade = (o, k) => { m.material.opacity = o; pen.opacity = 0.9 * k; };
    let was = ''; m.lay = (s) => {
      const now = [s.x.toFixed(2), s.z.toFixed(2), s.pose, s.gun, s.gear].join(); m.visible = true; if (now === was) return; was = now;   // sama alue on jo piirretty
      const p = g.attributes.position, r0 = rules.least(s); for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * PI, R = rules.reach(s, a); for (let j = 0; j < 9; j++) { const d = Math.min(R, r0) + (Math.max(0, R - r0) * j) / 8, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; p.setXYZ(i * 9 + j, x, gy(x, z) + 0.07, z); } } p.needsUpdate = true;
      const R = smooth(Array.from({ length: RIM }, (_, i) => clip(s, (i / RIM) * 2 * PI))); trace(outer, s, R); inner.visible = r0 > 0; if (r0) trace(inner, s, R.map((r) => Math.min(r, r0)));
    }; return m;
  }
  // Säännöt mittaavat kantaman neljännesmitan askelin. Kentän laidalla viiva haetaan tarkasti ja muualla porrastus tasoitetaan; katveen jyrkkä reuna säilyy.
  const clip = (s, a) => { const r = rules.reach(s, a), on = (d) => L.on(s.x + Math.cos(a) * (d + 0.2), s.z + Math.sin(a) * (d + 0.2)); if (on(r)) return r; let lo = Math.max(0, r - 1.5), hi = r; for (let k = 0; k < 7; k++) { const q = (lo + hi) / 2; if (on(q)) lo = q; else hi = q; } return lo; };
  const M = (n, f) => Array.from({ length: n }, f), G = (color, op) => { const g = makePigMesh().g, m = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: op }); g.traverse((o) => { if (o.isMesh) { o.material = m; o.castShadow = false; } }); g.visible = false; g.tint = m; L.root.add(g); return g; }, R1 = ARMS.mines.ring + ARMS.mines.near;
  const m = { guards: M(8, () => fan(0xffffff, 0.12)), own: fan(GOLD, 0.16), lines: M(6, () => L.arrow(0.42)), arcs: M(3, () => L.arcLine(16)), cones: M(2, () => L.sector(ARMS.shotguns.r, ARMS.shotguns.half, GOLD, 0.3)), jets: M(2, () => L.sector(ARMS.flamer.r, ARMS.flamer.half, GOLD, 0.3)), rings: M(2, () => L.area(SPIN.r, GOLD, 0.2)), dots: M(4, () => L.area(1.3, GOLD, 0.3)), blasts: M(3, () => L.area(2, GOLD, 0.24)), pushes: M(3, () => L.arrow(0.95)), spots: M(3, () => L.area(1.15, GOLD, 0.34)), field: L.area(R1, GOLD, 0.12), call: fan(GOLD, 0.16), called: L.area(1.15, GOLD, 0.34), seeds: M(ARMS.mines.n, () => L.area(0.32, GOLD, 0.8)), haze: L.cloud(), hop: L.arcLine(16), end: L.area(1.15, 0xffffff, 0.22), ghost: G(0xffd3de, 0.6), shoves: M(3, () => G(0xc9e0ff, 0.55)) };
  const dash = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), DASH); dash.frustumCulled = false; dash.visible = false; L.root.add(dash);
  let hazeAt = null;
  const clear = () => { L.dim(m.own, m.end, ...m.lines, ...m.arcs, ...m.cones, ...m.jets, ...m.rings, ...m.dots, ...m.blasts, ...m.pushes, ...m.spots, dash, m.ghost, ...m.shoves, m.field, m.call, m.called, ...m.seeds, m.hop); hazeAt = null; };
  // Paikallaan olevien possujen vahtialueet, kutsutaan joka kuvassa. Alue ei koskaan liu'u: vanha häipyy ja uusi syttyy, kun possu on taas paikallaan.
  function guards(list, dt) {
    const key = (s) => [s.x.toFixed(1), s.z.toFixed(1), s.pose, s.gun].join(), left = new Map(list.map((s) => [s.u, s]));
    for (const f of m.guards) { const s = left.get(f.u), on = !!s && f.key === key(s); if (on) left.delete(f.u); f.k = Math.max(0, Math.min(1, (f.k || 0) + (on ? dt / 0.2 : -dt / 0.12))); if (!f.k) f.u = null; }
    for (const s of left.values()) { const f = m.guards.find((f) => !f.u); if (!f) break; const c = s.side === "ai" ? RED : GOLD; f.tint(c); Object.assign(f, { u: s.u, key: key(s), k: 0.001, op: s.side === "ai" ? 0.17 : 0.09 }); f.lay(s); }
    for (const f of m.guards) { f.visible = !!f.u; if (f.u) { f.fade(f.op * f.k, f.k); } }
  }
  // Katkoviiva possusta a laskeutumiseen lentoa f pitkin
  function dashes(a, f, hand, till = 1) { const at = (t) => V(hand.x + f.v.x * t, hand.y + f.v.y * t - (L.G * t * (t + 1 / 120)) / 2, hand.z + f.v.z * t), p = (k) => { const q = at(f.T * k); q.x += (a.x - hand.x) * (1 - k); q.y += (a.y - hand.y) * (1 - k); return q; }; for (let i = 0; i < DASH; i++) { const b = p((i / DASH) * till), d = p(((i + 0.55) / DASH) * till).sub(b), n = d.length(); o3.position.copy(b).addScaledVector(d, 0.5); o3.scale.set(1, n, 1); o3.quaternion.setFromUnitVectors(L.UP, d.normalize()); o3.updateMatrix(); dash.setMatrixAt(i, o3.matrix); } dash.instanceMatrix.needsUpdate = true; dash.visible = true; }

  // Rakettimoottorin rata: ylös ja suoraan kohteeseen. r: possu, johon se osuu.
  function straight(a, spec, r) { const { x, z } = r ? r.from : spec, { p } = rocket(L.A, a, V(x, gy(x, z) + (r ? 1 : 0.5), z), DASH * 2); for (let i = 0; i < DASH; i++) { const q = V(...p[i * 2]), d = V(...p[i * 2 + 1]).sub(q), n = d.length(); o3.position.copy(q).addScaledVector(d, 0.5); o3.scale.set(1.3, n, 1.3); o3.quaternion.setFromUnitVectors(L.UP, d.normalize()); o3.updateMatrix(); dash.setMatrixAt(i, o3.matrix); } dash.instanceMatrix.needsUpdate = true; dash.visible = true; }
  const put = (g, x, z, pose, yaw) => { g.position.set(x, gy(x, z) + STYLES[pose].y, z); g.quaternion.copy(wq(poseQuat(pose, yaw))); g.visible = true; }, tint = (side) => (side === "ai" ? GOLD : RED);   // kulta: vihollinen kärsii, punainen: oma
  // Mitä tapahtuma ev tekee. n: montako merkkiä kutakin lajia on jo käytetty.
  function drawEvent(ev, n) {
    if (ev.kind === "burn") return; if (ev.kind === "horn") { const { t } = ev; if (t.hp <= 0 || t.out) return; m.called.at(t.x0, t.z0, GOLD); if (!ev.fires && t.loaded) m.call.lay(t); return; }   // torven kutsuma kaveri: ampuu heti tai palaa vahtiin
    if (ev.kind === "mine") { if (n.dot < 4) m.dots[n.dot++].at(ev.mine.x, ev.mine.z, tint(ev.hits[0].t.side)); return; }
    const c = ev.hits.length && ev.hits.every((h) => h.blocked) ? 0xe9e2e4 : ev.hits.some((h) => h.t.side === "ai") ? GOLD : RED, blast = (x, z, r) => { if (n.blast < 3) { const b = m.blasts[n.blast++]; b.scale.setScalar(r / 2); b.at(x, z, c); } };
    if (ev.kind === "dead") return blast(ev.from.x, ev.from.z, DEAD.r);
    const d = { x: Math.cos(ev.a), z: Math.sin(ev.a) }, a = { x: ev.from.x - d.z * 0.3, z: ev.from.z + d.x * 0.3 }, line = (x0, z0, x1, z1, col = c) => n.line < 6 && m.lines[n.line++].set(x0, z0, x1, z1, col);   // omalla kaistallaan, jotta vastakkaiset laukaukset erottuvat
    if (["line", "beam", "burst", "hook"].includes(ev.kind)) { if (ev.kind !== "burst" || n.burst !== ev.s.u) line(a.x + d.x * 1.2, a.z + d.z * 1.2, a.x + d.x * (ev.d - 0.7), a.z + d.z * (ev.d - 0.7)); if (ev.kind === "burst") n.burst = ev.s.u; }
    if (ev.kind === "hook") { const h = ev.hits[0]; if (h?.pull && n.shove < 3) { const g = m.shoves[n.shove]; g.tint.color.setHex(h.t.side === "ai" ? 0xc9e0ff : 0xffd3de); put(g, h.x, h.z, h.pose, h.t.yaw); m.spots[n.shove++].at(h.x, h.z, c); } }
    if (ev.kind === "pair") for (const [s, dist] of [[1, ev.d], [-1, ev.d2]]) { const h = ev.hits.find((q) => !!q.back === s < 0); line(ev.from.x + s * d.x * 1.2, ev.from.z + s * d.z * 1.2, ev.from.x + s * d.x * (dist - 0.7), ev.from.z + s * d.z * (dist - 0.7), h ? (h.blocked ? 0xe9e2e4 : tint(h.t.side)) : c); }
    if (ev.kind === "bolt") { let p = ev.from; for (const h of ev.hits) { const q = { x: h.t.x0 ?? h.x, z: h.t.z0 ?? h.z }, w = Math.atan2(q.z - p.z, q.x - p.x); line(p.x + Math.cos(w), p.z + Math.sin(w), q.x - Math.cos(w) * 0.6, q.z - Math.sin(w) * 0.6, h.blocked ? 0xe9e2e4 : tint(h.t.side)); p = q; } }
    if ((ev.kind === "cone" && n.cone < 2) || (ev.kind === "fire" && n.jet < 2)) { const f = ev.kind === "cone" ? m.cones[n.cone++] : m.jets[n.jet++]; f.children.forEach((o) => o.material.color.setHex(c)); f.scale.setScalar(ev.r / ARMS[ev.kind === "cone" ? "shotguns" : "flamer"].r); f.at(ev.from.x, ev.from.z, -ev.a); }
    if (ev.kind === "lob" && n.arc < 3) { const q = m.arcs[n.arc++], far = Math.hypot(ev.at.x - ev.from.x, ev.at.z - ev.from.z); q.material.color.setHex(c); q.set(V(a.x, 0.8, a.z), V(ev.at.x - d.z * 0.3, 0.4, ev.at.z + d.x * 0.3), ev.big ? 5 + far * 0.25 : 4); blast(ev.at.x, ev.at.z, ev.blast); }
    if (ev.kind === "spin") { if (n.ring < 2 && (ev.ring.length || !ev.rain.length)) { const g = m.rings[n.ring++]; g.scale.setScalar(ev.r / SPIN.r); g.at(ev.from.x, ev.from.z, c); } ev.rain.forEach((t) => n.dot < 4 && m.dots[n.dot++].at(t.x0 ?? t.x, t.z0 ?? t.z, c)); }
  }
  // Työntö: leveä kaista possusta sinne, mihin se päätyy, ja sen haamu perillä
  function shove(r, n) {
    if (!r || n.shove > 2 || Math.hypot(r.to.x - r.from.x, r.to.z - r.from.z) < 0.3) return; const i = n.shove++, g = m.shoves[i], c = tint(r.t.side); g.tint.color.setHex(r.t.side === "ai" ? 0xc9e0ff : 0xffd3de); put(g, r.to.x, r.to.z, r.t.pose, r.turned ? -r.a : r.t.yaw); if (r.to.over) g.position.y -= 1.2;
    m.pushes[i].set(r.from.x, r.from.z, r.to.x, r.to.z, c); if (!r.to.over) m.spots[i].at(r.to.x, r.to.z, c);
  }
  function draw({ u, spec, out, f, hand }, yaw) {
    clear(); const n = { line: 0, cone: 0, jet: 0, arc: 0, ring: 0, dot: 0, blast: 0, shove: 0 }, D = spec.drop, hop = out.bounce, end = hop || (out.ram ? out.ram.rest : spec), stay = !spec.out && out.u.hp > 0; if (spec.jet) straight(u.at, spec, out.ram); else dashes(u.at, f, hand, D ? Math.min(1, D.touch / 120 / f.T) : 1);
    shove(out.ram, n); out.events.forEach((ev) => drawEvent(ev, n)); if (u.gear.includes("mines") && stay) { m.field.at(end.x, end.z); rules.ring({ side: u.side, x: end.x, z: end.z }).forEach((q, i) => m.seeds[i].at(q.x, q.z)); } if (u.gear.includes("smoke") && stay) hazeAt = end;
    const own = (pose) => out.u.loaded && m.own.lay({ ...out.u, x: end.x, z: end.z, pose });
    if (hop) { const h = hop.ram, to = h ? h.from : hop, r = out.ram; m.hop.material.color.setHex(0xffffff); m.hop.set(V(hop.from.x, r ? 1.3 : 0.5, hop.from.z), V(to.x, h ? 1.3 : 0.5, to.z), 4); shove(h, n); if (hop.sure) { put(m.ghost, hop.x, hop.z, "stand", yaw); own("stand"); } else m.end.at(hop.x, hop.z); }
    else if (D) { m.hop.material.color.setHex(0xffffff); m.hop.path((k) => dropAt(D, k)); if (D.out) { const q = D.F.find((q) => q[1] < -0.8) || D.F[D.n - 1]; m.ghost.position.set(q[0], q[1], q[2]); m.ghost.quaternion.set(q[3], q[4], q[5], q[6]); m.ghost.visible = true; } else { put(m.ghost, spec.x, spec.z, spec.pose, D.end.yaw); own(spec.pose); } }
    else if (!out.ram) { put(m.ghost, spec.x, spec.z, spec.pose, yaw); own(spec.pose); }
  }
  return { draw, clear, guards, dashes, straight, step: (dt) => m.haze.step(hazeAt || m.haze.position, !!hazeAt, dt, 0.45), get shown() { return dash.visible; } };
}
