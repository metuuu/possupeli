// Pelin ohjaus: pelaaja vastaan Claude, tai ?katso-tilassa Claude vastaan botti.
import { createWorld, startThrow, stepThrow, classify, DT } from "./physics.js";
import { createScene } from "./scene.js";
import { score, MODES, claudeMode, WIN } from "./rules.js";
import * as sound from "./audio.js";

const $ = (id) => document.getElementById(id);
const reduceMq = matchMedia("(prefers-reduced-motion: reduce)");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const params = new URLSearchParams(location.search);
const WATCH = params.has("katso");
const BOT_LIMIT = Math.min(60, Math.max(5, +params.get("raja") || 25));

// ---- Nopeus: kerroin fysiikan ajalle (pienempi = nopeampi) ----
const SPEEDS = { slow: 1, normal: 0.5, fast: 0.25 };
let speedKey = localStorage.getItem("possupeli.speed");
if (!SPEEDS[speedKey]) speedKey = "normal";
const speed = () => SPEEDS[speedKey];
// Käyttöliittymän tauot skaalautuvat maltillisemmin kuin fysiikka, jotta tekstit ehtii lukea
const wait = (ms) => sleep(ms * (0.5 + speed()));

// ---- Pelaajat ----
const P = WATCH
  ? [
      { name: "Claude", kind: "claude", scheme: "blue", color: "var(--claude)" },
      { name: `Botti ${BOT_LIMIT}`, kind: "bot", limit: BOT_LIMIT, scheme: "pink", color: "var(--pink)" },
    ]
  : [
      { name: "Sinä", kind: "human", scheme: "pink", color: "var(--you)" },
      { name: "Claude", kind: "claude", scheme: "blue", color: "var(--claude)" },
    ];

const POSE = { sn: "Kyljellään", sd: "Kyljellään", rb: "Selällään", tr: "Jaloillaan", so: "Kärsällään", lj: "Poskellaan" };
const VAL = { rb: 5, tr: 5, so: 10, lj: 15 };
const isSide = (x) => x === "sn" || x === "sd";
const WHY = { "putosi pöydältä": "Possu putosi pöydältä", "jäi nojaamaan reunaan": "Possu jäi nojaamaan reunaan", "asento oli epäselvä": "Asento jäi epäselväksi" };

// ---- 3D ja fysiikka ----
const stage = $("stage");
let view = null;
try { view = createScene(stage); } catch (e) { console.warn("3D ei käytettävissä", e); }
const W = createWorld();

// Osumaäänet: uusi kosketus possun osan ja pöydän, reunan tai toisen possun välillä soittaa äänen iskunopeuden mukaan.
let contacts = new Map();
const lastHit = {};
function listen(W, t) {
  const cur = new Map();
  for (const c of W.w.contacts) {
    const ia = W.pigs.indexOf(c.bi), ib = W.pigs.indexOf(c.bj);
    if (ia < 0 && ib < 0) continue;
    const key = c.si.id + ":" + c.sj.id, v = Math.abs(c.getImpactVelocityAlongNormal()), had = cur.get(key);
    if (!had || had.v < v) cur.set(key, { v, kind: ia >= 0 && ib >= 0 ? "pigs" : c.bi === W.wall || c.bj === W.wall ? "rim" : "table", pig: ia >= 0 ? ia : ib });
  }
  for (const [key, h] of cur) {
    // Mitattu: pöytäosumat 0–6,5, possujen väliset 0–2 (pelin yksiköissä)
    const pigs = h.kind === "pigs", min = pigs ? 0.3 : 0.5;
    if (contacts.has(key) || h.v < min) continue;
    const id = h.kind + h.pig;
    if (t - (lastHit[id] || 0) < 40) continue;
    lastHit[id] = t;
    sound.hit(h.kind, (h.v - min) / (pigs ? 1.8 : 5.5), h.pig);
  }
  contacts = cur;
}
function throwPigs(scheme, alive, instant) {
  return new Promise((res) => {
    view?.color(scheme);
    startThrow(W);
    if (instant || reduceMq.matches || !view) { while (!stepThrow(W)); view?.sync(W); return res(classify(W)); }
    contacts = new Map();
    sound.duck(true);
    sound.hit("pigs", 0.12);
    let last = performance.now(), acc = 0;
    const end = (r) => { sound.duck(false); res(r); };
    (function frame(now) {
      if (!alive()) return end(null);
      acc += Math.min(0.05, (now - last) / 1000) / speed(); last = now;
      let done = false;
      while (acc >= DT && !done) { acc -= DT; done = stepThrow(W); listen(W, now); }
      view.sync(W);
      if (done) end(classify(W)); else requestAnimationFrame(frame);
    })(last);
  });
}

// ---- Tila ----
let gameId = 0, G = null, starter = 0;
// Possusodan rahakierros (begin(round)): { turns, state: { s, left, p }, onRender(G), onTurn(G), onEnd(G), onNew() }.
// Silloin pelataan rajattu määrä vuoroja ilman sadan pisteen maalia. Tavallisessa pelissä round on null.
let round = null;
const goal = () => (round ? Infinity : WIN);
const unit = () => (round ? "kolikkoa" : "pistettä"), units = () => (round ? "kolikot" : "pisteet");
const alive = (id) => () => id === gameId && G && !G.over;

// ---- HUD ----
function renderBoard() {
  for (const i of [0, 1]) {
    const on = G && !G.over && G.p === i, s = G ? G.s[i] : 0;
    const el = $("pl" + i);
    el.style.setProperty("--c", P[i].color);
    el.classList.toggle("on", on);
    $("nm" + i).textContent = P[i].name;
    $("sc" + i).textContent = s;
    $("st" + i).textContent = on ? (P[i].kind === "human" ? "Sinun vuorosi" : "Heittää") : G?.over && G.s[i] >= goal() ? "Voittaja" : "Odottaa";
    $("bf" + i).style.width = Math.min(s, WIN) + "%";
    const k = on ? Math.min(G.k, WIN - Math.min(s, WIN)) : 0;
    $("bp" + i).style.left = Math.min(s, WIN) + "%";
    $("bp" + i).style.width = k + "%";
  }
  if (G) round?.onRender(G);
}
function renderPot(bump) {
  const me = G ? P[G.p] : P[0];
  $("potLabel").textContent = !G || me.kind === "human" ? `Vuoron ${units()}` : me.kind === "claude" ? "Clauden vuoro" : "Botin vuoro";
  $("potVal").textContent = G ? G.k : 0;
  if (bump) restartAnim($("potVal"), "bump");
}
function renderControls() {
  const human = G && !G.over && P[G.p].kind === "human";
  const can = human && !G.busy;
  $("actions").hidden = !(human || !G || G.over) || WATCH;
  $("aiStatus").hidden = !(G && !G.over && !human);
  $("throw").disabled = !can;
  $("bank").disabled = !can || G.k === 0;
  $("bankTxt").textContent = can && G.k ? `Pankkiin ${G.k}` : "Pankkiin";
  stage.classList.toggle("busy", !can);
  if (G && !human) $("aiTxt").textContent = `${P[G.p].name} heittää`;
}
const render = () => { renderBoard(); renderPot(); renderControls(); };
function restartAnim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
const say = (t) => { $("live").textContent = t; };

// ---- Efektit: kelluvat pisteet, ilmoitukset, lentävät pisteet ----
const floats = $("floats");
function clearFx() {
  for (const el of floats.children) el.classList.add("out");
  const old = [...floats.children];
  setTimeout(() => old.forEach((e) => e.remove()), 350);
  $("banner").hidden = true;
  stage.classList.remove("lost");
  $("pot").classList.remove("lost");
}
function pigPoint(i, lift = 1.1) {
  if (!view) return { x: innerWidth / 2 + (i ? 60 : -60), y: innerHeight / 2 };
  const p = view.screen(i, lift);
  return { x: Math.min(innerWidth - 70, Math.max(70, p.x)), y: Math.max(120, p.y - 6) };
}
const mid = () => { const a = pigPoint(0), b = pigPoint(1); return { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 10 }; };
function addFloat(pt, pts, label, color, big) {
  const el = document.createElement("div");
  el.className = "float" + (big ? " big" : "");
  el.style.cssText = `left:${pt.x}px;top:${pt.y}px;--c:${color}`;
  el.innerHTML = `<span class="f-pts">+${pts}</span><span class="f-lbl">${label}</span>`;
  el.dataset.pts = pts;
  floats.append(el);
  return el;
}
// Lentävien lukujen käyrä ja hetki, jolloin luku koskettaa kohdettaan (hieman ennen kuin se on perillä).
const EASE = [0.45, 0, 0.25, 1], EASE_CSS = `cubic-bezier(${EASE})`;
function easeTime(p) { // aikaosuus, jolla käyrä saavuttaa edistymän p
  const B = (t, a, b) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (B(m, EASE[1], EASE[3]) < p) lo = m; else hi = m; }
  return B(lo, EASE[0], EASE[2]);
}
const TOUCH = easeTime(0.78); // keyframe 0.84 = perillä

// Pisteluku irtoaa omasta kellujastaan ja liukuu kaarena pottiin muuttuen kullaksi; asennon nimi häipyy paikalleen.
// onArrive(pts) kutsutaan, kun luku koskettaa pottia, jotta potti kasvaa samalla hetkellä.
function sendToPot(els, onArrive) {
  const lbls = els.map((el) => el.querySelector(".f-lbl"));
  lbls.forEach((l) => l.classList.add("gone"));
  if (reduceMq.matches) { els.forEach((el) => { el.classList.add("out"); onArrive(+el.dataset.pts); }); return Promise.resolve(); }
  const to = centerOf($("potVal"));
  const endScale = parseFloat(getComputedStyle($("potVal")).fontSize) / 48 * 0.8;
  const dur = 620 * (0.5 + speed());
  return Promise.all(els.map((el, i) => {
    const num = el.querySelector(".f-pts"), r = num.getBoundingClientRect(), cs = getComputedStyle(num);
    const from = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const size = parseFloat(cs.fontSize);
    num.classList.add("moving");
    Object.assign(num.style, { left: from.x + "px", top: from.y + "px", fontSize: size + "px" });
    stage.append(num);
    const mid = { x: from.x + (to.x - from.x) * 0.25, y: from.y + (to.y - from.y) * 0.65 };
    const gold = "0 3px 0 rgba(0,0,0,.4), 0 0 22px rgba(242,184,75,.6)";
    const k = endScale * 48 / size, delay = i * 90;
    const a = num.animate([
      { left: from.x + "px", top: from.y + "px", color: cs.color, textShadow: cs.textShadow, transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
      { left: mid.x + "px", top: mid.y + "px", color: "#f2b84b", textShadow: gold, transform: `translate(-50%,-50%) scale(${(1 + k) / 2})`, opacity: 1, offset: 0.5 },
      { left: to.x + "px", top: to.y + "px", color: "#f2b84b", textShadow: gold, transform: `translate(-50%,-50%) scale(${k})`, opacity: 1, offset: 0.84 },
      { left: to.x + "px", top: to.y + "px", color: "#f2b84b", textShadow: gold, transform: `translate(-50%,-50%) scale(${k * 0.7})`, opacity: 0 },
    ], { duration: dur, delay, easing: EASE_CSS, fill: "both" });
    let arrived = false;
    const arrive = () => { if (!arrived) { arrived = true; onArrive(+el.dataset.pts); } };
    // Ajastin samalla animaatioaikajanalla, jotta osuma ja potin kasvu tapahtuvat täsmälleen yhtä aikaa.
    num.animate(null, { duration: delay + dur * TOUCH }).finished.then(arrive, () => {});
    const done = () => { arrive(); num.remove(); el.remove(); };
    return a.finished.then(done, done);
  }));
}
function addChip(pt, text) {
  const el = document.createElement("span");
  el.className = "chip";
  el.style.cssText = `left:${pt.x}px;top:${pt.y}px`;
  el.textContent = text;
  floats.append(el);
}
function banner(kind, title, sub) {
  const b = $("banner");
  b.className = "banner " + kind;
  $("bannerTitle").textContent = title;
  $("bannerSub").textContent = sub || "";
  b.hidden = false;
  if (kind === "bad") restartAnim(b, "shake");
  else restartAnim(b, "info");
}
// Pankkiin: vuoron pisteluku itse lähtee potista pelaajan pisteisiin, potin otsikko häipyy.
// onArrive kutsutaan, kun luku saapuu, jotta pisteet kasvavat samalla hetkellä.
function bankFly(me, k, onArrive) {
  const pot = $("pot"), val = $("potVal"), sc = $("sc" + me);
  if (reduceMq.matches) { onArrive(); return Promise.resolve(); }
  const from = centerOf(val), to = centerOf(sc);
  const fs = parseFloat(getComputedStyle(val).fontSize), ts = parseFloat(getComputedStyle(sc).fontSize);
  const el = document.createElement("div");
  el.className = "fly"; el.textContent = k;
  Object.assign(el.style, { left: from.x + "px", top: from.y + "px", fontSize: fs + "px" });
  pot.classList.add("banking");
  stage.append(el);
  const ink = getComputedStyle(sc).color, s = ts / fs, dur = 640 * (0.5 + speed());
  const mid = { x: from.x + (to.x - from.x) * 0.3, y: from.y + (to.y - from.y) * 0.6 };
  const a = el.animate([
    { left: from.x + "px", top: from.y + "px", color: "#f2b84b", transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
    { left: mid.x + "px", top: mid.y + "px", color: "#f2b84b", transform: `translate(-50%,-50%) scale(${(1 + s) / 2})`, opacity: 1, offset: 0.5 },
    { left: to.x + "px", top: to.y + "px", color: ink, transform: `translate(-50%,-50%) scale(${s})`, opacity: 1, offset: 0.84 },
    { left: to.x + "px", top: to.y + "px", color: ink, transform: `translate(-50%,-50%) scale(${s})`, opacity: 0 },
  ], { duration: dur, easing: EASE_CSS, fill: "both" });
  let arrived = false;
  const arrive = () => { if (!arrived) { arrived = true; onArrive(); pot.classList.remove("banking"); } };
  el.animate(null, { duration: dur * TOUCH }).finished.then(arrive, () => {});
  const done = () => { arrive(); el.remove(); };
  return a.finished.then(done, done);
}

// ---- Heiton tulkinta ja näyttäminen ----
// Palauttaa "reroll" | "bacon" | "out" | "pts"
async function resolve(r, instant) {
  const me = G.p, who = P[me];
  if (r.reroll) {
    if (!instant) {
      banner("info", "Uusintaheitto", WHY[r.why] || "");
      sound.cue("reroll");
      setTimeout(() => { if ($("bannerTitle").textContent === "Uusintaheitto") $("banner").hidden = true; }, 1800);
    }
    say("Uusintaheitto.");
    return "reroll";
  }
  if (r.bacon) {
    const lost = G.s[me] + G.k;
    G.s[me] = 0; G.k = 0;
    if (!instant) { sound.cue("bacon"); banner("bad", "Possut koskettaa", lost ? `Kaikki ${lost} ${unit()} menetetty` : `Kaikki ${units()} menetetty`); stage.classList.add("lost"); }
    render(); restartAnim($("sc" + me), "bump");
    say(`${who.name}: possut koskettaa, kaikki ${units()} menetetty.`);
    return "bacon";
  }
  const q = score(r.a, r.b);
  if (q.out) {
    const lost = G.k;
    if (!instant) {
      [r.a, r.b].forEach((x, i) => addChip(pigPoint(i, 0.9), x === "sd" ? "Täplä ylhäällä" : "Täplä alhaalla"));
      banner("bad", "Eri kyljet", lost ? `Vuoron ${lost} ${unit()} menetetty` : "Vuoro päättyy");
      sound.cue("out");
      stage.classList.add("lost");
      $("pot").classList.add("lost");
    }
    say(`${who.name}: eri kyljet${lost ? `, vuoron ${lost} ${unit()} menetetty` : ""}.`);
    return "out";
  }
  // Pisteet
  const glow = who.kind === "human" ? P[me].color : who.color;
  if (!instant) {
    const els = [];
    if (isSide(r.a) && isSide(r.b)) els.push(addFloat(mid(), 1, "Samalla kyljellä", glow, false));
    else if (r.a === r.b) els.push(addFloat(mid(), q.pts, `Tupla · ${POSE[r.a].toLowerCase()}`, glow, true));
    else [r.a, r.b].forEach((x, i) => { if (!isSide(x)) els.push(addFloat(pigPoint(i), VAL[x], POSE[x], glow, false)); });
    sound.cue(r.a === r.b && !isSide(r.a) ? "double" : "points", q.pts);
    await wait(650);
    let shown = G.k;
    await sendToPot(els, (pts) => {
      shown += pts; $("potVal").textContent = shown;
      restartAnim($("potVal"), "bump"); restartAnim($("pot"), "hit"); sound.cue("pot");
    });
  }
  G.k += q.pts;
  renderPot(false); renderBoard();
  const desc = isSide(r.a) && isSide(r.b) ? "samalla kyljellä" : r.a === r.b ? `tupla ${POSE[r.a].toLowerCase()}` : [r.a, r.b].filter((x) => !isSide(x)).map((x) => POSE[x].toLowerCase()).join(" ja ");
  say(`${who.name}: ${desc}, ${q.pts} ${unit()}. Vuorolla ${G.k}.`);
  return "pts";
}

// Siirtää vuoron pisteet pelaajalle. Palauttaa true, jos peli päättyi.
async function bank(instant) {
  const me = G.p, k = G.k;
  let credited = false;
  const credit = () => {
    if (credited) return;
    credited = true; G.s[me] += k; G.k = 0;
    render(); if (k) restartAnim($("sc" + me), "bump");
  };
  if (k) sound.cue("bank");
  if (!instant && k) await bankFly(me, k, credit);
  credit();
  say(`${P[me].kind === "human" ? "Pankkiin" : P[me].name + " pankkiin"} ${k} ${unit()}. Tilanne ${G.s[0]}–${G.s[1]}.`);
  if (G.s[me] >= goal()) { await gameOver(me); return true; }
  return false;
}
const centerOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

function nextTurn() {
  if (round) {
    G.left[G.p]--;
    if (!G.left[0] && !G.left[1]) { G.over = true; G.k = 0; render(); clearFx(); round.onEnd(G); return; }
  }
  G.p = 1 - G.p; G.k = 0; G.busy = false; G.skip = false;
  sound.setTurn(P[G.p].kind === "claude");
  render();
  round?.onTurn(G);
  startTurn(true);
}
function startTurn(changed) {
  if (!G || G.over) return;
  if (P[G.p].kind === "human") {
    render();
    view?.color(P[G.p].scheme); view?.render();
    if (changed) { sound.cue("yourTurn"); clearFx(); banner("info", "Sinun vuorosi"); setTimeout(() => { if ($("bannerTitle").textContent === "Sinun vuorosi") $("banner").hidden = true; }, 1100); }
  } else { if (changed) sound.cue("claudeTurn"); aiTurn(); }
}

// ---- Pelaaja ----
async function humanThrow() {
  if (!G || G.over || P[G.p].kind !== "human" || G.busy) return;
  const id = G.id, ok = alive(id);
  G.busy = true; clearFx(); renderControls();
  const r = await throwPigs(P[G.p].scheme, ok, false);
  if (!r || !ok()) return;
  const o = await resolve(r, false);
  if (!ok()) return;
  if (o === "bacon" || o === "out") { await wait(1500); if (ok()) nextTurn(); return; }
  if (o === "pts" && G.s[G.p] + G.k >= goal()) { await bank(false); return; }
  G.busy = false; renderControls();
}
async function humanBank() {
  if (!G || G.over || P[G.p].kind !== "human" || G.busy || !G.k) return;
  const id = G.id, ok = alive(id);
  G.busy = true; clearFx(); renderControls();
  if (await bank(false)) return;
  if (ok()) nextTurn();
}

// ---- Claude ja botti ----
async function aiTurn() {
  const id = G.id, ok = alive(id), me = G.p, who = P[me];
  const limit = who.kind === "claude" ? MODES[round ? 0 : claudeMode(G.s[me], G.s[1 - me])][0] : who.limit;
  G.busy = true; render();
  await wait(500);
  for (;;) {
    if (!ok()) return;
    const instant = G.skip;
    clearFx();
    const r = await throwPigs(who.scheme, ok, instant);
    if (!r || !ok()) return;
    const o = await resolve(r, instant);
    if (!ok()) return;
    if (o === "reroll") { if (!G.skip) await wait(700); continue; }
    if (o === "bacon" || o === "out") {
      if (G.skip) { sound.cue(o); banner("bad", o === "bacon" ? "Possut koskettaa" : "Eri kyljet", o === "bacon" ? `${who.name} menetti kaikki ${units()}` : `${who.name} menetti vuoron ${units()}`); }
      await wait(1500); if (ok()) nextTurn(); return;
    }
    if (G.k >= limit || G.s[me] + G.k >= goal()) {
      const skipped = G.skip, k = G.k;
      if (!skipped) await wait(500);
      if (!ok()) return;
      if (await bank(skipped)) return;
      if (skipped) { banner("info", `${who.name} +${k}`, round ? "Kolikot pankkiin" : "Pisteet pankkiin"); await wait(1100); }
      else await wait(300);
      if (ok()) nextTurn();
      return;
    }
    if (!G.skip) await wait(600);
  }
}

// ---- Pelin alku ja loppu ----
function newGame() {
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  gameId++;
  G = { id: gameId, s: [0, 0], p: starter, k: 0, over: false, busy: false, skip: false };
  if (round) { const { s, left, p } = round.state; Object.assign(G, { s: [...s], left: [...left], p }); }
  starter = 1 - starter;
  sound.setTurn(P[G.p].kind === "claude");
  clearFx(); render(); view?.color(P[G.p].scheme); view?.render();
  if (P[G.p].kind === "human") {
    render(); const title = round ? "Sinun vuorosi" : "Sinä aloitat";
    say(`${title}.`);
    sound.cue("yourTurn"); banner("info", title);
    setTimeout(() => { if ($("bannerTitle").textContent === title) $("banner").hidden = true; }, 1400);
  } else aiTurn();
}
async function gameOver(winner) {
  G.over = true; G.busy = false;
  render();
  await wait(500);
  const human = P[0].kind === "human";
  $("overTitle").textContent = human ? (winner === 0 ? "Voitit!" : "Claude voitti") : `${P[winner].name} voitti`;
  $("overTitle").classList.toggle("long", $("overTitle").textContent.length > 12);
  for (const i of [0, 1]) {
    $("ovN" + i).textContent = P[i].name;
    $("ovN" + i).style.color = P[i].color;
    $("ovS" + i).textContent = G.s[i];
    $("ovS" + i).classList.toggle("lose", i !== winner);
  }
  $("again").textContent = human ? "Uusi peli" : "Uusi ottelu";
  if (!human) { $("overLink").textContent = "Pelaa itse"; $("overLink").href = "./"; }
  sound.cue(human && winner !== 0 ? "lose" : "win");
  $("over").showModal();
}

// ---- Valikot ----
function setSpeed(k) {
  speedKey = k; localStorage.setItem("possupeli.speed", k);
  for (const b of $("speed").children) b.setAttribute("aria-checked", b.dataset.speed === k);
}
setSpeed(speedKey);
$("speed").addEventListener("click", (e) => { const b = e.target.closest("[data-speed]"); if (b) setSpeed(b.dataset.speed); });
for (const d of document.querySelectorAll("dialog")) {
  d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) d.close(); });
}
$("menuBtn").addEventListener("click", () => $("menu").showModal());
$("rulesBtn").addEventListener("click", () => $("rules").showModal());
$("openRules").addEventListener("click", () => { $("menu").close(); $("rules").showModal(); });
$("newGame").addEventListener("click", () => (round ? round.onNew() : newGame()));
$("again").addEventListener("click", newGame);
if (WATCH) { $("playLink").hidden = false; $("newGameTxt").textContent = "Uusi ottelu"; document.title = "Claude vs botti · Possupeli"; }

// ---- Äänet ----
function renderSound() {
  $("sfxSw").setAttribute("aria-checked", sound.prefs.sfx);
  $("musicSw").setAttribute("aria-checked", sound.prefs.music);
  $("muteBtn").setAttribute("aria-pressed", sound.prefs.muted);
  $("muteBtn").setAttribute("aria-label", sound.prefs.muted ? "Palauta äänet" : "Mykistä");
}
sound.onChange(renderSound);
renderSound();
const toggle = (key) => { sound.unlock(); if (sound.prefs.muted) sound.set("muted", false); sound.set(key, !sound.prefs[key]); };
$("sfxSw").addEventListener("click", () => { toggle("sfx"); if (sound.prefs.sfx) sound.cue("pot"); });
$("musicSw").addEventListener("click", () => toggle("music"));
$("muteBtn").addEventListener("click", () => { sound.unlock(); sound.set("muted", !sound.prefs.muted); });
// Ääni käynnistyy aloitusnäkymän painalluksesta; tämä palauttaa sen, jos selain on keskeyttänyt sen myöhemmin.
const introOn = () => document.body.classList.contains("intro-on");
for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => { if (!introOn()) sound.unlock(); }, { capture: true });

// ---- Ohjaimet ----
$("throw").addEventListener("click", humanThrow);
$("bank").addEventListener("click", humanBank);
$("skip").addEventListener("click", () => { if (G && !G.over) { G.skip = true; clearFx(); } });
stage.addEventListener("click", (e) => { if (e.target.tagName === "CANVAS") humanThrow(); });
addEventListener("keydown", (e) => {
  if (introOn() || document.querySelector("dialog[open]") || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === " ") { e.preventDefault(); humanThrow(); }
  else if (e.key === "Enter") { e.preventDefault(); humanBank(); }
});
addEventListener("resize", () => { for (const el of [...floats.children]) el.remove(); });

// Pöytä piirretään valmiiksi aloitusnäkymän taakse; peli alkaa, kun pelaaja painaa Aloita peli (boot.js).
view?.color(P[starter].scheme); view?.render();
export function begin(opts = null) { round = opts; newGame(); }
