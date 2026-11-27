// Boot and the one loop: read the seed, build the sky, paint it, and slowly orbit the camera around
// the home island. ?shot=start|play|end frames a fixed pose instead, paints it twice and sets
// window.__shotReady for a screenshot; the live orbit never runs for a shot, so no clock reaches
// the staged picture.
import { createWorld, DEFAULT_SEED } from './world.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : DEFAULT_SEED;

const canvas = document.getElementById('game');
const world = createWorld(seed);
const view = createRenderer(canvas, world);

/** A slow orbit around the home island: the pose the live game idles at. */
function orbitPose(angle) {
  const home = world.islands[0];
  const radius = 88;
  const height = 36 + Math.sin(angle * 0.7) * 5;
  return {
    position: [
      home.cx + Math.cos(angle) * radius,
      home.topY + height,
      home.cz + Math.sin(angle) * radius,
    ],
    target: [home.cx, home.topY - 8, home.cz],
    fov: 45,
  };
}

function runShot(name) {
  view.setCamera(stageShot(name, world));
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
  let angle = 0.85;
  let last = performance.now();
  window.addEventListener('resize', () => view.resize());
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    angle += dt * 0.045;
    view.setCamera(orbitPose(angle));
    view.render();
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
