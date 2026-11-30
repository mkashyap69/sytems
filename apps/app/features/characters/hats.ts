// Pip's hats, built from plain three.js shapes (no new assets). Each hat is about one unit wide with its brim at y = 0,
// so the caller scales it to the width of Pip's head and sets it on top. Cosmetic only.
import * as THREE from 'three';

export const HAT_IDS = ['hat.beret', 'hat.hardhat', 'hat.chef', 'hat.crown'] as const;

const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0 });

export function buildHat(id: string): THREE.Group | null {
  const g = new THREE.Group();
  g.name = id;
  const add = (geo: THREE.BufferGeometry, color: string, y: number, x = 0) => {
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, 0);
    m.castShadow = true;
    g.add(m);
  };
  switch (id) {
    case 'hat.beret':
      add(new THREE.CylinderGeometry(0.46, 0.4, 0.18, 24), '#2563EB', 0.09, -0.04);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 8), '#1B4BB0', 0.22, -0.04);
      return g;
    case 'hat.hardhat':
      add(new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#F5B700', 0);
      add(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 24), '#F5B700', 0.02);
      add(new THREE.BoxGeometry(0.1, 0.12, 0.6), '#E0A400', 0.38);
      return g;
    case 'hat.chef':
      add(new THREE.CylinderGeometry(0.34, 0.3, 0.3, 20), '#FFFFFF', 0.15);
      add(new THREE.SphereGeometry(0.4, 20, 12), '#FFFFFF', 0.5);
      return g;
    case 'hat.crown': {
      add(new THREE.CylinderGeometry(0.36, 0.32, 0.18, 16, 1, true), '#F5B700', 0.09);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 6), mat('#FFD54A'));
        m.position.set(Math.cos(a) * 0.33, 0.27, Math.sin(a) * 0.33);
        g.add(m);
      }
      return g;
    }
    default:
      return null;
  }
}
