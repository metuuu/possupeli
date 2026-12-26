// Possun ilmeet samaa tyyliä kuin aloitusnäkymän sotapossu (mockups/possupeli-aloitus-sota.html): paksut kulmat, tylpät hampaat, sikari.
// "happy": tyytyväinen veteraani, "evil": kulmat silmien päällä ja hampaat irvessä.
import * as THREE from "../vendor/three.module.js";
import { PIG } from "../js/physics.js";
import { inner } from "./gear.js";

const HX = 1.25, HY = PIG.hy, C = new THREE.Vector3(HX, HY, 0), UP = new THREE.Vector3(0, 1, 0);
const std = (color, roughness = 0.5, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide, ...more });
// (z, y) pään keskipisteestä → piste pään pinnalla, R pään säde (0.6) tai hieman enemmän
const on = (z, y, R = 0.6) => new THREE.Vector3(HX + Math.sqrt(Math.max(0.01, R * R - (y / 0.96) ** 2 - (z / 1.04) ** 2)), HY + y, z);
const TONE = { pink: { brow: 0x571627, mouth: 0x3a0c17 }, blue: { brow: 0x14213f, mouth: 0x0c1730 } };

// Pinta kahden kaaren välissä, z kulkee z0 → z1
function patch(z0, z1, top, bot, R) {
  const nu = 32, nv = 4, pos = [], ix = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, a = top(u), b = bot(u); pos.push(...on(z0 + (z1 - z0) * u, a + ((b - a) * j) / nv, R).toArray()); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = i * (nv + 1) + j; ix.push(p, p + 1, p + nv + 1, p + 1, p + nv + 2, p + nv + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// Tanko pinnan pisteestä toiseen, keskeltä paksumpi ja päistä pyöreä
function bar(a, b, r, flat, mat) {
  const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.LatheGeometry(Array.from({ length: 21 }, (_, i) => { const k = i / 20; return new THREE.Vector2(r * Math.min(1, Math.sin(Math.PI * k) ** 0.45), (k - 0.5) * len); }), 16), mat);
  const mid = a.clone().add(b).multiplyScalar(0.5), Y = b.clone().sub(a).normalize(), Z = mid.clone().sub(C); Z.addScaledVector(Y, -Z.dot(Y)).normalize();
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(Y.clone().cross(Z), Y, Z)); m.scale.z = flat; m.position.copy(mid); m.castShadow = true; return m;
}

let puffT;
function cigar(at, dir) {
  const g = new THREE.Group(), leaf = std(0x7b4a25, 0.75), gold = std(0xf2b84b, 0.4), add = (r0, r1, h, y, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 20), mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
  add(0.05, 0.062, 0.14, 0.02, leaf); add(0.062, 0.062, 0.4, 0.29, leaf); add(0.065, 0.065, 0.085, 0.19, std(0xc8322a, 0.5));
  for (const y of [0.145, 0.235]) add(0.067, 0.067, 0.016, y, gold);
  const ember = std(0xff5a1f, 0.6, { emissive: 0xff4a10, emissiveIntensity: 1 }); add(0.063, 0.063, 0.035, 0.505, ember); add(0.06, 0.045, 0.06, 0.55, std(0xa9a19d, 0.95));
  g.position.copy(at); g.quaternion.setFromUnitVectors(UP, dir.normalize());
  // savu nousee päästä
  puffT = puffT || (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(230,220,220,.9)"); r.addColorStop(0.55, "rgba(216,207,208,.4)"); r.addColorStop(1, "rgba(216,207,208,0)"); x.fillStyle = r; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const tip = at.clone().addScaledVector(dir, 0.6), puffs = Array.from({ length: 5 }, (_, i) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffT, transparent: true, depthWrite: false })); m.userData.p = i / 5; return m; });
  return { parts: [g, ...puffs], step(t) {
    ember.emissiveIntensity = 0.7 + Math.max(0, Math.sin(t * 1.9)) * 0.9;
    puffs.forEach((m) => { const k = (m.userData.p + t / 3.2) % 1; m.position.set(tip.x + Math.sin(k * 5 + m.userData.p * 9) * 0.06, tip.y + k * 1.1, tip.z + k * 0.08); m.scale.setScalar(0.1 + k * 0.34); m.material.opacity = Math.min(1, k * 8) * (1 - k) * 0.5; });
  } };
}

// side: kummalle poskelle suupieli ja sikari tulevat (1 tai −1)
export function face(p, mood, { side = 1, smoke = false, blue = false } = {}) {
  const evil = mood === "evil", body = inner(p), g = new THREE.Group(), tone = TONE[blue ? "blue" : "pink"], add = (m) => { g.add(m); return m; };
  // kärsä hieman ylemmäs, jotta suu mahtuu sen alle
  body.children.forEach((o) => {
    if (!o.isMesh || o.position.x < 1.6) return;
    if (o.position.x > 1.8) { o.position.set(1.85 + (o.position.x - 1.86) * 0.9, HY - 0.015 + (o.position.y - HY + 0.1) * 0.86, o.position.z * 0.88); o.scale.multiplyScalar(0.88); }
    else if (o.geometry.parameters?.radius === 0.085) o.visible = false;      // vain tumma silmä kuten aloitusnäkymässä
    else if (o.geometry.parameters?.radius === 0.05) { o.scale.setScalar(1.75); o.position.x = 1.665; }
  });

  // suu: tummat huulet ja tylppä hammasrivi, toinen suupieli ylempänä
  const z0 = (evil ? -0.3 : -0.33) * side, z1 = 0.4 * side, lift = evil ? (u) => -0.43 + 0.05 * (1 - u) ** 2 + 0.17 * u ** 2.4 : (u) => -0.462 + 0.25 * Math.abs(2 * u - 1) ** 2.1 * (u < 0.5 ? 0.92 : 1);
  // iloinen suu kapenee suupieliin, irvistys pysyy leveänä päihin asti
  const h = evil ? (u) => 0.078 * Math.sin(Math.PI * Math.min(1, Math.max(0, 0.06 + u * 0.88))) ** 0.5 : (u) => 0.068 * Math.max(0, Math.sin(Math.PI * u)) ** 0.8;
  const lip = evil ? () => 0.02 : (u) => 0.021 * Math.min(1, Math.max(0, Math.sin(Math.PI * u)) * 5) ** 0.5;
  add(new THREE.Mesh(patch(z0, z1, (u) => lift(u) + h(u) + lip(u), (u) => lift(u) - h(u) - lip(u), 0.607), std(tone.mouth, 0.6)));
  const tz = (u) => 0.07 + u * 0.86, n = evil ? 6 : 7;
  for (let i = 0; i < n; i++) {
    const a = i / n + 0.012, b = (i + 1) / n - 0.012, f = (sgn) => (u) => { const v = tz(a + (b - a) * u); return lift(v) + sgn * Math.max(0.002, h(v) - 0.006); };
    add(new THREE.Mesh(patch(z0 + (z1 - z0) * tz(a), z0 + (z1 - z0) * tz(b), f(1), f(-1), 0.618), std(0xf6e8d6, 0.4, { emissive: 0xf6e8d6, emissiveIntensity: 0.18 })));
  }

  // kulmat: vihaisena silmien päällä sisänurkka alhaalla, tyytyväisenä rennosti silmien yllä, toinen koholla
  const brow = std(tone.brow, 0.65);
  for (const s of [-1, 1]) {
    if (evil) {
      add(bar(on(s * 0.12, 0.27, 0.665), on(s * 0.47, 0.41, 0.645), 0.068, 0.85, brow));
    } else { const up = s === side ? 0.045 : 0; add(bar(on(s * 0.16, 0.355 + up, 0.635), on(s * 0.45, 0.385 + up, 0.625), 0.05, 0.85, brow)); }
    const glint = add(new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), std(0xffb08a, 0.3, { emissive: 0xff8a50, emissiveIntensity: 0.8 }))); glint.position.set(1.748, HY + 0.255, s * 0.325);
  }
  let step = null;
  if (smoke) { const u = 0.8, at = on(z0 + (z1 - z0) * u, lift(u), 0.58), c = cigar(at, new THREE.Vector3(0.8, evil ? 0.06 : 0.2, 0.55 * side)); c.parts.forEach(add); step = c.step; }
  body.add(g); return { step };
}
