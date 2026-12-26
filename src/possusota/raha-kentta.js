// Raha-areenan ulkonäkö: jättikolikko, jonka renkaat ovat kuparia, hopeaa ja kultaa. Alla on kasa kolikoita.
import * as THREE from "../vendor/three.module.js";
import { makePigMesh } from "../js/pig-model.js";
import { STYLES, poseQuat } from "./heitto.js";
import * as L from "./lava.js";
import { R, RINGS } from "./raha-saannot.js";

const PI = Math.PI, W = 2048, K = W / 2 / R, { V, wq } = L;
let seed = 5; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
const METALS = [["#f4bd3f", "#fff0b0", "#a8691a"], ["#b4bcc8", "#f4f8ff", "#6b7482"], ["#b9683c", "#f3b186", "#6a321b"]];   // pohja, valo, varjo: kulta, hopea, kupari

function face() {
  const c = document.createElement("canvas"); c.width = c.height = W; const x = c.getContext("2d"), m = W / 2, disc = (r, f) => { x.fillStyle = f; x.beginPath(); x.arc(m, m, r * K, 0, 2 * PI); x.fill(); };
  for (let i = 2; i >= 0; i--) {
    const { r } = RINGS[i], r0 = i ? RINGS[i - 1].r : 0, [base, hi, lo] = METALS[i]; disc(r, base); x.save(); x.beginPath(); x.arc(m, m, r * K, 0, 2 * PI); x.clip();
    // sorvatun metallin kiilto: valoviuhkat ja hienot urat
    for (let k = 0; k < 720; k++) { const a = (k / 720) * 2 * PI, w = Math.max(0, Math.cos(2 * (a - 0.95))) ** 5, d = Math.max(0, Math.cos(2 * (a - 0.95 - PI / 2))) ** 4; x.fillStyle = w > d ? hi : lo; x.globalAlpha = Math.max(w * 0.42, d * 0.2); x.beginPath(); x.moveTo(m, m); x.arc(m, m, r * K, a, a + 0.0105); x.fill(); }
    for (let q = r0 * K; q < r * K; q += rnd(3, 8)) { x.globalAlpha = rnd(0.03, 0.12); x.strokeStyle = rnd() > 0.5 ? hi : lo; x.lineWidth = rnd(0.8, 2); x.beginPath(); x.arc(m, m, q, 0, 2 * PI); x.stroke(); }
    x.restore(); x.globalAlpha = 1;
  }
  // helmireuna
  for (let k = 0; k < 96; k++) { const a = (k / 96) * 2 * PI, px = m + Math.cos(a) * (R - 0.42) * K, py = m + Math.sin(a) * (R - 0.42) * K; for (const [dx, f] of [[4, METALS[2][2]], [-3, METALS[2][1]], [0, METALS[2][0]]]) { x.fillStyle = f; x.beginPath(); x.arc(px + dx, py + dx, 15, 0, 2 * PI); x.fill(); } }
  // Kohonumerot. Kamera katsoo viistosta, joten luvut on venytetty syvyyssuunnassa.
  x.textAlign = "center"; x.textBaseline = "alphabetic"; const num = (t, px, pz, size, [base, hi, lo]) => { x.save(); x.translate(m + px * K, m + pz * K); x.scale(1, 1.35); x.font = `800 ${size * K}px 'Baloo 2'`; const h = x.measureText(t), y = (h.actualBoundingBoxAscent - h.actualBoundingBoxDescent) / 2; for (const [d, f] of [[9, lo], [-6, hi], [0, base]]) { x.fillStyle = f; x.fillText(t, d, y + d); } x.restore(); };
  num("5", 0, 0, 3.6, METALS[0]); for (const s of [-1, 1]) { num("3", s * 4.35, 0, 2.5, METALS[1]); num("1", s * 7.65, 0, 2.3, METALS[2]); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 16; return t;
}
// Kevyt normaalikartta: numerot, helmet ja renkaiden urat nousevat pinnasta. Pystysuunta on käännetty tahallaan: valo tulee edestä,
// ja alhaalta valaistu kohouma näyttäisi kuopalta. Näin se saa valonsa ylhäältä kuten maalattu varjostus.
function reliefMap() {
  const w = 1024, k = w / 2 / R, m = w / 2, c = document.createElement("canvas"); c.width = c.height = w; const x = c.getContext("2d"), g = (v) => `rgb(${v},${v},${v})`, ring = (r, t, v) => { x.strokeStyle = g(v); x.lineWidth = t * k; x.beginPath(); x.arc(m, m, r * k, 0, 2 * PI); x.stroke(); }; x.fillStyle = g(110); x.fillRect(0, 0, w, w);
  for (const r of [RINGS[0].r, RINGS[1].r]) { ring(r - 0.24, 0.07, 60); ring(r + 0.24, 0.07, 60); } ring(R - 0.8, 0.08, 60);
  for (let i = 0; i < 96; i++) { const a = (i / 96) * 2 * PI; x.fillStyle = g(200); x.beginPath(); x.arc(m + Math.cos(a) * (R - 0.42) * k, m + Math.sin(a) * (R - 0.42) * k, 15 * (w / W), 0, 2 * PI); x.fill(); }
  x.fillStyle = g(230); x.textAlign = "center"; x.textBaseline = "alphabetic"; const num = (t, px, size) => { x.save(); x.translate(m + px * k, m); x.scale(1, 1.35); x.font = `800 ${size * k}px 'Baloo 2'`; const h = x.measureText(t); x.fillText(t, 0, (h.actualBoundingBoxAscent - h.actualBoundingBoxDescent) / 2); x.restore(); }; num("5", 0, 3.6); for (const q of [-1, 1]) { num("3", q * 4.35, 2.5); num("1", q * 7.65, 2.3); }
  const d = x.getImageData(0, 0, w, w).data; let h = new Float32Array(w * w); for (let i = 0; i < h.length; i++) h[i] = d[i * 4] / 255;
  for (let p = 0; p < 3; p++) { const t = new Float32Array(h.length); for (let y = 1; y < w - 1; y++) for (let u = 1; u < w - 1; u++) { const i = y * w + u; t[i] = (h[i] * 4 + (h[i - 1] + h[i + 1] + h[i - w] + h[i + w]) * 2 + h[i - w - 1] + h[i - w + 1] + h[i + w - 1] + h[i + w + 1]) / 16; } h = t; }   // pyöristetyt reunat
  const im = x.createImageData(w, w), o = im.data; for (let y = 0, i = 0; y < w; y++) for (let u = 0; u < w; u++, i++) { const e = y < 2 || u < 2 || y > w - 3 || u > w - 3, nx = e ? 0 : (h[i - 1] - h[i + 1]) * 5, ny = e ? 0 : (h[i - w] - h[i + w]) * 5, q = 127 / Math.hypot(nx, ny, 1); o[i * 4] = 128 + nx * q; o[i * 4 + 1] = 128 + ny * q; o[i * 4 + 2] = 128 + q; o[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.anisotropy = 16; return t;
}
// Laidan normaalikartta: yksi pyöreä uurre, ylä- ja alareunassa pieni viiste
function edgeMap() {
  const w = 32, h = 64, c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"), im = x.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let u = 0; u < w; u++) { const nx = -0.75 * Math.cos(((u + 0.5) / w) * PI), v = (y + 0.5) / h, ny = 0.9 * Math.max(0, 1 - v / 0.16) - 0.9 * Math.max(0, 1 - (1 - v) / 0.16), q = 127 / Math.hypot(nx, ny, 1); im.data.set([128 + nx * q, 128 + ny * q, 128 + q, 255], (y * w + u) * 4); }
  x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(150, 1); t.anisotropy = 8; return t;
}
// Usva erottaa kasan isosta kolikosta: se sakenee alaspäin ja kauemmas ja ajelehtii hitaasti. Lasketaan kasan omassa varjostimessa, joten mikään ei pistä siitä läpi.
const drift = { value: 0 };
function misty(m) {
  m.onBeforeCompile = (h) => {
    h.uniforms.drift = drift; h.vertexShader = h.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <project_vertex>", "#include <project_vertex>\nvAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;");
    h.fragmentShader = h.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt; uniform float drift;").replace("#include <dithering_fragment>", `#include <dithering_fragment>
      float cloud = sin(vAt.x * 0.31 + drift) * sin(vAt.z * 0.37 - drift * 0.7) + 0.6 * sin(vAt.x * 0.17 - vAt.z * 0.21 + drift * 0.5), away = max(0.0, length(vAt.xz * vec2(0.8, 1.0)) - ${R.toFixed(1)}) / 15.0;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.25, 0.12, 0.165), clamp(0.46 + cloud * 0.07 + (-2.6 - vAt.y) * 0.14 + away * 0.3, 0.3, 0.94));`);
  }; return m;
}
const glow = [], bump = (r, color) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 10, 160), new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.25 })); m.rotation.x = PI / 2; m.scale.z = 0.8; m.receiveShadow = true; return m; };

// ---- Kasa: mattapintaisia possukolikoita. Jokainen lasketaan alla olevien varaan, joten ne eivät mene toistensa läpi. ----
const CR = 0.85, CT = 0.16, GX = 34, GZ = 28, CELL = 0.12;
function pigFace() {
  const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"), e = (px, py, a, b, v) => { x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.ellipse(px, py, a, b, 0, 0, 2 * PI); x.fill(); };
  e(64, 64, 64, 64, 250); e(64, 64, 52, 52, 186); e(65, 65.5, 51, 51, 214); e(65, 66.5, 38, 29, 128); e(64, 64, 36, 27, 252); for (const s of [-1, 1]) e(64 + s * 13, 64, 6.5, 11, 104);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}
function pile(n) {
  const w = Math.round((2 * GX) / CELL), h = Math.round((2 * GZ) / CELL), top = new Float32Array(w * h), out = (x, z) => Math.max(0, (Math.hypot(x / 1.25, z) - R) / 15), ground = (x, z) => -3.1 - out(x, z) * 2.4 + 0.5 * Math.sin(x * 0.5 + 1) * Math.cos(z * 0.55) + 0.35 * Math.sin(x * 0.23 - z * 0.31), spots = [], N = Math.ceil(CR / CELL); let sum = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) top[j * w + i] = ground(i * CELL - GX, j * CELL - GZ);
  for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) if (Math.hypot(i, j) * CELL <= CR * 1.04) { spots.push([i, j]); sum += i * i * CELL * CELL; }
  // Lepoasento: taso alla olevan pinnan mukaan, nostettuna niin ettei se leikkaa mitään
  const rest = (ci, cj) => { let m = 0, a = 0, b = 0, up = -9; for (const [i, j] of spots) { const y = top[(cj + j) * w + ci + i]; m += y; a += i * CELL * y; b += j * CELL * y; } m /= spots.length; a /= sum; b /= sum; const s = Math.hypot(a, b), k = s > 0.42 ? 0.42 / s : 1; a *= k; b *= k; for (const [i, j] of spots) up = Math.max(up, top[(cj + j) * w + ci + i] - m - a * i * CELL - b * j * CELL); return { ci, cj, a, b, y: m + up, up }; };
  const side = misty(new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.85 })), cap = misty(new THREE.MeshStandardMaterial({ map: pigFace(), roughness: 0.8 })), mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(CR, CR, CT, 28), [side, cap, cap], n), o = new THREE.Object3D(), col = new THREE.Color(), spin = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    let best = null; for (let t = 0; t < 9; t++) { const a = rnd(0, 2 * PI), d = Math.sqrt(rnd((R - 1.8) ** 2, (R + 14.5) ** 2)), x = Math.cos(a) * d * 1.25, z = Math.sin(a) * d, c = rest(Math.round((x + GX) / CELL), Math.round((z + GZ) / CELL)); c.x = c.ci * CELL - GX; c.z = c.cj * CELL - GZ; c.v = c.y - ground(c.x, c.z) + c.up * 1.5; if (!best || c.v < best.v) best = c; }
    const { x, z, a, b, y } = best, up = V(-a, 1, -b), tall = CT * up.length(); up.normalize(); for (const [p, q] of spots) top[(best.cj + q) * w + best.ci + p] = y + a * p * CELL + b * q * CELL + tall;
    o.position.set(x, y, z).addScaledVector(up, CT / 2); o.quaternion.setFromUnitVectors(L.UP, up).multiply(spin.setFromAxisAngle(L.UP, rnd(0, 2 * PI))); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
    const kind = rnd(); col.set(kind < 0.84 ? "#e2a53a" : kind < 0.93 ? "#a9aeb8" : "#b46a40").multiplyScalar(Math.max(0.04, 0.74 - out(x, z) * 0.85) * (0.5 + 0.5 * Math.min(1, (1.6 * i) / n)) * rnd(0.92, 1.06)); mesh.setColorAt(i, col);
  }
  mesh.receiveShadow = true; return mesh;
}
export const COIN = {
  id: "raha", name: "Kolikko", hw: R, hd: R, n: 2, h: () => 0, sky: "radial-gradient(ellipse 75% 80% at 50% 42%, #5a2338 0%, #2a101b 55%, #0d0609 100%)", hemi: [0xfff1e2, 0x4a2430, 0.62], sun: [0xffe9c8, 0.72, [-7, 14, 6]],
  build(A) {
    const g = new THREE.Group(), top = new THREE.Mesh(new THREE.CircleGeometry(R, 160).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: face(), normalMap: reliefMap(), roughness: 0.42, metalness: 0.08 })); top.receiveShadow = true;
    const edge = document.createElement("canvas"); edge.width = 32; edge.height = 4; const e = edge.getContext("2d"), q = e.createLinearGradient(0, 0, 32, 0); [[0, "#4a2010"], [0.3, "#d98a58"], [0.55, "#b9683c"], [1, "#4a2010"]].forEach(([k, f]) => q.addColorStop(k, f)); e.fillStyle = q; e.fillRect(0, 0, 32, 4); const et = new THREE.CanvasTexture(edge); et.wrapS = THREE.RepeatWrapping; et.repeat.set(150, 1);
    const side = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.1, 160, 1, true), new THREE.MeshStandardMaterial({ map: et, normalMap: edgeMap(), roughness: 0.45 })); side.position.y = -0.55; side.castShadow = true; g.add(top, side, bump(RINGS[0].r, 0xffd777), bump(RINGS[1].r, 0xdfe5ee), bump(R - 0.06, 0xd98f62));
    RINGS.forEach(({ r }, i) => { const m = new THREE.Mesh(new THREE.RingGeometry(i ? RINGS[i - 1].r + 0.1 : 0.001, r - 0.1, 128).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); m.position.y = 0.03; m.want = 0; glow.push(m); g.add(m); });
    const dark = document.createElement("canvas"); dark.width = dark.height = 256; const dc = dark.getContext("2d"), dg = dc.createRadialGradient(128, 128, 40, 128, 128, 128); [[0, "rgba(58,28,34,1)"], [0.5, "rgba(62,30,38,.95)"], [1, "rgba(40,16,26,0)"]].forEach(([k, f]) => dg.addColorStop(k, f)); dc.fillStyle = dg; dc.fillRect(0, 0, 256, 256);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 72).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dark), transparent: true, depthWrite: false })); floor.position.y = -6.6; floor.renderOrder = -1; g.add(floor, pile(2500)); A.ground = g;
  },
};
// Rengas syttyy: esikatselussa se, johon oma possu päätyy, ja palkanmaksussa vuorollaan jokainen
export const lit = (pay, k = 0.15) => glow.forEach((m, i) => (m.want = RINGS[i].pay === pay ? k : 0)), stepGlow = (dt) => { if (!L.reduce) drift.value += dt * 0.35; glow.forEach((m) => { m.material.opacity += (m.want - m.material.opacity) * (1 - Math.exp(-dt * 12)); m.visible = m.material.opacity > 0.005; }); };
export const flashRing = (pay) => { const m = glow[RINGS.findIndex((q) => q.pay === pay)]; m.material.opacity = 0.75; m.want = 0; };

// Kolikoita suihkuaa possusta
const flip = Array.from({ length: 40 }, () => null); let fi = 0;
const CG = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 22), CM = [0xffc94d, 0xd5dbe4, 0xd07f4f].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.2, emissive: c, emissiveIntensity: 0.18 }));
export function coins(p, n, pay, spread = 1) {
  if (L.reduce) return; const m = CM[RINGS.findIndex((q) => q.pay === pay)] || CM[0];
  for (let i = 0; i < n; i++) { const c = new THREE.Mesh(CG, m), a = Math.random() * 2 * PI, v = V(Math.cos(a) * 2.2 * spread, 8 + Math.random() * 4, Math.sin(a) * 2.2 * spread), r = V(Math.random() * 14, Math.random() * 6, Math.random() * 14); const k = fi++ % flip.length; if (flip[k]) L.root.remove(flip[k]); flip[k] = c; c.castShadow = true; c.position.copy(p); L.root.add(c); L.run(0.85, (q, t) => { c.position.set(p.x + v.x * t, Math.max(0.05, p.y + v.y * t - 15 * t * t), p.z + v.z * t); c.rotation.set(r.x * t, r.y * t, r.z * t); c.scale.setScalar(q > 0.8 ? Math.max(0.01, (1 - q) * 5) : 1); if (q >= 1) L.root.remove(c); }); }
}

// ---- Tähtäyksen merkit: katkoviiva, haamut ja työntöjen nuolet ----
export function createMarks() {
  const DASH = 24, o3 = new THREE.Object3D(), dash = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), DASH); dash.frustumCulled = false; dash.visible = false; L.root.add(dash);
  const ghost = (op) => { const g = makePigMesh().g, m = new THREE.MeshLambertMaterial({ transparent: true, opacity: op }); g.traverse((o) => { if (o.isMesh) { o.material = m; o.castShadow = false; } }); g.visible = false; g.tint = m; L.root.add(g); return g; }, own = ghost(0.62), others = [0, 1, 2].map(() => ghost(0.55)), arrows = [0, 1, 2].map(() => L.arrow(0.8)), tint = { me: 0xffc2d0, ai: 0xb9d6ff };
  const put = (g, side, p, pose, yaw) => { g.tint.color.setHex(tint[side]); g.position.set(p.x, STYLES[pose].y - (p.over ? 1.3 : 0), p.z); g.quaternion.copy(wq(poseQuat(pose, yaw))); g.visible = true; };
  const clear = () => { L.dim(dash, own, ...others, ...arrows); lit(0); };
  function dashes(a, f, hand) { const at = (t) => V(hand.x + f.v.x * t, hand.y + f.v.y * t - (L.G * t * (t + 1 / 120)) / 2, hand.z + f.v.z * t), p = (k) => { const q = at(f.T * k); q.x += (a.x - hand.x) * (1 - k); q.y += (a.y - hand.y) * (1 - k); return q; }; for (let i = 0; i < DASH; i++) { const b = p(i / DASH), d = p((i + 0.55) / DASH).sub(b), n = d.length(); o3.position.copy(b).addScaledVector(d, 0.5); o3.scale.set(1, n, 1); o3.quaternion.setFromUnitVectors(L.UP, d.normalize()); o3.updateMatrix(); dash.setMatrixAt(i, o3.matrix); } dash.instanceMatrix.needsUpdate = true; dash.visible = true; }
  // plan: { u, out, f }
  function draw({ u, out, f }) {
    clear(); dashes(u.at, f, out.hand); put(own, u.side, out.to, out.hits.length ? "nose" : "stand", -out.D); lit(out.to.over ? 0 : RINGS.find((q) => Math.hypot(out.to.x, out.to.z) < q.r)?.pay || 0);
    out.moves.slice(0, 3).forEach((m, i) => { const c = m.t.side === u.side ? L.RED : L.GOLD, d = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z); if (d < 0.3) return; arrows[i].set(m.from.x, m.from.z, m.to.x, m.to.z, c); put(others[i], m.t.side, m.to, m.t.u.pose, m.t.u.yaw); });
  }
  return { draw, dashes, clear, get shown() { return dash.visible; } };
}
