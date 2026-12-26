// Kaupan säännöt: yhteinen hylly, hinnat ja Clauden ostokset. Ei piirtoa eikä ääniä, joten tämän voi ajaa myös Nodessa.
// Hylly vaihtuu joka kierroksella. Kierroksen aikana myyty tavara jättää tyhjän paikan.
import { GEAR } from "./gear.js";

export const GUNS = 3, AUGS = 2;
export const SLOTS = ["Kärsä", "Selkä", "Kylki", "Sorkat", "Häntä"];
export const isGun = (id) => GEAR[id].kind === "ase", refund = (id) => Math.floor(GEAR[id].price / 2);
const other = (side) => (side === "me" ? "ai" : "me"), all = (G) => [...G.pigs.me, ...G.pigs.ai], pick = (a, rnd) => a[Math.floor(rnd() * a.length)];

// left: montako kierrosta on jäljellä, tämä mukaan lukien. last: viimeinen hylly ennen taistelua
export function newMarket(coins, rnd = Math.random) {
  const team = () => [{ gear: ["backgun"] }, { gear: ["backgun"] }];
  const G = { coins: { me: coins, ai: coins }, left: 1, last: false, pigs: { me: team(), ai: team() }, shelf: [], mood: moodOf(rnd) };
  sweep(G, rnd); return G;
}

// ---- Hylly: kolme asetta ja kaksi lisäosaa. Jokaista asetta on yksi, joten toisen ottama ase on poissa. ----
const goods = (G, gun) => Object.keys(GEAR).filter((id) => !GEAR[id].base && isGun(id) === gun && !G.shelf.includes(id) && (gun ? !all(G).some((p) => p.gear.includes(id)) : !all(G).every((p) => p.gear.includes(id))));
function fill(G, k, rnd, not = []) {
  const from = goods(G, k < GUNS), fresh = from.filter((id) => !not.includes(id)); let list = fresh.length ? fresh : from;
  // hyllyssä on aina ainakin yksi ase, johon alkurahat riittävät hyvin
  if (k < GUNS && k === GUNS - 1 && !G.shelf.slice(0, GUNS).some((id) => id && GEAR[id].price <= 10)) { const cheap = list.filter((id) => GEAR[id].price <= 10); if (cheap.length) list = cheap; }
  G.shelf[k] = pick(list, rnd) || null;
}
export function sweep(G, rnd = Math.random) { const old = [...G.shelf]; G.shelf = Array(GUNS + AUGS).fill(null); G.shelf.forEach((_, k) => fill(G, k, rnd, old)); }

// ---- Ostaminen ----
export const gunAt = (pig, slot) => pig.gear.find((id) => isGun(id) && GEAR[id].slot === slot) || null, augsOf = (pig) => pig.gear.filter((id) => !isGun(id));
// Mitä tavara syrjäyttää. Lisäosista pelaaja valitsee itse, kun molemmat paikat ovat täynnä.
export const replaced = (pig, id) => (isGun(id) ? gunAt(pig, GEAR[id].slot) : augsOf(pig).length >= 2 ? augsOf(pig)[0] : null);
export const costOf = (id, old) => GEAR[id].price - (old ? refund(old) : 0);
export function mayTake(G, side, i, k, old = replaced(G.pigs[side][i], G.shelf[k])) {
  const id = G.shelf[k]; return !!id && !G.pigs[side][i].gear.includes(id) && G.coins[side] >= costOf(id, old);
}
// Palauttaa { id, old, cost }
export function take(G, side, i, k, old = replaced(G.pigs[side][i], G.shelf[k])) {
  if (!mayTake(G, side, i, k, old)) return null;
  const id = G.shelf[k], pig = G.pigs[side][i], cost = costOf(id, old);
  if (old) pig.gear[pig.gear.indexOf(old)] = id; else pig.gear.push(id);
  G.coins[side] -= cost; G.shelf[k] = null; return { id, old, cost };
}

// ---- Clauden ostokset ----
// Järjestys: ensin ase kummallekin possulle, sitten suojaa ja muita lisäosia aseistetuille possuille, ja loput kolikot viimeiseltä hyllyltä.
// Sattuma: joka pelissä Claude pitää eri tavaroista (taste) ja on eri verran varovainen (guard), ja lisäosan ostohetki arvotaan.
const MEAN = 6, CHEAP = 10;                                // kolikoita kierroksessa (yhdellä heitolla 3–5, kahdella 7), ja hinta, jolla hyllystä saa aina jonkin aseen
function moodOf(rnd) { return { guard: rnd(), taste: Object.fromEntries(Object.keys(GEAR).map((id) => [id, rnd() * 6 - 3])) }; }
const PAIRS = [["blade", "motor", 5], ["springs", "gyro", 4], ["springs", "belt", 4], ["periscope", "rifle", 4], ["periscope", "mortar", 4], ["periscope", "tesla", 3], ["periscope", "flamer", 3], ["periscope", "shotguns", 3], ["springs", "shotguns", 3], ["springs", "flamer", 3], ["motor", "deadman", 3], ["spikes", "motor", 3], ["spikes", "blade", 3], ["rockets", "gyro", 2], ["belt", "gyro", -6]];   // vyö ja gyro tekevät melkein saman
// Vastalääkkeet pelaajan aseisiin
const AGAINST = { rifle: ["smoke", "helmet"], mortar: ["smoke", "helmet"], rockets: ["plates"], gatling: ["plates"], flamer: ["springs"], blade: ["spikes", "belt"], motor: ["spikes", "belt"], harpoon: ["belt", "smoke"], shotguns: ["rifle", "belt"], mines: ["rifle", "mortar"] };
const gunsOf = (pig) => pig.gear.filter((g) => isGun(g) && !GEAR[g].base).length;
function worth(G, side, i, id, old) {
  const pig = G.pigs[side][i], foe = G.pigs[other(side)].flatMap((p) => p.gear), kept = pig.gear.filter((g) => g !== old); if (pig.gear.includes(id)) return -1;
  let v = GEAR[id].price - (old ? (GEAR[old].base ? 2 : GEAR[old].price) : 0) + (side === "ai" ? G.mood.taste[id] : 0);   // selkätykin mukana menee myös lobbaus kyljeltä
  for (const [a, b, n] of PAIRS) if ((a === id && kept.includes(b)) || (b === id && kept.includes(a))) v += n;
  for (const f of foe) if (AGAINST[f]?.includes(id)) v += 3;
  if (id === "horn") { const mate = G.pigs[side][1 - i]; v += mate.gear.includes("horn") ? -8 : gunsOf(mate) ? 2 : -4; }   // torvi on kaverin aseen arvoinen, ja vain erän toinen heitto hyötyy siitä
  return isGun(id) ? v + 3 - gunsOf(pig) * 3 : v;          // vain yksi ase ampuu kerrallaan, joten jokainen lisäase on vähemmän arvokas
}
// Täysistä lisäosapaikoista Claude vaihtaa halvemman
const swapped = (pig, id) => { const old = replaced(pig, id); return old && !isGun(id) ? augsOf(pig).reduce((a, b) => (GEAR[b].price < GEAR[a].price ? b : a)) : old; };
const options = (G, side, gun) => G.shelf.flatMap((id, k) => (!id || isGun(id) !== gun ? [] : [0, 1].map((i) => { const old = swapped(G.pigs[side][i], id); return { id, i, k, old, cost: costOf(id, old), v: worth(G, side, i, id, old) }; }))).filter((o) => o.v > 0).sort((a, b) => b.v - a.v);
// Paras ostos nyt, tai null, kun Claude heittää tai on valmis taisteluun
export function claude(G, rnd = Math.random) {
  const c = G.coins.ai, t = G.left, { guard } = G.mood, armed = (o) => gunsOf(G.pigs.ai[o.i]) > 0, bare = G.pigs.ai.filter((p) => !gunsOf(p)).length;
  const guns = options(G, "ai", true).filter((o) => !bare || !armed(o)), best = guns[0], can = guns.filter((o) => o.cost <= c), risk = (o) => options(G, "me", true).some((m) => m.k === o.k && m.cost <= G.coins.me);
  // Aseeton possu saa aseen viimeistään, kun kierrokset ovat loppumassa
  if (bare && t <= bare + 1 && can.length) return can[0];
  // Lisäosat: ei mitään ennen ensimmäistä asetta, ja puuttuvan aseen hinta jää säästöön. Viimeisellä hyllyllä kolikoilla ei ole muuta käyttöä.
  const augs = bare < 2 || G.last ? options(G, "ai", false).filter((o) => (armed(o) || G.last) && o.v >= o.cost * 0.85).sort((a, b) => b.v - b.cost / 2 - a.v + a.cost / 2) : [];
  const keep = bare && !G.last ? Math.max(0, bare * CHEAP - (t - bare) * MEAN * 0.4) : 0, aug = augs.find((o) => o.cost <= c - keep), eager = G.last ? 1 : bare ? 0.15 + 0.3 * guard : 0.45 + 0.45 * guard;
  if (aug && rnd() < eager) return aug;
  // Kun kummallakin on ase, Claude voi säästää hyvään lisäosaan seuraavan aseen sijaan
  const dream = augs[0]; if (!G.last && !bare && dream && dream.cost > c && dream.cost - c <= MEAN * t && dream.v > (best?.v || 0) && rnd() < 0.3 + 0.5 * guard) return null;
  if (!can.length) return null; if (t === 1) return can[0];
  const o = can[0], short = best.cost - c;
  return (o === best ? t <= 3 || risk(o) || c >= o.cost + 6 || rnd() < 0.6 : o.v >= best.v * 0.7 && (short > 8 || risk(o))) ? o : null;
}
