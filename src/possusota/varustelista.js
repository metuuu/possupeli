// Vihollisen kuvake näyttää painettaessa sen varustepaikat samassa järjestyksessä ja samannäköisinä kuin kaupassa. Sama lista toimii taistelussa ja raha-areenalla.
import { GEAR } from "./gear.js";
import { SLOTS, gunAt, augsOf } from "./kauppa-saannot.js";
import { itemPicture } from "./kuvat.js";

const row = (name, id, aug = "") => `<li class="${aug}${id ? " full" : ""}">${id ? `<img src="${itemPicture(id)}" alt="">` : "<s></s>"}<span><i>${name}</i>${id ? `<b>${GEAR[id].name}</b>` : ""}</span></li>`;
// root: kuvakkeiden kehys, icon: kuvakkeen valitsin, gearOf(el): possun varusteet, idOf(el): sama tunnus, vaikka kuvake piirrettäisiin uudelleen, free(): saako listan avata
export function createGearList({ root, icon, gearOf, idOf, free, under = (el) => el }) {
  const box = document.createElement("ul"); box.className = "gearlist"; box.setAttribute("aria-label", "Vihollisen varusteet"); document.body.append(box); let open = null;
  const icons = () => [...root.querySelectorAll(icon)], mark = () => icons().forEach((e) => { const on = open !== null && idOf(e) === open; e.classList.toggle("open", on); e.setAttribute("aria-expanded", on); });
  function show(el) {
    open = idOf(el); mark(); const pig = { gear: gearOf(el) }, augs = augsOf(pig); box.innerHTML = SLOTS.map((n) => row(n, gunAt(pig, n))).join("") + [0, 1].map((i) => row("Lisäosa", augs[i], "aug")).join("");
    const r = el.getBoundingClientRect(), w = box.offsetWidth; box.style.left = `${Math.max(12, Math.min(innerWidth - 12 - w, r.left + r.width / 2 - w / 2))}px`; box.style.top = `${under(el).getBoundingClientRect().bottom + 8}px`; box.classList.add("on");
  }
  function hide() { if (open === null) return; open = null; box.classList.remove("on"); mark(); }
  const toggle = (e) => { const el = e.target.closest(icon); if (!el || e.button || !free()) return; if (idOf(el) === open) hide(); else show(el); };
  root.addEventListener("pointerdown", toggle); root.addEventListener("click", (e) => { if (!e.detail) toggle(e); else e.target.closest(icon)?.blur(); });   // detail 0: näppäimistö
  // Painallus muualla sulkee listan. Hiirellä se ei silloin vielä heitä possua.
  addEventListener("pointerdown", (e) => { if (open === null || box.contains(e.target) || e.target.closest(icon)) return; hide(); if (e.pointerType === "mouse" && e.target.id === "view") e.stopPropagation(); }, { capture: true });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && open !== null) { e.stopPropagation(); hide(); } }, { capture: true }); addEventListener("resize", hide);
  return { hide, refresh: () => { if (open !== null && (!free() || !icons().some((e) => idOf(e) === open))) hide(); else mark(); } };
}
