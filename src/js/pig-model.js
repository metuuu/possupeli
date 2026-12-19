// Possun ulkonäkö (three.js). Mitat seuraavat fysiikan törmäysmuotoa (physics.js),
// mutta pinnat ovat pyöreitä: vartalo, pää, kärsä, lerppakorvat, sorkat ja kiharainen häntä.
import * as THREE from "../vendor/three.module.js";
import { PIG, S, CX } from "./physics.js";

export const COLORS = {
  pink: { body: 0xf7a1b5, accent: 0xe0738f, hoof: 0x8c3550 },
  blue: { body: 0x86b2ec, accent: 0x4d82c6, hoof: 0x2a4670 },
};

// Supersuoliomainen vartalo: pyöreähkö pituussuunnassa, litteähkö kyljistä ja selästä
function bodyGeometry(p) {
  const g = new THREE.SphereGeometry(1, 48, 32), a = g.attributes.position, v = new THREE.Vector3();
  const n = 2.4, e = 2.8, Lf = p.bx - 0.05, Lr = p.bx * 0.45 + (p.h + p.w) / 2;
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i);
    const F = (Math.abs(v.y) ** e + Math.abs(v.z) ** e) ** (n / e) + Math.abs(v.x) ** n;
    const t = 1 / F ** (1 / n);
    a.setXYZ(i, v.x * t * (v.x > 0 ? Lf : Lr), v.y * t * p.h, v.z * t * p.w);
  }
  g.computeVertexNormals();
  return g;
}

// Kärsä: pyöristetty kiekko (lathe), akseli x-suuntaan
function snoutGeometry() {
  const pts = [[0, -0.17], [0.27, -0.17], [0.33, -0.13], [0.35, -0.04], [0.35, 0.05], [0.32, 0.13], [0.26, 0.17], [0, 0.17]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, 32);
  g.rotateZ(-Math.PI / 2);
  return g;
}

// Lerppakorva: pisaran muotoinen, ohut ja reunoiltaan pyöristetty levy. Pituus +z-suuntaan.
function earGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.16, 0);
  s.bezierCurveTo(-0.24, 0.18, -0.12, 0.42, 0, 0.56);
  s.bezierCurveTo(0.12, 0.42, 0.24, 0.18, 0.16, 0);
  s.quadraticCurveTo(0, -0.05, -0.16, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, curveSegments: 16 });
  g.translate(0, 0, -0.015);
  g.rotateX(Math.PI / 2); // muodon y → z, paksuus → y
  // taivuta: kärki roikkuu alas ja korva kupertuu poikittain
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), z = a.getZ(i);
    a.setY(i, a.getY(i) - 0.9 * z * z + 1.6 * x * x);
  }
  g.computeVertexNormals();
  return g;
}

function tailGeometry(x0) {
  const c = new THREE.CatmullRomCurve3([
    [x0 + 0.08, 0.3, 0], [x0 - 0.12, 0.36, 0], [x0 - 0.24, 0.48, 0.07], [x0 - 0.17, 0.6, 0.12],
    [x0 - 0.07, 0.54, 0.06], [x0 - 0.12, 0.45, -0.02], [x0 - 0.25, 0.52, -0.05], [x0 - 0.3, 0.64, -0.02],
  ].map((q) => new THREE.Vector3(...q)));
  return new THREE.TubeGeometry(c, 48, 0.045, 10, false);
}

const plastic = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 });

// Pyörähdyskappale pehmeästä profiilista [säde, korkeus], suljettu ala- ja yläpäästä
function latheGeometry(pts, y0, y1, n) {
  const curve = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(n);
  return new THREE.LatheGeometry([new THREE.Vector2(0, y0), ...curve, new THREE.Vector2(0, y1)], 32);
}

export function makePigMesh(p = PIG) {
  const g = new THREE.Group(), inner = new THREE.Group();
  inner.position.x = -CX;
  g.add(inner);
  const m = plastic(COLORS.pink.body), m2 = plastic(COLORS.pink.accent), m3 = plastic(COLORS.pink.hoof);
  const dark = new THREE.MeshStandardMaterial({ color: 0x24101a, roughness: 0.3 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const add = (geo, mat, x, y, z) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
    inner.add(o); return o;
  };
  const hy = p.hy;
  add(bodyGeometry(p), m, 0, 0, 0);
  add(new THREE.SphereGeometry(0.6, 36, 24), m, 1.25, hy, 0).scale.set(1, 0.96, 1.04);
  add(snoutGeometry(), m2, 1.86, hy - 0.1, 0);
  for (const z of [-0.1, 0.1]) add(new THREE.SphereGeometry(0.06, 12, 8), dark, 2.02, hy - 0.08, z).scale.set(0.5, 1.2, 0.8);
  for (const z of [-0.3, 0.3]) {
    add(new THREE.SphereGeometry(0.085, 16, 12), white, 1.66, hy + 0.27, z);
    add(new THREE.SphereGeometry(0.05, 12, 8), dark, 1.725, hy + 0.28, z * 1.04);
  }
  // Korvat: kiinnitys pään yläsivulle, kärki eteen ja ulos (törmäyspallon kohdalle)
  const earG = earGeometry(), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);
  for (const sgn of [-1, 1]) {
    const base = new THREE.Vector3(1.22, hy + 0.5, sgn * 0.3);
    const tip = new THREE.Vector3(p.ex + 0.12, p.ey + 0.02, sgn * 0.4 * p.ez + sgn * 0.12);
    const dir = tip.clone().sub(base).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(Z, dir);
    // käännä korvan lappea niin, että se osoittaa ylös ja ulospäin
    const want = new THREE.Vector3(0, 1, sgn * 0.8).normalize();
    const cur = Y.clone().applyQuaternion(q);
    const proj = (v) => v.clone().sub(dir.clone().multiplyScalar(v.dot(dir))).normalize();
    const a = proj(cur), b = proj(want);
    const ang = Math.atan2(dir.dot(a.clone().cross(b)), a.dot(b));
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(dir, ang));
    const ear = add(earG, m2, base.x, base.y, base.z);
    ear.quaternion.copy(q);
    ear.scale.setScalar(base.distanceTo(tip) / 0.5);
  }
  // Jalat sorkkineen (samat paikat kuin törmäyslaatikoilla; vain ulkonäkö, törmäysmalli ei muutu).
  // Paksu reisi sulautuu vartaloon, kapenee nilkkaan ja päättyy pyöreään, halkiolliseen sorkkaan.
  const legG = latheGeometry([[0.166, -0.21], [0.168, -0.1], [0.185, 0.05], [0.212, 0.2], [0.24, 0.34], [0.2, 0.46], [0.08, 0.5]], -0.21, 0.5, 40);
  const hoofG = latheGeometry([[0.12, -0.045], [0.16, -0.032], [0.175, 0], [0.174, 0.05], [0.169, 0.085]], -0.045, 0.085, 16);
  const cleftG = new THREE.BoxGeometry(0.03, 0.09, 0.025);
  const ly = -p.h - p.legP;
  for (const x of [-0.7, 0.7]) for (const zz of [-1, 1]) {
    const z = zz * (x > 0 ? p.lz : 0.4);
    add(legG, m, x, ly + 0.33, z);
    add(hoofG, m3, x, ly + 0.045, z);
    add(cleftG, dark, x + 0.165, ly + 0.06, z).castShadow = false;
  }
  add(tailGeometry(-(p.bx * 0.45 + (p.h + p.w) / 2)), m2, 0, 0, 0);
  // Täplä toisessa kyljessä (+z)
  const dot = add(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 32), dark, -0.15, 0.08, p.w - 0.004);
  dot.rotation.x = Math.PI / 2;
  g.scale.setScalar(S);
  return { g, mats: [m, m2, m3] };
}

export function colorPig(pig, scheme) {
  const c = COLORS[scheme];
  pig.mats[0].color.setHex(c.body);
  pig.mats[1].color.setHex(c.accent);
  pig.mats[2].color.setHex(c.hoof);
}
