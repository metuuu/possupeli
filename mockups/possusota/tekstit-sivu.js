// Kaupan tekstit -mockup: kaikki kortit kerralla oikeassa koossa
import * as THREE from "../../src/vendor/three.module.js";
import { GEAR, makeGear } from "../../src/possusota/gear.js";
import { makeBlade } from "./puukko.js";
import { WEAPONS, AUGMENTS } from "./tekstit.js";

const COIN = '<svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="#f2b84b"/><circle cx="13" cy="13" r="8" fill="none" stroke="#2a0f17" stroke-opacity=".3" stroke-width="2"/></svg>';
const BURST = '<svg viewBox="0 0 16 16" role="img" aria-label="Vahinko"><path d="M8 0l1.8 5.2L15 3.6l-3.4 4.2L16 10l-5.4.4L11 16 8 11.6 5 16l.4-5.6L0 10l4.4-2.2L1 3.6l5.2 1.6z" fill="currentColor"/></svg>';
const SHIELD = '<svg viewBox="0 0 16 16" role="img" aria-label="Suoja"><path d="M8 0l6.5 2.4v5C14.5 11.6 11.7 14.7 8 16 4.3 14.7 1.5 11.6 1.5 7.4v-5z" fill="currentColor"/></svg>';

const BACK = '<span class="pose" role="img" aria-label="Laukeaa vain selällään"><svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(180 12 11)"><path d="M7.5 6.5L6 2.5l4 2zM16.5 6.5L18 2.5l-4 2z"/><circle cx="12" cy="10" r="6"/><rect x="7.4" y="14" width="3" height="5" rx="1"/><rect x="13.6" y="14" width="3" height="5" rx="1"/></g><path class="gr" d="M3 22h18"/></svg></span>';   // sama kuvake kuin kaupassa

// Kuva kuten kaupan kortissa. Vatsan alla olevat näytetään alhaalta, jotta miinat ja putket erottuvat laatikosta.
const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setSize(384, 288, false);
function picture(id) {
  const sc = new THREE.Scene(), low = id === "mines" || id === "rockets"; sc.add(new THREE.HemisphereLight(0xfff0f3, low ? 0x9a7a80 : 0x2a0b18, 0.8)); const d = new THREE.DirectionalLight(0xffffff, 0.9); d.position.set(3, low ? -1 : 5, 4); sc.add(d); const r = new THREE.DirectionalLight(0xff8fb0, 0.5); r.position.set(-4, 2, -4); sc.add(r);
  const g = id === "blade" ? makeBlade() : makeGear(id); g.children.filter((o) => o.name === "strap").forEach((o) => g.remove(o));
  if (id === "blade") g.remove(g.children[0]);
  if (id === "springs") { g.children.slice(2).forEach((o) => g.remove(o)); g.children[0].material = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.35, metalness: 0.2 }); }
  g.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(g); g.position.sub(box.getCenter(new THREE.Vector3()));
  const pivot = new THREE.Group(); pivot.add(g); pivot.rotation.set(low ? -0.75 : 0.35, id === "blade" ? 0.45 : -0.7, id === "blade" ? 0.2 : 0); sc.add(pivot); pivot.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(30, 4 / 3, 0.05, 50), dist = (box.getBoundingSphere(new THREE.Sphere()).radius / Math.sin((15 * Math.PI) / 180)) * 0.94; cam.position.set(0, dist * 0.18, dist); cam.lookAt(0, 0, 0); R.render(sc, cam); return R.domElement.toDataURL();
}
const card = ([id, t]) => { const it = GEAR[id] || {}, price = t.price ?? it.price; return `<article class="card" data-id="${id}"><div class="view"><img src="${picture(id)}" alt=""></div><div class="body"><h3 class="nm">${t.name || it.name}</h3><p class="does">${t.text || ""}</p><div class="row">${t.n ? `<span class="stat${t.guard ? " guard" : ""}">${t.guard ? SHIELD : BURST}${t.n}</span>` : ""}${t.back ? BACK : ""}${price ? `<span class="price">${COIN}${price}</span>` : ""}</div></div></article>`; };
document.getElementById("weapons").innerHTML = Object.entries(WEAPONS).map(card).join(""); document.getElementById("augs").innerHTML = Object.entries(AUGMENTS).map(card).join("");
