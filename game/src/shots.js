// The fixed scenes behind ?shot=start|play|end, each one built from the same seeded sky with no clock
// and no random, so a seed always gives the same picture. `start` is the title card over a high
// scenic view of the archipelago, `play` hangs the player under the home island's stone cone with
// gravity flipped and the violet sky below, and `end` raises a small built cabin and pier on the
// home crown for the camera to frame.
import { AIR, LEAVES, STONE, WOOD } from './blocks.js';

export const SHOT_NAMES = ['start', 'play', 'end'];

const pose = (position, target, fov) => ({ position, target, fov });

/** The lowest solid cell of a column: the block whose bottom face hangs over open air. */
function undersideOf(world, x, z) {
  let y = world.size.y - 1;
  while (y >= 0 && !world.solidAt(x, y, z)) y -= 1;
  while (y >= 0 && world.solidAt(x, y, z)) y -= 1;
  return y + 1;
}

/** The highest solid cell of a column at or below `from` (so the high isles overhead are ignored). */
function surfaceOf(world, x, z, from) {
  let y = from;
  while (y >= 0 && !world.solidAt(x, y, z)) y -= 1;
  return y;
}

/** The direction from the home island toward its nearest satellite, as a unit vector. */
function outward(world) {
  const home = world.islands[0];
  const sat = world.satellites[0];
  const length = Math.hypot(sat.cx - home.cx, sat.cz - home.cz) || 1;
  return { x: (sat.cx - home.cx) / length, z: (sat.cz - home.cz) / length };
}

/** The title card's background: the archipelago from above and to the side, home island in front. */
export function stageStart(world) {
  const home = world.islands[0];
  const { cx, cz, topY, radius } = home;
  const out = outward(world);
  const eyeX = cx + out.x * (radius + 26) + out.z * 14;
  const eyeZ = cz + out.z * (radius + 26) - out.x * 14;
  return pose([eyeX, topY + 18, eyeZ], [cx + out.x * 8, topY + 13, cz + out.z * 8], 54);
}

/**
 * Where the flipped-gravity player hangs: a column near the home island's rim, far enough in that
 * the stone cone is overhead and the open sky runs out below it. Returns the spot, the underside it
 * hangs from and the gaze, looking out along the rim where the rock and the violet sky meet.
 */
export function stagePlay(world) {
  const home = world.islands[0];
  const out = outward(world);
  const targetX = home.cx + out.x * home.radius * 0.55;
  const targetZ = home.cz + out.z * home.radius * 0.55;
  let best = null;
  for (const col of home.columns) {
    if (col.edge < 0.28 || col.edge > 0.7) continue;
    const underside = undersideOf(world, col.x, col.z);
    if (underside < 16) continue;
    const distance = Math.hypot(col.x + 0.5 - targetX, col.z + 0.5 - targetZ);
    if (best === null || distance < best.distance) best = { col, underside, distance };
  }
  // The gaze runs out along the rim: the stone cone overhead on one side of the frame, the dusk sky
  // and the far islands on the other.
  const lookX = out.x * 0.6 - out.z * 0.8;
  const lookZ = out.z * 0.6 + out.x * 0.8;
  return {
    x: best.col.x + 0.5,
    z: best.col.z + 0.5,
    underside: best.underside,
    yaw: Math.atan2(-lookX, -lookZ),
    pitch: -0.22,
  };
}

/**
 * The build shot's scene: a stone-plinth cabin and a plank pier on the home crown. Everything is
 * placed from the seed alone, so the same seed raises the same building.
 */
export function stageBuild(world) {
  const home = world.islands[0];
  const out = outward(world);
  const side = { x: -out.z, z: out.x };
  const centerX = Math.round(home.cx + out.x * 11);
  const centerZ = Math.round(home.cz + out.z * 11);
  const cells = (radius) => {
    const list = [];
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) list.push({ x: centerX + dx, z: centerZ + dz });
    }
    return list;
  };
  const put = (x, y, z, id) => {
    if (world.get(x, y, z) === AIR) world.set(x, y, z, id);
  };

  // The plinth: one level deck at the highest crown cell, every column filled up to it.
  const crown = home.topY + 6;
  let deckY = 0;
  for (const cell of cells(3)) deckY = Math.max(deckY, surfaceOf(world, cell.x, cell.z, crown));
  deckY += 1;
  for (const cell of cells(3)) {
    const ground = surfaceOf(world, cell.x, cell.z, crown);
    if (ground < crown - 12) continue; // past the rim: the deck spans the drop instead of filling it
    for (let y = ground + 1; y <= deckY; y += 1) put(cell.x, y, cell.z, STONE);
  }

  // The cabin: a five-by-five wood wall two blocks tall, a door on the outward face, a leaf roof.
  const door = { x: centerX + Math.round(out.x * 2), z: centerZ + Math.round(out.z * 2) };
  for (let dz = -2; dz <= 2; dz += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const x = centerX + dx;
      const z = centerZ + dz;
      if (Math.abs(dx) === 2 || Math.abs(dz) === 2) {
        if (x === door.x && z === door.z) continue;
        put(x, deckY + 1, z, WOOD);
        put(x, deckY + 2, z, WOOD);
        put(x, deckY + 3, z, WOOD);
      }
      put(x, deckY + 4, z, LEAVES);
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) put(x, deckY + 5, z, LEAVES);
    }
  }

  // The pier: a plank walk from the door out along the crown, ending over the drop.
  for (let step = 3; step <= 9; step += 1) {
    const x = centerX + Math.round(out.x * step);
    const z = centerZ + Math.round(out.z * step);
    put(x, deckY, z, WOOD);
  }

  // The camera: out past the door, above the crown, the cabin on the left third of the frame.
  const eyeX = centerX + out.x * 12 + side.x * 8;
  const eyeZ = centerZ + out.z * 12 + side.z * 8;
  return pose([eyeX, deckY + 7, eyeZ], [centerX - side.x * 2, deckY + 2, centerZ - side.z * 2], 58);
}
