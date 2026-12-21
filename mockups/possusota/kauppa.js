// Kauppa: rahakierroksen kolikoilla varustetaan kaksi possua. Samalla Claude varustaa omansa.
import * as THREE from "../../src/vendor/three.module.js";
import { makePigMesh } from "../../src/js/pig-model.js";
import { PIG, S } from "../../src/js/physics.js";
import { GEAR, makeGear, ghostOf, inner, spinAll, SPRING_H } from "./gear.js";
import { enter, save, go, reveal, buy as buyFor, rollOffers, refund, claudeShops, drawHearts, startSound, sound, isWeapon, WEAPON_SLOTS, pigHp, HELMET_HP } from "./run.js";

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
const SWAP = '<svg class="swap" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/></svg>';
const CHECK = '<svg class="swap" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4.5 4.5L19 7"/></svg>';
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
  cam.setViewOffset(w, h, 0, h * (tall ? 0.045 : 0.09), w, h);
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
  if (id === "springs") {                                  // yksi jousi riittää kuvaksi, ja tumma teräs vaalenee
    g.children.slice(2).forEach((o) => g.remove(o));
    g.children[0].material = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.35, metalness: 0.2 });
  }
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
  drop();
  sel = i;
  pigs.forEach((p, k) => (p.g.visible = k === i));
  pigs[i].g.position.y = standHeight(i) + 2.4; pigs[i].g.userData.vy = 0;
  paint(true); renderShelf(); renderSquad();
}

// ---- Varustuspaikat ----
// Viisi asepaikkaa ja kaksi lisäosapaikkaa. Rivit pysyvät, sisältö vaihtuu: esikatselu näkyy samassa paikassa, johon osto päätyy.
const AUG0 = WEAPON_SLOTS.length, SLOTS = [...WEAPON_SLOTS, "Lisäosa", "Lisäosa"];
const inSlot = (k) => (k < AUG0 ? gunAt(sel, WEAPON_SLOTS[k]) : augsOf(sel)[k - AUG0]) || null;
// Mihin paikkoihin tavara kelpaa: aseella on yksi, lisäosalla vapaa tai molemmat täydet, joista pelaaja valitsee
function slotsFor(id) {
  if (team[sel].gear.includes(id)) return [];
  if (isWeapon(id)) return [WEAPON_SLOTS.indexOf(GEAR[id].slot)];
  const n = augsOf(sel).length; return n < 2 ? [AUG0 + n] : [AUG0, AUG0 + 1];
}
const costAt = (id, k) => GEAR[id].price - (inSlot(k) ? refund(inSlot(k)) : 0);
let pv = null;       // esikatselu: { id, slots, at } — at null, kun paikka on vielä valitsematta
let held = null;     // kortti, joka odottaa paikan valintaa tai (kosketuksella) toista painallusta
const rows = SLOTS.map((name, k) => {
  const el = document.createElement("button");
  el.type = "button"; el.tabIndex = -1;
  el.innerHTML = `<span class="well"></span><span class="lbl"><span class="caps"></span><b></b></span><span class="back"></span>`;
  if (k === AUG0) { const d = document.createElement("div"); d.className = "sep"; $("#slots").append(d); }
  $("#slots").append(el);
  const r = { el, well: el.children[0], caps: el.querySelector(".caps"), nm: el.querySelector("b"), back: el.children[2], shown: null, wait: false };
  el.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "touch") return;
    if (held && pv?.slots.includes(k)) preview(held.id, k); else if (!pv && inSlot(k)) showTag(inSlot(k), k);
  });
  el.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "touch") return;
    if (held) preview(held.id); else if (!pv) hideTag();
  });
  el.addEventListener("click", () => { if (held && pv?.slots.includes(k)) buy(held.k, k); });
  return r;
});
function paint(fresh) {
  rows.forEach((r, k) => {
    const cur = inSlot(k), hit = pv?.at === k, pick = !!pv && pv.slots.length > 1 && !hit && pv.slots.includes(k);
    const show = r.wait ? null : hit ? pv.id : cur;
    if (r.shown !== show || fresh) { views.delete(r.well); if (show) makeView(r.well, show, 0.4); r.shown = show; }
    r.el.className = `slot${k >= AUG0 ? " aug" : ""}${show ? " full" : ""}${hit ? " hot" : ""}${pick ? " pick" : ""}`;
    r.el.tabIndex = held && pv?.slots.includes(k) ? 0 : -1;
    r.caps.innerHTML = hit && cur ? `<s>${GEAR[cur].name}</s>` : SLOTS[k];
    r.nm.textContent = show ? GEAR[show].name : "";
    r.back.innerHTML = (hit || pick) && cur ? `${pick ? SWAP : ""}+${refund(cur)}${COIN}` : "";
    r.el.setAttribute("aria-label", `${SLOTS[k]}: ${cur ? GEAR[cur].name : "tyhjä"}`);
  });
  renderStats();
}

// ---- Hylly ----
function priceHTML(id) {
  const to = slotsFor(id), full = GEAR[id].price;
  if (!to.length) return `<span class="price own">${CHECK}</span>`;
  if (!inSlot(to[0])) return `<span class="price">${COIN}${full}</span>`;
  if (to.length > 1) return `<span class="price">${COIN}${full}</span>`;
  return `<span class="price"><s>${full}</s>${COIN}${costAt(id, to[0])}</span>`;
}
const cheapest = (id) => Math.min(...slotsFor(id).map((k) => costAt(id, k)));
function renderShelf() {
  for (const el of [...views.keys()]) if (el.closest("#shelf")) views.delete(el);
  const shelf = $("#shelf");
  shelf.innerHTML = run.offers.map((id, k) => {
    if (!id) return `<button class="card sold" disabled aria-label="Myyty"></button>`;
    const it = GEAR[id], aug = it.kind === "lisä", owned = !slotsFor(id).length;
    const stat = aug ? `<span class="caps">Lisäosa</span>` : `<span class="stat">${BURST}${it.dmg}</span>`;
    return `<button class="card${aug ? " aug" : ""}${owned ? " owned" : run.coins.me < cheapest(id) ? " poor" : ""}" data-k="${k}" aria-label="${it.name}, ${it.price} kolikkoa">
      <div class="view">${!owned && inSlot(slotsFor(id)[0]) ? SWAP : ""}</div>
      <div class="body"><span class="nm">${it.name}</span><span class="caps">${aug ? it.perk : it.slot}</span>
      <div class="row">${stat}${priceHTML(id)}</div></div></button>`;
  }).join("");
  shelf.querySelectorAll(".card[data-k]").forEach((c) => {
    const k = +c.dataset.k, id = run.offers[k];
    makeView(c.querySelector(".view"), id);
    const v = views.get(c.querySelector(".view"));
    c.addEventListener("pointerenter", (e) => { if (e.pointerType === "touch") return; v.hover = true; if (!held) preview(id); });
    c.addEventListener("pointerleave", (e) => { if (e.pointerType === "touch") return; v.hover = false; if (!held) clearPreview(); });
    c.addEventListener("focus", () => { if (!held && c.matches(":focus-visible")) preview(id); });
    c.addEventListener("blur", () => { if (!held) clearPreview(); });
    c.addEventListener("click", (e) => {
      e.stopPropagation();
      const to = slotsFor(id), touch = e.pointerType === "touch" || (!e.pointerType && TOUCH.matches), again = held?.k === k;
      if (!to.length) return;
      if (to.length > 1) {                                  // paikat täynnä: kortti käteen, sitten valitaan syrjäytettävä
        if (again) { drop(); if (!touch) preview(id); return; }
        if (run.coins.me < cheapest(id)) return deny();
        return hold(k, id, c);
      }
      if (touch && !again) return hold(k, id, c);           // kosketuksella ensimmäinen painallus sovittaa, toinen ostaa
      buy(k, to[0]);
    });
  });
}
function hold(k, id, card) {
  drop(); held = { k, id }; card.classList.add("armed"); document.body.classList.toggle("choosing", slotsFor(id).length > 1); preview(id);
}
function drop() {
  held = null; document.body.classList.remove("choosing"); document.querySelectorAll("#shelf .armed").forEach((c) => c.classList.remove("armed")); clearPreview();
}
addEventListener("click", (e) => { if (held && !e.target.closest(".slot, .card")) drop(); });
addEventListener("keydown", (e) => { if (e.key === "Escape") { document.activeElement?.blur(); drop(); } });

// Esikatselu: tavara paikassaan listassa ja possun päällä
function preview(id, at = null) {
  clearPreview();
  const slots = slotsFor(id); if (!slots.length) return showTag(id);
  if (at === null && slots.length === 1) at = slots[0];
  pv = { id, slots, at };
  const old = at === null ? null : inSlot(at);
  if (old) mounted[sel][old].visible = false;
  ghost = ghostOf(makeGear(id)); ghost.name = "ghost"; inner(pigs[sel]).add(ghost);
  showTag(id, at); paint();
}
function clearPreview() {
  if (ghost) { ghost.parent.remove(ghost); ghost = null; }
  Object.values(mounted[sel]).forEach((g) => (g.visible = true));
  hideTag(); if (pv) { pv = null; paint(); }
}
// Lappu varusteen kohdalla possussa; viiva yhdistää sen paikkaan listassa
let tagId = null, tagRow = null;
function showTag(id, k = null) {
  const it = GEAR[id], t = $("#tag");
  t.className = "tag" + (it.kind === "lisä" ? " aug" : "");
  t.innerHTML = it.kind === "ase" ? `${it.name} <i>· kantama ${String(it.range).replace(".", ",")}</i>` : `${it.name} <i>· ${it.perk}</i>`;
  t.hidden = false; tagId = id; tagRow = k;
  $("#lead").setAttribute("class", it.kind === "lisä" ? "aug" : "");
}
function hideTag() { $("#tag").hidden = true; tagId = tagRow = null; $("#lead").style.display = "none"; }

// Aseet: vahinko ja asennot, joissa ne ampuvat. Esikatselussa uusi ja syrjäytyvä ase allekkain.
const POSES = [["Jaloillaan", 2, 0], ["Kyljellään", 0, 90], ["Selällään", 1, 180]];
const poseIcon = (deg) => `<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(${deg} 12 11)"><path d="M7.5 6.5L6 2.5l4 2zM16.5 6.5L18 2.5l-4 2z"/><circle cx="12" cy="10" r="6"/><rect x="7.4" y="14" width="3" height="5" rx="1"/><rect x="13.6" y="14" width="3" height="5" rx="1"/></g><path class="gr" d="M3 22h18"/></svg>`;
function renderStats() {
  const list = WEAPON_SLOTS.flatMap((s, k) => { const cur = gunAt(sel, s), hit = pv?.at === k; return [cur && [cur, hit ? "gone" : ""], hit && [pv.id, "new"]].filter(Boolean); });
  $("#weapons").innerHTML = list.length ? `<div class="grid"><span></span><span class="hd">${BURST}</span>${POSES.map(([n, , d]) => `<span class="hd" role="img" aria-label="${n}">${poseIcon(d)}</span>`).join("")}` + list.map(([id, cls]) => {
    const it = GEAR[id];
    return `<span class="wn ${cls}">${it.name}</span><span class="dn ${cls}">${it.dmg}</span>` + POSES.map(([n, k]) => `<i class="${it.free[k] ? "yes" : "no"} ${cls}" role="img" aria-label="${n}: ${it.free[k] ? "ampuu" : "ei ammu"}"></i>`).join("");
  }).join("") + "</div>" : `<span class="caps">Ei aseita</span>`;
}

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

// Tavara lentää kortista paikkaansa, ja syrjäytetty kukkaroon
function fly(id, from, to, done) {
  if (reduce.matches) return done();
  const el = document.createElement("div"); el.className = "fly"; document.body.append(el); makeView(el, id, 3);
  const box = (r) => ({ left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  el.animate([box(from), box(to)], { duration: 380, easing: "cubic-bezier(.5,0,.2,1)", fill: "both" }).onfinish = () => { views.delete(el); el.remove(); done(); };
}
function buy(k, at) {
  const id = run.offers[k]; if (!id) return;
  const i = sel, old = inSlot(at), r = rows[at];
  if (run.coins.me < costAt(id, at) || !buyFor(run, "me", i, id, old)) return deny();
  const from = document.querySelector(`#shelf .card[data-k="${k}"] .view`).getBoundingClientRect(), well = r.well.getBoundingClientRect();
  if (old) unmount(i, old);
  drop(); mount(i, id, true);
  run.offers[k] = null; save(run);
  sound.cue("pot"); setCoins(!old);
  if (old) { const c = $("#coins .coin").getBoundingClientRect(); fly(old, well, c, () => setCoins(true)); }
  r.wait = true; paint(); renderShelf();
  fly(id, from, well, () => { r.wait = false; paint(); r.well.classList.remove("land"); void r.well.offsetWidth; r.well.classList.add("land"); });
  setTimeout(renderSquad, 450);
}

const renderReroll = () => { $("#rerollVal").textContent = run.reroll; };
$("#reroll").addEventListener("click", () => {
  if (run.coins.me < run.reroll) return deny();
  run.coins.me -= run.reroll++; run.offers = rollOffers(team); save(run);
  sound.cue("reroll"); setCoins(true); renderReroll(); drop();
  renderShelf();
});
$("#fight").addEventListener("click", (e) => {
  e.currentTarget.disabled = true;
  claudeShops(run); run.offers = null;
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
  if (!drag && tagId) {                                    // esikatselussa possu kääntää varusteen esiin
    const x = ANCHOR[tagId][0], want = x < -1.4 ? 0.55 : x > 1 ? -0.45 : 0, TAU = Math.PI * 2;
    const d = ((((want - turn.rotation.y) % TAU) + TAU * 1.5) % TAU) - Math.PI;
    turn.rotation.y += d * (reduce.matches ? 1 : 1 - Math.exp(-7 * dt)); yawVel = 0;
  } else if (!drag && !reduce.matches) {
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
    // lappu varusteen yläpuolelle; jos se osuisi yläpalkkiin, varusteen viereen
    const tall = innerWidth <= 820, hw = t2.offsetWidth / 2, top = tall ? 236 : 130, y0 = ((1 - v3.y) / 2) * innerHeight - 58, x0 = ((v3.x + 1) / 2) * innerWidth;
    t2.style.left = Math.max(hw + 8, Math.min(innerWidth - hw - 8, y0 < top && !tall ? x0 - hw - 44 : x0)) + "px";
    t2.style.top = Math.max(top, y0) + "px";
    const L = $("#lead");
    if (tagRow !== null) {
      const a = rows[tagRow].el.getBoundingClientRect(), b = t2.getBoundingClientRect(), y = b.top + b.height / 2;
      L.style.display = "";
      L.firstElementChild.setAttribute("d", innerWidth > 820 ? `M${a.right + 4} ${a.top + a.height / 2}H${a.right + 9}V${y}H${b.left}` : `M${a.left + a.width / 2} ${a.bottom + 4}L${b.left + b.width / 2} ${b.top}`);
    } else L.style.display = "none";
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
setCoins(false); payday(); renderReroll(); paint(); renderShelf(); renderSquad();
if (run.phase) { startSound("kauppa"); reveal(); }
requestAnimationFrame(loop);
