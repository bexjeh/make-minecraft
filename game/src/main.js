// Boot and the one live loop: a seeded world, a first-person player, and the wiring between the
// keyboard, mouse, pointer lock, HUD and the voxel world. F (or the HUD button) flips gravity, which
// turns the player and the whole sky over. ?shot=start|play|end frames a fixed scene instead (play is
// the player's own first-person view from spawn), paints twice and sets window.__shotReady for a
// screenshot. window.__flipfall exposes a tiny handle for tests.
import { AIR, BLOCKS, BUILDABLE, CLOUD, CRYSTAL } from './blocks.js';
import { createHud } from './hud.js';
import { createPlayer } from './player.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';
import { createWorld, DEFAULT_SEED } from './world.js';

const REACH = 6;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : DEFAULT_SEED;

const canvas = document.getElementById('game');
const world = createWorld(seed);
const view = createRenderer(canvas, world);
const hud = createHud();

// Spawn looking out across the home island toward the nearest satellite: sky, a rim and a place to go.
const neighbour = world.satellites[0];
const spawnYaw = Math.atan2(-(neighbour.cx - world.spawn.x), -(neighbour.cz - world.spawn.z));
const player = createPlayer(world, { ...world.spawn, yaw: spawnYaw, pitch: -0.06 });

const held = { number: 1, id: BUILDABLE[0] };
const taken = { count: 0 };
let flipped = false;

function selectBlock(index) {
  const id = BUILDABLE[index];
  if (id === undefined) return;
  held.number = index + 1;
  held.id = id;
  hud.setSelected(held.number, BLOCKS[id].name);
}

/** The solid block under the crosshair, or null. */
function aim() {
  const eye = player.eye();
  const forward = player.forward();
  return world.raycast(eye, forward, REACH);
}

/** Break the aimed block and throw a puff of its colour. A sky crystal goes into the count. */
function mine() {
  const hit = aim();
  if (hit === null) return;
  const id = world.get(hit.x, hit.y, hit.z);
  if (id === AIR || id === CLOUD) return;
  world.set(hit.x, hit.y, hit.z, AIR);
  view.puff(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, BLOCKS[id].top);
  if (id !== CRYSTAL) return;
  const sky = world.skyCrystals.find((c) => !c.taken && c.x === hit.x && c.y === hit.y && c.z === hit.z);
  if (sky === undefined) return;
  sky.taken = true;
  taken.count += 1;
  hud.setCrystals(taken.count, world.skyCrystals.length);
  hud.flash(taken.count === world.skyCrystals.length ? 'All six sky crystals — the isles are yours' : `Sky crystal ${taken.count} / ${world.skyCrystals.length}`);
}

/** Turn gravity over: the player falls up, the camera turns over and the sky goes violet. */
function setGravity(on, say = true) {
  flipped = on;
  player.setGravity(on);
  view.setGravity(on);
  hud.setGravity(on);
  if (say) hud.flash(on ? 'Gravity flipped — you fall up' : 'Gravity back down — feet on the isle');
}

/** Place the held block against the aimed face, never inside the player. */
function place() {
  const hit = aim();
  if (hit === null) return;
  const x = hit.x + hit.nx;
  const y = hit.y + hit.ny;
  const z = hit.z + hit.nz;
  if (!world.inside(x, y, z) || world.get(x, y, z) !== AIR) return;
  if (player.overlapsBlock(x, y, z)) return;
  world.set(x, y, z, held.id);
}

function runShot(name) {
  hud.setShot(true);
  if (name === 'play') {
    hud.setPlaying(true);
    selectBlock(0);
    view.setCamera(player.cameraPose());
  } else {
    view.setCamera(stageShot(name, world));
  }
  let painted = 0;
  function paint() {
    view.render();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  hud.setPlaying(true);
  selectBlock(0);
  hud.setCrystals(0, world.skyCrystals.length);
  hud.onFlip(() => setGravity(!flipped));
  const keys = new Set();
  const input = { forward: 0, right: 0, jump: false };
  let jumpQueued = false;
  const locked = () => document.pointerLockElement === canvas;

  canvas.addEventListener('click', () => {
    if (!locked()) {
      const request = canvas.requestPointerLock();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    }
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('mousedown', (event) => {
    if (!locked()) return;
    event.preventDefault();
    if (event.button === 0) mine();
    else if (event.button === 2) place();
  });

  document.addEventListener('pointerlockchange', () => {
    hud.setLocked(locked());
    if (!locked()) keys.clear();
  });
  document.addEventListener('mousemove', (event) => {
    if (locked()) player.look(event.movementX, event.movementY);
  });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space') {
      event.preventDefault();
      jumpQueued = true;
    }
    if (event.code.startsWith('Digit')) {
      const index = Number.parseInt(event.code.slice(5), 10) - 1;
      if (index >= 0 && index < BUILDABLE.length) selectBlock(index);
    }
    if (event.code === 'KeyF' && !event.repeat) setGravity(!flipped);
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('resize', () => view.resize());

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    input.forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    input.right = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    input.jump = jumpQueued || keys.has('Space');
    jumpQueued = false;
    const result = player.update(dt, input);
    if (result !== null) {
      // Out of the world: the player has already turned gravity back down, so the sky follows.
      if (flipped !== player.state.flipped) setGravity(player.state.flipped, false);
      hud.flash(result === 'fell' ? 'Fell into the sky — back on the isle' : 'The sky let go — gravity back down');
    }

    view.setTarget(locked() ? aim() : null);
    view.setCamera(player.cameraPose());
    view.update(dt);
    view.render();
  }
  requestAnimationFrame(frame);
}

// A tiny handle for the test scripts, and for poking at the world while building the game.
window.__flipfall = {
  get player() {
    return { x: player.state.x, y: player.state.y, z: player.state.z };
  },
  get yaw() {
    return player.state.yaw;
  },
  get pitch() {
    return player.state.pitch;
  },
  get onGround() {
    return player.state.onGround;
  },
  get vy() {
    return player.state.vy;
  },
  get gravity() {
    return flipped ? 'up' : 'down';
  },
  setGravity(on) {
    setGravity(on === true);
  },
  get crystals() {
    return { collected: taken.count, total: world.skyCrystals.length, sites: world.skyCrystals.map((c) => ({ ...c })) };
  },
  get selectedBlock() {
    return BLOCKS[held.id].name;
  },
  blockAt(x, y, z) {
    return BLOCKS[world.get(x, y, z)].name;
  },
  breakBlockAt(x, y, z) {
    const id = world.get(x, y, z);
    if (id === AIR) return null;
    world.set(x, y, z, AIR);
    return BLOCKS[id].name;
  },
  placeBlockAt(x, y, z) {
    if (!world.inside(x, y, z) || world.get(x, y, z) !== AIR) return false;
    world.set(x, y, z, held.id);
    return true;
  },
};

if (shot) runShot(shot);
else runGame();
