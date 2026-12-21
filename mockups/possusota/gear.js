// Possusota-mockup: aseiden ja lisäosien 3D-mallit, jotka kiinnittyvät pelin omaan possumalliin.
// Koordinaatit ovat possun mallikoordinaateissa (pig-model.js: vartalon puolikorkeus 0.81,
// puolileveys 0.66, pää +x-suuntaan). Kiinnitä possun sisäryhmään: pig.g.children[0].
import * as THREE from "../../src/vendor/three.module.js";
import { PIG } from "../../src/js/physics.js";

const std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
export const MAT = {
  olive: std(0x59633c, 0.1, 0.62),
  oliveDark: std(0x3f4729, 0.1, 0.7),
  steel: std(0x3b4048, 0.8, 0.34),
  dark: std(0x1b1d22, 0.6, 0.5),
  brass: std(0xd3a24a, 0.9, 0.28),
  red: std(0xd8462f, 0.1, 0.45),
  lead: std(0x6b6f76, 0.55, 0.55),
  rubber: std(0x141414, 0, 0.9),
  copper: std(0xb8652d, 0.85, 0.3),
  ceramic: std(0xe9e2d2, 0, 0.35),
  leather: std(0x4a2a1c, 0, 0.8),
  glass: new THREE.MeshStandardMaterial({ color: 0x14202c, metalness: 0.3, roughness: 0.08, emissive: 0x2a6a8a, emissiveIntensity: 0.35 }),
  ledRed: new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2a1a, emissiveIntensity: 1.4 }),
  glowBlue: new THREE.MeshStandardMaterial({ color: 0x9fe6ff, emissive: 0x58c8ff, emissiveIntensity: 1.1 }),
};
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
// Hihna vartalon ympäri kohdassa x
const strapAt = (x, mat = MAT.oliveDark, r = 0.045, grow = 1.035) => {
  const m = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(girth(x, grow), true), 96, r, 8, true), mat);
  m.name = "strap"; return m;
};

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
const cyl = (r, h, n = 24, r2 = r) => new THREE.CylinderGeometry(r, r2, h, n);
// Lieriö x-akselin suuntaan
const cylX = (r, h, n, r2) => cyl(r, h, n, r2).rotateZ(-Math.PI / 2);
const cylZ = (r, h, n, r2) => cyl(r, h, n, r2).rotateX(Math.PI / 2);

// Vartalon poikkileikkaus (superellipsi, kuten pig-model.js:n bodyGeometry), hieman suurennettuna
function girth(x, grow) {
  const n = 2.4, e = 2.8, Lf = PIG.bx - 0.05, Lr = PIG.bx * 0.45 + (PIG.h + PIG.w) / 2;
  const k = (1 - Math.abs(x / (x > 0 ? Lf : Lr)) ** n) ** (1 / n) * grow;
  return Array.from({ length: 64 }, (_, i) => {
    const t = (i / 64) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    return new THREE.Vector3(x, Math.sign(s) * Math.abs(s) ** (2 / e) * PIG.h * k, Math.sign(c) * Math.abs(c) ** (2 / e) * PIG.w * k);
  });
}

// ---- Aseet ----

// Selkä: kranaatinheitin satulassa
function mortar() {
  const g = new THREE.Group();
  const strap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(girth(0.05, 1.035), true), 96, 0.045, 8, true);
  g.add(mesh(strap, MAT.oliveDark));
  g.children.at(-1).name = "strap";
  const top = new THREE.Group(); top.position.set(0.05, 0.76, 0); top.name = "yaw"; g.add(top);
  top.add(mesh(cyl(0.36, 0.14, 32), MAT.olive, 0, 0.05, 0));
  top.add(mesh(cyl(0.27, 0.1, 32), MAT.dark, 0, 0.16, 0));
  for (const z of [-0.19, 0.19]) top.add(mesh(new THREE.BoxGeometry(0.3, 0.3, 0.06), MAT.olive, 0, 0.32, z));
  const tube = new THREE.Group(); tube.position.set(0, 0.36, 0); tube.rotation.z = -0.45; tube.name = "tube"; top.add(tube);
  tube.add(mesh(cyl(0.13, 0.7, 28, 0.14), MAT.steel, 0, 0.2, 0));
  tube.add(mesh(cyl(0.155, 0.06, 28), MAT.brass, 0, -0.02, 0));
  tube.add(mesh(new THREE.TorusGeometry(0.135, 0.035, 10, 28).rotateX(Math.PI / 2), MAT.brass, 0, 0.55, 0));
  tube.add(mesh(cyl(0.05, 0.12, 12), MAT.dark, 0, -0.2, 0).rotateZ(Math.PI / 2));
  return g;
}

// Kylki: laitatykit molemmin puolin (kumpi kylki tahansa on ylöspäin)
function broadside() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const side = new THREE.Group(); side.position.set(0.42, 0.02, s * 0.6); g.add(side);
    side.add(mesh(new THREE.BoxGeometry(0.62, 0.34, 0.14), MAT.olive, 0, 0, s * 0.05));
    side.add(mesh(new THREE.BoxGeometry(0.66, 0.06, 0.16), MAT.brass, 0, 0.17, s * 0.05));
    for (const x of [-0.15, 0.15]) {
      const barrel = new THREE.Group(); barrel.name = "barrel"; barrel.position.set(x, 0, s * 0.14); side.add(barrel);
      barrel.add(mesh(new THREE.SphereGeometry(0.095, 20, 14), MAT.dark, 0, 0, s * 0.02));
      barrel.add(mesh(cylZ(0.085, 0.12, 20), MAT.dark, 0, 0, s * 0.06));
      barrel.add(mesh(cylZ(0.06, 0.34, 20, 0.07), MAT.steel, 0, 0, s * 0.19));
      barrel.add(mesh(cylZ(0.075, 0.05, 20), MAT.brass, 0, 0, s * 0.34));
    }
    for (const x of [-0.26, 0, 0.26]) side.add(mesh(new THREE.SphereGeometry(0.025, 8, 6), MAT.brass, x, -0.12, s * 0.125));
  }
  const strap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(girth(0.42, 1.03), true), 96, 0.04, 8, true);
  g.add(mesh(strap, MAT.oliveDark));
  g.children.at(-1).name = "strap";
  return g;
}

// Sorkat: rakettipesä vatsan alla
function rockets() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.72, 0.16, 0.42), MAT.olive, 0, -0.84, 0));
  g.add(mesh(new THREE.BoxGeometry(0.76, 0.04, 0.46), MAT.brass, 0, -0.93, 0));
  for (const x of [-0.22, 0, 0.22]) for (const z of [-0.1, 0.1]) {
    g.add(mesh(cyl(0.075, 0.14, 16), MAT.dark, x, -1.0, z));
    g.add(mesh(new THREE.ConeGeometry(0.058, 0.1, 16).rotateX(Math.PI), MAT.red, x, -1.11, z));
  }
  return g;
}

// Häntä: pyörretykki haarukkajalustalla. Kaksi niveltä kuten oikeassa asejalustassa:
// "yaw" kääntyy possun oman pystyakselin ympäri, "aim" kallistuu haarukan akselilla.
// Rajat ovat possun koordinaateissa, joten asento kääntää ne mukanaan.
// Lepoasennossa piiput osoittavat -x eli suoraan taaksepäin; "spin" pyörittää piippuja.
export const GATLING = { mount: [-1.2, -0.1, 0], muzzle: -0.86, yaw: 75, pitch: [-15, 35], yawRate: 120, pitchRate: 90, range: 7.5 };
function gatling() {
  const g = new THREE.Group();
  const base = new THREE.Group(); base.position.set(...GATLING.mount); base.name = "gatlingBase"; g.add(base);
  base.add(mesh(cylX(0.25, 0.08, 28), MAT.olive, 0.04, 0, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    base.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), MAT.brass, 0, Math.cos(a) * 0.19, Math.sin(a) * 0.19));
  }
  base.add(mesh(new THREE.BoxGeometry(0.2, 0.12, 0.14), MAT.oliveDark, -0.08, 0, 0));
  const yaw = new THREE.Group(); yaw.position.x = -0.2; yaw.name = "yaw"; base.add(yaw);
  yaw.add(mesh(cyl(0.08, 0.3, 20), MAT.brass));
  yaw.add(mesh(new THREE.BoxGeometry(0.1, 0.08, 0.44), MAT.olive, -0.04, 0, 0));
  for (const z of [-0.19, 0.19]) yaw.add(mesh(new THREE.BoxGeometry(0.22, 0.24, 0.04), MAT.olive, -0.15, 0, z));
  const aim = new THREE.Group(); aim.position.x = -0.17; aim.name = "aim"; yaw.add(aim);
  aim.add(mesh(cylZ(0.035, 0.44, 12), MAT.dark));
  aim.add(mesh(cylX(0.13, 0.26, 20), MAT.oliveDark, -0.05, 0, 0));
  aim.add(mesh(new THREE.BoxGeometry(0.22, 0.1, 0.13), MAT.olive, -0.02, 0.16, 0));
  aim.add(mesh(cylZ(0.09, 0.12, 16), MAT.olive, 0.02, 0.05, 0.13));
  const spin = new THREE.Group(); spin.position.x = -0.2; spin.name = "spin"; aim.add(spin);
  // piippujen oma materiaali hehkuu kuumetessaan
  const hot = MAT.steel.clone(); hot.emissive = new THREE.Color(0xff4a12); hot.emissiveIntensity = 0;
  spin.userData.hot = hot;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    spin.add(mesh(cylX(0.034, 0.6, 12), hot, -0.32, Math.cos(a) * 0.09, Math.sin(a) * 0.09));
  }
  for (const x of [-0.06, -0.5]) spin.add(mesh(cylX(0.14, 0.05, 24), MAT.brass, x, 0, 0));
  spin.add(mesh(cylX(0.05, 0.64, 12), MAT.dark, -0.32, 0, 0));
  return g;
}


// Selkä: pitkäpiippuinen kivääri hitaasti kääntyvässä tornissa. Lepoasennossa piippu +x.
function rifle() {
  const g = new THREE.Group();
  g.add(strapAt(-0.2));
  const top = new THREE.Group(); top.position.set(-0.2, 0.8, 0); g.add(top);
  top.add(mesh(cyl(0.3, 0.08, 32), MAT.olive, 0, 0.04, 0));
  top.add(mesh(new THREE.TorusGeometry(0.24, 0.028, 10, 40).rotateX(Math.PI / 2), MAT.brass, 0, 0.09, 0));
  const yaw = new THREE.Group(); yaw.position.y = 0.1; yaw.name = "yaw"; top.add(yaw);
  yaw.add(mesh(cyl(0.2, 0.1, 24), MAT.oliveDark, 0, 0.05, 0));
  for (const z of [-0.13, 0.13]) yaw.add(mesh(box(0.24, 0.26, 0.04), MAT.olive, 0, 0.2, z));
  const aim = new THREE.Group(); aim.position.y = 0.25; aim.name = "aim"; yaw.add(aim);
  aim.add(mesh(cylZ(0.03, 0.3, 10), MAT.dark));
  aim.add(mesh(box(0.56, 0.13, 0.13), MAT.oliveDark, 0.04, 0, 0));
  aim.add(mesh(box(0.1, 0.18, 0.07), MAT.dark, -0.06, -0.13, 0));
  aim.add(mesh(cylX(0.038, 1.15, 14), MAT.steel, 0.88, 0.02, 0));
  aim.add(mesh(cylX(0.055, 0.14, 14), MAT.dark, 0.5, 0.02, 0));
  aim.add(mesh(box(0.13, 0.08, 0.09), MAT.dark, 1.48, 0.02, 0));
  aim.add(mesh(cylX(0.045, 0.42, 14), MAT.dark, 0.06, 0.14, 0));
  for (const x of [-0.15, 0.27]) aim.add(mesh(cylX(0.055, 0.04, 14), MAT.brass, x, 0.14, 0));
  aim.add(mesh(new THREE.SphereGeometry(0.025, 10, 8), MAT.ledRed, 0.3, 0.06, 0.08));
  return g;
}

// Kylki: haulikot. Leveät kellosuut molemmilla kyljillä, patruunat vyössä.
function shotguns() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const side = new THREE.Group(); side.position.set(-0.18, -0.02, s * 0.6); g.add(side);
    side.add(mesh(box(0.58, 0.3, 0.12), MAT.olive, 0, 0, s * 0.05));
    side.add(mesh(box(0.62, 0.05, 0.14), MAT.brass, 0, -0.15, s * 0.05));
    for (let i = 0; i < 6; i++) {
      const x = -0.22 + i * 0.088;
      side.add(mesh(cyl(0.032, 0.13, 10), MAT.red, x, 0.08, s * 0.13));
      side.add(mesh(cyl(0.034, 0.03, 10), MAT.brass, x, 0.0, s * 0.13));
    }
    const barrel = new THREE.Group(); barrel.name = "barrel"; barrel.position.set(0.1, -0.03, s * 0.14); side.add(barrel);
    barrel.add(mesh(new THREE.SphereGeometry(0.11, 20, 14), MAT.dark, 0, 0, s * 0.02));
    barrel.add(mesh(cylZ(0.085, 0.36, 18), MAT.steel, 0, 0, s * 0.14));
    barrel.add(mesh(cyl(0.17, 0.16, 24, 0.09).rotateX(s * Math.PI / 2), MAT.dark, 0, 0, s * 0.38));
    barrel.add(mesh(new THREE.TorusGeometry(0.165, 0.02, 8, 28), MAT.brass, 0, 0, s * 0.46));
    side.add(mesh(cylZ(0.12, 0.1, 22), MAT.oliveDark, -0.17, 0.02, s * 0.2));
  }
  g.add(strapAt(-0.18));
  return g;
}

// Sorkat: miinakasetti. Kolme miinaa telineessä vatsan alla.
export function makeMine() {
  const m = new THREE.Group();
  m.add(mesh(cyl(0.13, 0.06, 24), MAT.oliveDark));
  m.add(mesh(cyl(0.1, 0.03, 24), MAT.olive, 0, 0.04, 0));
  m.add(mesh(cyl(0.035, 0.04, 12), MAT.brass, 0, 0.07, 0));
  m.add(mesh(new THREE.SphereGeometry(0.018, 8, 6), MAT.ledRed, 0.11, 0.02, 0));
  return m;
}
function mines() {
  const g = new THREE.Group();
  g.add(mesh(box(0.84, 0.14, 0.46), MAT.olive, 0, -0.84, 0));
  g.add(mesh(box(0.88, 0.04, 0.5), MAT.brass, 0, -0.92, 0));
  for (const z of [-0.2, 0.2]) g.add(mesh(box(0.84, 0.03, 0.03), MAT.dark, 0, -0.96, z));
  for (const x of [-0.27, 0, 0.27]) {
    const m = makeMine(); m.rotation.x = Math.PI; m.position.set(x, -1.0, 0); g.add(m);
  }
  return g;
}

// Häntä: teslakela. Eristinpino, kuparikäämi ja purkauspallo.
function tesla() {
  const g = new THREE.Group();
  const base = new THREE.Group(); base.position.set(-1.2, -0.05, 0); base.name = "teslaBase"; g.add(base);
  base.add(mesh(cylX(0.23, 0.08, 28), MAT.olive, 0.04, 0, 0));
  for (let i = 0; i < 4; i++) {
    base.add(mesh(cylX(0.17 - i * 0.015, 0.045, 24), MAT.ceramic, -0.05 - i * 0.075, 0, 0));
    base.add(mesh(cylX(0.08, 0.03, 16), MAT.dark, -0.087 - i * 0.075, 0, 0));
  }
  const pts = Array.from({ length: 90 }, (_, i) => {
    const t = i / 89, a = t * Math.PI * 2 * 7;
    return new THREE.Vector3(-0.36 - t * 0.3, Math.cos(a) * 0.1, Math.sin(a) * 0.1);
  });
  base.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 200, 0.018, 6), MAT.copper));
  base.add(mesh(cylX(0.06, 0.34, 12), MAT.dark, -0.51, 0, 0));
  base.add(mesh(new THREE.TorusGeometry(0.17, 0.045, 12, 36).rotateY(Math.PI / 2), MAT.copper, -0.72, 0, 0));
  base.add(mesh(new THREE.SphereGeometry(0.1, 20, 14), MAT.glowBlue, -0.72, 0, 0));
  return g;
}

// Kärsä: liekinheitin. Suutin kärsän alla kääntyvällä kiinnikkeellä, säiliö kyljessä.
function flamer() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(0.4, 0.045, 10, 36).rotateY(Math.PI / 2), MAT.oliveDark, 1.7, 0.024, 0));
  g.add(mesh(box(0.26, 0.08, 0.16), MAT.olive, 1.78, -0.36, 0));
  const yaw = new THREE.Group(); yaw.position.set(1.88, -0.42, 0); yaw.name = "yaw"; g.add(yaw);
  yaw.add(mesh(cyl(0.06, 0.08, 14), MAT.brass));
  const aim = new THREE.Group(); aim.name = "aim"; aim.position.y = -0.05; yaw.add(aim);
  aim.add(mesh(cylX(0.06, 0.46, 16, 0.075), MAT.steel, 0.2, 0, 0));
  aim.add(mesh(cylX(0.085, 0.06, 16), MAT.brass, 0.44, 0, 0));
  aim.add(mesh(cylX(0.03, 0.2, 10), MAT.dark, 0.3, -0.08, 0));
  aim.add(mesh(new THREE.ConeGeometry(0.022, 0.07, 10).rotateZ(-Math.PI / 2), MAT.glowBlue, 0.43, -0.08, 0));
  const hose = new THREE.CatmullRomCurve3([[1.9, -0.47, 0.04], [1.7, -0.62, 0.3], [1.2, -0.55, 0.58], [0.9, -0.3, 0.66]].map((q) => new THREE.Vector3(...q)));
  g.add(mesh(new THREE.TubeGeometry(hose, 40, 0.03, 8), MAT.rubber));
  g.add(mesh(cylX(0.14, 0.52, 24), MAT.red, 0.62, -0.26, 0.68));
  for (const x of [0.36, 0.88]) g.add(mesh(new THREE.SphereGeometry(0.14, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(x > 0.6 ? -Math.PI / 2 : Math.PI / 2), MAT.red, x, -0.26, 0.68));
  g.add(mesh(cyl(0.04, 0.08, 12), MAT.brass, 0.62, -0.1, 0.68));
  g.add(strapAt(0.62, MAT.oliveDark, 0.04));
  return g;
}

// Kärsä: harppuuna. Laukaisuputki pään päällä, köysikela korvan takana.
function harpoon() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(0.58, 0.04, 10, 40).rotateY(Math.PI / 2), MAT.oliveDark, 1.45, 0.124, 0));
  g.add(mesh(box(0.32, 0.2, 0.22), MAT.olive, 1.42, 0.74, 0));
  const aim = new THREE.Group(); aim.position.set(1.42, 0.92, 0); aim.name = "aim"; g.add(aim);
  aim.add(mesh(cylX(0.075, 0.78, 18), MAT.dark, 0.14, 0, 0));
  aim.add(mesh(cylX(0.09, 0.05, 18), MAT.brass, 0.53, 0, 0));
  // ladattu harppuuna omana ryhmänään: taistelussa se irtoaa ja lentää
  const spear = new THREE.Group(); spear.name = "spear"; aim.add(spear);
  spear.add(mesh(cylX(0.022, 0.5, 10), MAT.steel, 0.68, 0, 0));
  spear.add(mesh(new THREE.ConeGeometry(0.06, 0.22, 4).rotateZ(-Math.PI / 2), MAT.steel, 1.0, 0, 0));
  for (const s of [-1, 1]) {
    const b = mesh(box(0.14, 0.02, 0.02), MAT.steel, 0.86, s * 0.05, 0); b.rotation.z = -s * 0.6; spear.add(b);
  }
  aim.add(mesh(box(0.2, 0.12, 0.06), MAT.olive, -0.12, -0.08, 0));
  const drum = new THREE.Group(); drum.position.set(1.08, 0.56, 0.4); drum.rotation.x = -0.5; drum.name = "drum"; g.add(drum);
  drum.add(mesh(cylZ(0.14, 0.12, 24), MAT.brass));
  for (let i = 0; i < 3; i++) drum.add(mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 28), MAT.leather, 0, 0, -0.04 + i * 0.04));
  const rope = new THREE.CatmullRomCurve3([[1.08, 0.66, 0.42], [1.3, 0.98, 0.2], [1.6, 0.98, 0.06], [2.0, 0.93, 0]].map((q) => new THREE.Vector3(...q)));
  g.add(mesh(new THREE.TubeGeometry(rope, 30, 0.012, 6), MAT.leather));
  return g;
}

// ---- Lisäosat ----

// Kypärä: kestää rynnäkön
function helmet() {
  const g = new THREE.Group();
  const h = new THREE.Group(); h.position.set(1.22, PIG.hy + 0.02, 0); h.rotation.z = 0.32; g.add(h);
  h.add(mesh(new THREE.SphereGeometry(0.66, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.46), MAT.olive));
  h.add(mesh(new THREE.TorusGeometry(0.665, 0.045, 10, 48).rotateX(Math.PI / 2), MAT.oliveDark, 0, 0.08, 0));
  h.add(mesh(cyl(0.05, 0.05, 12), MAT.brass, 0, 0.66, 0));
  return g;
}

// Jousisorkat: pompottaa pidemmälle
export const SPRING_H = 0.24;
function springs() {
  const g = new THREE.Group();
  const pts = Array.from({ length: 80 }, (_, i) => {
    const t = i / 79, a = t * Math.PI * 2 * 4.5;
    return new THREE.Vector3(Math.cos(a) * 0.12, -t * SPRING_H, Math.sin(a) * 0.12);
  });
  const coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.022, 6);
  const ly = -PIG.h - PIG.legP;
  for (const x of [-0.7, 0.7]) for (const zz of [-1, 1]) {
    const z = zz * (x > 0 ? PIG.lz : 0.4);
    g.add(mesh(coil, MAT.steel, x, ly, z));
    g.add(mesh(cyl(0.15, 0.04, 20), MAT.rubber, x, ly - SPRING_H - 0.02, z));
  }
  return g;
}

// Lyijyvyö: painopiste alas, possu laskeutuu useammin jaloilleen
function leadBelt() {
  const g = new THREE.Group();
  const x = -0.42;
  const belt = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(girth(x, 1.03), true), 96, 0.07, 10, true);
  g.add(mesh(belt, MAT.lead));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.16, 0.06), MAT.brass, x, 0.05, PIG.w * 1.02 + 0.04));
  for (const z of [-0.22, 0, 0.22]) g.add(mesh(new THREE.BoxGeometry(0.22, 0.14, 0.16), MAT.lead, x, -PIG.h * 0.98 - 0.06, z));
  return g;
}


// Panssarilevyt: niitatut levyt kylkien takaosassa
function plates() {
  const g = new THREE.Group();
  g.add(strapAt(-0.3, MAT.oliveDark, 0.04));
  for (const s of [-1, 1]) for (const [y, rx] of [[0.24, 0.32], [-0.18, -0.25]]) {
    const p = new THREE.Group(); p.position.set(-0.3, y, s * 0.69); p.rotation.x = -s * rx; g.add(p);
    p.add(mesh(box(0.7, 0.4, 0.05), MAT.lead));
    p.add(mesh(box(0.72, 0.04, 0.06), MAT.oliveDark, 0, 0.2, 0));
    for (const x of [-0.3, 0.3]) for (const yy of [-0.14, 0.14]) p.add(mesh(new THREE.SphereGeometry(0.025, 8, 6), MAT.brass, x, yy, s * 0.03));
  }
  return g;
}

// Piikkivaljaat: nahkavaljaat, joissa teräspiikit osoittavat ulospäin
function spikes() {
  const g = new THREE.Group();
  const cone = new THREE.ConeGeometry(0.06, 0.24, 10);
  for (const x of [0.5, -0.55]) {
    const h = strapAt(x, MAT.leather, 0.05, 1.03); h.name = "harness"; g.add(h);
    girth(x, 1.03).forEach((p, i) => {
      if (i % 5 || p.y < -0.5) return;
      const n = new THREE.Vector3(0, p.y, p.z).normalize();
      const m = mesh(cone, MAT.steel); m.position.copy(p).addScaledVector(n, 0.13);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); g.add(m);
    });
  }
  g.add(mesh(box(1.1, 0.04, 0.12), MAT.leather, -0.02, 0.83, 0));
  for (const x of [-0.25, 0.2]) g.add(mesh(cone, MAT.steel, x, 0.93, 0));
  return g;
}

// Gyrovakain: vauhtipyörä kardaaniripustuksessa selässä
function gyro() {
  const g = new THREE.Group();
  g.add(strapAt(-0.45));
  const b = new THREE.Group(); b.position.set(-0.45, 0.8, 0); g.add(b);
  b.add(mesh(cyl(0.22, 0.07, 28), MAT.olive, 0, 0.03, 0));
  for (const z of [-0.33, 0.33]) b.add(mesh(box(0.06, 0.42, 0.05), MAT.oliveDark, 0, 0.24, z));
  b.add(mesh(new THREE.TorusGeometry(0.31, 0.03, 10, 40), MAT.brass, 0, 0.4, 0));
  b.add(mesh(new THREE.TorusGeometry(0.27, 0.025, 10, 40).rotateY(Math.PI / 2), MAT.brass, 0, 0.4, 0));
  const spin = new THREE.Group(); spin.position.y = 0.4; spin.name = "spin"; b.add(spin);
  spin.add(mesh(cylX(0.22, 0.06, 32), MAT.steel));
  for (let i = 0; i < 3; i++) { const k = mesh(box(0.07, 0.4, 0.05), MAT.dark, 0, 0, 0); k.rotation.x = (i / 3) * Math.PI; spin.add(k); }
  spin.add(mesh(cylX(0.05, 0.3, 12), MAT.brass));
  return g;
}

// Periskooppi: tähystysputki pään päällä
function periscope() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(0.6, 0.035, 10, 40).rotateY(Math.PI / 2), MAT.oliveDark, 1.2, 0.124, 0));
  g.add(mesh(box(0.18, 0.1, 0.16), MAT.olive, 1.12, 0.66, 0.2));
  g.add(mesh(cyl(0.055, 0.6, 16), MAT.olive, 1.12, 0.98, 0.2));
  for (const y of [0.8, 1.12]) g.add(mesh(cyl(0.064, 0.035, 16), MAT.brass, 1.12, y, 0.2));
  g.add(mesh(box(0.26, 0.15, 0.13), MAT.olive, 1.17, 1.32, 0.2));
  g.add(mesh(cylX(0.052, 0.03, 18), MAT.glass, 1.31, 1.32, 0.2));
  g.add(mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 20).rotateY(Math.PI / 2), MAT.brass, 1.31, 1.32, 0.2));
  return g;
}

// Evät: neljä peräevää ohjaavat lentoa
function fins() {
  const g = new THREE.Group();
  g.add(strapAt(-0.95, MAT.oliveDark, 0.045, 1.04));
  const sh = new THREE.Shape(); sh.moveTo(0.1, 0); sh.lineTo(-0.5, 0); sh.lineTo(-0.55, 0.42); sh.lineTo(-0.3, 0.42); sh.closePath();
  const fg = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1 }).translate(0, 0, -0.0125);
  for (const a of [0.8, 2.35, 3.95, 5.5]) {
    const holder = new THREE.Group(); holder.position.x = -0.95; holder.rotation.x = a; g.add(holder);
    holder.add(mesh(fg, MAT.olive, 0, 0.42, 0));
    holder.add(mesh(box(0.5, 0.03, 0.05), MAT.brass, -0.2, 0.43, 0));
  }
  return g;
}

// Kuolinpanos: dynamiittinippu ja ajastin kyljessä
function deadman() {
  const g = new THREE.Group();
  g.add(strapAt(-0.55, MAT.oliveDark, 0.04));
  const b = new THREE.Group(); b.position.set(-0.55, -0.05, 0.74); g.add(b);
  for (const x of [-0.07, 0.07]) for (const z of [-0.06, 0.06]) b.add(mesh(cyl(0.06, 0.46, 14), MAT.red, x, 0, z));
  for (const y of [-0.14, 0.14]) b.add(mesh(box(0.3, 0.05, 0.25), MAT.dark, 0, y, 0));
  b.add(mesh(box(0.18, 0.12, 0.05), MAT.dark, 0, 0.02, 0.14));
  b.add(mesh(box(0.12, 0.05, 0.01), MAT.glass, -0.01, 0.03, 0.17));
  b.add(mesh(new THREE.SphereGeometry(0.02, 8, 6), MAT.ledRed, 0.06, 0.03, 0.17));
  for (const [c, dz] of [[MAT.red, 0.03], [MAT.steel, -0.03]]) {
    const w = new THREE.CatmullRomCurve3([[0.05, 0.08, 0.15], [0.1, 0.22, 0.16 + dz], [0.06, 0.25, 0.06]].map((q) => new THREE.Vector3(...q)));
    b.add(mesh(new THREE.TubeGeometry(w, 16, 0.01, 6), c));
  }
  return g;
}

// Savuheitin: kolmen putken heittimet hartioilla
function smoke() {
  const g = new THREE.Group();
  g.add(strapAt(0.6, MAT.oliveDark, 0.04));
  for (const s of [-1, 1]) {
    const c = new THREE.Group(); c.position.set(0.6, 0.6, s * 0.48); c.rotation.set(-s * 0.7, 0, -0.35); g.add(c);
    c.add(mesh(box(0.28, 0.08, 0.16), MAT.olive));
    for (const x of [-0.08, 0, 0.08]) {
      c.add(mesh(cyl(0.04, 0.2, 14), MAT.oliveDark, x, 0.12, 0));
      c.add(mesh(cyl(0.043, 0.02, 14), MAT.brass, x, 0.22, 0));
    }
  }
  return g;
}

export const GEAR = {
  // Aseet. free = toimiiko kiinnike asennoissa [kyljellään, selällään, jaloillaan, kärsällään, poskellaan]
  mortar: { make: mortar, name: "Mörssäri", slot: "Selkä", kind: "ase", price: 12, dmg: 7, range: 10, arc: "360°", free: [1, 0, 1, 1, 1],
    mount: "Torni", turn: 40, pitch: "45…80°", rof: "2 kranaattia", note: "Ampuu kaaressa possujen yli. Minimikantama 3." },
  rifle: { make: rifle, name: "Pitkäpiippu", slot: "Selkä", kind: "ase", price: 14, dmg: 6, range: 13, arc: "360°", free: [1, 0, 1, 1, 1],
    mount: "Torni", turn: 35, pitch: "−10…+20°", rof: "1 laukaus", note: "Hidas torni, yksi tarkka laukaus. Laser näyttää linjan. Pääosuma ×2, läpäisee." },
  broadside: { make: broadside, name: "Laitatykit", slot: "Kylki", kind: "ase", price: 8, dmg: 3, range: 7, arc: "±25°", free: [0, 1, 1, 1, 1],
    mount: "Nivel", turn: 60, pitch: "±10°", rof: "2 + 2", note: "Kattaa kummankin kyljen edustan." },
  shotguns: { make: shotguns, name: "Haulikot", slot: "Kylki", kind: "ase", price: 10, dmg: 9, range: 6.5, arc: "±40°", free: [0, 1, 1, 1, 1],
    mount: "Nivel", turn: 60, pitch: "±10°", rof: "12 haulia", note: "Lähietäisyydeltä isku heittää kohteen asennosta." },
  rockets: { make: rockets, name: "Rakettipesä", slot: "Sorkat", kind: "ase", price: 15, dmg: 6, range: 14, arc: "putket", free: [1, 1, 0, 0, 0],
    mount: "Putket", turn: 200, pitch: "–", rof: "3 rakettia", note: "Lähtevät putkien suuntaan ja kaartavat kohteeseen." },
  mines: { make: mines, name: "Miinakasetti", slot: "Sorkat", kind: "ase", price: 12, dmg: 4, range: 2, arc: "–", free: [1, 1, 1, 1, 1],
    mount: "Levittää", turn: 0, pitch: "–", rof: "3 miinaa", note: "Leviävät laskeutuneen possun ympärille ja jäävät pöydälle. Liukuvat magneetilla lähelle tulevaa vihollista kohti." },
  gatling: { make: gatling, name: "Pyörretykki", slot: "Häntä", kind: "ase", price: 16, dmg: 6, range: 7.5, arc: "±75°", free: [1, 1, 1, 0, 1],
    mount: "Haarukka", turn: 120, pitch: "−15…+35°", rof: "11 / s", note: "Takaisku kääntää possua. Hajonta kasvaa kuumetessa." },
  tesla: { make: tesla, name: "Teslakela", slot: "Häntä", kind: "ase", price: 13, dmg: 5, range: 5, arc: "360°", free: [1, 1, 1, 1, 1],
    mount: "Ei tähtäystä", turn: 0, pitch: "–", rof: "1 purkaus", note: "Hyppää lähimpään possuun ja siitä seuraavaan. Myös omaan." },
  flamer: { make: flamer, name: "Liekinheitin", slot: "Kärsä", kind: "ase", price: 13, dmg: 9, range: 5, arc: "±50°", free: [1, 1, 1, 0, 1],
    mount: "Kääntyvä", turn: 60, pitch: "−20…+15°", rof: "2 s suihku", note: "Sytyttää huovan. Palava possu ottaa vahinkoa 3 s." },
  harpoon: { make: harpoon, name: "Harppuuna", slot: "Kärsä", kind: "ase", price: 8, dmg: 8, range: 9, arc: "±45°", free: [1, 1, 1, 0, 1],
    mount: "Kääntyvä", turn: 30, pitch: "±15°", rof: "1 harppuuna", note: "Kelaa kohteen luoksesi. Voi kaataa sen asennosta." },
  // Lisäosat
  helmet: { make: helmet, name: "Kypärä", slot: "Pää", kind: "lisä", price: 8, perk: "Pää −8", note: "Ottaa pääosumista yhteensä 8 vahinkoa ja lentää sitten irti. Pää on possun isoin maali." },
  springs: { make: springs, name: "Jousisorkat", slot: "Jalat", kind: "lisä", price: 9, perk: "Tömähdys 4", note: "Laskeutuminen lähettää paineaallon: 4 vahinkoa vihollisille 2,4 säteellä. Pomppii, joten asento on arvoitus." },
  belt: { make: leadBelt, name: "Lyijyvyö", slot: "Vyötärö", kind: "lisä", price: 8, perk: "Kunto +5", note: "Lyijyä vyötäröllä. Possu laskeutuu useammin jaloilleen, ja iskut siirtävät sitä puolet vähemmän." },
  plates: { make: plates, name: "Panssarilevyt", slot: "Kyljet", kind: "lisä", price: 10, perk: "Kylki −2", note: "Kylkeen osuvat luodit ja haulit sekä räjähdykset tekevät 2 vähemmän. " },
  spikes: { make: spikes, name: "Piikkivaljaat", slot: "Valjaat", kind: "lisä", price: 9, perk: "Törmäys 3", note: "Possu, johon törmätään tai joka törmää sinuun, ottaa 3 vahinkoa. Harppuuna kelaa piikkeihin asti." },
  gyro: { make: gyro, name: "Gyrovakain", slot: "Selkä", kind: "lisä", price: 9, perk: "Kääntyy 30°", note: "Vääntää laskeutunutta possua, kun kylki- tai kärsäase jää juuri kohteen ohi. Takaisku −60 %." },
  periscope: { make: periscope, name: "Periskooppi", slot: "Pää", kind: "lisä", price: 8, perk: "Kantama +35 %", note: "Kantaa ja tähtää pidemmälle kaikilla possun aseilla." },
  fins: { make: fins, name: "Evät", slot: "Perä", kind: "lisä", price: 7, perk: "Tarkka heitto", note: "Ohjaa possun lennossa valittuun paikkaan ja jarruttaa kierrettä." },
  deadman: { make: deadman, name: "Kuolinpanos", slot: "Kylki", kind: "lisä", price: 6, perk: "Räjähtää kuollessa", note: "Laukeaa 0,6 s kuoleman jälkeen. 5–10 vahinkoa kaikille 3 säteellä. Myös omille." },
  smoke: { make: smoke, name: "Savuheitin", slot: "Hartiat", kind: "lisä", price: 8, perk: "Hajonta ×3", note: "Laukeaa kerran erässä, kun possuun lukitaan tai osutaan. Savun läpi hajonta kolminkertaistuu, lukitus hidastuu ja laser ei näe." },
};

export function makeGear(id) {
  const g = GEAR[id].make();
  g.name = id;
  return g;
}

// Läpikuultava esikatselukopio (kaupassa, kun osoitin on kortin päällä)
export function ghostOf(group) {
  const c = group.clone(true);
  c.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.transparent = true; o.material.opacity = 0.5; o.material.depthWrite = false;
    o.castShadow = false;
  });
  return c;
}

export const inner = (pig) => pig.g.children[0];
export function equip(pig, id) {
  const g = makeGear(id);
  inner(pig).add(g);
  return g;
}

// Pyöritä pyörretykkien piippuja
export function spinAll(root, dt) {
  root.traverse((o) => { if (o.name === "spin" && !o.userData.manual) o.rotation.x += dt * 9; });
}
