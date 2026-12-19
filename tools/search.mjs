// Random search over pig shape parameters: finds shapes whose pose distribution is close to real pigs.
// Usage: node tools/search.mjs [configs=30] [throwsPerConfig=300]
// Prints one line per tried shape, best (lowest error) first at the end. Copy good values into PIG in src/js/physics.js.
import { PIG, createWorld, throwHeadless } from "../src/js/physics.js";

const REAL = { sides: 0.651, rb: 0.224, tr: 0.088, so: 0.03, lj: 0.0061 };
const R = (a, b) => +(a + Math.random() * (b - a)).toFixed(3);
// Which parameters to vary and their ranges (edit to explore)
const RANGES = { h: [0.75, 0.86], w: [0.6, 0.72], legP: [0.22, 0.32], pl: [0.22, 0.32], ptilt: [0.25, 0.45] };

function evaluate(prm, n) {
  const W = createWorld(prm), c = {};
  let bacon = 0;
  for (let i = 0; i < n; i++) {
    const r = throwHeadless(W);
    if (r.reroll) continue;
    if (r.bacon) { bacon++; continue; }
    for (const x of [r.a, r.b]) c[x] = (c[x] || 0) + 1;
  }
  const t = Object.values(c).reduce((a, b) => a + b, 0), d = (k) => (c[k] || 0) / t;
  const got = { sides: d("sn") + d("sd"), rb: d("rb"), tr: d("tr"), so: d("so"), lj: d("lj") };
  const err = Object.keys(REAL).reduce((s, k) => s + (got[k] - REAL[k]) ** 2 / REAL[k], 0);
  return { err, got, bacon: bacon / n };
}

const configs = +(process.argv[2] || 30), n = +(process.argv[3] || 300), results = [];
for (let i = 0; i < configs; i++) {
  const prm = { ...PIG };
  if (i > 0) for (const [k, [a, b]] of Object.entries(RANGES)) prm[k] = R(a, b);
  const r = evaluate(prm, n);
  const diff = Object.fromEntries(Object.keys(RANGES).map((k) => [k, prm[k]]));
  results.push({ ...r, diff });
  console.log(r.err.toFixed(4), JSON.stringify(diff), Object.entries(r.got).map(([k, v]) => `${k} ${(v * 100).toFixed(1)}%`).join(", "));
}
results.sort((a, b) => a.err - b.err);
console.log("\nBest:", JSON.stringify(results[0].diff), "error", results[0].err.toFixed(4));
console.log("Note: rare poses (lj ≈ 0.6 %) need thousands of throws to measure reliably; confirm with tools/measure.mjs.");
