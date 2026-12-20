// Aloitusnäkymä. Lataa fontit, 3D-moottorin ja fysiikan sekä piirtää pöydän valmiiksi ennen kuin pelin voi aloittaa.
// Aloita-painallus on se käyttäjän ele, jonka jälkeen selain sallii äänen: musiikki alkaa heti.
import * as sound from "./audio.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Buildin versio (?v=…): esiladataan täsmälleen samat osoitteet, joita moduulit myöhemmin tuovat.
const v = new URL(import.meta.url).search;
const WATCH = new URLSearchParams(location.search).has("katso");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const intro = $("intro"), btn = $("introStart"), fill = $("introFill");
if (WATCH) $("introTxt").textContent = "Katso ottelu";

// ---- Edistyminen: tiedostot tavuina, sitten fontit ja pelin käynnistys ----
const WEIGHT = { scripts: 0.7, fonts: 0.1, game: 0.2 };
const done = { scripts: 0, fonts: 0, game: 0 };
let shown = 0;
function progress(part, f) {
  done[part] = Math.max(done[part], Math.min(1, f));
  const p = Object.keys(WEIGHT).reduce((s, k) => s + WEIGHT[k] * done[k], 0);
  if (p <= shown) return;
  shown = p;
  fill.style.setProperty("--p", p.toFixed(3));
  fill.setAttribute("aria-valuenow", Math.round(p * 100));
}

// files: [osoite, arvioitu koko tavuina] – palvelin ei aina kerro kokoa (pakattu siirto).
async function preload(list) {
  const files = list.map(([, guess]) => ({ got: 0, total: 0, guess }));
  const update = () => {
    const total = files.reduce((s, f) => s + Math.max(f.total || f.guess, f.got), 0);
    progress("scripts", files.reduce((s, f) => s + f.got, 0) / total);
  };
  await Promise.all(list.map(async ([url], i) => {
    const f = files[i], r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    // Pakatusta vastauksesta luetaan purettuja tavuja: silloin käytetään arviota.
    const len = +r.headers.get("content-length") || 0, packed = (r.headers.get("content-encoding") || "identity") !== "identity";
    f.total = len && !packed ? len : f.guess;
    if (r.body) {
      const reader = r.body.getReader();
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        f.got += value.length; update();
      }
    } else f.got = (await r.arrayBuffer()).byteLength;
    f.total = f.got; update();
  }));
}

const fonts = Promise.race([
  Promise.all(['800 40px "Baloo 2"', '400 16px Inter', '600 16px Inter', '800 16px Inter'].map((f) => document.fonts.load(f))),
  sleep(3000),
]).catch(() => {}).then(() => progress("fonts", 1));

let game = null, started = false;
async function load() {
  try {
    await Promise.all([
      preload([["../vendor/three.module.js", 1.15e6], ["../vendor/cannon-es.js", 3.5e5]].map(([p, n]) => [new URL(p + v, import.meta.url), n])),
      fonts,
    ]);
    game = await import("./main.js" + v); // rakentaa pöydän ja possut ja piirtää ensimmäisen kuvan
    progress("game", 1);
    await sleep(reduce ? 0 : 380); // annetaan täyttymisen valmistua ennen kuin painike vaihtuu
    btn.classList.add("ready");
    btn.disabled = false;
    btn.removeAttribute("aria-label");
    for (const a of ["role", "aria-label", "aria-valuenow", "aria-valuemin", "aria-valuemax"]) fill.removeAttribute(a);
    btn.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    $("introErr").hidden = false;
    $("introTxt").textContent = "Yritä uudelleen";
    btn.classList.add("ready", "retry");
    btn.disabled = false;
    btn.removeAttribute("aria-label");
    for (const a of ["role", "aria-label", "aria-valuenow", "aria-valuemin", "aria-valuemax"]) fill.removeAttribute(a);
    fill.style.setProperty("--p", 1);
  }
}

function start() {
  if (!btn.classList.contains("ready") || started) return;
  if (btn.classList.contains("retry")) { location.reload(); return; }
  started = true;
  sound.start();
  game.begin();
  intro.classList.add("out");
  document.body.classList.remove("intro-on");
  setTimeout(() => intro.remove(), reduce ? 0 : 550);
}
btn.addEventListener("click", start);

// ---- Äänet päällä / pois ja säännöt jo ennen aloitusta ----
function renderSound() {
  const on = !sound.prefs.muted;
  $("introSound").setAttribute("aria-pressed", on);
  $("introSoundTxt").textContent = on ? "Äänet päällä" : "Äänet pois";
}
sound.onChange(renderSound);
renderSound();
$("introSound").addEventListener("click", () => sound.set("muted", !sound.prefs.muted));
const rules = $("rules");
$("introRules").addEventListener("click", () => rules.showModal());
rules.addEventListener("click", (e) => { if (e.target === rules || e.target.closest("[data-close]")) rules.close(); });
rules.addEventListener("close", () => { if (intro.isConnected && btn.classList.contains("ready")) btn.focus({ preventScroll: true }); });

load();
