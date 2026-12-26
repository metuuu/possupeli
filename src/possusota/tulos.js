// Ottelun loppunäkymä: voitto, tappio ja tasapeli. Pelin omat possut ja varusteet, ja liike seuraa musiikin iskuja.
// createResult() rakentaa yhden näkymän annetulla piirtäjällä; samaa käyttää mockups/possusota-tulos.html.
import * as THREE from "../vendor/three.module.js";
import { makePigMesh, colorPig } from "../js/pig-model.js";
import { PIG, S, TABLE_R } from "../js/physics.js";
import { equip, makeGear, spinAll, GEAR, SPRING_H } from "./gear.js";
import { LEVEL, sound } from "./run.js";
import { face } from "./ilme.js";
import { TRACKS, loopFrom } from "./musiikki.js";
import { gore } from "./asetukset.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
// wait: kuinka pian painallus jatkaa (s), ettei näkymää ohiteta vahingossa ennen kuin otsikko on paikallaan
export const RESULTS = {
  me: { title: "Voitit", track: "voitto", wait: 2.4, build: victory },
  ai: { title: "Claude voitti", track: "tappio", wait: 3.4, build: defeat },
  draw: { title: "Tasapeli", track: "tappio", wait: 2.4, build: draw },
};

// ---- Näkymän osat ----
const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 120), look = new THREE.Vector3();
let tall = false, seed = 5, GEARS = null;
const rnd = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + (seed / 2147483647) * (a - b); };
const STAND = (PIG.h + PIG.legP + 0.05) * S, BACK = PIG.h * S + 0.04, SIDE = PIG.w * S + 0.06;

function paint(w, h, fn) { const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d")); return new THREE.CanvasTexture(c); }
const glow = (stops) => paint(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); stops.forEach(([p, c]) => r.addColorStop(p, c)); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
const backdrop = (stops) => paint(512, 512, (g) => { const r = g.createRadialGradient(256, 215, 0, 256, 215, 430); stops.forEach(([p, c]) => r.addColorStop(p, c)); g.fillStyle = r; g.fillRect(0, 0, 512, 512); });

function stage({ back, felt, rim, sky, ground, amb, key, keyPos, keyPow, spread = 0.6 }) {
  const sc = new THREE.Scene(); sc.background = backdrop(back);
  sc.add(new THREE.HemisphereLight(sky, ground, amb));
  const k = new THREE.SpotLight(key, keyPow, 0, spread, 0.7, 1); k.position.set(...keyPos); k.target.position.set(0, 0.3, 0);
  k.castShadow = true; k.shadow.mapSize.set(2048, 2048); k.shadow.bias = -0.0004; k.shadow.radius = 3; sc.add(k, k.target);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R + 0.2, 0.4, 128), new THREE.MeshStandardMaterial({ color: felt, roughness: 0.95 }));
  table.position.y = -0.2; table.receiveShadow = true; sc.add(table);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R, 0.18, 16, 160), new THREE.MeshStandardMaterial({ color: rim, roughness: 0.35, metalness: 0.55 }));
  edge.rotation.x = Math.PI / 2; edge.position.y = 0.04; sc.add(edge);
  return { sc, dir(color, pow, ...pos) { const l = new THREE.DirectionalLight(color, pow); l.position.set(...pos); sc.add(l); return l; } };
}
const SOOT = 0x140a08;
// Roiskeet: isoja läikkiä ja säteittäin lentäneitä pisaroita
function splat(W, x, z, size, color = 0x560306, atTall = [x, z]) {
  if (!gore.on && color !== SOOT) return;
  const t = paint(512, 512, (g) => {
    g.fillStyle = "#fff"; const dot = (a, d, r, k = 1) => { g.save(); g.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); g.rotate(a); g.beginPath(); g.ellipse(0, 0, r * k, r, 0, 0, 7); g.fill(); g.restore(); };
    for (let i = 0; i < 26; i++) dot(rnd(6.28), rnd() ** 0.8 * 92, rnd(52, 18));
    for (let i = 0; i < 90; i++) { const d = 105 + rnd() ** 1.7 * 140; dot(rnd(6.28), d, rnd(9.5, 1.5) * (1.3 - d / 260), rnd(3.4, 1)); }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color, alphaMap: t, transparent: true, roughness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
  m.rotation.set(-Math.PI / 2, 0, rnd(6.28)); m.position.y = 0.006; m.receiveShadow = true; W.sc.add(m); follow(W, m, [x, z], atTall);
}
// Veri possun pinnassa mallin omissa koordinaateissa (sama kuin päävalikossa)
function bloody(mat, amount) {
  mat.customProgramCacheKey = () => "veri" + amount;       // muuten kaikki possut saisivat ensimmäisen possun verimäärän
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vB;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvB = position;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vB;
float hB(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float nB(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hB(i), hB(i + vec3(1,0,0)), f.x), mix(hB(i + vec3(0,1,0)), hB(i + vec3(1,1,0)), f.x), f.y), mix(mix(hB(i + vec3(0,0,1)), hB(i + vec3(1,0,1)), f.x), mix(hB(i + vec3(0,1,1)), hB(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
float b1 = nB(vB * vec3(3.2, 2.2, 3.2) + 4.) * .7 + nB(vB * 9.) * .3, b2 = nB(vB * 15. + 9.);
float bl = max(smoothstep(${(1 - amount).toFixed(3)}, ${(1.02 - amount).toFixed(3)}, b1), smoothstep(.845, .86, b2));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .006, .012), bl);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .16, bl);");
  };
}
const follow = (W, o, at, atTall) => (W.fit = W.fit || []).push(() => { const [x, z] = tall ? atTall : at; o.position.x = x; o.position.z = z; });
// Possu varusteineen. at = [x, z], pystynäytöllä atTall; yaw: katse, pose: jaloillaan, kyljellään tai selällään
const onBack = (gear) => gear.some((id) => GEAR[id].slot === "Selkä"), lying = (side, i, other = "side") => (onBack(GEARS[side][i]) ? other : "back");
function pig(W, side, i, { at, atTall = at, yaw, pose = "stand", blood = 0, without = [], lean = 0, mood, look }) {
  const p = makePigMesh(); if (side === "ai") colorPig(p, "blue");
  const gear = GEARS[side][i].filter((id) => !without.includes(id) && !(mood && id === "flamer"));   // liekinheitin peittäisi ilmeen
  gear.forEach((id) => equip(p, id)); p.g.traverse((o) => { if (o.isMesh && o.material.side !== THREE.BackSide) o.castShadow = true; });
  p.g.rotation.order = "YXZ"; p.g.rotation.set({ stand: 0, back: Math.PI, side: -Math.PI / 2, side2: Math.PI / 2 }[pose] + lean, yaw, 0);
  const f = mood && face(p, mood, { ...look, blue: side === "ai" }); if (f?.step) (W.faces = W.faces || []).push(f.step);
  if (blood && gore.on) p.mats.slice(0, 2).forEach((m) => bloody(m, blood));
  const y = pose === "stand" ? STAND + (gear.includes("springs") ? (SPRING_H + 0.04) * S : 0) : pose === "back" ? BACK : SIDE;
  p.g.position.y = y; W.sc.add(p.g);
  follow(W, p.g, at, atTall);
  return { g: p.g, y, yaw };
}
// Valokeila: läpikuultava kartio, kärki ylhäällä
const beamT = paint(4, 256, (g) => { const l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, "#fff"); l.addColorStop(0.5, "#444"); l.addColorStop(1, "#000"); g.fillStyle = l; g.fillRect(0, 0, 4, 256); });
function beam(sc, color, r, pow, x, y, z) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, r, 13, 48, 1, true).translate(0, -6.5, 0), new THREE.MeshBasicMaterial({ map: beamT, color, transparent: true, opacity: pow, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(x, y, z); sc.add(m); return m;
}
// Hiukkaset: pöly, tuhka tai kipinät. vy: nousu (+) tai lasku (−)
function motes(sc, n, map, size, vy, blending = THREE.AdditiveBlending) {
  const bits = Array.from({ length: n }, () => [rnd(8, -8), rnd(7), rnd(5, -7), rnd(1.4, 0.5), rnd(6.28)]), geo = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(new Float32Array(n * 3), 3); geo.setAttribute("position", a);
  const p = new THREE.Points(geo, new THREE.PointsMaterial({ map, size, transparent: true, depthWrite: false, blending })); p.frustumCulled = false; sc.add(p);
  return (t, dt) => { bits.forEach((b, i) => { b[1] = (b[1] + vy * b[3] * dt + 7) % 7; a.setXYZ(i, b[0] + Math.sin(t * 0.6 + b[4]) * 0.35, b[1], b[2]); }); a.needsUpdate = true; };
}

// ---- Voitto: kultainen areena, possut hyppivät polkan tahtiin, konfettia ----
function victory() {
  const W = stage({ back: [[0, "#b06a1c"], [0.35, "#5c2616"], [1, "#160709"]], felt: 0x5e1a2c, rim: 0xf2b84b, sky: 0xffe9c8, ground: 0x5a1f22, amb: 0.62, key: 0xfff0d2, keyPos: [-3.5, 11, 7], keyPow: 0.95 });
  W.dir(0xffb040, 1.1, 5, 4, -7); W.dir(0xff9ab0, 0.4, -7, 3, -4);
  const a = pig(W, "me", 0, { at: [-1.75, 0.9], atTall: [-0.75, 1.7], yaw: -1.08, blood: 0.24, mood: "happy", look: { side: 1, smoke: true } }), b = pig(W, "me", 1, { at: [1.75, 0.5], atTall: [0.85, -1.5], yaw: -2.06, blood: 0.22, mood: "happy", look: { side: -1 } });
  pig(W, "ai", 0, { at: [-4, -4], atTall: [-1.5, -4.6], yaw: 0.5, pose: lying("ai", 0), blood: 0.42 }); pig(W, "ai", 1, { at: [3.9, -4.2], atTall: [2.3, -5.4], yaw: 2.4, pose: lying("ai", 1), blood: 0.42 });
  splat(W, -3.7, -3.5, 3.6, undefined, [-1.4, -4.2]); splat(W, 3.6, -3.7, 4.2, undefined, [2, -4.8]); splat(W, 0.4, -3.6, 2);
  const beams = [[-6, 0.34], [-2.2, 0.12], [2.2, -0.12], [6, -0.34]].map(([x, tilt], i) => { const m = beam(W.sc, i % 2 ? 0xffc860 : 0xff9a4a, 1.7, 0.34, x, 9.5, -6); m.userData.tilt = tilt; return m; });
  const n = 340, cols = [0xffd45c, 0xf48fa8, 0xfff3dc, 0xe8543f, 0xf2b84b].map((c) => new THREE.Color(c));
  const conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.075), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.5, metalness: 0.1 }), n); conf.frustumCulled = false; W.sc.add(conf);
  const o = new THREE.Object3D(); let bits;
  for (let i = 0; i < n; i++) conf.setColorAt(i, cols[i % cols.length]);
  // kaksi tykkiä laidoilta fanfaarin pitkällä sävelellä, sitten konfetti sataa hiljalleen
  W.start = () => { bits = Array.from({ length: n }, (_, i) => { const s = i % 2 ? 1 : -1, gun = i < n * 0.65; return { p: gun ? [s * 6.5, 0.2, rnd(0.5, -2)] : [rnd(7, -7), rnd(15, 7.5), rnd(4, -5)], v: gun ? [-s * rnd(9, 2), rnd(15, 7), rnd(3.5, -2.5)] : [0, -1, 0], at: gun ? 0.9 + rnd(0.18) : 0, r: [rnd(6), rnd(6), rnd(6)], w: rnd(7, 2), rest: 0 }; }); };
  W.start();
  const beat = 60 / TRACKS.voitto.bpm, hop = (x) => { const k = x % 1; return k < 0.72 ? Math.sin((k / 0.72) * Math.PI) : -Math.sin(((k - 0.72) / 0.28) * Math.PI) * 0.22; };
  W.step = (t, dt) => {
    const q = t / beat;
    [a, b].forEach((p, i) => {
      // fanfaarissa hyppy tahdin pitkille sävelille, polkassa vuorotellen joka toiselle iskulle
      const x = q < 16 ? (q % 4 >= 2 && q % 4 < 3 ? hop(q) * 0.8 : 0) : (Math.floor(q) + i) % 2 ? 0 : hop(q);
      const up = Math.max(0, x), sq = Math.min(0, x); p.g.position.y = p.y * (1 + sq * 0.5) + up * 0.62; p.g.scale.set(S * (1 - sq * 0.3), S * (1 + sq * 0.6 + up * 0.04), S * (1 - sq * 0.3));
      p.g.rotation.z = up * (i ? 0.1 : 0.14); p.g.rotation.y = p.yaw + (q < 16 ? 0 : Math.sin((q * Math.PI) / 4 + i) * 0.14);
    });
    beams.forEach((m, i) => { m.rotation.z = m.userData.tilt + Math.sin(t * 0.9 + i * 1.7) * 0.2; m.material.opacity = 0.26 + Math.exp(-(q % 1) * 4) * 0.12; });
    spinAll(W.sc, dt * 0.5);
    bits.forEach((c, i) => {
      if (t >= c.at && c.rest <= 0) {
        const d = Math.exp(-1.9 * dt); c.v[0] *= d; c.v[2] *= d; c.v[1] = (c.v[1] + 1.25) * d - 1.25 - 2.2 * dt * Math.max(0, Math.sign(c.v[1]));
        c.p[0] += (c.v[0] + Math.sin(t * 2 + i) * 0.4) * dt; c.p[1] += c.v[1] * dt; c.p[2] += c.v[2] * dt; c.r[0] += c.w * dt; c.r[1] += c.w * 0.7 * dt;
        if (c.p[1] < 0.02 && c.v[1] < 0) { if (Math.hypot(c.p[0], c.p[2]) < TABLE_R) { c.p[1] = 0.015; c.rest = rnd(14, 5); c.r[0] = -Math.PI / 2; c.r[1] = 0; } else if (c.p[1] < -4) again(c); }
      } else if (c.rest > 0 && (c.rest -= dt) <= 0) again(c);
      o.position.set(...c.p); o.rotation.set(...c.r); o.scale.setScalar(t < c.at ? 0 : 1); o.updateMatrix(); conf.setMatrixAt(i, o.matrix);
    });
    conf.instanceMatrix.needsUpdate = true;
  };
  const again = (c) => { c.p = [rnd(7, -7), rnd(10, 8), rnd(4, -5)]; c.v = [0, -1, 0]; c.rest = 0; };
  W.cam = (t) => ({ a: Math.sin(t * 0.18) * 0.12, y: tall ? 4.6 : 2.3, d: tall ? 14 : 11.2, look: tall ? 1.1 : 1.35 });
  return W;
}

// ---- Tappio: kylmä pöytä, omat possut kaatuneina, Clauden possut katsovat takaa ----
function defeat() {
  const W = stage({ back: [[0, "#2a3c5c"], [0.4, "#121a2b"], [1, "#05060b"]], felt: 0x1c1a2a, rim: 0x6e7f9c, sky: 0x9fbce8, ground: 0x0a0d18, amb: 0.34, key: 0xd3e2ff, keyPos: [1.5, 12, 4], keyPow: 0.95, spread: 0.3 });
  W.dir(0x5b8fe0, 1.5, -5, 4, -8); W.dir(0x86b4ff, 0.8, 6, 3, -7);
  const hatOf = [0, 1].find((i) => GEARS.me[i].includes("helmet")), off = (i) => (i === hatOf ? ["helmet"] : []);
  const a = pig(W, "me", 0, { at: [-2.45, 1.6], atTall: [-0.7, 2.7], yaw: -0.35, pose: "side", blood: 0.44, without: off(0), lean: 0.12 }), b = pig(W, "me", 1, { at: [2.6, 1.3], atTall: [0.7, -0.1], yaw: 3.7, pose: lying("me", 1, "side2"), blood: 0.44, without: off(1), lean: 0.1 });
  const foes = [pig(W, "ai", 0, { at: [-1.05, -1.5], atTall: [-1.25, -4], yaw: -1.36, blood: 0.2, mood: "evil", look: { side: -1 } }), pig(W, "ai", 1, { at: [1.05, -1.7], atTall: [1.25, -4.4], yaw: -1.78, blood: 0.22, mood: "evil", look: { side: 1, smoke: true } })];
  splat(W, -2, 1.6, 4.4, 0x3d0208, [-0.6, 2.8]); splat(W, 2.3, 1.1, 4.2, 0x3d0208, [0.6, 0]); splat(W, 0.3, -0.8, 1.8, 0x3d0208);
  // jos jommallakummalla oli kypärä, se on kierähtänyt irti ja keinuu paikallaan
  const h = makeGear("helmet").children[0], hat = new THREE.Group(); h.position.set(0, 0, 0); h.rotation.z = 0;
  hat.add(h); hat.scale.setScalar(S); hat.position.y = 0.67 * S; if (hatOf !== undefined) W.sc.add(hat); follow(W, hat, [0.15, 2.9], [0.5, 4.9]);
  const lit = new THREE.PointLight(0xc4d6ff, 0.75, 7); lit.position.set(0, 2.1, 1.4); W.sc.add(lit);   // Clauden possujen naamat
  beam(W.sc, 0x86aef0, 3.4, 0.2, 0.2, 11, 0.6);
  const ash = motes(W.sc, 110, glow([[0, "rgba(200,215,240,.7)"], [1, "rgba(160,185,230,0)"]]), 0.07, -0.28);
  const beat = 60 / TRACKS.tappio.bpm;
  W.step = (t, dt) => {
    ash(t, dt); const r = Math.exp(-t * 0.28); hat.rotation.set(Math.PI + Math.sin(t * 5) * 0.4 * r, 0.6, Math.cos(t * 4.2) * 0.3 * r);
    // viimeinen potku pasuunan ensimmäisillä sävelillä
    const kick = [0, 1, 2].reduce((s, i) => { const x = t - i * beat; return s + (x > 0 ? Math.exp(-x * 7) * Math.sin(x * 30) * (0.09 - i * 0.025) : 0); }, 0); b.g.rotation.z = kick; a.g.rotation.z = kick * 0.4;
    foes.forEach((p, i) => { const k = Math.sin(t * 1.5 + i * 2); p.g.position.y = p.y * (1 + k * 0.006); p.g.rotation.z = k * 0.012; });
  };
  W.cam = (t) => ({ a: -0.16 + 0.1 * (1 - Math.exp(-t * 0.12)), y: tall ? 6.6 : 2.7, d: (tall ? 15.4 : 12.6) - 1.1 * (1 - Math.exp(-t * 0.14)), look: tall ? 0.75 : 1.25 });
  return W;
}

// ---- Tasapeli: kukaan ei jäänyt pystyyn, savu hälvenee ----
function draw() {
  const W = stage({ back: [[0, "#5a4650"], [0.4, "#2c1f28"], [1, "#0d080b"]], felt: 0x35202a, rim: 0xa98a5a, sky: 0xf3e3e6, ground: 0x2a1820, amb: 0.5, key: 0xffeedd, keyPos: [3, 11, 5], keyPow: 0.75 });
  W.dir(0xd8b0a0, 0.7, -6, 4, -6);
  pig(W, "me", 0, { at: [-2.7, 1.1], atTall: [-0.7, 3.4], yaw: -0.3, pose: lying("me", 0), blood: 0.4 }); pig(W, "me", 1, { at: [-2.2, -2.4], atTall: [-1.1, -1.2], yaw: 0.9, pose: lying("me", 1), blood: 0.4 });
  pig(W, "ai", 0, { at: [2.5, 1.3], atTall: [0.95, 1.1], yaw: 3.5, pose: lying("ai", 0, "side2"), blood: 0.4 }); pig(W, "ai", 1, { at: [2.6, -2.3], atTall: [1.1, -3.6], yaw: 2.3, pose: lying("ai", 1), blood: 0.4 });
  for (const [x, z, k, ...at] of [[-2.5, 1, 3.8, -0.6, 3.4], [2.4, 1.2, 3.6, 0.9, 1.1], [-2, -2.2, 3.4, -1, -1.2], [2.4, -2, 3.8, 1, -3.5]]) splat(W, x, z, k, undefined, at); splat(W, 0, -0.3, 2.6, SOOT);
  const map = glow([[0, "rgba(215,200,205,.5)"], [0.5, "rgba(200,185,192,.2)"], [1, "rgba(190,175,182,0)"]]);
  const smoke = Array.from({ length: 22 }, (_, i) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })); W.sc.add(m); return { m, x: rnd(4.5, -4.5), z: rnd(2, -4), p: i / 22, v: rnd(0.1, 0.05) }; });
  const dust = motes(W.sc, 60, glow([[0, "rgba(255,235,215,.6)"], [1, "rgba(255,220,190,0)"]]), 0.06, 0.06);
  W.step = (t, dt) => { dust(t, dt); smoke.forEach((s) => { const k = (s.p + t * s.v) % 1; s.m.position.set(s.x + k * 0.8, 0.3 + k * 4.2, s.z); s.m.scale.setScalar(1.2 + k * 3.4); s.m.material.opacity = Math.sin(k * Math.PI) * 0.4; }); };
  W.cam = (t) => ({ a: 0.1 + Math.sin(t * 0.1) * 0.12, y: tall ? 9.5 : 5.2, d: tall ? 16 : 12.2, look: tall ? 0.6 : 0.9 });
  return W;
}

// ---- Ruutu ----
// Musiikki voi olla vielä piirtämättä: silloin se liittyy myöhemmin samaan kohtaan
// R: piirtäjä, el: .res-elementti, jossa on h1, id: me | ai | draw, gears: { me: [[…], […]], ai: [[…], […]] }
export function createResult({ R, el, id, gears }) {
  const r = RESULTS[id]; seed = 5; GEARS = gears;
  const W = r.build(); let t0 = Infinity, last = 0, ready = Infinity;
  function resize() {
    R.setSize(innerWidth, innerHeight, false); tall = innerWidth / innerHeight < 0.9; cam.aspect = innerWidth / innerHeight; cam.fov = tall ? 38 : 30; cam.updateProjectionMatrix();
    W.fit.forEach((f) => f());
  }
  function draw(t, dt) {
    W.step(t, dt); W.faces?.forEach((f) => f(t));
    const c = W.cam(t); cam.position.set(Math.sin(c.a) * c.d, c.y, Math.cos(c.a) * c.d); cam.lookAt(look.set(0, c.look, 0)); R.render(W.sc, cam);
  }
  return {
    resize,
    // ensimmäinen kuva voi kestää, joten se piirretään peiton takana ja kello käynnistyy vasta sen jälkeen
    prepare() { el.classList.remove("play"); el.dataset.r = id; el.querySelector("h1").textContent = r.title; W.start?.(); resize(); draw(0, 0); },
    start(ms, music) { // music: lupaus kappaleesta
      t0 = ms / 1000; last = 0; ready = performance.now() + (reduce ? 0.5 : r.wait) * 1000; el.classList.add("play");
      const layers = sound.playLayers([null], LEVEL[r.track], 0, loopFrom(r.track)); sound.raiseMusic();
      music.then((b) => layers?.add(0, b)); return layers;
    },
    step(ms) { if (ms / 1000 < t0) return; const t = reduce ? 9 : ms / 1000 - t0, dt = Math.min(0.05, Math.max(0, t - last)); last = t; draw(t, dt); },
    ready: () => performance.now() >= ready,
  };
}
// Mikä tahansa näppäin, klikkaus tai napautus jatkaa; keep: valitsin osille, joiden painallus ei jatka
export function onAnyKey(fn, keep) {
  addEventListener("keydown", (e) => { if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !["Tab", "Shift", "CapsLock"].includes(e.key) && !e.target.closest?.(keep)) fn(); });
  addEventListener("pointerup", (e) => { if (!e.target.closest?.(keep)) fn(); });   // iPhone ei anna click-tapahtumaa pelkästä kankaasta
}
