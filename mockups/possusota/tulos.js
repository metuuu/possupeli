// Loppunäkymän esittely: kolme tulosta esimerkkivarusteilla. Näkymä itse on src/possusota/tulos.js.
// Sivu ei lue eikä muuta tallennettua peliä.
import * as THREE from "../../src/vendor/three.module.js";
import { sound } from "../../src/possusota/run.js";
import { loadTrack } from "../../src/possusota/musiikki.js";
import { RESULTS, createResult, onAnyKey } from "../../src/possusota/tulos.js";

const $ = (id) => document.getElementById(id), KEEP = ".mock, .mute, .pick";
const GEARS = {
  me: [["shotguns", "mortar", "helmet", "spikes"], ["broadside", "gatling", "plates"]],
  ai: [["broadside", "rifle", "harpoon", "helmet"], ["shotguns", "tesla", "smoke"]],
};
const R = new THREE.WebGLRenderer({ canvas: $("c"), antialias: true });
R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const made = {}; let now = null, layers = null, turn = 0;
const veil = (off) => $("veil").classList.toggle("off", off);

sound.claimMusic();
const music = Object.fromEntries(["voitto", "tappio"].map((id) => [id, loadTrack(id)]));
Promise.all(Object.values(music)).then(() => $("pick").classList.remove("wait"));
async function show(id) {
  const my = ++turn; sound.unlock(); layers?.to(-1, 0.01); veil(false);
  await Promise.all([music[RESULTS[id].track], new Promise((ok) => setTimeout(ok, 450))]); if (my !== turn) return;
  $("pick").classList.add("off"); document.querySelectorAll("#mock button").forEach((b) => b.setAttribute("aria-checked", b.dataset.r === id));
  now = made[id] = made[id] || createResult({ R, el: $("res"), id, gears: GEARS }); now.prepare();
  requestAnimationFrame((ms) => { layers = now.start(ms, music[RESULTS[id].track]); veil(true); });
}
document.querySelectorAll("button[data-r]").forEach((b) => b.addEventListener("click", () => show(b.dataset.r)));
onAnyKey(() => { // pelissä alkaisi uusi peli, täällä palataan valintaan
  if (!now?.ready()) return;
  now = null; const my = ++turn; layers?.to(-1, 0.01); veil(false);
  setTimeout(() => { if (my === turn) { $("res").classList.remove("play"); $("pick").classList.remove("off"); veil(true); } }, 450);
}, KEEP);
const mute = () => { $("muteBtn").setAttribute("aria-pressed", sound.prefs.muted); $("muteBtn").setAttribute("aria-label", sound.prefs.muted ? "Palauta äänet" : "Mykistä"); };
sound.onChange(mute); mute(); $("muteBtn").onclick = () => { sound.unlock(); sound.set("muted", !sound.prefs.muted); };
addEventListener("resize", () => now?.resize()); veil(true);
const loop = (ms) => { requestAnimationFrame(loop); now?.step(ms); }; requestAnimationFrame(loop);
