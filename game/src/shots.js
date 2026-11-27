// The fixed camera poses behind ?shot=start|play|end: each one frames the same seeded sky (so the
// same seed always gives the same picture) from a different place, with no clock and no random.
export const SHOT_NAMES = ['start', 'play', 'end'];

/** The camera pose for a shot, or for `start` when the name is not a shot. */
export function stageShot(name, world) {
  const home = world.islands[0];
  const { cx, cz, topY } = home;
  const pose = (px, py, pz, tx, ty, tz, fov) => ({
    position: [px, py, pz],
    target: [tx, ty, tz],
    fov,
  });

  if (name === 'play') {
    return pose(cx + 36, topY + 24, cz + 40, cx - 1, topY - 5, cz - 1, 50);
  }
  if (name === 'end') {
    return pose(cx - 34, topY - 32, cz + 70, cx, topY - 9, cz, 48);
  }
  return pose(cx + 48, topY + 30, cz + 54, cx, topY - 7, cz, 45);
}
