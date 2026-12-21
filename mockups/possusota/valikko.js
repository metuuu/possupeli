// Päävalikko: sama possu kahdessa maailmassa. Kultainen sauma pyyhkii ruudun yli, kun pelimuoto vaihtuu.
import * as THREE from "../../src/vendor/three.module.js";
import { makePigMesh } from "../../src/js/pig-model.js";
import { PIG, S, TABLE_R } from "../../src/js/physics.js";
import { equip, spinAll } from "./gear.js";
import { load, newRun, setPlaying, sound } from "./run.js";
import { TRACKS, loadTrack } from "./musiikki.js";

const $ = (id) => document.getElementById(id), ui = $("ui");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- Näkymä: kaksi maailmaa, yksi kamera. Leikkaustaso kulkee kameran ja sauman kautta. ----
const R = new THREE.WebGLRenderer({ canvas: $("c"), antialias: true });
R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.autoClear = false;
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 120);

function backdrop(stops, cx, cy) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const g = c.getContext("2d"), r = g.createRadialGradient(cx * 512, cy * 512, 0, cx * 512, cy * 512, 460);
  stops.forEach(([p, col]) => r.addColorStop(p, col)); g.fillStyle = r; g.fillRect(0, 0, 512, 512);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, depthTest: false }));
  m.renderOrder = -10; m.frustumCulled = false; return m;
}
function sprite(stops) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); stops.forEach(([p, col]) => r.addColorStop(p, col));
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
// Roiskeet pöydässä: isoja läikkiä ja säteittäin lentäneitä pisaroita
function splat(size, seed) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); g.fillStyle = "#fff";
  const dot = (x, y, r, k = 1, a = 0) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, r * k, r, 0, 0, 7); g.fill(); g.restore(); };
  for (let i = 0; i < 26; i++) { const a = rnd() * 6.28, d = rnd() ** 0.8 * 92; dot(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 18 + rnd() * 34); }
  for (let i = 0; i < 120; i++) { const a = rnd() * 6.28, d = 105 + rnd() ** 1.7 * 140; dot(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, (1.5 + rnd() * 8) * (1.3 - d / 260), 1 + rnd() * 2.4, a); }
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: 0x560306, alphaMap: t, transparent: true, roughness: 0.2, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.006; m.receiveShadow = true; return m;
}
// Veri possun pinnassa: kohina mallin omissa koordinaateissa, joten roiskeet pysyvät paikoillaan
function bloody(mat, amount) {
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

function world(arena) {
  const sc = new THREE.Scene(), W = { sc, spin: [] };
  W.back = backdrop(arena ? [[0, "#5c0f12"], [0.35, "#2b080d"], [1, "#070305"]] : [[0, "#8c3a50"], [0.4, "#4a1a2b"], [1, "#1a0a12"]], 0.5, 0.42); sc.add(W.back);
  sc.add(arena ? new THREE.HemisphereLight(0xff8a70, 0x140306, 0.22) : new THREE.HemisphereLight(0xfff0f3, 0x5a2036, 0.72));
  const key = new THREE.SpotLight(arena ? 0xffd9c0 : 0xfff4e6, arena ? 0.95 : 0.8, 0, 0.62, 0.6, 1);
  key.position.set(arena ? 5 : -4, 11, arena ? 3 : 7); key.target.position.set(0, 0.5, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.radius = arena ? 2 : 5; key.shadow.autoUpdate = false; W.shadow = key.shadow; sc.add(key, key.target);
  const rim = new THREE.DirectionalLight(arena ? 0xff2a14 : 0xffb9c9, arena ? 1.5 : 0.55); rim.position.set(arena ? -6 : 6, 3.5, -6); sc.add(rim);
  if (arena) { const back = new THREE.DirectionalLight(0xff6a2a, 0.55); back.position.set(7, 1.5, -3); sc.add(back); W.fire = new THREE.PointLight(0xff7a2a, 0, 9, 2); W.fire.position.set(2.6, 0.9, 2.2); sc.add(W.fire); }
  const table = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R + 0.2, 0.4, 128), new THREE.MeshStandardMaterial({ color: arena ? 0x1f0910 : 0x5a1c31, roughness: 0.95 }));
  table.position.y = -0.2; table.receiveShadow = true; sc.add(table);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R, 0.18, 16, 160), new THREE.MeshStandardMaterial({ color: arena ? 0xb9812a : 0xe8b23a, roughness: arena ? 0.42 : 0.3, metalness: arena ? 0.7 : 0.45 }));
  edge.rotation.x = Math.PI / 2; edge.position.y = 0.04; sc.add(edge);

  // etualalla kasvot kameraan, takana kaveri selällään
  W.pigs = [makePigMesh(), makePigMesh()];
  const [a, b] = W.pigs; sc.add(a.g, b.g);
  a.g.position.set(-0.1, (PIG.h + PIG.legP + 0.05) * S, 0.9); a.g.rotation.y = -1.02;
  b.g.position.set(1.9, PIG.h * S + 0.05, -2.9); b.g.rotation.set(Math.PI, 0.5, 0.06);
  if (arena) {
    for (const id of ["helmet", "mortar", "shotguns", "flamer", "spikes"]) equip(a, id);
    for (const id of ["gatling", "plates", "rockets"]) equip(b, id);
    W.pigs.forEach((p, i) => p.mats.slice(0, 2).forEach((m) => bloody(m, i ? 0.42 : 0.33)));
    for (const [x, z, s, n] of [[1.5, 1.9, 3.4, 7], [-2.3, 0.4, 2.6, 21], [2.3, -2.4, 4.4, 5], [-0.7, 3.1, 1.7, 88]]) { const m = splat(s, n); m.position.x = x; m.position.z = z; m.rotation.z = n; sc.add(m); }
  }
  // hiukkaset: pöly leijuu, kipinät nousevat
  const n = arena ? 90 : 46, pos = new Float32Array(n * 3); W.bits = Array.from({ length: n }, () => ({ x: (Math.random() - 0.5) * 13, y: Math.random() * 6, z: (Math.random() - 0.6) * 9, v: 0.4 + Math.random(), p: Math.random() * 6.28 }));
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  W.points = new THREE.Points(geo, new THREE.PointsMaterial({ map: sprite(arena ? [[0, "rgba(255,230,170,1)"], [0.3, "rgba(255,110,30,.9)"], [1, "rgba(255,40,0,0)"]] : [[0, "rgba(255,240,215,.8)"], [1, "rgba(255,210,170,0)"]]), size: arena ? 0.09 : 0.075, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  W.points.frustumCulled = false; sc.add(W.points);
  W.arena = arena; return W;
}
const worlds = [world(false), world(true)];

// ---- Sauma: suora n·p = d ruudun koordinaateissa (korkeus −1…1, leveys kuvasuhteen mukaan) ----
let W = 1, H = 1, aspect = 1, tall = false, pick = null, d = 0, dv = 0, peek = 0;
const mouse = { x: 0, y: 0, sx: 0, sy: 0 }, plane = [new THREE.Plane(), new THREE.Plane()], look = new THREE.Vector3();
const normal = () => (tall ? [0.2, -0.98] : [0.966, -0.259]);
const goal = () => (pick === null ? 0 : (pick ? -1 : 1) * (tall ? 0.42 : Math.min(0.82, aspect * 0.47)) + (peek && peek !== (pick ? 1 : -1) ? -peek * 0.1 : 0));
function resize() {
  W = innerWidth; H = innerHeight; aspect = W / H; tall = aspect < 0.9;
  R.setSize(W, H, false); cam.aspect = aspect; cam.fov = tall ? 38 : 30; cam.updateProjectionMatrix(); $("seam").setAttribute("viewBox", `0 0 ${W} ${H}`);
}
function place(t) {
  mouse.sx += (mouse.x - mouse.sx) * 0.05; mouse.sy += (mouse.y - mouse.sy) * 0.05;
  const sway = reduce ? 0 : Math.sin(t * 0.22) * 0.05, a = 0.06 + sway + mouse.sx * 0.07, dist = tall ? 11.6 : 9.6;
  cam.position.set(Math.sin(a) * dist, (tall ? 3.1 : 2.15) - mouse.sy * 0.25, Math.cos(a) * dist + 0.6);
  cam.lookAt(look.set(tall ? 0 : 0.05, tall ? 0.75 : 0.98, 0.4)); cam.updateMatrixWorld();
  const [nx, ny] = normal(), k = Math.tan((cam.fov * Math.PI) / 360);
  plane[1].normal.set(nx, ny, d * k).normalize(); plane[1].constant = 0; plane[1].applyMatrix4(cam.matrixWorld);
  plane[0].copy(plane[1]).negate();
  // viiva ruudun yli
  const px = nx * d, py = ny * d, L = 6, sx = (x) => (x / aspect + 1) * 0.5 * W, sy = (y) => (1 - y) * 0.5 * H, l = $("line");
  l.setAttribute("x1", sx(px - ny * L)); l.setAttribute("y1", sy(py + nx * L)); l.setAttribute("x2", sx(px + ny * L)); l.setAttribute("y2", sy(py - nx * L));
}

let layers = null, last = 0, n = 0;
const BEAT = 60 / TRACKS.arena.bpm, fwd = new THREE.Vector3();
function animate(w, t, dt) {
  const beat = layers ? (layers.time() / BEAT) % 2 : 1, hit = w.arena && pick === 1 ? Math.exp(-beat * 5) : 0;
  w.pigs[0].g.scale.set(S, S * (1 + Math.sin(t * 2.1) * 0.006), S);
  w.pigs[0].g.position.y = (PIG.h + PIG.legP + 0.05) * S * (1 + Math.sin(t * 2.1) * 0.004);
  w.pigs[1].g.rotation.z = 0.06 + Math.sin(t * 1.1) * 0.02;
  if (w.arena) { w.fire.intensity = 0.5 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.1 + hit * 1.1; spinAll(w.sc, dt * 0.35); }
  const p = w.points.geometry.attributes.position;
  w.bits.forEach((b, i) => {
    b.y += dt * (w.arena ? b.v * 0.9 : b.v * 0.05); if (b.y > 6) b.y = 0;
    p.setXYZ(i, b.x + Math.sin(t * (w.arena ? 1.3 : 0.25) + b.p) * 0.3, b.y, b.z);
  });
  p.needsUpdate = true;
  fwd.set(0, 0, -1).applyQuaternion(cam.quaternion); w.back.position.copy(cam.position).addScaledVector(fwd, 60); w.back.quaternion.copy(cam.quaternion);
  const h = 2 * 60 * Math.tan((cam.fov * Math.PI) / 360); w.back.scale.set(h * aspect * 1.02, h * 1.02, 1);
}
function frame(ms) {
  requestAnimationFrame(frame);
  if (n++ % 6 === 0) worlds.forEach((w) => { w.shadow.needsUpdate = true; }); // possut tuskin liikkuvat: varjot riittää päivittää harvoin
  const t = ms / 1000, dt = Math.min(0.05, t - last || 0); last = t;
  const g = goal(); if (reduce) d = g; else { dv += ((g - d) * 90 - dv * 15) * dt; d += dv * dt; }
  place(t); R.clear();
  worlds.forEach((w, i) => { animate(w, t, dt); R.clippingPlanes = [plane[i]]; R.render(w.sc, cam); });
}
addEventListener("resize", resize); resize();

// ---- Valinta ----
function choose(i, first) {
  if (pick === i) return;
  pick = i; peek = 0;
  $("mVanilla").classList.toggle("on", !i); $("mArena").classList.toggle("on", !!i);
  $("pVanilla").setAttribute("aria-pressed", !i); $("pArena").setAttribute("aria-pressed", !!i);
  if (!first) { layers?.to(i, BEAT / 2); sound.hit("rim", i ? 0.9 : 0.35); if (i) sound.hit("table", 1); else sound.cue("points", 10); }
  try { localStorage.setItem("possupeli.mode", i ? "arena" : "vanilla"); } catch { /* yksityinen tila */ }
}
$("pVanilla").onclick = () => choose(0); $("pArena").onclick = () => choose(1);
const focusPlay = () => $(pick ? "goArena" : "goVanilla").focus({ preventScroll: true });
const side = (e) => { const [nx, ny] = normal(); return nx * ((e.clientX / W) * 2 - 1) * aspect + ny * (1 - (e.clientY / H) * 2) > d ? 1 : 0; };
$("c").addEventListener("click", (e) => { if (pick !== null) choose(side(e)); });
addEventListener("pointermove", (e) => {
  mouse.x = (e.clientX / W) * 2 - 1; mouse.y = 1 - (e.clientY / H) * 2;
  if (e.pointerType === "mouse" && pick !== null) { peek = side(e) ? 1 : -1; $("c").style.cursor = side(e) === pick ? "" : "pointer"; }
});
addEventListener("keydown", (e) => {
  if (pick === null || $("rules").open) return;
  if (["ArrowLeft", "ArrowUp"].includes(e.key)) choose(0); else if (["ArrowRight", "ArrowDown"].includes(e.key)) choose(1);
  else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) play(pick ? "arena" : "vanilla"); else return;
  e.preventDefault(); if (e.key !== "Enter") focusPlay();
});

// ---- Peliin ----
const saved = load(), on = saved && saved.phase !== "over";
if (on) { $("goArena").textContent = "Jatka"; $("fresh").hidden = false; $("wArena").textContent = `Kierros ${saved.round}. Sydämet ${saved.hearts.me}–${saved.hearts.ai}.`; }
function play(what) {
  sound.fadeMusic(0.4); $("veil").classList.remove("off");
  if (what !== "vanilla") { if (what === "new" || !on) newRun(); setPlaying(); }
  setTimeout(() => { location.href = what === "vanilla" ? "../src/index.html" : "possusota.html"; }, reduce ? 0 : 420);
}
document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => play(b.dataset.go)));
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });

const mute = () => { $("muteBtn").setAttribute("aria-pressed", sound.prefs.muted); $("muteBtn").setAttribute("aria-label", sound.prefs.muted ? "Palauta äänet" : "Mykistä"); };
sound.onChange(mute); mute(); $("muteBtn").onclick = () => { sound.unlock(); sound.set("muted", !sound.prefs.muted); };
$("rulesBtn").onclick = () => {
  $("rulesLead").textContent = pick ? "Kaksi vuoroa kumpikin, sitten kauppaan ja taisteluun. Pankkiin viedyt pisteet ovat kolikoita. Kolme sydäntä, viimeinen pystyssä voittaa."
    : "Heitä possuja ja kerää vuoron pisteitä. Pankkiuta ennen kuin onni kääntyy. Ensimmäinen sataan voittaa.";
  $("rules").showModal();
};
$("rules").addEventListener("click", (e) => { if (e.target === $("rules") || e.target.closest("[data-close]")) $("rules").close(); });

// ---- Lataus: latauspalkki täyttyy, kun musiikki valmistuu. Aloita on se ele, jonka jälkeen selain sallii äänen. ----
const start = $("start"), bar = (p) => start.style.setProperty("--p", p); let music = null;
sound.claimMusic();
requestAnimationFrame((t) => { frame(t); requestAnimationFrame(() => $("veil").classList.add("off")); });
bar(0.15);
const tracks = (async () => { const a = await loadTrack("vanilla"); bar(0.5); const b = await loadTrack("arena"); return [a, b]; })().catch(() => null);
tracks.then((x) => { music = x; bar(1); setTimeout(() => { start.disabled = false; start.classList.add("ready"); start.removeAttribute("aria-label"); start.focus({ preventScroll: true }); }, 250); });
start.onclick = () => {
  let i = 0; try { i = localStorage.getItem("possupeli.mode") === "arena" ? 1 : 0; } catch { /* yksityinen tila */ }
  sound.start(); if (music) layers = sound.playLayers(music, 0.7, i);
  ui.classList.add("menu"); choose(i, true); focusPlay();
};
