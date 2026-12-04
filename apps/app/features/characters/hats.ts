// Pip's hats, built from plain flat three.js shapes in the Studio greys (no new assets, no gloss). Each hat is about one unit wide with its brim at y = 0,
// so the caller scales it to the width of Pip's head and sets it on top. Cosmetic only.
import * as THREE from 'three';

export const HAT_IDS = ['hat.beret', 'hat.hardhat', 'hat.chef', 'hat.crown'] as const;

const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, flatShading: true });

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
      add(new THREE.CylinderGeometry(0.46, 0.4, 0.18, 24), '#8A8F9C', 0.09, -0.04);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 8), '#6B7080', 0.22, -0.04);
      return g;
    case 'hat.hardhat':
      add(new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#E8EAF0', 0);
      add(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 24), '#E8EAF0', 0.02);
      add(new THREE.BoxGeometry(0.1, 0.12, 0.6), '#A1A6B3', 0.38);
      return g;
    case 'hat.chef':
      add(new THREE.CylinderGeometry(0.34, 0.3, 0.3, 20), '#E8EAF0', 0.15);
      add(new THREE.SphereGeometry(0.4, 20, 12), '#E8EAF0', 0.5);
      return g;
    case 'hat.crown': {
      add(new THREE.CylinderGeometry(0.36, 0.32, 0.18, 16, 1, true), '#E8EAF0', 0.09);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 6), mat('#E8EAF0'));
        m.position.set(Math.cos(a) * 0.33, 0.27, Math.sin(a) * 0.33);
        g.add(m);
      }
      return g;
    }
    default:
      return null;
  }
}
