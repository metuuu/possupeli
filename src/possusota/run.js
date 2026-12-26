// Yksi peli: raha-areena ja yhteinen kauppa → taistelu. Taistelun voittaja voittaa pelin.
// Tila on selaimen muistissa vain siksi, että vaiheet ovat eri sivuja. Kesken jäänyttä peliä ei jatketa: valikosta alkaa aina uusi.
import * as sound from "../js/audio.js";
import { loadTrack, prepareTracks } from "./musiikki.js";
import { ARENAS } from "./areenat.js";

const KEY = "possusota.run", SEEN = "possusota.playing";
const PAGES = { market: "possusota.html", fight: "possusota-taistelu.html", over: "possusota-taistelu.html" };

const store = { get: (s, k) => { try { return s.getItem(k); } catch { return null; } }, set: (s, k, v) => { try { s.setItem(k, v); } catch { /* yksityinen tila */ } } };
export function load() {
  try {
    const r = JSON.parse(store.get(localStorage, KEY));
    return r?.v === 4 && PAGES[r.phase] ? r : null;
  } catch { return null; }
}
export const save = (run) => store.set(localStorage, KEY, JSON.stringify(run));
export function newRun() {
  // areena arvotaan, mutta ei samaa kuin viimeksi
  const last = load()?.arena, free = ARENAS.filter((a) => a.id !== last), arena = free[Math.floor(Math.random() * free.length)].id;
  const run = { v: 4, phase: "market", arena };           // possut varusteineen lisätään taisteluun lähtiessä
  save(run); return run;
}
// Onko peli kesken tässä välilehdessä (aloitusnäkymää ei näytetä joka kierroksella)
export const playing = () => store.get(sessionStorage, SEEN) === "1";
export const setPlaying = () => store.set(sessionStorage, SEEN, "1");

// Pelin sivuille tullaan vain valikosta ja toisilta pelin sivuilta. Sivun lataus uudelleen tai suora osoite vie
// aloitusvalikkoon.
// ?v= -harjoitusasetelmat latautuvat paikallaan.
const page = location.pathname.split("/").pop().replace(/\.html$/, "") + ".html";
if (Object.values(PAGES).includes(page) && !new URLSearchParams(location.search).has("v")
  && (performance.getEntriesByType("navigation")[0]?.type === "reload" || !(load() && playing()))) {
  location.replace("./");
  await new Promise(() => {});                            // sivu vaihtuu: peliä ei enää käynnistetä
}

// Sivun peitto häivytetään, kun ensimmäinen kuva on piirretty
export const reveal = () => requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("veil").classList.add("off")));
function leave(url) {
  sound.fadeMusic(0.3); document.getElementById("veil").classList.remove("off");
  setTimeout(() => location.replace(url), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320);
}
export function go(run, phase) { run.phase = phase; save(run); leave(PAGES[phase]); }
// Loppuun pelatun ottelun jälkeen valikko aukeaa suoraan ilman nuolta, Possusota valittuna (boot.js)
export const toMenu = () => { store.set(sessionStorage, "possupeli.back", "1"); leave("./"); };
// Palauttaa pelin, jos ollaan sen oikealla sivulla, muuten ohjaa sinne
export function enter(...phases) {
  const run = load();
  if (run && phases.includes(run.phase)) { setPlaying(); return run; }
  location.replace(run && playing() ? PAGES[run.phase] : PAGES.market);
  return null;
}

// ---- Yhteiset pienet osat ----
// Äänet jatkuvat vaiheesta toiseen; selain voi vaatia ensin painalluksen
// Tasot on mitattu pelin ulostulosta (LUFS): kauppa −30, taistelu −25, voitto −27, tappio −30
export const LEVEL = { kauppa: 0.62, taistelu: 0.85, voitto: 0.8, tappio: 0.62 };
export function startSound(track) { // track puuttuu, kun sivu soittaa kappaleensa itse
  sound.claimMusic(); sound.start();
  (track ? loadTrack(track).then((b) => { sound.playLoop(b, LEVEL[track]); }) : Promise.resolve()).then(prepareTracks);
  for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => sound.unlock(), { capture: true });
  const b = document.getElementById("muteBtn"); if (!b) return;
  const draw = () => { b.setAttribute("aria-pressed", sound.prefs.muted); b.setAttribute("aria-label", sound.prefs.muted ? "Palauta äänet" : "Mykistä"); };
  sound.onChange(draw); draw();
  b.addEventListener("click", () => sound.set("muted", !sound.prefs.muted));
}
export { sound };
