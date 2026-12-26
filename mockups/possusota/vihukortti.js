// MOCKUP: vihollisen kuvakkeen painallus näyttää sen varustepaikat samassa järjestyksessä ja samannäköisinä kuin kaupassa. Toimii taistelussa ja raha-areenalla.
import * as THREE from "../../src/vendor/three.module.js";
import { GEAR, makeGear } from "../../src/possusota/gear.js";
import { SLOTS, gunAt, augsOf } from "../../src/possusota/kauppa-saannot.js";

const body = document.body, params = new URLSearchParams(location.search);
const card = document.createElement("section"); card.className = "foe"; card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "Vihollisen varusteet"); card.innerHTML = '<ul></ul>'; body.append(card);
const list = card.lastElementChild, icons = () => [...document.querySelectorAll('#foes .pig, .port[data-side="ai"]')];

let gl = null; const DPR = Math.min(2, devicePixelRatio || 1);
function shoot(scene, cam, c, w, h) { gl ||= new THREE.WebGLRenderer({ antialias: true, alpha: true }); const W = Math.round(w * DPR), H = Math.round(h * DPR); gl.setPixelRatio(1); gl.setSize(W, H, false); gl.setClearColor(0, 0); gl.render(scene, cam); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const x = c.getContext("2d"); x.clearRect(0, 0, W, H); x.drawImage(gl.domElement, 0, 0); }
function lights(sc, low) { sc.add(new THREE.HemisphereLight(0xffffff, low ? 0xb09aa0 : 0x6a4a58, 1.05)); const d = new THREE.DirectionalLight(0xffffff, 1.15); d.position.set(3, low ? -1 : 5, 5); const r = new THREE.DirectionalLight(0x9cc4ff, 0.55); r.position.set(-4, 2, -4); sc.add(d, r); }
// Tavaran kuva kuten kaupan varustepaikassa
function still(id, c) {
  const sc = new THREE.Scene(), low = id === "mines" || id === "rockets", blade = id === "blade"; lights(sc, low); const g = makeGear(id); g.children.filter((o) => o.name === "strap").forEach((o) => g.remove(o));
  if (id === "springs") { g.children.slice(2).forEach((o) => g.remove(o)); g.children[0].material = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.35, metalness: 0.2 }); }
  g.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(g), rad = box.getBoundingSphere(new THREE.Sphere()).radius; g.position.sub(box.getCenter(new THREE.Vector3())); const p = new THREE.Group(); p.add(g); p.rotation.set(low ? -0.75 : 0.35, blade ? 0.45 : -0.7, blade ? 0.2 : 0); sc.add(p);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 50), d = (rad / Math.sin(Math.PI / 12)) * 1.02; cam.position.set(0, d * 0.18, d); cam.lookAt(0, 0, 0); shoot(sc, cam, c, 42, 42);
}

let open = null;
const gearOf = (k) => (params.has("areena") ? window.__raha.G.pigs.ai[k].gear : window.__sota.L.pigs[k].gear), keyOf = (e) => +(e.dataset.u ?? e.dataset.i), ring = () => icons().forEach((e) => e.classList.toggle("open", open !== null && keyOf(e) === open));
function show(e) {
  const k = keyOf(e), pig = { gear: gearOf(k) }, augs = augsOf(pig), rows = [...SLOTS.map((n) => [n, gunAt(pig, n)]), ...[0, 1].map((i) => ["Lisäosa", augs[i]])]; open = k; ring();
  list.innerHTML = rows.map(([n, id], i) => `<li class="${i < SLOTS.length ? "" : "aug"}${id ? " full" : ""}"><canvas></canvas><span><i>${n}</i>${id ? `<b>${GEAR[id].name}</b>` : ""}</span></li>`).join(""); [...list.children].forEach((li, i) => rows[i][1] && still(rows[i][1], li.firstElementChild));
  const r = e.getBoundingClientRect(), g = e.parentElement.getBoundingClientRect(), w = card.offsetWidth; card.style.left = Math.max(12, Math.min(innerWidth - 12 - w, r.left + r.width / 2 - w / 2)) + "px"; card.style.top = Math.max(r.bottom, params.has("areena") ? g.bottom : 0) + 8 + "px"; card.classList.add("on");
}
function hide() { if (open === null) return; open = null; card.classList.remove("on"); ring(); }
// Painallus: kuvake avaa, vaihtaa tai sulkee. Kentän painallus vain sulkee listan eikä heitä, napit toimivat heti.
const free = () => body.dataset.phase !== "bar" && (!params.has("areena") || body.dataset.place === "table") && !body.classList.contains("over");
addEventListener("pointerdown", (e) => {
  const at = icons().find((i) => { const r = i.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
  if (at && free() && !e.button) { e.preventDefault(); e.stopImmediatePropagation(); if (open === keyOf(at)) hide(); else show(at); return; }
  if (open === null || card.contains(e.target)) return; hide(); if (e.target.id === "view" && e.pointerType === "mouse") e.stopImmediatePropagation();
}, true);
addEventListener("keydown", (e) => { if (e.key === "Escape" && open !== null) { e.stopImmediatePropagation(); hide(); } }, true);
new MutationObserver(() => { if (open !== null && !free()) hide(); }).observe(body, { attributes: true, attributeFilter: ["data-phase", "data-place", "class"] });
const foes = document.getElementById("foes"); if (foes) new MutationObserver(() => { if (open !== null && !icons().some((e) => keyOf(e) === open)) hide(); else ring(); }).observe(foes, { childList: true });
globalThis.__kortti = { show: (i) => show(icons()[i]), hide };

// Taistelu alkaa valmiista tilanteesta, jotta vihollisten alueet näkyvät heti
if (!params.has("areena")) (async () => {
  while (window.__sota?.phase !== "aim") await new Promise((r) => setTimeout(r, 50));
  const H = await import("../../src/possusota/heitto.js"), { L } = window.__sota, spots = { takapiha: [[6.5, -3.4, "side"], [-8, -1.5, "stand"]], satama: [[5.5, -2, "side"], [-7, -4, "stand"]], rintama: [[6, -2, "side"], [-7, -3, "stand"]], aamiainen: [[6, -2, "side"], [-7, -3, "stand"]] }[params.get("a") || "takapiha"];
  L.pigs.filter((u) => u.side === "ai").forEach((u, i) => { const [x, z, pose] = spots[i], q = H.poseQuat(pose, -Math.PI / 2); Object.assign(u, { where: "field", pose, yaw: -Math.PI / 2, loaded: 1, gun: u.gear[0] }); u.g.visible = true; u.at.set(x, L.gy(x, z) + H.STYLES[pose].y, z); u.g.quaternion.set(q.x, q.y, q.z, q.w); });
})();
