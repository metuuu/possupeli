// Taistelun areenat: neljä kenttää ja niiden esineet. Ulkonäkö ja mitat; fysiikka on heitto.js:ssä.
// Kentät ovat pistesymmetrisiä (x, z) → (−x, −z), joten kumpikaan puoli ei saa parempaa paikkaa.
// Mitat ovat pelin yksiköissä: possu on noin 2,5 pitkä ja nykyinen pöytä 15 leveä.
// Tilan mitta on heitto: 80 % heitoista jää 2 yksikön päähän tähtäyksestä, ja possun puolikas päälle tekee väljän paikan säteeksi 3 (LAND).
import * as THREE from "../vendor/three.module.js";

const PI = Math.PI, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let seed = 1;
const rnd = (a = 0, b = 1) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ==== Pinnat ====
function tex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t;
}
const speckle = (c, w, h, n, cols, a, b) => { for (let i = 0; i < n; i++) { c.fillStyle = cols[Math.floor(rnd(0, cols.length))]; const s = rnd(a, b); c.fillRect(rnd(0, w), rnd(0, h), s, s * rnd(0.5, 1.6)); } };
const mat = (color, roughness = 0.85, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
const planks = (base, dark, n) => tex(256, 256, (c, w, h) => {
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const y = (i * h) / n; c.fillStyle = `rgba(${rnd() > 0.5 ? "255,230,190" : "40,15,0"},${rnd(0.03, 0.13)})`; c.fillRect(0, y, w, h / n);
    c.strokeStyle = "rgba(50,22,6,.22)"; for (let k = 0; k < 5; k++) { const q = y + rnd(3, h / n - 3); c.lineWidth = rnd(0.6, 1.8); c.beginPath(); c.moveTo(0, q); c.bezierCurveTo(w * 0.3, q + rnd(-4, 4), w * 0.7, q + rnd(-4, 4), w, q); c.stroke(); }
    c.fillStyle = dark; c.fillRect(0, y, w, 3);
  }
});

function mesh(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; }
const box = (w, h, d, m, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
const cyl = (r, h, m, x, y, z, r2 = r, n = 28) => mesh(new THREE.CylinderGeometry(r2, r, h, n), m, x, y, z);
const group = (...o) => { const g = new THREE.Group(); if (o.length) g.add(...o); return g; };
// Pyöristetty laatikko: viistetty puristus, seisoo korkeudella 0
function rbox(w, h, d, r, m, y = 0) {
  const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r, c = 0.6 * r;
  s.moveTo(-a, -b - c); s.lineTo(a, -b - c); s.quadraticCurveTo(a + c, -b - c, a + c, -b); s.lineTo(a + c, b); s.quadraticCurveTo(a + c, b + c, a, b + c);
  s.lineTo(-a, b + c); s.quadraticCurveTo(-a - c, b + c, -a - c, b); s.lineTo(-a - c, -b); s.quadraticCurveTo(-a - c, -b - c, -a, -b - c);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r - c, bevelSegments: 4, curveSegments: 5 });
  g.translate(0, 0, -(d - 2 * r) / 2); return mesh(g, m, 0, y + h / 2, 0);
}
const lathe = (pts, m, n = 48) => mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n), m);
function beam(a, b, t, m) { const o = box(t, t, a.distanceTo(b), m); o.position.copy(a).lerp(b, 0.5); o.lookAt(b); return o; }
// Kapeneva pyöreä oksa tai juuri pisteestä a pisteeseen b
function limb(a, b, r0, r1, m, n = 9) { const d = b.clone().sub(a), o = mesh(new THREE.CylinderGeometry(r1, r0, d.length(), n), m); o.position.copy(a).lerp(b, 0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return o; }
// Lätäkkö: epäsäännöllinen, kiiltävä pinta
function puddle(r, m, wob = 0.16, squash = 0.75) {
  const s = new THREE.Shape(), p = [rnd(0, 6), rnd(0, 6), rnd(0, 6)];
  for (let i = 0; i <= 72; i++) { const a = (i / 72) * 2 * PI, k = r * (1 + wob * (Math.sin(2 * a + p[0]) * 0.6 + Math.sin(3 * a + p[1]) * 0.5 + Math.sin(5 * a + p[2]) * 0.25)); s[i ? "lineTo" : "moveTo"](Math.cos(a) * k, Math.sin(a) * k * squash); }
  const o = mesh(new THREE.ShapeGeometry(s, 8), m, 0, 0.03, 0); o.rotation.x = -PI / 2; o.castShadow = false; return o;
}
// Sama kappale monta kertaa: heinät, kivet, ruohotupsut
function scatter(geo, m, n, place) {
  const o = new THREE.InstancedMesh(geo, m, n), d = new THREE.Object3D(); o.castShadow = false; o.receiveShadow = true;
  for (let i = 0; i < n; i++) { d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); place(d, i); d.updateMatrix(); o.setMatrixAt(i, d.matrix); }
  return o;
}

// Kentän reuna: superellipsi, jonka puolimitat ovat hw ja hd
const edgeR = (A, a) => (Math.abs(Math.cos(a) / A.hw) ** A.n + Math.abs(Math.sin(a) / A.hd) ** A.n) ** (-1 / A.n);
// Maasto pyörteenä keskeltä reunalle, ja paksu leikkauspinta sivuilla kuin pienoismallissa
function terrain(A, map, color, side, deep = 1.5) {
  const N = 220, J = 90, pos = [], col = [], uv = [], idx = [], c = new THREE.Color();
  for (let j = 0; j <= J; j++) for (let i = 0; i <= N; i++) {
    const a = (i / N) * 2 * PI, r = edgeR(A, a) * (j / J), x = Math.cos(a) * r, z = Math.sin(a) * r;
    pos.push(x, A.h(x, z), z); uv.push(x / 6, z / 6); color(c, x, z, j / J); col.push(c.r, c.g, c.b);
    if (j < J && i < N) { const k = j * (N + 1) + i; idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const top = mesh(g, new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })); top.castShadow = false;
  const sp = [], si = [], sc = [], L = side.length;
  side.forEach(([y, hex, out], j) => { c.setHex(hex); for (let i = 0; i <= N; i++) { const a = (i / N) * 2 * PI, r = edgeR(A, a) + out, x = Math.cos(a) * r, z = Math.sin(a) * r; sp.push(x, j ? y * deep : A.h(x * 0.999, z * 0.999), z); sc.push(c.r, c.g, c.b); if (j < L - 1 && i < N) { const k = j * (N + 1) + i; si.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); } } });
  const s = new THREE.BufferGeometry(); s.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3)); s.setAttribute("color", new THREE.Float32BufferAttribute(sc, 3)); s.setIndex(si); s.computeVertexNormals();
  return group(top, mesh(s, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })));
}

// ==== Yhteiset esineet ====
function crate(s, wood, frame) {
  const g = group(box(s * 0.92, s * 0.92, s * 0.92, wood, 0, s / 2, 0)), t = s * 0.13, e = s / 2 - t / 2;
  for (const a of [-e, e]) for (const b of [-e, e]) g.add(box(t, s, t, frame, a, s / 2, b), box(s - 2 * t, t, t, frame, 0, s / 2 + a, b), box(t, t, s - 2 * t, frame, a, s / 2 + b, 0));
  for (const z of [-1, 1]) { const d = box(s * 1.05, t * 0.8, t * 0.5, frame, 0, s / 2, z * (s * 0.46 + 0.02)); d.rotation.z = z * PI / 4; g.add(d); const f = d.clone(); f.position.set(z * (s * 0.46 + 0.02), s / 2, 0); f.rotation.set(0, PI / 2, z * PI / 4, "YXZ"); g.add(f); }
  return g;
}
const crateMats = () => [new THREE.MeshStandardMaterial({ map: planks("#b98a52", "rgba(45,20,4,.75)", 5), roughness: 0.85 }), new THREE.MeshStandardMaterial({ map: planks("#93652f", "rgba(45,20,4,.25)", 1), roughness: 0.8 })];

function wheel(r, w, hub) {
  const g = group(), tyre = mat(0x1c1a1c, 0.9);
  const t = lathe([[r * 0.55, -w / 2], [r * 0.9, -w / 2], [r, -w * 0.32], [r, w * 0.32], [r * 0.9, w / 2], [r * 0.55, w / 2]], tyre, 40); t.rotation.x = PI / 2; g.add(t);
  const h = cyl(r * 0.58, w * 0.7, hub); h.rotation.x = PI / 2; g.add(h); const n = cyl(r * 0.16, w * 0.95, mat(0xd8cfae, 0.5)); n.rotation.x = PI / 2; g.add(n);
  const lugs = Math.round(r * 20); for (let i = 0; i < lugs; i++) { const a = (i / lugs) * 2 * PI, l = box(r * 0.09, r * 0.1, w * 0.52, tyre, Math.cos(a) * r, Math.sin(a) * r, (i % 2 ? 1 : -1) * w * 0.22); l.rotation.set(0, 0, a); g.add(l); }
  return g;
}

// ==== Takapiha ====
function tractor() {
  const red = mat(0xc93a2b, 0.4), dark = mat(0x2a2628, 0.7), cream = mat(0xe9dfc2, 0.5), g = group();
  const hood = rbox(2.1, 0.85, 1.0, 0.16, red, 0.85); hood.position.x = 0.95; g.add(hood);
  g.add(box(2.6, 0.35, 0.7, dark, 0.7, 0.75, 0), box(0.06, 0.62, 0.78, dark, 2.02, 1.27, 0));
  for (let i = 0; i < 5; i++) g.add(box(0.05, 0.05, 0.74, cream, 2.05, 1.05 + i * 0.11, 0));
  for (const z of [-0.32, 0.32]) { const l = cyl(0.13, 0.1, mat(0xfff2c4, 0.2, { emissive: 0x776633 }), 2.06, 1.62, z); l.rotation.z = PI / 2; g.add(l); }
  const seat = rbox(1.3, 0.7, 1.15, 0.12, red, 0.75); seat.position.x = -0.75; g.add(seat, box(0.55, 0.12, 0.6, dark, -0.75, 1.5, 0), box(0.12, 0.5, 0.6, dark, -1.02, 1.75, 0));
  for (const x of [-1.25, 0.0]) for (const z of [-0.55, 0.55]) g.add(box(0.08, 1.35, 0.08, dark, x, 2.05, z));
  const roof = rbox(1.75, 0.16, 1.5, 0.07, red, 2.7); roof.position.x = -0.62; g.add(roof);
  g.add(cyl(0.07, 0.95, dark, 1.35, 2.1, 0.3), cyl(0.1, 0.4, dark, 1.35, 2.05, 0.3));
  const w = mesh(new THREE.TorusGeometry(0.24, 0.035, 8, 28), dark, -0.12, 1.85, 0); w.rotation.y = PI / 2; w.rotation.x = 0.3; g.add(w);
  for (const z of [-1, 1]) {
    const a = wheel(1.0, 0.5, cream); a.position.set(-0.85, 1.0, z * 0.95); g.add(a); const b = wheel(0.58, 0.34, cream); b.position.set(1.45, 0.58, z * 0.8); g.add(b);
    const f = mesh(new THREE.CylinderGeometry(1.16, 1.16, 0.56, 28, 1, true, PI * 0.62, PI * 0.8), new THREE.MeshStandardMaterial({ color: 0xc93a2b, roughness: 0.4, side: THREE.DoubleSide }), -0.85, 1.0, z * 0.95); f.rotation.x = PI / 2; g.add(f, box(0.5, 0.06, 0.3, red, -0.85, 2.13, z * 0.62));
  }
  return g;
}
const strawTex = () => tex(256, 256, (c, w, h) => { c.fillStyle = "#d6ad4e"; c.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { c.strokeStyle = ["#f0d180", "#b98a32", "#e4bf62", "#96701f"][i % 4]; c.lineWidth = rnd(0.6, 1.8); const x = rnd(0, w), y = rnd(0, h), a = rnd(-0.35, 0.35); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26); c.stroke(); } });
const coilTex = () => tex(256, 256, (c, w, h) => { c.fillStyle = "#cfa445"; c.fillRect(0, 0, w, h); for (let k = 0; k < 3; k++) { c.beginPath(); for (let i = 0; i < 700; i++) { const a = i * 0.09, r = i * 0.18; c.lineTo(w / 2 + Math.cos(a) * r + rnd(-1.5, 1.5), h / 2 + Math.sin(a) * r + rnd(-1.5, 1.5)); } c.strokeStyle = ["#8c6820", "#f0d180", "#a87e2c"][k]; c.lineWidth = 2.2 - k * 0.5; c.stroke(); } });

function farm(A, add) {
  const grass = tex(512, 512, (c, w, h) => { c.fillStyle = "#e6e6e6"; c.fillRect(0, 0, w, h); for (let i = 0; i < 5200; i++) { c.strokeStyle = ["#ffffff", "#c3c8b8", "#aab39c", "#f4f3df"][i % 4]; c.lineWidth = rnd(0.8, 2); const x = rnd(0, w), y = rnd(0, h); c.beginPath(); c.moveTo(x, y); c.lineTo(x + rnd(-5, 5), y - rnd(5, 13)); c.stroke(); } });
  const G1 = new THREE.Color(0x7d9a45), G2 = new THREE.Color(0x5f8038), DIRT = new THREE.Color(0xa07a50);
  // ajourat kulkevat kentän poikki traktorin alta
  const rut = (x, z) => { const u = Math.abs(z * 0.88 - x * 0.48 + Math.sin(x * 0.35) * 0.5); return Math.max(smooth(0.62, 0.18, Math.abs(u - 0.95)), smooth(1.7, 0.5, Math.hypot(x / 2.2, z / 1.3)) * 0.8); };
  A.ground = terrain(A, grass, (c, x, z) => c.copy(G1).lerp(G2, 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2) * Math.cos(z * 0.6)).lerp(DIRT, rut(x, z) * 0.85), [[0, 0x6a5230, 0], [-0.18, 0x6d4a2a, 0.02], [-0.55, 0x573820, -0.05], [-1, 0x40281a, -0.25]]);
  add("tractor", tractor, 0, 0, 0.5, { w: 4.4, d: 2.5, h: 2.7 }, true);
  const straw = new THREE.MeshStandardMaterial({ map: strawTex(), roughness: 1 }), cap = new THREE.MeshStandardMaterial({ map: coilTex(), roughness: 1 }), string = mat(0x7a5a20);
  const bale = () => { const c = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.7, 40), [straw, cap, cap]); c.castShadow = c.receiveShadow = true; c.rotation.x = PI / 2; c.position.y = 1.02; const g = group(c); for (const z of [-0.45, 0, 0.45]) g.add(mesh(new THREE.TorusGeometry(1.055, 0.018, 6, 40), string, 0, 1.02, z)); return g; };
  add("hay", bale, -7.6, 4.6, 0.4, { w: 2.1, d: 1.7, h: 2.05 }); add("hay", bale, -14, -5.6, 1.2, { w: 2.1, d: 1.7, h: 2.05 });
  const [wd, fr] = crateMats(), cr = () => crate(1.2, wd, fr);
  add("crate", cr, 7.4, 6.9, 0.2, { w: 1.2, d: 1.2, h: 1.2 }); add("crate", cr, 9.2, 7.8, 0.65, { w: 1.2, d: 1.2, h: 1.2 });
  const water = mat(0x6f9fae, 0.08, { metalness: 0.2 });
  add("trough", () => { const g = group(box(2.7, 0.1, 0.85, wd, 0, 0.22, 0), box(2.5, 0.02, 0.8, water, 0, 0.66, 0)); for (const s of [-1, 1]) { const b = box(2.7, 0.62, 0.1, wd, 0, 0.5, s * 0.46); b.rotation.x = s * 0.14; g.add(b, box(0.1, 0.62, 0.95, fr, s * 1.32, 0.5, 0), box(0.16, 0.5, 1.15, fr, s * 1.0, 0.2, 0)); } return g; }, -1.2, 9.2, 0.12, { w: 2.8, d: 1.1, h: 0.85 });
  const mud = mat(0x4a2f1c, 0.16, { metalness: 0.1 }), mudEdge = mat(0x6b4a2e, 0.9);
  add("mud", () => { const s = seed, a = puddle(2.15, mudEdge); seed = s; const b = puddle(1.9, mud); b.position.y = 0.05; return group(a, b); }, 13.6, 0.4, 0.5, { r: 1.9, h: 0 });
  // aita kiertää reunan, portit vasemmalla ja oikealla
  const post = [], q = 170, wood2 = new THREE.MeshStandardMaterial({ map: planks("#a58259", "rgba(45,20,4,.3)", 2), roughness: 0.9 });
  for (let i = 0; i <= q; i++) { const a = (i / q) * 2 * PI, r = edgeR(A, a) - 0.35; post.push(V(Math.cos(a) * r, 0, Math.sin(a) * r)); }
  let last = null; const fence = group(); A.rails = [];
  const walk = []; let acc = 0; for (let i = 0; i < q; i++) { const L = post[i].distanceTo(post[i + 1]); acc += L; if (acc > 1.75) { walk.push(post[i + 1]); acc = 0; } }
  walk.push(walk[0]);
  for (const p of walk) {
    const gate = Math.abs(p.z) < 3.2 && Math.abs(p.x) > 12;
    if (!gate) { const o = box(0.16, 0.95, 0.16, wood2, p.x, 0.47, p.z); o.rotation.y = -Math.atan2(p.z, p.x); fence.add(o); if (last) A.rails.push([last.x, last.z, p.x, p.z]); if (last) for (const y of [0.42, 0.76]) fence.add(beam(V(last.x, y + rnd(-0.03, 0.03), last.z), V(p.x, y + rnd(-0.03, 0.03), p.z), 0.085, wood2)); }
    last = gate ? null : p;
  }
  A.ground.add(fence);
  const inside = (d, m = 0.6) => { const a = rnd(0, 2 * PI), r = Math.sqrt(rnd()) * (edgeR(A, a) - m); d.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); };
  const wet = (d) => [1, -1].some((s) => Math.hypot(d.position.x - 13.6 * s, d.position.z - 0.4 * s) < 2.4);
  A.ground.add(scatter(new THREE.ConeGeometry(0.035, 0.26, 4), mat(0x86a84a, 0.9), 2800, (d) => { do inside(d); while (rut(d.position.x, d.position.z) > 0.3 || wet(d)); d.position.y = 0.1; d.rotation.set(rnd(-0.4, 0.4), rnd(0, 6), rnd(-0.4, 0.4)); d.scale.setScalar(rnd(0.6, 1.5)); }));
  A.ground.add(scatter(new THREE.SphereGeometry(0.06, 8, 6), mat(0xfdf3d8, 0.8), 160, (d) => { do inside(d); while (rut(d.position.x, d.position.z) > 0.1 || wet(d)); d.position.y = 0.2; }));
  A.ground.add(scatter(new THREE.BoxGeometry(0.34, 0.015, 0.02), mat(0xe2bd5d, 1), 420, (d, i) => { const [x, z] = [[-7.6, 4.6], [-14, -5.6], [7.6, -4.6], [14, 5.6]][i % 4], a = rnd(0, 6.28), r = 0.8 + rnd() * 1.3; d.position.set(x + Math.cos(a) * r, 0.03, z + Math.sin(a) * r); d.rotation.y = rnd(0, 6); }));
}

// ==== Satama ====
function container(color, name) {
  const m = mat(color, 0.55, { metalness: 0.15 }), g = group(), W = 5, H = 2.2, D = 2.1, c = new THREE.Color(color).multiplyScalar(0.72), dk = mat(c, 0.6);
  g.add(box(W - 0.12, H - 0.12, D - 0.12, dk, 0, H / 2, 0));
  const ribG = new THREE.BoxGeometry(0.15, H - 0.3, 0.09), n = 17;
  for (const z of [-1, 1]) for (let i = 0; i < n; i++) g.add(mesh(ribG, m, -W / 2 + 0.28 + (i * (W - 0.56)) / (n - 1), H / 2, z * (D / 2 - 0.035)));
  const roofG = new THREE.BoxGeometry(0.17, 0.06, D - 0.24); for (let i = 0; i < n; i++) g.add(mesh(roofG, m, -W / 2 + 0.28 + (i * (W - 0.56)) / (n - 1), H - 0.03, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.15, H, 0.15, m, x * (W / 2 - 0.06), H / 2, z * (D / 2 - 0.06)));
  for (const y of [0.07, H - 0.06]) { for (const z of [-1, 1]) g.add(box(W, 0.14, 0.14, m, 0, y, z * (D / 2 - 0.05))); for (const x of [-1, 1]) g.add(box(0.14, 0.14, D, m, x * (W / 2 - 0.05), y, 0)); }
  const steel = mat(0xc9c4bb, 0.4, { metalness: 0.5 }); for (const z of [-0.62, -0.25, 0.25, 0.62]) g.add(box(0.05, H - 0.35, 0.05, steel, W / 2 + 0.03, H / 2, z), box(0.06, 0.06, 0.2, steel, W / 2 + 0.06, H * 0.42, z));
  const t = tex(512, 128, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = "rgba(255,248,232,.92)"; x.font = "800 96px 'Baloo 2', sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(name, w / 2, h / 2 + 8); });
  for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.78), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7 })); p.position.set(0, H * 0.55, s * (D / 2 + 0.018)); if (s < 0) p.rotation.y = PI; p.receiveShadow = true; g.add(p); }
  return g;
}
function harbour(A, add) {
  const conc = tex(512, 512, (c, w, h) => { c.fillStyle = "#8d8f90"; c.fillRect(0, 0, w, h); speckle(c, w, h, 7000, ["rgba(255,255,255,.09)", "rgba(0,0,0,.1)", "rgba(70,60,50,.12)"], 1, 4); for (let i = 0; i < 9; i++) { const x = rnd(0, w), y = rnd(0, h), r = rnd(20, 80), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(35,32,34,.28)"); g.addColorStop(1, "rgba(35,32,34,0)"); c.fillStyle = g; c.fillRect(0, 0, w, h); } c.strokeStyle = "rgba(20,20,24,.5)"; c.lineWidth = 3; c.strokeRect(0, 0, w, h); });
  const topM = new THREE.MeshStandardMaterial({ map: conc, roughness: 0.92 }), sideM = mat(0x5b5a5c, 0.95), g = group(), [HX, HZ] = A.hole;
  const slab = (x0, x1, z0, z1) => {
    const w = x1 - x0, d = z1 - z0, geo = new THREE.BoxGeometry(w, 1.6, d), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + (x0 + x1) / 2) / 5, (p.getZ(i) + (z0 + z1) / 2) / 5);
    const o = new THREE.Mesh(geo, [sideM, sideM, topM, sideM, sideM, sideM]); o.position.set((x0 + x1) / 2, -0.8, (z0 + z1) / 2); o.receiveShadow = o.castShadow = true; g.add(o);
  };
  slab(-A.hw, -HX, -A.hd, A.hd); slab(HX, A.hw, -A.hd, A.hd); slab(-HX, HX, HZ, A.hd); slab(-HX, HX, -A.hd, -HZ);
  // varoitusraidat veden rajassa
  const hz = (n) => new THREE.MeshStandardMaterial({ map: tex(64, 64, (c) => { c.fillStyle = "#e9b32f"; c.fillRect(0, 0, 64, 64); c.fillStyle = "#26221f"; c.beginPath(); c.moveTo(0, 0); c.lineTo(32, 0); c.lineTo(0, 32); c.fill(); c.beginPath(); c.moveTo(64, 0); c.lineTo(64, 32); c.lineTo(32, 64); c.lineTo(0, 64); c.fill(); }, n, 1), roughness: 0.8 });
  const strip = (L, x, z, r) => { const o = box(L, 0.04, 0.32, hz(Math.round(L / 0.32)), x, 0.01, z); o.rotation.y = r; o.castShadow = false; g.add(o); };
  for (const s of [-1, 1]) { strip(2 * A.hw, 0, s * (A.hd - 0.16), 0); strip(2 * A.hd - 0.64, s * (A.hw - 0.16), 0, PI / 2); strip(2 * HX + 0.64, 0, s * (HZ + 0.16), 0); strip(2 * HZ, s * (HX + 0.16), 0, PI / 2); }
  // meri
  const sea = new THREE.PlaneGeometry(150, 110, 100, 74); sea.rotateX(-PI / 2); const seaM = mesh(sea, new THREE.MeshStandardMaterial({ color: 0x1f5663, roughness: 0.22, metalness: 0.25, flatShading: true }), 0, -1.15, 0); seaM.castShadow = false; g.add(seaM);
  const wave = (t) => { const p = sea.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 0.1 * Math.sin(x * 0.9 + t * 1.1) + 0.09 * Math.sin(z * 1.2 - t * 0.9 + x * 0.4)); } p.needsUpdate = true; };
  wave(0); A.ground = g;
  const cols = [[0xc4532f, "POSSU LINE"], [0x2f8a78, "KÄRSÄ OY"]];
  add("container", () => container(...cols[0]), -9.8, -5.6, 0.05, { w: 5, d: 2.1, h: 2.2 }); add("container", () => container(...cols[1]), 15.9, -7.4, 1.5, { w: 5, d: 2.1, h: 2.2 });
  const [wd, fr] = crateMats(), cr = () => crate(1.2, wd, fr), CB = { w: 1.2, d: 1.2, h: 1.2 };
  add("crate", cr, -6.6, 6.4, 0.15, CB); add("crate", cr, -8.2, 7.1, 0.7, CB);
  const red = mat(0xc22f2a, 0.4, { metalness: 0.3 }), ring = mat(0x8d1f1d, 0.45, { metalness: 0.3 }), yel = mat(0xf2c230, 0.6);
  const barrel = () => { const b = group(cyl(0.44, 1.25, red, 0, 0.625, 0), cyl(0.36, 0.03, ring, 0, 1.25, 0), cyl(0.07, 0.05, yel, 0.18, 1.28, 0)); for (const y of [0.03, 0.42, 0.84, 1.22]) b.add(cyl(0.47, 0.05, ring, 0, y, 0)); for (const k of [0, PI]) b.add(mesh(new THREE.CylinderGeometry(0.446, 0.446, 0.28, 12, 1, true, k - 0.5, 1), yel, 0, 0.63, 0)); return b; };
  add("barrel", barrel, -5.2, 7.3, 0, { r: 0.47, h: 1.25 }); add("barrel", barrel, -4.8, 6.2, 1, { r: 0.47, h: 1.25 });
  const pw = new THREE.MeshStandardMaterial({ map: planks("#c49a63", "rgba(45,20,4,.3)", 1), roughness: 0.9 });
  add("pallet", () => { const o = group(); for (let k = 0; k < 3; k++) { const p = group(); for (let i = 0; i < 6; i++) p.add(box(2.2, 0.06, 0.24, pw, 0, 0.24, -0.72 + i * 0.29)); for (const x of [-1, 0, 1]) p.add(box(0.16, 0.18, 1.7, pw, x, 0.12, 0)); p.position.set(rnd(-0.06, 0.06), k * 0.28, 0); p.rotation.y = rnd(-0.07, 0.07); o.add(p); } return o; }, -5.8, -5.4, 1.6, { w: 2.2, d: 1.7, h: 0.84 });
  add("plank", () => { const o = group(); for (let i = 0; i < 4; i++) o.add(box(0.36, 0.09, 2 * HZ + 1.1, pw, -0.57 + i * 0.38, 0.05, rnd(-0.12, 0.12))); return o; }, 0, 0, 0, { w: 1.5, d: 2 * HZ + 1.1, h: 0 }, true);
  const iron = mat(0x2b2b31, 0.5, { metalness: 0.4 }); for (const s of [-1, 1]) for (const x of [-15, -7.5, 0, 7.5, 15]) if (x || s > 0) { const b = lathe([[0, 0], [0.26, 0], [0.24, 0.1], [0.17, 0.16], [0.17, 0.42], [0.3, 0.52], [0.28, 0.66], [0, 0.7]], iron, 24); b.position.set(x * s, 0, s * (A.hd - 0.65)); g.add(b); }
  // nosturi: masto takareunalla, taakka roikkuu altaan päällä
  const cy = mat(0xe3a52b, 0.5, { metalness: 0.2 }), top = 7.2, reach = A.hd + 0.4, mast = group(), arm = group();
  for (const a of [-0.35, 0.35]) for (const b of [-0.35, 0.35]) mast.add(box(0.1, top, 0.1, cy, a, top / 2, b));
  for (let i = 0; i < 8; i++) { const y = i * 0.9, s = i % 2 ? 1 : -1; for (const k of [-0.35, 0.35]) mast.add(beam(V(-0.35 * s, y, k), V(0.35 * s, y + 0.9, k), 0.06, cy), beam(V(k, y, -0.35 * s), V(k, y + 0.9, 0.35 * s), 0.06, cy)); }
  mast.add(box(1.3, 1.0, 1.3, sideM, 0, -0.5, 0)); arm.add(box(0.9, 0.8, 0.95, cy, 0, 0.4, 0), box(0.92, 0.36, 0.5, mat(0x9fd0dc, 0.15), 0, 0.48, 0.26), box(0.9, 0.7, 0.9, iron, 0, 0.65, -1.9));
  for (const x of [-0.22, 0.22]) arm.add(beam(V(x, 0.9, -2.1), V(x, 0.9, reach + 0.7), 0.09, cy)); arm.add(beam(V(0, 1.3, -1.6), V(0, 1.3, reach + 0.5), 0.09, cy));
  for (let i = 0; i < reach + 2; i++) { const z = -1.6 + i * 1.0, s = i % 2 ? 1 : -1; arm.add(beam(V(-0.22 * s, 0.9, z), V(0, 1.3, z + 0.5), 0.05, cy), beam(V(0.22 * s, 0.9, z + 1), V(0, 1.3, z + 0.5), 0.05, cy)); }
  arm.position.y = top; const rope = cyl(0.03, top + 0.9 - 2.9, iron, 0, (top + 0.9 + 2.9) / 2 - top, reach), hook = group(crate(1.6, wd, fr)); hook.position.set(0, 1.0 - top, reach);
  for (const a of [-0.7, 0.7]) for (const b of [-0.7, 0.7]) hook.add(beam(V(a, 1.6, b), V(0, 2.05, 0), 0.035, iron)); arm.add(rope, hook);
  add("crane", () => group(mast, arm), 0, -reach, 0, null, true);
  const load = { key: "crane", x: 0, z: 0, rot: 0, w: 1.6, d: 1.6, h: 2.6, lift: 1 }; A.items.push(load);
  A.tick = (t, turn = t) => { wave(t); const s = Math.sin(turn * 0.28) * 0.26; arm.rotation.y = s; load.x = Math.sin(s) * reach; load.z = Math.cos(s) * reach - reach; load.rot = s; };
}

// ==== Ei kenenkään maa ====
const CRATERS = [[0, 0, 3.7, 1.3], [-9.6, -2.2, 2.4, 0.85], [9.6, 2.2, 2.4, 0.85], [5.4, -8.4, 2.0, 0.65], [-5.4, 8.4, 2.0, 0.65]];
const TRENCH = [[-14.2, 3.6], [-10.4, 6.6]];   // vasemman puolen juoksuhauta; oikea on peilikuva
const segD = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
function mudH(x, z) {
  let y = 0.05 * Math.sin(x * 1.7 + z * 0.6) * Math.cos(z * 1.4) + 0.03 * Math.sin(x * 3.1 - z * 2.3);
  for (const [cx, cz, r, d] of CRATERS) { const k = Math.hypot(x - cx, z - cz) / r; if (k < 1.5) y += k < 1 ? -d * (1 - k * k) + 0.2 * k * k : 0.2 * (1 - smooth(1, 1.5, k)); }
  for (const s of [-1, 1]) { const d = segD(x * s, z * s, ...TRENCH); y -= 0.8 * (1 - smooth(0.75, 1.2, d)); }
  return y;
}
function sandbags(L, rows, m, bend = 0) {
  const g = group(), geo = new THREE.SphereGeometry(0.5, 14, 10), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const f = (v, e) => Math.sign(v) * Math.abs(v * 2) ** e * 0.5; p.setXYZ(i, f(p.getX(i), 0.55), f(p.getY(i), 0.8), f(p.getZ(i), 0.6)); } geo.computeVertexNormals();
  for (let y = 0; y < rows; y++) { const n = Math.round(L / 0.8) - y; for (let i = 0; i < n; i++) for (const d of y === rows - 1 ? [0] : [-0.24, 0.24]) { const x = (i - (n - 1) / 2) * 0.8, b = mesh(geo, m[Math.floor(rnd(0, m.length))], x, 0.16 + y * 0.29, d + bend * x * x); b.scale.set(0.86, 0.36, 0.52); b.rotation.set(rnd(-0.06, 0.06), rnd(-0.12, 0.12) - 2 * bend * x, rnd(-0.05, 0.05)); g.add(b); } }
  return g;
}
function front(A, add) {
  const dirt = tex(512, 512, (c, w, h) => { c.fillStyle = "#d9d5cf"; c.fillRect(0, 0, w, h); speckle(c, w, h, 9000, ["rgba(255,255,255,.2)", "rgba(40,25,15,.18)", "rgba(80,60,45,.2)"], 1, 6); for (let i = 0; i < 60; i++) { c.strokeStyle = "rgba(50,32,20,.2)"; c.lineWidth = rnd(1, 4); const x = rnd(0, w), y = rnd(0, h); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + rnd(-40, 40), y + rnd(-40, 40), x + rnd(-70, 70), y + rnd(-70, 70)); c.stroke(); } });
  const M1 = new THREE.Color(0x7d6750), M2 = new THREE.Color(0x66553f), BURN = new THREE.Color(0x3b3029), MOSS = new THREE.Color(0x6d6c45);
  A.ground = terrain(A, dirt, (c, x, z) => { c.copy(M1).lerp(M2, 0.5 + 0.5 * Math.sin(x * 1.1 + z * 0.8)); c.lerp(MOSS, smooth(0.35, 0.9, Math.sin(x * 0.55 + 1) * Math.cos(z * 0.7 - 0.4)) * 0.6); let k = 0; for (const [cx, cz, r] of CRATERS) k = Math.max(k, smooth(1.25, 0.35, Math.hypot(x - cx, z - cz) / r)); c.lerp(BURN, k * 0.45); }, [[0, 0x5a4734, 0], [-0.3, 0x4a3828, 0.03], [-0.65, 0x3a2b20, -0.05], [-1, 0x2a1f19, -0.3]], 1.9);
  const bags = [0xb59f73, 0xa8936a, 0xc0ab80].map((c) => mat(c, 1));
  add("bags", () => sandbags(4.8, 4, bags, 0.05), -10.6, 3.1, -0.67 + PI, { w: 4.6, d: 1.0, h: 1.12 }); add("bags", () => sandbags(3.2, 3, bags), 5.6, 5.6, 0.75, { w: 3.1, d: 1.0, h: 0.85 });
  const iron = mat(0x59504a, 0.6, { metalness: 0.4 });
  const hog = () => { const g = group(); for (const [x, y, z] of [[1, 1, 0.25], [-1, 1, 0.3], [0.1, 1, -1.2]]) { const d = V(x, y, z).normalize().multiplyScalar(1.12), b = beam(d.clone().negate(), d, 0.17, iron); b.scale.x = 0.35; const f = beam(d.clone().negate(), d, 0.17, iron); f.scale.y = 0.3; g.add(b, f); } g.position.y = 0.76; return group(g); };
  add("hedgehog", hog, 15.4, 1.2, 1, { r: 0.9, h: 1.5, thin: true }); add("hedgehog", hog, -4.4, -10.0, 1.4, { r: 0.9, h: 1.5, thin: true });
  add("wire", () => { const g = group(), L = 4.4, p = []; for (let i = 0; i <= 420; i++) { const t = i / 420, a = t * 2 * PI * 11; p.push(V((t - 0.5) * L, 0.48 + Math.sin(a) * 0.42, Math.cos(a) * 0.42)); } g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 700, 0.018, 5), mat(0x8c8580, 0.4, { metalness: 0.6 })));
    const w = mat(0x5c4530, 1); for (const x of [-L / 2, 0, L / 2]) g.add(beam(V(x, -0.2, -0.62), V(x, 1.0, 0.35), 0.1, w), beam(V(x, -0.2, 0.62), V(x, 1.0, -0.35), 0.1, w)); return g; }, 11.8, 7.4, 0.5, { w: 4.4, d: 1, h: 0.95, thin: true });
  const fr2 = mat(0x4b522d, 0.9), green = new THREE.MeshStandardMaterial({ map: planks("#66703f", "rgba(20,22,8,.7)", 3), roughness: 0.8 }), rope = mat(0xcdb98a, 1), brass = mat(0xd9a33a, 0.3), tip = mat(0x9c5a34, 0.4), inside = mat(0x2f331d, 1);
  // avoin arkku: lankkuseinät, pohjalla ammukset pystyssä telineessä, kansi saranoilla takareunassa ja köydet pitävät sen auki
  add("ammo", () => {
    const W = 1.7, D = 0.95, H = 0.66, t = 0.08, g = group(box(W - t, 0.06, D - t, inside, 0, 0.09, 0), box(W - 2 * t, 0.05, D - 2 * t, fr2, 0, 0.36, 0));
    for (const z of [-1, 1]) g.add(box(W, H, t, green, 0, 0.06 + H / 2, z * (D / 2 - t / 2)), box(0.12, 0.06, D + 0.04, green, z * 0.55, 0.03, 0)); for (const x of [-1, 1]) g.add(box(t, H, D - 2 * t, green, x * (W / 2 - t / 2), 0.06 + H / 2, 0));
    for (let i = 0; i < 7; i++) for (const z of [-0.19, 0.19]) { const x = -0.63 + i * 0.21; g.add(cyl(0.075, 0.5, brass, x, 0.37, z, 0.075, 14), cyl(0.07, 0.2, tip, x, 0.72, z, 0.012, 14)); }
    const top = 0.06 + H, back = -D / 2, f = 1.92, lid = new THREE.Group(); lid.position.set(0, top, back); lid.rotation.x = -f; lid.add(box(W, t, D, green, 0, t / 2, D / 2)); for (const x of [-0.5, 0.5]) lid.add(box(0.1, 0.04, D * 0.86, fr2, x, -0.01, D / 2)); g.add(lid);
    for (const x of [-1, 1]) { const px = x * (W / 2 - 0.05), c = [V(px, top, 0.12), V(px, top + 0.2, -0.2), V(px, top + Math.sin(f) * 0.62, back + Math.cos(f) * 0.62)]; g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 16, 0.018, 6), rope), box(0.05, 0.1, 0.46, green, x * (W / 2 + 0.02), 0.52, 0)); const h = mesh(new THREE.TorusGeometry(0.15, 0.028, 8, 18, PI), rope, x * (W / 2 + 0.05), 0.49, 0); h.rotation.set(PI, PI / 2, 0); g.add(h); }
    return g;
  }, 0.8, 7.4, 0.25, { w: 1.7, d: 1.0, h: 0.72 });
  // katkennut puu: runko levenee juurille, katkeamiskohta on repaleinen ja puu on sisältä vaaleaa
  const bark = mat(0x5a4537, 1, { flatShading: true }), heart = mat(0xc79a66, 0.95, { flatShading: true, side: THREE.DoubleSide });
  add("tree", () => {
    const g = group(), n = 22, rings = [[0, 0.62], [0.18, 0.5], [0.5, 0.42], [1.1, 0.38], [1.7, 0.36]], pos = [], idx = [], wob = Array.from({ length: n }, () => rnd(0.93, 1.07)), jag = Array.from({ length: n }, (_, i) => 2.05 + 0.42 * Math.cos((i / n) * 2 * PI - 0.8) + (i % 2 ? 0.16 : -0.1) + rnd(-0.08, 0.08));
    const put = (y, r, i, k = 1) => { const a = (i / n) * 2 * PI; pos.push(Math.cos(a) * r * k, y, Math.sin(a) * r * k); };
    for (const [y, r] of rings) for (let i = 0; i < n; i++) put(y, r * (y < 0.3 ? 1 + 0.16 * Math.cos(5 * (i / n) * 2 * PI) : 1), i, wob[i]); for (let i = 0; i < n; i++) put(jag[i], 0.35, i, wob[i]);
    for (let j = 0; j < rings.length; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); idx.push(a, a + n, b, b, a + n, b + n); }
    const mk = (p, ix) => { const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); q.setIndex(ix); q.computeVertexNormals(); return q; };
    g.add(mesh(mk(pos, idx), bark));
    const p2 = [], i2 = []; for (const [k, dy] of [[0.35, 0], [0.24, -0.28], [0.12, -0.12]]) for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI; p2.push(Math.cos(a) * k * wob[i], (dy ? 1.95 + 0.3 * Math.cos(a - 0.8) + dy + (i % 3) * 0.07 : jag[i]), Math.sin(a) * k * wob[i]); }
    for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); i2.push(a, a + n, b, b, a + n, b + n); } p2.push(0, 1.9, 0); for (let i = 0; i < n; i++) i2.push(2 * n + i, 3 * n, 2 * n + ((i + 1) % n)); g.add(mesh(mk(p2, i2), heart));
    for (const [a, y, l, up] of [[0.5, 1.35, 1.0, 0.55], [2.9, 1.65, 0.7, 0.5], [4.5, 0.95, 0.55, 0.3]]) { const c = V(Math.cos(a), 0, Math.sin(a)), A0 = c.clone().multiplyScalar(0.2).setY(y), B = c.clone().multiplyScalar(0.3 + l * 0.6).setY(y + up * 0.5), C = c.clone().multiplyScalar(0.3 + l).setY(y + up * 1.25); g.add(limb(A0, B, 0.12, 0.085, bark), limb(B, C, 0.085, 0.05, bark), mesh(new THREE.SphereGeometry(0.087, 8, 6), bark, B.x, B.y, B.z), limb(C, C.clone().add(C.clone().sub(B).multiplyScalar(0.12)), 0.045, 0.012, heart, 6)); }
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.1, c = V(Math.cos(a), 0, Math.sin(a)); g.add(limb(c.clone().multiplyScalar(0.35).setY(0.28), c.clone().multiplyScalar(0.8).setY(0.05), 0.17, 0.11, bark), limb(c.clone().multiplyScalar(0.78).setY(0.06), c.clone().multiplyScalar(1.2).setY(-0.12), 0.11, 0.05, bark)); }
    return g;
  }, -4.9, 1.7, 0.6, { r: 0.45, h: 2.3 });
  // juoksuhaudan pohjalankut
  const pw = new THREE.MeshStandardMaterial({ map: planks("#8a6a45", "rgba(25,12,4,.5)", 1), roughness: 1 }), [a, b] = TRENCH, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  add("trench", () => { const g = group(); for (let i = 0; i < 13; i++) { const o = box(0.22, 0.06, 1.35, pw, -len / 2 + (i * len) / 12, -0.76 + rnd(0, 0.03), 0); o.rotation.y = rnd(-0.1, 0.1); g.add(o); } return g; }, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -ang, { w: len + 1.6, d: 1.9, h: 0 }, false, 0);
  A.items.push(...CRATERS.map(([x, z, r]) => ({ key: "crater", x, z, rot: 0, r, h: 0 })));
  const wet = mat(0x3c4644, 0.06, { metalness: 0.3 }), w = puddle(2.3, wet, 0.05, 1); w.position.y = -1.0; A.ground.add(w);
  A.ground.add(scatter(new THREE.DodecahedronGeometry(0.1, 0), mat(0x857767, 1), 420, (d) => { const t = rnd(0, 6.28), r = Math.sqrt(rnd()) * (edgeR(A, t) - 0.4), x = Math.cos(t) * r, z = Math.sin(t) * r; d.position.set(x, mudH(x, z), z); d.scale.set(rnd(0.4, 1.7), rnd(0.3, 1), rnd(0.4, 1.7)); d.rotation.y = rnd(0, 6); }));
}

// ==== Aamiaispöytä ====
function kitchen(A, add) {
  const cloth = tex(256, 256, (c, w) => { c.fillStyle = "#dfd5c4"; c.fillRect(0, 0, w, w); c.fillStyle = "rgba(74,128,120,.5)"; for (const i of [0, 1]) { c.fillRect(i * 128, 0, 64, w); c.fillRect(0, i * 128, w, 64); } c.strokeStyle = "rgba(255,255,255,.2)"; c.lineWidth = 1; for (let i = 0; i < w; i += 4) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, w); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); } });
  const W1 = new THREE.Color(0xffffff);
  A.ground = terrain(A, cloth, (c) => c.copy(W1), [[0, 0xe9dfcf, 0], [-0.12, 0xe9dfcf, 0.12], [-0.8, 0xcfc4b2, 0.2], [-1, 0xb8ad9c, 0.14]], 1.6);
  const china = mat(0xe3e6e4, 0.18), rimC = mat(0x3f7f96, 0.25), coffee = mat(0x3b1d0e, 0.08), crema = mat(0xa8713a, 0.35);
  add("plate", () => {
    const g = group(lathe([[0, 0], [2.2, 0], [3.05, 0.38], [3.05, 0.44], [2.95, 0.4], [2.15, 0.1], [1.9, 0.03], [0, 0.03]], china, 72)); const r = mesh(new THREE.TorusGeometry(2.72, 0.045, 8, 80), rimC, 0, 0.33, 0); r.rotation.x = PI / 2; g.add(r);
    const egg = puddle(1.15, mat(0xc98f4a, 0.4), 0.14, 0.9); egg.position.set(-0.55, 0.08, -0.2); const e2 = egg.clone(); e2.material = mat(0xffffff, 0.3); e2.scale.setScalar(0.93); e2.position.y = 0.12; const yolk = mesh(new THREE.SphereGeometry(0.46, 28, 18), mat(0xf6a91c, 0.15), -0.6, 0.12, -0.2); yolk.scale.y = 0.6; g.add(egg, e2, yolk);
    const bt = tex(64, 256, (c) => { c.fillStyle = "#a8332a"; c.fillRect(0, 0, 64, 256); c.fillStyle = "#f0c6a4"; c.fillRect(12, 0, 9, 256); c.fillRect(36, 0, 14, 256); c.fillStyle = "#6e1d18"; c.fillRect(0, 0, 5, 256); c.fillRect(58, 0, 6, 256); }), bm = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.4, side: THREE.DoubleSide });
    for (const [x, rr] of [[0.75, 0.25], [1.3, 0.05]]) { const s = new THREE.PlaneGeometry(0.5, 2.5, 4, 40), p = s.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0.09 * Math.sin(p.getY(i) * 6.5) + 0.03 * Math.sin(p.getX(i) * 9)); s.computeVertexNormals(); s.rotateX(-PI / 2); const b = mesh(s, bm, x, 0.22, 0.05); b.rotation.y = rr; g.add(b); }
    return g;
  }, 0, 0, 0.4, { r: 3.05, h: 0.44 }, true);
  add("cup", () => {
    const g = group(lathe([[0, 0], [1.1, 0], [1.9, 0.2], [1.95, 0.26], [1.1, 0.12], [0, 0.12]], china, 56), lathe([[0, 0.12], [0.72, 0.12], [0.8, 0.22], [1.02, 0.7], [1.2, 1.4], [1.26, 2.1], [1.28, 2.25], [1.22, 2.27], [1.17, 2.1], [1.1, 1.4]], china, 56), cyl(1.13, 0.02, coffee, 0, 1.92, 0, 1.13, 48));
    for (const [y, R] of [[2.02, 1.255], [1.86, 1.245]]) { const b = mesh(new THREE.TorusGeometry(R, 0.022, 8, 56), rimC, 0, y, 0); b.rotation.x = PI / 2; g.add(b); }
    const f = mesh(new THREE.TorusGeometry(0.98, 0.07, 8, 40), crema, 0, 1.92, 0); f.rotation.x = PI / 2; f.scale.z = 0.3; const h = mesh(new THREE.TorusGeometry(0.52, 0.11, 12, 28, PI * 1.25), china, 1.22, 1.3, 0); h.rotation.z = -PI * 0.62; g.add(f, h); return g;
  }, -8.4, 3.8, 0.7, { r: 1.3, h: 2.25 });
  const face = tex(512, 672, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#f7c33c"); g.addColorStop(1, "#ee8a2c"); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = "#fff4d6"; c.beginPath(); c.arc(w / 2, 430, 190, 0, 7); c.fill(); c.fillStyle = "#8c2a1c"; c.font = "800 104px 'Baloo 2', sans-serif"; c.textAlign = "center"; c.fillText("POSSU", w / 2, 118); c.fillText("MUROT", w / 2, 208);
    c.fillStyle = "#e0738f"; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(w / 2 + s * 120, 385); c.lineTo(w / 2 + s * 112, 275); c.lineTo(w / 2 + s * 40, 320); c.fill(); } c.fillStyle = "#f48fa8"; c.beginPath(); c.arc(w / 2, 430, 132, 0, 7); c.fill(); c.fillStyle = "#e0738f"; c.beginPath(); c.ellipse(w / 2, 462, 56, 42, 0, 0, 7); c.fill();
    c.fillStyle = "#2a0f17"; for (const s of [-1, 1]) { c.beginPath(); c.arc(w / 2 + s * 58, 400, 14, 0, 7); c.fill(); c.beginPath(); c.ellipse(w / 2 + s * 20, 462, 9, 14, 0, 0, 7); c.fill(); }
    c.fillStyle = "#d99a3a"; for (let i = 0; i < 16; i++) { c.beginPath(); c.arc(40 + i * 29, 640 + 14 * Math.sin(i * 2.1), 22, 0, 7); c.fill(); }
  });
  const fm = new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }), sm = mat(0xee9a30, 0.65), tm = mat(0xf7c33c, 0.65);
  add("cereal", () => { const o = new THREE.Mesh(new THREE.BoxGeometry(2.7, 3.5, 1.0), [sm, sm, tm, sm, fm, fm]); o.position.y = 1.75; o.castShadow = o.receiveShadow = true; const lid = box(2.6, 0.05, 0.55, tm, 0, 3.62, -0.55); lid.rotation.x = 0.6; return group(o, lid); }, 13.0, 2.6, -0.95, { w: 2.7, d: 1.0, h: 3.5 });
  const sug = new THREE.MeshStandardMaterial({ map: tex(128, 128, (c) => { c.fillStyle = "#fbf9f4"; c.fillRect(0, 0, 128, 128); speckle(c, 128, 128, 1500, ["#ffffff", "#e2ddd2", "#efece4"], 1, 3); }), roughness: 0.7 });
  const cube = (x, y, z, r) => { const o = rbox(0.8, 0.8, 0.8, 0.06, sug, y); o.position.x = x; o.position.z = z; o.rotation.y = r; return o; };
  add("sugar", () => group(cube(-0.84, 0, 0, 0.05), cube(0, 0, 0.05, -0.06), cube(0.86, 0, -0.03, 0.1), cube(-0.4, 0.8, 0, 0.12)), 6.0, 7.2, 0.3, { w: 2.6, d: 0.9, h: 1.2 });
  const crumb = tex(256, 256, (c) => { c.fillStyle = "#d8a45c"; c.fillRect(0, 0, 256, 256); speckle(c, 256, 256, 2600, ["#e9c07e", "#b87c37", "#f0d19a", "#c68d47"], 2, 7); }, 0.4, 0.4), bread = new THREE.MeshStandardMaterial({ map: crumb, roughness: 1 }), crust = mat(0x8a4f1f, 0.9);
  add("toast", () => { const s = new THREE.Shape(); s.moveTo(-1.05, -1.1); s.lineTo(1.05, -1.1); s.quadraticCurveTo(1.18, -1.1, 1.15, -0.9); s.lineTo(1.1, 0.35); s.bezierCurveTo(1.55, 0.6, 1.3, 1.25, 0.7, 1.2); s.quadraticCurveTo(0, 1.32, -0.7, 1.2); s.bezierCurveTo(-1.3, 1.25, -1.55, 0.6, -1.1, 0.35); s.lineTo(-1.15, -0.9); s.quadraticCurveTo(-1.18, -1.1, -1.05, -1.1);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 10 }), lean = 0.25, T = 0.36, L = 1.15, flat = (z) => { const o = mesh(geo, [bread, crust], 0, 0.05, z); o.rotation.x = -PI / 2; return o; };
    // toinen siivu on pöydällä, toinen nojaa sen reunaan: alareuna pöydässä, painopiste tukien välissä
    const b = new THREE.Group(); b.add(flat(-L)); b.rotation.set(lean, 0.1, 0, "YXZ"); b.position.z = L + T / Math.tan(lean); const g = group(flat(0), b); g.children.forEach((o) => (o.position.z -= 0.65)); return group(g); }, -13.4, 7.6, 2.4, { w: 2.5, d: 3.8, h: 0.95 });
  const butter = mat(0xf5d566, 0.28), foil = mat(0xbfd3d6, 0.2), smear = mat(0xf7de85, 0.12);
  add("butter", () => { const g = group(rbox(2.1, 0.85, 1.05, 0.08, butter, 0.11)); g.add(rbox(3.0, 0.12, 1.85, 0.05, foil)); for (const k of [-1, 1]) { const u = rbox(3.0, 0.2, 0.12, 0.05, foil), v = rbox(0.12, 0.2, 1.85, 0.05, foil); u.position.z = k * 0.87; v.position.x = k * 1.44; g.add(u, v); } const p = puddle(1.5, smear, 0.12, 0.42); p.position.set(-2.6, 0.03, 0.2); g.add(p); return g; }, 13.2, 9.0, 0.12, { w: 2.9, d: 1.7, h: 0.9 });
  const jam = new THREE.MeshPhysicalMaterial({ color: 0x9c1230, roughness: 0.08, clearcoat: 1 });
  add("jam", () => { const g = group(puddle(1.45, jam)); for (let i = 0; i < 9; i++) { const a = rnd(0, 6.28), r = rnd(0.2, 1.0), b = mesh(new THREE.SphereGeometry(rnd(0.09, 0.2), 14, 10), jam, Math.cos(a) * r, 0.04, Math.sin(a) * r * 0.7); b.scale.y = 0.5; g.add(b); } return g; }, -1.6, -7.6, 0.2, { r: 1.45, h: 0 });
  A.ground.add(scatter(new THREE.DodecahedronGeometry(0.06, 0), mat(0xb77a35, 1), 130, (d, i) => { const s = i % 2 ? 1 : -1, a = rnd(0, 6.28), r = 1.2 + rnd() * 2; d.position.set(s * -13.4 + Math.cos(a) * r, 0.03, s * 7.6 + Math.sin(a) * r); if (Math.abs(d.position.z) > 11 || Math.abs(d.position.x) > 17) d.scale.setScalar(0); else d.scale.setScalar(rnd(0.4, 1.4)); }));
}

// ==== Tiedot ====
// cover: 0 ei suojaa, 1 matala (makaava possu on piilossa, seisova näkee yli), 2 korkea
const flat = () => 0;
export const ARENAS = [
  { id: "takapiha", name: "Takapiha", hw: 18, hd: 12, n: 4.5, h: flat, build: farm, area: null,
    idea: "Helppo ensimmäinen kenttä. Aita pitää possut kentällä, vain sivuporteista voi pudota. Traktori katkaisee keskilinjan.",
    sky: "radial-gradient(ellipse 80% 80% at 50% 25%, #e9b779 0%, #b8744f 42%, #4d2b2c 100%)", hemi: [0xffe9c8, 0x4b5a2c, 0.62], sun: [0xffdca6, 0.95, [-9, 13, 7]],
    parts: {
      tractor: ["Traktori", 2, "Ei rikkoudu", "Kentän keskellä. Korkea seinä, jota ei saa ammuttua pois."],
      hay: ["Heinäpaali", 2, "Kestää 12", "Pehmeä: possu jää siihen, mihin osuu. Palaa liekistä."],
      crate: ["Puulaatikko", 1, "Kestää 8", "Hajoaa ja sirpaleet tekevät 1 vahinkoa vieressä."],
      trough: ["Kaukalo", 1, "Ei rikkoudu", "Pitkä ja matala. Vesi sammuttaa palavan possun."],
      mud: ["Mutalätäkkö", 0, "", "Pysäyttää liu'un heti. Hyvä kohta tarkalle heitolle."],
    },
    pigs: [["me", -10.8, 6.6, 0.9, 0], ["me", 5.4, 3.2, 2.2, 1], ["ai", 10.6, -7.4, 3.7, 1], ["ai", -3.4, -5.6, 5.6, 0]] },
  { id: "satama", name: "Satama", hw: 18.5, hd: 12.5, n: 60, h: flat, build: harbour,
    idea: "Vaarallinen kenttä. Reunoilla ei ole aitaa ja keskellä on avoin allas: pitkä tai lyhyt heitto päätyy mereen.",
    sky: "linear-gradient(#0d1a2c 0%, #1d3a4c 60%, #14303a 100%)", hemi: [0xbcd8ee, 0x1a2a34, 0.6], sun: [0xffe2b8, 0.85, [8, 14, 6]], hole: [3.6, 2],
    parts: {
      container: ["Kontti", 2, "Ei rikkoudu", "Pitkä seinä. Katolle voi heittää, ja sieltä näkee kaiken."],
      crane: ["Nosturin taakka", 2, "Ei rikkoudu", "Liikkuu altaan päällä joka vuorolla ja avaa tai sulkee keskilinjan."],
      barrel: ["Öljytynnyri", 1, "Kestää 3", "Räjähtää: 6 vahinkoa 2,5 säteellä. Heittää possut ilmaan."],
      crate: ["Puulaatikko", 1, "Kestää 8", "Räjähdys työntää laatikkoa. Voi pudota mereen."],
      pallet: ["Lavapino", 1, "Kestää 6", "Porras kontin katolle: lavalta possu ponnahtaa ylös."],
      plank: ["Lankkusilta", 0, "Kestää 6", "Ainoa kuiva reitti altaan yli. Katkeaa räjähdyksestä."],
    },
    pigs: [["me", -12.2, 0.6, 0.5, 0], ["me", 9.8, 8.9, 3.0, 1], ["ai", 11.4, -4.0, 3.6, 0], ["ai", -6.4, -0.9, 5.9, 1]] },
  { id: "rintama", name: "Ei kenenkään maa", hw: 18.5, hd: 12.4, n: 2.7, h: mudH, build: front,
    idea: "Kuoppainen kenttä. Possu vierii kraatterin pohjalle, ja siellä se on suojassa mutta näkee huonosti ulos.",
    sky: "radial-gradient(ellipse 90% 80% at 50% 15%, #8f8a80 0%, #5d5550 45%, #241d1d 100%)", hemi: [0xe6e6e0, 0x4a3c30, 0.68], sun: [0xfff0dc, 0.7, [-7, 12, -5]],
    parts: {
      crater: ["Kraatteri", 1, "", "Seinämä vierittää possun pohjalle. Kranaatti osuu silti."],
      trench: ["Juoksuhauta", 1, "", "Makaava possu katoaa kokonaan. Kapea, joten vaatii tarkan heiton."],
      bags: ["Hiekkasäkit", 1, "Kestää 14", "Paras matala suoja. Luodit eivät mene läpi."],
      hedgehog: ["Panssarieste", 0, "Ei rikkoudu", "Pysäyttää possun, mutta luodit menevät välistä."],
      wire: ["Piikkilanka", 0, "Kestää 5", "2 vahinkoa ja possu jää kiinni. Palaa poikki liekistä."],
      ammo: ["Ammusarkku", 1, "Kestää 4", "Vieressä oleva possu ampuu yhden laukauksen lisää."],
      tree: ["Katkennut puu", 2, "Kestää 10", "Kapea korkea suoja kraatterin reunalla."],
    },
    pigs: [["me", -12.3, 5.1, -0.67, 1], ["me", 6.8, 8.0, 1.3, 0], ["ai", 12.3, -5.1, 2.47, 0], ["ai", -9.6, -2.2, 5.8, 1]] },
  { id: "aamiainen", name: "Aamiaispöytä", hw: 18, hd: 12, n: 6, h: flat, build: kitchen,
    idea: "Liukas kenttä. Voi liu'uttaa, hillo pysäyttää ja lautasen reuna vierittää possun pekonin viereen. Pöydän reunalta putoaa.",
    sky: "radial-gradient(ellipse 80% 85% at 50% 20%, #f1d9b8 0%, #b98d6d 48%, #523a35 100%)", hemi: [0xfff6e8, 0x8a7058, 0.6], sun: [0xfff0d6, 0.68, [-8, 13, 5]],
    parts: {
      plate: ["Lautanen", 0, "Ei rikkoudu", "Kalteva reuna vierittää possun keskelle, kaikkien näkyville."],
      cup: ["Kahvikuppi", 2, "Kestää 16", "Rikkoutuessaan kahvi polttaa: 2 vahinkoa vieressä oleville."],
      cereal: ["Muropaketti", 2, "Kaatuu", "Räjähdys kaataa sen. Alle jäävä possu ottaa 4 vahinkoa."],
      sugar: ["Sokeripalat", 1, "Kestää 5 / pala", "Hajoavat yksi kerrallaan, joten suoja kuluu."],
      toast: ["Paahtoleivät", 1, "Kestää 8", "Nojaava siivu on hyppyri: possu ponnahtaa eteenpäin."],
      butter: ["Voipaketti", 1, "Ei rikkoudu", "Vieressä voita: possu liukuu kaksi kertaa pidemmälle."],
      jam: ["Hillo", 0, "", "Tahmea. Possu jää siihen asentoon, jossa se osuu."],
    },
    pigs: [["me", -8.6, 8.2, 0.3, 0], ["me", 9.4, 3.4, 2.4, 1], ["ai", 9.6, -7.6, 3.4, 1], ["ai", -8.6, -2.6, 5.5, 0]] },
];

export const inArena = (A, x, z, m = 0) => {
  if (A.hole && Math.abs(x) < A.hole[0] + m && Math.abs(z) < A.hole[1] + m) return false;
  return Math.hypot(x, z) < edgeR(A, Math.atan2(z, x)) - m;
};
export const hits = (o, x, z, m = 0) => {
  const dx = x - o.x, dz = z - o.z; if (o.r) return dx * dx + dz * dz < (o.r + m) ** 2;
  const c = Math.cos(o.rot), s = Math.sin(o.rot); return Math.abs(c * dx - s * dz) < o.w / 2 + m && Math.abs(s * dx + c * dz) < o.d / 2 + m;
};
export const outline = (A, n = 120) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * PI, r = edgeR(A, a); return [Math.cos(a) * r, Math.sin(a) * r]; });

// Väljä heittopaikka: säteellä LAND ei ole mitään, mihin possu törmäisi, eikä reunaa. Paikat haetaan suojien vierestä.
export const LAND = 3;
export function room(A, x, z, max = 8) {
  const solid = (A.solid ||= A.items.filter((o) => o.h > 0.5));
  for (let r = 0; r < max; r += 0.25) for (let k = 0; k < 24; k++) { const X = x + Math.cos(k * 0.2618) * r, Z = z + Math.sin(k * 0.2618) * r; if (!inArena(A, X, Z) || solid.some((o) => hits(o, X, Z))) return r; }
  return max;
}
function landings(A) {
  const c = []; let n = 0, ok = 0;
  for (let x = -A.hw; x < A.hw; x += 0.4) for (let z = -A.hd; z < A.hd; z += 0.4) {
    if (!inArena(A, x, z)) continue; n++; const r = room(A, x, z); if (r < LAND) continue; ok++;
    const near = Math.min(...A.solid.filter((o) => !o.thin && o.key !== "crane").map((o) => Math.hypot(o.x - x, o.z - z))); if (z > 0 || (z > -0.2 && x > 0)) c.push([near, x, z]);
  }
  A.free = ok / n; A.spots = [];
  for (const [near, x, z] of c.sort((a, b) => a[0] - b[0])) if (near < 6 && [[x, z], [-x, -z]].every(([a, b]) => A.spots.every(([p, q]) => Math.hypot(a - p, b - q) > 2 * LAND)) && Math.hypot(x, z) > LAND - 0.5) A.spots.push([x, z], [-x, -z]);
}

// Rakentaa kentän kerran. items: esineiden pohjat ja korkeudet näkyvyyttä ja pikkukarttaa varten.
export function buildArena(A) {
  if (A.root) return A.root;
  seed = 7; A.items = []; A.root = new THREE.Group(); const objs = new THREE.Group();
  A.build(A, (key, make, x, z, rot, size, single = false, y0 = null) => {
    for (const s of single ? [1] : [1, -1]) {
      const o = make(), px = x * s, pz = z * s, r = rot + (s < 0 ? PI : 0);
      o.position.x += px; o.position.z += pz; o.position.y += y0 ?? A.h(px, pz); o.rotation.y += r; o.userData.key = key; objs.add(o);
      if (size) A.items.push({ key, x: px, z: pz, rot: r, y: y0 ?? A.h(px, pz), node: o, ...size });
    }
  });
  A.root.add(A.ground, objs); A.objs = objs;
  let n = 0; const N = 40000; for (let i = 0; i < N; i++) if (inArena(A, ((i % 200) / 100 - 1) * A.hw, (Math.floor(i / 200) / 100 - 1) * A.hd)) n++;
  A.area = (n / N) * 4 * A.hw * A.hd; landings(A);
  return A.root;
}
