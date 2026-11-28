// Boot and the one live loop: a seeded world, a first-person player, and the wiring between the
// keyboard, mouse, pointer lock, HUD and the voxel world. F (or the HUD button) flips gravity, which
// turns the player and the whole sky over. ?shot=start|play|end stages a fixed scene instead (start is
// the title over the archipelago, play is the flipped first-person view hung under the home island,
// end is a built cabin on the crown), paints twice and sets window.__shotReady for a screenshot.
// window.__flipfall exposes a tiny handle for tests.
import { AIR, BLOCKS, BUILDABLE, CLOUD, CRYSTAL, DIRT, GRASS, STONE } from './blocks.js';
import { createHud } from './hud.js';
import { createJuice } from './juice.js';
import { createPlayer } from './player.js';
import { createRenderer } from './render.js';
import { createSound } from './sound.js';
import { stageBuild, stagePlay, stageStart } from './shots.js';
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
const sound = createSound();
const juice = createJuice();

// Spawn looking out across the home island toward the nearest satellite: sky, a rim and a place to go.
const neighbour = world.satellites[0];
const spawnYaw = Math.atan2(-(neighbour.cx - world.spawn.x), -(neighbour.cz - world.spawn.z));
const player = createPlayer(world, { ...world.spawn, yaw: spawnYaw, pitch: -0.06 });

const held = { number: 1, id: BUILDABLE[0] };
const taken = { count: 0 };
const session = { started: false, over: null, startedAt: 0 };
// The two entry points the test handle can call; runGame fills them in.
const hook = { start: () => {}, restart: () => {} };
let flipped = false;
// Set whenever a block changes, so the next frame re-meshes the world and the edit is visible.
let stale = false;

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
  stale = true;
  view.puff(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, BLOCKS[id].top);
  juice.addTrauma(0.24);
  juice.hitStop(45);
  sound.mine();
  if (id !== CRYSTAL) return;
  const sky = world.skyCrystals.find((c) => !c.taken && c.x === hit.x && c.y === hit.y && c.z === hit.z);
  if (sky !== undefined) collectCrystal(sky);
}

/** Take a sky crystal: out of the world, into the count, and a chime. Six wins the run. */
function collectCrystal(crystal) {
  if (crystal.taken) return;
  crystal.taken = true;
  world.set(crystal.x, crystal.y, crystal.z, AIR);
  stale = true;
  view.burst(crystal.x + 0.5, crystal.y + 0.5, crystal.z + 0.5, BLOCKS[CRYSTAL].top, 30, 5);
  juice.addTrauma(0.16);
  taken.count += 1;
  hud.setCrystals(taken.count, world.skyCrystals.length);
  hud.flash(`Sky crystal ${taken.count} / ${world.skyCrystals.length}`);
  sound.chime();
  if (taken.count === world.skyCrystals.length) finish('win');
}

/** Turn gravity over: the player falls up, the camera turns over and the sky goes violet. */
function setGravity(on, say = true) {
  flipped = on;
  player.setGravity(on);
  view.setGravity(on);
  hud.setGravity(on);
  if (say) {
    hud.flash(on ? 'Gravity flipped — you fall up' : 'Gravity back down — feet on the isle');
    // A ring of air pushed out around the body, not a puff in the lens: four bursts at arm's length.
    const c = player.center();
    const tint = on ? BLOCKS[CRYSTAL].top : BLOCKS[GRASS].top;
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * Math.PI * 2;
      view.burst(c.x + Math.cos(angle) * 2.2, c.y, c.z + Math.sin(angle) * 2.2, tint, 10, 3.4);
    }
    juice.addTrauma(0.6);
    sound.flip();
  }
}

/** End the run on the win or lose card, with the clock stopped. */
function finish(kind) {
  if (session.over !== null) return;
  session.over = kind;
  const seconds = (performance.now() - session.startedAt) / 1000;
  hud.showEnd(kind, { crystals: taken.count, total: world.skyCrystals.length, seconds });
  const c = player.center();
  view.burst(c.x, c.y, c.z, kind === 'win' ? BLOCKS[CRYSTAL].top : BLOCKS[STONE].color, kind === 'win' ? 40 : 24, 7);
  juice.addTrauma(kind === 'win' ? 0.6 : 0.45);
  if (kind === 'win') sound.win();
  else sound.lose();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

/** Put every crystal back, respawn the body and start the clock again. */
function restart() {
  if (session.over === null) return;
  for (const crystal of world.skyCrystals) {
    crystal.taken = false;
    world.set(crystal.x, crystal.y, crystal.z, CRYSTAL);
  }
  stale = true;
  taken.count = 0;
  hud.setCrystals(0, world.skyCrystals.length);
  setGravity(false, false);
  player.respawn();
  session.over = null;
  session.startedAt = performance.now();
  hud.hideEnd();
  hud.setPlaying(true);
  sound.unlock();
  lockPointer();
}

/** Ask for the pointer, ignoring a browser that refuses it. */
function lockPointer() {
  const request = canvas.requestPointerLock();
  if (request && typeof request.catch === 'function') request.catch(() => {});
}

/** Leave the title card: the clock starts and the pointer locks. */
function start() {
  if (session.started) return;
  session.started = true;
  session.startedAt = performance.now();
  hud.setTitle(false);
  hud.setPlaying(true);
  sound.unlock();
  lockPointer();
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
  stale = true;
  view.burst(x + 0.5, y + 0.5, z + 0.5, BLOCKS[held.id].top, 8, 2.6);
  juice.addTrauma(0.06);
  sound.place();
}

function runShot(name) {
  hud.setShot(true);
  hud.hideEnd();
  hud.setTitle(name === 'start');
  if (name === 'play') {
    // The twist itself: gravity flipped, the body hanging from the home island's underside.
    setGravity(true, false);
    const scene = stagePlay(world);
    player.hangUnder(scene.x, scene.underside, scene.z, scene.yaw, scene.pitch);
    hud.setPlaying(true);
    hud.setCrystals(0, world.skyCrystals.length);
    selectBlock(3);
    view.setCamera(player.cameraPose());
  } else if (name === 'end') {
    hud.setPlaying(true);
    hud.setCrystals(0, world.skyCrystals.length);
    selectBlock(3);
    view.setCamera(stageBuild(world));
    view.refresh();
  } else {
    hud.setPlaying(false);
    view.setCamera(stageStart(world));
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
  hud.setPlaying(false);
  hud.setTitle(true);
  hud.setGravity(false);
  selectBlock(0);
  hud.setCrystals(0, world.skyCrystals.length);
  hud.onFlip(() => setGravity(!flipped));
  hud.onStart(() => start());
  hud.onEndButton(() => restart());
  hook.start = start;
  hook.restart = restart;

  const keys = new Set();
  const input = { forward: 0, right: 0, jump: false };
  let jumpQueued = false;
  const locked = () => document.pointerLockElement === canvas;
  const live = () => session.started && session.over === null;

  /** Feet on the isle: a squash, a dust puff and a thud, harder the longer the fall. */
  function land(speed) {
    const c = player.center();
    const hard = speed > 14;
    juice.squash();
    view.burst(c.x, c.y - 0.8, c.z, BLOCKS[DIRT].top, hard ? 18 : 9, hard ? 4.4 : 3);
    juice.addTrauma(hard ? 0.28 : 0.1);
    if (hard) juice.hitStop(60);
    sound.land(hard);
  }

  /** Pick up any sky crystal the body has walked up to. */
  function collectNearby() {
    const c = player.center();
    for (const crystal of world.skyCrystals) {
      if (crystal.taken) continue;
      const dx = crystal.x + 0.5 - c.x;
      const dy = crystal.y + 0.5 - c.y;
      const dz = crystal.z + 0.5 - c.z;
      if (dx * dx + dy * dy + dz * dz <= 2.25) collectCrystal(crystal);
    }
  }

  canvas.addEventListener('click', () => {
    if (!session.started || !locked()) lockPointer();
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('mousedown', (event) => {
    if (!live() || !locked()) return;
    event.preventDefault();
    if (event.button === 0) mine();
    else if (event.button === 2) place();
  });

  document.addEventListener('pointerlockchange', () => {
    hud.setLocked(locked());
    if (!locked()) keys.clear();
  });
  document.addEventListener('mousemove', (event) => {
    if (live() && locked()) player.look(event.movementX, event.movementY);
  });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyR' && session.over !== null) {
      event.preventDefault();
      restart();
      return;
    }
    if (!live()) return;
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

    // A hit-stop freezes the world's update step for 30 to 80 ms and keeps drawing, so a big hit
    // lands. Routine actions never set one.
    if (live() && !juice.frozen()) {
      input.forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      input.right = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      input.jump = jumpQueued || keys.has('Space');
      jumpQueued = false;
      const falling = player.state.vy;
      const wasOnGround = player.state.onGround;
      collectNearby();
      if (player.update(dt, input) === 'fell') finish('lose');
      else if (!wasOnGround && player.state.onGround && falling < -5) land(-falling);
    } else {
      jumpQueued = false;
    }
    juice.step(dt);
    const squash = juice.squashLeft();
    canvas.style.transform = squash > 0.002
      ? `scale(${(1 + 0.32 * squash).toFixed(3)}, ${(1 - 0.28 * squash).toFixed(3)})`
      : '';
    view.setShake(juice.shake());

    if (stale) {
      stale = false;
      view.refresh();
    }
    view.setTarget(live() && locked() ? aim() : null);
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
  get shake() {
    return juice.shake();
  },
  get squash() {
    return juice.squashLeft();
  },

  get status() {
    if (!session.started) return 'title';
    return session.over ?? 'playing';
  },
  get time() {
    return session.started ? (performance.now() - session.startedAt) / 1000 : 0;
  },
  get center() {
    return player.center();
  },
  teleport(x, y, z) {
    player.teleport(x, y, z);
  },
  start() {
    hook.start();
  },
  restart() {
    hook.restart();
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
