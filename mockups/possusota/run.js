// Yksi peli: rahakierros → kauppa → taistelu, kunnes toisen sydämet loppuvat.
// Tila on selaimen muistissa, joten sivun lataus tai vaihe ei kadota peliä.
import { GEAR } from "./gear.js";
import * as sound from "../../src/js/audio.js";

const KEY = "possusota.run", SEEN = "possusota.playing";
const PAGES = { money: "possusota.html", shop: "possusota-kauppa.html", fight: "possusota-taistelu.html", over: "possusota-taistelu.html" };
export const TURNS = 2;          // vuoroja rahakierroksella, kumpikin
export const FIGHT_TURNS = 6;    // vuoroja taistelussa, kumpikin
export const HEARTS = 3;
// Palkka maksetaan rahakierroksen jälkeen, joten huonokin kierros jättää jotain ostettavaa.
// Sydämissä jäljessä oleva puoli saa lisää.
const PAY = 12, BEHIND = 8;
export const REROLL = 2;
export const wages = (run, side) => PAY + BEHIND * Math.max(0, run.hearts[side === "me" ? "ai" : "me"] - run.hearts[side]);
// Aseet lisääntyvät joka kierroksella, joten possutkin kestävät enemmän
export const hpAt = (round) => 12 + 9 * (round - 1);
export const BELT_HP = 5, HELMET_HP = 8;
export const pigHp = (round, gear) => hpAt(round) + (gear.includes("belt") ? BELT_HP : 0);
export const NAMES = { me: ["Kinkku", "Pekoni"], ai: ["Nakki", "Lenkki"] };
export const WEAPON_SLOTS = ["Kärsä", "Selkä", "Kylki", "Sorkat", "Häntä"];
export const isWeapon = (id) => GEAR[id].kind === "ase";

const store = { get: (s, k) => { try { return s.getItem(k); } catch { return null; } }, set: (s, k, v) => { try { s.setItem(k, v); } catch { /* yksityinen tila */ } } };
export function load() {
  try {
    const r = JSON.parse(store.get(localStorage, KEY));
    return r?.v === 1 && PAGES[r.phase] ? r : null;
  } catch { return null; }
}
export const save = (run) => store.set(localStorage, KEY, JSON.stringify(run));
export function newRun() {
  const team = () => [{ gear: ["broadside"] }, { gear: ["broadside"] }];
  const run = { v: 1, phase: "money", round: 1, hearts: { me: HEARTS, ai: HEARTS }, coins: { me: 0, ai: 0 }, pigs: { me: team(), ai: team() }, money: null, offers: null, reroll: REROLL, starter: "me" };
  save(run); return run;
}
// Onko peli kesken tässä välilehdessä (aloitusnäkymää ei näytetä joka kierroksella)
export const playing = () => store.get(sessionStorage, SEEN) === "1";
export const setPlaying = () => store.set(sessionStorage, SEEN, "1");

// Sivun peitto häivytetään, kun ensimmäinen kuva on piirretty
export const reveal = () => requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("veil").classList.add("off")));
export function go(run, phase) {
  run.phase = phase; save(run);
  document.getElementById("veil").classList.remove("off");
  setTimeout(() => location.replace(PAGES[phase]), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320);
}
// Palauttaa kesken olevan pelin, jos ollaan sen oikealla sivulla, muuten ohjaa sinne
export function enter(...phases) {
  const run = load();
  if (run && phases.includes(run.phase)) { setPlaying(); return run; }
  location.replace(run && playing() ? PAGES[run.phase] : PAGES.money);
  return null;
}

// ---- Tavarat ----
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const refund = (id) => Math.floor(GEAR[id].price / 2);
// Viisi tavaraa: asetta ei tarjota, jos joukkueella on se jo, eikä lisäosaa, joka on molemmilla. Aina vähintään kaksi asetta ja jotain halpaa.
export function rollOffers(pigs) {
  const ids = shuffle(Object.keys(GEAR));
  const weapons = ids.filter((id) => isWeapon(id) && !pigs.some((p) => p.gear.includes(id)));
  const augs = ids.filter((id) => !isWeapon(id) && !pigs.every((p) => p.gear.includes(id)));
  const n = Math.min(weapons.length, 2 + Math.floor(Math.random() * 2)), out = [...weapons.slice(0, n), ...augs.slice(0, 5 - n)];
  if (!out.some((id) => GEAR[id].price <= 9)) {
    const cheap = augs.slice(5 - n).find((id) => GEAR[id].price <= 9);
    if (cheap) out[out.length - 1] = cheap;
  }
  return shuffle(out);
}
// Mitä uusi tavara syrjäyttää possulta: sama paikka aseissa, vanhin lisäosista
export function replaces(pig, id) {
  if (isWeapon(id)) return pig.gear.find((g) => isWeapon(g) && GEAR[g].slot === GEAR[id].slot) || null;
  const augs = pig.gear.filter((g) => !isWeapon(g));
  return augs.length >= 2 ? augs[0] : null;
}
export const costOf = (pig, id) => { const old = replaces(pig, id); return GEAR[id].price - (old ? refund(old) : 0); };
// Osto: palauttaa { old, cost } tai null, jos rahat eivät riitä. Vanhasta saa puolet takaisin.
export function buy(run, side, i, id) {
  const pig = run.pigs[side][i], old = replaces(pig, id), cost = costOf(pig, id);
  if (run.coins[side] < cost || pig.gear.includes(id)) return null;
  if (old) pig.gear.splice(pig.gear.indexOf(old), 1);
  pig.gear.push(id); run.coins[side] -= cost;
  return { old, cost };
}

// Ensimmäinen heitto on etu. Sen saa sydämissä jäljessä oleva, tasatilanteessa heikommin varustettu.
export function whoStarts(run) {
  const { me, ai } = run.hearts; if (me !== ai) return me < ai ? "me" : "ai";
  const worth = (side) => run.pigs[side].flatMap((p) => p.gear).reduce((a, id) => a + GEAR[id].price, 0);
  return worth("me") <= worth("ai") ? "me" : "ai";
}

// ---- Clauden ostokset: samat hinnat, sama arvonta ----
export function claudeShops(run) {
  const pigs = run.pigs.ai;
  const worth = (i, id) => {
    const p = pigs[i], guns = p.gear.filter(isWeapon).length, old = replaces(p, id);
    if (p.gear.includes(id)) return -1;
    if (!isWeapon(id)) return old ? -1 : 4 + (guns >= 2 ? 3 : 0) + (id === "helmet" ? 2 : 0);
    if (old) return GEAR[id].price > GEAR[old].price + 3 ? 5 : -1;
    return 8 + GEAR[id].price * 0.27 - guns * 2;
  };
  let offers = rollOffers(pigs), price = REROLL;
  for (let k = 0; k < 12; k++) {
    const best = offers.flatMap((id) => [0, 1].map((i) => ({ id, i, w: worth(i, id) }))).filter((o) => o.w > 0 && costOf(pigs[o.i], o.id) <= run.coins.ai).sort((a, b) => b.w - a.w)[0];
    if (best) { buy(run, "ai", best.i, best.id); offers = offers.filter((id) => id !== best.id); }
    else if (run.coins.ai >= price + 9 && price <= 4) { run.coins.ai -= price++; offers = rollOffers(pigs); }
    else break;
  }
}

// ---- Yhteiset pienet osat ----
const HEART = "M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z";
export function drawHearts(el, n) {
  el.setAttribute("aria-label", `Sydämiä ${n}/${HEARTS}`);
  el.innerHTML = [0, 1, 2].map((i) => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${i < n ? "on" : ""}"><path d="${HEART}"/></svg>`).join("");
}
// Äänet jatkuvat vaiheesta toiseen; selain voi vaatia ensin painalluksen
export function startSound() {
  sound.start();
  for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => sound.unlock(), { capture: true });
  const b = document.getElementById("muteBtn"); if (!b) return;
  const draw = () => { b.setAttribute("aria-pressed", sound.prefs.muted); b.setAttribute("aria-label", sound.prefs.muted ? "Palauta äänet" : "Mykistä"); };
  sound.onChange(draw); draw();
  b.addEventListener("click", () => sound.set("muted", !sound.prefs.muted));
}
export { sound };
