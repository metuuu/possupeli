// Ensimmäisen pelin vinkit. Taistelun vinkit ovat tässä, raha-areenan omat raha-areena.js:ssä. Kukin näytetään kerran.
import * as sound from "../js/audio.js";
import { kit } from "./aseaanet.js";

const all = (q) => [...document.querySelectorAll(q)];
// at: valitsin tai funktio, joka saa laatikon korkeuden ja palauttaa alueen. live: osat, jotka toimivat vinkin aikana, ja keys: niiden näppäimet.
// aim: kentällä voi tähdätä, mutta hiiren painallus ei heitä. cls: luokka sivulle vinkin ajaksi. at, side ja text voivat olla funktioita.
const rect = (q) => document.querySelector(q).getBoundingClientRect(), narrow = () => innerWidth <= 760;
export const FIGHT = [
  { at: "#team .pig, #acts button", side: "above", live: ".bar > *", keys: /^[1-9qw]$/i, title: "Valitse possu ja asento", text: "Kuva näyttää, miten possu laskeutuu ja ampuu." },
  { at: (h) => ({ left: 12, right: innerWidth - 12, top: rect("#foes").bottom + 10, bottom: Math.min(rect(".bar").top - 10, innerHeight - h - 34) }), pad: 0, side: "below", live: "#view", aim: true, title: "Tähtää", text: () => (document.body.classList.contains("touch") ? `Siirrä possua vetämällä sormella. Heitä painamalla <span class="vk-go" role="img" aria-label="Heitä">${document.getElementById("go").innerHTML}</span>` : "Valitse hiirellä, mihin possu laskeutuu. Heitä napsauttamalla.") },
  { at: "#timer", pad: 16, r: 31, side: () => (narrow() ? "below" : "left"), cls: "vk-demo", title: "Ajoita heitto", text: "Paina, kun pallo on vihreällä. Muuten heitto menee vikaan." },
];
const val = (x, ...a) => (typeof x === "function" ? x(...a) : x), LOCK = ".place, .top > *, .bar > *, #foes, #view, #go, .mute";
const PIG = `<svg class="vk-pig" viewBox="-1 -4 42 42" aria-hidden="true"><defs><radialGradient id="vkGlow"><stop offset="0" stop-color="#ff8a3c" stop-opacity=".9"/><stop offset="1" stop-color="#ff5a1f" stop-opacity="0"/></radialGradient><linearGradient id="vkSteel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d8258"/><stop offset=".5" stop-color="#5b6040"/><stop offset="1" stop-color="#393d28"/></linearGradient><linearGradient id="vkCigar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a0693a"/><stop offset=".5" stop-color="#7b4a25"/><stop offset="1" stop-color="#4c2b14"/></linearGradient><clipPath id="vkFace"><circle cx="20" cy="22" r="15"/></clipPath></defs><g class="say"><g><path fill="#c9576f" transform="translate(-4.6 4.2) rotate(-84 12 14)" d="M8 15 10 4l8 6z"/><path fill="#c9576f" transform="translate(4.6 4.2) rotate(84 28 14)" d="M32 15 30 4l-8 6z"/><circle fill="#e67a90" cx="20" cy="22" r="15"/><circle cx="13.5" cy="18.8" r="2" fill="#2a0f17"/><circle cx="26.5" cy="18.8" r="2" fill="#2a0f17"/><circle cx="14.2" cy="19.6" r=".5" fill="#ffb08a"/><circle cx="27.2" cy="19.6" r=".5" fill="#ffb08a"/><path fill="#c9576f" d="M10.4 15.4h7v4.1l-7-2.4z"/><path fill="#c9576f" d="M29.6 15.4h-7v4.1l7-2.4z"/><path d="M4 13h32v5.4C31 16.4 26 16 20 16S9 16.4 4 18.4z" fill="#8a2f47" fill-opacity=".45" clip-path="url(#vkFace)"/><path stroke="#571627" stroke-width="2.3" stroke-linecap="round" fill="none" d="M9.6 16.2 17 19"/><path stroke="#571627" stroke-width="2.3" stroke-linecap="round" fill="none" d="M30.4 16.2 23 19"/><g fill="none" stroke="#8a2f47" stroke-width=".7" stroke-linecap="round"><path d="M11.4 21.9q2 1 4-.1M28.6 21.9q-2 1-4-.1M18.7 18.6v2M21.3 18.6v2"/><path d="M29.7 21.6l2.2 5.2M29.6 24.4l2-.9M30.6 26.6l2-.9" stroke="#a63c55" stroke-width=".6"/></g><g><path d="M13 34.5c1.6-1.7 4-2 7-2h4.4l-.4 3.1c-3.6.5-8 .4-11-1.1z" fill="#3a0c17"/><path d="M14.2 34.4c1.4-1.1 3.4-1.3 5.8-1.3h3.7l-.3 1.9c-3 .4-6.6.3-9.2-.6z" fill="#f6e8d6"/><path d="M16.3 33.4v1.7M18.4 33.1v2.2M20.6 33.1v2.2" stroke="#3a0c17" stroke-width=".35"/></g><g><ellipse fill="#c9576f" cx="20" cy="27" rx="7.5" ry="5.5"/><ellipse cx="17.3" cy="27" rx="1.4" ry="2" fill="#8c3550"/><ellipse cx="22.7" cy="27" rx="1.4" ry="2" fill="#8c3550"/></g><g><g transform="translate(22.6 34) rotate(-9)"><circle cx="14.3" cy="0" r="5" fill="url(#vkGlow)" opacity=".55"/><path d="M0-1.25C1-1.5 2-1.55 3-1.55H13.4V1.55H3C2 1.55 1 1.5 0 1.25z" fill="url(#vkCigar)"/><path d="M3.8-1.6h2.3v3.2H3.8z" fill="#c8322a"/><path d="M3.8-1.6h.4v3.2h-.4zM5.7-1.6h.4v3.2h-.4z" fill="#f2b84b"/><path class="ember" d="M13.2-1.55h.9v3.1h-.9z"/><path d="M14-1.45c1.2-.1 1.9.5 1.9 1.4S15.2 1.4 14 1.4z" fill="#a9a19d"/></g></g></g><g><path d="M4.7 15.5c-.7 4-.5 8.5.5 13" fill="none" stroke="#6d6540" stroke-width="1.1" stroke-linecap="round"/><path d="M35.3 15.5c.7 3.6.6 7.2-.1 10.5" fill="none" stroke="#6d6540" stroke-width="1.1" stroke-linecap="round"/><path d="M3 14.6C2.6 3.6 10-2.6 20-2.6S37.4 3.6 37 14.6C31.5 13 26 12.6 20 12.6S8.5 13 3 14.6z" fill="url(#vkSteel)"/><path d="M7.2 6.6C9.4 2.2 13.4-.3 18-.8c-3.6 1.5-6.6 4.2-8.2 8z" fill="#fff" fill-opacity=".16"/><path d="M3 12.3C8 10.2 14 9.6 20 9.6s12 .6 17 2.7v-2.6C32 7.7 26 7 20 7S8 7.7 3 9.7z" fill="#2f3322"/><path d="M26.7 1.8l1.5 2.3M27.9 1.5l-.5 1.5M14.6 4.2l2.6-.8" stroke="#2f3322" stroke-width=".45" stroke-linecap="round"/><circle cx="24" cy="3.6" r="1" fill="#23261a"/><path d="M23 3.3a1.05 1.05 0 0 1 1.9-.3" fill="none" stroke="#a3a87c" stroke-width=".35"/><g transform="translate(29.4 7.2) rotate(13)"><rect x="-2" y="-3.6" width="4" height="5.6" rx=".5" fill="#f3e9d8"/><path d="M0-2.7C.4-2 1.3-1.5 1.3-.7c0 .8-.8.9-1.1.5L.5.7h-1l.3-.9c-.3.4-1.1.3-1.1-.5C-1.3-1.5-.4-2 0-2.7z" fill="#1c1210"/></g><path d="M26.6 7.6c4 .3 7.3 1 10.3 2.1l.1 2.6c-3-1.2-6.3-1.9-10.4-2.3z" fill="#2f3322"/><path d="M1.4 14.5C6.5 12.5 13 12 20 12s13.5.5 18.6 2.5c.5 1.5-.5 2.5-2 2.2C31.5 15.1 26 14.7 20 14.7s-11.5.4-16.6 2c-1.5.3-2.5-.7-2-2.2z" fill="#4b5035"/><path d="M2 14.5C7 12.8 13.3 12.3 20 12.3s13 .5 18 2.2" fill="none" stroke="#90956a" stroke-width=".45"/></g></g></svg>`;

let voice = null;
function grunt(i) { const b = sound.bus(); if (!b) return; if (!voice) { const g = b.ctx.createGain(); g.gain.value = 0.32; g.connect(b.sfx); voice = kit({ ...b, sfx: g }); } voice.play("grunt", 0, 1, [0.72, 0.8, 0.64][i % 3]); }

let close = null;
export function showTips(delay, tips) {
  close?.();
  return new Promise((done) => {
    const root = document.createElement("div"); root.className = "vk"; let n = -1, timer = 0;
    root.innerHTML = `<div class="vk-spot"></div><div class="vk-box off" role="dialog" aria-modal="true" aria-labelledby="vkT" aria-describedby="vkP">${PIG}<h2 id="vkT"></h2><p id="vkP"></p><div class="vk-foot"><span class="vk-dots" aria-hidden="true">${tips.map(() => "<i></i>").join("")}</span><button class="vk-skip">Ohita</button><button class="vk-next"></button></div></div>`;
    document.body.append(root);
    const $ = (q) => root.querySelector(q), spot = $(".vk-spot"), box = $(".vk-box"), next = $(".vk-next"), skip = $(".vk-skip");
    // Muu sivu ei ota vastaan painalluksia; vain vinkin oma kohde voi olla käytössä
    const lock = (live) => { for (const e of all(LOCK)) e.inert = !(live && e.matches(live)); };
    const mark = (cls) => { for (const t of tips) if (t.cls) document.body.classList.toggle(t.cls, t.cls === cls); };

    function place() {
      if (n < 0) return;
      const t = tips[n], side = val(t.side), W = innerWidth, H = innerHeight, pad = t.pad ?? 9, gap = 20, m = 12, w = box.offsetWidth, h = box.offsetHeight, r = typeof t.at === "function" ? [t.at(h)] : all(t.at).map((e) => e.getBoundingClientRect());
      const L = Math.max(6, Math.min(...r.map((q) => q.left)) - pad), R = Math.min(W - 6, Math.max(...r.map((q) => q.right)) + pad), T = Math.max(6, Math.min(...r.map((q) => q.top)) - pad), B = Math.min(H - 6, Math.max(...r.map((q) => q.bottom)) + pad);
      spot.style.cssText = `left:${L}px;top:${T}px;width:${R - L}px;height:${B - T}px;--r:${t.r || 22}px`;
      const c = (L + R) / 2, x = side === "left" ? L - gap - w : Math.max(m, Math.min(W - m - w, c - w / 2)), y = Math.max(m, Math.min(H - m - h, side === "left" ? (T + B - h) / 2 : side === "above" ? T - gap - h : B + gap));
      box.style.left = x + "px"; box.style.top = y + "px"; box.style.setProperty("--ax", Math.max(30, Math.min(w - 30, c - x)) + "px"); box.style.setProperty("--ay", (T + B) / 2 - y + "px"); box.style.setProperty("--from", side === "above" ? "-10px" : "10px");
      for (const s of ["above", "below", "left"]) box.classList.toggle(s, s === side);
    }
    function go(i) {
      if (i >= tips.length) return end(); const first = n < 0; n = i; const t = tips[n]; box.classList.add("off"); lock(t.live); mark(t.cls); clearTimeout(timer);
      timer = setTimeout(() => {
        $("h2").textContent = t.title; $("p").innerHTML = val(t.text); const last = n === tips.length - 1; next.textContent = last ? "Selvä" : "Seuraava"; skip.hidden = last;
        root.querySelectorAll(".vk-dots i").forEach((d, k) => d.classList.toggle("now", k === n));
        if (first) spot.style.transition = "none"; place(); if (first) { void spot.offsetWidth; spot.style.transition = ""; root.classList.add("on"); }
        box.classList.remove("off"); next.focus({ preventScroll: true }); grunt(n);
      }, first ? 0 : 130);
    }
    function end() {
      if (close !== end) return; close = null; clearTimeout(timer); for (const e of all(LOCK)) e.inert = false; mark();
      removeEventListener("resize", place); removeEventListener("keydown", key, true); removeEventListener("pointerdown", hold, true); root.classList.remove("on"); setTimeout(() => root.remove(), 260); done();
    }
    function key(e) {
      if (e.key === "Tab" || e.metaKey || e.ctrlKey || e.altKey) return;
      const own = document.activeElement?.closest(".vk-skip, .port, .bar button"), press = e.key === "Enter" || e.code === "Space";
      if (tips[n]?.keys?.test(e.key)) return;
      if (press && own) { e.stopImmediatePropagation(); return; }                       // painikkeen oma toiminto
      e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat || n < 0) return;
      if (press) go(n + 1); else if (e.key === "Escape") end();
    }
    const hold = (e) => { if (tips[n]?.aim && e.pointerType === "mouse" && !e.target.closest(".vk")) e.stopPropagation(); };
    close = end; next.addEventListener("click", () => go(n + 1)); skip.addEventListener("click", end);
    addEventListener("resize", place); addEventListener("keydown", key, true); addEventListener("pointerdown", hold, true);
    lock(false); timer = setTimeout(() => go(0), delay);                                // sivu on lukossa jo ennen ensimmäistä vinkkiä
  });
}

// Näyttää vinkit vain ensimmäisellä kerralla. tips voi olla funktio, joka laskee paikat vasta näytettäessä.
export async function tipOnce(key, tips, delay = 0) {
  const k = "possusota.tips." + key;
  try { if (localStorage.getItem(k)) return; } catch { return; }                         // yksityinen tila: ei näytetä joka pelissä
  await showTips(delay, typeof tips === "function" ? tips() : tips);
  try { localStorage.setItem(k, "1"); } catch { /* täynnä */ }
}
