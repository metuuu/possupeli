// Kauppa: sama hylly molemmille, ja jalustalla voi olla myös Clauden possu. Säännöt ja hinnat: kauppa-saannot.js.
import * as THREE from "../vendor/three.module.js";
import { makePigMesh, colorPig } from "../js/pig-model.js";
import { PIG, S } from "../js/physics.js";
import { GEAR, makeGear, ghostOf, inner, spinAll, SPRING_H } from "./gear.js";
import { numberOf } from "./saannot.js";
import * as M from "./kauppa-saannot.js";

const $ = (s) => document.querySelector(s), body = document.body, wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const COIN = '<svg class="coin" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="#f2b84b"/><circle cx="13" cy="13" r="8" fill="none" stroke="#2a0f17" stroke-opacity=".3" stroke-width="2"/></svg>';
const BURST = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0l1.8 5.2L15 3.6l-3.4 4.2L16 10l-5.4.4L11 16 8 11.6 5 16l.4-5.6L0 10l4.4-2.2L1 3.6l5.2 1.6z" fill="currentColor"/></svg>';
const SHIELD = '<svg viewBox="0 0 16 16" role="img" aria-label="Suoja"><path d="M8 0l6.5 2.4v5C14.5 11.6 11.7 14.7 8 16 4.3 14.7 1.5 11.6 1.5 7.4v-5z" fill="currentColor"/></svg>';
const BACK = '<span class="pose" role="img" aria-label="Laukeaa vain selällään"><svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(180 12 11)"><path d="M7.5 6.5L6 2.5l4 2zM16.5 6.5L18 2.5l-4 2z"/><circle cx="12" cy="10" r="6"/><rect x="7.4" y="14" width="3" height="5" rx="1"/><rect x="13.6" y="14" width="3" height="5" rx="1"/></g><path class="gr" d="M3 22h18"/></svg></span>';
const SWAP = '<svg class="swap" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/></svg>';
const CHECK = '<svg class="swap" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4.5 4.5L19 7"/></svg>';
const ANCHOR = {
  backgun: [0.5, 1.5, 0], mortar: [0.05, 1.55, 0], broadside: [0.42, 0.3, 1.05], rockets: [0, -1.25, 0.5], gatling: [-1.95, 0, 0], rifle: [0.95, 1.5, 0], shotguns: [-0.18, 0.3, 1.15], mines: [0, -1.3, 0.5],
  tesla: [-2.0, 0.1, 0], flamer: [2.35, -0.5, 0], harpoon: [2.3, 1.0, 0], blade: [2.5, 0.75, 0], motor: [-1.95, 0, 0], helmet: [1.3, 0.95, 0], springs: [0.7, -1.4, 0.6], belt: [-0.42, -0.6, 0.9], plates: [-0.3, 0.2, 1.05],
  spikes: [0.5, 1.15, 0], gyro: [-0.84, 1.3, 0], periscope: [1.2, 1.6, 0.2], fins: [-1.7, 0.6, 0], deadman: [-0.55, -0.1, 1.15], smoke: [0.6, 1.15, 0.75], horn: [1.9, 0.75, 0.95],
};
const reduce = matchMedia("(prefers-reduced-motion: reduce)"), noHover = matchMedia("(hover: none)"), PHONE = 820;

// G: kaupan tila (newMarket). free(): saako pelaaja nyt ostaa. taken(r): pelaaja osti. sound: äänet. coins(): kukkarot uusiksi, deny(): rahat eivät riitä
export function createShop(G, { free, taken, sound, coins, deny }) {
  // ---- Jalusta ----
  const R = new THREE.WebGLRenderer({ canvas: $("#main"), antialias: true, alpha: true }); R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.1, 100); scene.add(new THREE.HemisphereLight(0xffe9ef, 0x2a0b18, 0.5));
  const key = new THREE.SpotLight(0xfff1e0, 0.95, 0, 0.36, 0.7, 1); key.position.set(1.5, 10, 4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; scene.add(key);
  const rim = new THREE.DirectionalLight(0xff8fb0, 0.7); rim.position.set(-5, 3, -6); scene.add(rim); const fill = new THREE.DirectionalLight(0xbcd6ff, 0.22); fill.position.set(6, 2, 5); scene.add(fill);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.38, 0.22, 96), new THREE.MeshStandardMaterial({ color: 0x1f0d15, roughness: 0.85 })); plinth.position.y = -0.11; plinth.receiveShadow = true; scene.add(plinth);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.04, 10, 128), new THREE.MeshStandardMaterial({ color: 0xe8b23a, roughness: 0.3, metalness: 0.6 })); ring.rotation.x = Math.PI / 2; scene.add(ring);
  const turn = new THREE.Group(); scene.add(turn);

  let sel = { side: "me", i: 0 }, mine = 0;                // jalustalla oleva possu, ja oma possu, jolle ostetaan
  const mesh = { me: [makePigMesh(), makePigMesh()], ai: [makePigMesh(), makePigMesh()] }, mounted = { me: [{}, {}], ai: [{}, {}] };
  for (const side of ["me", "ai"]) mesh[side].forEach((p, i) => { colorPig(p, side === "me" ? "pink" : "blue"); p.g.visible = side === "me" && !i; turn.add(p.g); G.pigs[side][i].gear.forEach((id) => mount(side, i, id)); });
  const pigOf = (s = sel) => G.pigs[s.side][s.i], meshOf = (s = sel) => mesh[s.side][s.i], me = () => ({ side: "me", i: mine });
  const standHeight = (s) => (PIG.h + PIG.legP + 0.05 + (pigOf(s).gear.includes("springs") ? SPRING_H + 0.04 : 0)) * S;
  function mount(side, i, id, pop) { const g = makeGear(id); inner(mesh[side][i]).add(g); mounted[side][i][id] = g; if (pop) { g.scale.setScalar(0.01); g.userData.pop = 0; } }
  function unmount(side, i, id) { const g = mounted[side][i][id]; if (g) { g.parent.remove(g); delete mounted[side][i][id]; } }

  // ---- Pienoiskuvat: yksi kangas koko ruudun päällä, leikatut näkymät ----
  const T = new THREE.WebGLRenderer({ canvas: $("#thumbs"), antialias: true, alpha: true }); T.setPixelRatio(Math.min(devicePixelRatio, 2)); T.setScissorTest(true);
  const views = new Map(), slotYaw = { y: 0 };
  function makeView(el, id, spin = 0.6, yaw = { y: 0 }) {
    const sc = new THREE.Scene(), low = id === "mines" || id === "rockets", blade = id === "blade"; sc.add(new THREE.HemisphereLight(0xfff0f3, low ? 0x9a7a80 : 0x2a0b18, 0.8));
    const d = new THREE.DirectionalLight(0xffffff, 0.9); d.position.set(3, low ? -1 : 5, 4); sc.add(d); const r = new THREE.DirectionalLight(0xff8fb0, 0.5); r.position.set(-4, 2, -4); sc.add(r);
    const g = makeGear(id); g.children.filter((o) => o.name === "strap").forEach((o) => g.remove(o));
    if (id === "springs") { g.children.slice(2).forEach((o) => g.remove(o)); g.children[0].material = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.35, metalness: 0.2 }); }
    g.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), rad = box.getBoundingSphere(new THREE.Sphere()).radius; g.position.sub(c);
    const pivot = new THREE.Group(); pivot.add(g); pivot.rotation.set(low ? -0.75 : 0.35, blade ? 0.45 : -0.7, blade ? 0.2 : 0); sc.add(pivot);
    const c2 = new THREE.PerspectiveCamera(30, 1, 0.05, 50), dist = rad / Math.sin(Math.PI / 12) * 1.02; c2.position.set(0, dist * 0.18, dist); c2.lookAt(0, 0, 0);
    views.set(el, { el, id, sc, cam: c2, pivot, spin, yaw, yaw0: pivot.rotation.y, hover: false });
  }
  function makePortrait(el, side, i) {
    views.delete(el); const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xfff0f3, 0x2a0b18, 0.75)); const d = new THREE.DirectionalLight(0xffffff, 0.85), left = side === "ai"; d.position.set(left ? -3 : 3, 5, 5); sc.add(d); const r = new THREE.DirectionalLight(0xff8fb0, 0.6); r.position.set(left ? 4 : -4, 2, -4); sc.add(r);
    const c = mesh[side][i].g.clone(true); c.traverse((o) => { if (o.userData.pop !== undefined) o.scale.setScalar(1); }); c.children[0].children.filter((o) => o.name === "ghost").forEach((o) => o.parent.remove(o)); c.children[0].children.forEach((o) => { o.visible = true; if (left && o.name === "horn") o.scale.z = -1; });   // torvi katsojan puolelle
    c.visible = true; c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); const pivot = new THREE.Group(); pivot.add(c); pivot.rotation.set(0.12, left ? Math.PI + 0.75 : -0.75, 0); sc.add(pivot); pivot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(c), ctr = box.getCenter(new THREE.Vector3()); c.position.sub(ctr.applyMatrix4(new THREE.Matrix4().copy(pivot.matrixWorld).invert())); const rad = box.getBoundingSphere(new THREE.Sphere()).radius, cam2 = new THREE.PerspectiveCamera(30, 1, 0.05, 50), dist = (rad / Math.sin(Math.PI / 12)) * 0.6;
    cam2.position.set(0, dist * 0.12, dist); cam2.lookAt(0, -rad * 0.05, 0); views.set(el, { el, sc, cam: cam2, pivot, spin: 0, yaw: { y: 0 }, yaw0: pivot.rotation.y, hover: false });
  }
  const ports = [...document.querySelectorAll(".port")];
  const renderPorts = () => ports.forEach((el) => { makePortrait(el.firstElementChild, el.dataset.side, +el.dataset.i); }), markPorts = () => ports.forEach((el) => el.setAttribute("aria-pressed", el.dataset.side === sel.side && +el.dataset.i === sel.i));

  function select(side, i, quiet) {
    if (side === "me") mine = i; if (side === sel.side && i === sel.i) return;
    drop(); sel = { side, i }; for (const d of ["me", "ai"]) mesh[d].forEach((p, k) => (p.g.visible = d === side && k === i));
    const g = meshOf().g; g.position.y = standHeight(sel) + (quiet ? 0 : 2.4); if (!quiet) g.userData.vy = 0; paint(); renderShelf(); markPorts();
  }

  // ---- Varustuspaikat ----
  const AUG0 = M.SLOTS.length, NAMES = [...M.SLOTS, "Lisäosa", "Lisäosa"], inSlot = (k, s = sel) => (k < AUG0 ? M.gunAt(pigOf(s), M.SLOTS[k]) : M.augsOf(pigOf(s))[k - AUG0]) || null;
  const slotsFor = (id, s = sel) => { if (pigOf(s).gear.includes(id)) return []; if (M.isGun(id)) return [M.SLOTS.indexOf(GEAR[id].slot)]; const n = M.augsOf(pigOf(s)).length; return n < 2 ? [AUG0 + n] : [AUG0, AUG0 + 1]; };
  const costAt = (id, k, s = sel) => M.costOf(id, inSlot(k, s)), cheapest = (id, s = sel) => Math.min(...slotsFor(id, s).map((k) => costAt(id, k, s)));
  let pv = null, held = null, drag = null, dragged = false, turned = false, yawVel = 0.25, ghost = null;
  const rows = NAMES.map((name, k) => {
    const el = document.createElement("button"); el.type = "button"; el.tabIndex = -1; el.innerHTML = '<span class="well"></span><span class="lbl"><span class="caps"></span><b></b></span><span class="back"></span>';
    if (k === AUG0) { const d = document.createElement("div"); d.className = "sep"; $("#slots").append(d); } $("#slots").append(el);
    const r = { el, well: el.children[0], caps: el.querySelector(".caps"), nm: el.querySelector("b"), back: el.children[2], shown: null, wait: false };
    el.addEventListener("pointerenter", (e) => { if (e.pointerType === "touch") return; if (held && pv?.slots.includes(k)) preview(held.id, k); else if (!pv && inSlot(k)) showTag(inSlot(k), k); });
    el.addEventListener("pointerleave", (e) => { if (e.pointerType === "touch") return; if (held) preview(held.id); else if (!pv) hideTag(); });
    el.addEventListener("click", () => { if (held && pv?.slots.includes(k)) buy(held.k, k); }); return r;
  });
  function paint() {
    rows.forEach((r, k) => {
      const cur = inSlot(k), hit = pv?.at === k, pick = !!pv && pv.slots.length > 1 && !hit && pv.slots.includes(k), show = r.wait ? null : hit ? pv.id : cur;
      if (r.shown !== show) { views.delete(r.well); if (show) makeView(r.well, show, 0, slotYaw); r.shown = show; }
      r.el.className = `slot${k >= AUG0 ? " aug" : ""}${show ? " full" : ""}${hit ? " hot" : ""}${pick ? " pick" : ""}`; r.el.tabIndex = held && pv?.slots.includes(k) ? 0 : -1;
      r.caps.innerHTML = hit && cur ? `<s>${GEAR[cur].name}</s><em>${NAMES[k]}</em>` : NAMES[k]; r.nm.textContent = show ? GEAR[show].name : ""; r.back.innerHTML = (hit || pick) && cur && M.refund(cur) ? `${pick ? SWAP : ""}+${M.refund(cur)}${COIN}` : ""; r.el.setAttribute("aria-label", `${NAMES[k]}: ${cur ? GEAR[cur].name : "tyhjä"}`);
    });
  }

  // ---- Hylly ----
  function priceHTML(id, s) {
    const to = slotsFor(id, s), full = GEAR[id].price; if (!to.length) return `<span class="price own">${CHECK}</span>`;
    const old = inSlot(to[0], s); return old && M.refund(old) && to.length === 1 ? `<span class="price"><s>${full}</s>${COIN}${costAt(id, to[0], s)}</span>` : `<span class="price">${COIN}${full}</span>`;
  }
  let was = [];
  function renderShelf() {
    const s = me(), purse = G.coins.me, groups = [$("#guns"), $("#augs")], kept = new Map(); for (const [el, v] of [...views]) if (groups.some((g) => g.contains(el))) { kept.set(v.id, v); views.delete(el); }
    const html = (k) => {
      const id = G.shelf[k]; if (!id) return '<button class="card sold" disabled></button>'; const it = GEAR[id], aug = !M.isGun(id), owned = !slotsFor(id, s).length, n = numberOf(id);
      const stat = (n ? `<span class="stat${it.guard ? " guard" : ""}">${it.guard ? SHIELD : BURST}${n}</span>` : "") + (it.back ? BACK : "");
      return `<button class="card${aug ? " aug" : ""}${owned ? " owned" : purse < cheapest(id, s) ? " poor" : ""}${was[k] === id ? "" : " fresh"}" style="--d:${k * 45}ms" data-k="${k}" aria-label="${it.name}, ${it.price} kolikkoa"><div class="view">${!owned && inSlot(slotsFor(id, s)[0], s) ? SWAP : ""}</div><div class="body"><span class="nm">${it.name}</span><span class="does">${it.text || ""}</span><div class="row">${stat}${priceHTML(id, s)}</div></div></button>`;
    };
    groups[0].innerHTML = [0, 1, 2].map(html).join(""); groups[1].innerHTML = [3, 4].map(html).join("");
    document.querySelectorAll("#shelf .card[data-k]").forEach((c) => {
      const k = +c.dataset.k, id = G.shelf[k], el = c.querySelector(".view"), old = kept.get(id); if (old) views.set(el, Object.assign(old, { el, hover: false })); else makeView(el, id); const v = views.get(el);
      c.addEventListener("pointerenter", (e) => { if (e.pointerType === "touch") return; v.hover = true; if (!held) preview(id); }); c.addEventListener("pointerleave", (e) => { if (e.pointerType === "touch") return; v.hover = false; if (!held) clearPreview(); });
      c.addEventListener("focus", () => { if (!held && c.matches(":focus-visible")) preview(id); }); c.addEventListener("blur", () => { if (!held) clearPreview(); });
      c.addEventListener("click", (e) => { e.stopPropagation(); press(k, id, c, e.pointerType === "touch" || (!e.pointerType && noHover.matches)); });
    });
    was = [...G.shelf];
  }
  function press(k, id, card, touch) {
    if (busy) return; const again = held?.k === k; if (sel.side !== "me") { select("me", mine); card = document.querySelector(`#shelf .card[data-k="${k}"]`); if (!touch) return preview(id); }
    const to = slotsFor(id); if (!to.length) return;
    if (to.length > 1) { if (again) { drop(); if (!touch) preview(id); return; } if (G.coins.me < cheapest(id)) return deny(); return hold(k, id, card); }
    if (touch && !again) return hold(k, id, card); buy(k, to[0]);
  }
  function hold(k, id, card) { drop(); held = { k, id }; card.classList.add("armed"); body.classList.toggle("choosing", slotsFor(id).length > 1); preview(id); }
  function drop() { held = null; turned = false; body.classList.remove("choosing"); document.querySelectorAll("#shelf .armed").forEach((c) => c.classList.remove("armed")); clearPreview(); }
  addEventListener("click", (e) => { if (held && !(dragged && e.target === $("#main")) && !e.target.closest(".slot, .card")) drop(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") { document.activeElement?.blur(); drop(); } });

  function preview(id, at = null) {
    if (busy) return; clearPreview(); if (sel.side !== "me") { const h = held; select("me", mine, true); held = h; } const slots = slotsFor(id); if (!slots.length) return showTag(id); if (at === null && slots.length === 1) at = slots[0]; pv = { id, slots, at };
    const old = at === null ? null : inSlot(at); if (old) mounted[sel.side][sel.i][old].visible = false; ghost = ghostOf(makeGear(id)); ghost.name = "ghost"; inner(meshOf()).add(ghost); showTag(id, at); paint();
  }
  function clearPreview() { if (ghost) { ghost.parent.remove(ghost); ghost = null; } Object.values(mounted[sel.side][sel.i]).forEach((g) => (g.visible = true)); hideTag(); if (pv) { pv = null; paint(); } }
  let tagId = null, tagRow = null;
  function showTag(id, k = null) { const it = GEAR[id], t = $("#tag"); t.className = "tag" + (it.kind === "lisä" ? " aug" : ""); t.textContent = it.name; t.hidden = false; tagId = id; tagRow = k; $("#lead").setAttribute("class", it.kind === "lisä" ? "aug" : ""); }
  function hideTag() { $("#tag").hidden = true; tagId = tagRow = null; $("#lead").style.display = "none"; }

  // ---- Osto: tavara lentää kortista paikkaansa ----
  let busy = false;
  function fly(id, from, to, done) {
    if (reduce.matches || !from.width || !to.width) return done(); const el = document.createElement("div"); el.className = "carry"; body.append(el); makeView(el, id, 3); const box = (r) => ({ left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    el.animate([box(from), box(to)], { duration: 380, easing: "cubic-bezier(.5,0,.2,1)", fill: "both" }).onfinish = () => { views.delete(el); el.remove(); done(); };
  }
  function carryOut(side, i, k, at) {
    const id = G.shelf[k], old = inSlot(at), row = rows[at], from = document.querySelector(`#shelf .card[data-k="${k}"] .view`).getBoundingClientRect(), well = row.well.getBoundingClientRect(), r = M.take(G, side, i, k, old); if (!r) return null;
    if (old) unmount(side, i, old); drop(); mount(side, i, id, true); sound.cue("pot"); coins(); if (old && M.refund(old)) fly(old, well, document.querySelector(`#side-${side} .coin`).getBoundingClientRect(), () => {});
    row.wait = true; paint(); renderShelf(); fly(id, from, well, () => { row.wait = false; paint(); row.well.classList.remove("land"); void row.well.offsetWidth; row.well.classList.add("land"); }); setTimeout(() => makePortrait(ports.find((p) => p.dataset.side === side && +p.dataset.i === i).firstElementChild, side, i), 450); return r;
  }
  function buy(k, at) {
    const id = G.shelf[k]; if (!id || !free()) return; if (G.coins.me < costAt(id, at)) return deny();
    const r = carryOut("me", mine, k, at); if (r) taken(r);
  }
  const reveal = (el) => el?.scrollIntoView({ inline: "center", block: "nearest", behavior: reduce.matches ? "auto" : "smooth" });      // puhelimella hylly vierii
  // Clauden osto: sen possu jalustalle, kortti ylös ja tavara possuun
  async function claudeTakes(o) {
    busy = true; drop(); select("ai", o.i); const card = document.querySelector(`#shelf .card[data-k="${o.k}"]`); reveal(card); await wait(650); card?.classList.add("claude"); sound.cue("reroll"); await wait(750);   // rauhallisesti, jotta pelaaja ehtii nähdä, mitä Claude ottaa
    const at = M.isGun(o.id) ? M.SLOTS.indexOf(GEAR[o.id].slot) : o.old ? AUG0 + M.augsOf(G.pigs.ai[o.i]).indexOf(o.old) : AUG0 + M.augsOf(G.pigs.ai[o.i]).length; const r = carryOut("ai", o.i, o.k, at); await wait(1300); busy = false; return r;
  }

  // ---- Pyöritys vetämällä ----
  const C = $("#main"); C.addEventListener("pointerdown", (e) => { if (drag) return; drag = { id: e.pointerId, x: e.clientX, x0: e.clientX }; dragged = false; C.setPointerCapture(e.pointerId); });
  C.addEventListener("pointermove", (e) => { if (drag?.id !== e.pointerId || (!dragged && Math.abs(e.clientX - drag.x0) < 6)) return; dragged = true; if (held) turned = true; const dx = e.clientX - drag.x; drag.x = e.clientX; drag.t = e.timeStamp; turn.rotation.y += dx * 0.01; yawVel = Math.max(-6, Math.min(6, dx * 0.6)); });
  for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) C.addEventListener(n, (e) => { if (drag?.id !== e.pointerId) return; if (dragged && e.timeStamp - drag.t > 80) yawVel = 0; drag = null; });

  // ---- Silmukka ----
  function frame() {
    const w = innerWidth, h = innerHeight, tall = w <= PHONE; R.setSize(w, h, false); T.setSize(w, h, false); cam.aspect = w / h; const k = tall ? Math.max(1, 1.02 / cam.aspect) : 1; cam.position.set(0, 2.5 * k, 12.2 * k); cam.lookAt(0, 0.55, 0); cam.setViewOffset(w, h, 0, h * (tall ? 0.055 : 0.1), w, h); cam.updateProjectionMatrix();
  }
  const v3 = new THREE.Vector3(); let last = performance.now();
  function loop(t) {
    const dt = Math.min(0.05, (t - last) / 1000), open = $("#shop").getBoundingClientRect(), on = open.left < innerWidth - 1 && open.right > 1; last = t;
    if (on) {
      if (!drag && tagId && !turned) { const x = ANCHOR[tagId][0], want = x < -1.4 ? 0.55 : x > 1 ? -0.45 : 0, TAU = Math.PI * 2, d = ((((want - turn.rotation.y) % TAU) + TAU * 1.5) % TAU) - Math.PI; turn.rotation.y += d * (reduce.matches ? 1 : 1 - Math.exp(-7 * dt)); yawVel = 0; }
      else if (!drag && !reduce.matches) { yawVel += ((turned ? 0 : 0.25) - yawVel) * Math.min(1, dt * 2); turn.rotation.y += yawVel * dt; }
      const pg = meshOf().g, rest = standHeight(sel);
      if (pg.userData.vy !== undefined) { pg.userData.vy -= 30 * dt; pg.position.y += pg.userData.vy * dt; if (pg.position.y <= rest) { pg.position.y = rest; pg.userData.vy *= -0.3; if (Math.abs(pg.userData.vy) < 1.5) delete pg.userData.vy; } } else pg.position.y += (rest - pg.position.y) * Math.min(1, dt * 10);
      for (const g of Object.values(mounted[sel.side][sel.i])) { if (g.userData.pop === undefined) continue; const p = (g.userData.pop = Math.min(1, g.userData.pop + dt * 3)); g.scale.setScalar(Math.max(0.01, 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2)); if (p >= 1) delete g.userData.pop; }
      if (ghost) ghost.traverse((o) => { if (o.isMesh) o.material.opacity = 0.35 + 0.2 * Math.sin(t / 160); }); spinAll(scene, dt); R.render(scene, cam);
      if (tagId) {
        v3.set(...ANCHOR[tagId]); inner(meshOf()).localToWorld(v3); v3.project(cam); const t2 = $("#tag"), tall = innerWidth <= PHONE, hw = t2.offsetWidth / 2, top = tall ? 182 : 130, y0 = ((1 - v3.y) / 2) * innerHeight - 58, x0 = ((v3.x + 1) / 2) * innerWidth;
        t2.style.left = Math.max(hw + 8, Math.min(innerWidth - hw - 8, y0 < top && !tall ? x0 - hw - 44 : x0)) + "px"; t2.style.top = Math.max(top, y0) + "px"; const L = $("#lead");
        if (tagRow !== null && Math.abs(open.left) < 1) { const a = rows[tagRow].el.getBoundingClientRect(), b = t2.getBoundingClientRect(), y = b.top + b.height / 2; L.style.display = ""; L.firstElementChild.setAttribute("d", !tall ? `M${a.right + 4} ${a.top + a.height / 2}H${a.right + 9}V${y}H${b.left}` : `M${a.left + a.width / 2} ${a.bottom + 4}L${b.left + b.width / 2} ${b.top}`); } else L.style.display = "none";
      }
    }
    const H = innerHeight; T.setScissor(0, 0, innerWidth, H); T.setViewport(0, 0, innerWidth, H); T.clear(); if (!reduce.matches) slotYaw.y += dt * 0.4;
    for (const v of views.values()) {
      const r = v.el.getBoundingClientRect(); if (!r.width || !v.el.isConnected || r.right < 0 || r.left > innerWidth || (!on && v.el.closest("#shop"))) continue; if (!reduce.matches) v.yaw.y += dt * (v.hover ? 2.4 : v.spin); v.pivot.rotation.y = v.yaw0 + v.yaw.y; spinAll(v.sc, dt);
      v.cam.aspect = r.width / r.height; v.cam.updateProjectionMatrix(); T.setScissor(r.left, H - r.bottom, r.width, r.height); T.setViewport(r.left, H - r.bottom, r.width, r.height); T.render(v.sc, v.cam);
    }
    requestAnimationFrame(loop);
  }
  addEventListener("resize", frame); frame(); renderPorts(); markPorts(); paint(); renderShelf(); requestAnimationFrame(loop);
  return { refresh: () => { paint(); renderShelf(); }, select, home: () => { select("me", mine); $("#shelf").scrollTo({ left: 0, behavior: reduce.matches ? "auto" : "smooth" }); }, claudeTakes, drop, get busy() { return busy; } };
}
