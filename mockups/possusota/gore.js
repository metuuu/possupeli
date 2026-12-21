// Liha: irronneet palat, repaleet ja haavat. Muodot rakennetaan kerran ja jaetaan kaikkien possujen kesken.
// Pala on kuin pala possua: nahka (possun värinen), vaalea ihra ja syinen liha. Mitat ovat yksikkömittoja, koko tulee skaalasta.
import * as THREE from "../../src/vendor/three.module.js";
import { COLORS } from "../../src/js/pig-model.js";

const rnd = (a, b) => a + Math.random() * (b - a);
const C = (hex) => new THREE.Color(hex);
const MEAT = C(0xa81a26), DEEP = C(0x5c060d), SINEW = C(0xe08a86), FAT = C(0xd39a80), BONE = C(0xd8c4a0), MARROW = C(0x8f2a26), CLOT = C(0x2c0104);

// Epäsäännöllinen reuna: matalat aallot antavat muodon, tiheät repeytyneen reunan. Palauttaa säteen kertoimen kulmalle.
function tornEdge(rough = 1) {
  const waves = [[1, 0.1], [2, 0.14], [3, 0.09], [5, 0.05 * rough], [9, 0.045 * rough], [14, 0.035 * rough]].map(([n, k]) => [n, rnd(0, 7), k * rnd(0.6, 1.2)]);
  return (a) => waves.reduce((r, [n, ph, k]) => r + Math.sin(a * n + ph) * k, 1);
}

// Kerää renkaita pinnaksi. Peräkkäiset pinnat eivät jaa pisteitä, joten nahan, ihran ja lihan raja pysyy terävänä.
class Skin {
  pos = []; col = []; idx = [[], []];
  // rings: [[piste, väri], ...] -taulukoita, kaikki yhtä pitkiä, päältä katsottuna keskeltä ulos ja alas. mat 0 = liha, 1 = nahka
  sheet(rings, mat = 0) {
    const n = rings[0].length, base = this.pos.length / 3;
    for (const ring of rings) for (const [p, c] of ring) { this.pos.push(p.x, p.y, p.z); this.col.push(c.r, c.g, c.b); }
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
      const a = base + j * n + i, b = base + j * n + (i + 1) % n, c = a + n, d = b + n;
      this.idx[mat].push(a, b, c, b, d, c);
    }
    return this;
  }
  done(rest) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex([...this.idx[0], ...this.idx[1]]);
    g.addGroup(0, this.idx[0].length, 0);
    if (this.idx[1].length) g.addGroup(this.idx[0].length, this.idx[1].length, 1);
    g.computeVertexNormals(); g.computeBoundingSphere();
    g.userData.rest = rest;   // korkeus, jolla pala osuu pöytään
    return g;
  }
}
const ringOf = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2, i));

// Putki käyrää pitkin: säde ja väri muuttuvat matkalla
function tube(s, pts, n, steps, radius, color, flat = 1) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), U = new THREE.Vector3(0, 1, 0), rings = [];
  for (let j = 0; j <= steps; j++) {
    const t = j / steps, o = c.getPoint(t), d = c.getTangent(t), side = new THREE.Vector3().crossVectors(U, d).normalize(), up = new THREE.Vector3().crossVectors(d, side);
    rings.push(ringOf(n, (a) => { const r = radius(t, a); return [o.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r * flat), color(t, a)]; }));
  }
  return s.sheet(rings);
}
// Lihassäie, joka ohenee kärkeä kohti
function strand(s, from, to, r, sag = 0.1) {
  const mid = (k) => from.map((v, i) => v + (to[i] - v) * k + rnd(-0.07, 0.07) - (i === 1 ? sag * Math.sin(Math.PI * k) : 0)), c = MEAT.clone().lerp(rnd(0, 1) < 0.25 ? SINEW : DEEP, rnd(0.1, 0.6));
  tube(s, [from, mid(0.35), mid(0.7), to], 6, 9, (t) => Math.max(0.008, r * (1 - t ** 2.2) * (1 + 0.2 * Math.sin(t * 14 + from[2] * 9))), () => c, 0.75);
}

// Kimpale: riekale nahkaa ja ihraa, sen alla paksu, repaleinen lihas, josta roikkuu säikeitä
function hunk() {
  const N = 40, s = new Skin(), long = rnd(1, 1.3), bend = rnd(0.05, 0.16), body = tornEdge(), hide = tornEdge(1.6), phs = [rnd(0, 6), rnd(0, 6), rnd(0, 6)];
  const bump = (x, z) => Math.sin(x * 4.1 + phs[0]) * Math.sin(z * 4.7 + phs[1]) * 0.09 + Math.sin(x * 8.3 + z * 6.1 + phs[2]) * 0.05;
  // reunan muoto häviää keskustaa kohti, ettei nahka poimutu
  const at = (edge, a, r, y, rough) => { const k = r * (1 + (edge(a) - 1) * Math.min(1, r * r * 1.9)), x = Math.cos(a) * k * long, z = Math.sin(a) * k; return new THREE.Vector3(x + rnd(-1, 1) * rough, y - bend * x * x + bump(x, z), z + rnd(-1, 1) * rough); };
  const ring = (edge, r, y, c, rough = 0) => ringOf(N, (a) => [at(edge, a, r, y, r > 0.1 ? rough : 0), c]);
  // sama jaettu reuna, jottei nahan ja ihran väliin jää rakoa
  const lip = ring(hide, 0.58, 0.33, FAT), under = ring(hide, 0.72, 0.2, SINEW, 0.015);
  s.sheet([ring(hide, 0.002, 0.36, FAT), ring(hide, 0.2, 0.36, FAT), ring(hide, 0.38, 0.365, FAT), ring(hide, 0.52, 0.36, FAT), lip], 1);
  s.sheet([lip, ring(hide, 0.66, 0.27, FAT, 0.015), under]);
  s.sheet([under, ring(body, 0.84, 0.17, MEAT, 0.03), ring(body, 0.98, 0.04, MEAT, 0.03), ring(body, 1.04, -0.1, MEAT, 0.03), ring(body, 0.95, -0.27, MEAT, 0.03), ring(body, 0.72, -0.42, DEEP, 0.03), ring(body, 0.4, -0.47, MEAT, 0.03), ring(body, 0.01, -0.46, MEAT)]);
  for (let i = 0, n = 5; i < n; i++) {
    const a = rnd(0, 6.28), r = body(a) * 0.85, k = rnd(1.35, 1.75), c = Math.cos(a) * long, z = Math.sin(a);
    strand(s, [c * r, -0.14, z * r], [c * r * k, rnd(-0.4, -0.1), z * r * k], rnd(0.14, 0.24));
  }
  return s.done(0.42);
}

// Repale: kimppu lihassäikeitä, jotka hajoavat päistään
function shred() {
  const s = new Skin(), n = 4, bow = rnd(-0.45, 0.45);
  for (let i = 0; i < n; i++) {
    const z = (i / (n - 1) - 0.5) * 0.46, y = rnd(-0.05, 0.1), r = rnd(0.17, 0.25), fan = rnd(1.2, 2.2);
    for (const e of [-1, 1]) strand(s, [e * -0.12, y, z + bow * 0.1], [e * rnd(0.7, 1.35), rnd(-0.1, 0.2), z * fan + bow], r, -0.04);
  }
  return s.done(0.14);
}

// Kylkiluu: katkennut luu, jonka ympärillä on vielä lihaa
function rib() {
  const s = new Skin(), ph = rnd(0, 6), path = [[-1.2, -0.12, 0.2], [-0.4, 0.06, -0.08], [0.4, 0.06, -0.08], [1.2, -0.12, 0.2]];
  tube(s, path, 10, 14, (t, a) => (t === 0 || t === 1 ? 0.012 : 0.12 + 0.12 * Math.abs(t - 0.5) + (t > 0.9 || t < 0.1 ? 0.035 * Math.sin(a * 3 + ph) : 0)), (t) => (t < 0.02 || t > 0.98 ? MARROW : BONE));
  tube(s, path.map(([x, y, z]) => [x * 0.5 - 0.1, y, z * 0.5]), 20, 16,
    (t, a) => Math.max(0.1, 0.34 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.05)) ** 0.5 * (1 + 0.16 * Math.sin(a * 2 + ph) + 0.12 * Math.sin(t * 15 + a * 3))), (t) => (Math.abs(t - 0.5) > 0.42 ? DEEP : MEAT), 0.85);
  for (let i = 0; i < 6; i++) { const e = i % 2 ? 1 : -1, a = rnd(0, 6.28); strand(s, [e * 0.35 - 0.1, Math.sin(a) * 0.16, Math.cos(a) * 0.2], [e * rnd(0.75, 1), Math.sin(a) * 0.2, Math.cos(a) * 0.36], rnd(0.07, 0.12), 0); }
  return s.done(0.26);
}

// Haava: pitkulainen repeämä. Pohja jää possun pinnan yläpuolelle ja reuna painuu sen alle.
function gash() {
  const N = 44, s = new Skin(), out = tornEdge(1.5), rim = tornEdge(1.5), pit = tornEdge(1.5), hi = [rnd(0, 6), rnd(0, 6)];
  const lift = (a) => 1 + 0.35 * Math.sin(a * 2 + hi[0]) + 0.25 * Math.sin(a * 5 + hi[1]);
  const ring = (edge, r, y, c) => ringOf(N, (a) => { const k = r * edge(a); return [new THREE.Vector3(Math.cos(a) * k * 1.2, y > 0.12 ? 0.1 + (y - 0.1) * lift(a) : y, Math.sin(a) * k * 0.85), typeof c === "function" ? c(a) : c]; });
  const fat = (a) => (Math.sin(a * 3 + hi[1]) + Math.sin(a * 7 + hi[0]) > 0.7 ? FAT : SINEW.clone().lerp(MEAT, 0.6));
  s.sheet([ring(pit, 0.01, 0.1, CLOT), ring(pit, 0.3, 0.1, CLOT), ring(pit, 0.45, 0.13, DEEP), ring(rim, 0.68, 0.19, MEAT), ring(rim, 0.78, 0.24, fat), ring(rim, 0.84, 0.2, MEAT), ring(out, 0.98, 0.06, DEEP), ring(out, 1.12, -0.3, DEEP)]);
  for (let i = 0; i < 4; i++) { const x = rnd(-0.5, 0.5), e = i % 2 ? 1 : -1; strand(s, [x, 0.2, e * 0.55], [x + rnd(-0.4, 0.4), 0.14, e * rnd(-0.35, 0.1)], rnd(0.05, 0.09), -0.08); }
  return s.done(0);
}

// Veriroiske possun pinnassa: matala, repaleinen läiskä
function smear() {
  const N = 28, edge = tornEdge(1.8), s = new Skin();
  const ring = (r, y) => ringOf(N, (a) => { const k = r * edge(a); return [new THREE.Vector3(Math.cos(a) * k, y, Math.sin(a) * k), MEAT]; });
  return s.sheet([ring(0.01, 0.22), ring(0.55, 0.18), ring(0.88, 0.05), ring(1, -0.2)]).done(0);
}

const many = (n, f) => Array.from({ length: n }, f), pick = (list) => list[Math.floor(Math.random() * list.length)];
const hunks = many(6, hunk), shreds = many(4, shred), ribs = many(2, rib), gashes = many(4, gash), smears = many(5, smear);
export const gashShape = () => pick(gashes), smearShape = () => pick(smears), shredShape = () => pick(shreds);
// Enimmäkseen kimpaleita ja repaleita, joskus luu
export function chunkShape() {
  const k = Math.random();
  return k < 0.5 ? [pick(hunks), rnd(0.15, 0.25)] : k < 0.87 ? [pick(shreds), rnd(0.17, 0.25)] : [pick(ribs), rnd(0.2, 0.26)];
}

// Märkä pinta. Lihassyyt piirtyvät varjostimessa palan omaan pituussuuntaan vain punaisiin kohtiin, joten ihra ja luu pysyvät puhtaina.
export const meatMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3, side: THREE.DoubleSide });
meatMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader.replace("void main() {", "varying vec3 vMeat;\nvoid main() {\n  vMeat = position;");
  sh.fragmentShader = sh.fragmentShader.replace("void main() {", "varying vec3 vMeat;\nvoid main() {").replace("#include <color_fragment>", `#include <color_fragment>
  {
    vec3 q = vMeat; float red = smoothstep(0.25, 0.5, (diffuseColor.r - diffuseColor.g) / max(diffuseColor.r, 0.01));
    float w = sin(q.x * 2.3 + q.y * 3.0) * 0.9 + sin(q.x * 5.1 - q.z * 2.0) * 0.4;
    float f = sin(q.z * 10.0 + q.y * 7.0 + w * 2.0) * 0.6 + sin(q.z * 19.0 - q.y * 11.0 + w * 3.0) * 0.4;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.8 + 0.24 * f), red);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.5, 0.46), red * smoothstep(0.78, 0.98, f) * 0.3 * smoothstep(0.2, 0.5, diffuseColor.r));
  }`);
};
// Palan toinen materiaali on irronnut nahka: elävää possua tummempi, jottei se loista valkoisena pöydällä
const hide = (c) => C(c.body).lerp(C(c.accent), 0.7).multiplyScalar(0.8), HIDE = { me: hide(COLORS.pink), ai: hide(COLORS.blue) };
// Joka palalla on omat materiaalit, koska palat häipyvät eri aikaan
export function chunkMats() {
  const meat = meatMat.clone(); meat.onBeforeCompile = meatMat.onBeforeCompile;   // clone() ei kopioi varjostimen muutosta
  const mats = [meat, new THREE.MeshPhysicalMaterial({ roughness: 0.6, side: THREE.DoubleSide })];
  mats.forEach((m) => (m.transparent = true));
  return mats;
}
export function dressChunk([meat, skin], side) { meat.opacity = skin.opacity = 1; skin.color.copy(HIDE[side]); }
