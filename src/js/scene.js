// 3D-näkymä: renderöijä, pöytä, valot, kamera ja possujen synkronointi fysiikkaan.
import * as THREE from "../vendor/three.module.js";
import { TABLE_R, PIG, S } from "./physics.js";
import { makePigMesh, colorPig } from "./pig-model.js";

export function createScene(el) {
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  R.setPixelRatio(Math.min(devicePixelRatio, 2));
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  el.prepend(R.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xfff0f3, 0x3a1020, 0.7));
  const d = new THREE.DirectionalLight(0xffffff, 0.85);
  d.position.set(5, 12, 6); d.castShadow = true; d.shadow.mapSize.set(2048, 2048);
  Object.assign(d.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
  d.shadow.bias = -0.0005;
  scene.add(d);
  const fill = new THREE.DirectionalLight(0xffe6ee, 0.25);
  fill.position.set(-6, 5, 8); scene.add(fill);

  // Tumma huopapöytä: sekä siniset että vaaleanpunaiset possut erottuvat
  const table = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R + 0.2, 0.4, 96),
    new THREE.MeshStandardMaterial({ color: 0x3f1322, roughness: 0.95 }));
  table.position.y = -0.2; table.receiveShadow = true; scene.add(table);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R, 0.18, 16, 128),
    new THREE.MeshStandardMaterial({ color: 0xe8b23a, roughness: 0.3, metalness: 0.45 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.04; scene.add(rim);

  const pigs = [makePigMesh(), makePigMesh()];
  pigs.forEach((p) => scene.add(p.g));
  // alkuasento: toinen jaloillaan, toinen kyljellään täplä ylöspäin
  pigs[0].g.position.set(-1.8, (PIG.h + PIG.legP) * S, 0.4); pigs[0].g.rotation.y = -0.4;
  pigs[1].g.position.set(1.8, PIG.w * S, -0.3); pigs[1].g.rotation.set(-Math.PI / 2, 0.6, 0);

  // Reunan pisteet kameran sovitusta varten
  const rimPts = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * (TABLE_R + 0.3), 0.2, Math.sin(a) * (TABLE_R + 0.3));
  });
  const target = new THREE.Vector3(0, 0, 0.8), v = new THREE.Vector3();

  // Sovittaa pöydän ruutuun: vaakanäytöllä koko pöytä, pystynäytöllä reunat saavat hieman leikkautua
  function frame(w, h) {
    const aspect = w / h, portrait = aspect < 0.9;
    cam.aspect = aspect;
    cam.fov = portrait ? 40 : 34;
    const elev = portrait ? 1.22 : 0.98, fx = portrait ? 1.4 : 0.9, fy = portrait ? 0.78 : 0.8;
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const fits = (dist) => {
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.lookAt(target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      return rimPts.every((p) => { v.copy(p).project(cam); return Math.abs(v.x) <= fx && Math.abs(v.y) <= fy; });
    };
    let lo = 6, hi = 120;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    fits(hi);
  }

  const render = () => R.render(scene, cam);
  const resize = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    R.setSize(w, h, false);
    frame(w, h);
    render();
  };
  new ResizeObserver(resize).observe(el);
  resize();
  return {
    render,
    color: (scheme) => pigs.forEach((p) => colorPig(p, scheme)),
    sync(W) {
      W.pigs.forEach((b, i) => { pigs[i].g.position.copy(b.position); pigs[i].g.quaternion.copy(b.quaternion); });
      render();
    },
    // Possun kohta ruudulla (CSS-pikseleinä näkymän vasemmasta yläkulmasta)
    screen(i, lift = 0) {
      v.copy(pigs[i].g.position); v.y += lift; v.project(cam);
      return { x: ((v.x + 1) / 2) * el.clientWidth, y: ((1 - v.y) / 2) * el.clientHeight };
    },
  };
}
