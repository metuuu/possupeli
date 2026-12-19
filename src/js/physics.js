// Possujen fysiikka (cannon-es). Toimii sekä selaimessa että Nodessa (tools/measure.mjs).
import * as CANNON from "../vendor/cannon-es.js";

export const S = 0.8;          // possun mittakaava
export const CX = 0.35;        // painopiste siirtyy pään suuntaan (mallikoordinaateissa)
export const G = 30;           // painovoima (pelin yksiköissä)
export const DT = 1 / 120;     // fysiikan aika-askel
export const TABLE_R = 7.5;    // pöydän säde

// Possun muoto ja materiaalit. Mittasuhteet on haettu tools/search.mjs:llä niin,
// että asentojen todennäköisyydet ovat lähellä oikeita possuja (Kern 2006).
export const PIG = {
  bx: 1.135, h: 0.81, w: 0.658,          // vartalon puolipituus, -korkeus ja -leveys
  fr: 0.416, rest: 0.129,                // kitka ja kimmoisuus pöytää vasten
  ad: 0.4, ld: 0.15,                     // vaimennus lennossa
  ad2: 0.95, ld2: 0.8,                   // vaimennus pysähtyessä ("kumipossu")
  earR: 0.209, ex: 1.673, ey: 0.641, ez: 1.578, // korvapallot
  hy: 0.124,                             // pään korkeus
  legP: 0.279, lz: 0.422,                // jalkojen pituus vartalon alla, etujalkojen haara-asento
  // näkymätön korvalevy, jonka varaan possu voi jäädä etunojaan (poskellaan)
  pl: 0.27, pw: 0.19, pang: 0.539, ptilt: 0.35, pdx: 0.086, pdy: -0.4, pdz: 0.2,
};

const rnd = (a, b) => a + Math.random() * (b - a);

function makePigBody(prm, mat) {
  const b = new CANNON.Body({ mass: 1, material: mat, linearDamping: prm.ld, angularDamping: prm.ad });
  const add = (sh, x, y, z, tag, q) => {
    sh.tag = tag;
    if (sh.convexPolyhedronRepresentation) sh.convexPolyhedronRepresentation.tag = tag;
    b.addShape(sh, new CANNON.Vec3((x - CX) * S, y * S, z * S), q);
  };
  // Vartalo: litteäkylkinen ja -selkäinen särmiö, jonka takapää on pyöreä
  add(new CANNON.Box(new CANNON.Vec3(prm.bx * 0.75 * S, prm.h * S, prm.w * S)), prm.bx * 0.25 - 0.05, 0, 0, "body");
  add(new CANNON.Sphere(((prm.h + prm.w) / 2) * S), -prm.bx * 0.45, 0, 0, "body");
  add(new CANNON.Sphere(0.6 * S), 1.25, prm.hy, 0, "head");
  add(new CANNON.Cylinder(0.32 * S, 0.34 * S, 0.32 * S, 12), 1.86, prm.hy - 0.1, 0, "snout",
    new CANNON.Quaternion().setFromEuler(0, 0, -Math.PI / 2));
  for (const z of [-0.4, 0.4]) {
    const m = Math.sign(z);
    add(new CANNON.Sphere(prm.earR * S), prm.ex, prm.ey, z * prm.ez, "ear");
    const q = new CANNON.Quaternion().setFromEuler(m * prm.pang, 0, -prm.ptilt);
    add(new CANNON.Box(new CANNON.Vec3(prm.pl * S, 0.03 * S, prm.pw * S)),
      prm.ex + prm.pdx, prm.ey + prm.pdy, z * prm.ez + m * prm.pdz, "ear", q);
  }
  for (const x of [-0.7, 0.7]) for (const z of [-1, 1])
    add(new CANNON.Box(new CANNON.Vec3(0.15 * S, 0.28 * S, 0.15 * S)), x, -prm.h - prm.legP + 0.28,
      z * (x > 0 ? prm.lz : 0.4), x > 0 ? "legF" : "leg");
  return b;
}

export function createWorld(prm = PIG) {
  const w = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
  w.broadphase = new CANNON.NaiveBroadphase();
  w.solver.iterations = 20;
  w.allowSleep = false;
  const mt = new CANNON.Material("table"), mp = new CANNON.Material("pig");
  w.addContactMaterial(new CANNON.ContactMaterial(mt, mp, { friction: prm.fr, restitution: prm.rest }));
  w.addContactMaterial(new CANNON.ContactMaterial(mp, mp, { friction: 0.35, restitution: 0.3 }));
  const ground = new CANNON.Body({ mass: 0, material: mt });
  ground.addShape(new CANNON.Plane());
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  w.addBody(ground);
  // pöydän reunus
  const wall = new CANNON.Body({ mass: 0, material: mt }), n = 36, R = TABLE_R;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    wall.addShape(new CANNON.Box(new CANNON.Vec3((R * Math.PI) / n + 0.1, 2, 0.2)),
      new CANNON.Vec3(Math.cos(a) * (R + 0.2), 2, Math.sin(a) * (R + 0.2)),
      new CANNON.Quaternion().setFromEuler(0, -(a + Math.PI / 2), 0));
  }
  w.addBody(wall);
  const pigs = [makePigBody(prm, mp), makePigBody(prm, mp)];
  pigs.forEach((p) => w.addBody(p));
  return { w, ground, wall, pigs, prm, still: 0, steps: 0 };
}

// power: 0.6–1.4 heiton voimakkuus (pelaajan pyyhkäisy), dir: sivusuunta -1..1
export function startThrow(W, power = 1, dir = 0) {
  W.pigs.forEach((b, i) => {
    const sgn = i ? 1 : -1;
    b.position.set(sgn * rnd(2, 2.6) + dir * 0.6, rnd(3.2, 4.2), rnd(2, 2.8));
    b.quaternion.setFromEuler(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28));
    b.velocity.set(sgn * rnd(0.4, 1.4) + dir * 1.2, rnd(0, 1.5), -rnd(2.5, 3.8) * power);
    b.angularVelocity.set(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14));
    b.force.set(0, 0, 0); b.torque.set(0, 0, 0);
    b.angularDamping = W.prm.ad; b.linearDamping = W.prm.ld;
  });
  W.still = 0; W.steps = 0;
}

// Yksi aika-askel. Palauttaa true, kun possut ovat pysähtyneet.
export function stepThrow(W) {
  W.w.step(DT); W.steps++;
  // Lopussa possu "kuolee" nopeasti kuten kumilelu: hidas liike vaimenee voimakkaasti
  if (W.steps > 60) for (const b of W.pigs)
    if (b.position.y < 1.6 && b.velocity.length() < 1.4 && b.angularVelocity.length() < 4.5) {
      b.angularDamping = W.prm.ad2; b.linearDamping = W.prm.ld2;
    }
  const calm = W.pigs.every((b) => b.velocity.length() < 0.1 && b.angularVelocity.length() < 0.25);
  W.still = calm ? W.still + 1 : 0;
  return (W.still > 14 && W.steps > 60) || W.steps > 120 * 6;
}

// Asennon tunnistus siitä, mihin possu jäi ja mitkä sen osat koskettavat pöytää.
export function classify(W) {
  const { w, ground, wall, pigs } = W, tags = [new Set(), new Set()];
  let touch = false, wallT = false, off = false;
  const PLANE = CANNON.Shape.types.PLANE;
  for (const c of w.contacts) {
    const ia = pigs.indexOf(c.bi), ib = pigs.indexOf(c.bj);
    if (ia >= 0 && ib >= 0) { touch = true; continue; }
    const pi = ia >= 0 ? ia : ib;
    if (pi < 0) continue;
    const other = ia >= 0 ? c.bj : c.bi;
    const sh = c.si.type === PLANE ? c.sj : c.sj.type === PLANE ? c.si : ia >= 0 ? c.si : c.sj;
    if (other === ground) tags[pi].add(sh.tag); else if (other === wall) wallT = true;
  }
  const up = new CANNON.Vec3(0, 1, 0);
  const pose = pigs.map((b, i) => {
    if (b.position.y < -1) off = true;
    const u = b.quaternion.conjugate().vmult(up); // maailman "ylös" possun omissa koordinaateissa
    const t = tags[i];
    if (t.has("ear") && u.x < -0.3) return "lj";   // etunojassa korvan varassa = poskellaan
    if (t.has("snout") && u.x < -0.3) return "so"; // etunojassa kärsän varassa = kärsällään
    if (Math.abs(u.z) > 0.8) return u.z > 0 ? "sd" : "sn";
    if (u.y > 0.8) return "tr";
    if (u.y < -0.8) return "rb";
    if (Math.abs(u.z) > 0.6) return u.z > 0 ? "sd" : "sn";
    if (u.y > 0.6) return "tr";
    if (u.y < -0.6) return "rb";
    return null;
  });
  if (touch) return { bacon: true, a: pose[0] || "sn", b: pose[1] || "sn" };
  if (off || wallT || !pose[0] || !pose[1])
    return { reroll: true, why: off ? "putosi pöydältä" : wallT ? "jäi nojaamaan reunaan" : "asento oli epäselvä", a: pose[0], b: pose[1] };
  return { a: pose[0], b: pose[1] };
}

export function throwHeadless(W, power, dir) {
  startThrow(W, power, dir);
  while (!stepThrow(W));
  return classify(W);
}
