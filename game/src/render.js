// Drawing the floating world with three.js: the block faces are meshed once (one geometry for the
// solid blocks, one for the translucent clouds, back faces culled), lit by a warm sun over a cool
// sky, and painted with a sky colour and matching fog so the islands sit in open air.
import * as THREE from 'three';
import { AIR, BLOCKS, CLOUD, isOpaque } from './blocks.js';

/** The sky above the islands; fog fades the far clouds into it. */
export const SKY_COLOR = 0x9ed7f2;

/** The sky once gravity flips: a hot violet dusk, so the turn is unmistakable from the first frame. */
export const SKY_FLIPPED = 0xcf93d8;

const SKY_TINTS = {
  down: { fog: SKY_COLOR, zenith: 0x3d95d6, horizon: 0xd6efff, sun: 0xfff1cf, hemiSky: 0xdff4ff, hemiGround: 0x647686 },
  up: { fog: SKY_FLIPPED, zenith: 0x4b1d78, horizon: 0xffb8e6, sun: 0xffd8f4, hemiSky: 0x7a5aa8, hemiGround: 0xffd9f5 },
};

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

/** Fit the camera to a pose `{ position, target, fov, up }` in world units. The pose's up vector
 *  turns the camera over when gravity flips, so the sky is below and the islands hang overhead. */
function aimCamera(camera, pose) {
  const [px, py, pz] = pose.position;
  const [tx, ty, tz] = pose.target;
  camera.fov = pose.fov ?? 50;
  camera.position.set(px, py, pz);
  const [ux, uy, uz] = pose.up ?? [0, 1, 0];
  camera.up.set(ux, uy, uz);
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
  let islands = buildWorldGeometry(world);
  scene.add(islands);

  /** Re-mesh the world after blocks are mined or placed, so an edit is on screen the next frame. */
  function refresh() {
    scene.remove(islands);
    islands.traverse((child) => {
      if (child.geometry !== undefined) child.geometry.dispose();
    });
    islands = buildWorldGeometry(world);
    scene.add(islands);
  }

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

  // The outline around the block under the crosshair, so mining and building are aimed at something.
  const target = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
    new THREE.LineBasicMaterial({ color: 0x11232e, transparent: true, opacity: 0.55 }),
  );
  target.visible = false;
  scene.add(target);

  // One fixed pool of chips for every effect: one Points cloud, pre-allocated, dead slots recycled,
  // never allocated in the loop. Deterministic per run (it is given a seed, not Math.random).
  const PARTICLE_MAX = 240;
  const positions = new Float32Array(PARTICLE_MAX * 3).fill(-9999);
  const colors = new Float32Array(PARTICLE_MAX * 3);
  const baseColors = new Float32Array(PARTICLE_MAX * 3);
  const velocities = new Float32Array(PARTICLE_MAX * 3);
  const lives = new Float32Array(PARTICLE_MAX);
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const particles = new THREE.Points(
    particleGeometry,
    new THREE.PointsMaterial({ size: 0.17, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  particles.frustumCulled = false;
  scene.add(particles);
  let particleCursor = 0;
  let particleSeed = 0x9e3779b9;
  const particleRandom = () => {
    particleSeed = (Math.imul(particleSeed, 1664525) + 1013904223) >>> 0;
    return particleSeed / 4294967296;
  };
  const chipTint = new THREE.Color();

  /** Write one chip into the next free slot of the pool, recycling the oldest if it is full. */
  function chip(x, y, z, hex, spread, lift) {
    chipTint.setHex(hex);
    const p = particleCursor;
    particleCursor = (particleCursor + 1) % PARTICLE_MAX;
    positions[p * 3] = x + (particleRandom() - 0.5) * 0.7;
    positions[p * 3 + 1] = y + (particleRandom() - 0.5) * 0.7;
    positions[p * 3 + 2] = z + (particleRandom() - 0.5) * 0.7;
    velocities[p * 3] = (particleRandom() - 0.5) * spread;
    velocities[p * 3 + 1] = lift + particleRandom() * spread;
    velocities[p * 3 + 2] = (particleRandom() - 0.5) * spread;
    lives[p] = 0.45 + particleRandom() * 0.4;
    const glow = 0.85 + particleRandom() * 0.3;
    baseColors[p * 3] = chipTint.r * glow;
    baseColors[p * 3 + 1] = chipTint.g * glow;
    baseColors[p * 3 + 2] = chipTint.b * glow;
  }

  /** Throw a handful of chips out of the block at (x, y, z), tinted with its colour. */
  function puff(x, y, z, hex) {
    for (let i = 0; i < 14; i += 1) chip(x, y, z, hex, 3.4, 1.4);
    particleGeometry.attributes.position.needsUpdate = true;
  }

  /** A burst in every direction: the flip's ring of air, a crystal's sparkle, a heavy landing. */
  function burst(x, y, z, hex, count, speed = 4.5) {
    for (let i = 0; i < count; i += 1) chip(x, y, z, hex, speed * 2, speed * 0.4);
    particleGeometry.attributes.position.needsUpdate = true;
  }

  // Camera shake: the feel layer sets trauma squared here, and the camera itself is nudged, never
  // the world. The staged shots never set it, so their pictures stay the same.
  let shake = 0;
  let shakePhase = 0;

  /** Set the shake strength, trauma squared, 0..1. */
  function setShake(strength) {
    shake = strength > 0 ? Math.min(1, strength) : 0;
  }

  /** Settle the chips: fly, fall a little, and fade out by their remaining life. */
  function update(dt) {
    shakePhase += dt;
    let live = false;
    for (let p = 0; p < PARTICLE_MAX; p += 1) {
      if (lives[p] <= 0) continue;
      lives[p] -= dt;
      if (lives[p] <= 0) {
        positions[p * 3 + 1] = -9999;
        continue;
      }
      live = true;
      positions[p * 3] += velocities[p * 3] * dt;
      positions[p * 3 + 1] += velocities[p * 3 + 1] * dt;
      positions[p * 3 + 2] += velocities[p * 3 + 2] * dt;
      velocities[p * 3 + 1] -= 11 * dt;
      const fade = Math.min(1, lives[p] * 3.5);
      colors[p * 3] = baseColors[p * 3] * fade;
      colors[p * 3 + 1] = baseColors[p * 3 + 1] * fade;
      colors[p * 3 + 2] = baseColors[p * 3 + 2] * fade;
    }
    if (live) {
      particleGeometry.attributes.position.needsUpdate = true;
      particleGeometry.attributes.color.needsUpdate = true;
    }
  }

  /** Ring the block under the crosshair, or clear the ring. */
  function setTarget(hit) {
    target.visible = hit !== null && hit !== undefined;
    if (target.visible) target.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  }

  /** Place the camera at a pose, shaken by up to 16 screen pixels while trauma rings out. */
  function setCamera(pose) {
    aimCamera(camera, pose);
    if (shake > 0.0005) {
      const pixels = shake * 16;
      const perPixel = ((camera.fov * Math.PI) / 180) / Math.max(1, renderer.domElement.clientHeight || 1);
      camera.rotateX(Math.sin(shakePhase * 61.7) * pixels * perPixel);
      camera.rotateY(Math.cos(shakePhase * 47.3 + 1.2) * pixels * perPixel * 0.8);
      camera.rotateZ(Math.sin(shakePhase * 39.1 + 2.4) * pixels * perPixel * 0.5);
    }
  }

  /** Repaint the sky and move the sun under the islands when gravity turns over. */
  function setGravity(flipped) {
    const tint = flipped ? SKY_TINTS.up : SKY_TINTS.down;
    scene.background.setHex(tint.fog);
    scene.fog.color.setHex(tint.fog);
    skyDome.material.uniforms.zenith.value.setHex(tint.zenith);
    skyDome.material.uniforms.horizon.value.setHex(tint.horizon);
    sun.position.set(world.size.x * 0.75 + 40, flipped ? -60 : world.size.y + 70, world.size.z * 0.3 - 30);
    sun.color.setHex(tint.sun);
    sun.intensity = flipped ? 2.2 : 2.6;
    bounce.position.set(-60, flipped ? 120 : -20, -70);
    sky.color.setHex(tint.hemiSky);
    sky.groundColor.setHex(tint.hemiGround);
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

  return { renderer, scene, camera, setCamera, setGravity, setTarget, setShake, puff, burst, update, render, refresh, resize, dispose };
}
