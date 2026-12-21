// Yhden possun heitto taistelupöydällä: sama jäykän kappaleen fysiikka kuin pelissä,
// lisänä suojapylväät ja pöydällä jo olevat possut. Toimii myös Nodessa.
import * as CANNON from "../../src/vendor/cannon-es.js";
import { createWorld, G, DT, PIG, TABLE_R } from "../../src/js/physics.js";

const FLY = 0.85, MAX = 120 * 5;   // lentoaika ensimmäiseen kosketukseen ja simulaation enimmäispituus
const rnd = (a, b) => a + Math.random() * (b - a);

// Heitto = tähtäyspiste, ote (asento kädessä) ja kierre
export function randomGrip(aim) {
  return { x: aim.x, z: aim.z, q: new CANNON.Quaternion().setFromEuler(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)).toArray(), spin: [rnd(-11, 11), rnd(-11, 11), rnd(-11, 11)] };
}
// Käsi tärisee: sama heitto ei koskaan onnistu täsmälleen samoin. hand 0 = kone, 1 = täysin sattuma.
export function shaky(g, hand) {
  const turn = new CANNON.Quaternion().setFromEuler(...[0, 0, 0].map(() => rnd(-3.14, 3.14) * hand));
  return { x: g.x + rnd(-1.5, 1.5) * hand, z: g.z + rnd(-1.5, 1.5) * hand, q: turn.mult(new CANNON.Quaternion(...g.q)).toArray(), spin: g.spin.map((a) => a + rnd(-11, 11) * hand) };
}

export function createThrowSim(posts) {
  const W = createWorld(), { w, ground, wall } = W, [pig, spare] = W.pigs;
  const mp = pig.material, extra = createWorld().pigs;
  const others = [spare, ...extra];
  // jousisorkat pomppivat
  const mSpring = new CANNON.Material("springs");
  for (const m of [ground.material, mp]) w.addContactMaterial(new CANNON.ContactMaterial(m, mSpring, { friction: PIG.fr, restitution: 0.5 }));
  for (const b of others) { b.material = mp; b.type = CANNON.Body.STATIC; b.mass = 0; b.updateMassProperties(); w.removeBody(b); }
  for (const [x, z] of posts) {
    const b = new CANNON.Body({ mass: 0, material: ground.material });
    b.addShape(new CANNON.Cylinder(0.44, 0.5, 1.16, 16)); b.position.set(x, 0.58, z); w.addBody(b);
  }
  const UP = new CANNON.Vec3(0, 1, 0), up = new CANNON.Vec3(), BELT = 9;
  let hits = [], step = 0; const reach = pig.boundingRadius + 0.5;
  pig.addEventListener("collide", (e) => {
    const speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (e.body === wall && !wall.collisionResponse) return;   // reunan yli lentäminen ei ole osuma
    if (speed > 1.2) hits.push({ step, speed, other: others.indexOf(e.body), floor: e.body === ground });
  });

  // Paikallaan olevat possut: [{ position, quaternion }], enintään kolme
  function setOthers(list) {
    others.forEach((b, i) => {
      if (b.world) w.removeBody(b);
      if (!list[i]) return;
      b.position.copy(list[i].position); b.quaternion.copy(list[i].quaternion);
      b.aabbNeedsUpdate = true; w.addBody(b);
    });
  }

  // Heitto kädestä (from). Asento ratkeaa vasta pöydällä.
  function run(from, aim, { track = false, power = 1, springs = false, belt = false, fins = false } = {}) {
    pig.position.copy(from); pig.quaternion.set(...aim.q);
    pig.velocity.set((aim.x - from.x) / FLY * power, (0.7 - from.y) / FLY + (G * FLY) / 2, (aim.z - from.z) / FLY * power);
    pig.angularVelocity.set(...aim.spin);
    pig.force.set(0, 0, 0); pig.torque.set(0, 0, 0);
    const ad = fins ? 0.92 : PIG.ad;                       // evät jarruttavat kierrettä
    pig.linearDamping = PIG.ld; pig.angularDamping = ad; pig.material = springs ? mSpring : mp;
    wall.collisionResponse = false;   // possu tulee reunan yli
    hits = []; let still = 0; const frames = [];
    for (step = 0; step < MAX && still < 12; step++) {
      if (belt) {
        // lyijyvyö: painopiste alhaalla vääntää possua jaloilleen
        pig.quaternion.vmult(UP, up); pig.angularVelocity.x -= up.z * BELT * DT; pig.angularVelocity.z += up.x * BELT * DT;
      }
      // reunus lasketaan mukaan vain, kun possu yltää siihen: sama tulos, paljon vähemmän työtä
      wall.collisionFilterMask = Math.hypot(pig.position.x, pig.position.z) + reach > TABLE_R ? -1 : 0;
      w.step(DT);
      const p = pig.position, q = pig.quaternion, v = pig.velocity.length(), a = pig.angularVelocity.length();
      if (!wall.collisionResponse && Math.hypot(p.x, p.z) < 5.9) wall.collisionResponse = true;
      if (step > 60 && p.y < 1.6 && v < 1.4 && a < 4.5) { pig.linearDamping = PIG.ld2; pig.angularDamping = PIG.ad2; }
      still = step > 60 && v < 0.1 && a < 0.25 ? still + 1 : 0;
      if (track) frames.push([p.x, p.y, p.z, q.x, q.y, q.z, q.w]);
    }
    const { position: p, quaternion: q } = pig;
    return { position: { x: p.x, y: p.y, z: p.z }, quaternion: { x: q.x, y: q.y, z: q.z, w: q.w }, pose: poseOf(q), hits, frames, steps: step };
  }
  return { setOthers, run };
}

// Asento siitä, mihin suuntaan maailman "ylös" osoittaa possun omissa koordinaateissa
export function poseOf(q) {
  const u = new CANNON.Quaternion(q.x, q.y, q.z, q.w).conjugate().vmult(new CANNON.Vec3(0, 1, 0));
  if (Math.abs(u.z) > 0.6) return "Kyljellään";
  if (u.y > 0.6) return "Jaloillaan";
  if (u.y < -0.6) return "Selällään";
  return u.x < 0 ? "Kärsällään" : "Nojallaan";
}
