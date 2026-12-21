// Taistelun heitto: sama pyörivä heitto kuin tavallisessa pelissä (physics.js, startThrow), mutta yksi possu kerrallaan ja kohti valittua paikkaa.
// Paikka on suunnilleen: asento, kierre ja pomput arvotaan joka heitolla.
// Pöydällä jo olevat possut ovat mukana fysiikassa: heitto voi töytäistä, kaataa tai pudottaa ne.
// Reunalla ei ole seinää. Toimii myös Nodessa.
import * as CANNON from "../../src/vendor/cannon-es.js";
import { createWorld, G, DT, PIG, TABLE_R } from "../../src/js/physics.js";

const CARRY = 0.1;                                       // laskeutumisen jälkeinen liuku: sekunteja lähtönopeudella
const MAX = 120 * 6, N = 4, DROP = -0.6;   // enimmäispituus, possuja, korkeus jonka alla possu on pudonnut
const rnd = (a, b) => a + Math.random() * (b - a);
export const STOMP_R = 2.4;

export function createThrowSim() {
  const { w, ground, wall, pigs } = createWorld(), mp = pigs[0].material;
  w.removeBody(wall);
  const bodies = [...pigs, ...createWorld().pigs].slice(0, N);
  const mSpring = new CANNON.Material("springs");          // jousisorkat pomppivat
  for (const m of [ground.material, mp]) w.addContactMaterial(new CANNON.ContactMaterial(m, mSpring, { friction: PIG.fr, restitution: 0.5 }));
  // Reunan lähellä taso vaihtuu laataksi, jonka reuna on pöydän reunassa: possu voi roikkua ja keikahtaa yli
  ground.collisionFilterGroup = 2;
  const tiles = bodies.map((b, i) => {
    b.material = mp; b.collisionFilterGroup = 1 | (16 << i); if (b.world) w.removeBody(b);
    const t = new CANNON.Body({ mass: 0, material: ground.material, collisionFilterGroup: 4, collisionFilterMask: 16 << i });
    t.addShape(new CANNON.Box(new CANNON.Vec3(2, 1, 3))); w.addBody(t); return t;
  });
  let hits = [], step = 0, on = [];
  for (const b of bodies) b.addEventListener("collide", (e) => {
    const speed = Math.abs(e.contact.getImpactVelocityAlongNormal()), a = on.indexOf(b), o = on.indexOf(e.body);
    if (speed > 1.2 && (o < 0 || a < o)) hits.push({ step, speed, a, b: o });   // b −1 = pöytä; possujen osuma kirjataan kerran
  });

  function once(list, k, { sgn, aim = { x: 0, z: 0 }, springs, belt, fins, foes = [] }, track) {
    on = list.map((_, i) => bodies[i]);
    bodies.forEach((b, i) => {
      if (b.world) w.removeBody(b);
      if (i >= list.length) return;
      b.velocity.setZero(); b.angularVelocity.setZero(); b.force.setZero(); b.torque.setZero(); b.material = mp;
      if (i !== k) { b.position.copy(list[i].position); b.quaternion.copy(list[i].quaternion); b.linearDamping = PIG.ld2; b.angularDamping = PIG.ad2; }
      b.aabbNeedsUpdate = true; w.addBody(b);
    });
    // Käsi on heittäjän puolella pöytää
    const p = bodies[k]; p.material = springs ? mSpring : mp;
    p.position.set(aim.x * 0.4 + rnd(-0.6, 0.6), rnd(3.2, 4.2), sgn * rnd(4.4, 5.4));
    p.quaternion.setFromEuler(rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28));
    const dx = aim.x - p.position.x, dz = aim.z - p.position.z, vy = rnd(0, 1.5) + Math.hypot(dx, dz) * 0.3;
    const air = (vy + Math.sqrt(vy * vy + 2 * G * (p.position.y - 0.7))) / G + (fins ? 0 : CARRY);
    p.velocity.set((dx / air) * rnd(0.92, 1.08), vy, (dz / air) * rnd(0.92, 1.08));
    p.angularVelocity.set(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14));
    p.linearDamping = PIG.ld; p.angularDamping = fins ? 0.8 : PIG.ad;
    hits = []; const frames = [], up = new CANNON.Vec3(), UP = new CANNON.Vec3(0, 1, 0); let still = 0, touched = false, stomp = null;
    for (step = 0; step < MAX && still < 14; step++) {
      if (belt) {                                          // lyijyvyö: painopiste alhaalla vääntää possua jaloilleen
        p.quaternion.vmult(UP, up); p.angularVelocity.x -= up.z * 9 * DT; p.angularVelocity.z += up.x * 9 * DT;
      }
      if (fins && !touched) {                              // evät korjaavat lentoa valittuun paikkaan
        const tl = Math.max(0.12, (p.velocity.y + Math.sqrt(p.velocity.y ** 2 + 2 * G * Math.max(0, p.position.y - 0.7))) / G);
        for (const c of ["x", "z"]) p.velocity[c] += Math.max(-20, Math.min(20, ((aim[c] - p.position[c]) / tl - p.velocity[c]) * 8)) * DT;
      }
      on.forEach((b, i) => {
        const r = Math.hypot(b.position.x, b.position.z), edge = r > TABLE_R - 1.9;
        b.collisionFilterMask = edge ? 1 | 4 : 1 | 2;
        const t = tiles[i], a = Math.atan2(b.position.z, b.position.x);
        if (edge) { t.position.set(Math.cos(a) * (TABLE_R - 2), -1, Math.sin(a) * (TABLE_R - 2)); t.quaternion.setFromEuler(0, -a, 0); } else t.position.set(0, -50, 0);
        t.aabbNeedsUpdate = true;
        // hidas liike vaimenee kuten pelissä
        if (i !== k || step > 60) {
          const slow = b.position.y > DROP && b.position.y < 1.6 && b.velocity.length() < 1.4 && b.angularVelocity.length() < 4.5;
          b.linearDamping = slow ? PIG.ld2 : PIG.ld; b.angularDamping = slow ? PIG.ad2 : b === p && fins ? 0.8 : PIG.ad;
        }
      });
      w.step(DT);
      if (!touched && hits.some((h) => h.a === k || h.b === k)) { touched = true; const k2 = fins ? 0.3 : 0.65; p.velocity.x *= k2; p.velocity.z *= k2; }
      if (springs && !stomp && hits.some((h) => h.a === k && h.b < 0)) {   // jousien paineaalto heittää viholliset ilmaan
        stomp = { step, x: p.position.x, z: p.position.z, hit: [] };
        for (const i of foes) {
          const b = bodies[i], dx = b.position.x - stomp.x, dz = b.position.z - stomp.z, d = Math.hypot(dx, dz) || 1;
          if (d > STOMP_R || b.position.y < DROP) continue;
          const h = list[i].heavy ? 0.5 : 1; stomp.hit.push(i);
          b.velocity.set((dx / d) * 4.5 * h, 6 * h, (dz / d) * 4.5 * h); b.angularVelocity.set((dz / d) * 7 * h, 0, (-dx / d) * 7 * h);
        }
      }
      const calm = on.every((b) => b.position.y < -9 || (b.position.y > DROP && b.velocity.length() < 0.1 && b.angularVelocity.length() < 0.25));
      still = step > 60 && calm ? still + 1 : 0;
      for (const b of on) if (b.position.y < -12) { b.velocity.setZero(); b.position.y = -12; }
      if (track) frames.push(on.flatMap(({ position: q, quaternion: r }) => [q.x, q.y, q.z, r.x, r.y, r.z, r.w]));
    }
    const ends = on.map((b) => ({ x: b.position.x, y: b.position.y, z: b.position.z, pose: poseOf(b.quaternion), fell: b.position.y < DROP }));
    return { frames, hits, ends, stomp, steps: step, touch: hits.find((h) => h.a === k || h.b === k)?.step ?? step };
  }
  // list: possut pöydällä ja heitettävä paikassa k. Jos heitetty possu itse putoaa tai jää toisen päälle, heitetään uudestaan, kuten pelissä.
  function run(list, k, opts, track = true) {
    let r; for (let i = 0; i < 12; i++) { r = once(list, k, opts, track); if (!r.ends[k].fell && r.ends[k].y < 1.25) break; }
    return r;
  }
  return { run };
}

// Asento siitä, mihin suuntaan maailman "ylös" osoittaa possun omissa koordinaateissa
export function poseOf(q) {
  const u = new CANNON.Quaternion(q.x, q.y, q.z, q.w).conjugate().vmult(new CANNON.Vec3(0, 1, 0));
  if (Math.abs(u.z) > 0.6) return "Kyljellään";
  if (u.y > 0.6) return "Jaloillaan";
  if (u.y < -0.6) return "Selällään";
  return u.x < 0 ? "Kärsällään" : "Nojallaan";
}
