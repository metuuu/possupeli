// Kärsäpuukko: malli kentälle ja kaupan kuvaan
import * as THREE from "../../src/vendor/three.module.js";
import { MAT } from "../../src/possusota/gear.js";

const PI = Math.PI;
// ---- Puukko: kärsään sidottu iso terä, joka puree syöksyssä ----
export function makeBlade() {
  const g = new THREE.Group(), put = (geo, mat, x, y, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; }, wood = new THREE.MeshStandardMaterial({ color: 0xb9783c, roughness: 0.55 }), edge = new THREE.MeshStandardMaterial({ color: 0xe4ebef, metalness: 0.15, roughness: 0.28, emissive: 0x3c464c });
  put(new THREE.TorusGeometry(0.58, 0.045, 10, 40).rotateY(PI / 2), MAT.leather, 1.45, 0.124); const h = new THREE.Group(); h.position.set(1.3, 0.72, 0); g.add(h);
  const on = (geo, mat, x, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, 0); h.add(m); return m; }, body = on(new THREE.SphereGeometry(0.17, 24, 16), wood, 0); body.scale.set(2.5, 0.95, 0.8); on(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 24).rotateZ(PI / 2), MAT.brass, 0.4); on(new THREE.CylinderGeometry(0.11, 0.13, 0.08, 24).rotateZ(PI / 2), MAT.brass, -0.4);
  const s = new THREE.Shape(); s.moveTo(0, -0.15); s.lineTo(0, 0.13); s.lineTo(0.95, 0.15); s.quadraticCurveTo(1.2, 0.14, 1.42, 0.05); s.quadraticCurveTo(1.15, -0.16, 0.8, -0.17); s.closePath(); on(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -0.025), edge, 0.43); g.name = "blade"; return g;
}
