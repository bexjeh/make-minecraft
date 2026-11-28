// Flipfall Isles' block palette: the handful of block kinds the sky islands are built from.
// Each kind carries the flat colour it is drawn in, the colour of its top face where that differs,
// and whether a block of it lets the block behind it show through (only clouds do).

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const WOOD = 4;
export const LEAVES = 5;
export const CRYSTAL = 6;
export const CLOUD = 7;

// Indexed by block id: BLOCKS[GRASS] is the grass spec, BLOCKS[AIR] the see-through empty cell.
export const BLOCKS = [
  { name: 'air', color: 0x000000, top: 0x000000, seeThrough: true },
  { name: 'grass', color: 0x87663f, top: 0x77c65c, seeThrough: false },
  { name: 'dirt', color: 0x87663f, top: 0x7a5a38, seeThrough: false },
  { name: 'stone', color: 0x96a0ad, top: 0xa8b2be, seeThrough: false },
  { name: 'wood', color: 0x7a5637, top: 0x8d6a46, seeThrough: false },
  { name: 'leaves', color: 0x4c9c5f, top: 0x59ad69, seeThrough: false },
  { name: 'crystal', color: 0x5ce1d0, top: 0x8af4e6, seeThrough: false, glows: true },
  { name: 'cloud', color: 0xf4faff, top: 0xffffff, seeThrough: true },
];

/** The kinds the player can build with later; kept here so the palette is the one list of blocks. */
export const BUILDABLE = [GRASS, DIRT, STONE, WOOD, LEAVES, CRYSTAL];

/** Whether a block hides the face of the block beside it. */
export function isOpaque(id) {
  const block = BLOCKS[id];
  return id !== AIR && block !== undefined && !block.seeThrough;
}
