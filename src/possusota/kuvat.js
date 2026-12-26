// Taistelun kuvat napeissa. Kaksi eri lajia, jotta niitä ei sekoita toisiinsa:
//   muotokuva ("team"): possu läheltä omine varusteineen, pelin omilla väreillä
//   merkki (asennot): kaksivärinen sapluuna, vaalea possu ja kullalla vain se, mikä ampuu tai osuu
// Possu ja aseet piirretään pelin omista malleista, laukaukset niiden päälle samassa mittakaavassa.
import * as THREE from "../vendor/three.module.js";
import { PIG } from "../js/physics.js";
import { makePigMesh, colorPig } from "../js/pig-model.js";
import { equip, inner, makeGear, makeMine, MAT } from "./gear.js";
import { face } from "./ilme.js";
import { poseQuat } from "./heitto.js";

const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z), turnBy = (x, y, z, a) => new THREE.Quaternion().setFromAxisAngle(V(x, y, z), a);
const pics = new Map(), SKIN = ["#ffd6d3", "#e59aa6"], GOLD = ["#ffc64d", "#e0922c"], INK = "#3a1420";
export const ICON = { w: 100, h: 72 }, CARD = { w: 88, h: 88 };
const SS = 4, OUT = Math.min(3, Math.max(1, Math.ceil(globalThis.devicePixelRatio || 1)));   // piirretään nelinkertaisena ja pienennetään näytön omaan tarkkuuteen
// Puolittaen pienennetty kuva pysyy sileänä
function shrink(c, w, h) {
  let a = c; while (a.width > w * OUT) { const b = document.createElement("canvas"), k = Math.max(0.5, (w * OUT) / a.width); b.width = Math.round(a.width * k); b.height = Math.round(a.height * k); const g = b.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(a, 0, 0, b.width, b.height); a = b; }
  return a.toDataURL();
}

let gl = null;
function render(scene, cam, w, h) {
  if (!gl) { gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.setPixelRatio(1); }
  gl.setSize(w, h, false); gl.setClearColor(0, 0); gl.render(scene, cam);
  const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(gl.domElement, 0, 0); return c;
}
const drop = (g) => g.traverse((o) => o.isMesh && o.geometry.dispose());

// ---- Merkit ----
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return V((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };   // sellaisenaan, ilman väriavaruuden muunnosta
// Tasainen väri ja yksi jyrkkä varjo
const flat = ([lit, dim], edge = 0) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { a: { value: rgb(lit) }, b: { value: rgb(dim) }, e: { value: edge } },
  vertexShader: "varying vec3 n; void main() { n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: "varying vec3 n; uniform vec3 a, b; uniform float e; void main() { float k = dot(normalize(gl_FrontFacing ? n : -n), normalize(vec3(-.25, .9, .35))), w = fwidth(k); gl_FragColor = vec4(mix(b, a, smoothstep(e - w, e + w, k)), 1.); }" });
const M = { skin: flat(SKIN, -0.35), dim: flat([SKIN[1], SKIN[1]]), ink: flat([INK, INK]), gold: flat(GOLD, -0.1) };

// guns: aseet, jotka tässä ampuvat. q: possun asento. aim: tornin suunta. x, y: possun paikka kuvassa, k: pikseliä mittaa kohti
const TOP = ["backgun", "rifle", "mortar"], PAIRS = ["shotguns", "broadside"], EYE = new THREE.SphereGeometry(0.1, 16, 12);
function stencil({ guns = [], q, aim, x, y, k, tilt = 0.16, front }, under, over) {
  const w = ICON.w * SS, h = ICON.h * SS, s = new THREE.Scene(), p = makePigMesh(), body = inner(p), K = k * SS;
  p.g.traverse((o) => { if (!o.isMesh) return; const r = o.geometry.parameters?.radius, eye = r === 0.085 || r === 0.05; o.visible = !eye; o.material = o.material === p.mats[0] ? M.skin : o.material === p.mats[1] || o.material === p.mats[2] || o.geometry.parameters?.radiusTop === 0.24 ? M.dim : M.ink; });
  for (const z of [-1, 1]) { const e = new THREE.Mesh(EYE, M.ink); e.position.set(...(front ? [1.72, PIG.hy + 0.22, z * 0.34] : [1.62, PIG.hy + 0.0, z * 0.5])); body.add(e); }
  const arms = guns.map((id) => { const g = equip(p, id), t = g.getObjectByName("yaw"); if (t && aim !== undefined) t.rotation.y = aim; if (TOP.includes(id)) { g.scale.setScalar(1.3); g.position.y -= 0.24; if (id !== "mortar") g.position.x -= 0.45; } g.traverse((o) => { if (o.isMesh) o.material = M.gold; if (o.name === "strap" || o.geometry?.parameters?.radius >= 0.4) o.visible = false; }); return g; });
  p.g.quaternion.copy(q); s.add(p.g); p.g.updateMatrixWorld(true);
  // Aseet piirretään possun päälle, joten pareista näkyy vain katsojan puoleinen
  if (!front) arms.forEach((g, i) => PAIRS.includes(guns[i]) && g.children.filter((o) => o.position.z).forEach((o) => { o.visible = o.getWorldPosition(V()).z > body.getWorldPosition(V()).z; }));
  const cam = new THREE.OrthographicCamera(-x / k, (ICON.w - x) / k, y / k, -(ICON.h - y) / k, 0.1, 60); cam.position.set(0, Math.sin(tilt) * 20, Math.cos(tilt) * 20); cam.lookAt(0, 0, 0);
  const all = render(s, cam, w, h); let solo = null;
  if (arms.length) { for (const o of body.children) o.visible = arms.includes(o); solo = render(s, cam, w, h); }
  drop(p.g);
  const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = w; c.height = h;
  const cut = (f) => { g.globalCompositeOperation = "destination-out"; f(); g.globalCompositeOperation = "source-over"; };
  // gap: kuvion ympärille jää rako, joten se erottuu possusta
  const pen = (o, { color = GOLD[0], line = 0, gap = 1.6 } = {}) => { g.save(); g.setTransform(K, 0, 0, -K, x * SS, y * SS); g.lineJoin = g.lineCap = "round"; if (gap) cut(() => { g.lineWidth = line + (gap * 2) / k; g.stroke(o); if (!line) g.fill(o); }); g.fillStyle = g.strokeStyle = color; if (line) { g.lineWidth = line; g.stroke(o); } else g.fill(o); g.restore(); };
  under?.(pen); g.drawImage(all, 0, 0);
  if (solo) { cut(() => { for (let i = 0; i < 24; i++) g.drawImage(solo, Math.cos((i / 12) * PI) * 1.3 * SS, Math.sin((i / 12) * PI) * 1.3 * SS); }); g.drawImage(solo, 0, 0); }
  over?.(pen); return shrink(c, ICON.w, ICON.h);
}

const path = (pts, close = false) => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); if (close) p.closePath(); return p; };
const disc = (x, y, r) => { const p = new Path2D(); p.arc(x, y, r, 0, 2 * PI, true); return p; };   // sama kiertosuunta kuin pyrstöllä, joten ne sulautuvat yhteen
// Pyrstö: at(0…1) kulkee radan alusta loppuun, leveys kasvaa nollasta säteeseen r ja päässä on kuula
function comet(at, r, n = 24) {
  const L = [], R = []; for (let i = 0; i <= n; i++) { const t = i / n, [x, y] = at(t), [x1, y1] = at(t + 0.01), [x0, y0] = at(t - 0.01), d = Math.hypot(x1 - x0, y1 - y0), w = r * t, nx = (-(y1 - y0) / d) * w, ny = ((x1 - x0) / d) * w; L.push([x + nx, y + ny]); R.unshift([x - nx, y - ny]); }
  const p = path([...L, ...R], true), [x, y] = at(1), q = new Path2D(); q.addPath(p); q.addPath(disc(x, y, r)); return q;
}
const straight = (x0, y0, x1, y1, r) => comet((t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], r);
const lob = (x0, y0, x1, y1, top) => (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 4 * top * t * (1 - t)];
// Pisteet radan varrella ja kuula sen päässä
const dots = (e, at, r, n = 5) => { for (let i = 1; i <= n; i++) { const [x, y] = at(i / (n + 1.4)); e(disc(x, y, 0.07 + 0.012 * i), { gap: 0 }); } const [x, y] = at(1); e(disc(x, y, r)); };
const bolt = (x, y, a, len) => { const c = Math.cos(a), q = Math.sin(a); return path([[0.3, 0.06], [0.44, 0.17], [0.44, -0.13], [0.8, 0.06], [0.86, -0.16], [1.2, 0]].map(([d, z]) => [x + (c * d - q * z) * len, y + (q * d + c * z) * len])); };

const crate = (e, x, y, w) => { const b = (k) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w]].map(([a, c]) => [x + w / 2 + (a - x - w / 2) * k, y + w / 2 + (c - y - w / 2) * k]); e(path(b(1), true), { color: SKIN[1], line: 0.11 }); e(path([b(0.8)[0], b(0.8)[2]]), { color: SKIN[1], line: 0.13, gap: 0 }); };

const YAW = -0.3, ahead = { q: poseQuat("stand", YAW), aim: -YAW, x: 36, y: 45, k: 21 }, low = { ...ahead, y: 39 }, behind = { ...low, q: poseQuat("stand", PI + 0.3), x: 37 }, facing = { ...ahead, front: true, q: poseQuat("stand", -PI / 2), x: 50, y: 42, k: 23 };
// Jaloillaan: ase ja sen laukaus, aina kuvassa oikealle
const SHOTS = {
  backgun: [ahead, (e) => e(straight(0.75, 1.0, 2.45, 1.0, 0.34))],
  rifle: [ahead, (e) => { e(path([[1.35, 1.0], [2.9, 1.0]]), { line: 0.08 }); e(disc(2.25, 1.0, 0.42), { line: 0.12 }); for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) e(path([[2.25 + x * 0.26, 1 + y * 0.26], [2.25 + x * 0.6, 1 + y * 0.6]]), { line: 0.12, gap: 0 }); }],
  mortar: [{ ...ahead, x: 34, y: 49 }, (e) => { const r = new Path2D(); r.ellipse(2.3, -0.72, 0.6, 0.17, 0, 0, 2 * PI); e(r, { line: 0.1 }); dots(e, lob(0.3, 1.45, 2.3, -0.12, 1.2), 0.3); }],
  broadside: [facing, (e) => { for (const s of [-1, 1]) e(straight(s * 0.95, 0.02, s * 1.8, 0.02, 0.26)); }],
  shotguns: [low, (e) => { for (let i = -2; i <= 2; i++) { const a = i * 0.23, c = Math.cos(a), s = Math.sin(a), l = 1.35 - Math.abs(i) * 0.08; e(straight(1.35 + c * 0.35, 0.05 + s * 0.35, 1.35 + c * l, 0.05 + s * l, 0.12)); } }],
  gatling: [behind, (e) => { for (const [x, y] of [[1.78, 0.1], [2.33, 0.1], [2.0, 0.35], [2.52, 0.35], [2.0, -0.15], [2.52, -0.15]]) e(path([[x, y], [x + 0.26, y]]), { line: 0.13, gap: 0 }); }],
  tesla: [{ ...behind, x: 35 }, (e) => { for (const [a, l] of [[0.62, 0.95], [0, 1.12], [-0.62, 0.95]]) e(bolt(1.56, 0.05, a, l), { line: 0.13, gap: 0 }); }],
  flamer: [low, (e) => { const f = (k) => { const p = new Path2D(), X = (v) => 1.3 + v * k, Y = (v) => -0.36 + v * k; p.moveTo(X(0), Y(0)); p.bezierCurveTo(X(0.35), Y(0.42), X(0.8), Y(0.62), X(1.3), Y(0.85)); p.bezierCurveTo(X(1.15), Y(0.62), X(1.2), Y(0.5), X(1.32), Y(0.42)); p.bezierCurveTo(X(1.42), Y(0.5), X(1.52), Y(0.52), X(1.66), Y(0.55)); p.bezierCurveTo(X(1.55), Y(0.4), X(1.62), Y(0.2), X(1.6), Y(0.02)); p.bezierCurveTo(X(1.55), Y(-0.42), X(1.05), Y(-0.5), X(0.75), Y(-0.38)); p.bezierCurveTo(X(0.4), Y(-0.26), X(0.2), Y(-0.1), X(0), Y(0)); return p; }; e(f(0.92)); e(f(0.52), { color: "#fff0bd", gap: 0 }); }],
  harpoon: [low, (e) => { const y = 0.72; e(path([[1.35, y], [2.3, y]]), { line: 0.12 }); e(path([[2.2, y - 0.34], [2.88, y], [2.2, y + 0.34], [2.4, y]], true), { gap: 0 }); }],
};
const LYING = { front: true, q: poseQuat("side", -PI / 2), x: 30, y: 47, k: 22, tilt: 0.12 };
function icon(pose, gun, gear) {
  if (pose === "stand") { const [view, shot] = SHOTS[gun]; return stencil({ ...view, guns: [gun] }, null, shot); }
  if (pose === "side" && gun === "tesla") return stencil({ q: poseQuat("side", PI + 0.2), x: 35, y: 40, k: 21, tilt: 0.5, guns: [gun] }, null, (e) => { for (const [a, l] of [[0.62, 0.95], [0, 1.12], [-0.62, 0.95]]) e(bolt(1.56, 0.05, a, l), { line: 0.13, gap: 0 }); });
  if (pose === "side") return stencil({ ...LYING, guns: ["backgun"], aim: -PI / 2 + 0.3 }, null, (e) => { crate(e, 1.55, -0.62, 0.62); dots(e, lob(1.0, 0.75, 2.75, -0.35, 1.05), 0.29); });
  if (pose === "back") {
    // possu pyörii selällään: laukaukset lähtevät kaartuen joka suuntaan
    const n = 7, rain = gear.includes("rockets"), spin = gear.filter((id) => ["backgun", "broadside", "shotguns", "gatling", "tesla", "flamer"].includes(id));
    return stencil({ guns: rain ? [...spin, "rockets"] : spin, q: poseQuat("back", YAW), x: 48, y: 36, k: 17 }, (e) => { for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI + 0.2; e(comet((t) => { const b = a + 0.55 * t, r = 1.1 + 0.62 * t; return [Math.cos(b) * r * 1.4, Math.sin(b) * r]; }, 0.2), { gap: 0 }); } });
  }
  const blade = gear.includes("blade"), motor = gear.includes("motor");
  return stencil({ guns: ["blade", "motor"].filter((id) => gear.includes(id)), q: turnBy(0, 0, 1, -0.85).multiply(turnBy(0, 1, 0, YAW)), x: motor ? 47 : 44, y: motor ? 37 : 34, k: motor ? 15.5 : 18.5 },
    (e) => { if (motor) return e(straight(-2.05, 2.2, -1.5, 1.62, 0.22), { gap: 0 }); for (const [x, y, l] of [[-1.0, 0.95, 0.85], [-0.3, 1.4, 0.45], [-1.45, 0.25, 0.7]]) e(straight(x - 0.66 * l, y + 0.75 * l, x, y, 0.08), { color: SKIN[1], gap: 0 }); },
    (e) => { if (!blade) for (const a of [-1.75, -1.15, -0.55, 0.05]) e(path([0.55, 0.95].map((d) => [1.05 + Math.cos(a) * d, -0.95 + Math.sin(a) * d])), { line: 0.18 }); });
}

export function picture(u, pose, gun) {
  const key = [u.side, pose, gun, ...u.gear].join(); if (!pics.has(key)) pics.set(key, pose === "team" ? portrait(u) : icon(pose, gun, u.gear)); return pics.get(key);
}

// ---- Tavaran kuva listassa, samasta suunnasta kuin kaupan varustepaikoissa ----
export function itemPicture(id, size = 42) {
  const key = "item," + id; if (pics.has(key)) return pics.get(key);
  const s = new THREE.Scene(), low = id === "mines" || id === "rockets", blade = id === "blade", sun = new THREE.DirectionalLight(0xffffff, 1.15), rim = new THREE.DirectionalLight(0x9cc4ff, 0.55), g = makeGear(id), turn = new THREE.Group(), cam = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  sun.position.set(3, low ? -1 : 5, 5); rim.position.set(-4, 2, -4); g.children.filter((o) => o.name === "strap").forEach((o) => g.remove(o)); if (id === "springs") g.children.slice(2).forEach((o) => g.remove(o));   // yksi jousi riittää
  g.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(g), d = (box.getBoundingSphere(new THREE.Sphere()).radius / Math.sin(PI / 12)) * 1.02; g.position.sub(box.getCenter(V())); turn.add(g); turn.rotation.set(low ? -0.75 : 0.35, blade ? 0.45 : -0.7, blade ? 0.2 : 0);
  s.add(new THREE.HemisphereLight(0xffffff, low ? 0xb09aa0 : 0x6a4a58, 1.05), sun, rim, turn); cam.position.set(0, d * 0.18, d); cam.lookAt(0, 0, 0); const c = render(s, cam, size * SS, size * SS); drop(g); pics.set(key, shrink(c, size, size)); return pics.get(key);
}

// ---- Muotokuva ----
// Metalli on ilman heijastuksia lähes musta, joten kuvassa se vaihtuu vaaleampaan ja himmeään
const METAL = [new THREE.MeshStandardMaterial({ color: 0x737b88, roughness: 0.42, metalness: 0.15 }), new THREE.MeshStandardMaterial({ color: 0x434953, roughness: 0.5, metalness: 0.1 })];
const CLOUD = new THREE.MeshStandardMaterial({ color: 0xf1e9ea, roughness: 1 });
const BORE = new THREE.MeshBasicMaterial({ color: 0x0b0608 }), SIZE = { backgun: 1.25, rifle: 1.25, mortar: 0.8 };   // selkäaseet näkyvät pienessäkin kuvassa
let room = null;
function portrait(u) {
  if (!room) { const s = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff0dc, 0.8), rim = new THREE.DirectionalLight(0xffc890, 0.5); s.add(new THREE.HemisphereLight(0xffffff, 0x6a3344, 0.7), sun, rim); room = { s, sun, rim }; }
  const { s, sun, rim } = room, p = makePigMesh(), ai = u.side === "ai", m = ai ? -1 : 1; sun.position.set(2 * m, 6, 7); rim.position.set(-4 * m, 4, -4);   // vihollinen on peilikuva: joukkueet katsovat toisiaan
  colorPig(p, ai ? "blue" : "pink"); face(p, "evil", { blue: ai, side: m });
  u.gear.forEach((id) => {
    const g = equip(p, id), k = SIZE[id] || 1, dy = 0.8 * (1 - k); g.scale.setScalar(k); g.position.y += dy; if (id === "horn" && ai) g.scale.z = -1;   // torvi kuvan keskelle, muuten kortin reuna leikkaisi sen
    g.traverse((o) => {
      if (o.name === "strap") { o.scale.setScalar(1 / k); o.position.y -= dy / k; }   // ase suurenee, mutta hihna pysyy kireällä possun ympärillä
      const m = o.material === MAT.steel ? METAL[0] : o.material === MAT.dark ? METAL[1] : null; if (m) o.material = o.geometry.type === "CylinderGeometry" ? [m, BORE, BORE] : m;   // putkien päät mustiksi: piipun suu näyttää reiältä
    });
  });
  p.g.quaternion.copy(poseQuat("stand", -PI / 2 + 0.42 * m)); s.add(p.g);
  const cam = new THREE.PerspectiveCamera(21.5, CARD.w / CARD.h, 0.1, 50), at = V(0.14 * m, 0.06, 0.4); cam.position.set(at.x, at.y + 1.1, 7); cam.lookAt(at);
  // Miinat ja savu eivät näy possun päältä: pieni miina tai savupilvi tyhjässä yläkulmassa
  const extra = new THREE.Group(), put = (o, k) => { o.position.set(0, -0.5 * extra.children.length, 0); o.scale.setScalar(k); extra.add(o); }; extra.position.set(at.x + 0.74 * m, at.y + 0.84, 0.9); s.add(extra);
  if (u.gear.includes("mines")) { const o = makeMine(); o.rotation.x = 0.75; put(o, 1.9); }
  if (u.gear.includes("smoke")) { const o = new THREE.Group(); for (const [x, y, k] of [[-0.2, -0.05, 0.16], [0, 0.07, 0.21], [0.2, -0.04, 0.17], [0.02, -0.08, 0.15]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(k, 20, 14), CLOUD); b.position.set(x, y, k * 0.3); o.add(b); } put(o, 0.7); }
  const c = render(s, cam, CARD.w * SS, CARD.h * SS); s.remove(p.g, extra); drop(p.g); drop(extra);
  return shrink(c, CARD.w, CARD.h);
}
