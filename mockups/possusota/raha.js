// Rahakierros: tavallinen noppapeli Claudea vastaan, mutta pisteet ovat kolikoita ja vuoroja on kaksi.
import * as game from "../../src/js/main.js";
import { prepareTracks } from "./musiikki.js";
import { load, save, newRun, go, reveal, playing, setPlaying, TURNS, REROLL, wages, sound } from "./run.js";

const $ = (id) => document.getElementById(id);
let run = load();

function pips(G) {
  [0, 1].forEach((i) => {
    const used = TURNS - G.left[i], on = !G.over && G.p === i;
    $("pips" + i).setAttribute("aria-label", `Vuoroja jäljellä ${G.left[i]}`);
    $("pips" + i).innerHTML = Array.from({ length: TURNS }, (_, k) => `<i class="${k < used ? "used" : k === used && on ? "now" : ""}"></i>`).join("");
  });
}
const keep = (G) => { run.money = { s: [...G.s], left: [...G.left], p: G.p }; save(run); };
function play() {
  setPlaying();
  $("roundNo").textContent = run.round;
  document.body.classList.remove("intro-on");
  sound.start();
  setTimeout(prepareTracks, 2500);                        // kaupan ja taistelun musiikki valmiiksi
  game.begin({
    turns: TURNS,
    state: run.money || { s: [run.coins.me, run.coins.ai], left: [TURNS, TURNS], p: 0 },
    onRender: pips,
    onTurn: keep,
    onEnd(G) {
      run.pay = { me: wages(run, "me"), ai: wages(run, "ai") };
      run.coins = { me: G.s[0] + run.pay.me, ai: G.s[1] + run.pay.ai }; run.money = null; run.offers = null; run.reroll = REROLL;
      run.phase = "shop"; save(run);
      setTimeout(() => go(run, "shop"), 1100);
    },
    onNew() { run = newRun(); location.reload(); },
  });
}

if (run && playing()) {
  if (run.phase === "money") { play(); reveal(); } else go(run, run.phase);
} else {
  // aloitusnäkymä: kesken jäänyttä peliä voi jatkaa
  const old = run && run.phase !== "over";
  $("intro").hidden = false;
  if (old) { $("introTxt").textContent = "Jatka"; $("introNew").hidden = false; }
  const start = (fresh) => {
    if (fresh) run = newRun();
    sound.start(); setPlaying();
    if (run.phase !== "money") { go(run, run.phase); return; }
    $("intro").classList.add("out"); setTimeout(() => $("intro").remove(), 500);
    play();
  };
  $("introStart").addEventListener("click", () => start(!old));
  $("introNew").addEventListener("click", () => start(true));
  reveal(); $("introStart").focus({ preventScroll: true });
}
