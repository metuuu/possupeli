// Tilastosivu: Claude vs botti, yksinpeli, rajojen vertailu ja asentotaulukko.
import { POSES, MODES, claudeMode, REAL, PHYS, makeRoller, WIN } from "./rules.js";
import { createWorld, throwHeadless } from "./physics.js";

const $ = (id) => document.getElementById(id);
const fmt = (x, d = 1) => x.toLocaleString("fi-FI", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (x, d = 1) => fmt(x * 100, d) + " %";
const int = (x) => x.toLocaleString("fi-FI");
let modelKey = "phys";
const model = () => (modelKey === "real" ? REAL : PHYS);

const POSE_LABEL = {
  sn: "Kyljellään, täplä alhaalla", sd: "Kyljellään, täplä ylhäällä", rb: "Selällään",
  tr: "Jaloillaan", so: "Kärsällään", lj: "Poskellaan",
};

// ---- Simulaatiot ----
function turnSim(roll, me, th) {
  let k = 0;
  for (;;) {
    const r = roll();
    if (r.bacon) return 0;
    if (r.out) return me;
    k += r.pts;
    if (k >= th || me + k >= WIN) return me + k;
  }
}
function duel(roll, bot, first, mc) {
  const s = [0, 0], turns = [0, 0];
  let p = first;
  for (;;) {
    turns[p]++;
    let th;
    if (p === 0) { const m = claudeMode(s[0], s[1]); mc[m]++; th = MODES[m][0]; } else th = bot;
    s[p] = turnSim(roll, s[p], th);
    if (s[p] >= WIN) return [p, turns[p], s[p] - s[1 - p]];
    p = 1 - p;
  }
}
const game = (roll, th) => { let t = 0, n = 0; while (t < WIN) { n++; t = turnSim(roll, t, th); } return n; };

// Laskee paloissa jäädyttämättä sivua
function chunked(total, size, work, progress, done) {
  let i = 0, alive = true;
  (function step() {
    if (!alive) return;
    const end = Math.min(total, i + size);
    for (; i < end; i++) work(i);
    progress?.(i / total);
    if (i < total) setTimeout(step, 0); else done();
  })();
  return () => (alive = false);
}

// ---- Claude vs botti ----
let stopDuel = null;
function simDuel() {
  stopDuel?.();
  const N = +$("dn").value, BOT = +$("bt").value, roll = makeRoller(model());
  const w = [0, 0], wf = [[0, 0], [0, 0]], mc = [0, 0, 0], wt = [0, 0], mg = [0, 0];
  $("win").textContent = "…";
  $("drun").disabled = true;
  stopDuel = chunked(N, 4000, (i) => {
    const f = i % 2, [x, t, m] = duel(roll, BOT, f, mc);
    w[x]++; wf[f][x]++; wt[x] += t; mg[x] += m;
  }, (p) => ($("dprog").textContent = Math.round(p * 100) + " %"), () => {
    const r = w[0] / N;
    $("win").textContent = pct(r);
    $("winSub").textContent = Math.abs(r - 0.5) < 0.01 ? `Käytännössä tasapeli botti ${BOT}:tä vastaan`
      : r > 0.5 ? `Claude voittaa botin ${BOT} useammin` : `Botti ${BOT} voittaa Clauden useammin`;
    const sp = (i) => { const a = wf[i][0] / (N / 2); return `<div class="c" style="width:${a * 100}%">Claude ${pct(a)}</div><div class="b">${pct(1 - a)}</div>`; };
    $("sp0").innerHTML = sp(0); $("sp1").innerHTML = sp(1);
    const ms = mc[0] + mc[1] + mc[2];
    const desc = ["Perustaso", "Jäljessä vähintään 20", "Vastustajalla 80+"];
    $("modes").innerHTML = MODES.map((m, i) => `<span class="lim">${m[0]}</span><span>${desc[i]}</span><span class="pct">${pct(mc[i] / ms)}</span>`).join("");
    const sa = (wf[0][0] + wf[1][1]) / N;
    $("dnums").innerHTML = [["Aloittajan voitot", pct(sa)], ["Claude voittaessaan", fmt(wt[0] / w[0]) + " vuoroa"], ["Botti voittaessaan", fmt(wt[1] / w[1]) + " vuoroa"], ["Clauden voittomarginaali", fmt(mg[0] / w[0], 0) + " p."]]
      .map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join("");
    $("dprog").textContent = `${int(N)} peliä`;
    $("drun").disabled = false;
  });
}

// ---- Yksinpeli ----
let TH = 20, stopSolo = null, stopCmp = null, cmpData = null;
function simSolo() {
  stopSolo?.();
  const N = 50000, c = [], roll = makeRoller(model());
  let sum = 0;
  stopSolo = chunked(N, 5000, () => { const g = game(roll, TH); sum += g; c[g] = (c[g] || 0) + 1; }, null, () => showSolo(c, sum, N));
}
function showSolo(c, sum, N) {
  const avg = sum / N;
  let acc = 0, med = 0, min = 0, mode = 1, p10 = 0, p90 = 0;
  const max = c.length - 1;
  for (let i = 1; i < c.length; i++) {
    const v = c[i] || 0;
    if (v && !min) min = i;
    acc += v;
    if (!med && acc >= N / 2) med = i;
    if (!p10 && acc >= N * 0.1) p10 = i;
    if (!p90 && acc >= N * 0.9) p90 = i;
    if (v > (c[mode] || 0)) mode = i;
  }
  $("soloSub").textContent = `50 000 peliä rajalla ${TH}. Kahdeksan peliä kymmenestä päättyy ${p10}–${p90} vuorossa.`;
  const top = Math.min(max, 40), peak = Math.max(...Array.from(c.slice(1, top + 1), (v) => v || 0));
  let bars = "", ax = "";
  for (let i = 1; i <= top; i++) {
    const plus = i === top && max > top, v = plus ? c.slice(top).reduce((s, x) => s + (x || 0), 0) : c[i] || 0;
    bars += `<div class="${i === mode ? "me" : ""}" style="height:${(v / peak) * 100}%" title="${i}${plus ? "+" : ""} vuoroa: ${int(v)} peliä"></div>`;
    ax += `<span>${i % 5 === 0 || i === 1 ? i + (plus ? "+" : "") : ""}</span>`;
  }
  $("hist").innerHTML = bars; $("axis").innerHTML = ax;
  $("nums").innerHTML = [["Keskiarvo", fmt(avg)], ["Mediaani", med], ["Nopein", min], ["Pisin", max]]
    .map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join("");
}
function drawCmp() {
  if (!cmpData) return;
  const best = cmpData.reduce((a, b) => (b[1] < a[1] ? b : a)), max = Math.max(...cmpData.map((r) => r[1]));
  $("cmp").innerHTML = cmpData.map(([t, a]) => {
    const me = t === 20;
    return `<span class="lbl${me ? " me" : ""}">${t}${me ? " · Claude" : ""}</span><div class="bar${me ? " me" : ""}" style="width:${(a / max) * 100}%"></div><span class="v${t === best[0] ? " best" : ""}">${fmt(a)}</span>`;
  }).join("");
}
function runCmp() {
  stopCmp?.();
  const ths = [10, 15, 20, 25, 30, 35, 40, 50], d = [], roll = makeRoller(model());
  stopCmp = chunked(ths.length, 1, (i) => { let s = 0; for (let k = 0; k < 20000; k++) s += game(roll, ths[i]); d.push([ths[i], s / 20000]); },
    null, () => { cmpData = d; drawCmp(); });
}

// ---- Asennot ----
const ROT = { sn: 90, sd: 90, rb: 180, tr: 0, so: 55, lj: 150 };
const pigSvg = (x) => `<svg viewBox="-10 -20 120 110" aria-hidden="true"><g transform="rotate(${ROT[x]} 50 38)">
<path d="M20 38c-8-2-10-10-4-10" fill="none" stroke="#c8546f" stroke-width="3"/>
<rect x="30" y="50" width="7" height="16" rx="3" fill="#c8546f"/><rect x="58" y="50" width="7" height="16" rx="3" fill="#c8546f"/>
<ellipse cx="48" cy="38" rx="30" ry="19" fill="#f48fa8" stroke="#c8546f" stroke-width="2"/>${x === "sd" ? '<circle cx="44" cy="36" r="6" fill="#2a0f17"/>' : ""}
<circle cx="78" cy="31" r="14" fill="#f48fa8" stroke="#c8546f" stroke-width="2"/><path d="M70 19l4-12 8 10z" fill="#c8546f"/>
<ellipse cx="92" cy="34" rx="6" ry="7" fill="#c8546f"/><circle cx="80" cy="26" r="2" fill="#2a0f17"/></g></svg>`;

function drawProbs() {
  const tp = PHYS.w.reduce((s, x) => s + x, 0), tr = REAL.w.reduce((s, x) => s + x, 0);
  const cell = (v, c) => `<td class="n ${c}">${pct(v, v < 0.01 ? 2 : 1)}<div class="pb" style="width:${Math.min(100, (v * 100) / 0.4)}%"></div></td>`;
  $("ptab").innerHTML = POSES.map((p, i) => `<tr><td>${pigSvg(p[0])}${POSE_LABEL[p[0]]}</td>${cell(PHYS.w[i] / tp, "")}${cell(REAL.w[i] / tr, "r")}</tr>`).join("") +
    `<tr><td>Possut koskettaa <span class="muted">(per heitto)</span></td>${cell(PHYS.bacon, "")}${cell(REAL.bacon, "r")}</tr>`;
  $("mnote").textContent = `Fysiikkapossut: ${int(PHYS.n)} koeheittoa. Uusintaheittoja ${pct(PHYS.reroll)} heitoista.`;
}

let stopMeas = null;
function measure() {
  stopMeas?.();
  const W = createWorld(), N = 300, cnt = {}, st = { b: 0, r: 0 };
  $("meas").disabled = true;
  stopMeas = chunked(N, 4, () => {
    const r = throwHeadless(W);
    if (r.reroll) { st.r++; return; }
    if (r.bacon) { st.b++; return; }
    for (const x of [r.a, r.b]) cnt[x] = (cnt[x] || 0) + 1;
  }, (p) => ($("mnote").textContent = `Heitetään… ${Math.round(p * N)} / ${N}`), () => {
    PHYS.w = POSES.map((p) => cnt[p[0]] || 0); PHYS.bacon = st.b / N; PHYS.reroll = st.r / N; PHYS.n = N;
    drawProbs();
    $("meas").disabled = false;
    if (modelKey === "phys") runAll();
  });
}

function runAll() { simDuel(); simSolo(); runCmp(); }

$("bt").innerHTML = [10, 15, 20, 25, 30, 35, 40].map((v) => `<option value="${v}"${v === 25 ? " selected" : ""}>${v}</option>`).join("");
$("dn").addEventListener("change", simDuel);
$("bt").addEventListener("change", () => { simDuel(); $("watchLink").href = `./?katso&raja=${$("bt").value}`; });
$("drun").addEventListener("click", simDuel);
$("pm").addEventListener("click", (e) => {
  const b = e.target.closest("[data-model]");
  if (!b || b.dataset.model === modelKey) return;
  modelKey = b.dataset.model;
  for (const x of $("pm").children) x.setAttribute("aria-checked", x === b);
  runAll();
});
let deb;
$("th").addEventListener("input", (e) => {
  $("thVal").textContent = e.target.value;
  clearTimeout(deb);
  deb = setTimeout(() => { TH = +e.target.value; simSolo(); }, 200);
});
$("meas").addEventListener("click", measure);
drawProbs();
setTimeout(runAll, 50);
