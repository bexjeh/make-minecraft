// The floating world of Flipfall Isles: one seeded sky, a few islands hanging over empty air, each
// one a grass cap on a tapering stone underside, with trees on top, crystal ore buried in the rock
// and loose cloud banks drifting between the islands. Generation reads nothing but the seed and a
// value-noise hash, so the same seed always builds the same sky.
import { createRandom } from './random.js';
import { AIR, BLOCKS, CLOUD, CRYSTAL, DIRT, GRASS, LEAVES, STONE, WOOD } from './blocks.js';

/** The seed used when the page names none. */
export const DEFAULT_SEED = 7;

/** The block volume the islands live in; every island floats with empty air beneath it. */
export const SIZE = { x: 96, y: 80, z: 96 };

/** The bottom of the floating world: nothing is placed below this, so the islands hang in open sky. */
const SKY_FLOOR = 6;

/** A 2D hash of a lattice point, in [0, 1); the one source of shape the islands are carved from. */
function hash2(seed, x, z) {
  let h = seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0, 1) over the seed's hash lattice. */
function createNoise(seed) {
  const s = seed >>> 0;
  return function noise(x, z) {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const xf = x - xi;
    const zf = z - zi;
    const u = xf * xf * (3 - 2 * xf);
    const v = zf * zf * (3 - 2 * zf);
    const a = hash2(s, xi, zi);
    const b = hash2(s, xi + 1, zi);
    const c = hash2(s, xi, zi + 1);
    const d = hash2(s, xi + 1, zi + 1);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  };
}

/** Build the world for `seed`: the block volume, the island records and the spawn point. */
export function createWorld(seed = DEFAULT_SEED) {
  const { x: W, y: H, z: D } = SIZE;
  const cells = new Uint8Array(W * H * D);
  const random = createRandom(seed);
  const noise = createNoise(seed);

  const index = (x, y, z) => (y * D + z) * W + x;
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z < D;

  /** The block at a cell, AIR outside the volume. */
  const get = (x, y, z) => (inside(x, y, z) ? cells[index(x, y, z)] : AIR);
  /** Write a block; cells outside the volume are ignored. */
  const set = (x, y, z, id) => {
    if (inside(x, y, z)) cells[index(x, y, z)] = id;
  };
  /** Whether a cell is a solid block the player could later stand on (clouds are not). */
  const solidAt = (x, y, z) => {
    const id = get(x, y, z);
    return id !== AIR && id !== CLOUD;
  };

  const islands = [];
  const crystals = [];

  /** The surface height of a column: rolling noise, calmed toward the island's rim. */
  function surfaceAt(x, z, topY, edge) {
    const big = (noise(x * 0.105, z * 0.105) - 0.5) * 9;
    const small = (noise(x * 0.31 + 11.3, z * 0.31 - 6.7) - 0.5) * 2.6;
    return topY + Math.round((big + small) * (0.4 + 0.6 * edge));
  }

  /** Carve one island: a grass cap, two or three layers of soil and a cone of stone underneath. */
  function carveIsland(cx, cz, radius, topY, depth) {
    const columns = [];
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const x = cx + dx;
        const z = cz + dz;
        const dist = Math.hypot(dx, dz);
        if (dist >= radius || !inside(x, 0, z)) continue;
        const edge = 1 - dist / radius;
        const surf = surfaceAt(x, z, topY, edge);
        const thick = Math.max(
          1,
          Math.round(1 + depth * Math.pow(edge, 0.85) * (0.72 + 0.4 * noise(x * 0.21, z * 0.21))),
        );
        for (let d = 0; d < thick; d += 1) {
          const y = surf - d;
          if (y < SKY_FLOOR || y >= H) continue;
          const id = d === 0 ? GRASS : d <= 2 ? DIRT : STONE;
          set(x, y, z, id);
        }
        columns.push({ x, z, surf, thick, edge });
      }
    }
    return { cx, cz, radius, topY, depth, columns };
  }

  /** Plant a tree on a grass column: a wood trunk with a leaf cap. The crown is two blocks thick
   *  for its lower rows and one at the very top, with the corners of the square trimmed off. */
  function plantTree(x, z, baseY) {
    const trunk = 4 + Math.floor(random() * 3);
    for (let i = 1; i <= trunk; i += 1) set(x, baseY + i, z, WOOD);
    const crown = baseY + trunk;
    for (let dy = -1; dy <= 2; dy += 1) {
      const r = dy <= 1 ? 2 : 1;
      for (let dx = -r; dx <= r; dx += 1) {
        for (let dz = -r; dz <= r; dz += 1) {
          const corner = Math.abs(dx) === r && Math.abs(dz) === r;
          if (corner && (dy >= 0 || r === 1)) continue;
          if (get(x + dx, crown + dy, z + dz) === AIR) set(x + dx, crown + dy, z + dz, LEAVES);
        }
      }
    }
  }

  /** Bury a small crystal cluster in the stone of an island, near its underside where it can be seen. */
  function buryCrystals(island, veins) {
    for (let vein = 0; vein < veins; vein += 1) {
      const col = island.columns[Math.floor(random() * island.columns.length)];
      if (col === undefined || col.thick < 4) continue;
      const y = col.surf - Math.round(col.thick * (0.45 + random() * 0.3));
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            if (Math.abs(dx) + Math.abs(dz) === 2 && random() < 0.5) continue;
            if (get(col.x + dx, y + dy, col.z + dz) === STONE) {
              set(col.x + dx, y + dy, col.z + dz, CRYSTAL);
              crystals.push([col.x + dx, y + dy, col.z + dz]);
            }
          }
        }
      }
    }
  }

  /** A cloud bank: one or two ragged layers of cloud blocks, floating clear of every island. */
  function makeCloud(cx, cz, cy, rx, rz) {
    for (let dz = -Math.ceil(rz); dz <= Math.ceil(rz); dz += 1) {
      for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx += 1) {
        const d = (dx * dx) / (rx * rx) + (dz * dz) / (rz * rz);
        if (d > 1) continue;
        const edge = 1 - d;
        if (noise((cx + dx) * 0.55, (cz + dz) * 0.55) > 0.28 + 0.22 * edge) continue;
        if (get(cx + dx, cy, cz + dz) !== AIR) continue;
        set(cx + dx, cy, cz + dz, CLOUD);
        if (noise((cx + dx) * 0.4 + 9, (cz + dz) * 0.4 - 4) > 0.55 && get(cx + dx, cy + 1, cz + dz) === AIR) {
          set(cx + dx, cy + 1, cz + dz, CLOUD);
        }
      }
    }
  }

  // The home island, the one the player will start on: broad, deep, and the tallest thing in the sky.
  const homeRadius = 17 + Math.floor(random() * 3);
  const homeTop = 40 + Math.floor(random() * 4);
  const home = carveIsland(48, 48, homeRadius, homeTop, 14);
  islands.push(home);

  // High isles hanging over the home crown: close enough that flipping gravity at spawn carries the
  // player up onto their undersides, high enough that the home island still reads from below.
  const highA = carveIsland(52, 45, 7, 58, 5);
  const highB = carveIsland(40, 54, 5, 62, 4);
  islands.push(highA, highB);

  // Smaller islands around it, each at its own height: the places to build out toward later.
  const satIsles = [];
  const satellites = 4;
  for (let i = 0; i < satellites; i += 1) {
    const angle = (i / satellites) * Math.PI * 2 + random() * 0.7 + 0.4;
    const dist = 27 + random() * 12;
    const radius = 5 + Math.floor(random() * 4);
    const topY = 28 + Math.floor(random() * 20);
    const cx = Math.round(48 + Math.cos(angle) * dist);
    const cz = Math.round(48 + Math.sin(angle) * dist);
    const island = carveIsland(cx, cz, radius, topY, 6 + Math.floor(random() * 6));
    satIsles.push(island);
    islands.push(island);
  }

  // Trees: a small grove on the home island, a stray one or two on the larger satellites.
  for (const island of islands) {
    const wanted = island === home ? 6 : island.radius >= 7 ? 2 : 0;
    let planted = 0;
    for (let attempt = 0; attempt < 120 && planted < wanted; attempt += 1) {
      const col = island.columns[Math.floor(random() * island.columns.length)];
      if (col === undefined || col.edge < 0.45) continue;
      if (Math.hypot(col.x - 48, col.z - 48) < 11) continue;
      if (get(col.x, col.surf, col.z) !== GRASS) continue;
      if (island.columns.some((other) => other !== col && get(other.x, other.surf, other.z) === WOOD)) continue;
      plantTree(col.x, col.z, col.surf);
      planted += 1;
    }
  }

  // Crystal ore under the islands: the thing worth descending for once gravity flips.
  buryCrystals(home, 8);
  for (const island of islands) if (island !== home) buryCrystals(island, 2);

  // Clouds: banks ringing the islands' level, and two low banks under everything for the from-below view.
  const cloudCount = 7;
  for (let i = 0; i < cloudCount; i += 1) {
    const angle = (i / cloudCount) * Math.PI * 2 + random();
    const dist = 33 + random() * 20;
    makeCloud(
      Math.round(48 + Math.cos(angle) * dist),
      Math.round(48 + Math.sin(angle) * dist),
      55 + Math.floor(random() * 8),
      4 + random() * 3,
      3 + random() * 2,
    );
  }
  makeCloud(30, 24, 22, 7, 4);
  makeCloud(70, 68, 17, 6, 3);

  // Somewhere on the home island's crown to stand.
  let spawnY = homeTop;
  while (spawnY > 0 && get(48, spawnY, 48) === AIR) spawnY -= 1;
  const spawn = { x: 48.5, y: spawnY + 1, z: 48.5 };

  // Sky crystals: three standing on island crowns and three hanging from the undersides of the high
  // isles, so the twist has something glowing to collect on both faces of the sky.
  const skyCrystals = [];

  function placeSkyCrystal(island, side) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const col = island.columns[Math.floor(random() * island.columns.length)];
      if (col === undefined || col.edge < 0.25) continue;
      if (Math.hypot(col.x + 0.5 - spawn.x, col.z + 0.5 - spawn.z) < 7) continue;
      if (side === 'top') {
        if (get(col.x, col.surf, col.z) !== GRASS) continue;
        if (get(col.x, col.surf + 1, col.z) !== AIR) continue;
        set(col.x, col.surf + 1, col.z, CRYSTAL);
        skyCrystals.push({ x: col.x, y: col.surf + 1, z: col.z, side });
        return true;
      }
      let y = col.surf;
      while (y > 0 && solidAt(col.x, y, col.z)) y -= 1;
      if (y < 1 || get(col.x, y, col.z) !== AIR) continue;
      set(col.x, y, col.z, CRYSTAL);
      skyCrystals.push({ x: col.x, y, z: col.z, side });
      return true;
    }
    return false;
  }

  placeSkyCrystal(home, 'top');
  placeSkyCrystal(satIsles[0], 'top');
  placeSkyCrystal(satIsles[1], 'top');
  placeSkyCrystal(highA, 'under');
  placeSkyCrystal(highA, 'under');
  placeSkyCrystal(highB, 'under');

  /**
   * Cast from `origin` along `direction` up to `maxDistance` blocks and return the first solid block
   * hit with the face it was entered through, or null. A voxel DDA, so it never misses a block.
   */
  function raycast(origin, direction, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const deltaX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
    const deltaY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
    const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);
    let maxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
    let maxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
    let maxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let travelled = 0;
    while (travelled <= maxDistance) {
      if (solidAt(x, y, z)) return { x, y, z, nx, ny, nz };
      if (maxX <= maxY && maxX <= maxZ) {
        x += stepX;
        travelled = maxX;
        maxX += deltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (maxY <= maxZ) {
        y += stepY;
        travelled = maxY;
        maxY += deltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        travelled = maxZ;
        maxZ += deltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    }
    return null;
  }

  return {
    seed,
    size: { ...SIZE },
    cells,
    get,
    set,
    solidAt,
    inside,
    raycast,
    islands,
    satellites: satIsles,
    crystals,
    skyCrystals,
    spawn,
  };
}

/** The name of a block id, for debugging and later HUD work. */
export function blockName(id) {
  return BLOCKS[id]?.name ?? 'air';
}
