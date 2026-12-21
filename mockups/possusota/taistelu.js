// Taistelupöytä. Erä: possut heitetään yksi kerrallaan vuorotellen, johtaja ensin, ja sitten ne ampuvat samassa järjestyksessä.
// createTurn() rakentaa yhden erän. Molemmilla puolilla on samat aseet ja säännöt.
import * as THREE from "../../src/vendor/three.module.js";
import { makePigMesh, colorPig } from "../../src/js/pig-model.js";
import { PIG, S, TABLE_R } from "../../src/js/physics.js";
import { equip, inner, spinAll, GATLING, GEAR, MAT, SPRING_H, ghostOf } from "./gear.js";
import { createThrowSim } from "./throw.js";
import { fx } from "./aseaanet.js";
import { chunkShape, chunkMats, dressChunk, gashShape, smearShape, shredShape, meatMat } from "./gore.js";
import { enter, save, newRun, go, reveal, drawHearts, startSound, sound, pigHp, HELMET_HP, FIGHT_TURNS, NAMES } from "./run.js";

const params = new URLSearchParams(location.search), AUTO = params.has("auto");
// Keskeneräinen peli. ?v=1…5 avaa sen sijaan irrallisen harjoitusasetelman.
const RUN = params.has("v") ? null : enter("fight", "over");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const rnd = (a, b) => a + Math.random() * (b - a);
const isUnder = (o, g) => { for (; o; o = o.parent) if (o === g) return true; return false; };
const ownerOf = (o) => { for (; o; o = o.parent) if (o.userData.owner) return o.userData.owner; return null; };
const onFelt = (p) => p.x * p.x + p.z * p.z < TABLE_R * TABLE_R;
const has = (p, id) => !!inner(p).getObjectByName(id);
const sim = createThrowSim();

const R = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), antialias: true, alpha: true });
R.setPixelRatio(Math.min(devicePixelRatio, 2));
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 200);

// Possut asennoissaan varusteineen
const STAND = (PIG.h + PIG.legP + 0.06) * S;
function pig(color, gear, pos, rot) {
  const p = makePigMesh(); if (color) colorPig(p, color);
  gear.forEach((id) => equip(p, id));
  p.g.position.set(...pos); p.g.rotation.set(...rot);
  p.g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  p.g.userData.owner = p.g; return p;
}
// Harjoitusasetelmat ilman kauppaa: ?v=1…5, varusteet possuittain
const VOL = { 1: 1, 3: 3, 4: 4, 5: 5 }[params.get("v")] || 2;
const SCEN = {
  1: { me1: ["broadside", "helmet"], me2: ["mortar", "periscope"], ai1: ["broadside", "helmet", "belt"], ai2: ["mortar", "gatling", "deadman"] },
  2: { me1: ["broadside", "rockets", "gatling"], me2: ["mortar", "broadside"], ai1: ["tesla", "helmet"], ai2: ["mortar", "gatling", "deadman"] },
  3: { me1: ["flamer", "fins"], me2: ["harpoon", "spikes"], ai1: ["broadside", "helmet"], ai2: ["mortar", "gatling", "deadman"] },
  4: { me1: ["mines", "fins"], me2: ["flamer", "shotguns", "gyro"], ai1: ["broadside", "helmet"], ai2: ["mortar", "gatling", "deadman"] },
  5: { me1: ["tesla", "springs"], me2: ["rifle", "periscope"], ai1: ["harpoon", "helmet", "plates", "smoke"], ai2: ["mines", "gatling", "deadman"] },
}[VOL];
// Yksi possu taistelussa. Kunto, haavat ja kypärä säilyvät vuorosta toiseen.
function makeUnit(side, color, [gear, pos, rot], hp, max, barId, nId) {
  const p = pig(color, gear, pos, rot), aug = Object.fromEntries(Object.keys(GEAR).filter((id) => GEAR[id].kind === "lisä").map((id) => [id, has(p, id)]));
  return { p, side, gear, hp, max, barId, nId, aug, wounds: [], char: 0, dmDone: false, base: p.mats.map((m) => m.color.clone()),
    helmetHp: aug.helmet ? HELMET_HP : 0,
    bounce: aug.springs ? 0.62 : 0.32,                   // jousisorkat pomppivat
    damp: aug.gyro ? 18 : 8 };                            // gyro vaimentaa keinunnan
}
// Pelissä possut seisovat omilla laidoillaan niillä varusteilla, jotka kaupasta on ostettu
function lineUp(side) {
  return RUN.pigs[side].map(({ gear }, i) => {
    const x = side === "me" ? -4.4 : 4.4, y = STAND + (gear.includes("springs") ? (SPRING_H + 0.04) * S : 0);
    return makeUnit(side, side === "ai" ? "blue" : null, [gear, [x + rnd(-0.4, 0.4), y, (i ? 2.3 : -2.1) + rnd(-0.4, 0.4)], [0, (side === "ai" ? Math.PI : 0) + rnd(-0.5, 0.5), 0]],
      pigHp(RUN.round, gear), pigHp(RUN.round, gear), (side === "me" ? "mBar" : "cBar") + (i ? 2 : ""), (side === "me" ? "mHp" : "cHp") + (i ? 2 : ""));
  });
}
if (RUN) {
  for (const side of ["me", "ai"]) document.querySelectorAll(`.team.${side} .unit > span:first-child`).forEach((el, i) => (el.textContent = NAMES[side][i]));
  document.body.classList.add("run");
}
document.getElementById("volLbl").textContent = RUN ? `Kierros ${RUN.round}` : `Asetelma ${VOL} / 5`;
if (!RUN) document.getElementById("dots").innerHTML = [1, 2, 3, 4, 5].map((n) =>
  `<a href="?v=${n}" class="${n === VOL ? "cur" : ""}" aria-label="Asetelma ${n}"${n === VOL ? ' aria-current="true"' : ""}></a>`).join("");

function frame() {
  const w = innerWidth, h = innerHeight;
  R.setSize(w, h, false);
  // koko pöydän leveys mahtuu kuvaan myös pystyssä
  const tall = w / h < 0.9;
  cam.aspect = w / h; cam.fov = tall ? 44 : 34;
  const target = new THREE.Vector3(tall ? 0 : 0.3, 0, 0.5), elev = tall ? 1.05 : 0.9;
  const dist = Math.max(19.5, 8.4 / (Math.tan(cam.fov * Math.PI / 360) * cam.aspect));
  cam.position.set(0, Math.sin(elev) * dist, Math.cos(elev) * dist).add(target);
  cam.lookAt(target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}
addEventListener("resize", frame); frame();

const v3 = new THREE.Vector3();
function toScreen(p) { v3.copy(p).project(cam); return [((v3.x + 1) / 2) * innerWidth, ((1 - v3.y) / 2) * innerHeight]; }
// Ääni pöydän kohdasta: panorointi seuraa paikkaa ruudulla
const panOf = (p) => Math.max(-0.75, Math.min(0.75, ((toScreen(p)[0] / innerWidth) * 2 - 1) * 0.8));
const snd = (name, p, k, x) => { if (fx.on) fx.play(name, panOf(p), k, x); };
// Jatkuvat äänet kerätään askeleen ajan: molempien puolten aseista kuuluu kovempi, ja hiljenneet sammutetaan
let hums = new Map(), hummed = new Set();
const hum = (name, level, x = 0, p = null) => { if (level > (hums.get(name)?.level || 0)) hums.set(name, { level, x, p }); };
function flushHum() {
  if (fx.on) for (const name of new Set([...hums.keys(), ...hummed])) { const h = hums.get(name); fx.loop(name, h?.level || 0, h?.x || 0, h?.p ? panOf(h.p) : 0); }
  hummed = new Set(hums.keys()); hums = new Map();
}

// epäsäännöllisiä läiskiä
const blobs = Array.from({ length: 5 }, () => {
  const g = new THREE.CircleGeometry(1, 18), a = g.attributes.position;
  for (let i = 1; i < a.count; i++) { const k = rnd(0.7, 1.25); a.setXY(i, a.getX(i) * k, a.getY(i) * k); }
  return g.rotateX(-Math.PI / 2);
});

// Läiskät leikataan pöydän reunaan
function onTable(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("void main() {", "varying vec2 vTable;\nvoid main() {\n  vTable = (modelMatrix * vec4(position, 1.0)).xz;");
    sh.fragmentShader = sh.fragmentShader.replace("void main() {", `varying vec2 vTable;\nvoid main() {\n  if (length(vTable) > ${(TABLE_R - 0.1).toFixed(2)}) discard;`);
  };
  return mat;
}

function createTurn(T) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff0f3, 0x3a1020, 0.7));
  const sun = new THREE.DirectionalLight(0xffffff, 0.85);
  sun.position.set(5, 12, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); sun.shadow.bias = -0.0005;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffe6ee, 0.25); fill.position.set(-6, 5, 8); scene.add(fill);

  // Pöytä kuten pelissä. Kultareunus on vain reuna: sen yli voi pudota.
  const table = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R + 0.2, 0.4, 96), new THREE.MeshStandardMaterial({ color: 0x3f1322, roughness: 0.95 }));
  table.position.y = -0.2; table.receiveShadow = true; scene.add(table);
  const rimM = new THREE.MeshStandardMaterial({ color: 0xe8b23a, roughness: 0.3, metalness: 0.45 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R, 0.18, 16, 128), rimM);
  rim.rotation.x = Math.PI / 2; rim.position.y = -0.11; scene.add(rim);

  const HUMAN = !AUTO;
  const units = T.units, foesOf = (side) => units.filter((u) => u.side !== side), matesOf = (side) => units.filter((u) => u.side === side);
  const part = (u, name) => u && inner(u.p).getObjectByName(name);
  const awake = (u) => P.phase === "fight" && u === P.gunner && P.t > 0.35 && u?.hp > 0 && !u.falling;   // yksi possu ampuu kerrallaan, heittojärjestyksessä
  for (const m of T.props) scene.add(m);                 // edellisen erän veri, noki ja roina jäävät pöydälle

  // ---- Raketit, savu ja räjähdykset ----
  const rocketG = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.42, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.6, roughness: 0.4 }));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8462f, roughness: 0.45 }));
    nose.position.z = 0.29;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc35a }));
    flame.position.z = -0.36;
    rocketG.add(body, nose, flame);
  }
  const smokeGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const puffs = Array.from({ length: 90 }, () => {
    const m = new THREE.Mesh(smokeGeo, new THREE.MeshBasicMaterial({ color: 0xd9c7cf, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; scene.add(m); return { m, life: 0 };
  });
  let puffI = 0;
  function puff(p, big) {
    const q = puffs[puffI++ % puffs.length];
    q.m.position.copy(p); q.m.visible = true; q.life = 1; q.big = big ? 2.4 : 1; q.m.material.color.setHex(big ? 0x5a4a50 : 0xd9c7cf);
  }
  const blastGeo = new THREE.IcosahedronGeometry(0.5, 2);
  const blasts = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(blastGeo, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.visible = false; scene.add(m); return { m, life: 0 };
  });
  // Valot ovat kalliita: aseet pyytävät lampun, ja vain neljä kirkkainta piirretään
  const lamps = [], glows = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffffff, 0, 9); scene.add(l); return l; });
  const lamp = (color, distance) => { const l = { color: new THREE.Color(color), distance, intensity: 0, position: new THREE.Vector3() }; lamps.push(l); return l; };
  function updateLamps() {
    lamps.sort((a, b) => b.intensity - a.intensity);
    glows.forEach((g, i) => { const l = lamps[i]; g.intensity = l.intensity; g.distance = l.distance; g.color.copy(l.color); g.position.copy(l.position); });
  }
  const flash = lamp(0xff9a40, 9);

  const tubes = [[-0.22, 0.1], [0, -0.1], [0.22, 0.1]].map(([x, z]) => new THREE.Vector3(x, -1.14, z));
  const over = document.createElement("div"); document.getElementById("over").appendChild(over);
  const chips = [];
  function addChip(u, html) {
    const el = document.createElement("div"); el.className = "chip"; el.innerHTML = html; over.appendChild(el);
    chips.push({ el, u });
  }

  // ---- Veri ----
  const UP = new THREE.Vector3(0, 1, 0), HURT = new THREE.Color(0xc0101c);
  const bloodM = new THREE.MeshStandardMaterial({ color: 0x8a0711, roughness: 0.18, metalness: 0.15 });
  const decalM = onTable(new THREE.MeshStandardMaterial({ color: 0x5e030a, roughness: 0.15, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
  const drops = Array.from({ length: 420 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 5), bloodM); m.visible = false; scene.add(m);
    return { m, vel: new THREE.Vector3(), on: false };
  });
  const chunks = Array.from({ length: 40 }, () => {
    const m = new THREE.Mesh(chunkShape()[0], chunkMats()); m.castShadow = true; m.visible = false; scene.add(m);
    return { m, vel: new THREE.Vector3(), spin: new THREE.Vector3(), on: false, size: 1, life: 1, landed: false };
  });
  const decals = Array.from({ length: 320 }, (_, i) => {
    const m = new THREE.Mesh(blobs[i % blobs.length], decalM); m.visible = false; m.receiveShadow = true; m.renderOrder = 1; scene.add(m); return m;
  });
  let dropI = 0, chunkI = 0, decalI = 0;
  const dv = new THREE.Vector3(), CHUNK_FADE = 0.45;   // s: pala häipyy näin nopeasti pöytään osuttuaan
  function drop(p, vel, r) {
    const d = drops[dropI++ % drops.length];
    d.m.position.copy(p); d.m.scale.setScalar(r); d.vel.copy(vel); d.on = true; d.m.visible = true;
  }
  function splat(x, z, size, vx, vz) {
    if (Math.hypot(x, z) > TABLE_R - 0.15) return;
    const m = decals[decalI++ % decals.length];
    const sp = Math.hypot(vx, vz), stretch = 1 + Math.min(2.2, sp * 0.35);
    m.position.set(x, 0.006, z); m.rotation.set(0, -Math.atan2(vz, vx), 0);
    m.scale.set(size * stretch, 1, size); m.visible = true;
  }
  // t = possu, josta palat irtoavat: niissä on sen nahkaa
  function spray(p, n, dir, count, nChunks, t) {
    for (let i = 0; i < count; i++) {
      const vel = n.clone().multiplyScalar(rnd(1, 3.8))
        .add(new THREE.Vector3(rnd(-1.6, 1.6), rnd(1, 3.5), rnd(-1.6, 1.6)))
        .addScaledVector(dir, rnd(0, 2.5));
      drop(p, vel, rnd(0.025, 0.07));
    }
    for (let i = 0; i < nChunks; i++) {
      const c = chunks[chunkI++ % chunks.length];
      const [geo, size] = chunkShape();
      c.m.geometry = geo; dressChunk(c.m.material, t.side); c.size = size; c.m.scale.setScalar(size); c.m.rotation.set(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28));
      c.m.position.copy(p); c.vel.copy(n).multiplyScalar(rnd(2, 4)).add(new THREE.Vector3(rnd(-2, 2), rnd(3, 6), rnd(-2, 2)));
      c.spin.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)); c.on = true; c.m.visible = true; c.life = 1; c.landed = false;
    }
  }

  // ---- Kappaleet: jousitettu liike (isku, pomppu, kierähdys, keinahdus, litistys) ----
  const ray = new THREE.Raycaster();
  const yq = new THREE.Quaternion(), tq = new THREE.Quaternion(), V = () => new THREE.Vector3();
  let clock = 0, shake = 0;
  function makeBody(p) {
    return { p0: p.g.position.clone(), q0: p.g.quaternion.clone(), off: V(), vel: V(), hop: 0, vy: 0,
      yaw: 0, yawV: 0, tilt: 0, tiltV: 0, rest: 0, axis: new THREE.Vector3(1, 0, 0), sq: 0, sqV: 0 };
  }
  function land(b, speed) {
    const a = rnd(0, Math.PI * 2);
    b.axis.set(Math.cos(a), 0, Math.sin(a)); b.tiltV += speed * 0.35; b.sqV -= speed * 0.45;
    for (let i = 0; i < 7; i++) {
      const a2 = (i / 7) * Math.PI * 2;
      puff(b.p.g.position.clone().setY(0.12).add(new THREE.Vector3(Math.cos(a2) * 0.9, 0, Math.sin(a2) * 0.9)), false);
    }
    snd("thud", b.p.g.position, Math.min(1, speed / 14)); shake = Math.max(shake, 0.15);
  }
  function moveBody(b, dt) {
    b.off.addScaledVector(b.vel, dt); b.vel.multiplyScalar(Math.exp(-2.3 * dt));
    b.vy -= 30 * dt; b.hop += b.vy * dt;
    const g = b.p.g; g.position.copy(b.p0).add(b.off);
    // reunan yli: ei seinää, possu keikahtaa ja putoaa
    if (!b.falling && b.hop <= 0 && !onFelt(g.position)) fallOff(b);
    if (b.falling) {
      const out = V().set(g.position.x, 0, g.position.z).normalize();
      if (b.vel.dot(out) < 2.2) b.vel.addScaledVector(out, dt * 14);
      b.rest += dt * 9; if (b.hop < -11) { b.gone = true; g.visible = false; }
    } else if (b.hop < 0) {
      b.hop = 0;
      if (b.vy < -6) land(b, -b.vy);
      b.vy = b.vy < -2.5 ? -b.vy * (b.bounce || 0.32) : 0;
    }
    b.yaw += b.yawV * dt; b.yawV *= Math.exp(-3 * dt);
    b.tiltV += (-110 * (b.tilt - b.rest) - (b.damp || 8) * b.tiltV) * dt; b.tilt += b.tiltV * dt;
    b.sqV += (-260 * b.sq - 11 * b.sqV) * dt; b.sq += b.sqV * dt;
    g.position.y += b.hop;
    g.quaternion.copy(b.q0).premultiply(tq.setFromAxisAngle(b.axis, b.tilt * 0.5)).premultiply(yq.setFromAxisAngle(UP, b.yaw));
    g.scale.setScalar(S * (1 + b.sq * 0.6));
  }
  function fallOff(b) {
    b.falling = true; b.fell = b.hp > 0; b.pool.visible = false;
    if (b.axis.crossVectors(UP, V().set(b.p.g.position.x, 0, b.p.g.position.z)).lengthSq() < 0.01) b.axis.set(1, 0, 0);
    b.axis.normalize();
    if (b.hp <= 0) return;
    tagFor(b, "fall", () => "Putosi"); cry(b, 9); b.dmDone = true; b.burn = 0;
    setHp(b, 0);
  }
  const center = (b) => b.p.g.position.clone().add(new THREE.Vector3(0, 0.12, 0));

  // ---- Kohteet: HP, osumareaktio, haavat ja kuolema ----
  // Kaikki neljä possua ovat samanlaisia yksiköitä: kuka tahansa voi ampua, osua, pudota ja kuolla.
  function enter(u) {
    Object.assign(u, makeBody(u.p), { luck: 1, flying: false, falling: !!u.gone, total: 0, flash: 0, poolR: 0, poolMax: 0, burn: 0, tick: 0, jet: 0, zap: 0, dmFuse: 0, smoked: false });
    u.p.g.scale.setScalar(S); u.p.g.visible = !u.gone; scene.add(u.p.g);
    u.dmg = document.createElement("div"); u.dmg.className = "dmg"; u.dmg.hidden = true; over.appendChild(u.dmg);
    u.pool = new THREE.Mesh(blobs[0], decalM); u.pool.visible = false; u.pool.renderOrder = 1; scene.add(u.pool);
    u.hpEl = document.createElement("div"); u.hpEl.className = "hp"; u.hpEl.innerHTML = "<i></i>";
    u.hpEl.style.setProperty("--c", u.side === "me" ? "var(--pink)" : "var(--blue)"); over.appendChild(u.hpEl);
    setHp(u, u.hp);
  }
  units.forEach(enter);
  function setHp(t, n) {
    t.hp = n; document.getElementById(t.nId).textContent = n;
    const f = (n / t.max) * 100 + "%"; document.getElementById(t.barId).style.width = f; t.hpEl.firstChild.style.width = f;
  }
  function wound(t, point, normal, k = 1) {
    const inn = inner(t.p);
    const q = inn.getWorldQuaternion(new THREE.Quaternion()).invert();
    const ln = normal.clone().applyQuaternion(q).normalize();
    const lp = inn.worldToLocal(point.clone());
    const rot = new THREE.Quaternion().setFromUnitVectors(UP, ln);
    const tan = new THREE.Vector3(1, 0, 0).applyQuaternion(rot), bit = new THREE.Vector3(0, 0, 1).applyQuaternion(rot);
    const add = (geo, mat, r, flat, du, dv) => {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(r * rnd(0.85, 1.2), r * flat, r); m.quaternion.copy(rot).multiply(tq.setFromAxisAngle(UP, rnd(0, 6.28)));
      m.position.copy(lp).addScaledVector(tan, du).addScaledVector(bit, dv);
      inn.add(m); t.wounds.push(m);
    };
    // revennyt haava, sen ympärillä roiskeita ja isoissa haavoissa roikkuvia repaleita
    add(gashShape(), meatMat, 0.32 * k, 0.8, 0, 0);
    for (let i = 0; i < 9 * k; i++) add(smearShape(), bloodM, rnd(0.05, 0.15) * k, 0.4, rnd(-0.6, 0.6) * k, rnd(-0.6, 0.6) * k);
    if (k >= 0.8) for (let i = 0; i < 3; i++) { const a = rnd(0, 6.28); add(shredShape(), meatMat, rnd(0.1, 0.17) * k, 0.9, Math.cos(a) * 0.24 * k, Math.sin(a) * 0.24 * k); }
  }
  function boom(point, k = 1, name = "boom") {
    if (name) snd(name, point, k);
    const b = blasts.find((x) => x.life <= 0) || blasts[0];
    b.m.position.copy(point); b.m.visible = true; b.life = 1;
    flash.position.copy(point).add(new THREE.Vector3(0, 0.8, 0)); flash.intensity = 3 * k;
    for (let i = 0; i < 3; i++) puff(point.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), rnd(0, 0.5), rnd(-0.3, 0.3))), true);
    shake = Math.max(shake, 0.3 * k);
  }
  // Osuma: haava osumakohtaan, veri, reaktio ja vahinko. o = { dmg, knock, blood, chunks, wound, blast, shake }
  function impact(t, from, to, o) {
    const dir = to.clone().sub(from).normalize();
    ray.set(from, dir); ray.far = from.distanceTo(to) + 2;
    const h = ray.intersectObject(t.p.g, true)[0];
    const point = h ? h.point : to;
    const normal = h ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : dir.clone().negate();
    // harvinainen asento kovettaa ampujan aseita (luck)
    // lisäosat: kypärä ja levyt syövät vahinkoa osumakohdan mukaan, savuheitin laukeaa
    const dmg = armorHit(t, point, o.by ? Math.floor(o.dmg * o.by.luck + Math.random()) : o.dmg, o.kind);
    popSmoke(t);
    if (dmg <= 0) { sparkAt(point, normal, 10); t.vel.addScaledVector(new THREE.Vector3(dir.x, 0, dir.z).normalize(), o.knock * 0.3 * heavyK(t)); t.tiltV += 1.5; return; }
    if (h && o.wound) wound(t, point, normal, o.wound);
    spray(point, normal, dir, o.blood, o.chunks, t);
    snd("flesh", point, Math.min(1, dmg / 6));
    if (o.blast) boom(point);

    const k = o.knock * 1.3, hz = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    t.vel.addScaledVector(hz, k * heavyK(t)); t.vy = Math.max(t.vy, k * 1.75 * heavyK(t)); t.yawV += rnd(-2.5, 2.5) * k;
    t.axis.crossVectors(UP, hz).normalize(); t.tiltV += k * 2.9; t.sqV -= k * 2.1; t.flash = o.blast ? 1 : Math.max(t.flash, 0.6);
    t.poolMax = Math.min(1.35, t.poolMax + (o.blast ? 0.45 : 0.08));

    shake = Math.max(shake, o.shake);
    damage(t, dmg, hz, point);
  }
  // Possu ääntelee vahingon mukaan: röhkäisy, kiljaisu tai kuolinhuuto. Jokaisella on oma sävelkorkeutensa.
  function cry(t, n) {
    const now = performance.now(), pitch = [1, 1.16, 0.9, 1.06][units.indexOf(t)] || 1, at = center(t);
    if (t.hp === 0) { t.cryAt = now + 2000; snd("death", at, 1, pitch); snd("gore", at); return; }
    if (now < (t.cryAt || 0) && n < (t.cryN || 0) + 3) return;
    t.cryN = n; t.cryAt = now + (n > 1 ? 480 : 700) + Math.random() * 250;
    if (n > 1 || t.burn > 0) snd("squeal", at, Math.min(1, n / 9), pitch); else snd("grunt", at, 1, pitch);
  }
  // Vahinko ja kuolema: possu kaatuu iskun suuntaan ja vuotaa tyhjiin
  function damage(t, n, hz, point) {
    const was = t.hp;
    if (was <= 0) return;
    setHp(t, Math.max(0, t.hp - n));
    t.total += Math.min(n, was); t.dmg.textContent = "−" + t.total; t.dmg.hidden = false;
    t.dmg.classList.remove("go"); void t.dmg.offsetWidth; t.dmg.classList.add("go");
    cry(t, n);
    if (was > 0 && t.hp === 0) {
      hz = hz || new THREE.Vector3(rnd(-1, 1), 0, rnd(-1, 1)).normalize();
      t.rest = 2.6; t.axis.crossVectors(UP, hz).normalize(); t.tiltV += 6; t.vel.addScaledVector(hz, 2); t.vy = 5;
      spray(point || center(t), UP, hz, 110, 10, t); t.poolMax = 1.9; t.flash = 1; shake = 0.4;
      armDeadman(t);
    }
  }

  // ---- Aseiden yhteiset osat ----
  const D2R = THREE.MathUtils.degToRad, clampA = (v, a) => Math.max(-a, Math.min(a, v));
  const CHAR = new THREE.Color(0x2a140e), ZAP = new THREE.Color(0xd8f2ff), X1 = new THREE.Vector3(1, 0, 0);
  const sparkM = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparks = Array.from({ length: 50 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 4), sparkM); m.visible = false; scene.add(m);
    return { m, vel: V(), life: 0 };
  });
  let sparkI = 0;
  function sparkAt(p, n, count = 7) {
    for (let i = 0; i < count; i++) {
      const s = sparks[sparkI++ % sparks.length];
      s.m.position.copy(p); s.life = rnd(0.15, 0.35); s.m.visible = true;
      s.vel.copy(n).multiplyScalar(rnd(1.5, 4)).add(new THREE.Vector3(rnd(-2, 2), rnd(0.5, 3), rnd(-2, 2)));
    }
  }
  function updateSparks(dt) {
    for (const s of sparks) {
      if (s.life <= 0) continue;
      s.life -= dt; s.vel.y -= 20 * dt; s.m.position.addScaledVector(s.vel, dt);
      s.m.visible = s.life > 0; s.m.scale.setScalar(Math.max(0.2, s.life * 3));
    }
  }

  const G4 = 24;                                           // miinojen ja kranaattien painovoima

  // ---- Miinat: laskeutunut possu sinkoaa ne ympärilleen. Painolaukaisin, viritys, ketjureaktio. ----
  const MINE_R = 1.7, TRIG = 1, BLAST_R = GEAR.mines.range, ARM = 0.4, SEEK = 2.4, PULL = 14;
  const mineRing = new THREE.RingGeometry(SEEK - 0.035, SEEK, 72).rotateX(-Math.PI / 2);
  // kasetti ladataan täyteen joka erän alussa
  const mines4 = units.filter((u) => u.hp > 0 && u.gear.includes("mines")).flatMap((u) => {
    const kit = part(u, "mines"), left = kit.children.filter((c) => c.isGroup);
    u.mineKit = u.mineKit || left.map((g) => g.clone());
    left.forEach((g) => kit.remove(g)); u.mineKit.forEach((g) => kit.add(g.clone()));
    return kit.children.filter((c) => c.isGroup).map((g, i) => {
      const led = g.children[g.children.length - 1];
      led.material = led.material.clone();
      const ring = new THREE.Mesh(mineRing, new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0, depthWrite: false }));
      ring.visible = false; scene.add(ring);
      return { g, led, ring, u, i, side: u.side, state: "held", vel: V(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), age: 0, armT: 0, fuse: 0 };
    });
  });
  mines4.forEach((m) => setLed(m, false));
  // edellisestä erästä pöydälle jääneet miinat ovat yhä virittyneinä
  for (const m of T.mines) { scene.add(m.g, m.ring); mines4.push(m); }
  const scorch4 = Array.from({ length: 6 }, (_, i) => {
    const m = new THREE.Mesh(blobs[i % blobs.length], onTable(new THREE.MeshStandardMaterial({ color: 0x0e0605, roughness: 1, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })));
    m.visible = false; scene.add(m); return m;
  });
  let scorchI = 0;
  // Miina lentää kasetista lyhyessä kaaressa possun viereen; kolme miinaa tasavälein, ei reunan yli
  function spreadMine(m) {
    scene.attach(m.g);
    const c = m.u.p.g.position, p = m.g.position, time = 0.42;
    m.u.mineTurn = m.i ? m.u.mineTurn : rnd(0, 6.28);
    let a = m.u.mineTurn + (m.i / 3) * Math.PI * 2, r = MINE_R; const to = V();
    for (let k = 0; k < 24; k++) {
      to.set(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r);
      if (Math.hypot(c.x + Math.cos(a) * (r + 0.6), c.z + Math.sin(a) * (r + 0.6)) < TABLE_R - 0.3) break;
      a += (k % 2 ? -1 : 1) * (k + 1) * 0.16;
    }
    p.y = Math.max(p.y, 0.3);
    m.vel.set((to.x - p.x) / time, 0.5 * G4 * time - p.y / time, (to.z - p.z) / time);
    m.q0.copy(m.g.quaternion); m.q1.setFromAxisAngle(UP, rnd(0, 6.28));
    m.state = "falling"; m.age = 0; snd("lock", p); puff(p.clone(), false);
  }
  const MINE_Y = 0.026;
  function setLed(m, on, hot) {
    const c = on ? (hot ? 0xffffff : 0xff2a1a) : 0x2a0806;
    m.led.material.color.setHex(c); m.led.material.emissive.setHex(on ? 0xff2a1a : 0x000000);
    m.led.material.emissiveIntensity = hot ? 3 : 1.4;
  }
  function detonate(m) {
    m.state = "gone"; m.g.visible = false; m.ring.visible = false;
    const p = m.g.position.clone();
    boom(p.clone().setY(0.25), 1.3); sparkAt(p.clone().setY(0.1), UP, 16);
    for (let i = 0; i < 6; i++) puff(p.clone().add(new THREE.Vector3(rnd(-0.5, 0.5), rnd(0.1, 0.6), rnd(-0.5, 0.5))), true);
    const sc = scorch4[scorchI++ % scorch4.length];
    sc.position.set(p.x, 0.007, p.z); sc.rotation.y = rnd(0, 6.28); sc.scale.set(0.75, 1, 0.75); sc.visible = true;
    shake = Math.max(shake, 0.55);
    for (const t of foesOf(m.side)) {
      const c = center(t), d = Math.hypot(c.x - p.x, c.z - p.z);
      if (t.flying || d > BLAST_R) continue;
      const k = 1 - d / BLAST_R, out = new THREE.Vector3(c.x - p.x, 0, c.z - p.z);
      if (out.lengthSq() < 1e-4) out.set(rnd(-1, 1), 0, rnd(-1, 1));
      out.normalize();
      if (t.hp > 0) impact(t, p.clone().setY(0.02), c, { kind: "blast", dmg: Math.max(2, Math.round(GEAR.mines.dmg * (0.5 + 0.5 * k))), knock: 0, blood: 40 + 50 * k, chunks: Math.round(3 + 5 * k), wound: 0.6 + 0.6 * k, blast: false, shake: 0.5 });
      else spray(c, UP, out, 50, 5, t);
      // isku alhaalta: possu lentää ilmaan ja kieppuu
      t.vy = Math.max(t.vy, (4 + 6 * k) * heavyK(t)); t.vel.addScaledVector(out, (1.5 + 2.5 * k) * heavyK(t));
      t.axis.crossVectors(UP, out).normalize(); t.tiltV += 5 + 6 * k; t.yawV += rnd(-6, 6); t.flash = 1;
      t.poolMax = Math.min(1.9, t.poolMax + 0.4);
    }
    // paineaalto heiluttaa omiakin
    for (const b of matesOf(m.side)) {
      if (b.flying) continue;
      const d = Math.hypot(b.p.g.position.x - p.x, b.p.g.position.z - p.z);
      if (d < 2.2) { const out = b.p.g.position.clone().sub(p).setY(0).normalize(); b.vel.addScaledVector(out, 1.2); b.vy = Math.max(b.vy, 2); b.axis.crossVectors(UP, out).normalize(); b.tiltV += 3; }
    }
    // ketjureaktio: lähellä olevat miinat laukeavat perässä
    for (const o of mines4) if (o !== m && (o.state === "ground" || o.state === "falling") && o.g.position.distanceTo(p) < 1.3) { o.state = "trip"; o.fuse = rnd(0.1, 0.18); }
  }
  function updateMines(dt) {
    for (const m of mines4) {
      if (m.state === "held" || m.state === "gone") continue;
      m.age += dt;
      const p = m.g.position;
      if (m.state === "falling") {
        m.vel.y -= G4 * dt; p.addScaledVector(m.vel, dt);
        m.g.quaternion.copy(m.q0).slerp(m.q1, Math.min(1, m.age / 0.3));
        setLed(m, Math.floor(m.age * 4) % 2 === 0, false);
        // suora osuma possuun laukaisee heti, ilman viritystä
        if (foesOf(m.side).some((t) => t.hp > 0 && !t.flying && p.distanceTo(center(t)) < 0.8)) { m.state = "trip"; m.fuse = 0; }
        else if (!onFelt(p)) { if (p.y < -9) { m.state = "gone"; m.g.visible = false; } }
        else if (p.y <= MINE_Y) {
          p.y = MINE_Y;
          if (m.vel.y < -2) { m.vel.y *= -0.25; m.vel.x *= 0.55; m.vel.z *= 0.55; snd("mineDrop", p); puff(p.clone().setY(0.1), false); sparkAt(p.clone().setY(0.05), UP, 3); }
          else { m.vel.y = 0; m.state = "ground"; m.armT = 0; m.g.quaternion.copy(m.q1); }
        }
      } else if (m.state === "ground") {
        p.addScaledVector(m.vel, dt); m.vel.multiplyScalar(Math.exp(-7 * dt));
        if (!onFelt(p)) { m.state = "falling"; m.age = 1; m.q1.copy(m.g.quaternion); m.ring.visible = false; continue; }
        const was = m.armed || m.armT >= ARM;
        if (m.vel.length() < 0.08) m.armT += dt;
        const armed = m.armed || m.armT >= ARM; m.armed = armed; m.pull = false;
        // magneetti: viritetty miina liukuu lähintä aseistettua vihollista kohti
        if (armed && P.phase !== "fly") {
          let t = null, near = SEEK;
          for (const f of foesOf(m.side)) {
            const g = f.p.g.position, d = Math.hypot(g.x - p.x, g.z - p.z);
            if (f.hp > 0 && !f.flying && f.hop < 0.35 && d < near) { near = d; t = g; }
          }
          if (t) { m.pull = true; m.vel.x += ((t.x - p.x) / near) * PULL * dt; m.vel.z += ((t.z - p.z) / near) * PULL * dt; }
        }
        if (armed && !was) snd("mineArm", p);
        m.ring.visible = true; m.ring.position.set(p.x, 0.018, p.z);
        m.ring.material.opacity += ((armed ? 0.35 : 0.1) - m.ring.material.opacity) * Math.min(1, dt * 8);
        setLed(m, armed ? (clock * 5) % 1 < 0.25 : Math.floor(m.age * 4) % 2 === 0, false);
        // painolaukaisin: vihollinen maassa laukaisimen päällä
        if (armed && P.phase !== "fly") for (const t of foesOf(m.side)) {
          if (t.flying) continue;
          const g = t.p.g.position;
          if (t.hop < 0.35 && Math.hypot(g.x - p.x, g.z - p.z) < TRIG) { m.state = "trip"; m.fuse = 0.14; snd("mineTrip", p); break; }
        }
      } else if (m.state === "trip") {
        if (P.phase === "fly") continue;                     // lennon aikana possut kulkevat fysiikan radalla
        m.fuse -= dt; setLed(m, true, true);
        m.ring.material.opacity = 0.9; m.ring.scale.setScalar(Math.max(0.1, m.fuse / 0.14));
        if (m.fuse <= 0) detonate(m);
      }
    }
    // magneetin vetämä miina raapii huopaa, sitä kovempaa mitä nopeammin se liukuu
    const slide = mines4.find((m) => m.state === "ground" && m.pull), v = slide ? Math.min(1, Math.hypot(slide.vel.x, slide.vel.z) / 2) : 0;
    hum("drag", slide ? 0.35 + 0.65 * v : 0, v, slide?.g.position);
  }

  function zapShake(b, dt) {
    if (!(b.zap > 0)) return;
    b.zap -= dt;
    b.tilt += rnd(-0.06, 0.06); b.yaw += rnd(-0.04, 0.04); b.sq = rnd(-0.02, 0.06);
    if (Math.random() < dt * 14) puff(center(b).add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(0.2, 0.6), rnd(-0.4, 0.4))), true);
    if (Math.random() < dt * 10) sparkAt(center(b).add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(-0.1, 0.4), rnd(-0.4, 0.4))), UP, 2);
  }

  // ==== Aseet ====
  // Kummallakin puolella on oma sarjansa, ja molemmat ampuvat samoilla säännöillä.
  // Ase sidotaan siihen elossa olevaan possuun, jolla se on.
  function arsenal(side) {
  const allies = matesOf(side), targets = foesOf(side), TINT = side === "ai" ? 0x7fb2e8 : 0xf48fa8;
  const carrier = (id) => allies.find((u) => u.hp > 0 && u.gear.includes(id));
  // ---- Pyörretykki: haarukkajalusta, jolla on oikeat kääntörajat ja -nopeudet ----
  const gat = carrier("gatling");
  const gBase = part(gat, "gatlingBase"), HAS_GAT = !!gBase, gYaw = gBase?.getObjectByName("yaw");
  const gAim = gYaw?.getObjectByName("aim"), gSpin = gAim?.getObjectByName("spin");
  if (gSpin) gSpin.userData.manual = true;
  const YL = D2R(GATLING.yaw), P0 = D2R(GATLING.pitch[0]), P1 = D2R(GATLING.pitch[1]);
  const YR = D2R(GATLING.yawRate), PR = D2R(GATLING.pitchRate), G_RANGE = GATLING.range;
  const ACQ = 0.3, RPS = 11, AMMO = 14;
  const gun = { yaw: gYaw?.rotation.y || 0, pit: -(gAim?.rotation.z || 0), target: null, lock: 0, heat: 0, spinV: 0, acc: 0, ammo: AMMO, firing: false, reach: new Map() };
  const gatG = part(gat, "gatling");
  const blockers = [];
  for (const { p } of units) p.g.traverse((o) => { if (o.isMesh && !isUnder(o, gatG)) blockers.push(o); });

  // Kohteen suunta jalustan koordinaateissa: kääntö (yaw), kallistus (pit) ja etäisyys
  function solve(tp) {
    const lp = gBase.worldToLocal(tp.clone()).sub(gYaw.position);
    return { yaw: Math.atan2(lp.z, -lp.x), pit: Math.atan2(lp.y, Math.hypot(lp.x, lp.z)), dist: tp.distanceTo(gYaw.getWorldPosition(V())) };
  }
  // Ylettyykö ase: kantama, kääntörajat ja vapaa tulilinja (possut, oma vartalo)
  function reachOf(t) {
    if (t.hp <= 0) return { why: "dead" };
    const tp = center(t), s = solve(tp);
    if (s.dist > G_RANGE) return { why: "range", s };
    if (Math.abs(s.yaw) > YL || s.pit < P0 || s.pit > P1) return { why: "arc", s };
    const o = gYaw.getWorldPosition(V()), d = tp.clone().sub(o), L = d.length(); d.divideScalar(L);
    ray.set(o, d); ray.far = L;
    for (const h of ray.intersectObjects(blockers, false)) {
      const w = ownerOf(h.object);
      if (w === t.p.g) break;
      return { why: "blocked", s, at: h.point };
    }
    return { why: "ok", s };
  }
  // Luodit, hylsyt ja kipinät
  const tracerGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.8, 6).rotateX(Math.PI / 2);
  const tracerM = new THREE.MeshBasicMaterial({ color: 0xffe7a0 });
  const tracers = Array.from({ length: 60 }, () => {
    const m = new THREE.Mesh(tracerGeo, tracerM); m.visible = false; scene.add(m);
    return { m, vel: V(), on: false, life: 0 };
  });
  const casingGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.08, 8);
  const casings = Array.from({ length: 40 }, () => {
    const m = new THREE.Mesh(casingGeo, MAT.brass); m.visible = false; scene.add(m);
    return { m, vel: V(), spin: V(), on: false };
  });
  let tracerI = 0, casingI = 0, muzzleT = 0;
  const hitCount = new Map();
  const muzzle = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshBasicMaterial({ color: 0xffc35a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  muzzle.visible = false; scene.add(muzzle);
  const mLight = lamp(0xffb050, 7);
  function shoot(o, fwd) {
    // hajonta kasvaa matkan, piippujen kuumuuden ja oman possun keinumisen mukaan
    const dist = gun.target ? o.distanceTo(center(gun.target)) : 6;
    const spread = (0.03 + dist * 0.006 + gun.heat * 0.08 + Math.abs(gat.tiltV) * 0.01 + Math.abs(gat.yawV) * 0.08) * smokeK(gun.target);
    gun.heat = Math.min(1, gun.heat + 1 / 22);
    const right = V().crossVectors(fwd, UP).normalize(), up2 = V().crossVectors(right, fwd);
    const n = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    const d = fwd.clone().addScaledVector(right, n() * spread).addScaledVector(up2, n() * spread * 0.6).normalize();
    const b = tracers[tracerI++ % tracers.length];
    b.m.position.copy(o); b.vel.copy(d).multiplyScalar(45); b.m.lookAt(o.clone().add(d)); b.on = true; b.life = 0.4; b.m.visible = true;
    muzzle.position.copy(o); muzzleT = 0.05; snd("gatling", o);

    const c = casings[casingI++ % casings.length];
    c.m.position.copy(gAim.localToWorld(new THREE.Vector3(-0.05, 0.12, 0)));
    c.vel.copy(new THREE.Vector3(0, 0, 1).transformDirection(gAim.matrixWorld)).multiplyScalar(rnd(1.5, 2.6)).add(new THREE.Vector3(rnd(-0.5, 0.5), rnd(2, 3.4), rnd(-0.5, 0.5)));
    c.spin.set(rnd(-20, 20), rnd(-20, 20), rnd(-20, 20)); c.on = true; c.m.visible = true;

    // takaisku työntää ja kääntää omaa possua: jalusta on hännässä, joten vipuvarsi on pitkä
    const dH = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
    gat.vel.addScaledVector(dH, -0.07);
    const r = o.clone().sub(gat.p.g.position);
    gat.yawV += (r.z * -dH.x - r.x * -dH.z) * 0.06;
    gat.axis.crossVectors(UP, dH).normalize(); gat.tiltV -= 0.35;
  }

  function updateGun(dt) {
    if (!HAS_GAT) return;
    gun.reach.clear();
    if (awake(gat) && gun.ammo > 0) for (const t of targets) gun.reach.set(t, reachOf(t));
    const ok = (t) => gun.reach.get(t)?.why === "ok";
    if (gun.target && !ok(gun.target)) gun.target = null;
    if (!gun.target) {
      const c = targets.filter(ok).sort((a, b) => gun.reach.get(a).s.dist - gun.reach.get(b).s.dist)[0];
      if (c) { gun.target = c; gun.lock = ACQ; snd("lock", center(gat)); }
    }
    // nivelet kääntyvät omalla nopeudellaan kohti kohdetta (lukitusviiveen jälkeen)
    let wy = gun.yaw, wp = gun.pit;
    if (gun.target) {
      gun.lock -= dt;
      if (gun.lock <= 0) { const s = gun.reach.get(gun.target).s; wy = s.yaw; wp = s.pit; }
    }
    gun.yaw += clampA(wy - gun.yaw, YR * dt); gun.pit += clampA(wp - gun.pit, PR * dt);
    gYaw.rotation.y = gun.yaw; gAim.rotation.z = -gun.pit;
    gYaw.updateMatrixWorld(true);
    const o = gAim.localToWorld(new THREE.Vector3(GATLING.muzzle, 0, 0)), fwd = new THREE.Vector3(-1, 0, 0).transformDirection(gAim.matrixWorld);
    const err = gun.target ? fwd.angleTo(center(gun.target).sub(o)) : 9;

    gun.spinV += ((gun.target ? 55 : 0) - gun.spinV) * Math.min(1, dt * (gun.target ? 2.5 : 1.2));
    gSpin.rotation.x += gun.spinV * dt; hum("motor", gun.spinV > 2 ? Math.min(1, gun.spinV / 40) : 0, gun.spinV / 55, gat.p.g.position);
    gun.firing = !!gun.target && gun.lock <= 0 && err < 0.16 && gun.spinV > 40 && gun.ammo > 0;
    if (gun.firing) {
      gun.acc += dt * RPS;
      while (gun.acc >= 1 && gun.ammo > 0) { gun.acc -= 1; gun.ammo--; shoot(o, fwd); }
    } else { gun.acc = 0; gun.heat = Math.max(0, gun.heat - dt * 0.5); }
    gSpin.userData.hot.emissiveIntensity = gun.heat ** 1.5 * 2.2;

    muzzleT -= dt;
    muzzle.visible = muzzleT > 0; muzzle.scale.setScalar(rnd(0.6, 1.3));
    mLight.position.copy(muzzle.position); mLight.intensity = muzzleT > 0 ? 2.2 : 0;
  }

  function updateTracers(dt) {
    const q = V();
    for (const b of tracers) {
      if (!b.on) continue;
      const from = b.m.position.clone();
      b.m.position.addScaledVector(b.vel, dt); b.life -= dt;
      const to = b.m.position, seg = new THREE.Line3(from, to.clone());
      let hit = false;
      for (const t of targets) {
        const c = center(t); seg.closestPointToPoint(c, true, q);
        if (q.distanceTo(c) < 0.6) {
          const n = (hitCount.get(t) || 0) + 1; hitCount.set(t, n);
          impact(t, from, q.clone().addScaledVector(b.vel.clone().normalize(), 1.5),
            { by: gat, kind: "bullet", dmg: 1, knock: 0.45, blood: 12, chunks: Math.random() < 0.25 ? 1 : 0, wound: n % 3 === 1 ? 0.55 : 0, blast: false, shake: 0.05 });
          hit = true; break;
        }
      }
      if (!hit) {
        const own = (allies.find((u) => u !== gat) || gat).p.g.position.clone().add(new THREE.Vector3(0, 0.2, 0));
        seg.closestPointToPoint(own, true, q);
        if (q.distanceTo(own) < 0.7) { sparkAt(q, UP); hit = true; }
        else if (to.y < 0.04 && onFelt(to)) { puff(to.clone().setY(0.1), false); sparkAt(to.clone().setY(0.05), UP, 3); snd("dirt", to); hit = true; }
      }
      if (hit || b.life <= 0) b.on = false;
      b.m.visible = b.on;
    }
    for (const c of casings) {
      if (!c.on) continue;
      c.vel.y -= 26 * dt; c.m.position.addScaledVector(c.vel, dt);
      c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
      if (c.m.position.y < 0.025 && onFelt(c.m.position)) {
        c.m.position.y = 0.025;
        if (c.vel.y < -1.5) { snd("casing", c.m.position); c.vel.y *= -0.35; c.vel.x *= 0.6; c.vel.z *= 0.6; c.spin.multiplyScalar(0.5); }
        else { c.on = false; c.m.rotation.set(Math.PI / 2, 0, c.m.rotation.z); }
      }
    }
  }

  // ---- Rakettipesä: raketit lähtevät putkien suuntaan ja kääntyvät rajallisella nopeudella ----
  const roc = carrier("rockets");
  const rockets = tubes.map((tube, k) => ({ g: rocketG.clone(), tube, delay: [0, 0.22, 0.48][k], on: false, done: false, pos: V(), vel: V(), age: 0, t: null }));
  rockets.forEach((r) => { r.g.visible = false; scene.add(r.g); });
  // räjähdyksen sirpaleet osuvat lähellä oleviin possuihin
  function splash(p) {
    for (const t of targets) {
      const c = center(t);
      if (t.hp > 0 && c.distanceTo(p) < 1.6) impact(t, p, c, { by: roc, kind: "blast", dmg: 1, knock: 1.6, blood: 25, chunks: 2, wound: 0.6, blast: false, shake: 0.2 });
    }
  }
  function turnToward(v, d, maxA) {
    const a = v.angleTo(d);
    if (a <= maxA) return v.copy(d);
    const ax = V().crossVectors(v, d);
    if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0);
    return v.applyAxisAngle(ax.normalize(), maxA);
  }
  const tubesClear = () => new THREE.Vector3(0, -1, 0).transformDirection(inner(roc.p).matrixWorld).y > -0.3;
  function updateRockets(dt) {
    if (!roc) return;
    for (const r of rockets) {
      if (r.done) { r.g.visible = false; continue; }
      if (!r.on) {
        if (!awake(roc) || P.t < 1 + r.delay) continue;
        // putket maata vasten: raketit eivät pääse ulos
        if (!tubesClear()) { r.done = true; continue; }
        // raketit hakeutuvat siihen viholliseen, jota tykki ei jo ammu
        const alive = targets.filter((t) => t.hp > 0);
        if (!alive.length) { r.done = true; continue; }
        const d0 = (t) => t.p.g.position.distanceTo(roc.p.g.position);
        alive.sort((a, b) => (a === gun.target) - (b === gun.target) || d0(a) - d0(b));
        r.t = alive[0];
        r.pos.copy(inner(roc.p).localToWorld(r.tube.clone()));
        r.vel.set(0, -1, 0).transformDirection(inner(roc.p).matrixWorld).multiplyScalar(6);
        r.on = true; r.age = 0;
        puff(r.pos.clone(), true); roc.sqV -= 1.2; snd("rocket", r.pos);
      }
      r.age += dt;
      const dir = r.vel.clone().normalize();
      // ohjaus kiristyy lennon aikana: ensin putken suuntaan, sitten kaarella kohteeseen
      if (r.age > 0.12) turnToward(dir, center(r.t).sub(r.pos).normalize(), (2.6 + r.age * 6) * dt);
      r.vel.copy(dir).multiplyScalar(Math.min(13, 5 + r.age * 10));
      const from = r.pos.clone(); r.pos.addScaledVector(r.vel, dt);
      r.g.visible = true; r.g.position.copy(r.pos); r.g.lookAt(r.pos.clone().add(dir));
      if (Math.random() < 0.85) puff(r.pos.clone(), false);
      const seg = new THREE.Line3(from, r.pos.clone()), q = V();
      let end = false;
      for (const t of targets) {
        const c = center(t); seg.closestPointToPoint(c, true, q);
        if (q.distanceTo(c) < 0.8) { impact(t, from, c, { by: roc, dmg: 2, knock: 2.4, blood: 55, chunks: 4, wound: 1, blast: true, shake: 0.3 }); end = true; break; }
      }
      if (!end && ((r.pos.y < 0.08 && onFelt(r.pos)) || r.pos.y < -4 || r.age > 4)) { const q2 = r.pos.clone().setY(Math.max(0.1, r.pos.y)); boom(q2, 0.8); splash(q2); end = true; }
      if (end) { r.done = true; r.g.visible = false; }
    }
    const fly = rockets.filter((r) => r.on && !r.done);
    hum("jet", Math.min(1, fly.length * 0.6), fly.length ? Math.min(1, fly[0].age) : 0, fly[0]?.pos);
  }

  // ---- Taktinen kerros pöydällä: tykin kääntöalue, lukitus ja estetyt tulilinjat ----
  const ZN = 48;
  const zoneGeo = new THREE.BufferGeometry();
  zoneGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ZN + 2) * 3), 3));
  zoneGeo.setIndex(Array.from({ length: ZN }, (_, i) => [0, i + 1, i + 2]).flat());
  const zoneFill = new THREE.Mesh(zoneGeo, new THREE.MeshBasicMaterial({ color: TINT, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ZN + 3) * 3), 3));
  const zoneEdge = new THREE.Line(edgeGeo, new THREE.LineDashedMaterial({ color: TINT, dashSize: 0.3, gapSize: 0.22, transparent: true, opacity: 0 }));
  zoneFill.frustumCulled = zoneEdge.frustumCulled = false;
  scene.add(zoneFill, zoneEdge);
  function dirAt(b, p) {
    return new THREE.Vector3(-Math.cos(p) * Math.cos(b), Math.sin(p), Math.cos(p) * Math.sin(b)).transformDirection(gBase.matrixWorld);
  }
  function updateZone() {
    const o = gYaw.getWorldPosition(V()), A = zoneGeo.attributes.position, E = edgeGeo.attributes.position;
    A.setXYZ(0, o.x, 0.016, o.z); E.setXYZ(0, o.x, 0.016, o.z);
    for (let i = 0; i <= ZN; i++) {
      // jokaiselle kääntökulmalle kallistus, joka on lähimpänä vaakatasoa
      const b = -YL + (2 * YL * i) / ZN;
      let best = null;
      for (let j = 0; j <= 6; j++) { const d = dirAt(b, P0 + ((P1 - P0) * j) / 6); if (!best || Math.abs(d.y) < Math.abs(best.y)) best = d; }
      let x = o.x, z = o.z;
      if (Math.abs(best.y) < 0.45) {
        const h = best.setY(0).normalize(), bb = o.x * h.x + o.z * h.z, cc = o.x * o.x + o.z * o.z - (TABLE_R - 0.25) ** 2;
        const L = Math.min(G_RANGE, -bb + Math.sqrt(bb * bb - cc));
        x += h.x * L; z += h.z * L;
      }
      A.setXYZ(i + 1, x, 0.016, z); E.setXYZ(i + 1, x, 0.016, z);
    }
    E.setXYZ(ZN + 2, o.x, 0.016, o.z);
    A.needsUpdate = E.needsUpdate = true; zoneEdge.computeLineDistances();
  }
  const lockRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: TINT, transparent: true, opacity: 0.85, depthWrite: false }));
  lockRing.visible = false; scene.add(lockRing);
  function dashLine(color, opacity) {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color, dashSize: 0.18, gapSize: 0.14, transparent: true, opacity, depthTest: false }));
    l.frustumCulled = false; l.visible = false; l.renderOrder = 5; scene.add(l); return l;
  }
  function setLine(l, a, b) {
    const P = l.geometry.attributes.position; P.setXYZ(0, a.x, a.y, a.z); P.setXYZ(1, b.x, b.y, b.z);
    P.needsUpdate = true; l.computeLineDistances(); l.visible = true;
  }
  const aimLine = dashLine(TINT, 0.55);
  const blockLines = targets.map(() => dashLine(0xff6a55, 1));
  const blockDots = targets.map(() => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 24), new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, depthTest: false, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 6; scene.add(m); return m;
  });
  function updateOverlays(dt, live = awake(gat) && gun.ammo > 0) {
    if (!HAS_GAT) return;
    const ease = Math.min(1, dt * 6);
    zoneFill.material.opacity += ((gun.target ? 0.07 : 0) - zoneFill.material.opacity) * ease;
    zoneEdge.material.opacity += ((gun.target ? 0.4 : 0) - zoneEdge.material.opacity) * ease;
    if (zoneEdge.material.opacity > 0.005) updateZone();
    lockRing.visible = aimLine.visible = !!gun.target;
    if (gun.target) {
      const g = gun.target.p.g.position;
      lockRing.position.set(g.x, 0.02, g.z);
      lockRing.scale.setScalar(1.05 + Math.max(0, gun.lock / ACQ) * 0.7 + (gun.firing ? Math.sin(clock * 30) * 0.03 : 0));
      lockRing.material.opacity = gun.lock > 0 ? 0.5 : 0.85;
      setLine(aimLine, gAim.localToWorld(new THREE.Vector3(GATLING.muzzle, 0, 0)), center(gun.target));
      aimLine.material.opacity = gun.firing ? 0.18 : 0.55;
    }
    targets.forEach((t, i) => {
      const r = gun.reach.get(t);
      if (r?.why === "blocked") {
        setLine(blockLines[i], gYaw.getWorldPosition(V()), r.at);
        blockDots[i].visible = true; blockDots[i].position.copy(r.at); blockDots[i].quaternion.copy(cam.quaternion);
      } else { blockLines[i].visible = false; blockDots[i].visible = false; }
    });
  }

  // ==== Kääntyvät kiinnikkeet ====

  // Yleinen kääntyvä kiinnike: lepo­suunta +x, kääntö (b) pystyakselin ja kallistus (p) haarukan ympäri.
  // Rajat ovat possun omissa koordinaateissa, joten asento kääntää ne mukanaan.
  function makeMount(pig, o) {
    if (has(pig, "periscope")) o = { ...o, range: o.range * 1.35 };
    const m = { pig, ...o, piv: o.yaw || o.aim, b: o.yaw ? o.yaw.rotation.y : o.aim.rotation.y, p: o.aim.rotation.z, target: null, lock: 0, reach: new Map(), err: 9, o: V(), fwd: V() };
    m.ov = makeOverlay(o.color);
    return m;
  }
  function solveM(m, tp) {
    const lp = m.piv.parent.worldToLocal(tp.clone()).sub(m.piv.position);
    return { b: Math.atan2(-lp.z, lp.x), p: Math.atan2(lp.y, Math.hypot(lp.x, lp.z)), dist: tp.distanceTo(m.piv.getWorldPosition(V())) };
  }
  function setM(m) { if (m.yaw) { m.yaw.rotation.y = m.b; m.aim.rotation.z = m.p; } else m.aim.rotation.set(0, m.b, m.p); }
  function reachM(m, t) {
    if (t.hp <= 0) return { why: "dead" };
    const tp = center(t), s = solveM(m, tp);
    if (s.dist > m.range) return { why: "range", s };
    if (Math.abs(s.b) > m.yl || s.p < m.p0 || s.p > m.p1) return { why: "arc", s };
    const o = m.piv.getWorldPosition(V()), d = tp.clone().sub(o), L = d.length(); d.divideScalar(L);
    ray.set(o, d); ray.far = L;
    for (const h of ray.intersectObjects(blockers, false)) {
      const w = ownerOf(h.object);
      if (w === m.pig.g) continue;
      if (w === t.p.g) break;
      return { why: "blocked", s, at: h.point };
    }
    return { why: "ok", s };
  }
  function trackM(m, dt, live) {
    m.reach.clear();
    if (live) for (const t of targets) m.reach.set(t, reachM(m, t));
    const ok = (t) => m.reach.get(t)?.why === "ok";
    if (m.target && !ok(m.target)) m.target = null;
    if (!m.target) {
      const c = targets.filter(ok).sort((a, b) => m.reach.get(a).s.dist - m.reach.get(b).s.dist)[0];
      if (c) { m.target = c; m.lock = 0.3 * smokeK(c); popSmoke(c); snd("lock", m.o); }
    }
    let wb = m.b, wp = m.p;
    if (m.target) { m.lock -= dt; if (m.lock <= 0) { const s = m.reach.get(m.target).s; wb = s.b; wp = s.p; } }
    m.b += clampA(wb - m.b, m.rate * dt); m.p += clampA(wp - m.p, m.rate * dt);
    setM(m); m.piv.updateMatrixWorld(true);
    m.o.copy(m.aim.localToWorld(m.muzzle.clone())); m.fwd.set(1, 0, 0).transformDirection(m.aim.matrixWorld);
    m.err = m.target ? m.fwd.angleTo(center(m.target).sub(m.o)) : 9;
  }

  // Kylkiaseen putket kääntyvät nivelessään tähtäyksen mukana
  function swivel(m) {
    for (const b of m.side.children) if (b.name === "barrel") b.quaternion.copy(m.hold.quaternion).multiply(m.piv.quaternion).multiply(tq.copy(m.hold.quaternion).invert());
  }

  // Taktinen kerros kiinnikkeelle: ulottuma pöydällä, lukitusrengas, tähtäyslinja ja estetyt linjat
  function makeOverlay(color) {
    const zg = new THREE.BufferGeometry();
    zg.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ZN + 2) * 3), 3));
    zg.setIndex(Array.from({ length: ZN }, (_, i) => [0, i + 1, i + 2]).flat());
    const fill = new THREE.Mesh(zg, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    const eg = new THREE.BufferGeometry();
    eg.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ZN + 3) * 3), 3));
    const edge = new THREE.Line(eg, new THREE.LineDashedMaterial({ color, dashSize: 0.3, gapSize: 0.22, transparent: true, opacity: 0 }));
    fill.frustumCulled = edge.frustumCulled = false; scene.add(fill, edge);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
    ring.visible = false; scene.add(ring);
    const line = dashLine(color, 0.55);
    const blocks = targets.map(() => dashLine(0xff6a55, 1));
    const dots = targets.map(() => {
      const d = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 24), new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, depthTest: false, side: THREE.DoubleSide }));
      d.visible = false; d.renderOrder = 6; scene.add(d); return d;
    });
    return { fill, edge, zg, eg, ring, line, blocks, dots };
  }
  function updateOverlayM(m, dt, live, firing) {
    const ov = m.ov, ease = Math.min(1, dt * 6);
    ov.fill.material.opacity += ((live && m.target ? 0.07 : 0) - ov.fill.material.opacity) * ease;
    ov.edge.material.opacity += ((live && m.target ? 0.4 : 0) - ov.edge.material.opacity) * ease;
    if (ov.edge.material.opacity > 0.005) {
      const o = m.piv.getWorldPosition(V()), A = ov.zg.attributes.position, E = ov.eg.attributes.position, M = m.piv.parent.matrixWorld;
      A.setXYZ(0, o.x, 0.017, o.z); E.setXYZ(0, o.x, 0.017, o.z);
      for (let i = 0; i <= ZN; i++) {
        const b = -m.yl + (2 * m.yl * i) / ZN;
        let best = null;
        for (let j = 0; j <= 6; j++) {
          const p = m.p0 + ((m.p1 - m.p0) * j) / 6;
          const d = new THREE.Vector3(Math.cos(p) * Math.cos(b), Math.sin(p), -Math.cos(p) * Math.sin(b)).transformDirection(M);
          if (!best || Math.abs(d.y) < Math.abs(best.y)) best = d;
        }
        let x = o.x, z = o.z;
        if (Math.abs(best.y) < 0.45) {
          const h = best.setY(0).normalize(), bb = o.x * h.x + o.z * h.z, cc = o.x * o.x + o.z * o.z - (TABLE_R - 0.25) ** 2;
          const L = Math.min(m.range, -bb + Math.sqrt(bb * bb - cc));
          x += h.x * L; z += h.z * L;
        }
        A.setXYZ(i + 1, x, 0.017, z); E.setXYZ(i + 1, x, 0.017, z);
      }
      E.setXYZ(ZN + 2, o.x, 0.017, o.z);
      A.needsUpdate = E.needsUpdate = true; ov.edge.computeLineDistances();
    }
    ov.ring.visible = ov.line.visible = !!m.target;
    if (m.target) {
      const g = m.target.p.g.position;
      ov.ring.position.set(g.x, 0.02, g.z);
      ov.ring.scale.setScalar(1.05 + Math.max(0, m.lock / 0.3) * 0.7 + (firing ? Math.sin(clock * 30) * 0.03 : 0));
      ov.ring.material.opacity = m.lock > 0 ? 0.5 : 0.85;
      setLine(ov.line, m.o, center(m.target));
      ov.line.material.opacity = firing ? 0.15 : 0.55;
    }
    targets.forEach((t, i) => {
      const r = m.reach.get(t);
      if (r?.why === "blocked") {
        setLine(ov.blocks[i], m.piv.getWorldPosition(V()), r.at);
        ov.dots[i].visible = true; ov.dots[i].position.copy(r.at); ov.dots[i].quaternion.copy(cam.quaternion);
      } else { ov.blocks[i].visible = false; ov.dots[i].visible = false; }
    });
  }

  // ---- Harppuuna: putki kääntyy ±45°. Isku, nykäisy ja kelaus köydellä luoksesi. ----
  const harU = carrier("harpoon"), harpG = part(harU, "harpoon");
  const harp = harpG && makeMount(harU.p, { aim: harpG.getObjectByName("aim"), yl: D2R(45), p0: D2R(-15), p1: D2R(15), range: GEAR.harpoon.range, rate: D2R(30), muzzle: new THREE.Vector3(0.55, 0, 0), color: TINT });
  if (harpG) {
    // uusi harppuuna putkeen, jos edellinen jäi maaliin
    const old = harpG.getObjectByName("spear");
    harU.spearKit = harU.spearKit || old.clone();
    if (old) old.parent.remove(old);
    harp.aim.add(harU.spearKit.clone());
  }
  const spear = harpG?.getObjectByName("spear"), drum = harpG?.getObjectByName("drum");
  const H = { state: "ready", vel: V(), t: null, time: 0 };
  let rope = null;
  const spearAt = (x) => spear.localToWorld(new THREE.Vector3(x, 0, 0));
  function updateHarpoon(dt) {
    if (!harp) return;
    const live = awake(harU) && H.state === "ready";
    trackM(harp, dt, live);
    if (live && harp.target && harp.lock <= 0 && harp.err < 0.06 && P.t > 0.6) {
      // laukaus: harppuuna irtoaa putkesta, takaisku keinauttaa ampujaa
      scene.attach(spear); H.vel.copy(harp.fwd).multiplyScalar(24); H.state = "flying"; H.t = harp.target; H.time = 0;
      const fh = new THREE.Vector3(harp.fwd.x, 0, harp.fwd.z).normalize();
      harU.vel.addScaledVector(fh, -0.4); harU.axis.crossVectors(UP, fh).normalize(); harU.tiltV -= 3;
      puff(harp.o.clone(), false); sparkAt(harp.o, harp.fwd, 5); snd("harpoon", harp.o);
      harp.target = null;
    }
    H.time += dt;
    if (H.state === "flying") {
      const from = spearAt(1.1);
      H.vel.y -= 4 * dt; spear.position.addScaledVector(H.vel, dt);
      spear.quaternion.setFromUnitVectors(X1, H.vel.clone().normalize()); spear.updateMatrixWorld(true);
      const to = spearAt(1.1), q = V(), c = center(H.t);
      new THREE.Line3(from, to).closestPointToPoint(c, true, q);
      if (q.distanceTo(c) < 0.75) {
        // osuma: kärki uppoaa possuun ja jää kiinni
        const dir = H.vel.clone().normalize();
        ray.set(from, dir); ray.far = 3;
        const h = ray.intersectObject(H.t.p.g, true)[0], pt = h ? h.point : q;
        spear.position.add(pt.clone().sub(to).addScaledVector(dir, 0.25)); spear.updateMatrixWorld(true);
        inner(H.t.p).attach(spear);
        impact(H.t, from, c, { by: harU, kind: "bullet", dmg: GEAR.harpoon.dmg, knock: 0.7, blood: 45, chunks: 2, wound: 0.8, blast: false, shake: 0.2 });
        H.state = "stuck"; H.time = 0; snd("stab", c);
      } else if (to.y < 0.05 || H.time > 1.2) { H.state = "missed"; snd("dirt", to); }
    } else if (H.state === "missed") {
      if (spear.position.y > 0.08) { H.vel.y -= 20 * dt; spear.position.addScaledVector(H.vel, dt); }
    } else if (H.state === "stuck" && H.time > 0.3) {
      // nykäisy: köysi kiristyy ja kohde kääntyy kohti ampujaa
      H.state = "reeling"; H.time = 0;
      const d = harU.p.g.position.clone().sub(H.t.p.g.position).setY(0).normalize();
      H.t.axis.crossVectors(UP, d).normalize(); H.t.tiltV -= 7; H.t.vy = 2.5; H.t.yawV += 3;
    } else if (H.state === "reeling") {
      const t = H.t, d = harU.p.g.position.clone().sub(t.p.g.position).setY(0), L = d.length(); d.normalize();
      if ((harU.aug?.spikes ? H.impaled : L < 2.7) || H.time > 2.6) { H.state = "slack"; t.vel.addScaledVector(d, 0.8); }
      else {
        const sp = Math.min(3.4, H.time * 7);
        t.off.addScaledVector(d, sp * dt); t.vel.multiplyScalar(0.85);
        if (Math.random() < dt * 7) { t.vy = Math.max(t.vy, rnd(0.6, 1.6)); t.tiltV += rnd(-2.5, 2.5); }
        t.yawV += (Math.random() - 0.5) * dt * 10;
        // vetojälki: verijuova huopaan
        if (Math.random() < 0.75) splat(t.p.g.position.x + rnd(-0.25, 0.25), t.p.g.position.z + rnd(-0.25, 0.25), rnd(0.1, 0.22), -d.x * 4, -d.z * 4);
        harU.vel.addScaledVector(d, -0.25 * dt);
        if (drum) drum.rotation.z += dt * 16;
        if (Math.floor(H.time * 17) !== Math.floor((H.time - dt) * 17)) snd("ratchet", harp.o);
      }
    }
    if (H.state === "ready") { if (rope) rope.visible = false; }
    else {
      const a = harp.aim.localToWorld(new THREE.Vector3(0.53, 0, 0)), b = spearAt(0.45);
      const sag = H.state === "reeling" ? 0 : H.state === "flying" ? 0.12 : 0.5;
      const mid = a.clone().lerp(b, 0.5); mid.y = Math.max(0.03, mid.y - sag * a.distanceTo(b) * 0.3);
      if (!rope) { rope = new THREE.Mesh(new THREE.BufferGeometry(), MAT.leather); rope.castShadow = true; scene.add(rope); }
      rope.geometry.dispose(); rope.geometry = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 28, 0.02, 5);
      rope.visible = true;
    }
    updateOverlayM(harp, dt, live, false);
  }

  // ---- Liekinheitin: kääntyy ±50°, 2 s polttoainetta. Liekki sytyttää possun ja huovan. ----
  const flaU = carrier("flamer"), flamG = part(flaU, "flamer");
  const flam = flamG && makeMount(flaU.p, { yaw: flamG.getObjectByName("yaw"), aim: flamG.getObjectByName("aim"), yl: D2R(50), p0: D2R(-20), p1: D2R(15), range: GEAR.flamer.range, rate: D2R(60), muzzle: new THREE.Vector3(0.48, 0, 0), color: 0xff8a3a });
  const F = { fuel: 2, acc: 0, firing: false };
  const fLight = lamp(0xff8a30, 8);
  const burnLight = lamp(0xff7a2a, 7);
  function updateFlamer(dt) {
    if (!flam) return;
    const live = awake(flaU) && F.fuel > 0;
    trackM(flam, dt, live);
    F.firing = live && !!flam.target && flam.lock <= 0 && flam.err < 0.3;
    if (F.firing) {
      F.fuel -= dt; F.acc += dt * 120;
      const right = V().crossVectors(flam.fwd, UP).normalize(), up2 = V().crossVectors(right, flam.fwd);
      while (F.acc >= 1) {
        F.acc -= 1;
        const d = flam.fwd.clone().addScaledVector(right, rnd(-0.13, 0.13)).addScaledVector(up2, rnd(-0.08, 0.11)).normalize();
        flameP(flam.o.clone().addScaledVector(d, 0.05), d.multiplyScalar(rnd(7.5, 9.5) * flam.range / GEAR.flamer.range), rnd(0.5, 0.64), rnd(0.09, 0.13), true);
      }
      fLight.position.copy(flam.o).addScaledVector(flam.fwd, 0.9); fLight.intensity = 2.6 + rnd(-0.7, 0.7);
      flaU.tiltV += rnd(-0.4, 0.4);
    } else fLight.intensity = Math.max(0, fLight.intensity - dt * 20);
    hum("flame", F.firing ? 1 : 0, 0, flam.o);
    updateOverlayM(flam, dt, live, F.firing);
  }

  // Liekkihiukkaset: suihku (törmää possuihin ja huopaan) ja palopartikkelit (nousevat ylös)
  const flameGeo = new THREE.SphereGeometry(1, 8, 6);
  const flames = Array.from({ length: 360 }, () => {
    const m = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.visible = false; m.renderOrder = 4; scene.add(m);
    return { m, vel: V(), age: 0, life: 0, size: 0, jet: false, on: false };
  });
  let flameI = 0;
  function flameP(p, v, life, size, jet) {
    const f = flames[flameI++ % flames.length];
    f.m.position.copy(p); f.vel.copy(v); f.age = 0; f.life = life; f.size = size; f.jet = jet; f.on = true; f.m.visible = true;
  }
  const FC = [new THREE.Color(0xfff1b8), new THREE.Color(0xffa030), new THREE.Color(0xd8361a), new THREE.Color(0x3a0c06)];

  // Palavat kohdat huovassa: liekit hetken, nokijälki jää
  const scorchM = onTable(new THREE.MeshStandardMaterial({ color: 0x120705, roughness: 1, transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  const patches = Array.from({ length: 36 }, (_, i) => {
    const m = new THREE.Mesh(blobs[i % blobs.length], scorchM); m.visible = false; scene.add(m);
    return { m, life: 0, r: 0, x: 0, z: 0, grow: 0 };
  });
  let patchI = 0;
  function ignite(p) {
    if (Math.hypot(p.x, p.z) > TABLE_R - 0.4) return;
    const near = patches.find((q) => q.life > 0 && Math.hypot(q.x - p.x, q.z - p.z) < 0.45);
    if (near) { near.life = Math.max(near.life, 2.5); return; }
    const q = patches[patchI++ % patches.length];
    Object.assign(q, { x: p.x, z: p.z, life: rnd(3.5, 5), r: rnd(0.28, 0.42), grow: 0 });
    q.m.visible = true; q.m.position.set(p.x, 0.008, p.z); q.m.rotation.y = rnd(0, 6.28);
  }

  // Palava possu: liekit kyljistä, hiiltyminen ja vahinko 0,5 s välein
  function burnTarget(t, dt) {
    while (t.jet >= 1) { t.jet -= 1; damage(t, 1); t.flash = Math.max(t.flash, 0.5); t.tiltV += rnd(-3, 3); }
    if (t.burn <= 0) return;
    t.burn -= dt; t.char = Math.min(0.8, t.char + dt * 0.3);
    t.tick -= dt;
    if (t.tick <= 0) { t.tick = 0.6; if (t.hp > 0) { damage(t, 1); t.flash = Math.max(t.flash, 0.6); t.tiltV += rnd(-3, 3); t.vy = Math.max(t.vy, 1.2); } }
    const c = center(t);
    for (let i = 0; i < 3; i++) {
      const p = c.clone().add(new THREE.Vector3(rnd(-0.55, 0.55), rnd(-0.1, 0.45), rnd(-0.55, 0.55)));
      flameP(p, new THREE.Vector3(rnd(-0.3, 0.3), rnd(1.2, 2.4), rnd(-0.3, 0.3)), rnd(0.4, 0.6), rnd(0.09, 0.15), false);
    }
    if (Math.random() < dt * 5) puff(c.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), 0.9, rnd(-0.3, 0.3))), true);
  }

  function updateFire(dt) {
    for (const f of flames) {
      if (!f.on) continue;
      f.age += dt; const k = f.age / f.life;
      if (k >= 1) { f.on = false; f.m.visible = false; continue; }
      f.vel.multiplyScalar(Math.exp(-(f.jet ? 1.6 : 1) * dt)); f.vel.y += (f.jet ? 2.5 : 3.5) * dt;
      f.m.position.addScaledVector(f.vel, dt);
      const c = f.m.material.color;
      if (k < 0.2) c.copy(FC[0]).lerp(FC[1], k / 0.2);
      else if (k < 0.55) c.copy(FC[1]).lerp(FC[2], (k - 0.2) / 0.35);
      else c.copy(FC[2]).lerp(FC[3], (k - 0.55) / 0.45);
      f.m.material.opacity = Math.min(1, (1 - k) * 1.4) * (f.jet ? 0.85 : 0.75);
      f.m.scale.setScalar(f.size * (0.5 + k * (f.jet ? 3.6 : 2.4)));
      if (!f.jet) continue;
      for (const t of targets) {
        if (f.m.position.distanceTo(center(t)) < 0.8) { t.burn = 3; t.jet += 0.024 * flaU.luck; f.vel.multiplyScalar(0.25); f.jet = false; break; }
      }
      if (f.jet && f.m.position.y < 0.07 && onFelt(f.m.position)) {
        f.m.position.y = 0.07; f.vel.y = 0; f.vel.x *= 0.5; f.vel.z *= 0.5;
        if (Math.random() < 0.06) ignite(f.m.position);
      } else if (f.jet && k > 0.8 && f.m.position.y < 0.4 && Math.random() < 0.08) ignite(f.m.position);
    }
    let n = 0; const sum = V();
    for (const q of patches) {
      if (q.life <= 0) continue;
      q.life -= dt; q.grow = Math.min(1, q.grow + dt * 2.5);
      q.m.scale.set(q.r * (0.5 + 0.7 * q.grow), 1, q.r * (0.5 + 0.7 * q.grow));
      const k = q.life > 0.8 ? 2 : Math.random() < q.life ? 1 : 0;
      for (let i = 0; i < k; i++)
        flameP(new THREE.Vector3(q.x + rnd(-q.r, q.r), 0.06, q.z + rnd(-q.r, q.r)), new THREE.Vector3(rnd(-0.2, 0.2), rnd(1, 2), rnd(-0.2, 0.2)), rnd(0.35, 0.5), rnd(0.07, 0.11), false);
      for (const t of targets) if (Math.hypot(t.p.g.position.x - q.x, t.p.g.position.z - q.z) < q.r + 0.55) t.burn = Math.max(t.burn, 1.5);
      n++; sum.x += q.x; sum.z += q.z;
    }
    for (const t of targets) if (t.burn > 0) { n += 2; sum.addScaledVector(t.p.g.position, 2); }
    hum("burn", Math.min(1, n * 0.2), 0, n ? sum.clone().divideScalar(n) : null);
    if (n) { burnLight.position.set(sum.x / n, 1.2, sum.z / n); burnLight.intensity = Math.min(3, n * 0.35) * rnd(0.8, 1.15); }
    else burnLight.intensity = 0;
  }

  // ---- Haulikot: kellosuut kyljissä, kääntyvät ±40° ----
  const shoU = carrier("shotguns"), sgG = part(shoU, "shotguns");
  const streakGeo = new THREE.CylinderGeometry(0.03, 0.012, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const streaks = Array.from({ length: 24 }, () => {
    const m = new THREE.Mesh(streakGeo, new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.visible = false; scene.add(m); return { m, life: 0 };
  });
  let streakI = 0;
  const sgFlash = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), new THREE.MeshBasicMaterial({ color: 0xffc35a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sgFlash.visible = false; scene.add(sgFlash);
  const sgLight = lamp(0xffb050, 9);
  const shellGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.13, 10);
  const shells = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: 0xa8231c, roughness: 0.5 })); m.castShadow = true; m.visible = false; scene.add(m);
    return { m, vel: V(), spin: V(), on: false };
  });
  let shellI = 0, sgFlashT = 0;
  const PELLETS = 12, SPREAD = 0.2, SG_RANGE = GEAR.shotguns.range;
  const sgSides = sgG ? sgG.children.filter((c) => c.isGroup && c.name !== "strap" && c.position.z !== 0).map((side) => {
    const s = Math.sign(side.position.z);
    // apupiste kellosuulle: +x osoittaa piipun suuntaan (kyljen normaali)
    const hold = new THREE.Object3D(); hold.position.set(0.1, -0.03, s * 0.14); hold.rotation.y = -s * Math.PI / 2; hold.name = "hold";
    const was = side.getObjectByName("hold"); if (was) side.remove(was);
    side.add(hold);
    const piv = new THREE.Object3D(); hold.add(piv);
    const m = makeMount(shoU.p, { aim: piv, yl: D2R(40), p0: D2R(-10), p1: D2R(10), range: SG_RANGE, rate: D2R(60), muzzle: new THREE.Vector3(0.48, 0, 0), color: TINT });
    m.rack = side.children.filter((c) => c.material === MAT.red); m.rack.forEach((r) => (r.visible = true));
    return Object.assign(m, { cool: 0, ammo: m.rack.length, side, hold });
  }) : [];
  function fireShotgun(m) {
    const o = m.o.clone(), fwd = m.fwd.clone();
    snd("shotgun", o);
    const right = V().crossVectors(fwd, UP).normalize(), up2 = V().crossVectors(right, fwd);
    const hits = new Map();
    for (let i = 0; i < PELLETS; i++) {
      const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * SPREAD * smokeK(m.target);
      const d = fwd.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up2, Math.sin(a) * r).normalize();
      let best = m.range + 1.5, hitT = null;
      for (const t of targets) {
        const c = center(t), tc = c.clone().sub(o).dot(d);
        if (tc < 0) continue;
        const dd = o.clone().addScaledVector(d, tc).distanceTo(c);
        if (dd < 0.62) { const s2 = tc - Math.sqrt(0.62 ** 2 - dd * dd); if (s2 < best) { best = s2; hitT = t; } }
      }
      let floor = false;
      if (d.y < 0 && -o.y / d.y < best && onFelt(o.clone().addScaledVector(d, -o.y / d.y))) { best = -o.y / d.y; hitT = null; floor = true; }
      const end = o.clone().addScaledVector(d, best);
      if (floor) { snd("dirt", end); sparkAt(end.clone().setY(0.04), UP, 2); puff(end.clone().setY(0.08), false); }
      if (hitT) { if (!hits.has(hitT)) hits.set(hitT, []); hits.get(hitT).push(end); }
      const st = streaks[streakI++ % streaks.length];
      st.m.position.copy(o); st.m.lookAt(end); st.m.scale.set(1, 1, o.distanceTo(end)); st.m.visible = true; st.life = 1;
    }
    // osuneet haulit: vahinko laskee matkan myötä, isku kasvaa haulien määrän mukaan
    for (const [t, all] of hits) {
      const c = center(t), dist = o.distanceTo(c), fall = Math.max(0.4, Math.min(1, 1.5 - dist / 6));
      const hz = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
      // jokainen hauli erikseen kypärää ja levyjä vasten
      const pts = all.filter((p) => armorHit(t, p, 1, "bullet") > 0), n = pts.length;
      t.vel.addScaledVector(hz, (all.length - n) * 0.4 * heavyK(t));
      if (!n) { popSmoke(t); continue; }
      impact(t, o, c, { by: shoU, dmg: Math.max(1, Math.round(n * 1.1 * fall)), knock: 1.2, blood: 20 + n * 6, chunks: Math.min(6, Math.ceil(n / 2)), wound: 0.9, blast: false, shake: 0.35 });
      for (const p of pts.slice(0, 4)) {
        ray.set(o, p.clone().sub(o).normalize()); ray.far = dist + 1;
        const h = ray.intersectObject(t.p.g, true)[0];
        if (h) { const nrm = h.face.normal.clone().transformDirection(h.object.matrixWorld); wound(t, h.point, nrm, 0.38); spray(h.point, nrm, fwd, 8, 0, t); }
      }
      t.vel.addScaledVector(hz, n * 0.85 * fall * heavyK(t)); t.vy = Math.max(t.vy, 3.2 * heavyK(t)); t.tiltV += 5; t.yawV += rnd(-4, 4);
    }
    // takaisku työntää ampujaa sivuttain ja keikauttaa sitä
    const hz = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
    const rk = recoilK(shoU);
    shoU.vel.addScaledVector(hz, -2.4 * rk); shoU.axis.crossVectors(UP, hz).normalize(); shoU.tiltV -= 7 * rk; shoU.yawV += rnd(-1.2, 1.2) * rk; shoU.sqV -= 3 * rk;
    sgFlash.position.copy(o).addScaledVector(fwd, 0.3); sgFlash.visible = true; sgFlashT = 1;
    sgLight.position.copy(o).addScaledVector(fwd, 0.5); sgLight.intensity = 5;
    for (let i = 0; i < 5; i++) puff(o.clone().addScaledVector(fwd, 0.25 + i * 0.22).add(new THREE.Vector3(0, rnd(0, 0.15), 0)), i > 2);
    shake = Math.max(shake, 0.3);
    // tyhjä hylsy lentää ja yksi patruuna katoaa vyöstä
    if (m.ammo > 0) m.rack[--m.ammo].visible = false;
    const sh = shells[shellI++ % shells.length];
    sh.m.position.copy(m.side.localToWorld(new THREE.Vector3(-0.17, 0.12, 0))); sh.m.visible = true; sh.on = true;
    sh.vel.copy(hz).multiplyScalar(-1.2).add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(3.5, 4.5), rnd(-0.6, 0.6))); sh.spin.set(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14));
    m.cool = 0.85;
  }
  function updateShotguns(dt) {
    for (const m of sgSides) {
      m.cool -= dt;
      const live = awake(shoU) && m.ammo > 0;
      trackM(m, dt, live && m.cool <= 0);
      swivel(m);
      if (live && m.cool <= 0 && m.target && m.lock <= 0 && m.err < 0.12) fireShotgun(m);
      updateOverlayM(m, dt, live, m.cool > 0.6);
    }
    for (const st of streaks) {
      if (st.life <= 0) continue;
      st.life -= dt / 0.16; st.m.visible = st.life > 0; st.m.material.opacity = Math.max(0, st.life);
    }
    for (const c of shells) {
      if (!c.on) continue;
      c.vel.y -= 26 * dt; c.m.position.addScaledVector(c.vel, dt);
      c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
      if (c.m.position.y < 0.035 && onFelt(c.m.position)) {
        c.m.position.y = 0.035;
        if (c.vel.y < -1.5) { snd("shell", c.m.position); c.vel.y *= -0.35; c.vel.x *= 0.6; c.vel.z *= 0.6; c.spin.multiplyScalar(0.5); }
        else { c.on = false; c.m.rotation.set(Math.PI / 2, 0, c.m.rotation.z); }
      }
    }
  }
  // Suuliekit ja niiden valo ovat puolen aseille yhteisiä
  function updateMuzzle(dt) {
    sgFlashT = Math.max(0, sgFlashT - dt / 0.07); sgFlash.visible = sgFlashT > 0; sgFlash.material.opacity = sgFlashT;
    sgFlash.scale.setScalar(0.55 + (1 - sgFlashT) * (sgG ? 1.4 : 1));
    sgLight.intensity = Math.max(0, sgLight.intensity - dt * 30);
  }
  // ==== Salamat ====
  // Salama: rosoinen polku, joka arvotaan uudelleen joka välähdyksellä
  const boltCore = new THREE.MeshBasicMaterial({ color: 0xf4fbff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const boltGlow = new THREE.MeshBasicMaterial({ color: 0x58b8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
  const bolts = Array.from({ length: 16 }, () => {
    const core = new THREE.Mesh(new THREE.BufferGeometry(), boltCore), glow = new THREE.Mesh(new THREE.BufferGeometry(), boltGlow);
    core.visible = glow.visible = false; core.renderOrder = glow.renderOrder = 5; scene.add(core, glow);
    return { core, glow };
  });
  let boltI = 0;
  function drawBolt(a, b, jag, r = 1) {
    const n = Math.max(5, Math.round(a.distanceTo(b) * 4)), d = b.clone().sub(a), L = d.length();
    const side = V().crossVectors(d, UP).normalize(), up = V().crossVectors(side, d).normalize();
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, env = Math.sin(Math.PI * u);
      pts.push(a.clone().addScaledVector(d, u).addScaledVector(UP, env * L * 0.08)
        .addScaledVector(side, rnd(-1, 1) * jag * env).addScaledVector(up, rnd(-1, 1) * jag * env));
    }
    const path = new THREE.CurvePath();
    for (let i = 0; i < n; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    const bo = bolts[boltI++ % bolts.length];
    bo.core.geometry.dispose(); bo.glow.geometry.dispose();
    bo.core.geometry = new THREE.TubeGeometry(path, n * 2, 0.022 * r, 4);
    bo.glow.geometry = new THREE.TubeGeometry(path, n * 2, 0.075 * r, 6);
    bo.core.visible = bo.glow.visible = true;
    return pts;
  }
  const hideBolts = () => bolts.forEach((b) => (b.core.visible = b.glow.visible = false));

  // ---- Teslakela: latautuu laskeutumisen jälkeen ja purkautuu lähimpään johteeseen ----
  // Ei tähtäystä eikä tunnistusta: salama hyppää lähimpään possuun ja siitä seuraavaan, myös omaan.
  const tesU = carrier("tesla"), tBase = part(tesU, "teslaBase");
  const tOrb = tBase?.children[tBase.children.length - 1];
  if (tOrb) { tOrb.material = tOrb.material.clone(); tOrb.material.emissiveIntensity = 1.1; }
  const TS = { phase: "idle", t: 0, links: [], flick: 0 }, T_CHARGE = 1.1, T_FIRE = 0.6, T_R = GEAR.tesla.range, T_JUMP = 3.5, T_DMG = [5, 3, 2];
  const tLight = lamp(0x7cc8ff, 7);
  const tRing = (() => {
    const pts = Array.from({ length: 97 }, (_, i) => { const a = (i / 96) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * T_R, 0, Math.sin(a) * T_R); });
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0x8fd8ff, dashSize: 0.3, gapSize: 0.22, transparent: true, opacity: 0 }));
    l.computeLineDistances(); l.visible = !!tesU; scene.add(l); return l;
  })();
  const orbPos = () => tBase.localToWorld(new THREE.Vector3(-0.72, 0, 0));
  const conductors = () => units.filter((u) => u !== tesU && !u.gone).sort((a, b) => (a.side === side) - (b.side === side));
  function chain() {
    const links = [], used = new Set();
    let from = null, at = orbPos();
    for (let k = 0; k < T_DMG.length; k++) {
      let best = null, bd = k === 0 ? T_R : T_JUMP;
      for (const c of conductors()) {
        if (used.has(c)) continue;
        const d = center(c).distanceTo(at);
        if (d < bd) { bd = d; best = c; }
      }
      if (!best) break;
      links.push({ from, to: best, dmg: T_DMG[k], hit: false });
      used.add(best); from = best; at = center(best);
    }
    return links;
  }
  function zapHit(link) {
    const t = link.to, a = link.from ? center(link.from) : orbPos(), p = center(t);
    // salama ei erottele omia ja vihollisia
    impact(t, a, p, { by: tesU, kind: "zap", dmg: link.dmg, knock: 0.5, blood: 12, chunks: 0, wound: 0.35, blast: false, shake: 0.25 });
    t.zap = 0.75; t.char = Math.min(0.6, t.char + 0.22);
    arsenals.forEach((a) => a.jolt(t));
    sparkAt(p, UP, 12); snd("zap", p);
    flash.position.copy(p).add(new THREE.Vector3(0, 0.6, 0)); flash.color.setHex(0x8fd0ff); flash.intensity = 3;
  }
  function updateTesla(dt) {
    if (!tBase) return;
    TS.t += dt;
    const orb = orbPos(), m = tOrb.material;
    tRing.position.set(orb.x, 0.02, orb.z);
    if (TS.phase === "charge") hum("charge", 0.25 + 0.75 * Math.min(1, TS.t / T_CHARGE), Math.min(1, TS.t / T_CHARGE), orb);
    else hum("charge", TS.phase === "fire" && TS.links.length ? 1 : 0, 0.15, orb);
    const live = awake(tesU) && TS.phase !== "done";
    tRing.material.opacity += ((live ? (TS.phase === "charge" ? 0.3 + 0.3 * (TS.t / T_CHARGE) : 0.3) : 0) - tRing.material.opacity) * Math.min(1, dt * 6);
    if (TS.phase === "idle" && awake(tesU)) { TS.phase = "charge"; TS.t = 0; }
    if (TS.phase === "charge") {
      const k = Math.min(1, TS.t / T_CHARGE);
      m.emissiveIntensity = 1.1 + k * 4; tLight.position.copy(orb); tLight.intensity = k * 2 * rnd(0.7, 1.1);
      TS.flick -= dt;
      if (TS.flick <= 0) {
        // kipinöinti pallon ympärillä kiihtyy latauksen myötä
        hideBolts(); TS.flick = 0.05;
        for (let i = 0; i < 1 + Math.round(k * 2); i++) {
          const d = new THREE.Vector3(rnd(-1, 1), rnd(-0.6, 1), rnd(-1, 1)).normalize();
          drawBolt(orb, orb.clone().addScaledVector(d, rnd(0.2, 0.25 + k * 0.4)), 0.05, 0.5);
        }
      }
      if (TS.t >= T_CHARGE) { TS.phase = "fire"; TS.t = 0; TS.flick = 0; TS.links = chain(); shake = Math.max(shake, 0.3); }
    } else if (TS.phase === "fire") {
      TS.links.forEach((l, i) => { if (!l.hit && TS.t >= i * 0.07) { l.hit = true; zapHit(l); } });
      TS.flick -= dt;
      if (TS.flick <= 0) {
        hideBolts(); TS.flick = 0.035;
        TS.links.forEach((l, i) => {
          if (!l.hit) return;
          const a = l.from ? center(l.from) : orb, b = center(l.to);
          const pts = drawBolt(a, b, 0.28, 1.2 - i * 0.2);
          // haaroja sivuun
          if (Math.random() < 0.7) { const s = pts[1 + Math.floor(Math.random() * (pts.length - 2))]; drawBolt(s, s.clone().add(new THREE.Vector3(rnd(-0.7, 0.7), rnd(-0.6, 0.2), rnd(-0.7, 0.7))), 0.1, 0.45); }
        });
      }
      m.emissiveIntensity = rnd(3, 6); tLight.position.copy(orb); tLight.intensity = rnd(2, 4);
      if (TS.t >= T_FIRE) { TS.phase = "done"; hideBolts(); for (let i = 0; i < 3; i++) puff(orb.clone().add(new THREE.Vector3(0, 0.2 * i, 0)), false); }
    } else if (TS.phase === "done") {
      m.emissiveIntensity = Math.max(0.15, m.emissiveIntensity - dt * 6); tLight.intensity = Math.max(0, tLight.intensity - dt * 10);
    }
  }

  // ---- Pitkäpiippu: hidas torni, laser näyttää linjan. Tähtäys vakautuu ennen laukausta. ----
  const rifU = carrier("rifle"), rifG = part(rifU, "rifle");
  const rif = rifG && makeMount(rifU.p, { yaw: rifG.getObjectByName("yaw"), aim: rifG.getObjectByName("aim"), yl: Math.PI, p0: D2R(-10), p1: D2R(20), range: GEAR.rifle.range, rate: D2R(35), muzzle: new THREE.Vector3(1.56, 0.02, 0), color: TINT });
  if (rif) rif.ov.fill.visible = rif.ov.edge.visible = false;
  const R5 = { settle: 0, shots: 1, cool: 0 }, SETTLE = 0.7;
  const laser = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
  const laserDot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  laser.visible = laserDot.visible = false; scene.add(laser, laserDot);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.02, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  beam.visible = false; scene.add(beam);
  let beamT = 0;
  const rifFlash = sgFlash.clone(); rifFlash.material = sgFlash.material.clone(); scene.add(rifFlash);
  let rifFlashT = 0;
  const shotList = () => [...units.filter((u) => u !== rifU).map((u) => u.p.g)];
  // Ensimmäinen osuma säteellä: possu tai pöytä
  function rayHits(o, d, far) {
    ray.set(o, d); ray.far = far;
    const hits = ray.intersectObjects(shotList(), true);
    const fp = d.y < 0 && -o.y / d.y < far && o.clone().addScaledVector(d, -o.y / d.y);
    if (fp && onFelt(fp)) hits.push({ distance: -o.y / d.y, point: fp, floor: true });
    return hits.sort((a, b) => a.distance - b.distance);
  }
  function fireRifle() {
    // kohdistettu: piippu osoittaa pisteeseen, jossa tähtäyslinja kohtaa kohteen etäisyyden
    const o = rif.o.clone(), spread = (0.002 + Math.abs(rifU.tiltV) * 0.003) * smokeK(rif.target) + (smokeK(rif.target) > 1 ? 0.03 : 0), ao = rif.piv.getWorldPosition(V());
    const zero = ao.clone().addScaledVector(rif.fwd, rif.target ? center(rif.target).distanceTo(ao) : 10);
    const d = zero.sub(o).normalize().add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(spread)).normalize();
    const hits = rayHits(o, d, 16);
    let end = o.clone().addScaledVector(d, 16), pen = 1;
    const done = new Set();
    for (const h of hits) {
      if (h.floor) { end = h.point; snd("dirt", end); puff(end.clone().setY(0.1), false); sparkAt(end.clone().setY(0.05), UP, 6); break; }
      const own = ownerOf(h.object);
      if (!own) { end = h.point; snd("ping", end); sparkAt(h.point, d.clone().negate(), 10); puff(h.point, false); break; }
      if (done.has(own)) continue;
      done.add(own);
      const t = units.find((x) => x.p.g === own);   // luoti ei tunne omiaan
      // ulostulokohta: saman possun viimeinen pinta säteellä
      const exit = hits.filter((x) => !x.floor && ownerOf(x.object) === own).pop().point;
      const local = inner(t.p).worldToLocal(h.point.clone()), head = local.x > 0.75;
      const dmg = Math.round(GEAR.rifle.dmg * pen * (head ? 2 : 1));
      impact(t, o, exit, { by: rifU, kind: "bullet", dmg, knock: 1.4, blood: head ? 70 : 35, chunks: head ? 6 : 2, wound: head ? 1 : 0.7, blast: false, shake: 0.3 });
      wound(t, exit, d, head ? 1.1 : 0.7); spray(exit, d, d, head ? 80 : 45, head ? 6 : 3, t);
      pen *= 0.5; end = exit;
      if (pen < 0.4) break;
    }
    beam.position.copy(o); beam.lookAt(end); beam.scale.set(1, 1, o.distanceTo(end)); beam.visible = true; beamT = 1; snd("rifle", o);
    rifFlash.position.copy(o).addScaledVector(rif.fwd, 0.25); rifFlash.visible = true; rifFlashT = 1;
    sgLight.position.copy(o); sgLight.intensity = 4;
    for (let i = 0; i < 4; i++) puff(o.clone().add(new THREE.Vector3(rnd(-0.15, 0.15), rnd(0, 0.15), rnd(-0.15, 0.15))), false);
    const c = casings[casingI++ % casings.length];
    c.m.position.copy(rif.aim.localToWorld(new THREE.Vector3(0.1, 0.1, 0.1))); c.m.visible = true; c.on = true;
    c.vel.set(rnd(-1, 1), rnd(3, 4.5), rnd(-1, 1)); c.spin.set(rnd(-15, 15), rnd(-15, 15), rnd(-15, 15));
    // rekyyli: possu keinahtaa taakse, piippu nousee ja tähtäys on haettava uudestaan
    const fh = new THREE.Vector3(rif.fwd.x, 0, rif.fwd.z).normalize();
    const rk = recoilK(rifU);
    rifU.vel.addScaledVector(fh, -0.9 * rk); rifU.axis.crossVectors(UP, fh).normalize(); rifU.tiltV -= 5 * rk;
    rif.p += 0.14 * rk; rif.b += rnd(-0.07, 0.07) * rk;
    R5.settle = 0; R5.cool = 1.2; R5.shots--; shake = Math.max(shake, 0.2);
  }
  function updateRifle(dt) {
    if (!rif) return;
    const live = awake(rifU) && R5.shots > 0;
    R5.cool -= dt;
    trackM(rif, dt, live);
    const aimErr = rif.target ? rif.fwd.angleTo(center(rif.target).sub(rif.piv.getWorldPosition(V()))) : 9;
    if (live && rif.target && rif.lock <= 0 && aimErr < 0.02 && Math.abs(rifU.tiltV) < 1.5) R5.settle += dt / smokeK(rif.target); else R5.settle = Math.max(0, R5.settle - dt * 2);
    if (live && R5.settle >= SETTLE && R5.cool <= 0) fireRifle();
    updateOverlayM(rif, dt, live, false);
    rif.ov.line.visible = false;
    // laser: punainen linja piipun suuntaan ensimmäiseen esteeseen asti
    laser.visible = laserDot.visible = live;
    if (laser.visible) {
      const lo = rif.aim.localToWorld(new THREE.Vector3(0.3, 0.06, 0.08)), h = rayHits(lo, rif.fwd, 16)[0];
      let le = h ? h.point : lo.clone().addScaledVector(rif.fwd, 16);
      const se = smokeEntry(lo, rif.fwd, lo.distanceTo(le));
      if (se < lo.distanceTo(le)) le = lo.clone().addScaledVector(rif.fwd, se);
      else if (h?.object) { const tt = targets.find((x) => x.p.g === ownerOf(h.object)); if (tt) popSmoke(tt); }
      laser.position.copy(lo); laser.lookAt(le); laser.scale.set(1, 1, lo.distanceTo(le));
      laserDot.position.copy(le); laserDot.scale.setScalar(0.8 + Math.sin(clock * 30) * 0.2 + R5.settle * 0.6);
      laser.material.opacity = 0.45 + 0.4 * Math.min(1, R5.settle / SETTLE);
    }
    beamT = Math.max(0, beamT - dt / 0.14); beam.visible = beamT > 0; beam.material.opacity = beamT;
    rifFlashT = Math.max(0, rifFlashT - dt / 0.06); rifFlash.visible = rifFlashT > 0; rifFlash.material.opacity = rifFlashT; rifFlash.scale.setScalar(0.5 + (1 - rifFlashT));
  }
  // ---- Mörssäri: kiinteä panos, korotus säätää kantaman. Ensimmäinen kranaatti on kohdistuslaukaus. ----
  const morU = carrier("mortar"), morG = part(morU, "mortar");
  const mYaw = morG?.getObjectByName("yaw"), mTube = morG?.getObjectByName("tube");
  const M_V = Math.sqrt(10 * (morU?.aug.periscope ? 1.35 : 1) * G4), M_E0 = D2R(45), M_E1 = D2R(morU?.aug.periscope ? 82.7 : 80), T_E0 = D2R(15), T_E1 = D2R(88), M_YR = D2R(40), M_ER = D2R(30), M_SPLASH = 1.6;
  const mA = rnd(0, Math.PI * 2);
  const MO = { b: mYaw?.rotation.y || 0, e: mTube?.rotation.z ? Math.PI / 2 + mTube.rotation.z : D2R(64), target: null, lock: 0, rounds: 2, cool: 0, offset: V(), bias: new THREE.Vector3(Math.cos(mA), 0, Math.sin(mA)).multiplyScalar(rnd(0.7, 0.95)), aimAt: null, shell: null, reach: new Map() };
  // korotus, jolla kranaatti putoaa pisteeseen P (jyrkkä ratkaisu); null jos kantama ei riitä
  function lobAngle(o, P) {
    const D = Math.hypot(P.x - o.x, P.z - o.z), dy = P.y - o.y, v2 = M_V * M_V;
    const disc = v2 * v2 - G4 * (G4 * D * D + 2 * dy * v2);
    if (disc < 0) return null;
    return Math.atan((v2 + Math.sqrt(disc)) / (G4 * D));
  }
  const mMuzzle = () => mTube.localToWorld(new THREE.Vector3(0, 0.6, 0));
  const mPivot = () => mYaw.localToWorld(new THREE.Vector3(0, 0.5625, 0));
  // suunta maailmassa (kohti pistettä P, korotus e) tornin kulmiksi: possun asento kääntää myös kranaatinheittimen
  function mortarTurn(P, e) {
    const o = mPivot(), a = Math.atan2(P.z - o.z, P.x - o.x);
    const d = new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)).applyQuaternion(mYaw.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    return { b: Math.atan2(-d.z, d.x), e: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
  }
  function mortarAim(t) {
    // tähtäyspiste maassa: kohde + korjaus + tuntematon virhe (tuuli, panos)
    return t.p.g.position.clone().setY(0).add(MO.offset);
  }
  function mortarReach(t) {
    if (t.hp <= 0) return { why: "dead" };
    const P = mortarAim(t), o = mPivot(), D = Math.hypot(P.x - o.x, P.z - o.z), e = lobAngle(o, P);
    if (e === null || e < M_E0) return { why: "range", D };
    if (e > M_E1) return { why: "close", D };
    const r = mortarTurn(P, e);
    if (o.y < 0.35 || r.e < T_E0 || r.e > T_E1) return { why: "arc", D };
    return { why: "ok", D, ...r };
  }
  const shellM = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10).scale(1, 1.9, 1), MAT.oliveDark);
    const fins = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.16, 8), MAT.dark); fins.position.y = -0.2;
    shellM.add(body, fins); shellM.traverse((o) => (o.castShadow = true)); shellM.visible = false; scene.add(shellM);
  }
  const mVel = V(); let mTrail = 0;
  // kohdistusrengas: arvioitu putoamisalue; pienenee, kun korjaus on tehty
  const mRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: TINT, transparent: true, opacity: 0, depthWrite: false }));
  const mDot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: TINT, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(mRing, mDot);
  const mArc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, () => V())), new THREE.LineDashedMaterial({ color: TINT, dashSize: 0.22, gapSize: 0.16, transparent: true, opacity: 0 }));
  mArc.frustumCulled = false; scene.add(mArc);
  // minimi- ja maksimikantama huopaan, vain pöydän sisällä
  const mRange = (() => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(2 * 2 * 96 * 3), 3));
    const l = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: TINT, dashSize: 0.25, gapSize: 0.2, transparent: true, opacity: 0 }));
    l.frustumCulled = false; scene.add(l); return l;
  })();
  function drawRange() {
    const o = mPivot(), A = mRange.geometry.attributes.position; let k = 0;
    const vmax = M_V * M_V / G4, rMin = (M_V * M_V * Math.sin(2 * M_E1)) / G4;
    for (const r of [rMin, vmax]) for (let i = 0; i < 96; i++) {
      const a0 = (i / 96) * Math.PI * 2, a1 = ((i + 1) / 96) * Math.PI * 2;
      const p0 = [o.x + Math.cos(a0) * r, o.z + Math.sin(a0) * r], p1 = [o.x + Math.cos(a1) * r, o.z + Math.sin(a1) * r];
      const inside = Math.hypot(...p0) < TABLE_R - 0.25 && Math.hypot(...p1) < TABLE_R - 0.25;
      if (inside) { A.setXYZ(k++, p0[0], 0.017, p0[1]); A.setXYZ(k++, p1[0], 0.017, p1[1]); }
      else { A.setXYZ(k++, o.x, -1, o.z); A.setXYZ(k++, o.x, -1, o.z); }
    }
    A.needsUpdate = true; mRange.computeLineDistances();
  }
  function fireMortar() {
    const o = mMuzzle(), dir = UP.clone().applyQuaternion(mTube.getWorldQuaternion(new THREE.Quaternion()));
    mVel.copy(dir).multiplyScalar(M_V);
    shellM.position.copy(o); shellM.visible = true; MO.shell = { t: MO.target, aimed: MO.aimAt.clone() };
    for (let i = 0; i < 5; i++) puff(o.clone().addScaledVector(dir, i * 0.15), i > 1);
    sgLight.position.copy(o); sgLight.intensity = 4; shake = Math.max(shake, 0.25);
    // rekyyli painaa possua alas ja taakse
    const fh = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    morU.sqV -= 5; morU.vel.addScaledVector(fh, -0.5); morU.axis.crossVectors(UP, fh).normalize(); morU.tiltV -= 3;
    MO.rounds--; MO.cool = 99; snd("mortar", o);
  }
  function shellBurst(p) {
    shellM.visible = false;
    boom(p.clone().setY(0.3), 1.3); sparkAt(p.clone().setY(0.1), UP, 14);
    for (let i = 0; i < 6; i++) puff(p.clone().add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(0.1, 0.7), rnd(-0.6, 0.6))), true);
    const sc = scorch4[scorchI++ % scorch4.length];
    sc.position.set(p.x, 0.007, p.z); sc.rotation.y = rnd(0, 6.28); sc.scale.set(0.85, 1, 0.85); sc.visible = true;
    for (const t of targets) {
      const c = center(t), d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d > M_SPLASH) continue;
      const k = 1 - d / M_SPLASH, out = new THREE.Vector3(c.x - p.x, 0, c.z - p.z);
      if (out.lengthSq() < 1e-4) out.set(rnd(-1, 1), 0, rnd(-1, 1));
      out.normalize();
      if (t.hp > 0) impact(t, p.clone().setY(0.3), c, { by: morU, kind: "blast", dmg: Math.max(1, Math.round(GEAR.mortar.dmg * k + 0.4)), knock: 0, blood: 30 + 50 * k, chunks: Math.round(2 + 5 * k), wound: 0.5 + 0.6 * k, blast: false, shake: 0.4 });
      t.vy = Math.max(t.vy, (3 + 5 * k) * heavyK(t)); t.vel.addScaledVector(out, (1.5 + 3 * k) * heavyK(t)); t.axis.crossVectors(UP, out).normalize(); t.tiltV += 4 + 6 * k; t.flash = 1;
    }
    for (const b of allies) {
      const d = Math.hypot(b.p.g.position.x - p.x, b.p.g.position.z - p.z);
      if (d < 2) { const out = b.p.g.position.clone().sub(p).setY(0).normalize(); b.vel.addScaledVector(out, 1); b.tiltV += 2; }
    }
    // havainto: korjaa seuraavan kranaatin osumavirheen verran (80 %)
    const miss = p.clone().setY(0).sub(MO.shell.aimed.clone().sub(MO.offset).setY(0));
    MO.offset.addScaledVector(miss, -0.8);
    MO.shell = null; MO.cool = 0.9;
  }
  function updateMortar(dt) {
    if (!mTube) return;
    const live = awake(morU) && MO.rounds > 0 && !MO.shell;
    MO.cool -= dt;
    MO.reach.clear();
    if (live) for (const t of targets) MO.reach.set(t, mortarReach(t));
    const ok = (t) => MO.reach.get(t)?.why === "ok";
    if (MO.target && !ok(MO.target)) MO.target = null;
    if (!MO.target) {
      const c = targets.filter(ok).sort((a, b) => MO.reach.get(a).D - MO.reach.get(b).D)[0];
      if (c) { MO.target = c; MO.lock = 0.4; snd("lock", center(morU)); }
    }
    let wb = MO.b, we = MO.e;
    if (MO.target) { MO.lock -= dt; if (MO.lock <= 0) { const r = MO.reach.get(MO.target); wb = r.b; we = r.e; } }
    MO.b += clampA(wb - MO.b, M_YR * dt); MO.e += clampA(we - MO.e, M_ER * dt);
    mYaw.rotation.y = MO.b; mTube.rotation.z = -(Math.PI / 2 - MO.e);
    mYaw.updateMatrixWorld(true);
    const aligned = MO.target && MO.lock <= 0 && Math.abs(wb - MO.b) < 0.01 && Math.abs(we - MO.e) < 0.01;
    if (MO.target) MO.aimAt = mortarAim(MO.target);
    if (live && aligned && MO.cool <= 0 && Math.abs(morU.tiltV) < 1) {
      // hajonta: kranaatti lähtee hieman eri suuntaan kuin putki näyttää
      const e0 = MO.e, b0 = MO.b, rr = MO.reach.get(MO.target);
      const aimP = MO.aimAt.clone().add(MO.bias), jit = new THREE.Vector3(rnd(-1, 1), 0, rnd(-1, 1)).multiplyScalar(0.025 * rr.D * smokeK(MO.target));
      const P = aimP.add(jit), we2 = lobAngle(mPivot(), P), r = we2 === null ? { b: b0, e: e0 } : mortarTurn(P, we2);
      mYaw.rotation.y = r.b; mTube.rotation.z = -(Math.PI / 2 - r.e); mYaw.updateMatrixWorld(true);
      fireMortar();
      mYaw.rotation.y = b0; mTube.rotation.z = -(Math.PI / 2 - e0); mYaw.updateMatrixWorld(true);
    }
    if (MO.shell) {
      const from = shellM.position.clone();
      mVel.y -= G4 * dt; shellM.position.addScaledVector(mVel, dt);
      shellM.quaternion.setFromUnitVectors(UP, mVel.clone().normalize());
      mTrail -= dt; if (mTrail <= 0) { mTrail = 0.035; puff(shellM.position.clone(), false); }
      const to = shellM.position, q = V();
      hum("whistle", mVel.y < 0 ? Math.min(1, -mVel.y / 9) : 0, Math.min(1, Math.max(0, -mVel.y / 16)), to);
      let hit = to.y < 0.05 && onFelt(to) ? to.clone().setY(0) : null;
      if (to.y < -6) { shellM.visible = false; MO.shell = null; MO.cool = 0.9; hum("whistle", 0); return; }
      for (const t of targets) { new THREE.Line3(from, to.clone()).closestPointToPoint(center(t), true, q); if (q.distanceTo(center(t)) < 0.55) { hit = q.clone(); break; } }
      if (hit) { hum("whistle", 0); shellBurst(hit); }
    }
    // kerros: kantamarenkaat, lentorata ja putoamisalue
    const ease = Math.min(1, dt * 6);
    mRange.material.opacity += ((live && MO.target ? 0.25 : 0) - mRange.material.opacity) * ease;
    if (mRange.material.opacity > 0.01) drawRange();
    const showAim = !!(MO.target && MO.aimAt) || !!MO.shell;
    const P = MO.shell ? MO.shell.aimed : MO.aimAt;
    mRing.material.opacity += ((showAim ? 0.8 : 0) - mRing.material.opacity) * ease; mDot.material.opacity = mRing.material.opacity;
    if (P) {
      const r = MO.rounds === 2 && !MO.offset.lengthSq() ? 1.3 : 0.55;
      mRing.position.set(P.x, 0.02, P.z); mDot.position.set(P.x, 0.021, P.z);
      mRing.scale.setScalar(r * (1 + (MO.lock > 0 ? MO.lock : 0)));
    }
    mArc.material.opacity += ((MO.target && !MO.shell && MO.rounds > 0 ? 0.6 : 0) - mArc.material.opacity) * ease;
    if (mArc.material.opacity > 0.01) {
      const o = mMuzzle(), v = UP.clone().applyQuaternion(mTube.getWorldQuaternion(new THREE.Quaternion())).multiplyScalar(M_V);
      const A = mArc.geometry.attributes.position, T = (v.y + Math.sqrt(v.y * v.y + 2 * G4 * o.y)) / G4;
      for (let i = 0; i < 40; i++) { const t = (i / 39) * T; A.setXYZ(i, o.x + v.x * t, Math.max(0.02, o.y + v.y * t - 0.5 * G4 * t * t), o.z + v.z * t); }
      A.needsUpdate = true; mArc.computeLineDistances();
    }
  }

  // ---- Laitatykit: putket kyljissä, kääntyvät ±25°, 2 + 2 laukausta. Kuulat kimpoavat ja vierivät. ----
  const bsSides = allies.filter((u) => u.hp > 0 && u.gear.includes("broadside")).flatMap((u) => part(u, "broadside").children.filter((c) => c.isGroup && c.name !== "strap").map((side) => {
    const s = Math.sign(side.position.z);
    const hold = new THREE.Object3D(); hold.position.set(0, 0, s * 0.14); hold.rotation.y = -s * Math.PI / 2; hold.name = "hold";
    const was = side.getObjectByName("hold"); if (was) side.remove(was);
    side.add(hold);
    const piv = new THREE.Object3D(); hold.add(piv);
    const m = makeMount(u.p, { aim: piv, yl: D2R(25), p0: D2R(-10), p1: D2R(10), range: GEAR.broadside.range, rate: D2R(60), muzzle: new THREE.Vector3(0.38, 0, 0), color: TINT });
    return Object.assign(m, { u, side, s, hold, shots: 2, cool: 0, queue: [] });
  }));
  const ballGeo = new THREE.SphereGeometry(0.065, 14, 10);
  const balls = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(ballGeo, MAT.dark); m.castShadow = true; m.visible = false; scene.add(m);
    return { m, vel: V(), on: false, live: false };
  });
  let ballI = 0;
  function fireCannon(m, x) {
    const o = m.side.localToWorld(new THREE.Vector3(x, 0, m.s * 0.14)).addScaledVector(m.fwd, 0.4 * S), fwd = m.fwd.clone();
    const d = fwd.clone().add(new THREE.Vector3(rnd(-1, 1), rnd(-0.5, 1), rnd(-1, 1)).multiplyScalar(0.025 * smokeK(m.target))).normalize();
    const b = balls[ballI++ % balls.length];
    b.m.position.copy(o); b.vel.copy(d).multiplyScalar(20); b.on = b.live = true; b.by = m.u; b.m.visible = true;
    for (let i = 0; i < 3; i++) puff(o.clone().addScaledVector(fwd, 0.15 + i * 0.2), i > 0);
    sgFlash.position.copy(o).addScaledVector(fwd, 0.2); sgFlash.visible = true; sgFlashT = 0.7; snd("cannon", o);
    sgLight.position.copy(o); sgLight.intensity = 3;
    // kylkirekyyli: possu liukuu sivulle ja keinahtaa
    const fh = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
    m.u.vel.addScaledVector(fh, -0.55); m.u.axis.crossVectors(UP, fh).normalize(); m.u.tiltV -= 3.5; m.u.yawV += m.s * rnd(0.3, 0.8) * (x > 0 ? 1 : -1);
    shake = Math.max(shake, 0.15);
  }
  function updateBroadside(dt) {
    for (const m of bsSides) {
      m.cool -= dt;
      const live = awake(m.u) && m.shots > 0;
      trackM(m, dt, live && m.cool <= 0 && !m.queue.length);
      swivel(m);
      if (live && m.cool <= 0 && !m.queue.length && m.target && m.lock <= 0 && m.err < 0.05) {
        // kaksi putkea peräkkäin
        m.queue = [{ x: 0.15, at: 0 }, { x: -0.15, at: 0.13 }]; m.qt = 0; m.shots--; m.cool = 1.1;
      }
      if (m.queue.length) { m.qt += dt; while (m.queue.length && m.qt >= m.queue[0].at) fireCannon(m, m.queue.shift().x); }
      updateOverlayM(m, dt, live, m.cool > 0.8);
    }
    for (const b of balls) {
      if (!b.on) continue;
      const from = b.m.position.clone();
      b.vel.y -= 9 * dt; b.m.position.addScaledVector(b.vel, dt);
      const p = b.m.position, sp = b.vel.length();
      if (p.y < -9) { b.on = false; b.m.visible = false; continue; }
      if (p.y < 0.065 && onFelt(p)) {
        p.y = 0.065;
        if (b.vel.y < -1.5) { b.vel.y *= -0.35; snd("dirt", p); puff(p.clone().setY(0.08), false); } else b.vel.y = 0;
        b.vel.x *= Math.exp(-1.6 * dt); b.vel.z *= Math.exp(-1.6 * dt);
      }
      if (b.live && sp > 5) for (const t of targets) {
        const q = V(); new THREE.Line3(from, p.clone()).closestPointToPoint(center(t), true, q);
        if (q.distanceTo(center(t)) < 0.6) {
          impact(t, from, center(t), { by: b.by, kind: "bullet", dmg: GEAR.broadside.dmg, knock: 1.1, blood: 30, chunks: 2, wound: 0.65, blast: false, shake: 0.2 });
          b.vel.multiplyScalar(-0.15); b.live = false; break;
        }
      }
      if (sp < 0.05 && p.y <= 0.066) b.on = false;
    }
  }
  // Gyro vääntää laskeutunutta possua enintään 30°, jos kylki- tai kärsäase jää juuri kohteen ohi
  const GYRO = D2R(30);
  const gyroLeft = new Map();
  function updateGyro(dt) {
    for (const u of allies) {
      if (!u.aug.gyro || u.hp <= 0 || u.flying || !awake(u)) continue;
      const mounts = mountsOf(u).filter((m) => m !== rif), left = gyroLeft.get(u) ?? GYRO;
      if (left <= 0 || !mounts.length || mounts.some((m) => m.target || m.queue?.length)) continue;
      let best = null;
      for (const m of mounts) {
        const f = new THREE.Vector3(1, 0, 0).transformDirection(m.piv.parent.matrixWorld);
        if (Math.abs(f.y) > 0.5) continue;
        const o = m.piv.getWorldPosition(V());
        for (const t of targets) {
          if (t.hp <= 0 || center(t).distanceTo(o) > m.range) continue;
          const c = center(t).sub(o), a = Math.atan2(-c.z, c.x) - Math.atan2(-f.z, f.x), d = Math.atan2(Math.sin(a), Math.cos(a));
          const need = Math.abs(d) - m.yl * 0.5;
          if (need > 0 && need <= left && (!best || need < best.need)) best = { need, dir: Math.sign(d) };
        }
      }
      if (!best) continue;
      const step = Math.min(best.need, D2R(60) * dt);
      u.yaw += best.dir * step; gyroLeft.set(u, left - step); tagFor(u, "gyro", () => "Gyro");
    }
  }

  const mountsOf = (u) => [...bsSides, ...sgSides, harp, flam, rif].filter((m) => m && m.pig === u.p);
  return {
    update(dt) {
      if (P.phase === "fight") updateGyro(dt);
      updateGun(dt); updateRockets(dt); updateHarpoon(dt); updateFlamer(dt); updateShotguns(dt);
      updateTesla(dt); updateRifle(dt); updateMortar(dt); updateBroadside(dt); updateOverlays(dt);
      updateTracers(dt); updateFire(dt); updateMuzzle(dt);
      for (const t of targets) burnTarget(t, dt);
    },
    busy: () => !!(MO.shell || F.firing || flam?.target || harp?.target || ["flying", "stuck", "reeling"].includes(H.state) || (rif?.target && R5.shots) || sgSides.some((m) => m.target && m.ammo)
      || (roc && awake(roc) && rockets.some((r) => !r.done)) || rockets.some((r) => r.on && !r.done) || TS.phase === "charge" || TS.phase === "fire" || (MO.target && MO.rounds) || (gun.target && gun.ammo)
      || balls.some((b) => b.live && b.on && b.vel.length() > 5) || bsSides.some((m) => m.queue.length || (m.target && m.shots))),
    jolt: (t) => { if (t === rifU) R5.settle = 0; },        // sähköisku sekoittaa tähtäyksen
    impaled: (t) => { if (H.t === t) H.impaled = true; },   // kelattu possu osui piikkeihin
    remains: () => [...patches.map((q) => q.m), ...[casings, shells, balls].flatMap((pool) => pool.map((o) => o.m)), ...(spear ? [spear] : [])],
  };
  }

  // ==== Lisäosat: jokainen tekee taistelussa jotain fyysistä ====
  // Lyhyt merkintä possun yllä, kun lisäosa tekee jotain. Samat osumat kasautuvat samaan merkintään.
  const tags = [];
  function tagFor(b, key, text) {
    const old = tags.find((x) => x.b === b && x.key === key && x.life > 0.3);
    if (old) { old.n++; old.el.textContent = text(old.n); old.life = 2; return; }
    const el = document.createElement("div"); el.className = "tag"; el.textContent = text(1); over.appendChild(el);
    tags.push({ el, b, key, n: 1, life: 2, row: tags.filter((x) => x.b === b && x.life > 0).length });
  }
  function updateTags(dt) {
    for (const x of tags) {
      if (x.life <= 0) continue;
      x.life -= dt;
      if (x.life <= 0) { x.el.remove(); continue; }
      const [sx, sy] = toScreen(x.b.p.g.position.clone().add(new THREE.Vector3(0, 1.35, 0)));
      x.el.style.left = sx + "px"; x.el.style.top = sy - 30 - x.row * 22 + "px"; x.el.style.opacity = Math.min(1, x.life * 2);
    }
  }

  // ---- Kypärä ja panssarilevyt: osumakohta ratkaisee ----
  const isHead = (lp) => lp.x > 0.75 && lp.x < 1.7 && lp.y > -0.15;
  const isSide = (lp) => Math.abs(lp.z) > 0.3 && lp.x > -0.85 && lp.x < 0.25;
  function armorHit(t, point, dmg, kind) {
    if (!kind || !t.aug || dmg <= 0) return dmg;
    const lp = inner(t.p).worldToLocal(point.clone());
    let d = dmg;
    if (t.aug.helmet && t.helmetHp > 0 && kind !== "zap" && isHead(lp)) {
      const a = Math.min(d, t.helmetHp); t.helmetHp -= a; d -= a;
      sparkAt(point, UP, 9); snd("clank", point); tagFor(t, "helmet", (n) => (n > 1 ? `Kypärä ×${n}` : "Kypärä"));
      if (t.helmetHp <= 0) helmetOff(t, point);
    }
    if (d > 0 && t.aug.plates && (kind === "blast" || (kind === "bullet" && isSide(lp)))) {
      d -= 2; sparkAt(point, UP, 6); snd("plate", point); tagFor(t, "plates", (n) => `Levyt −${2 * n}`);
    }
    return Math.max(0, d);
  }
  // kypärä irtoaa, kun se on ottanut 8 vahinkoa
  const flyers = [];
  function helmetOff(t, point) {
    const dome = inner(t.p).getObjectByName("helmet")?.children[0];
    if (!dome) return;
    const away = center(t).sub(point).setY(0).normalize();
    scene.attach(dome);
    flyers.push({ g: dome, vel: away.multiplyScalar(2.5).add(new THREE.Vector3(0, 6, 0)), spin: new THREE.Vector3(rnd(-9, 9), rnd(-6, 6), rnd(-9, 9)), rest: false });
  }
  function updateFlyers(dt) {
    for (const f of flyers) {
      if (f.rest) continue;
      f.vel.y -= 24 * dt; f.g.position.addScaledVector(f.vel, dt);
      f.g.rotation.x += f.spin.x * dt; f.g.rotation.y += f.spin.y * dt; f.g.rotation.z += f.spin.z * dt;
      if (f.g.position.y < 0.22 && onFelt(f.g.position)) {
        f.g.position.y = 0.22;
        if (f.vel.y < -2) { f.vel.y *= -0.3; f.vel.x *= 0.6; f.vel.z *= 0.6; f.spin.multiplyScalar(0.5); snd("clank", f.g.position); sparkAt(f.g.position.clone().setY(0.05), UP, 4); }
        else { f.rest = true; f.g.rotation.set(Math.PI, f.g.rotation.y, 0.2); }
      }
    }
  }
  const heavyK = (b) => (b.aug?.belt ? 0.5 : 1);          // lyijyvyö: isku siirtää puolet vähemmän
  function recoilK(b) {                                    // gyro: takaisku −60 %
    if (!b.aug?.gyro) return 1;
    tagFor(b, "gyro", () => "Gyro");
    return 0.4;
  }

  // ---- Törmäykset: possut eivät mene toistensa läpi. Piikkivaljaat lävistävät. ----
  const capSamples = [-0.55, -0.2, 0.15, 0.5, 0.85];
  function capsule(b) {
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(b.p.g.quaternion).setY(0);
    if (ax.lengthSq() < 0.01) ax.set(1, 0, 0);
    ax.normalize();
    return capSamples.map((s) => b.p.g.position.clone().setY(0).addScaledVector(ax, s));
  }
  const pairPrev = new Map(), pairCool = new Map();
  function updateCollisions(dt) {
    if (P.phase === "fly") return;
    const list = units.filter((b) => !b.flying && !b.falling && !b.gone);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      if (A.hop > 0.6 || B.hop > 0.6) continue;
      const ca = capsule(A), cb = capsule(B);
      let d = 9, pa = null, pb = null;
      for (const a of ca) for (const b of cb) { const dd = a.distanceTo(b); if (dd < d) { d = dd; pa = a; pb = b; } }
      const key = i + ":" + j, prev = pairPrev.get(key) ?? d; pairPrev.set(key, d);
      const R = 0.92;
      if (d >= R) continue;
      const n = pb.clone().sub(pa); if (n.lengthSq() < 1e-6) n.copy(B.p.g.position).sub(A.p.g.position).setY(0);
      n.normalize();
      const push = (R - d) / 2;
      A.off.addScaledVector(n, -push); B.off.addScaledVector(n, push);
      const approach = (prev - d) / dt, cool = pairCool.get(key) || 0;
      if (approach > 1.2 && clock - cool > 0.6) {
        pairCool.set(key, clock);
        const hit = pa.clone().lerp(pb, 0.5).setY(0.75);
        puff(hit, false); snd("thud", hit, Math.min(1, approach / 7)); shake = Math.max(shake, 0.2);
        A.vel.addScaledVector(n, -approach * 0.25 * heavyK(A)); B.vel.addScaledVector(n, approach * 0.25 * heavyK(B));
        A.axis.crossVectors(UP, n).normalize(); A.tiltV -= 3; B.axis.crossVectors(UP, n).normalize(); B.tiltV += 3;
        if (A.aug.spikes && A.side !== B.side) spikeHit(A, B, hit, n);
        if (B.aug.spikes && A.side !== B.side) spikeHit(B, A, hit, n.clone().negate());
      }
    }
  }
  function spikeHit(from, b, p, n) {
    tagFor(b, "spikes", () => "Piikit"); snd("stab", p);
    impact(b, p.clone().addScaledVector(n, -0.6), p.clone().addScaledVector(n, 0.4), { dmg: 3, knock: 0.4, blood: 70, chunks: 3, wound: 1, blast: false, shake: 0.35 });
    arsenals.forEach((a) => a.impaled(b));
  }

  // ---- Kuolinpanos: laukeaa 0,6 s kuoleman jälkeen. 5–10 vahinkoa 3 säteellä, myös omille. ----
  function armDeadman(t) {
    if (!t.aug?.deadman || t.dmFuse > 0 || t.dmDone) return;
    t.dmFuse = 0.6; tagFor(t, "deadman", () => "Kuolinpanos");
  }
  function updateDeadman(dt) {
    for (const t of units) {
      if (!(t.dmFuse > 0)) continue;
      t.dmFuse -= dt;
      const bundle = inner(t.p).getObjectByName("deadman");
      const pack = bundle?.children.find((c) => c.isGroup), led = pack?.children.find((c) => c.material === MAT.ledRed);
      if (led) led.visible = Math.floor(t.dmFuse * 16) % 2 === 0;
      if (t.dmFuse > 0) continue;
      t.dmDone = true;
      const p = pack ? pack.getWorldPosition(V()) : center(t);
      if (bundle) bundle.visible = false;
      boom(p, 1.8); boom(p.clone().add(new THREE.Vector3(0, 0.6, 0)), 1, null);
      sparkAt(p, UP, 20); shake = Math.max(shake, 0.7);
      for (let i = 0; i < 8; i++) puff(p.clone().add(new THREE.Vector3(rnd(-0.8, 0.8), rnd(0.1, 1), rnd(-0.8, 0.8))), true);
      const sc = scorch4[scorchI++ % scorch4.length];
      sc.position.set(p.x, 0.007, p.z); sc.scale.set(1.2, 1, 1.2); sc.visible = true;
      // kantaja itse hajoaa
      spray(center(t), UP, UP, 180, 16, t); t.vy = 7; t.tiltV += 10; t.yawV += rnd(-8, 8); t.poolMax = 2.3;
      for (const o of units) {
        if (o === t || o.flying || o.falling) continue;
        const d = Math.hypot(o.p.g.position.x - p.x, o.p.g.position.z - p.z);
        if (d > 3) continue;
        const k = 1 - d / 3, out = o.p.g.position.clone().sub(p).setY(0).normalize();
        if (o.hp > 0) impact(o, p, center(o), { dmg: Math.round(5 + 5 * k), knock: 0, blood: 40, chunks: 3, wound: 0.8, blast: false, shake: 0.5, kind: "blast" });
        o.vy = Math.max(o.vy, 3 + 4 * k); o.vel.addScaledVector(out, (1.5 + 3 * k) * heavyK(o)); o.axis.crossVectors(UP, out).normalize(); o.tiltV += 6 * k;
      }
    }
  }

  // ---- Savuheitin: laukeaa, kun possuun lukitaan, laser osuu tai luoti osuu ----
  const smokeGeo2 = new THREE.SphereGeometry(1, 12, 8);
  const smokeParts = Array.from({ length: 60 }, () => {
    const m = new THREE.Mesh(smokeGeo2, new THREE.MeshStandardMaterial({ color: 0x8a7f84, roughness: 1, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; scene.add(m); return { m, cloud: null, off: V(), s: 1 };
  });
  const clouds = [], cans = [];
  let smokeI = 0;
  function popSmoke(t) {
    if (!t.aug?.smoke || t.smoked || t.hp <= 0) return;
    t.smoked = true; tagFor(t, "smoke", () => "Savu"); snd("smoke", center(t));
    for (const s of [-1, 1]) {
      const o = inner(t.p).localToWorld(new THREE.Vector3(0.6, 0.7, s * 0.48));
      const side = inner(t.p).localToWorld(new THREE.Vector3(0.6, 0.7, s * 1.5)).sub(o).setY(0).normalize();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 10), MAT.olive); m.position.copy(o); scene.add(m);
      cans.push({ m, vel: side.multiplyScalar(2.6).add(new THREE.Vector3(0, 4.5, 0)), on: true });
      puff(o, false);
    }
    addCloud(center(t).setY(0.4), 1.3);
  }
  function addCloud(p, r) {
    const c = { pos: p.clone(), r: 0, rMax: r, life: 6 };
    clouds.push(c);
    for (let i = 0; i < 14; i++) {
      const q = smokeParts[smokeI++ % smokeParts.length];
      q.cloud = c; q.off.set(rnd(-1, 1), rnd(0, 0.9), rnd(-1, 1)); q.s = rnd(0.45, 0.8); q.m.visible = true;
    }
  }
  function inSmoke(p) {
    return clouds.some((c) => c.life > 0.6 && Math.hypot(p.x - c.pos.x, p.z - c.pos.z) < c.r * 0.95 && p.y < 2.4);
  }
  const smokeK = (t) => (t && inSmoke(center(t)) ? 3 : 1);
  // missä kohtaa säde osuu savuun (laser ei näe läpi)
  function smokeEntry(o, d, far) {
    let best = far;
    for (const c of clouds) {
      if (c.life <= 0.6) continue;
      const cc = c.pos.clone().setY(Math.max(0.5, Math.min(1.6, o.y))), tc = cc.clone().sub(o).dot(d);
      if (tc < 0) continue;
      const q = o.clone().addScaledVector(d, tc), dd = q.distanceTo(cc), r = c.r * 0.9;
      if (dd < r) best = Math.min(best, Math.max(0, tc - Math.sqrt(r * r - dd * dd)));
    }
    return best;
  }
  function updateSmoke(dt) {
    for (const c of cans) {
      if (!c.on) continue;
      c.vel.y -= 24 * dt; c.m.position.addScaledVector(c.vel, dt); c.m.rotation.x += dt * 12;
      if (Math.random() < 0.5) puff(c.m.position.clone(), false);
      if (c.m.position.y < 0.06) { c.on = false; c.m.position.y = 0.05; c.m.rotation.set(Math.PI / 2, rnd(0, 6), 0); addCloud(c.m.position.clone().setY(0.4), 1.5); }
    }
    for (const c of clouds) { if (c.life <= 0) continue; c.life -= dt; c.r = Math.min(c.rMax, c.r + dt * 2.2); c.pos.y += dt * 0.05; }
    for (const q of smokeParts) {
      if (!q.cloud) continue;
      const c = q.cloud;
      if (c.life <= 0) { q.cloud = null; q.m.visible = false; continue; }
      q.m.position.copy(c.pos).add(q.off.clone().multiply(new THREE.Vector3(c.r * 0.7, 0.8, c.r * 0.7)));
      q.m.scale.setScalar(q.s * (0.4 + c.r * 0.6)); q.m.material.opacity = Math.min(0.42, c.life * 0.25) * Math.min(1, c.r / 0.6);
      q.off.y += dt * 0.04; q.m.rotation.y += dt * 0.2;
    }
  }

  function updateAugments(dt) {
    updateCollisions(dt); updateDeadman(dt); updateSmoke(dt); updateFlyers(dt); updateTags(dt);
  }
  // ==== Erän kulku ====
  // keräys → possu kädessä → heitto → asettuminen → seuraava possu … → taistelu
  // Heitto lasketaan valmiiksi fysiikalla ja toistetaan: kaikki pöydällä olevat possut liikkuvat sen mukana.
  const alive = (side) => matesOf(side).filter((u) => u.hp > 0), other = (side) => (side === "me" ? "ai" : "me");
  const P = { phase: T.no === 1 ? "next" : "collect", t: 0, order: [], left: new Set(units.filter((u) => u.hp > 0)), track: null, list: [], k: 0, n: 0, thrown: [], gunner: null };
  const arsenals = ["me", "ai"].map(arsenal);
  let lead = null;                      // heitettävä possu
  const rise = (u, q) => (u.aug.springs ? (SPRING_H + 0.04) * S * Math.max(0, 1 - 2 * (q.x * q.x + q.z * q.z)) : 0);   // jouset nostavat pystyssä olevaa possua
  {
    // vuorotellen, johtaja ensin; jos toiselta loppuvat possut, toinen heittää loput
    const first = leader(), n = { me: alive("me").length, ai: alive("ai").length };
    for (let side = first; n.me + n.ai > 0; side = other(side)) if (n[side] > 0) { n[side]--; P.order.push(side); }
  }
  for (const u of P.left) { u.flying = true; u.p.g.visible = P.phase === "collect"; }
  const go2 = (phase) => { P.phase = phase; P.t = 0; };

  // ---- Kädessä ----
  // vuorossa olevan possun rivi korostuu: heittäjä tai ampuja
  const unitRow = (u) => document.getElementById(u.barId).closest(".unit");
  const mark1 = (u) => units.forEach((x) => unitRow(x).classList.toggle("now", x === u));
  // ---- Heittopaikka: merkki pöydällä. Seuraa hiirtä; painallus heittää, kun se päästetään irti. ----
  const AIM_R = TABLE_R - 0.9;
  P.aim = V(); T.aim ||= V();
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  mark.add(new THREE.Mesh(new THREE.CircleGeometry(0.1, 20).rotateX(-Math.PI / 2), mark.material)); scene.add(mark);
  function setAim(x, z) { const k = Math.min(1, AIM_R / (Math.hypot(x, z) || 1)); P.aim.set(x * k, 0, z * k); T.aim.copy(P.aim); }
  const canvas = R.domElement, aimRay = new THREE.Raycaster(), felt = new THREE.Plane(UP, 0);
  let dragging = null;
  function aimAt(e) {
    const r = canvas.getBoundingClientRect(), p = V();
    aimRay.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), cam);
    if (aimRay.ray.intersectPlane(felt, p)) setAim(p.x, p.z);
  }
  const onDown = (e) => { if (e.button || !e.isPrimary) return; dragging = e.pointerId; canvas.setPointerCapture(e.pointerId); aimAt(e); };
  const onMove = (e) => { if (e.pointerId === dragging || (dragging === null && e.pointerType === "mouse")) aimAt(e); };
  const onUp = (e) => { if (e.pointerId !== dragging) return; aimAt(e); release(); };
  const onCancel = () => { dragging = null; };
  const POINT = [["pointerdown", onDown], ["pointermove", onMove], ["pointerup", onUp], ["pointercancel", onCancel]];
  // Claude valitsee paikan aseidensa kantaman mukaan: mahdollisimman monta vihollista ulottuville, mutta ei reunalle
  function pickAim(u) {
    const foes = alive(other(u.side)).filter((t) => !t.flying && !t.gone && !t.falling);
    const score = (p) => {
      const r = Math.hypot(p.x, p.z); let s = rnd(0, 3) - Math.max(0, r - 4.5) * 3 - (foes.length ? 0 : r * 0.6);
      for (const t of foes) {
        const g = t.p.g.position, d = Math.hypot(g.x - p.x, g.z - p.z);
        for (const id of u.gear) { const it = GEAR[id]; if (it.kind === "ase" && id !== "mines" && d < it.range * 0.85) s += it.dmg * 0.5; }
        if (u.gear.includes("mines")) s += 6 * Math.exp(-((d - 2) ** 2));   // miinakehä vihollisen kohdalle
        if (u.aug.springs && d < 1.8) s += 4;
        if (u.aug.spikes && d < 1.3) s += 3;
        if (d < 1 && Math.hypot(g.x, g.z) > 5) s += 5;       // reunalla oleva vihollinen kannattaa töytäistä alas
      }
      return s;
    };
    let best = null, top = -1e9;
    for (let i = 0; i < 40; i++) { const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * 6, p = V().set(Math.cos(a) * r, 0, Math.sin(a) * r), s = score(p); if (s > top) { top = s; best = p; } }
    return best;
  }
  function updateMark(dt) {
    const on = P.phase === "hold" || P.phase === "wind" || P.phase === "fly";
    mark.material.opacity += ((on ? 0.9 : 0) - mark.material.opacity) * Math.min(1, dt * 9); mark.visible = mark.material.opacity > 0.02;
    mark.position.set(P.aim.x, 0.02, P.aim.z);
  }
  let holding = false;
  function startHold() {
    holding = true; status("Sinä heität");
    POINT.forEach(([n, f]) => canvas.addEventListener(n, f)); canvas.style.cursor = "crosshair";
  }
  function stopHold() {
    if (!holding) return;
    holding = false; status("");
    POINT.forEach(([n, f]) => canvas.removeEventListener(n, f)); canvas.style.cursor = ""; dragging = null;
  }
  function nextPig() {
    if (wiped().length) { endVolley(); return; }
    if (!P.order.length) { lead = null; mark1(null); setActive(null); status(""); go2("ready"); return; }
    const side = P.order.shift(), human = HUMAN && side === "me";
    lead = matesOf(side).find((u) => P.left.has(u)); mark1(lead);     // possu I aina ennen II:ta
    P.aim.copy(human ? T.aim : pickAim(lead)); mark.material.color.setHex(side === "me" ? 0xf48fa8 : 0x7fb2e8);
    setActive(side); sound.setTurn(side === "ai"); go2("hold");
    if (human) startHold(); else status(side === "ai" ? "Claude heittää" : "Heitto");
  }

  // ---- Heitto ----
  const clearChips = () => chips.splice(0).forEach((c) => c.el.remove());
  function release() {
    if (P.phase !== "hold") return;
    stopHold(); clearChips(); P.left.delete(lead); P.thrown.push(lead);
    const list = units.filter((u) => u === lead || (!u.flying && !u.gone && !u.falling)), k = list.indexOf(lead);
    const bodies = list.map((u) => { const q = u.p.g.quaternion, p = u.p.g.position; return { position: { x: p.x, y: p.y - rise(u, q), z: p.z }, quaternion: { x: q.x, y: q.y, z: q.z, w: q.w }, heavy: u.aug.belt }; });
    P.list = list; P.k = 0; P.n = 0; P.freed = false;
    P.track = sim.run(bodies, k, { sgn: lead.side === "me" ? 1 : -1, aim: { x: P.aim.x, z: P.aim.z }, springs: lead.aug.springs, belt: lead.aug.belt, fins: lead.aug.fins,
      foes: list.flatMap((u, i) => (u.side !== lead.side && u.hp > 0 ? [i] : [])) });
    P.from = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)));
    sound.duck(true, 0.75); go2("wind");
  }
  const put = (u, f, i) => {
    const g = u.p.g, o = i * 7; g.quaternion.set(f[o + 3], f[o + 4], f[o + 5], f[o + 6]);
    g.position.set(f[o], f[o + 1] + rise(u, g.quaternion), f[o + 2]); g.updateMatrixWorld(true);
  };
  // jousisorkat: ensimmäinen kosketus pöytään heittää lähellä olevat viholliset ilmaan (liike tulee fysiikasta)
  const STOMP = 4;
  function stomp(s) {
    const p = V().set(s.x, 0, s.z); boom(p.clone().setY(0.2), 0.8, "stomp"); shake = Math.max(shake, 0.45); tagFor(lead, "springs", () => "Tömähdys");
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; puff(p.clone().add(V().set(Math.cos(a) * 1.4, 0.12, Math.sin(a) * 1.4)), false); }
    for (const i of s.hit) { const t = P.list[i]; if (t.hp > 0) impact(t, p.clone().setY(0.1), center(t), { kind: "blast", dmg: STOMP, knock: 0, blood: 30, chunks: 1, wound: 0.4, blast: false, shake: 0.4 }); }
  }
  function bump(h) {
    const u = P.list[h.a], at = u.p.g.position;
    if (h.b < 0) {
      sound.hit("table", h.speed / 9, u.side === "ai" ? 1 : 0);
      if (h.speed < 2.5) return;
      for (let i = 0; i < 5; i++) puff(at.clone().setY(0.12).add(V().set(rnd(-0.8, 0.8), 0, rnd(-0.8, 0.8))), false);
      shake = Math.max(shake, Math.min(0.3, h.speed * 0.02)); return;
    }
    const o = P.list[h.b], key = `${h.a}:${h.b}`, p = at.clone().lerp(o.p.g.position, 0.5);
    sound.hit("pigs", h.speed / 7); shake = Math.max(shake, Math.min(0.3, h.speed * 0.04));
    if (P.bumped.has(key)) return;
    P.bumped.add(key); puff(p, false); snd("thud", p, Math.min(1, h.speed / 7));
    if (o.side === u.side) return;
    const n = o.p.g.position.clone().sub(at).setY(0).normalize();
    if (u.aug.spikes && o.hp > 0) spikeHit(u, o, p, n);
    if (o.aug.spikes && u.hp > 0) spikeHit(o, u, p, n.clone().negate());
  }
  // harvinainen asento palkitaan kuten pelissä: aseet iskevät kovempaa
  const LUCK = { "Jaloillaan": 1.5, "Kärsällään": 2, "Nojallaan": 2 };
  const SLOT = { "Kyljellään": 0, "Selällään": 1, "Jaloillaan": 2, "Kärsällään": 3, "Nojallaan": 4 };
  function updateFlow(dt) {
    P.t += dt;
    if (P.phase === "collect") {
      // elossa olevat nousevat pöydältä heittäjän käteen
      let left = false;
      [...P.left].forEach((u, i) => {
        const g = u.p.g, k = Math.max(0, P.t - i * 0.08) * 2.1; if (k < 1) left = true;
        const e = Math.min(1, k) ** 2; g.position.lerpVectors(u.p0, V().set(u.p0.x * 0.4, 6, u.side === "me" ? 17 : -15), e); g.rotateY(dt * 3);
      });
      if (!left) { P.left.forEach((u) => (u.p.g.visible = false)); go2("next"); }
    } else if (P.phase === "next") { if (P.t > 0.15) nextPig(); }
    else if (P.phase === "hold") { if (!holding && P.t > 0.75) release(); }
    else if (P.phase === "wind") {
      // possu lentää kuvaan heittäjän puolelta ja jatkaa samalla vauhdilla fysiikan rataa
      const [a, b] = P.track.frames, o = P.list.indexOf(lead) * 7, g = lead.p.g, W = 0.3, r = Math.max(0, 1 - P.t / W), sgn = lead.side === "me" ? 1 : -1;
      const back = (k, d) => { const v = (b[o + k] - a[o + k]) * 120 * W; return a[o + k] - v * r + (d + v) * r * r; };
      g.visible = true; g.position.set(back(0, 0), back(1, 2.5), back(2, sgn * 12));
      g.quaternion.copy(P.from).slerp(tq.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]), 1 - r);
      if (!r) { P.bumped = new Set(); go2("fly"); }
    } else if (P.phase === "fly") {
      const R2 = P.track, end = R2.frames.length - 1, n = Math.min(end, Math.floor(P.t * 120)), o = P.list.indexOf(lead) * 7;
      P.list.forEach((u, i) => { if (!u.gone) { put(u, R2.frames[n], i); if (R2.frames[n][i * 7 + 1] < -0.6 && !u.falling) fallOff(u); if (R2.frames[n][i * 7 + 1] < -8) { u.gone = true; u.p.g.visible = false; } } });
      for (; P.n <= n; P.n++) { while (P.k < R2.hits.length && R2.hits[P.k].step <= P.n) bump(R2.hits[P.k++]); if (R2.stomp?.step === P.n) stomp(R2.stomp); }
      if (n === end) {
        // fysiikka luovuttaa possut taistelun jousitetulle rungolle siihen, mihin ne jäivät
        lead.flying = false;
        P.list.forEach((u) => { if (!u.falling) Object.assign(u, makeBody(u.p)); });
        if (lead.hp > 0) {
          const pose = R2.ends[P.list.indexOf(lead)].pose, names = lead.gear.filter((id) => GEAR[id].kind === "ase" && GEAR[id].free[SLOT[pose]]).map((id) => GEAR[id].name);
          lead.luck = LUCK[pose] || 1;
          addChip(lead, pose + (lead.luck > 1 ? ` <i>×${String(lead.luck).replace(".", ",")}</i>` : "") + (names.length ? ` <i>· ${names.join(", ")}</i>` : ""));
        }
        go2("settle");
      }
    } else if (P.phase === "settle") {
      if (lead.hp > 0 && !lead.falling) for (const m of mines4) if (m.u === lead && m.state === "held" && P.t > 0.12 + m.i * 0.1) spreadMine(m);
      if (P.t > 0.45 && (P.t > 4 || (!mining() && calm()))) nextPig();
    } else if (P.phase === "ready") { if (P.t > 0.5) { clearChips(); P.phase = "fight"; sound.duck(true, 0.6); nextGunner(); } }
  }

  // ---- Taistelun loppu ----
  let quiet = 0, over2 = 0, done = false;
  const wiped = () => {
    const out = ["me", "ai"].filter((side) => !alive(side).length);
    if (out.length || !RUN || T.no < FIGHT_TURNS || P.phase !== "fight") return out;
    // erät loppuivat: vähemmällä kunnolla oleva puoli häviää
    T.late = true;
    const hp = (side) => alive(side).reduce((a, u) => a + u.hp, 0), d = hp("me") - hp("ai");
    return d > 0 ? ["ai"] : d < 0 ? ["me"] : ["me", "ai"];
  };
  const mining = () => mines4.some((m) => m.state === "falling" || m.state === "trip" || (m.state === "ground" && (m.pull || !m.armed)));
  const calm = () => !units.some((u) => u.dmFuse > 0 || (u.falling && !u.gone) || (!u.flying && !u.falling && (u.vel.length() > 0.4 || u.hop > 0.05)));
  const busy = () => arsenals.some((a) => a.busy()) || !calm() || units.some((u) => u.burn > 0 && u.hp > 0) || mining();
  function endVolley() {
    go2("end"); const w = wiped();
    if (w.length) { loseHearts(w, T.late); over2 = 3; } else done = true;
  }
  // Ampumisvuorot kulkevat heittojärjestyksessä. Vuoro vaihtuu, kun possun aseet ovat vaienneet.
  const gunRing = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.24, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  scene.add(gunRing);
  const setGunner = (u) => { P.gunner = u; mark1(u); setActive(u?.side); if (u) gunRing.material.color.setHex(u.side === "me" ? 0xf48fa8 : 0x7fb2e8); };
  function nextGunner() {
    let u = null; while (P.thrown.length && !u) { const x = P.thrown.shift(); if (x.hp > 0 && !x.falling) u = x; }
    setGunner(wiped().length ? null : u); P.t = 0; quiet = 0;
  }
  function updateGunRing(dt) {
    const u = P.gunner, on = P.phase === "fight" && u && u.hp > 0;
    gunRing.material.opacity += ((on ? 0.75 : 0) - gunRing.material.opacity) * Math.min(1, dt * 8); gunRing.visible = gunRing.material.opacity > 0.02;
    if (u) gunRing.position.set(u.p.g.position.x, 0.018, u.p.g.position.z);
  }
  function updateTurn(dt) {
    if (done) return;
    if (over2 > 0) { over2 -= dt; if (over2 <= 0) done = true; return; }
    if (P.phase !== "fight") return;
    if (P.gunner) {
      // palava possu ei pidättele seuraavan vuoroa
      const u = P.gunner; quiet = arsenals.some((a) => a.busy()) || !calm() || mining() ? 0 : quiet + dt;
      if ((P.t > 0.5 && quiet > (u.aug.gyro && u.hp > 0 ? 0.9 : 0.5)) || P.t > 9) nextGunner();
      return;
    }
    quiet = busy() ? 0 : quiet + dt;
    if (quiet > 0.7 || P.t > 9) { const w = wiped(); P.phase = "end"; if (w.length) { loseHearts(w, T.late); over2 = 3; } else done = true; }
  }
  function step(dt, draw) {
    scene.updateMatrixWorld();
    clock += dt;
    updateFlow(dt); updateMark(dt); updateGunRing(dt);
    if (P.phase !== "fly") for (const u of units) if (!u.flying && !u.gone) moveBody(u, dt);
    units.forEach((u) => u.p.g.updateMatrixWorld(true));
    updateMines(dt);
    if (P.phase === "fight" || P.phase === "end" || P.phase === "ready") arsenals.forEach((a) => a.update(dt));
    updateSparks(dt); flushHum();

    for (const t of units) {
      if (t.gone) continue;
      zapShake(t, dt);
      t.flash = Math.max(0, t.flash - dt * 2.5);
      t.p.mats.forEach((m, i) => m.color.copy(t.base[i]).lerp(CHAR, t.char).lerp(HURT, t.flash * 0.55).lerp(ZAP, Math.min(1, t.zap * 1.6) * 0.7));
      const g = t.p.g, speed = t.vel.length();
      if (t.wounds.length && g.visible && Math.random() < (speed > 0.5 ? 0.9 : dt * 10)) {
        const w = t.wounds[Math.floor(Math.random() * t.wounds.length)].getWorldPosition(V());
        drop(w, new THREE.Vector3(rnd(-0.4, 0.4), rnd(-0.5, 0.3), rnd(-0.4, 0.4)), rnd(0.02, 0.045));
      }
      if (t.poolR < t.poolMax && !t.flying && !t.falling) {
        t.poolR = Math.min(t.poolMax, t.poolR + dt * 0.35);
        t.pool.visible = true; t.pool.position.set(g.position.x, 0.005, g.position.z); t.pool.scale.set(t.poolR * 1.2, 1, t.poolR);
      }
    }

    for (const d of drops) {
      if (!d.on) continue;
      d.vel.y -= 24 * dt; d.m.position.addScaledVector(d.vel, dt);
      // pisara venyy lentosuuntaansa
      const sp = d.vel.length(); d.m.scale.y = d.m.scale.x * (1 + Math.min(2.5, sp * 0.3)); if (sp > 0.1) d.m.quaternion.setFromUnitVectors(UP, dv.copy(d.vel).divideScalar(sp));
      if (d.m.position.y < -6) { d.on = false; d.m.visible = false; }
      else if (d.m.position.y <= 0.02 && d.m.position.y > -0.5 && onFelt(d.m.position)) {
        d.on = false; d.m.visible = false;
        splat(d.m.position.x, d.m.position.z, d.m.scale.x * rnd(1.6, 3.2), d.vel.x, d.vel.z);
      }
    }
    for (const c of chunks) {
      if (!c.on) continue;
      // pöytään osunut pala kutistuu ja häipyy, vain veri jää
      if (c.landed) {
        c.life -= dt / CHUNK_FADE;
        if (c.life <= 0) { c.on = false; c.m.visible = false; continue; }
        const k = Math.min(1, c.life * 1.25);
        c.m.scale.setScalar(c.size * k); for (const m of c.m.material) m.opacity = k;
      }
      const lieY = c.m.geometry.userData.rest * c.m.scale.x;
      c.vel.y -= 26 * dt; c.m.position.addScaledVector(c.vel, dt);
      c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
      if (c.m.position.y < -9) { c.on = false; c.m.visible = false; }
      else if (c.m.position.y <= lieY && onFelt(c.m.position)) {
        c.m.position.y = lieY; c.landed = true;
        if (c.vel.y < -3) { splat(c.m.position.x, c.m.position.z, c.m.scale.x * rnd(1.2, 1.8), c.vel.x, c.vel.z); c.vel.y *= -0.3; c.vel.x *= 0.5; c.vel.z *= 0.5; c.spin.multiplyScalar(0.4); }
        else { c.vel.set(0, 0, 0); c.spin.set(0, 0, 0); }
      }
    }
    for (const q of puffs) {
      if (q.life <= 0) continue;
      q.life -= dt / (q.big > 1 ? 1.1 : 0.7);
      if (q.life <= 0) { q.m.visible = false; continue; }
      q.m.scale.setScalar((1 + (1 - q.life) * 2.2) * q.big * 0.5);
      q.m.material.opacity = q.life * (q.big > 1 ? 0.55 : 0.45);
      q.m.position.y += dt * 0.5;
    }
    for (const b of blasts) {
      if (b.life <= 0) continue;
      b.life -= dt / 0.38;
      if (b.life <= 0) { b.m.visible = false; continue; }
      b.m.scale.setScalar(0.4 + (1 - b.life) * 2.2);
      b.m.material.opacity = b.life;
      b.m.material.color.setHSL(0.08 * b.life, 1, 0.5 + 0.2 * b.life);
    }
    flash.intensity = Math.max(0, flash.intensity - dt * 12);
    updateAugments(dt);
    spinAll(scene, dt);
    updateTurn(dt);

    if (!draw) return;
    frame();
    if (shake > 0 && !reduce.matches) { shake = Math.max(0, shake - dt); cam.position.x += (Math.random() - 0.5) * shake * 0.6; cam.position.y += (Math.random() - 0.5) * shake * 0.6; }
    R.render(scene, cam);

    for (const u of units) {
      const [x, y] = toScreen(u.p.g.position.clone().add(new THREE.Vector3(0, 1.35, 0)));
      u.hpEl.style.left = x + "px"; u.hpEl.style.top = y + "px"; u.hpEl.hidden = u.flying || u.hp <= 0;
      if (u.dmg.hidden) continue;
      const [dx, dy] = toScreen(u.p.g.position.clone().add(new THREE.Vector3(0, 1.9, 0)));
      u.dmg.style.left = dx + "px"; u.dmg.style.top = Math.max(170, dy) + "px";
    }
    for (const c of chips) {
      const [cx, cy] = toScreen(c.u.p.g.position.clone().add(new THREE.Vector3(0, -0.2, 1.4)));
      const half = c.el.offsetWidth / 2 + 8;
      c.el.style.left = Math.max(half, Math.min(innerWidth - half, cx)) + "px"; c.el.style.top = cy + "px"; c.el.style.opacity = c.u.hp <= 0 || c.u.flying ? 0 : 1;
    }
  }


  // Erän loppu: possut jäävät siihen missä ovat, ja veri, noki, hylsyt ja miinat jäävät pöydälle
  function finish() {
    stopHold(); sound.duck(false); setGunner(null);
    over.remove();
    const props = [...T.props];
    const keep = (list) => list.forEach((m) => { if (m.visible && m.parent === scene && m.position.y < 0.4 && m.position.y > -0.1) props.push(m); });
    keep(decals); keep(scorch4); keep(units.map((u) => u.pool)); keep(flyers.map((f) => f.g)); keep(cans.map((o) => o.m));
    arsenals.forEach((a) => keep(a.remains()));
    // vanhimmat haavat ja läiskät väistyvät, ettei pitkä ottelu hidastu
    units.forEach((u) => { u.p.g.position.y -= Math.max(0, u.hop); if (u.falling) { u.gone = true; u.p.g.visible = false; } u.wounds.splice(0, Math.max(0, u.wounds.length - 90)).forEach((w) => w.parent.remove(w)); });
    T.props = props.slice(-500); // enintään kolme miinaa per puoli, vanhimmat pois
    T.mines = ["me", "ai"].flatMap((side) => mines4.filter((m) => m.state === "ground" && m.side === side).sort((a, b) => a.age - b.age).slice(0, 3));
  }
  // Piirtää piilossa olevat palat, roiskeet ja räjähdykset kerran latauksen aikana, ettei peli nykäise ensimmäisessä osumassa
  function warm() {
    const seen = [];
    scene.traverse((o) => { if (o.isMesh) { seen.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } });
    R.render(scene, cam);
    for (const [o, visible, culled] of seen) { o.visible = visible; o.frustumCulled = culled; }
  }
  // Vapauttaa näytönohjaimen muistin kaikesta, mikä ei siirry seuraavaan vuoroon
  function dispose() {
    const live = new Set();
    for (const o of [...T.units.map((u) => u.p.g), ...T.props, ...T.mines.flatMap((m) => [m.g, m.ring])]) o.traverse((c) => c.geometry && live.add(c.geometry));
    scene.traverse((o) => { if (o.geometry && !live.has(o.geometry)) o.geometry.dispose(); if (o.shadow?.map) o.shadow.map.dispose(); });
  }

  return { step, finish, dispose, warm, draw: () => R.render(scene, cam), get done() { return done; } };
}

// ---- HUD ----
const hearts = RUN ? RUN.hearts : { me: 3, ai: 3 };
const teamEl = (side) => document.querySelector(".team." + side);
const showHearts = () => ["me", "ai"].forEach((side) => drawHearts(teamEl(side).querySelector(".hearts"), hearts[side]));
const status = (text) => { document.getElementById("status").textContent = text; document.getElementById("next").hidden = !text; };
function setActive(side) {
  document.getElementById("next").dataset.side = side;
  for (const s of ["me", "ai"]) teamEl(s).classList.toggle("active", s === side);
}
function loseHearts(sides, late) {
  for (const side of sides) hearts[side]--;
  showHearts();
  const out = sides.filter((side) => hearts[side] <= 0);
  if (RUN) {
    // tulos talteen heti: sivun lataus ei peru erää
    if (out.length) { RUN.phase = "over"; RUN.result = out.length === 2 ? "draw" : out[0] === "ai" ? "me" : "ai"; }
    else { RUN.phase = "money"; RUN.round++; }
    save(RUN);
  }
  if (RUN) sound.fadeMusic(1.5);
  sound.cue(sides.length === 1 && sides[0] === "ai" ? "win" : "lose");
  status(out.length === 2 ? "Tasapeli" : out.length ? (out[0] === "ai" ? "Voitit ottelun" : "Claude voitti ottelun")
    : (late ? "Erät loppuivat. " : "") + (sides.length === 2 ? "Molemmat menettävät sydämen" : sides[0] === "ai" ? "Claude menettää sydämen" : "Menetät sydämen"));
}

// ---- Erät: kaikki possut heitetään vuorotellen, sitten ne taistelevat. Toistetaan, kunnes toisen possut ovat kuolleet. ----
let T = null, turn = null, halted = false;   // halted: ottelu on ohi, pöytä jää taustalle
function begin() {
  if (!RUN && (hearts.me <= 0 || hearts.ai <= 0)) hearts.me = hearts.ai = 3;
  showHearts();
  const spot = [[0, STAND, 0], [0, 0, 0]];
  T = {
    no: 1, props: [], mines: [],
    units: RUN ? [...lineUp("me"), ...lineUp("ai")] : [makeUnit("me", null, [SCEN.me1, ...spot], 16, 16, "mBar", "mHp"), makeUnit("me", null, [SCEN.me2, ...spot], 16, 16, "mBar2", "mHp2"),
      makeUnit("ai", "blue", [SCEN.ai1, ...spot], 16, 16, "cBar", "cHp"), makeUnit("ai", "blue", [SCEN.ai2, ...spot], 16, 16, "cBar2", "cHp2")],
  };
  turn = createTurn(T); turn.warm(); drawTurns();
}
// Johtava puoli heittää ensin: enemmän sydämiä, sitten enemmän kuntoa, sitten kalliimmat varusteet. Viimeinen heitto on etu.
function leader() {
  if (hearts.me !== hearts.ai) return hearts.me > hearts.ai ? "me" : "ai";
  const sum = (side, f) => T.units.filter((u) => u.side === side).reduce((a, u) => a + f(u), 0);
  for (const f of [(u) => u.hp, (u) => u.gear.reduce((a, id) => a + GEAR[id].price, 0)]) { const d = sum("me", f) - sum("ai", f); if (d) return d > 0 ? "me" : "ai"; }
  return Math.random() < 0.5 ? "me" : "ai";
}
// Erälaskuri
function drawTurns() {
  if (!RUN) return;
  const el = document.getElementById("dots");
  el.innerHTML = Array.from({ length: FIGHT_TURNS }, (_, i) => `<i class="${i < T.no ? "on" : ""}"></i>`).join("");
  el.setAttribute("role", "img"); el.setAttribute("aria-label", `Erä ${T.no}/${FIGHT_TURNS}`);
}
// Ottelun loppu
function showResult() {
  const el = document.getElementById("result");
  document.getElementById("next").style.visibility = "hidden";
  document.getElementById("resTitle").textContent = { me: "Voitit", ai: "Claude voitti", draw: "Tasapeli" }[RUN.result];
  drawHearts(document.getElementById("resMe"), RUN.hearts.me); drawHearts(document.getElementById("resAi"), RUN.hearts.ai);
  el.hidden = false; document.getElementById("again").focus({ preventScroll: true });
}
document.getElementById("again").addEventListener("click", () => go(newRun(), "money"));
function nextTurn() {
  const old = turn, alive = (side) => T.units.some((u) => u.side === side && u.hp > 0);
  old.finish();
  if (RUN && RUN.phase !== "fight") {
    halted = true;
    if (RUN.phase === "over") showResult(); else go(RUN, "money");
    return;
  }
  T.no++;
  if (alive("me") && alive("ai")) { turn = createTurn(T); drawTurns(); old.dispose(); }
  else { T.units = []; T.props = []; T.mines = []; old.dispose(); begin(); }
}
function step(dt, draw) {
  if (halted) return;
  turn.step(dt, draw);
  if (turn.done) nextTurn();
}
begin();
addEventListener("resize", () => { if (halted) turn.draw(); });
if (RUN?.phase === "over") { halted = true; turn.finish(); turn.step(0, true); showResult(); }
startSound("taistelu"); reveal();
// ?auto: Claude pelaa molemmat puolet. ?auto&t=2.2 pysäyttää kuvan haluttuun hetkeen.
const freeze = AUTO ? parseFloat(params.get("t")) : NaN;
if (freeze >= 0) {
  for (let i = 0, n = Math.round(freeze * 60); i < n; i++) step(1 / 60, false);
  step(0, true);
} else {
  let last = performance.now();
  const loop = (t) => { step(Math.max(0, Math.min(0.05, (t - last) / 1000)), true); last = t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
