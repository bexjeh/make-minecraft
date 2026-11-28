// The fixed scenic camera poses behind ?shot=start and ?shot=end: each one frames the same seeded
// sky (so the same seed always gives the same picture) with no clock and no random. The play shot is
// not here: it is the player's own first-person view from spawn.
export const SHOT_NAMES = ['start', 'play', 'end'];

/** The scenic camera pose for a shot, or for `start` when the name is not a scenic shot. */
export function stageShot(name, world) {
  const home = world.islands[0];
  const { cx, cz, topY } = home;
  const pose = (px, py, pz, tx, ty, tz, fov) => ({
    position: [px, py, pz],
    target: [tx, ty, tz],
    fov,
  });

  if (name === 'end') {
    return pose(cx - 34, topY - 32, cz + 70, cx, topY - 9, cz, 48);
  }
  return pose(cx + 48, topY + 30, cz + 54, cx, topY - 7, cz, 45);
}
