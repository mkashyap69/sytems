// The one async entry for everything that needs three.js / react-three-fiber. Every lazy import of 3D code goes
// through this file, so Metro puts all of it in a single chunk instead of hoisting shared modules into the
// initial __common chunk. Do not import three, @react-three/fiber, CityScene or Pip statically from a route.
export { CityScene } from './CityScene';
export { default as PipDevScreen } from '../characters/PipDevScreen';
export { TownScene } from '../town/TownScene';
