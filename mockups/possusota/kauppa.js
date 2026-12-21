// Kauppa: rahakierroksen kolikoilla varustetaan kaksi possua. Samalla Claude varustaa omansa.
import * as THREE from "../../src/vendor/three.module.js";
import { makePigMesh } from "../../src/js/pig-model.js";
import { PIG, S } from "../../src/js/physics.js";
import { GEAR, makeGear, ghostOf, inner, spinAll, SPRING_H } from "./gear.js";
import { enter, save, go, reveal, buy as buyFor, rollOffers, replaces, refund, claudeShops, whoStarts, drawHearts, startSound, sound, isWeapon, WEAPON_SLOTS, pigHp, HELMET_HP } from "./run.js";

const $ = (s) => document.querySelector(s);
const COIN = '<svg class="coin" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="#f2b84b"/><circle cx="13" cy="13" r="8" fill="none" stroke="#2a0f17" stroke-opacity=".3" stroke-width="2"/></svg>';
const BURST = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0l1.8 5.2L15 3.6l-3.4 4.2L16 10l-5.4.4L11 16 8 11.6 5 16l.4-5.6L0 10l4.4-2.2L1 3.6l5.2 1.6z" fill="currentColor"/></svg>';

// ---- Tila: keskeneräinen peli. Possun varusteet ovat lista tunnuksia. ----
const run = enter("shop") || { round: 1, hearts: { me: 3, ai: 3 }, coins: { me: 0, ai: 0 }, pigs: { me: [{ gear: [] }, { gear: [] }], ai: [] }, offers: [], reroll: 1 };
const team = run.pigs.me;
if (!run.offers) { run.offers = rollOffers(team); if (run.phase) save(run); }
let sel = 0;
const gunAt = (i, slot) => team[i].gear.find((id) => isWeapon(id) && GEAR[id].slot === slot);
const augsOf = (i) => team[i].gear.filter((id) => !isWeapon(id));
const TOUCH = matchMedia("(hover: none)");
// Paikan kohta possun mallikoordinaateissa (nimilappu possun viereen)
const ANCHOR = {
  mortar: [0.05, 1.55, 0], broadside: [0.42, 0.3, 1.05], rockets: [0, -1.25, 0.5], gatling: [-1.95, 0, 0],
  rifle: [0.6, 1.5, 0], shotguns: [-0.18, 0.3, 1.15], mines: [0, -1.3, 0.5], tesla: [-2.0, 0.1, 0], flamer: [2.35, -0.5, 0], harpoon: [2.3, 1.0, 0],
  helmet: [1.3, 0.95, 0], springs: [0.7, -1.4, 0.6], belt: [-0.42, -0.6, 0.9], plates: [-0.3, 0.2, 1.05], spikes: [0.5, 1.15, 0],
  gyro: [-0.45, 1.6, 0], periscope: [1.2, 1.6, 0.2], fins: [-1.7, 0.6, 0], deadman: [-0.55, -0.1, 1.15], smoke: [0.6, 1.15, 0.75],
};

// ---- Pääkuva: possu jalustalla ----
const R = new THREE.WebGLRenderer({ canvas: $("#main"), antialias: true, alpha: true });
R.setPixelRatio(Math.min(devicePixelRatio, 2));
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xffe9ef, 0x2a0b18, 0.5));
const key = new THREE.SpotLight(0xfff1e0, 0.95, 0, 0.36, 0.7, 1);
key.position.set(1.5, 10, 4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004;
scene.add(key);
const rim = new THREE.DirectionalLight(0xff8fb0, 0.7); rim.position.set(-5, 3, -6); scene.add(rim);
const fill = new THREE.DirectionalLight(0xbcd6ff, 0.22); fill.position.set(6, 2, 5); scene.add(fill);

const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.38, 0.22, 96), new THREE.MeshStandardMaterial({ color: 0x1f0d15, roughness: 0.85 }));
plinth.position.y = -0.11; plinth.receiveShadow = true; scene.add(plinth);
const ring = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.04, 10, 128), new THREE.MeshStandardMaterial({ color: 0xe8b23a, roughness: 0.3, metalness: 0.6 }));
ring.rotation.x = Math.PI / 2; scene.add(ring);

const turn = new THREE.Group(); scene.add(turn);
const pigs = [makePigMesh(), makePigMesh()];
pigs.forEach((p, i) => { p.g.visible = i === 0; turn.add(p.g); });
const mounted = [{}, {}];   // possu → { gearId: group }
let ghost = null;

function standHeight(i) {
  return (PIG.h + PIG.legP + 0.05 + (team[i].gear.includes("springs") ? SPRING_H + 0.04 : 0)) * S;
}
function mount(i, id, pop) {
  const g = makeGear(id);
  inner(pigs[i]).add(g);
  mounted[i][id] = g;
  if (pop) { g.scale.setScalar(0.01); g.userData.pop = 0; }
}
function unmount(i, id) { const g = mounted[i][id]; if (g) { g.parent.remove(g); delete mounted[i][id]; } }
team.forEach((p, i) => p.gear.forEach((id) => mount(i, id)));

function frame() {
  const w = innerWidth, h = innerHeight;
  R.setSize(w, h, false);
  cam.aspect = w / h;
  // possu mahtuu leveyteen myös pystyssä ja nousee hyllyn yläpuolelle
  const tall = w <= 820, k = tall ? Math.max(1, 1.02 / cam.aspect) : 1;
  cam.position.set(0, 2.5 * k, 12.2 * k);
  cam.lookAt(0, 0.55, 0);
  cam.setViewOffset(w, h, 0, h * (tall ? 0.045 : 0.13), w, h);
  cam.updateProjectionMatrix();
  T.setSize(w, h, false);
}

// ---- Pienoiskuvat korteissa ja paikoissa (yksi kangas, leikatut näkymät) ----
const T = new THREE.WebGLRenderer({ canvas: $("#thumbs"), antialias: true, alpha: true });
T.setPixelRatio(Math.min(devicePixelRatio, 2));
T.setScissorTest(true);
const views = new Map(); // el → view
function makeView(el, id, spin = 0.6) {
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xfff0f3, 0x2a0b18, 0.8));
  const d = new THREE.DirectionalLight(0xffffff, 0.9); d.position.set(3, 5, 4); sc.add(d);
  const r = new THREE.DirectionalLight(0xff8fb0, 0.5); r.position.set(-4, 2, -4); sc.add(r);
  const g = makeGear(id);
  g.children.filter((o) => o.name === "strap").forEach((o) => g.remove(o));
  g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3());
  const rad = box.getBoundingSphere(new THREE.Sphere()).radius;
  g.position.sub(c);
  const pivot = new THREE.Group(); pivot.add(g); pivot.rotation.set(0.35, -0.7, 0); sc.add(pivot);
  const c2 = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  const dist = rad / Math.sin((15 * Math.PI) / 180) * 1.02;
  c2.position.set(0, dist * 0.18, dist); c2.lookAt(0, 0, 0);
  views.set(el, { el, sc, cam: c2, pivot, spin, hover: false });
}

// Possun muotokuva: kopio jalustan possusta varusteineen, kolmen neljäsosan kulmasta
function makePigView(el, i) {
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xfff0f3, 0x2a0b18, 0.75));
  const d = new THREE.DirectionalLight(0xffffff, 0.85); d.position.set(3, 5, 5); sc.add(d);
  const r = new THREE.DirectionalLight(0xff8fb0, 0.6); r.position.set(-4, 2, -4); sc.add(r);
  const c = pigs[i].g.clone(true);
  c.traverse((o) => { if (o.userData.pop !== undefined) o.scale.setScalar(1); });
  c.children[0].children.filter((o) => o.name === "ghost").forEach((o) => o.parent.remove(o));
  c.visible = true; c.position.set(0, 0, 0); c.rotation.set(0, 0, 0);
  const pivot = new THREE.Group(); pivot.add(c); pivot.rotation.set(0.12, -0.75, 0); sc.add(pivot);
  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(c), ctr = box.getCenter(new THREE.Vector3());
  c.position.sub(ctr.applyMatrix4(new THREE.Matrix4().copy(pivot.matrixWorld).invert()));
  const rad = box.getBoundingSphere(new THREE.Sphere()).radius;
  const cam2 = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  const dist = (rad / Math.sin((15 * Math.PI) / 180)) * 0.64;
  cam2.position.set(0, dist * 0.12, dist); cam2.lookAt(0, -rad * 0.05, 0);
  views.set(el, { el, sc, cam: cam2, pivot, spin: 0, hover: false });
}
function renderSquad() {
  document.querySelectorAll(".pig-card").forEach((card, i) => {
    const as = augsOf(i);
    card.setAttribute("aria-pressed", i === sel);
    card.querySelector(".pc-hp b").textContent = pigHp(run.round, team[i].gear) + (as.includes("helmet") ? HELMET_HP : 0);
    card.querySelector(".pc-pips").innerHTML = WEAPON_SLOTS.map((sl) => `<i class="${gunAt(i, sl) ? "w" : ""}"></i>`).join("") + '<i class="gap"></i>' + [0, 1].map((k) => `<i class="${as[k] ? "a" : ""}"></i>`).join("");
    const el = card.querySelector(".portrait");
    views.delete(el); makePigView(el, i);
  });
}
function selectPig(i) {
  if (i === sel) return;
  clearPreview();
  sel = i;
  pigs.forEach((p, k) => (p.g.visible = k === i));
  pigs[i].g.position.y = standHeight(i) + 2.4; pigs[i].g.userData.vy = 0;
  renderSlots(); renderShelf(); renderStats(); renderSquad();
}

// ---- Käyttöliittymä ----
function tilesHTML() {
  const as = augsOf(sel);
  const w = WEAPON_SLOTS.map((s) => [s, gunAt(sel, s)]).map(([s, id]) => `<div class="slot${id ? " full" : ""}" data-gid="${id || ""}"><div class="well"></div><span class="caps">${s}</span></div>`);
  const a = [0, 1].map((k) => `<div class="slot aug${as[k] ? " full" : ""}" data-gid="${as[k] || ""}"><div class="well"></div><span class="caps">Lisä</span></div>`);
  return w.join("") + '<div class="sep" style="grid-column: 1 / -1"></div>' + a.join("");
}
function renderSlots() {
  for (const el of [...views.keys()]) if (el.closest("#slots")) views.delete(el);
  $("#slots").innerHTML = tilesHTML();
  $("#slots").querySelectorAll(".slot").forEach((s) => {
    const id = s.dataset.gid;
    if (id) makeView(s.querySelector(".well"), id, 0.4);
    s.addEventListener("pointerenter", () => id && showTag(id));
    s.addEventListener("pointerleave", hideTag);
  });
}
function renderShelf() {
  for (const el of [...views.keys()]) if (el.closest("#shelf")) views.delete(el);
  const shelf = $("#shelf");
  shelf.innerHTML = run.offers.map((id, k) => {
    if (!id) return `<button class="card sold" disabled aria-label="Myyty"></button>`;
    const it = GEAR[id], aug = it.kind === "lisä";
    const sub = aug ? it.perk : it.slot;
    const stat = aug ? `<span class="caps">Lisäosa</span>` : `<span class="stat">${BURST}${it.dmg}</span>`;
    return `<button class="card${aug ? " aug" : ""}${run.coins.me < priceOf(id) ? " poor" : ""}" data-k="${k}" aria-label="${it.name}, ${it.price} kolikkoa">
      <div class="view"></div>
      <div class="body"><span class="nm">${it.name}</span><span class="caps">${sub}</span>
      <div class="row">${stat}<span class="price">${COIN}${it.price}</span></div></div></button>`;
  }).join("");
  shelf.querySelectorAll(".card[data-k]").forEach((c) => {
    const id = run.offers[+c.dataset.k];
    makeView(c.querySelector(".view"), id);
    const v = views.get(c.querySelector(".view"));
    c.addEventListener("pointerenter", (e) => { if (e.pointerType === "touch") return; v.hover = true; preview(id); });
    c.addEventListener("pointerleave", (e) => { if (e.pointerType === "touch") return; v.hover = false; clearPreview(); });
    c.addEventListener("focus", () => { if (c.matches(":focus-visible")) preview(id); });
    c.addEventListener("blur", () => { if (!c.classList.contains("armed")) clearPreview(); });
    // kosketuksella ensimmäinen painallus sovittaa, toinen ostaa
    c.addEventListener("click", (e) => {
      if ((e.pointerType === "touch" || (!e.pointerType && TOUCH.matches)) && !c.classList.contains("armed")) {
        shelf.querySelectorAll(".armed").forEach((o) => o.classList.remove("armed"));
        preview(id); c.classList.add("armed"); return;
      }
      buy(+c.dataset.k);
    });
  });
}

// Kortin esikatselu possun päällä
function slotOf(id) { const it = GEAR[id]; return it.kind === "ase" ? it.slot : null; }
function preview(id) {
  clearPreview();
  const i = sel, slot = slotOf(id), old = replaces(team[i], id);
  if (old && !team[i].gear.includes(id)) mounted[i][old].visible = false;
  if (!mounted[i][id]) { ghost = ghostOf(makeGear(id)); ghost.name = "ghost"; inner(pigs[i]).add(ghost); }
  showTag(id, team[i].gear.includes(id) ? null : old);
  if (slot) document.querySelectorAll("#slots .slot").forEach((s, k) => s.classList.toggle("hot", WEAPON_SLOTS[k] === slot));
}
function clearPreview() {
  if (ghost) { ghost.parent.remove(ghost); ghost = null; }
  document.querySelectorAll("#shelf .armed").forEach((c) => c.classList.remove("armed"));
  Object.values(mounted[sel]).forEach((g) => (g.visible = true));
  document.querySelectorAll("#slots .slot.hot").forEach((s) => s.classList.remove("hot"));
  hideTag();
}
let tagId = null;
// old = varuste, jonka ostos syrjäyttää: siitä saa puolet takaisin
function showTag(id, old = null) {
  const it = GEAR[id], t = $("#tag");
  t.className = "tag" + (it.kind === "lisä" ? " aug" : "");
  t.innerHTML = it.kind === "ase" ? `${it.slot} <i>· kantama ${String(it.range).replace(".", ",")} · ${it.arc}</i>` : `${it.name} <i>· ${it.perk}</i>`;
  if (old) t.innerHTML += ` <s>${GEAR[old].name}</s> <i>+${refund(old)}</i>`;
  t.hidden = false; tagId = id;
}
function hideTag() { $("#tag").hidden = true; tagId = null; }

// Mitkä aseet laukeavat missäkin otteessa. Otteen valitset itse taistelussa.
const GRIP = [["Jalat", 2], ["Kylki", 0], ["Selkä", 1]];
function renderStats() {
  const guns = WEAPON_SLOTS.map((s) => gunAt(sel, s)).filter(Boolean);
  $("#weapons").innerHTML = guns.length ? `<div class="grid"><span></span>${GRIP.map(([n]) => `<span class="caps">${n}</span>`).join("")}` + guns.map((id) => {
    const it = GEAR[id];
    return `<span class="wn">${it.name}</span>` + GRIP.map(([n, k]) => `<i class="${it.free[k] ? "yes" : "no"}" role="img" aria-label="${n}: ${it.free[k] ? "ampuu" : "ei ammu"}"></i>`).join("");
  }).join("") + "</div>" : `<span class="caps">Ei aseita</span>`;
}

// Hinta valitulle possulle: vaihdossa vanhasta saa puolet takaisin
const priceOf = (id) => GEAR[id].price - (replaces(team[sel], id) ? refund(replaces(team[sel], id)) : 0);
function setCoins(bump) {
  $("#coinVal").textContent = run.coins.me;
  const c = $("#coins"); c.classList.remove("bump"); void c.offsetWidth; if (bump) c.classList.add("bump");
}
// Palkka kilahtaa kukkaroon kerran, kun kauppaan tullaan
function payday() {
  const n = run.pay?.me; if (!n) return;
  run.pay = null; save(run);
  const el = $("#pay"), val = $("#coinVal"), to = run.coins.me;
  el.innerHTML = `Palkka <b>+${n}</b>`; el.hidden = false; el.addEventListener("animationend", () => (el.hidden = true));
  if (reduce.matches) return;
  val.textContent = to - n;
  setTimeout(() => { if (run.coins.me === to) { setCoins(true); sound.cue("pot"); } }, 700);
}
function deny() { const c = $("#coins"); c.classList.remove("deny"); void c.offsetWidth; c.classList.add("deny"); }

function buy(k) {
  const id = run.offers[k]; if (!id) return;
  const i = sel, done = buyFor(run, "me", i, id);
  if (!done) return deny();
  if (done.old) unmount(i, done.old);
  clearPreview();
  mount(i, id, true);
  run.offers[k] = null; save(run);
  sound.cue("pot"); setCoins(true);
  renderShelf(); renderSlots(); renderStats();
  setTimeout(renderSquad, 450);
}

const renderReroll = () => { $("#rerollVal").textContent = run.reroll; };
$("#reroll").addEventListener("click", () => {
  if (run.coins.me < run.reroll) return deny();
  run.coins.me -= run.reroll++; run.offers = rollOffers(team); save(run);
  sound.cue("reroll"); setCoins(true); renderReroll(); clearPreview();
  renderShelf();
});
$("#fight").addEventListener("click", (e) => {
  e.currentTarget.disabled = true;
  claudeShops(run); run.offers = null; run.starter = whoStarts(run);
  go(run, "fight");
});
document.querySelectorAll(".pig-card").forEach((b) => b.addEventListener("click", () => selectPig(+b.dataset.pig)));
addEventListener("keydown", (e) => { if (e.key === "1" || e.key === "2") selectPig(+e.key - 1); });

// Pyöritys vetämällä
let drag = null, yawVel = 0.25;
$("#main").addEventListener("pointerdown", (e) => { drag = { x: e.clientX }; $("#main").setPointerCapture(e.pointerId); });
$("#main").addEventListener("pointermove", (e) => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; turn.rotation.y += dx * 0.01; yawVel = dx * 0.6; });
$("#main").addEventListener("pointerup", () => { drag = null; });

// ---- Silmukka ----
const v3 = new THREE.Vector3();
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
let last = performance.now();
function loop(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (!drag && !reduce.matches) {
    yawVel += (0.25 - yawVel) * Math.min(1, dt * 2);
    turn.rotation.y += yawVel * dt;
  }
  const i = sel;
  const pg = pigs[i].g, rest = standHeight(i);
  if (pg.userData.vy !== undefined) { // pudotus jalustalle pienellä pompulla
    pg.userData.vy -= 30 * dt; pg.position.y += pg.userData.vy * dt;
    if (pg.position.y <= rest) { pg.position.y = rest; pg.userData.vy *= -0.3; if (Math.abs(pg.userData.vy) < 1.5) delete pg.userData.vy; }
  } else pg.position.y += (rest - pg.position.y) * Math.min(1, dt * 10);
  for (const g of Object.values(mounted[i])) {
    if (g.userData.pop === undefined) continue;
    g.userData.pop = Math.min(1, g.userData.pop + dt * 3);
    const p = g.userData.pop, s = 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2; // easeOutBack
    g.scale.setScalar(Math.max(0.01, s));
    if (p >= 1) delete g.userData.pop;
  }
  if (ghost) ghost.traverse((o) => { if (o.isMesh) o.material.opacity = 0.35 + 0.2 * Math.sin(t / 160); });
  spinAll(scene, dt);
  R.render(scene, cam);

  if (tagId) {
    v3.set(...ANCHOR[tagId]); inner(pigs[i]).localToWorld(v3); v3.project(cam);
    const t2 = $("#tag");
    t2.style.left = ((v3.x + 1) / 2) * innerWidth + "px";
    t2.style.top = ((1 - v3.y) / 2) * innerHeight + "px";
  }

  // pienoiskuvat
  const H = innerHeight;
  T.setScissor(0, 0, innerWidth, H); T.setViewport(0, 0, innerWidth, H); T.clear();
  for (const v of views.values()) {
    const r = v.el.getBoundingClientRect();
    if (!r.width || !v.el.isConnected) continue;
    v.pivot.rotation.y += dt * (v.hover ? 2.4 : v.spin) * (reduce.matches ? 0 : 1);
    spinAll(v.sc, dt);
    v.cam.aspect = r.width / r.height; v.cam.updateProjectionMatrix();
    T.setScissor(r.left, H - r.bottom, r.width, r.height);
    T.setViewport(r.left, H - r.bottom, r.width, r.height);
    T.render(v.sc, v.cam);
  }
  requestAnimationFrame(loop);
}
T.autoClear = true;
addEventListener("resize", frame);
frame();
$("#roundNo").textContent = run.round;
drawHearts($("#hMe"), run.hearts.me); drawHearts($("#hAi"), run.hearts.ai);
setCoins(false); payday(); renderReroll(); renderSlots(); renderShelf(); renderStats(); renderSquad();
if (run.phase) { startSound(); sound.setTurn(false, true); reveal(); }
requestAnimationFrame(loop);
