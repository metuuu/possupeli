// Mittaa fysiikkapossujen asentojakauman Nodessa ilman selainta.
// Käyttö: node tools/measure.mjs [heittoja=2000] ['{"ptilt":0.35}']   (toinen argumentti: PIG-parametrien muutokset)
import { PIG, createWorld, throwHeadless } from "../src/js/physics.js";

const N = +(process.argv[2] || 2000);
const prm = { ...PIG, ...JSON.parse(process.argv[3] || "{}") };
const REAL = { sn: 34.9, sd: 30.2, rb: 22.4, tr: 8.8, so: 3.0, lj: 0.61 };
const W = createWorld(prm);
const cnt = {}, why = {};
let bacon = 0, reroll = 0, steps = 0;
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const r = throwHeadless(W);
  steps += W.steps;
  if (r.reroll) { reroll++; why[r.why] = (why[r.why] || 0) + 1; continue; }
  if (r.bacon) { bacon++; continue; }
  for (const x of [r.a, r.b]) cnt[x] = (cnt[x] || 0) + 1;
}
const n = Object.values(cnt).reduce((a, b) => a + b, 0);
console.log(`${N} heittoa, ${((Date.now() - t0) / N).toFixed(1)} ms/heitto, keskim. ${(steps / N / 120).toFixed(2)} s simuloitua aikaa`);
console.log("asento      fysiikka   oikeat");
for (const k of Object.keys(REAL)) console.log(k.padEnd(10), ((100 * (cnt[k] || 0)) / n).toFixed(2).padStart(7) + " %", REAL[k].toFixed(2).padStart(7) + " %");
console.log(`possut koskettavat ${((100 * bacon) / N).toFixed(2)} % heitoista, uusintaheittoja ${((100 * reroll) / N).toFixed(2)} %`, why);
console.log(JSON.stringify({ counts: cnt, bacon, reroll, N }));
