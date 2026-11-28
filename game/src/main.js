// Boot and the one live loop: a seeded world, a first-person player, and the wiring between the
// keyboard, mouse, pointer lock, HUD and the voxel world. ?shot=start|play|end frames a fixed scene
// instead (play is the player's own first-person view from spawn), paints twice and sets
// window.__shotReady for a screenshot. window.__flipfall exposes a tiny handle for tests.
import { AIR, BLOCKS, BUILDABLE, CLOUD } from './blocks.js';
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
const neighbour = world.islands[1];
const spawnYaw = Math.atan2(-(neighbour.cx - world.spawn.x), -(neighbour.cz - world.spawn.z));
const player = createPlayer(world, { ...world.spawn, yaw: spawnYaw, pitch: -0.06 });

const held = { number: 1, id: BUILDABLE[0] };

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

/** Break the aimed block and throw a puff of its colour. */
function mine() {
  const hit = aim();
  if (hit === null) return;
  const id = world.get(hit.x, hit.y, hit.z);
  if (id === AIR || id === CLOUD) return;
  world.set(hit.x, hit.y, hit.z, AIR);
  view.puff(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, BLOCKS[id].top);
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
    if (player.update(dt, input) === 'fell') hud.flash('Fell into the sky — back on the isle');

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
