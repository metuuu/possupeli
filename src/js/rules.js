// Pelisäännöt, pisteet, Clauden pelitapa ja todennäköisyysmallit tilastoja varten.

export const POSES = [
  ["sn", "kyljellään"],
  ["sd", "kyljellään (täplä)"],
  ["rb", "selällään"],
  ["tr", "jaloillaan"],
  ["so", "kärsällään"],
  ["lj", "poskellaan"],
];
export const poseName = (x) => POSES.find((p) => p[0] === x)[1];

const V = { rb: 5, tr: 5, so: 10, lj: 15 };
const side = (x) => x === "sn" || x === "sd";

// Kahden possun pisteet: {pts} tai {out:true} (eri kyljet → vuoron pisteet menevät)
export function score(a, b) {
  if (side(a) && side(b)) return a === b ? { pts: 1 } : { out: true, pts: 0 };
  if (side(a)) return { pts: V[b] };
  if (side(b)) return { pts: V[a] };
  return { pts: a === b ? 4 * V[a] : V[a] + V[b] };
}

export const WIN = 100;

// Clauden riskialgoritmi: pankkiutusraja vuoron alussa
export const MODES = [
  [20, "Perustaso: Claude ei ole selvästi jäljessä"],
  [25, "Claude on jäljessä vähintään 20 pistettä"],
  [35, "Vastustajalla on 80 pistettä tai enemmän"],
];
export function claudeMode(me, opp) {
  if (opp >= 80) return 2;
  if (opp - me >= 20) return 1;
  return 0;
}
export const claudeLimit = (me, opp) => MODES[claudeMode(me, opp)][0];
// Jatkaako Claude heittämistä? (pysähtyy myös, kun sata tulee täyteen)
export const claudeContinues = (me, opp, turnPts) =>
  turnPts < claudeLimit(me, opp) && me + turnPts < WIN;

// Todennäköisyysmallit (per possu) tilastosimulaatioita varten
export const REAL = { w: [0.349, 0.302, 0.224, 0.088, 0.03, 0.0061], bacon: 0.003, n: 0, label: "oikeiden possujen" };
// Fysiikkapossuista mitattu (tools/measure.mjs, 12 000 heittoa). Päivittyy, kun sivulla teetetään koeheittoja.
export const PHYS = { w: [29.2, 28.25, 27.1, 11.1, 3.6, 0.65], bacon: 0.0082, reroll: 0.026, n: 12000, label: "fysiikkapossujen" };

export function makeRoller(model) {
  const t = model.w.reduce((s, x) => s + x, 0);
  const pick = () => {
    let r = Math.random() * t;
    for (let i = 0; i < 6; i++) if ((r -= model.w[i]) < 0) return POSES[i][0];
    return "sn";
  };
  return () => {
    if (Math.random() < model.bacon) return { bacon: true, pts: 0 };
    const a = pick(), b = pick();
    return { a, b, ...score(a, b) };
  };
}
