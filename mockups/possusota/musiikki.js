// Possusodan musiikki. Kaikki syntetisoidaan: ei äänitiedostoja.
// Kappale piirretään kerran OfflineAudioContextilla puskuriin, joka soi saumattomana silmukkana.
// Molemmissa on sama teema: Possupolkka d-mollissa. Kaupassa kitaralla, taistelussa haitarilla.

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const LEAD_IN = 0.02;                                      // tilaa soittajan epätarkkuudelle ennen ensimmäistä iskua
const TAIL = 3;                                            // kaiun häntä taitetaan silmukan alkuun

export const TRACKS = {
  kauppa: { name: "Takahuone", bpm: 72, bars: 24, loud: 0.13, compose: kauppa,
    parts: [[0, "Tiski"], [8, "Teema"], [16, "Väliosa"]] },
  taistelu: { name: "Teurastuspolkka", bpm: 138, bars: 40, loud: 0.17, compose: taistelu,
    parts: [[0, "Riffi"], [8, "Polkka"], [16, "Vasket"], [24, "Suvanto"], [32, "Teurastus"]] },
  // valikko: sama kappale kahtena sovituksena, jotka soivat tahdilleen yhtä aikaa. Valinta vaihtaa, kumpi kuuluu.
  vanilla: { name: "Vanilla", bpm: 100, bars: 24, loud: 0.13, compose: vanilla, parts: [[0, "Alku"], [4, "Teema"], [12, "Väliosa"], [20, "Teema"]] },
  arena: { name: "Arena", bpm: 100, bars: 24, loud: 0.15, compose: arena, parts: [[0, "Alku"], [4, "Teema"], [12, "Väliosa"], [20, "Teema"]] },
};
export const lengthOf = (id) => (TRACKS[id].bars * 4 * 60) / TRACKS[id].bpm;

// Pitkä silmukka paloina, jotta peli ei nyi piirron aikana
const rest = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
async function sweep(n, fn) { for (let i = 0; i < n; i += 1 << 17) { fn(i, Math.min(n, i + (1 << 17))); await rest(); } }

export async function render(id, rate = 44100) {
  const tr = TRACKS[id], len = Math.round(lengthOf(id) * rate);
  const c = new OfflineAudioContext(2, len + TAIL * rate, rate);
  // nuotit lisätään vasta hieman ennen vuoroaan: tuhannet odottavat nuotit hidastaisivat piirron kymmenkertaiseksi
  const notes = [], play = (to) => { while (notes.length && notes[0][0] < to) notes.shift()[1](); };
  tr.compose({ ...kit(c, tr.bpm), later: (t, fn) => notes.push([t, fn]) }, 60 / tr.bpm / 4);
  notes.sort((a, b) => a[0] - b[0]);
  await rest();
  if (c.suspend) { for (let t = 0.5; t < len / rate; t += 0.5) c.suspend(t).then(() => { play(t + 0.7); c.resume(); }); play(0.7); } else play(Infinity);
  const raw = await c.startRendering(), out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: rate });
  let sum = 0;
  for (let ch = 0; ch < 2; ch++) {
    const a = raw.getChannelData(ch), b = out.getChannelData(ch);
    b.set(a.subarray(0, len));
    for (let i = 0; i < TAIL * rate; i++) b[i] += a[len + i];
    await sweep(len, (i, end) => { for (; i < end; i++) sum += b[i] * b[i]; });
  }
  // sama äänekkyys joka kerta, huiput pyöristetään
  const k = tr.loud / Math.sqrt(sum / (2 * len));
  for (let ch = 0; ch < 2; ch++) {
    const b = out.getChannelData(ch);
    await sweep(len, (i, end) => { for (; i < end; i++) { const x = b[i] * k, a = Math.abs(x); b[i] = a < 0.6 ? x : Math.sign(x) * (0.6 + 0.28 * Math.tanh((a - 0.6) / 0.28)); } });
  }
  return out;
}

// ---- Varasto ----
// Piirto kestää muutaman sekunnin, joten valmis kappale talletetaan selaimeen: rahakierros valmistelee kaupan ja taistelun musiikin.
const VERSION = 1;                                         // kasvata, kun nuotit tai soittimet muuttuvat
const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function shelf(mode) {
  const r = indexedDB.open("possusota.musiikki", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("raidat");
  return (await ask(r)).transaction("raidat", mode).objectStore("raidat");
}
const stored = async (id) => { try { const x = await ask((await shelf("readonly")).get(id)); return x?.version === VERSION ? x : null; } catch { return null; } };
export async function loadTrack(id) {
  const x = await stored(id);
  if (x) {
    const b = new AudioBuffer({ numberOfChannels: 2, length: x.pcm[0].length, sampleRate: x.rate });
    x.pcm.forEach((p, ch) => { const d = b.getChannelData(ch); for (let i = 0; i < p.length; i++) d[i] = p[i] / 32767; });
    return b;
  }
  const b = await render(id);
  const pcm = [];
  for (const ch of [0, 1]) { const d = b.getChannelData(ch), p = (pcm[ch] = new Int16Array(d.length)); await sweep(d.length, (i, end) => { for (; i < end; i++) p[i] = Math.round(d[i] * 32767); }); }
  try { await ask((await shelf("readwrite")).put({ version: VERSION, rate: b.sampleRate, pcm }, id)); } catch { /* yksityinen tila tai täysi levy: soitetaan silti */ }
  return b;
}
export async function prepareTracks() { for (const id of ["kauppa", "taistelu"]) if (!(await stored(id))) await loadTrack(id); }

// ---- Soittimet ----
function kit(c, bpm) {
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const sp = (a) => (rnd() * 2 - 1) * a, sr = c.sampleRate;
  const gain = (v, dest) => { const g = c.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; };
  const filt = (type, f, q, dest, db = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(dest); return b; };
  const pan = (v, dest) => { const p = c.createStereoPanner(); p.pan.value = v; p.connect(dest); return p; };
  const shape = (drive, dest) => {
    const w = c.createWaveShaper(), n = 2048, k = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; k[i] = Math.tanh(drive * (x + 0.06)) - Math.tanh(drive * 0.06); }
    w.curve = k; w.oversample = "4x"; w.connect(dest); return w;
  };

  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.012; comp.release.value = 0.18; comp.knee.value = 10;
  comp.connect(filt("highpass", 32, 0.7, c.destination));
  const out = gain(0.8, comp), pump = gain(1, out);         // pump: väistää bassorumpua

  // kaiku: vaimeneva kohina, joka tummuu loppua kohti
  function reverb(secs, dark, level) {
    const n = Math.round(secs * sr), b = c.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let y = 0;
      for (let i = 0; i < n; i++) { const t = i / n, a = 0.75 * (1 - t) * dark + 0.03; y += (rnd() * 2 - 1 - y) * a; d[i] = y * (1 - t) ** 3.2 * Math.min(1, i / (0.012 * sr)); }
    }
    const v = c.createConvolver(); v.buffer = b; v.connect(gain(level, out));
    return filt("highpass", 220, 0.7, v);
  }
  function echo(beats, back, level, dest) {
    const d = c.createDelay(2), inp = gain(1); d.delayTime.value = (60 / bpm) * beats;
    const lp = filt("lowpass", 2200, 0.5, d); inp.connect(lp); d.connect(gain(back, lp)); d.connect(gain(level, dest));
    return inp;
  }

  const noiseB = c.createBuffer(1, 2 * sr, sr); { const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; }
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function hold(g, t, a, peak, d, r) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, Math.max(t + a, t + d)); g.gain.setTargetAtTime(0, Math.max(t + a, t + d), r); }
  function osc(type, f, t, end, dest, cents = 0) { const o = c.createOscillator(); if (typeof type === "string") o.type = type; else o.setPeriodicWave(type); o.frequency.setValueAtTime(f, t); o.detune.value = cents; o.connect(dest); o.start(t); o.stop(end); return o; }
  function tone(f, t, d, peak, dest, type = "sine", a = 0.0015) { const g = gain(0, dest); env(g, t, a, peak, d); return osc(type, f, t, t + a + d + 0.02, g); }
  function noise(t, d, peak, dest, type, f, q = 0.8, a = 0.001) {
    const s = c.createBufferSource(), g = gain(0, dest), fl = filt(type, f, q, g);
    s.buffer = noiseB; s.loop = true; env(g, t, a, peak, d); s.connect(fl); s.start(t, rnd() * 1.8); s.stop(t + a + d + 0.02); return fl;
  }

  // Kieli (Karplus–Strong): herätekohina kiertää viivelinjassa ja vaimenee kuin oikea kieli
  const cache = new Map();
  function string(m, secs, { bright = 0.5, t60 = 3, pick = 0.18, damp = 0.4, v = 0 } = {}) {
    const key = [m, secs, bright, t60, pick, damp, v].join(); if (cache.has(key)) return cache.get(key);
    const f = mtof(m), n = Math.round(secs * sr), b = c.createBuffer(1, n, sr), y = b.getChannelData(0);
    const D = sr / f - damp; let N = Math.floor(D); let fr = D - N; if (fr < 0.1) { fr += 1; N -= 1; }
    const C = (1 - fr) / (1 + fr), rho = 10 ** (-3 / (f * t60)), ex = new Float32Array(N); let z = 0;
    // näppäys on isku ja hieman kohinaa: pelkkä kohina hukkaisi sattumalta osan yläsävelistä
    for (let i = 0; i < N; i++) { z += ((i ? 0 : Math.sqrt(N) * 0.6) + (rnd() * 2 - 1) * 0.4 - z) * bright; ex[i] = z; }
    const P = Math.max(1, Math.round(pick * N)); let mean = 0;
    const e2 = ex.map((x, i) => x - ex[(i + N - P) % N]); for (const x of e2) mean += x / N;
    let x1 = 0, a1 = 0, o1 = 0, sum = 0; const head = Math.min(n, Math.round(0.08 * sr));
    for (let i = 0; i < n; i++) {
      const x = i < N ? 0 : y[i - N], l = rho * ((1 - damp) * x + damp * x1); x1 = x;
      const ap = C * l + a1 - C * o1; a1 = l; o1 = ap;
      y[i] = (i < N ? e2[i] - mean : 0) + ap; if (i < head) sum += y[i] * y[i];
    }
    for (let i = 0; i < n; i++) y[i] *= (0.28 / Math.sqrt(sum / head)) * Math.min(1, (n - i) / (0.02 * sr));
    cache.set(key, b); return b;
  }
  function pluck(m, t, d, peak, dest, opt = {}, bend = 0) {
    const s = c.createBufferSource(), g = gain(0, dest);
    s.buffer = string(m, opt.secs || 3, opt); s.connect(g);
    if (bend) { s.playbackRate.setValueAtTime(2 ** (bend / 12), t); s.playbackRate.exponentialRampToValueAtTime(1, t + 0.11); }
    g.gain.setValueAtTime(peak, t); g.gain.setValueAtTime(peak, t + d); g.gain.setTargetAtTime(0, t + d, opt.rel || 0.05);
    s.start(t); s.stop(t + d + (opt.rel || 0.05) * 7);
  }

  const reed = c.createPeriodicWave(new Float32Array(14), Float32Array.from([0, 1, 0.75, 0.62, 0.5, 0.42, 0.24, 0.3, 0.14, 0.16, 0.08, 0.09, 0.05, 0.04]));
  return {
    c, sp, rnd, gain, filt, pan, shape, reverb, echo, tone, noise, pluck, osc, env, hold, out, pump, reed,
    dip(t, to, back) { pump.gain.setValueAtTime(1, Math.max(0, t - 0.004)); pump.gain.linearRampToValueAtTime(to, t + 0.012); pump.gain.linearRampToValueAtTime(1, t + back); },
    kick(t, v, dest, lo = 46, hi = 170, d = 0.32) { const o = tone(hi, t, d, v, dest, "sine", 0.001); o.frequency.exponentialRampToValueAtTime(lo * 1.4, t + 0.03); o.frequency.exponentialRampToValueAtTime(lo, t + 0.14); noise(t, 0.012, v * 0.35, dest, "bandpass", 2600, 0.8); },
    // haitari: kolme äänikertaa pienessä epävireessä ja oktaavia matalampi fagotti
    reeds(m, t, d, peak, dest, low = 0.45) {
      const g = gain(0, dest), f = mtof(m), end = t + d + 0.25; hold(g, t, 0.022, peak, d, 0.03);
      osc(reed, f, t, end, g, -9); osc(reed, f, t, end, g, 1); osc(reed, f, t, end, g, 11);
      if (low) osc(reed, f / 2, t, end, gain(low, g), -3);
    },
    brass(m, t, d, peak, dest, open = 2600) {
      const g = gain(0, dest), fl = filt("lowpass", 300, 1.1, g), f = mtof(m), end = t + d + 0.3; hold(g, t, 0.02, peak, d, 0.05);
      fl.frequency.setValueAtTime(320, t); fl.frequency.exponentialRampToValueAtTime(open, t + 0.05); fl.frequency.exponentialRampToValueAtTime(open * 0.5, t + Math.max(0.12, d));
      for (const x of [-7, 0, 8]) { const o = osc("sawtooth", f * 0.97, t, end, fl, x); o.frequency.exponentialRampToValueAtTime(f, t + 0.035); }
    },
    strings(m, t, d, peak, dest, a = 0.25, bright = 2400) {
      const g = gain(0, dest), fl = filt("lowpass", bright, 0.4, g), end = t + d + 1; hold(g, t, Math.min(a, d * 0.6), peak, d, 0.14);
      for (const x of [-13, -5, 4, 12]) osc("sawtooth", mtof(m), t, end, fl, x);
    },
  };
}

// Teema kahdeksasosina, neljä tahtia: [paikka, sävel, kesto]
const THEME = [[0, 69, 2], [2, 73, 1], [3, 74, 1], [4, 76, 2], [6, 74, 2], [8, 73, 2], [10, 70, 1], [11, 69, 1], [12, 67, 3.5],
  [16, 69, 2], [18, 70, 1], [19, 73, 1], [20, 74, 2], [22, 73, 1], [23, 70, 1], [24, 69, 2], [26, 65, 2], [28, 62, 3.5]];

// ---- Kauppa: hidas takahuoneen groove. Kontrabasso, sähköpiano, vispilät, vibrafoni ja tremolokitara. ----
function kauppa(k, S) {
  const { out, pump, sp, filt, pan, gain } = k, swing = 0.17 * S;
  const at = (bar, s) => LEAD_IN + (bar * 16 + s) * S + (s % 2 ? swing : 0), e8 = (bar, i) => at(bar, 0) + i * 2 * S;
  const rev = k.reverb(2.1, 0.55, 1.5), ech = k.echo(0.75, 0.38, 0.5, out);

  const drums = gain(1.2, out), room = gain(0.16, rev); drums.connect(room);
  const bass = filt("lowpass", 1300, 0.6, gain(0.95, pump));
  const keys = filt("lowpass", 4200, 0.5, pan(-0.22, pump)); keys.connect(gain(0.35, rev));
  // kitara: jousikaiku ja vahvistimen tremolo kuudestoistaosatrioleina
  const gBus = gain(1, pan(0.2, pump)), trem = k.c.createOscillator(); trem.frequency.value = (72 / 60) * 4;
  trem.connect(gain(0.3, gBus.gain)); trem.start(0); gBus.gain.value = 0.7;
  const amp = k.shape(1.6, filt("lowpass", 4400, 0.7, filt("peaking", 2400, 0.9, gBus, 2))); gBus.connect(gain(0.75, rev)); gBus.connect(gain(0.22, ech));
  const vibe = pan(-0.35, pump); vibe.connect(gain(0.6, rev)); vibe.connect(gain(0.35, ech));

  const CH = {                                             // [basso, kvintti, johtosävel seuraavaan], sointu
    Dm9: [[38, 45], [53, 57, 60, 64]], Bb13: [[34, 41], [56, 62, 67]], A7: [[33, 40], [55, 58, 61, 64]], A7c: [[37, 40], [55, 58, 61, 64]], A7e: [[40, 33], [55, 58, 61, 64]],
    Dm6: [[38, 45], [53, 57, 59, 64]], Gm9: [[43, 38], [53, 57, 58, 62]], C13: [[36, 43], [52, 57, 58, 62]], F: [[41, 36], [52, 55, 57, 60]], Bb: [[34, 41], [50, 53, 57, 60]], Em: [[40, 34], [50, 55, 58, 64]],
  };
  const FORM = ["Dm9", "Dm6", "Bb13", "A7", "Dm9", "Dm6", "Bb13", "A7", "Dm9", "A7c", "A7e", "Dm6", "Dm9", "A7c", "A7e", "Dm6", "Gm9", "C13", "F", "Bb", "Em", "A7", "Dm6", "A7"];

  const rhodes = (m, t, d, v) => {
    const f = mtof(m), g = gain(0, keys), mg = gain(0); k.env(g, t, 0.006, v, d);
    const o = k.osc("sine", f, t, t + d + 0.05, g), mo = k.osc("sine", f, t, t + d + 0.05, mg); mg.connect(o.frequency);
    mg.gain.setValueAtTime(f * (0.9 + v * 6), t); mg.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.5);
    k.tone(f * 7.02, t, 0.09, v * 0.12, keys);
  };
  const vib = (m, t, v, d = 2.2) => {
    const f = mtof(m), g = gain(1, vibe), l = k.c.createOscillator(); l.frequency.value = 5.2; l.connect(gain(0.28, g.gain)); l.start(t); l.stop(t + d + 0.1);
    k.tone(f, t, d, v, g); k.tone(f * 4, t, d * 0.22, v * 0.22, g); k.tone(f * 10, t, 0.04, v * 0.1, g); k.noise(t, 0.01, v * 0.25, g, "bandpass", 1800, 1);
  };
  const twang = (m, t, d, v, bend = 0) => k.pluck(m, t, d, v, amp, { bright: 0.42, t60: 4.2, pick: 0.27, damp: 0.38, secs: 4, rel: 0.09 }, bend);
  const upright = (m, t, d, v) => { k.pluck(m, t, d, v, bass, { bright: 0.12, t60: 2.4, pick: 0.3, damp: 0.5, secs: 2.5, rel: 0.05 }); k.tone(mtof(m), t, Math.min(1.1, d + 0.2), v * 0.38, bass, "sine", 0.008); k.noise(t, 0.012, v * 0.1, bass, "bandpass", 700, 1); };

  FORM.forEach((name, bar) => k.later(at(bar, 0), () => {
    const [[root, five], ch] = CH[name], next = CH[FORM[(bar + 1) % FORM.length]][0][0], fill = bar % 8 === 7, lead = (bar > 7 && bar < 16) || bar > 19;
    // basso: synkopoitu habanera, puoliaskel seuraavaan sointuun
    upright(root, at(bar, 0) + sp(0.006), 5 * S, 0.62);
    upright(five, at(bar, 6) + sp(0.006), 1.7 * S, 0.44);
    upright(root + (root < 36 ? 12 : 0), at(bar, 8) + sp(0.006), 4 * S, 0.5);
    upright(next + (bar % 2 ? 1 : -1), at(bar, 14) + sp(0.006), 1.8 * S, 0.42);
    // sähköpiano: pitkä sointu ja laiska takapotku
    ch.forEach((m, i) => rhodes(m, at(bar, 0) + 0.012 * i + sp(0.004), 2.6, lead ? 0.042 : 0.072));   // piano väistää kitaraa
    if (bar % 4 !== 3) ch.slice(1).forEach((m) => rhodes(m, at(bar, 11) + sp(0.006), 0.35, 0.04));
    // rummut
    for (const [s, v] of [[0, 0.75], [7, 0.34], [10, 0.6]]) { k.kick(at(bar, s), v, drums, 50, 130, 0.26); k.dip(at(bar, s), 1 - v * 0.3, 0.2); }
    for (const s of [4, 12]) {
      const t = at(bar, s) + 0.012;                        // virveli jää hieman jälkeen
      k.tone(196, t, 0.09, 0.2, drums); k.tone(330, t, 0.05, 0.1, drums); k.noise(t, 0.16, 0.26, drums, "bandpass", 2100, 0.5); k.noise(t, 0.08, 0.3, drums, "highpass", 5200);
    }
    for (let s = 0; s < 16; s++) {
      const v = s % 4 === 2 ? 0.24 : s % 2 === 0 ? 0.13 : 0.07; k.noise(at(bar, s) + sp(0.004), s % 4 === 2 ? 0.07 : 0.03, v * (0.85 + k.rnd() * 0.3), drums, "highpass", 7200, 0.7);
    }
    for (const s of [2, 9]) k.noise(at(bar, s), 0.13, 0.12, drums, "bandpass", 4200, 0.6, 0.05);   // vispilän veto
    if (bar % 2) k.tone(1650, at(bar, 15), 0.03, 0.05, drums), k.tone(2480, at(bar, 15), 0.02, 0.03, drums);
    if (fill) for (const [s, m] of [[13, 57], [14, 53], [15, 48]]) k.tone(mtof(m), at(bar, s), 0.22, 0.2, drums).frequency.exponentialRampToValueAtTime(mtof(m - 5), at(bar, s) + 0.2);
  }));

  // vibrafoni: vihjeitä teemasta ja vastauksia kitaralle
  for (const [bar, i, m, v = 0.1] of [[2, 4, 79, 0.07], [3, 4, 73, 0.07], [4, 2, 76], [4, 3, 77], [4, 4, 81], [5, 5, 76, 0.07], [5, 6, 74, 0.08], [6, 2, 74], [6, 3, 72], [6, 4, 79], [7, 4, 73, 0.08], [7, 6, 70, 0.06],
    [9, 6, 82, 0.06], [11, 6, 81, 0.06], [11, 7, 77, 0.06], [13, 7, 76, 0.07], [15, 5, 74, 0.06], [15, 6, 77, 0.06], [15, 7, 81, 0.07],
    [16, 0, 69], [16, 2, 70], [16, 3, 74], [16, 4, 77, 0.11], [17, 0, 76], [17, 2, 74], [17, 3, 72], [17, 4, 69, 0.11], [18, 0, 67], [18, 2, 69], [18, 3, 72], [18, 4, 76, 0.11], [19, 0, 74], [19, 2, 72], [19, 3, 69], [19, 4, 65, 0.11]])
    k.later(e8(bar, i), () => vib(m, e8(bar, i) + sp(0.006), v));

  // tremolokitara soittaa teeman oktaavia alempaa
  const say = (bar, notes, v) => { for (const [i, m, d] of notes) k.later(e8(bar, i), () => twang(m - 12, e8(bar, i) + 0.015 + sp(0.008), d * 2 * S * 0.96, v * (i % 8 === 0 ? 1.1 : 0.95), m === 73 || m === 76 ? -1 : 0)); };
  say(0, [[0, 50, 7]], 0.2); say(1, [[6, 57, 1], [7, 56, 1]], 0.16); say(2, [[0, 58, 6]], 0.18);
  say(8, THEME, 0.46);
  say(12, [...THEME.slice(0, 13), [22, 76, 1], [23, 73, 1], [24, 77, 2], [26, 74, 2], [28, 69, 3.5]], 0.46);
  say(20, [[0, 67, 2], [2, 70, 1], [3, 74, 1], [4, 76, 4], [8, 77, 1], [9, 76, 1], [10, 73, 2], [12, 70, 1], [13, 69, 1], [14, 67, 2], [16, 65, 3], [19, 64, 1], [20, 62, 4], [28, 61, 1], [29, 64, 1], [30, 67, 2]], 0.42);

  // levyn rahina
  const crack = pan(0.1, out), L = 24 * 16 * S;
  for (let t = 0; t < L; t += 0.05 + k.rnd() * 0.22) k.later(t, () => k.noise(t, 0.003, 0.012 + k.rnd() ** 4 * 0.06, crack, "bandpass", 1800 + k.rnd() * 3000, 2));
}

// ---- Taistelu: likainen polkkapunk. Säröbasso, kaksi säröoitaraa, haitari, vasket ja alasin. ----
function taistelu(k, S) {
  const { out, pump, sp, filt, pan, gain, shape } = k;
  const at = (bar, s) => LEAD_IN + (bar * 16 + s) * S;
  const rev = k.reverb(1.3, 0.7, 1.1), ech = k.echo(0.75, 0.3, 0.35, out);
  const drums = gain(1, out); drums.connect(gain(0.13, rev));
  const cab = (dest) => filt("highpass", 95, 0.7, filt("peaking", 750, 0.8, filt("peaking", 2300, 0.9, filt("lowpass", 4300, 0.8, filt("lowpass", 5200, 0.7, dest)), 4), -4));
  const gtr = [-0.72, 0.72].map((p) => gain(1, shape(9, cab(gain(0.2, pan(p, pump))))));
  const bass = gain(1, shape(3.2, filt("lowpass", 1500, 0.8, gain(0.3, pump)))), sub = gain(0.2, pump);
  const box = filt("highpass", 180, 0.6, filt("peaking", 1700, 0.8, filt("lowpass", 6500, 0.6, gain(1.45, pan(0.08, out))), 3)); box.connect(gain(0.35, rev));
  const horn = gain(1.25, pan(-0.18, out)); horn.connect(gain(0.5, rev));
  const str = pan(0.3, pump); str.connect(gain(0.6, rev));

  const chug = (m, t, d, v = 0.5, full = false) => gtr.forEach((g, i) => {
    const o = full ? { bright: 0.75, t60: 2.4, pick: 0.13, damp: 0.35, secs: 2.5, rel: 0.02, v: i } : { bright: 0.5, t60: 0.32, pick: 0.1, damp: 0.5, secs: 0.5, rel: 0.012, v: i };
    const u = t + 0.003 + sp(0.005); for (const x of full ? [0, 7, 12] : [0, 7]) k.pluck(m + x, u, d, v, g, o);
  });
  const low = (m, t, d, v = 0.5) => {
    const g = gain(0, bass), f = mtof(m); k.hold(g, t, 0.004, v, d * 0.85, 0.015);
    k.osc("sawtooth", f, t, t + d + 0.1, g, -4); k.osc("square", f, t, t + d + 0.1, gain(0.5, g), 5);
    const s = gain(0, sub); k.hold(s, t, 0.004, v, d * 0.85, 0.02); k.osc("sine", f, t, t + d + 0.12, s);
  };
  const kick = (t, v = 1) => { k.kick(t, 0.95 * v, drums, 48, 210, 0.24); k.dip(t, 1 - 0.45 * v, 0.12); };
  const snare = (t, v = 1) => { k.tone(215, t, 0.1, 0.42 * v, drums).frequency.exponentialRampToValueAtTime(165, t + 0.08); k.tone(340, t, 0.05, 0.2 * v, drums); k.noise(t, 0.13, 0.5 * v, drums, "bandpass", 2600, 0.45); k.noise(t, 0.11, 0.6 * v, drums, "highpass", 5000); };
  const hat = (t, v, d = 0.035) => k.noise(t, d, v * 3.2, drums, "highpass", 8000, 0.8);
  const crash = (t, v = 0.3) => { k.noise(t, 1.6, v * 1.7, drums, "highpass", 5200, 0.5); k.noise(t, 0.5, v * 0.6, drums, "bandpass", 3300, 0.6); };
  const tom = (m, t, v = 0.5) => { const f = mtof(m), o = k.tone(f * 1.5, t, 0.28, v, drums); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); k.noise(t, 0.03, v * 0.3, drums, "bandpass", 1400, 0.7); };
  // alasin: teurastamon rautaa
  const anvilP = pan(0.42, drums), anvil = (t, v = 0.12) => { for (const [r, a, d] of [[1, 1, 0.5], [1.47, 0.7, 0.36], [2.09, 0.55, 0.26], [2.56, 0.45, 0.2], [3.93, 0.3, 0.12]]) k.tone(823 * r, t, d, v * a, anvilP); k.noise(t, 0.012, v * 2, anvilP, "bandpass", 4200, 0.8); };

  const R1 = [38, 38, 38, 41, 38, 38, 44, 43], R2 = [38, 38, 38, 41, 40, 38, 37, 33], RT = [38, 38, 44, 43, 41, 40, 37, 33];
  const riff = (bar, notes) => notes.forEach((m, i) => { const acc = m !== 38 || i === 0, t = at(bar, i * 2); chug(m, t, (acc ? 1.8 : 1.1) * S, acc ? 0.55 : 0.5, acc); low(m, t, 1.8 * S, acc ? 0.55 : 0.46); });
  const beat = (bar, { d = true, cr = false, ride = 0.09 } = {}) => {
    if (cr) crash(at(bar, 0));
    for (const s of d ? [0, 6, 10] : [0, 8]) kick(at(bar, s)); if (d) for (const s of [4, 12]) snare(at(bar, s));
    for (let s = 0; s < 16; s += 2) hat(at(bar, s), ride * (s % 4 ? 0.7 : 1));
  };
  // polkka: basso iskulla, virveli ja kitara takapotkulla
  const POL = { Dm: [38, 33, 50], A: [33, 40, 45], };
  const polka = (bar, ch, hard) => {
    const [r, f, g] = POL[ch];
    for (let q = 0; q < 4; q++) {
      const t = at(bar, q * 4), u = at(bar, q * 4 + 2); kick(t); snare(u, q === 3 ? 0.95 : 0.72);
      low(q % 2 ? f : r, t, 2.6 * S, 0.56); chug(g, u, 1.1 * S, 0.5, true); hat(t, 0.08); hat(u, 0.1, 0.07);
      if (hard) { chug(r + (r < 36 ? 12 : 0), t, 1.4 * S, 0.5); kick(at(bar, q * 4 + 3), 0.6); }
    }
  };
  const fill = (bar) => [[8, 1], [10, 0.7], [11, 0.8]].forEach(([s, v]) => snare(at(bar, s), v)) || [[12, 50], [13, 50], [14, 45], [15, 41]].forEach(([s, m]) => tom(m, at(bar, s)));
  const sing = (bar, notes, v, fn, up = 0) => { for (const [i, m, d] of notes) k.later(at(bar, i * 2), () => fn(m + up, at(bar, i * 2) + sp(0.004), d * 2 * S * 0.88, v)); };
  const acc = (low) => (m, t, d, v) => k.reeds(m, t, d, v, box, low);
  const UNDER = { 69: 65, 73: 67, 74: 65, 76: 69, 70: 67, 67: 61, 65: 62, 62: 57 };   // toinen ääni teeman alle
  const HARM = ["Dm", "A", "A", "Dm"];

  // 0–7 riffi
  for (let b = 0; b < 8; b++) k.later(at(b, 0), () => {
    riff(b, b % 4 === 3 ? RT : b % 2 ? R2 : R1); beat(b, { d: b > 1, cr: b === 0 || b === 4 });
    if (b >= 4) for (const s of [6, 14]) anvil(at(b, s), 0.09); if (b === 7) fill(b);
    if (b >= 4) [62, 65, 69].forEach((m) => k.brass(m - (b % 4 === 3 ? 1 : 0), at(b, b % 2 ? 12 : 0), 1.6 * S, 0.07, horn));
  });
  // 8–15 teema haitarilla, toisella kerralla kaksiäänisenä
  for (let b = 0; b < 8; b++) k.later(at(8 + b, 0), () => { polka(8 + b, HARM[b % 4], false); if (b % 4 === 0) crash(at(8 + b, 0), 0.22); if (b >= 4) anvil(at(8 + b, 12), 0.08); if (b === 7) fill(15); });
  sing(8, THEME, 0.135, acc(0.45)); sing(12, THEME, 0.125, acc(0.4)); sing(12, THEME.map(([i, m, d]) => [i, UNDER[m], d]), 0.07, acc(0));
  // 16–23 vasket: Gm Dm Es A
  [[43, 55], [43, 55], [38, 50], [38, 50], [39, 51], [39, 51], [33, 45], [33, 45]].forEach(([r, g], b) => k.later(at(16 + b, 0), () => {
    const bar = 16 + b; if (b === 3) fill(bar); beat(bar, { cr: b % 2 === 0, ride: 0.11 });
    for (let q = 0; q < 4; q++) for (const [s, a] of [[0, 1], [2, 0.8], [3, 0.8]]) { chug(g - 12 < 38 ? g : g - 12, at(bar, q * 4 + s), 0.9 * S, 0.46 * a); low(r, at(bar, q * 4 + s), 0.9 * S, 0.5 * a); }
    if (b % 2 === 0) chug(g, at(bar, 0), 3 * S, 0.5, true);
  }));
  const LEAD = [[0, 62, 2.6], [3, 67, 2.6], [6, 70, 2], [8, 69, 2], [10, 67, 2], [12, 66, 2], [14, 67, 2], [16, 65, 2.6], [19, 69, 2.6], [22, 74, 2], [24, 73, 2], [26, 74, 2], [28, 69, 4],
    [32, 67, 2.6], [35, 70, 2.6], [38, 75, 2], [40, 74, 2], [42, 75, 2], [44, 70, 2], [46, 67, 2], [48, 73, 2.6], [51, 76, 2.6], [54, 79, 2], [56, 76, 2], [58, 73, 2], [60, 70, 2], [62, 69, 1.5]];
  sing(16, LEAD, 0.115, (m, t, d, v) => { k.brass(m, t, d, v, horn, 3200); k.brass(m - 12, t, d, v * 0.8, horn, 1800); });
  // 24–31 suvanto: puolikas tahti, yksinäinen haitari, nousu
  [[38, 57, 62, 65], [38, 57, 62, 65], [34, 58, 62, 65], [34, 58, 62, 65], [31, 58, 62, 67], [31, 58, 62, 67], [33, 57, 61, 64], [33, 58, 61, 67]].forEach(([r, ...ch], b) => k.later(at(24 + b, 0), () => {
    const bar = 24 + b; ch.forEach((m) => k.strings(m, at(bar, 0), 15.5 * S, 0.02 + b * 0.0018, str, 0.12, 1500 + b * 260));
    if (b < 7) { low(r, at(bar, 0), 5 * S, 0.17); low(r, at(bar, 10), 3 * S, 0.13); kick(at(bar, 0), 0.6); if (b % 2) kick(at(bar, 10), 0.45); snare(at(bar, 8), 0.45); tom(b % 2 ? 41 : 45, at(bar, 14), 0.4); tom(38, at(bar, 15), 0.34); }
    if (b < 6) for (let s = 0; s < 16; s += 4) hat(at(bar, s + 2), 0.07);
    if (b % 2 === 0) { crash(at(bar, 0), 0.16); anvil(at(bar, 4), 0.07); }
  }));
  sing(24, [[0, 69, 4], [4, 73, 2], [6, 74, 2], [8, 76, 4], [12, 74, 4], [16, 74, 4], [20, 70, 2], [22, 69, 2], [24, 65, 7], [32, 67, 4], [36, 70, 2], [38, 74, 2], [40, 74, 3], [43, 72, 1], [44, 70, 4], [48, 73, 4], [52, 70, 4]], 0.12, (m, t, d, v) => { k.reeds(m, t, d, v, box, 0.2); k.reeds(m, t, d, 0.03, ech, 0); });
  k.later(at(30, 0), () => {
  for (let s = 0; s < 28; s++) if (s < 16 ? s % 2 === 0 : true) snare(at(30, s), 0.18 + (s / 28) * 0.7);
  for (let s = 16; s < 28; s += 2) { kick(at(30, s), 0.8); chug(33 + 12, at(30, s), 1.2 * S, 0.3 + s * 0.008); }
  { const f = k.noise(at(30, 0), 0.03, 0.14, drums, "bandpass", 500, 1.2, 27 * S); f.frequency.setValueAtTime(400, at(30, 0)); f.frequency.exponentialRampToValueAtTime(6500, at(31, 12)); }
  });
  // 32–39 teurastus: kaikki mukana
  for (let b = 0; b < 8; b++) k.later(at(32 + b, 0), () => {
    const bar = 32 + b; if (b === 7) { crash(at(bar, 0), 0.25); riff(bar, RT); for (let s = 0; s < 16; s += 2) { kick(at(bar, s)); snare(at(bar, s), 0.55 + s * 0.03); } anvil(at(bar, 0)); return; }
    polka(bar, HARM[b % 4], true); if (b % 2 === 0) crash(at(bar, 0), 0.28); anvil(at(bar, 4), 0.08); anvil(at(bar, 12), 0.1);
    const [x, y] = [[77, 81], [82, 79], [79, 76], [77, 74]][b % 4]; k.strings(x, at(bar, 0), 7.6 * S, 0.034, str, 0.05, 4200); k.strings(y, at(bar, 8), 7.6 * S, 0.034, str, 0.05, 4200);
    if (b >= 4) for (let s = 1; s < 16; s += 2) kick(at(bar, s), 0.42);
  });
  const END = THEME.slice(0, 16);
  sing(32, THEME, 0.13, acc(0.5)); sing(36, END, 0.13, acc(0.5)); sing(32, THEME, 0.06, acc(0), 12); sing(36, END, 0.07, acc(0), 12);
  sing(32, THEME, 0.075, (m, t, d, v) => k.brass(m - 12, t, d, v, horn, 2800)); sing(36, END, 0.085, (m, t, d, v) => k.brass(m - 12, t, d, v, horn, 3200));
}

// ---- Valikko ----
// Sama rakenne ja rytmi molemmissa: 4 alku, 8 teema, 8 väliosa, 4 teema. Vanilla on F-duuri, Arena sen rinnakkaismolli d.
const MAJOR = { 69: 72, 73: 76, 74: 77, 76: 79, 70: 74, 67: 70, 65: 69, 62: 65 };
const BRIDGE = [[0, 74, 3], [3, 77, 1], [4, 74, 2], [6, 70, 2], [8, 72, 3], [11, 69, 1], [12, 72, 4], [16, 70, 3], [19, 74, 1], [20, 79, 2], [22, 77, 2], [24, 76, 6],
  [32, 77, 3], [35, 79, 1], [36, 77, 2], [38, 74, 2], [40, 72, 3], [43, 77, 1], [44, 72, 2], [46, 69, 2], [48, 70, 2], [50, 74, 2], [52, 76, 2], [54, 79, 2], [56, 77, 6]];
const DARK = [70, 74, 70, 67, 69, 65, 69, 67, 70, 75, 74, 73, 74, 75, 74, 70, 69, 74, 69, 65, 67, 70, 73, 76, 74];
const BRIDGE_DARK = BRIDGE.map(([i, , d], n) => [i, DARK[n], d]);

function vanilla(k, S) {
  const { out, pump, sp, filt, pan, gain } = k, at = (bar, s) => LEAD_IN + (bar * 16 + s) * S + (s % 4 === 2 ? 0.12 * S : 0);
  const rev = k.reverb(1.7, 0.65, 1.2);
  const drums = gain(0.9, out); drums.connect(gain(0.14, rev));
  const bass = filt("lowpass", 1100, 0.6, gain(0.9, pump));
  const uke = filt("highpass", 170, 0.7, gain(1.5, pan(0.34, pump))); uke.connect(gain(0.3, rev));
  const wood = pan(-0.3, pump); wood.connect(gain(0.35, rev));
  const box = filt("lowpass", 3600, 0.5, pan(0.12, out)); box.connect(gain(0.5, rev));
  const lips = gain(0.62, pan(-0.06, out)); lips.connect(gain(0.75, rev));

  const CH = { F: [41, 36, [60, 65, 69]], C: [36, 43, [60, 64, 70]], Bb: [34, 41, [62, 65, 70]], Gm: [43, 38, [62, 67, 70]], A: [45, 40, [60, 65, 69]], GC: [43, 36, [62, 65, 70], [60, 64, 70]] };
  const FORM = ["F", "Bb", "C", "F", "F", "C", "C", "F", "F", "C", "C", "F", "Bb", "F", "Gm", "C", "Bb", "A", "GC", "F", "F", "C", "C", "F"];
  const upright = (m, t, d, v) => { k.pluck(m, t, d, v, bass, { bright: 0.14, t60: 1.8, pick: 0.3, damp: 0.5, secs: 2, rel: 0.05 }); k.tone(mtof(m), t, d, v * 0.3, bass, "sine", 0.008); };
  const strum = (ch, t, v, d) => ch.forEach((m, i) => k.pluck(m, t + i * 0.011 + sp(0.003), d, v, uke, { bright: 0.5, t60: 1.1, pick: 0.3, damp: 0.45, secs: 1.2, rel: 0.03 }));
  const marimba = (m, t, d, v) => { const f = mtof(m); k.tone(f, t, 0.45, v, wood); k.tone(f * 3.98, t, 0.08, v * 0.3, wood); k.tone(f * 9.9, t, 0.025, v * 0.12, wood); k.noise(t, 0.008, v * 0.25, wood, "bandpass", f * 2, 2); };
  // viheltäjä: melkein puhdas ääni, liukuu säveleen ja alkaa värähdellä vasta pitkillä sävelillä
  const whistle = (m, t, d, v) => {
    const f = mtof(m + 12), g = gain(0, lips), o = k.osc("sine", f * 0.965, t, t + d + 0.3, g), l = k.c.createOscillator(), lg = gain(0, o.frequency);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.06); l.frequency.value = 5.4; l.connect(lg); lg.gain.setValueAtTime(0, t + 0.16); lg.gain.linearRampToValueAtTime(f * 0.011, t + 0.45); l.start(t); l.stop(t + d + 0.3);
    k.hold(g, t, 0.035, v, d, 0.045); k.osc("sine", f * 2, t, t + d + 0.3, gain(0.05, g));
    k.noise(t, d + 0.05, v * 0.16, lips, "bandpass", f, 6, 0.03);
  };
  const acc = (m, t, d, v) => k.reeds(m, t, d, v, box, 0.15);
  const sing = (bar, notes, v, fn, up = 0) => { for (const [i, m, d] of notes) k.later(at(bar, i * 2), () => fn(m + up, at(bar, i * 2) + sp(0.006), d * 2 * S * 0.9, v)); };

  FORM.forEach((name, bar) => k.later(at(bar, 0), () => {
    const [r, f, a, b = a] = CH[name], full = bar >= 4;
    upright(r, at(bar, 0) + sp(0.004), 6 * S, 0.56); upright(name === "GC" ? 36 : f, at(bar, 8) + sp(0.004), 6 * S, 0.48);
    if (bar % 4 === 3) upright(FORM[(bar + 1) % 24] === "F" ? 40 : 33, at(bar, 14), 1.8 * S, 0.36);
    strum(a, at(bar, 4), 0.15, 2.4 * S); strum(b, at(bar, 12), 0.15, 2.4 * S); if (full) { strum(a, at(bar, 6), 0.07, S); strum(b, at(bar, 14), 0.09, S); }
    k.kick(at(bar, 0), 0.5, drums, 55, 120, 0.2); k.kick(at(bar, 8), 0.4, drums, 55, 120, 0.2);
    for (const s of [4, 12]) { k.noise(at(bar, s), 0.12, 0.17, drums, "bandpass", 3000, 0.5); k.tone(220, at(bar, s), 0.05, 0.07, drums); }
    for (let s = 0; s < 16; s += 2) k.noise(at(bar, s) + sp(0.004), 0.035, s % 4 ? 0.26 : 0.13, drums, "highpass", 7000, 0.7);
    if (bar % 2) k.tone(1850, at(bar, 14), 0.03, 0.06, drums), k.tone(2780, at(bar, 14), 0.02, 0.03, drums);
    if (bar >= 12 && bar < 20) a.forEach((m) => k.reeds(m, at(bar, 0), 14 * S, 0.018, box, 0));
  }));
  // alku: marimba vihjaa teeman ensimmäisistä sävelistä
  sing(0, [[0, 72, 1], [2, 76, 1], [3, 77, 1], [4, 81, 1], [10, 74, 1], [11, 77, 1], [12, 82, 1], [16, 72, 1], [18, 76, 1], [19, 79, 1], [20, 82, 1], [24, 81, 1], [26, 77, 1], [28, 72, 1]], 0.13, marimba);
  const T = THEME.map(([i, m, d]) => [i, MAJOR[m], d]), under = { 72: 69, 76: 70, 77: 69, 79: 72, 74: 70, 70: 64, 69: 65, 65: 60 };
  sing(4, T, 0.12, whistle); sing(4, T, 0.05, marimba);
  sing(8, T, 0.075, acc); sing(8, T.map(([i, m, d]) => [i, under[m], d]), 0.04, acc); sing(8, T, 0.12, marimba);
  sing(12, BRIDGE, 0.11, whistle); sing(12, [[6, 82, 1], [7, 77, 1], [14, 81, 1], [15, 77, 1], [28, 76, 1], [29, 79, 1], [30, 82, 1], [38, 82, 1], [46, 81, 1], [60, 77, 1], [61, 81, 1], [62, 84, 1]], 0.08, marimba);
  sing(20, T, 0.11, whistle); sing(20, T, 0.06, acc); sing(20, T, 0.09, marimba, 12);
}

function arena(k, S) {
  const { out, pump, sp, filt, pan, gain, shape } = k, at = (bar, s) => LEAD_IN + (bar * 16 + s) * S;
  const rev = k.reverb(2.6, 0.6, 1.5);
  const drums = gain(1, out); drums.connect(gain(0.3, rev));
  const cab = (d) => filt("highpass", 90, 0.7, filt("peaking", 750, 0.8, filt("lowpass", 4200, 0.8, filt("lowpass", 5200, 0.7, d)), -3));
  const gtr = [-0.7, 0.7].map((p) => gain(1, shape(8, cab(gain(0.2, pan(p, pump))))));
  const bass = gain(1, shape(2.6, filt("lowpass", 1100, 0.8, gain(0.17, pump)))), sub = gain(0.13, pump);
  const horn = gain(1.25, pan(-0.12, out)); horn.connect(gain(0.8, rev));
  const box = filt("highpass", 180, 0.6, filt("lowpass", 5200, 0.6, gain(1.3, pan(0.16, out)))); box.connect(gain(0.6, rev));
  const str = pan(0.25, pump); str.connect(gain(0.8, rev));
  const irons = pan(0.45, drums);

  const CH = { Dm: [38, [57, 62, 65]], Gm: [43, [58, 62, 67]], A: [33, [57, 61, 64]], Eb: [39, [58, 63, 67]], EA: [39, [58, 63, 67], 33, [57, 61, 64]] };
  const FORM = ["Dm", "Gm", "A", "Dm", "Dm", "A", "A", "Dm", "Dm", "A", "A", "Dm", "Gm", "Dm", "Eb", "A", "Gm", "Dm", "EA", "Dm", "Dm", "A", "A", "Dm"];
  const power = (m, t, d, v) => gtr.forEach((g, i) => { for (const x of [0, 7, 12]) k.pluck(m + x, t + 0.003 + sp(0.006), d, v, g, { bright: 0.7, t60: 4, pick: 0.13, damp: 0.35, secs: 3, rel: 0.04, v: i }); });
  const chug = (m, t, v) => gtr.forEach((g, i) => { for (const x of [0, 7]) k.pluck(m + x, t + 0.003 + sp(0.005), 1.1 * S, v, g, { bright: 0.5, t60: 0.32, pick: 0.1, damp: 0.5, secs: 0.5, rel: 0.012, v: i }); });
  const low = (m, t, d, v) => { const g = gain(0, bass), f = mtof(m); k.hold(g, t, 0.006, v, d * 0.9, 0.03); k.osc("sawtooth", f, t, t + d + 0.2, g, -4); k.osc("square", f, t, t + d + 0.2, gain(0.5, g), 5); const s = gain(0, sub); k.hold(s, t, 0.006, v, d * 0.9, 0.04); k.osc("sine", f, t, t + d + 0.2, s); };
  const drum = (m, t, v) => { const f = mtof(m), o = k.tone(f * 1.7, t, 0.55, v, drums); o.frequency.exponentialRampToValueAtTime(f, t + 0.06); k.noise(t, 0.05, v * 0.5, drums, "bandpass", 900, 0.6); k.noise(t, 0.012, v * 0.4, drums, "bandpass", 2800, 0.8); };
  const snare = (t, v) => { k.tone(190, t, 0.13, 0.45 * v, drums).frequency.exponentialRampToValueAtTime(150, t + 0.1); k.noise(t, 0.2, 0.55 * v, drums, "bandpass", 2300, 0.45); k.noise(t, 0.18, 1.1 * v, drums, "highpass", 4500); };
  const anvil = (t, v) => { for (const [r, a, d] of [[1, 1, 0.7], [1.47, 0.7, 0.5], [2.09, 0.55, 0.34], [2.56, 0.45, 0.26], [3.93, 0.3, 0.14]]) k.tone(780 * r, t, d, v * a, irons); k.noise(t, 0.012, v * 2, irons, "bandpass", 4200, 0.8); };
  const crash = (t, v) => { k.noise(t, 2, v * 2.6, drums, "highpass", 5000, 0.5); k.noise(t, 0.6, v * 0.6, drums, "bandpass", 3200, 0.6); };
  const brass = (m, t, d, v) => { k.brass(m - 12, t, d, v, horn, 3800); k.brass(m - 24, t, d, v * 0.7, horn, 1300); };
  const acc = (m, t, d, v) => k.reeds(m, t, d, v, box, 0.45);
  const sing = (bar, notes, v, fn, up = 0) => { for (const [i, m, d] of notes) k.later(at(bar, i * 2), () => fn(m + up, at(bar, i * 2) + sp(0.004), d * 2 * S * 0.9, v)); };

  FORM.forEach((name, bar) => k.later(at(bar, 0), () => {
    const [r, a, r2 = r, b = a] = CH[name], big = bar >= 8, sect = bar === 4 || bar === 8 || bar === 12 || bar === 16 || bar === 20;
    // puolikas tahti: iso rumpu ykkösellä, virveli kolmosella, tomit vastaavat
    k.kick(at(bar, 0), 0.95, drums, 45, 190, 0.34); k.dip(at(bar, 0), 0.6, 0.22); if (big) { k.kick(at(bar, 6), 0.6, drums, 45, 190, 0.26); k.kick(at(bar, 10), 0.75, drums, 45, 190, 0.28); }
    snare(at(bar, 8), bar < 4 ? 0.45 : 0.9);
    for (const [s, m, v] of [[3, 41, 0.3], [6, 45, 0.45], [11, 41, 0.35], [14, 38, 0.5], [15, 38, 0.4]]) drum(m, at(bar, s), v * (bar < 4 ? 1.1 : 0.8));
    if (bar % 4 === 3) [[10, 50], [11, 50], [12, 45], [13, 45], [14, 41], [15, 38]].forEach(([s, m]) => drum(m, at(bar, s), 0.55));
    for (let s = 0; s < 16; s += 2) k.noise(at(bar, s), 0.04, s % 4 ? 0.3 : 0.5, drums, "highpass", 7000, 0.8);
    if (bar % 2) anvil(at(bar, 4), 0.07); if (sect || bar === 0) crash(at(bar, 0), 0.24);
    low(r, at(bar, 0), 7.5 * S, 0.5); low(r2, at(bar, 8), 7.5 * S, 0.46);
    if (bar >= 4) { power(r, at(bar, 0), 5.5 * S, 0.42); for (const s of [6, 7, 8, 10, 11, 12, 14]) chug(s < 8 ? r : r2, at(bar, s), s % 4 ? 0.34 : 0.44); }
    else for (const s of [0, 3, 6, 8, 11, 14]) chug(r, at(bar, s), 0.4);
    a.forEach((m) => k.strings(m, at(bar, 0), 7.7 * S, big ? 0.017 : 0.022, str, 0.1, 1900)); b.forEach((m) => k.strings(m, at(bar, 8), 7.7 * S, big ? 0.017 : 0.022, str, 0.1, 1900));
  }));
  const under = { 69: 65, 73: 67, 74: 65, 76: 69, 70: 67, 67: 61, 65: 62, 62: 57 };
  sing(0, [[0, 69, 1], [2, 73, 1], [3, 74, 1], [4, 77, 3], [16, 69, 1], [18, 73, 1], [19, 76, 1], [20, 79, 3], [24, 77, 2], [26, 74, 1.5], [28, 69, 3]], 0.07, acc);
  sing(4, THEME, 0.13, brass);
  sing(8, THEME, 0.105, acc); sing(8, THEME.map(([i, m, d]) => [i, under[m], d]), 0.055, acc); sing(8, THEME, 0.08, brass);
  sing(12, BRIDGE_DARK, 0.125, brass); sing(12, BRIDGE_DARK, 0.03, (m, t, d, v) => k.strings(m, t, d, v, str, 0.04, 4200), 12);
  sing(20, THEME, 0.12, brass); sing(20, THEME, 0.095, acc); sing(20, THEME, 0.03, (m, t, d, v) => k.strings(m, t, d, v, str, 0.04, 4200), 12);
}
