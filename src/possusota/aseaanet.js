// Aseiden, osumien ja possujen äänet. Kaikki syntetisoidaan, kuten pelin muutkin äänet (src/js/audio.js).
// Kertaäänet: fx.play(nimi, panorointi −1..1, voima k, x). Jatkuvat: fx.loop(nimi, taso 0..1, x, panorointi) joka askeleella.
import { bus } from "../js/audio.js";
import { gore as setting } from "./asetukset.js";

const R = (a, b) => a + Math.random() * (b - a), near = (v, a = 0.08) => v * R(1 - a, 1 + a);
// lyhin väli saman äänen toistoille, s: sarjatuli ja haulit eivät puuroudu
const GAP = { flesh: 0.045, ping: 0.05, dirt: 0.05, casing: 0.04, shell: 0.05, clank: 0.06, plate: 0.06, boom: 0.09, gore: 0.15, thud: 0.1, lock: 0.12, zap: 0.05, mineDrop: 0.07, mineArm: 0.6 };

// Yksi sarja yhtä äänikontekstia kohden (peli tai testin offline-konteksti)
export function kit({ ctx, sfx, noise }) {
  // Yhteinen kaiku: pieni huone. Kaikki laukaukset ja räjähdykset soivat samassa tilassa.
  const rate = ctx.sampleRate, ir = ctx.createBuffer(2, rate * 1.1, rate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c); let y = 0;
    for (let i = 0; i < d.length; i++) { const t = i / rate; y += ((Math.random() * 2 - 1) - y) * (0.78 * Math.exp(-3.5 * t) + 0.12); d[i] = y * Math.exp(-6.5 * t) * Math.min(1, t / 0.006); }
  }
  const room = ctx.createConvolver(), roomG = ctx.createGain(); room.buffer = ir; roomG.gain.value = 0.9; room.connect(roomG); roomG.connect(sfx);
  // Särö tekee laukauksista tiiviitä eikä pelkästään kovia
  const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) curve[i] = Math.tanh((i / 512 - 1) * 2.6);
  const drive = ctx.createWaveShaper(), driveG = ctx.createGain(); drive.curve = curve; drive.oversample = "2x"; driveG.gain.value = 0.62; drive.connect(driveG); driveG.connect(sfx);
  // Rätinä: harvat satunnaiset naksahdukset silmukassa (palaminen, sähkö)
  const crackle = ctx.createBuffer(1, rate * 2, rate);
  { const d = crackle.getChannelData(0); for (let n = 0; n < 60; n++) { const at = Math.floor(Math.random() * (d.length - 900)), a = R(0.2, 1) ** 2, len = R(60, 800); for (let i = 0; i < len; i++) d[at + i] += (Math.random() * 2 - 1) * a * Math.exp(-5 * i / len); } }

  // kanava: panorointi → suora (tai särön läpi) + kaikulähetys
  function chan(pan, level, wet, hard) {
    const g = ctx.createGain(), p = ctx.createStereoPanner(), w = ctx.createGain();
    g.gain.value = level; p.pan.value = pan; w.gain.value = wet;
    g.connect(p); p.connect(hard ? drive : sfx); p.connect(w); w.connect(room);
    return g;
  }
  function shape(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function osc(o, type, f0, f1, t, d, peak, a = 0.002) {
    const s = ctx.createOscillator(), g = ctx.createGain();
    s.type = type; s.frequency.setValueAtTime(f0, t); if (f1 !== f0) s.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    shape(g, t, a, peak, d); s.connect(g); g.connect(o); s.start(t); s.stop(t + a + d + 0.03);
    return s;
  }
  function hiss(o, type, f0, f1, q, t, d, peak, a = 0.001) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    shape(g, t, a, peak, d); s.connect(f); f.connect(g); g.connect(o); s.start(t, Math.random() * 0.9); s.stop(t + a + d + 0.03);
  }
  const ring = (o, f, parts, t, peak) => parts.forEach(([r, a, d]) => osc(o, "sine", f * r, f * r, t, d, peak * a));
  const click = (o, t, f, peak, d = 0.018) => hiss(o, "bandpass", f, f, 1.6, t, d, peak);
  const squelch = (o, t, k) => { if (!setting.on) return; hiss(o, "bandpass", R(350, 550), R(1100, 1700), 4, t, R(0.05, 0.09), 0.9 * k, 0.006); hiss(o, "bandpass", R(900, 1300), R(260, 400), 5, t + 0.05, R(0.05, 0.1), 0.7 * k, 0.004); };

  // Possun ääni: karhea lähde kolmen formantin läpi. d kesto, f sävelkorkeus, bend = [alku, huippu, loppu]
  function voice(o, t, d, f, bend, peak, rough) {
    const s = ctx.createOscillator(), n = ctx.createBufferSource(), ng = ctx.createGain(), mix = ctx.createGain(), am = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
    s.type = "sawtooth"; s.frequency.setValueAtTime(f * bend[0], t); s.frequency.exponentialRampToValueAtTime(f * bend[1], t + d * 0.28); s.frequency.exponentialRampToValueAtTime(f * bend[2], t + d);
    n.buffer = noise; n.loop = true; ng.gain.value = 0.3; n.connect(ng); ng.connect(mix); s.connect(mix);
    l.type = "triangle"; l.frequency.value = R(62, 84); lg.gain.value = rough; am.gain.value = 1 - rough * 0.5; l.connect(lg); lg.connect(am.gain);
    for (const [ff, q, a] of [[820, 4, 1], [1750, 6, 0.9], [3100, 7, 0.5]]) {
      const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = "bandpass"; b.Q.value = q; bg.gain.value = a;
      b.frequency.setValueAtTime(ff * 0.8, t); b.frequency.linearRampToValueAtTime(ff * 1.15, t + d * 0.3); b.frequency.linearRampToValueAtTime(ff * 0.75, t + d);
      mix.connect(b); b.connect(bg); bg.connect(am);
    }
    am.connect(g); g.connect(o);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.02); g.gain.setValueAtTime(peak, t + d * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    for (const x of [s, n, l]) { x.start(t); x.stop(t + d + 0.03); }
  }

  const P = {
    // ---- laukaukset ----
    gatling(t, p) {
      const o = chan(p, 1, 0.22, true);
      hiss(o, "bandpass", near(2300), 800, 0.6, t, 0.065, 2.4); hiss(o, "lowpass", 1100, 220, 0.7, t, 0.08, 0.9);
      osc(o, "triangle", near(190), 58, t, 0.07, 0.9); click(o, t + 0.022, 4200, 0.18, 0.01);
    },
    rifle(t, p) {
      const o = chan(p, 0.95, 0.75, true);
      hiss(o, "highpass", 2600, 2600, 0.7, t, 0.07, 2.4); hiss(o, "bandpass", 2400, 500, 0.6, t, 0.26, 2.6); osc(o, "sine", 170, 36, t, 0.3, 1.2);
      const q = chan(p, 1, 0.25); hiss(q, "lowpass", 1500, 220, 0.7, t + 0.03, 0.9, 0.35, 0.02);
      click(q, t + 0.5, 1900, 0.5, 0.02); click(q, t + 0.56, 1100, 0.4, 0.03); click(q, t + 0.72, 2300, 0.55, 0.025);
    },
    shotgun(t, p) {
      const o = chan(p, 0.9, 0.55, true);
      hiss(o, "lowpass", 8000, 700, 0.7, t, 0.24, 1.7); hiss(o, "bandpass", 1700, 600, 0.6, t, 0.2, 2.4); osc(o, "sine", 125, 34, t, 0.26, 1.2);
      const q = chan(p, 1.1, 0.15); // pumppu
      hiss(q, "bandpass", 1500, 2600, 2, t + 0.36, 0.05, 0.6, 0.012); click(q, t + 0.41, 1300, 0.6, 0.03); hiss(q, "bandpass", 2600, 1500, 2, t + 0.5, 0.05, 0.6, 0.012); click(q, t + 0.55, 950, 0.7, 0.035);
    },
    cannon(t, p) {
      const o = chan(p, 0.72, 0.5, true);
      osc(o, "sine", near(125), 33, t, 0.32, 1.2); hiss(o, "lowpass", 2600, 200, 0.7, t, 0.3, 1.3); hiss(o, "bandpass", 1150, 330, 0.7, t, 0.2, 2); hiss(o, "highpass", 2200, 2200, 0.7, t, 0.03, 1.3);
    },
    mortar(t, p) {
      const o = chan(p, 1.15, 0.45);
      osc(o, "sine", 230, 72, t, 0.18, 0.95); hiss(o, "bandpass", 340, 210, 7, t, 0.24, 2.2); hiss(o, "bandpass", 1500, 700, 0.8, t, 0.09, 0.8); ring(o, 415, [[1, 1, 0.3], [2.7, 0.4, 0.14]], t, 0.1);
    },
    harpoon(t, p) {
      const o = chan(p, 1.15, 0.3);
      hiss(o, "bandpass", 2600, 1100, 0.7, t, 0.13, 1.4); osc(o, "triangle", 340, 80, t, 0.11, 0.9); const s = osc(o, "triangle", 196, 150, t + 0.01, 0.4, 0.22);
      s.detune.setValueAtTime(90, t); s.detune.linearRampToValueAtTime(-60, t + 0.3); hiss(o, "bandpass", 3200, 1700, 3, t + 0.05, 0.3, 0.22, 0.05); // köysi juoksee
    },
    rocket(t, p) {
      const o = chan(p, 1.1, 0.4);
      hiss(o, "bandpass", 600, 2600, 0.7, t, 0.45, 1.6, 0.03); osc(o, "sine", 130, 48, t, 0.2, 0.8); hiss(o, "highpass", 3000, 3000, 0.7, t, 0.03, 0.4);
    },
    // ---- räjähdykset ----
    boom(t, p, k) {                                        // k ≈ 0.8 raketti, 1.3 miina ja kranaatti, 1.8 kuolinpanos
      const o = chan(p, Math.min(1, 0.55 + 0.28 * k), 0.8, true);
      osc(o, "sine", 118 / k ** 0.4, 24, t, 0.4 + 0.25 * k, 1.3); hiss(o, "lowpass", 3800, 110, 0.7, t, 0.45 + 0.35 * k, 1.2); hiss(o, "highpass", 1700, 1700, 0.7, t, 0.06, 1.6); hiss(o, "bandpass", 1500, 260, 0.6, t, 0.35 + 0.2 * k, 1.8);
      const q = chan(p, 1.1, 0.4); for (let i = 0; i < 4 + 4 * k; i++) click(q, t + R(0.12, 0.35 + 0.4 * k), R(700, 3200), R(0.08, 0.35), R(0.01, 0.035));
    },
    stomp(t, p) {
      const o = chan(p, 0.95, 0.5);
      osc(o, "sine", 84, 27, t, 0.42, 1); hiss(o, "lowpass", 700, 90, 0.7, t, 0.3, 0.9);
      const s = osc(o, "triangle", 150, 105, t + 0.01, 0.5, 0.2), l = ctx.createOscillator(), lg = ctx.createGain(); // jouset jäävät värisemään
      l.frequency.setValueAtTime(26, t); l.frequency.linearRampToValueAtTime(13, t + 0.5); lg.gain.value = 45; l.connect(lg); lg.connect(s.frequency); l.start(t); l.stop(t + 0.55);
    },
    zap(t, p) {
      const o = chan(p, 0.7, 0.5, true);
      hiss(o, "highpass", 3200, 1800, 0.7, t, 0.06, 1.2);
      for (let i = 0; i < 5; i++) { const at = t + i * R(0.03, 0.05); hiss(o, "bandpass", R(1600, 4200), R(700, 1500), 2, at, R(0.02, 0.05), R(0.5, 1)); osc(o, "sawtooth", R(90, 125), R(60, 90), at, 0.04, 0.4); }
      osc(o, "sine", 95, 40, t, 0.16, 0.7);
    },
    // ---- miinat ----
    // miinat: pehmeä tömähdys maahan, yksi matala naksahdus koko joukolle ja lyhyt jousen loksahdus. Ei piippauksia.
    mineDrop(t, p) { const o = chan(p, 0.8, 0.08); osc(o, "sine", near(150), 62, t, 0.07, 0.8); hiss(o, "lowpass", near(700), 220, 0.7, t, 0.04, 0.5); },
    mineArm(t, p) { const o = chan(p, 0.5, 0.06); click(o, t, 900, 0.5, 0.016); osc(o, "sine", 300, 240, t, 0.04, 0.3); },
    mineTrip(t, p) { const o = chan(p, 0.9, 0.06); click(o, t, 1150, 0.7, 0.016); osc(o, "triangle", 520, 360, t, 0.04, 0.35); },
    // ---- mekaniikka ----
    lock(t, p) { const o = chan(p, 1.1, 0.08); click(o, t, 2100, 0.6, 0.014); click(o, t + 0.05, 1450, 0.7, 0.02); },
    ratchet(t, p) { const o = chan(p, 1.1, 0.08); click(o, t, near(2500, 0.15), 0.8, 0.012); osc(o, "triangle", near(820), 500, t, 0.02, 0.35); },
    spring(t, p) { const o = chan(p, 0.9, 0.1); osc(o, "triangle", near(130), 430, t, 0.15, 0.7, 0.006); osc(o, "sine", near(265), 840, t + 0.015, 0.17, 0.3, 0.006); },
    casing(t, p) { const o = chan(p, 0.38, 0.1); ring(o, R(3900, 5400), [[1, 1, 0.09], [1.63, 0.6, 0.06]], t, 0.4); },
    shell(t, p) { const o = chan(p, 0.55, 0.1); ring(o, R(1500, 1900), [[1, 1, 0.05], [2.2, 0.5, 0.04]], t, 0.4); click(o, t, 2600, 0.4, 0.01); },
    smoke(t, p) { const o = chan(p, 0.4, 0.3); for (const d of [0, 0.06]) { osc(o, "sine", 260, 80, t + d, 0.08, 0.7); click(o, t + d, 1200, 0.5, 0.03); } hiss(o, "highpass", 1900, 3800, 0.6, t + 0.05, 1.5, 0.2, 0.08); },
    // torvi: kaksi messinkistä säveltä, lyhyt ja pitkä. Kirkkaus aukeaa puhalluksen mukana. x = sävelkorkeus
    horn(t, p, k, x = 1) {
      const o = chan(p, 0.8, 0.4); for (const [s, d, f] of [[0, 0.1, 392], [0.14, 0.42, 523]]) {
        const at = t + s, b = ctx.createBiquadFilter(), g = ctx.createGain(); b.type = "lowpass"; b.Q.value = 1.2; b.frequency.setValueAtTime(500, at); b.frequency.linearRampToValueAtTime(3400, at + 0.05); b.frequency.linearRampToValueAtTime(1700, at + d + 0.1);
        g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.42, at + 0.022); g.gain.setValueAtTime(0.36, at + d); g.gain.exponentialRampToValueAtTime(0.0001, at + d + 0.1); b.connect(g); g.connect(o);
        for (const c of [-5, 5]) { const w = ctx.createOscillator(); w.type = "sawtooth"; w.detune.value = c; w.frequency.setValueAtTime(f * x * 0.94, at); w.frequency.exponentialRampToValueAtTime(f * x, at + 0.03); w.connect(b); w.start(at); w.stop(at + d + 0.13); }
        hiss(o, "bandpass", 1800, 1200, 0.8, at, 0.04, 0.2);
      }
    },
    // ---- osumat ----
    ping(t, p) { const o = chan(p, 1.6, 0.3); ring(o, near(1650, 0.15), [[1, 1, 0.22], [2.76, 0.5, 0.12], [5.4, 0.25, 0.06]], t, 0.22); click(o, t, 3500, 0.6, 0.012); if (Math.random() < 0.6) osc(o, "sine", R(2600, 3600), R(700, 1100), t + 0.01, R(0.2, 0.32), 0.12); },
    dirt(t, p) { const o = chan(p, 1.7, 0.1); hiss(o, "lowpass", near(1400), 260, 0.8, t, 0.06, 0.9); click(o, t, 900, 0.4, 0.015); },
    clank(t, p) { const o = chan(p, 1.6, 0.35); ring(o, near(690), [[1, 1, 0.42], [1.51, 0.7, 0.3], [2.74, 0.5, 0.2], [4.1, 0.3, 0.1]], t, 0.26); click(o, t, 2800, 0.9, 0.012); },
    plate(t, p) { const o = chan(p, 1.9, 0.2); ring(o, near(305), [[1, 1, 0.13], [2.2, 0.7, 0.1], [3.9, 0.4, 0.05]], t, 0.35); click(o, t, 1500, 0.9, 0.02); },
    flesh(t, p, k) { const o = chan(p, 0.55 + 0.6 * k, 0.12); hiss(o, "lowpass", 1300, 170, 0.8, t, 0.09 + 0.05 * k, 1); osc(o, "sine", near(140), 46, t, 0.09 + 0.06 * k, 0.8); squelch(o, t + 0.015, 0.5 + 0.5 * k); },
    stab(t, p) { const o = chan(p, 1.3, 0.15); hiss(o, "highpass", 3400, 1800, 0.8, t, 0.03, 0.5); squelch(o, t + 0.01, 1); squelch(o, t + 0.09, 0.8); osc(o, "sine", 120, 45, t, 0.12, 0.8); },
    gore(t, p) { const o = chan(p, 1.5, 0.2); hiss(o, "lowpass", 900, 120, 0.8, t, 0.2, 1); osc(o, "sine", 95, 32, t, 0.22, 0.9); for (let i = 0; i < 6; i++) squelch(o, t + R(0, 0.12) + i * 0.07, R(0.45, 1) * (1 - i * 0.1)); },
    thud(t, p, k) { const o = chan(p, 0.35 + 0.5 * k, 0.15); osc(o, "sine", near(112), 42, t, 0.14, 0.9); hiss(o, "lowpass", 620, 160, 0.8, t, 0.09, 0.8); },
    // ---- possu ---- x = sävelkorkeus
    grunt(t, p, k, x = 1) { voice(chan(p, 0.75, 0.12), t, R(0.13, 0.19), near(150 * x), [1, 1.35, 0.7], 0.75, 0.8); },
    squeal(t, p, k, x = 1) { voice(chan(p, 0.5, 0.22), t, 0.26 + 0.42 * k, near(470 * x), [0.75, 1.5 + 0.35 * k, 0.8], 0.5 + 0.3 * k, 0.5); },
    death(t, p, k, x = 1) { const o = chan(p, 0.68, 0.3); voice(o, t, 0.75, near(520 * x), [0.8, 1.75, 0.55], 0.8, 0.55); voice(o, t + 0.72, 0.5, near(135 * x), [1.1, 0.9, 0.45], 0.55, 1); },
  };

  // ---- Jatkuvat äänet: taso häipyy itsestään, jos sitä ei päivitetä (vuoro loppui, sivu pysähtyi) ----
  const src = (buf, o, type, f, q, a) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = a; s.connect(b); b.connect(g); g.connect(o); s.start(0, Math.random() * 0.9); return b.frequency; };
  const drone = (o, type, f, a) => { const s = ctx.createOscillator(), g = ctx.createGain(); s.type = type; s.frequency.value = f; g.gain.value = a; s.connect(g); g.connect(o); s.start(); return s.frequency; };
  const L = {                                              // palauttaa [taso, x → [[parametri, arvo], …]]
    motor(o) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1500; f.connect(o); const a = drone(f, "sawtooth", 40, 0.5), b = drone(f, "square", 81, 0.16), n = src(noise, o, "bandpass", 900, 1.5, 0.35); return [0.27, (x) => [[a, 38 + 250 * x], [b, 77 + 503 * x], [n, 500 + 1500 * x]]]; },
    flame(o) { src(noise, o, "lowpass", 520, 0.7, 1.1); const n = src(noise, o, "bandpass", 1300, 0.6, 0.6); src(crackle, o, "highpass", 900, 0.7, 0.5); return [0.62, () => [[n, R(900, 1900)]]]; },
    burn(o) { src(noise, o, "lowpass", 340, 0.7, 0.5); src(crackle, o, "bandpass", 1900, 0.5, 1.3); return [0.62, () => []]; },
    charge(o) { const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1200; f.Q.value = 0.8; f.connect(o); const a = drone(f, "sawtooth", 100, 0.7), b = drone(f, "square", 101.5, 0.4); src(crackle, o, "highpass", 2200, 0.7, 1.2); return [0.36, (x) => [[a, 92 + 170 * x], [b, 93.5 + 176 * x], [f.frequency, 900 + 2600 * x]]]; },
    jet(o) { src(noise, o, "lowpass", 420, 0.7, 0.9); const n = src(noise, o, "bandpass", 1100, 0.8, 0.9); return [0.4, (x) => [[n, 800 + 1400 * x]]]; },
    drag(o) { const n = src(noise, o, "bandpass", 1300, 1.2, 1.1), h = drone(o, "triangle", 70, 0.35); src(crackle, o, "highpass", 1500, 0.7, 0.8); return [0.4, (x) => [[n, 900 + 1300 * x], [h, 62 + 70 * x]]]; },
    whistle(o) { const a = drone(o, "sine", 1600, 0.7), n = src(noise, o, "bandpass", 1600, 14, 1.6); return [0.13, (x) => [[a, 2300 - 1500 * x], [n, 2300 - 1500 * x]]]; },
  };
  const live = {}, last = {};
  return {
    play(name, pan = 0, k = 1, x = 1, at = 0) {
      const t = (at || ctx.currentTime) + 0.005;
      if (GAP[name]) { if (t - (last[name] ?? -9) < GAP[name]) return; last[name] = t; }
      P[name](t, pan, k, x);
    },
    loop(name, level, x = 0, pan = 0, at = 0) {
      let l = live[name];
      if (!l && level <= 0) return;
      const t = at || ctx.currentTime;
      if (!l) { const g = ctx.createGain(), p = ctx.createStereoPanner(), w = ctx.createGain(); g.gain.value = 0; w.gain.value = 0.15; g.connect(p); p.connect(sfx); p.connect(w); w.connect(room); const [amp, set] = L[name](g); l = live[name] = { g, p, amp, set, t: -9, on: false }; }
      if (t - l.t < 0.04 || (!l.on && level <= 0)) return;
      l.t = t; l.on = level > 0;
      const a = l.g.gain; a.cancelScheduledValues(t); a.setTargetAtTime(level * l.amp, t, level > 0 ? 0.035 : 0.06); if (level > 0) a.setTargetAtTime(0, t + 0.25, 0.06);
      if (level > 0) { for (const [param, v] of l.set(x)) param.setTargetAtTime(v, t, 0.03); l.p.pan.setTargetAtTime(pan, t, 0.05); }
    },
    names: Object.keys(P), loops: Object.keys(L),
  };
}

let kitOf = null, forCtx = null;
function current() {
  const b = bus();
  if (!b) return null;
  if (forCtx !== b.ctx) { forCtx = b.ctx; kitOf = kit(b); }
  return kitOf;
}
export const fx = {
  get on() { return !!bus(); },
  play(...a) { current()?.play(...a); },
  loop(...a) { current()?.loop(...a); },
};
