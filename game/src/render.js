// Drawing the floating world with three.js: the block faces are meshed once (one geometry for the
// solid blocks, one for the translucent clouds, back faces culled), lit by a warm sun over a cool
// sky, and painted with a sky colour and matching fog so the islands sit in open air.
import * as THREE from 'three';
import { AIR, BLOCKS, CLOUD, isOpaque } from './blocks.js';

/** The sky above the islands; fog fades the far clouds into it. */
export const SKY_COLOR = 0x9ed7f2;

/** The six faces of a block: outward normal, its four corners, and how much sun the face catches. */
const FACES = [
  { n: [0, 1, 0], c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.0 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.6 },
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.84 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.72 },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.9 },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.68 },
];

/** A small deterministic shade jitter so a flat wall of one block still reads as blocks. */
function blockJitter(x, y, z) {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return 0.93 + (((h ^ (h >>> 13)) >>> 0) / 4294967296) * 0.14;
}

/** Whether the face between a block of `id` and a neighbour of `other` is drawn. */
function faceVisible(id, other) {
  if (other === AIR) return true;
  if (other === id) return false;
  return id === CLOUD ? false : !isOpaque(other);
}

/** Mesh every block of the world into geometries: lit blocks, glowing crystal and translucent clouds. */
function buildWorldGeometry(world) {
  const { x: W, y: H, z: D } = world.size;
  const solid = { position: [], normal: [], color: [] };
  const cloud = { position: [], normal: [], color: [] };
  const glow = { position: [], normal: [], color: [] };
  const tint = new THREE.Color();

  for (let y = 0; y < H; y += 1) {
    for (let z = 0; z < D; z += 1) {
      for (let x = 0; x < W; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        const jitter = blockJitter(x, y, z);
        const target = id === CLOUD ? cloud : block.glows ? glow : solid;
        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          const other = world.get(x + face.n[0], y + face.n[1], z + face.n[2]);
          if (!faceVisible(id, other)) continue;
          tint.setHex(f === 0 ? block.top : block.color);
          const shade = block.glows ? 0.75 + 0.25 * face.shade : face.shade;
          const r = tint.r * shade * jitter;
          const g = tint.g * shade * jitter;
          const b = tint.b * shade * jitter;
          const [a, c, d, e] = face.c;
          const corners = [a, c, d, a, d, e];
          for (const corner of corners) {
            target.position.push(x + corner[0], y + corner[1], z + corner[2]);
            target.normal.push(face.n[0], face.n[1], face.n[2]);
            target.color.push(r, g, b);
          }
        }
      }
    }
  }

  const geometryOf = (data) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
    geometry.computeBoundingSphere();
    return geometry;
  };

  const group = new THREE.Group();
  group.name = 'floating-islands';
  const solidMesh = new THREE.Mesh(
    geometryOf(solid),
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  solidMesh.name = 'blocks';
  const cloudMesh = new THREE.Mesh(
    geometryOf(cloud),
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    }),
  );
  cloudMesh.name = 'clouds';
  cloudMesh.renderOrder = 2;
  const glowMesh = new THREE.Mesh(
    geometryOf(glow),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  glowMesh.name = 'crystal';
  group.add(solidMesh, glowMesh, cloudMesh);
  return group;
}

/** Fit the camera to a pose `{ position, target, fov }` in world units. */
function aimCamera(camera, pose) {
  const [px, py, pz] = pose.position;
  const [tx, ty, tz] = pose.target;
  camera.fov = pose.fov ?? 50;
  camera.position.set(px, py, pz);
  camera.lookAt(tx, ty, tz);
  camera.updateProjectionMatrix();
}

/**
 * Build the scene for `world` on `canvas`: the meshed islands, sky, fog and lights, and a camera
 * that is placed by `setCamera` and painted by `render`.
 */
export function createRenderer(canvas, world) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY_COLOR);
  scene.fog = new THREE.Fog(SKY_COLOR, 120, 250);
  scene.add(buildWorldGeometry(world));

  // The sky dome: deep blue overhead fading to a pale haze at the horizon, so the islands read as
  // high in open air rather than on a flat sheet of colour.
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(260, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        zenith: { value: new THREE.Color(0x3d95d6) },
        horizon: { value: new THREE.Color(0xd6efff) },
      },
      vertexShader: 'varying vec3 vSky; void main() { vSky = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 zenith;',
        'uniform vec3 horizon;',
        'varying vec3 vSky;',
        'void main() {',
        '  float h = clamp(normalize(vSky).y, 0.0, 1.0);',
        '  gl_FragColor = vec4(mix(horizon, zenith, pow(h, 0.62)), 1.0);',
        '}',
      ].join('\n'),
    }),
  );
  skyDome.position.set(world.size.x / 2, world.size.y / 2, world.size.z / 2);
  skyDome.name = 'sky';
  scene.add(skyDome);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);

  const sky = new THREE.HemisphereLight(0xdff4ff, 0x647686, 2.2);
  scene.add(sky);

  const sun = new THREE.DirectionalLight(0xfff1cf, 2.6);
  sun.position.set(world.size.x * 0.75 + 40, world.size.y + 70, world.size.z * 0.3 - 30);
  sun.target.position.set(world.size.x / 2, world.size.y * 0.65, world.size.z / 2);
  scene.add(sun, sun.target);

  const bounce = new THREE.DirectionalLight(0x9dc9ff, 1.0);
  bounce.position.set(-60, -20, -70);
  scene.add(bounce);

  function setCamera(pose) {
    aimCamera(camera, pose);
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  function render() {
    renderer.render(scene, camera);
  }

  function dispose() {
    renderer.dispose();
  }

  return { renderer, scene, camera, setCamera, render, resize, dispose };
}
