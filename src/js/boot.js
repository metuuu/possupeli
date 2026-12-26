// Aloitusnäkymä: lataus → nuoli → pelin valinta → peli.
// Lataa fontit, 3D-moottorin, fysiikan ja valikon musiikin sekä piirtää pöydän valmiiksi ennen kuin nuoli ilmestyy.
// Nuolen painallus on se käyttäjän ele, jonka jälkeen selain sallii äänen: valikon musiikki alkaa siitä.
// Tilat ovat #intro-elementin luokkia: menu = valikko auki, war = Possusota valittuna.
import * as sound from "./audio.js";
import { TRACKS, loadTrack, prepareTracks } from "../possusota/musiikki.js";
import { kit } from "../possusota/aseaanet.js";
import { gore, hard } from "../possusota/asetukset.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Buildin versio (?v=…): esiladataan täsmälleen samat osoitteet, joita moduulit myöhemmin tuovat.
const v = new URL(import.meta.url).search;
const WATCH = new URLSearchParams(location.search).has("katso");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const intro = $("intro"), gate = $("gate"), go = $("go"), modes = [$("mPeli"), $("mSota")];
// Loppuun pelatun ottelun jälkeen (run.js: toMenu) valikko aukeaa ilman nuolta ja Possusota on valmiiksi valittuna:
// pelaaja on jo painanut jotain, joten ääni on sallittu.
// Merkki luetaan kerran, joten sivun lataus uudelleen näyttää taas nuolen ja Possupelin.
const back = (() => { try { const b = sessionStorage.getItem("possupeli.back"); sessionStorage.removeItem("possupeli.back"); return b; } catch { return null; } })();
let ready = false, open = false, going = false, pick = 0;

// ---- Edistyminen: tiedostot tavuina, sitten fontit, pelin käynnistys ja valikon molemmat kappaleet ----
const WEIGHT = { scripts: 0.4, fonts: 0.05, game: 0.1, music: 0.45 };
const done = { scripts: 0, fonts: 0, game: 0, music: 0 };
let shown = 0;
function progress(part, f) {
  done[part] = Math.max(done[part], Math.min(1, f));
  const p = Object.keys(WEIGHT).reduce((s, k) => s + WEIGHT[k] * done[k], 0);
  if (p <= shown) return;
  shown = p;
  gate.style.setProperty("--p", p.toFixed(3));
  $("gateBar").setAttribute("aria-valuenow", Math.round(p * 100));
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
  Promise.all(['800 40px "Baloo 2"', '700 16px "Baloo 2"', '400 16px Signika', '600 16px Signika'].map((f) => document.fonts.load(f))),
  sleep(3000),
]).catch(() => {}).then(() => progress("fonts", 1));

let game = null, run = null;
async function load() {
  try {
    await Promise.all([
      preload([["../vendor/three.module.js", 1.15e6], ["../vendor/cannon-es.js", 3.5e5]].map(([p, n]) => [new URL(p + v, import.meta.url), n])),
      fonts,
    ]);
    // main.js rakentaa pöydän ja possut ja piirtää ensimmäisen kuvan; run.js on Possusodan yksi peli
    [game, run] = await Promise.all([import("./main.js" + v), import("../possusota/run.js" + v)]);
    progress("game", 1);
    // Molemmat sovitukset valmiiksi, jotta kumpikin peli soi heti valittaessa. Takaraja vain jumiutumisen varalta.
    if (!WATCH) await Promise.race([menuTracks, sleep(30000)]);
    progress("music", 1);
    await sleep(reduce ? 0 : 380); // annetaan täyttymisen valmistua ennen kuin palkki kutistuu nuoleksi
    ready = true;
    if (back) {
      $("gateBar").removeAttribute("role"); enter({ type: "back" });
      for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => sound.unlock(), { capture: true });   // jos selain silti odottaa painallusta
      return;
    }
    gate.classList.add("ready"); gate.disabled = false; gate.setAttribute("aria-label", "Jatka");
    $("gateBar").removeAttribute("role"); intro.classList.add("can-enter");
    gate.focus({ preventScroll: true });
  } catch (e) {
    console.error(e);
    $("introErr").hidden = false; gate.hidden = true;
  }
}
$("introRetry").addEventListener("click", () => location.reload());

// ---- Valikon musiikki: sama kappale kahtena sovituksena, jotka soivat tahdilleen yhtä aikaa ----
// Molemmat piirretään yhtä aikaa latauksen aikana. Takarajasta myöhästynyt liittyy samaan kohtaan kappaletta.
const BEAT = 60 / TRACKS.arena.bpm, FADE = 0.9, LEVEL = 0.7, ID = ["vanilla", "arena"];
const music = [null, null];
let layers = null;
intro.style.setProperty("--beat", BEAT);
function play() {
  if (!open || going || WATCH) return;
  const have = music[pick] ? pick : music[1 - pick] ? 1 - pick : -1;
  if (have < 0) return;
  if (!layers) layers = sound.playLayers(music, LEVEL, have); else layers.to(have, BEAT / 2, FADE);
}
const share = [0, 0];
function drawn(i, f) { share[i] = f; progress("music", (share[0] + share[1]) / 2); }
async function track(i) {
  const b = await loadTrack(ID[i], (f) => drawn(i, f));
  drawn(i, 1);
  music[i] = b;
  if (!going) layers?.add(i, b);
  play();
}
const menuTracks = WATCH ? null : Promise.all([0, 1].map((i) => track(i).catch(console.error)));
// Possusota valittuna: kaupan ja taistelun musiikin piirto alkaa jo valikossa, mutta vasta kypärän pudottua
let ahead = 0;
function prepareSota() { ahead ||= setTimeout(() => menuTracks.then(() => { if (!going) return prepareTracks(); }).catch(console.error), 2500); }

// ---- Valinta ----
// Kypärä kumahtaa päähän ja possu murahtaa: [ms, ääni, panorointi, voima, sävelkorkeus]
const HELMET = [[190, "thud", 0, 1], [190, "plate", 0, 1], [390, "grunt", 0, 1, 0.72], [590, "grunt", 0, 1, 0.58]];
let pig = null, grunts = [];                              // samat äänet kuin taistelussa, mutta valikkoon sopivalla tasolla
function helmet() {
  // väylä haetaan vasta soittohetkellä: ensimmäisellä painalluksella ääni on vielä käynnistymässä
  grunts = HELMET.map(([ms, ...a]) => setTimeout(() => {
    const b = sound.bus(); if (!b) return;
    if (!pig) { const g = b.ctx.createGain(); g.gain.value = 0.42; g.connect(b.sfx); pig = kit({ ...b, sfx: g }); }
    pig.play(...a);
  }, ms));
}
function choose(i, first = false) {
  if (going || (pick === i && !first)) return;
  pick = i; intro.classList.toggle("war", !!i);
  modes.forEach((m, k) => { m.setAttribute("aria-checked", k === i); m.tabIndex = k === i ? 0 : -1; });
  play();
  grunts.forEach(clearTimeout); if (i) { helmet(); prepareSota(); }
}
modes.forEach((m, i) => m.addEventListener("click", () => choose(i)));

// ---- Nuoli avaa valikon; mikä tahansa painallus kelpaa ----
function enter(e) {
  open = true; intro.classList.remove("can-enter");
  if (WATCH) { sound.start(); begin(); return; }
  sound.claimMusic(); sound.start();
  intro.classList.add("menu"); choose(back ? 1 : 0, true);
  if (e.type === "keydown") go.focus({ preventScroll: true }); else gate.blur();
}
intro.addEventListener("click", (e) => { if (ready && !open) enter(e); });
// Rekisteröidään ennen peliä (main.js), jotta sama painallus ei ehdi heittää possuja
addEventListener("keydown", (e) => {
  if (!ready || going || e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
  if (!open) {
    if (["Tab", "Shift", "Escape"].includes(e.key)) return;
    e.preventDefault(); e.stopImmediatePropagation(); enter(e); return;
  }
  if (e.key === "Enter" && [document.body, modes[pick]].includes(document.activeElement)) { e.preventDefault(); e.stopImmediatePropagation(); start(); return; }
  const i = { ArrowLeft: 0, ArrowUp: 0, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (i === undefined) return;
  e.preventDefault(); choose(i);
  if (modes.includes(document.activeElement)) modes[i].focus();
});

// ---- Peliin ----
function begin() {
  going = true;
  game.begin();
  intro.classList.add("out");
  document.body.classList.remove("intro-on");
  setTimeout(() => intro.remove(), reduce ? 0 : 550);
}
function start() {
  if (!open || going) return;
  grunts.forEach(clearTimeout);
  if (!pick) { sound.releaseMusic(); begin(); return; }
  going = true;
  run.newRun(); run.setPlaying();
  sound.fadeMusic(0.4); intro.classList.add("leaving");
  setTimeout(() => (location.href = "possusota.html"), reduce ? 0 : 420);
}
go.addEventListener("click", start);
addEventListener("pageshow", (e) => { if (e.persisted && going && pick) location.reload(); });

// ---- Äänet päällä / pois ja valitun pelin säännöt ----
function renderSound() {
  const on = !sound.prefs.muted;
  $("introSound").setAttribute("aria-pressed", on);
  $("introSoundTxt").textContent = on ? " päällä" : " pois";
}
sound.onChange(renderSound);
renderSound();
$("introSound").addEventListener("click", () => sound.set("muted", !sound.prefs.muted));
// ---- Clauden taso ja veri: näkyvät vain, kun Possusota on valittuna ----
for (const [id, pref, off, on] of [["introHard", hard, " normaali", " vaikea"], ["introGore", gore, " pois", " päällä"]]) {
  const draw = () => { $(id).setAttribute("aria-pressed", pref.on); $(id + "Txt").textContent = pref.on ? on : off; };
  draw(); $(id).addEventListener("click", () => { pref.set(!pref.on); draw(); });
}
$("introRules").addEventListener("click", () => $(pick ? "rulesSota" : "rules").showModal());
for (const d of [$("rules"), $("rulesSota")]) d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) d.close(); });

load();
