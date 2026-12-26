// Äänet ja musiikki. Kaikki syntetisoidaan Web Audio -rajapinnalla: ei äänitiedostoja.
// Törmäykset: modaalisynteesi (vaimenevat ominaistaajuudet + iskun kohina), voimakkuus ja kirkkaus iskunopeuden mukaan.
// Musiikki: kaksi silmukkaa soivat koko ajan; vuoro määrää kumpi kuuluu (sinä: Ilta-lounge, Claude: Possupolkka).

const store = {
  get(k, d) { try { const v = localStorage.getItem("possupeli." + k); return v === null ? d : v === "1"; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("possupeli." + k, v ? "1" : "0"); } catch { /* yksityinen tila */ } },
};
export const prefs = { sfx: store.get("sfx", true), music: store.get("music", true), muted: store.get("muted", false) };

let ctx = null, master, sfx, mus, duckG, noiseBuf;
const SFX = 0.8, MUSIC = 0.27; // äänitehosteiden ja musiikin tasot
const tracks = {}; // nimi -> { gain, timer, step, next }
let turnTrack = "ilta";
let ownMusic = true, musicK = 1, loop = null; // sivu voi soittaa omaa silmukkaansa näiden raitojen sijasta
const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const changed = () => listeners.forEach((fn) => fn(prefs));

// Rakentaa äänimoottorin. Selain sallii äänen vasta käyttäjän eleen jälkeen, joten tämä kutsutaan eleestä.
function prepare() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
    master = ctx.createGain(); master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.connect(master);
    duckG = ctx.createGain(); duckG.connect(master);
    mus = ctx.createGain(); mus.connect(duckG);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const name of Object.keys(TRACKS)) {
      const g = ctx.createGain(); g.gain.value = name === turnTrack ? 1 : 0; g.connect(mus);
      tracks[name] = { gain: g, timer: 0, step: 0, next: 0 };
    }
    document.addEventListener("visibilitychange", () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend(); else ctx.resume();
    });
    apply();
  }
  return true;
}
export function unlock() {
  if (!prepare()) return false;
  if (ctx.state === "suspended" && !document.hidden) ctx.resume();
  return true;
}
// Aloita peli: ääni käyntiin ja musiikki nousee pehmeästi.
export function start() {
  if (!prepare()) return;
  const t = ctx.currentTime, g = mus.gain;
  g.cancelScheduledValues(t); g.setValueAtTime(0, t);
  if (prefs.music) g.setTargetAtTime(MUSIC * musicK, t + 0.05, 0.45);
  ctx.resume();
}
const ready = () => ctx && ctx.state === "running";
// Muille äänimoduuleille: tehosteiden väylä, tai null kun mitään ei kuuluisi.
export const bus = () => (ready() && prefs.sfx && !prefs.muted ? { ctx, sfx, noise: noiseBuf } : null);

function apply() {
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(prefs.muted ? 0 : 1, t, 0.03);
  sfx.gain.setTargetAtTime(prefs.sfx ? SFX : 0, t, 0.03);
  mus.gain.setTargetAtTime(prefs.music ? MUSIC * musicK : 0, t, 0.15);
  if (prefs.music) startMusic(); else setTimeout(() => { if (!prefs.music) stopMusic(); }, 600);
}
export function set(key, value) {
  prefs[key] = value; store.set(key, value);
  apply(); changed();
}

const now = () => ctx.currentTime + 0.01;
const rnd = (a) => 1 + (Math.random() - 0.5) * a;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(f, t, d, peak, dest, type = "sine", a = 0.0015) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  env(g, t, a, peak, d); o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + a + d + 0.05);
  return o;
}
function noise(t, d, peak, dest, type, f, q = 1) {
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  env(g, t, 0.001, peak, d); s.connect(fl); fl.connect(g); g.connect(dest);
  s.start(t, Math.random() * 0.4); s.stop(t + d + 0.05);
  return fl;
}
function lp(f, dest = sfx) { const b = ctx.createBiquadFilter(); b.type = "lowpass"; b.frequency.value = f; b.connect(dest); return b; }

// ---- Törmäykset (k = 0..1) ----
function hitTable(k, t, pig) {
  const amp = 0.06 + 0.8 * k ** 1.4, out = lp(1600 + 5200 * k), f0 = (pig ? 1480 : 1320) * rnd(0.06);
  for (const [r, a, d] of [[1, 1, 0.05], [2.32, 0.55, 0.032], [4.25, 0.28, 0.02], [6.63, 0.14, 0.012]])
    tone(f0 * r, t, d * (0.6 + 0.7 * k), amp * a * 0.32, out);
  noise(t, 0.012 + 0.02 * k, amp * 0.55, out, "bandpass", 900 + 1600 * k, 1.1);
  const body = tone(120 + 40 * k, t, 0.07 + 0.06 * k, amp * 0.7, sfx);
  body.frequency.exponentialRampToValueAtTime(70, t + 0.12);
}
function hitPigs(k, t) {
  const amp = 0.05 + 0.75 * k ** 1.3, out = lp(3200 + 7000 * k);
  for (const f0 of [2150 * rnd(0.05), 2520 * rnd(0.05)])
    for (const [r, a, d] of [[1, 1, 0.06], [1.58, 0.6, 0.045], [2.37, 0.35, 0.03], [3.4, 0.2, 0.018]])
      tone(f0 * r, t, d * (0.6 + 0.6 * k), amp * a * 0.2, out);
  noise(t, 0.006, amp * 0.6, out, "highpass", 2600);
}
function hitRim(k, t) {
  const amp = 0.05 + 0.6 * k ** 1.3, f0 = 1240 * rnd(0.03), out = lp(4000 + 6000 * k);
  for (const [r, a, d] of [[1, 1, 0.55], [2.76, 0.55, 0.36], [5.4, 0.3, 0.2], [8.93, 0.16, 0.12]])
    tone(f0 * r, t, d * (0.5 + 0.6 * k), amp * a * 0.24, out);
  noise(t, 0.005, amp * 0.5, out, "highpass", 4000);
  hitTable(k * 0.4, t, 1);
}
// kind: "table" | "pigs" | "rim"; k: iskun voimakkuus 0..1; pig: kumpi possu (sävelkorkeus)
export function hit(kind, k, pig = 0) {
  if (!ready() || !prefs.sfx || prefs.muted) return;
  const t = now(), v = Math.max(0, Math.min(1, k));
  if (kind === "pigs") hitPigs(v, t); else if (kind === "rim") hitRim(v, t); else hitTable(v, t, pig);
}

// ---- Pelin merkkiäänet ----
function marimba(m, t, peak, dest = sfx) {
  const f = mtof(m), out = lp(5000, dest);
  tone(f, t, 0.5, peak, out); tone(f * 4, t, 0.09, peak * 0.3, out); tone(f * 9.9, t, 0.03, peak * 0.12, out);
  noise(t, 0.008, peak * 0.25, out, "bandpass", f * 2, 2);
}
function vib(m, t, peak, d = 1.4, dest = sfx) {
  const f = mtof(m);
  tone(f, t, d, peak, dest); tone(f * 4, t, d * 0.25, peak * 0.15, dest);
}
function coin(f, t, peak) {
  for (const [r, a, d] of [[1, 1, 0.28], [2.4, 0.45, 0.16], [5.2, 0.25, 0.08]]) tone(f * r, t, d, peak * a, sfx);
}
function whoosh(t, d, from, to, peak) {
  const fl = noise(t, d, peak, sfx, "bandpass", from, 2.2);
  fl.frequency.exponentialRampToValueAtTime(to, t + d);
}
function oink(t, peak) {
  const o = ctx.createOscillator(), g = ctx.createGain(), mix = ctx.createGain();
  o.type = "sawtooth"; o.frequency.setValueAtTime(58, t); o.frequency.linearRampToValueAtTime(44, t + 0.26);
  o.connect(mix);
  const nb = ctx.createBufferSource(), ng = ctx.createGain();
  nb.buffer = noiseBuf; ng.gain.value = 0.35; nb.connect(ng); ng.connect(mix);
  for (const [f, q, a] of [[650, 5, 1], [1250, 6, 0.7], [2600, 8, 0.25]]) {
    const b = ctx.createBiquadFilter(), bg = ctx.createGain();
    b.type = "bandpass"; b.frequency.setValueAtTime(f, t); b.frequency.linearRampToValueAtTime(f * 0.85, t + 0.26); b.Q.value = q; bg.gain.value = a;
    mix.connect(b); b.connect(bg); bg.connect(g);
  }
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.03);
  g.gain.setValueAtTime(peak, t + 0.16); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  g.connect(sfx);
  o.start(t); o.stop(t + 0.35); nb.start(t, Math.random() * 0.3); nb.stop(t + 0.35);
}
function sadSlide(t) {
  const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
  o.type = "triangle"; o.frequency.setValueAtTime(440, t); o.frequency.exponentialRampToValueAtTime(196, t + 0.7);
  l.frequency.value = 6; lg.gain.value = 9; l.connect(lg); lg.connect(o.frequency);
  env(g, t, 0.02, 0.12, 0.75); o.connect(g); g.connect(sfx);
  o.start(t); o.stop(t + 0.85); l.start(t); l.stop(t + 0.85);
}
const CUES = {
  points: (t, n) => { const m = n >= 15 ? 84 : n >= 10 ? 81 : 79; marimba(m, t, 0.22); marimba(m + 5, t + 0.07, 0.16); },
  double: (t) => { [72, 76, 79, 84].forEach((m, i) => marimba(m, t + i * 0.06, 0.2)); coin(2093, t + 0.3, 0.05); },
  pot: (t) => { coin(1568, t, 0.17); coin(2349, t + 0.05, 0.12); },
  bank: (t) => { whoosh(t, 0.25, 600, 2400, 0.12); [1319, 1568, 1760, 2093, 2637].forEach((f, i) => coin(f, t + 0.08 + i * 0.055, 0.12)); },
  out: (t) => { marimba(67, t, 0.2); marimba(63, t + 0.16, 0.2); hitTable(0.35, t + 0.16, 0); },
  bacon: (t) => { hitPigs(0.8, t); oink(t + 0.12, 0.5); oink(t + 0.42, 0.42); sadSlide(t + 0.75); },
  reroll: (t) => { whoosh(t, 0.35, 400, 2600, 0.18); marimba(74, t + 0.3, 0.12); },
  yourTurn: (t) => { vib(72, t, 0.12, 0.9); vib(79, t + 0.12, 0.12, 1.1); },
  claudeTurn: (t) => { vib(79, t, 0.1, 0.9); vib(74, t + 0.12, 0.1, 1.1); },
  win: (t) => {
    [60, 64, 67, 72, 76].forEach((m, i) => marimba(m, t + i * 0.09, 0.22));
    [72, 76, 79].forEach((m) => vib(m, t + 0.5, 0.07, 2));
    [2637, 3136, 3520].forEach((f, i) => coin(f, t + 0.55 + i * 0.07, 0.035));
  },
  lose: (t) => { [67, 64, 60].forEach((m, i) => marimba(m, t + i * 0.14, 0.18)); vib(55, t + 0.45, 0.08, 1.6); },
};
export function cue(name, arg) {
  if (!ready() || !prefs.sfx || prefs.muted || !CUES[name]) return;
  CUES[name](now(), arg);
}

// ---- Musiikki ----
function rhodes(m, t, peak, dest, d = 2.2) {
  const f = mtof(m), c = ctx.createOscillator(), mo = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
  c.frequency.value = f; mo.frequency.value = f;
  mg.gain.setValueAtTime(f * 1.4, t); mg.gain.exponentialRampToValueAtTime(f * 0.15, t + 0.4);
  mo.connect(mg); mg.connect(c.frequency);
  env(g, t, 0.006, peak, d); c.connect(g); g.connect(dest);
  c.start(t); mo.start(t); c.stop(t + d + 0.1); mo.stop(t + d + 0.1);
}
function bass(m, t, d, peak, dest) { const out = lp(380, dest); tone(mtof(m), t, d, peak, out, "triangle", 0.01); tone(mtof(m), t, d * 0.8, peak * 0.6, out, "sine", 0.01); }
function brush(t, peak, d, dest) { noise(t, d, peak, dest, "highpass", 6000, 0.7); }
function kick(t, peak, dest) { const o = tone(90, t, 0.18, peak, dest); o.frequency.exponentialRampToValueAtTime(45, t + 0.15); }
function pluck(m, t, peak, dest) { tone(mtof(m), t, 0.18, peak, lp(2200, dest), "triangle"); }
function block(t, peak, dest) { tone(1900, t, 0.03, peak, dest); tone(2900, t, 0.015, peak * 0.5, dest); }

const ILTA_CH = [[53, 57, 60, 64], [53, 57, 59, 64], [52, 55, 59, 62], [55, 61, 65, 69]];
const ILTA_B = [[38, 45], [43, 50], [36, 43], [45, 40]];
const ILTA_MEL = { 2: 69, 3: 72, 6: 74, 10: 71, 12: 67, 18: 76, 19: 74, 22: 71, 26: 73, 28: 69 };
const POL_H = ["F", "F", "C", "C", "C", "C", "F", "F"];
const POL_CH = { F: [65, 69, 72], C: [64, 67, 70] }, POL_B = { F: [41, 36], C: [36, 43] };
const POL_MEL = [72, null, 76, 77, 79, null, 77, null, 76, null, 74, 72, 70, null, null, null, 72, null, 74, 76, 77, null, 76, 74, 72, null, 69, null, 65, null, null, null];
const TRACKS = {
  ilta: { bpm: 84, len: 32, swing: 0.3, play(s, t, o) {
    const bar = s >> 3, b = s & 7, ch = ILTA_CH[bar];
    if (b === 0) ch.forEach((m) => rhodes(m, t + Math.random() * 0.012, 0.05, o));
    if (b === 5) ch.slice(1).forEach((m) => rhodes(m + 12, t, 0.022, o, 0.6));
    if (b === 0) bass(ILTA_B[bar][0], t, 0.9, 0.3, o);
    if (b === 4) bass(ILTA_B[bar][1], t, 0.6, 0.24, o);
    if (b === 7) bass(ILTA_B[bar][1] + (bar % 2 ? -1 : 2), t, 0.18, 0.16, o);
    if (b === 0 || b === 4) kick(t, 0.18, o);
    brush(t, b === 2 || b === 6 ? 0.06 : 0.022, b === 2 || b === 6 ? 0.14 : 0.04, o);
    if (ILTA_MEL[s]) vib(ILTA_MEL[s], t, 0.05, 1.2, o);
  } },
  polkka: { bpm: 112, len: 32, swing: 0, play(s, t, o) {
    const bar = s >> 2, b = s & 3, h = POL_H[bar];
    if (b === 0) bass(POL_B[h][bar & 1], t, 0.3, 0.34, o);
    if (b === 2) POL_CH[h].forEach((m) => pluck(m, t, 0.05, o));
    if (b & 1) block(t, 0.03, o);
    if (POL_MEL[s]) marimba(POL_MEL[s], t, 0.11, o);
  } },
};
// Molemmat silmukat soivat koko ajan; hiljaisen raidan nuotteja ei kannata luoda.
function startMusic() {
  if (!ctx || !ownMusic) return;
  for (const [name, tr] of Object.entries(TRACKS)) {
    const st = tracks[name];
    if (st.timer) continue;
    const eighth = 60 / tr.bpm / 2;
    st.next = ctx.currentTime + 0.1;
    st.timer = setInterval(() => {
      if (ctx.state !== "running") return;
      if (st.next < ctx.currentTime) st.next = ctx.currentTime + 0.02; // tausta-ajan jälkeen ei kasata nuotteja
      while (st.next < ctx.currentTime + 0.15) {
        const s = st.step % tr.len, t = st.next + (s & 1 ? tr.swing * eighth : 0);
        if (st.gain.gain.value > 0.003 || name === turnTrack) tr.play(s, t, st.gain);
        st.step++; st.next += eighth;
      }
    }, 25);
  }
}
function stopMusic() {
  for (const st of Object.values(tracks)) { clearInterval(st.timer); st.timer = 0; }
}
// Vuoro vaihtuu: Ilta-lounge hiipuu ja Possupolkka nousee (tai päinvastoin).
export function setTurn(isClaude, instant = false) {
  turnTrack = isClaude ? "polkka" : "ilta";
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const [name, st] of Object.entries(tracks)) {
    const g = st.gain.gain;
    g.cancelScheduledValues(t);
    if (instant) g.setValueAtTime(name === turnTrack ? 1 : 0, t);
    else { g.setValueAtTime(g.value, t); g.setTargetAtTime(name === turnTrack ? 1 : 0, t, 0.6); }
  }
}
// Valmiiksi piirretty silmukka vuororaitojen tilalle. claimMusic ennen start-kutsua: vuororaidat eivät ehdi alkaa.
export function claimMusic() { ownMusic = false; stopMusic(); }
// from: kohta (s), josta silmukka jatkuu, kun kappaleella on kerran soiva alku
export const playLoop = (buffer, level = 1, from = 0) => playLayers([buffer], level, 0, from);
// Yhtä pitkät silmukat soivat tahdilleen yhtä aikaa, ja yksi niistä kuuluu. to(i, ruutu) vaihtaa seuraavalla ruudulla (s).
// Puskuri voi olla vielä null: add(i, b) liittää sen myöhemmin samaan kohtaan kappaletta.
export function playLayers(buffers, level = 1, on = 0, from = 0) {
  if (!ctx) return null;
  loop?.forEach((s) => s.stop());
  const t0 = ctx.currentTime, gains = buffers.map(() => ctx.createGain());
  const mine = loop = [];
  const run = (b, i, t) => {
    const s = ctx.createBufferSource(), at = t - t0, d = b.duration;
    s.buffer = b; s.loop = true; s.loopStart = from; s.loopEnd = d; s.connect(gains[i]); s.out = gains[i].gain;
    s.start(t, at < d ? at : from + ((at - d) % (d - from))); mine.push(s);
  };
  gains.forEach((g, i) => { g.gain.value = 0; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(i === on ? level : 0, t0 + 0.02); g.connect(mus); });
  buffers.forEach((b, i) => { if (b) run(b, i, t0); });
  return {
    add(i, b) { if (loop === mine) run(b, i, ctx.currentTime + 0.05); },
    time: () => ctx.currentTime - t0,
    to(i, grid, fade = 0) { // fade > 0: ristiliuku sekunteina, muuten leikkaus tahtiin
      const now = ctx.currentTime, t = t0 + Math.ceil((now - t0 + 0.01) / grid) * grid;
      gains.forEach((g, j) => { g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.setTargetAtTime(j === i ? level : 0, t, fade ? fade / 3 : j === i ? 0.012 : 0.035); });
    },
  };
}
// Vuororaidat takaisin: sivun oma silmukka häipyy niiden alta
export function releaseMusic(secs = 0.9) {
  const old = loop; ownMusic = true; musicK = 1; loop = null;
  if (!ctx) return;
  const t = ctx.currentTime;
  old?.forEach((s) => { s.out.cancelScheduledValues(t); s.out.setValueAtTime(s.out.value, t); s.out.setTargetAtTime(0, t, secs / 3); s.stop(t + secs * 2); });
  if (prefs.music) startMusic();
}
// Musiikki häipyy pois: sivu vaihtuu tai ottelu päättyi
export function fadeMusic(secs) {
  musicK = 0;
  if (!ctx) return;
  const t = ctx.currentTime, g = mus.gain;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.setTargetAtTime(0, t, secs / 3);
}
// Häivytyksen jälkeen: seuraava kappale samalla sivulla kuuluu taas täydellä tasolla
export function raiseMusic() {
  musicK = 1;
  if (!ctx) return;
  const t = ctx.currentTime, g = mus.gain;
  g.cancelScheduledValues(t); g.setValueAtTime(prefs.music ? MUSIC : 0, t);
}
// Musiikki hiljenee, kun possut ovat ilmassa, jotta osumat kuuluvat.
export function duck(on, to = 0.4) {
  if (!ctx) return;
  const t = ctx.currentTime;
  duckG.gain.cancelScheduledValues(t);
  duckG.gain.setValueAtTime(duckG.gain.value, t);
  duckG.gain.setTargetAtTime(on ? to : 1, t, on ? 0.08 : 0.5);
}
