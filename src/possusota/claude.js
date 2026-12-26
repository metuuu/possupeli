// Claude taistelussa: kokeilee heittoja samoilla säännöillä, jotka tekevät pelaajan esikatselun, ja miettii parhaista,
// mitä pelaaja voisi niihin vastata. Arvaus on tahallaan karkea ja rohkeus vaihtelee, jotta Claude pelaa järkevästi mutta ei koneen tarkasti.
import { inArena } from "./areenat.js";
import { actsOf, far, zoneOf, REACH } from "./saannot.js";
import { hard } from "./asetukset.js";

const PI = Math.PI;
// good: kuinka usein Claude osuu vihreälle, miss: kuinka kauas vihreästä huti enintään jää. Loput korvaavat TASTE-arvoja:
// normaalilla Claude varautuu vähemmän pelaajan vastaukseen, arpoo enemmän ja huomaa harvemmin, että possun voi työntää reunan yli.
export const LEVELS = { normal: { good: 0.42, miss: 0.28, fear: 0.35, hope: 0.1, whim: 6, slip: 4, spot: 0.25 }, hard: { good: 0.6, miss: 0.2 } };
// out: reunan yli pudonnut possu on poissa koko erän, fear ja hope: kuinka paljon pelaajan vastaus ja oma jatko painavat, slip ja whim: arvonnan osuus kaikkia heittoja ja sitten parhaita vertaillessa, room: haitta aivan vihollisen vieressä, wait: torvipossu kannattaa heittää vasta kaverin jälkeen, spot: kuinka usein Claude huomaa, että possun voi työntää reunan yli
const BASE = { out: 5, fear: 0.75, hope: 0.3, whim: 2, slip: 1.5, edge: 1.5, room: 4, spot: 0.55, best: 9, odd: 6, wait: 3 };

export function createMind(A, rules, luck = Math.random, level = hard.on ? "hard" : "normal") {
  const AIM = LEVELS[level], TASTE = { ...BASE, ...AIM }, { foresee, free, blocked, reach, alive, jet, direct } = rules, nerve = 0.55 + luck() * 0.6;   // nerve: tämän taistelun Claude on rohkea (pieni) tai varovainen (suuri)
  // Heiton arvo puolelle side: vahinko, tapetut, tyhjäksi ammutut aseet, tuli ja kuluneet suojat
  function worth(f, side) {
    let n = 0;
    for (const s of f.S) {
      const d = f.loss.get(s.u), foe = s.side !== side; n += (foe ? 1 : -1.1) * (Math.min(d, s.hp + d) + (s.hp <= 0 ? 12 : 0) + (s.hp > 0 ? 0.5 * (s.sh0 - (s.shield || 0)) + 1.6 * (s.burn || 0) : 0));
      if (foe && s.was && !s.loaded) n += 3; if (!foe && s !== f.u && !s.was && s.loaded && s.hp > 0) n += 1.5 + watch(s) * 0.25; if (s.mist && !s.smoke) n += foe ? 2 : -2; if (s.out && s.hp > 0) n += foe ? TASTE.out : -TASTE.out;
    }
    return n;
  }
  const watch = (u) => { let n = 0; for (let i = 0; i < 16; i++) n += Math.min(12, reach(u, (i / 16) * 2 * PI)); return n / 16; };
  // Vihollisen viereen jäädään vain, jos siitä on selvästi hyötyä. Reunan yli työnnetty ei enää ahdista.
  const crowd = (f) => alive(f.S).reduce((n, t) => (t.side === f.u.side ? n : Math.max(n, 1 - far(t, f.u) / 4.5)), 0);
  // Kuinka hyvän heiton possut pigs saisivat tilanteesta S: muutama summittainen törmäys ja laskeutuminen possun near ympärille, ja niistä kolmen parhaan keskiarvo
  function chance(S, pigs, near, rnd) {
    const marks = alive(S).filter((t) => t.side !== pigs[0]?.side), v = []; if (!marks.length) return 0;
    for (const p of pigs) {
      const acts = actsOf(p.gear), go = (spec) => v.push(worth(foresee(S, p, jet(p) ? direct(p, spec, S) : spec), p.side)), a0 = rnd() * 2 * PI, some = () => marks.includes(near) && rnd() < 0.6 ? near : marks[Math.floor(rnd() * marks.length)];
      for (let i = 0; i < 5; i++) { const t = some(); go({ x: t.x, z: t.z, pose: "nose", gun: "", ram: { t, a: a0 + (i / 5) * 2 * PI } }); }
      for (let i = 0; i < 6; i++) { const t = some(), a = rnd() * 2 * PI, d = 2.5 + rnd() * 6, [pose, gun] = acts[Math.floor(rnd() * acts.length)]; go({ ...free(t.x + Math.cos(a) * d, t.z + Math.sin(a) * d), pose, gun }); }
    }
    return Math.max(0, v.sort((a, b) => b - a).slice(0, 3).reduce((n, x) => n + x, 0) / 3);
  }
  // Generaattori: laskenta jaetaan moneen kuvaan. later: pelaajan possut, jotka heitetään vielä tässä erässä
  function* think(S, bench, later = [], rnd = Math.random) {
    const out = [], live = alive(S), spotted = live.filter(() => rnd() < TASTE.spot);
    for (const me of bench) {
      const acts = actsOf(me.gear), some = acts.filter(([p]) => p !== "nose"), opts = some.length ? some : acts, feet = acts.filter(([p]) => p === "stand");
      const put = (spec) => { if (jet(me)) spec = direct(me, spec, S); const f = foresee(S, me, spec); if (f.ram?.to.over && !spotted.includes(spec.ram.t)) return; out.push({ me, spec, f, v: worth(f, me.side) + (f.u.loaded && f.u.hp > 0 ? 1.5 + watch(f.u) * 0.25 : 0) + (f.S.mines.length - (S.mines || []).length > 2 ? 1.5 : 0) - (me.gear.includes("horn") && bench.length > 1 ? TASTE.wait : 0) - TASTE.room * nerve * crowd(f) - (inArena(A, spec.x, spec.z, 2) ? 0 : TASTE.edge) + rnd() * TASTE.slip }); };
      for (let i = 0; i < 26; i++) { const q = free((rnd() * 2 - 1) * A.hw, (rnd() * 1.5 - 1) * A.hd * (me.side === "ai" ? 1 : -1)); if (live.some((t) => far(t, q) < REACH)) continue; for (const [pose, gun] of opts) put({ ...q, pose, gun }); yield; }
      for (const t of live) for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * PI; if (blocked(t.x - Math.cos(a) * 1.4, t.z - Math.sin(a) * 1.4, 0.4)) continue; for (const [pose, gun] of [...(me.gear.includes("springs") ? feet : feet.slice(0, 1)), ["nose", ""]]) put({ x: t.x, z: t.z, pose, gun, ram: { t, a } }); yield; }
    }
    out.sort((a, b) => b.v - a.v); if (!later.length) return out[0];   // erän viimeiseen heittoon ei tule vastausta, joten siinä ei tarvitse varoa
    // Parhaat ja muutama satunnainen muu punnitaan tarkemmin: mitä pelaaja tekisi seuraavaksi, ja mitä oma toinen possu sen jälkeen
    const rest = out.slice(TASTE.best), list = out.slice(0, TASTE.best), fear = TASTE.fear * nerve * (0.6 + rnd() * 0.8); for (let i = 0; i < TASTE.odd && rest.length; i++) list.push(...rest.splice(Math.floor(rnd() * Math.min(rest.length, 60)), 1));
    for (const o of list) { const mates = bench.filter((b) => b !== o.me); o.v += rnd() * TASTE.whim - fear * chance(o.f.S, later, o.f.u, rnd) + (mates.length ? TASTE.hope * chance(o.f.S, mates, null, rnd) : 0); yield; }
    return list.sort((a, b) => b.v - a.v)[0];
  }
  const miss = (pose, rnd = Math.random) => { const z = zoneOf(pose), s = rnd() < 0.5 ? -1 : 1; return rnd() < AIM.good ? s * rnd() * z * 0.9 : s * (z + 0.02 + rnd() * (AIM.miss - 0.02)); };
  return { think, miss };
}
