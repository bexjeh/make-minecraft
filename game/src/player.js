// The first-person player of Flipfall Isles: WASD walks over the blocks, the mouse looks around,
// Space jumps and simple gravity pulls the body down, with an axis-by-axis AABB test against the
// solid blocks. Flipping gravity turns the pull upward: the body rises, sticks to the underside of
// a block, walks along it upside down and jumps down away from it. The camera sits at eye height
// and its up vector follows gravity, so the whole world reads inverted; the renderer only follows
// the pose this gives it.
const HALF = 0.3;
const HEIGHT = 1.78;
const EYE = 1.62;
const SPEED = 5.4;
const GROUND_CONTROL = 18;
const AIR_CONTROL = 5.5;
const GRAVITY = 26;
const JUMP = 8.4;
const TERMINAL = 38;
const EPS = 1e-4;

/** The AABB overlap of a body at (x, y, z) with the block at (bx, by, bz). */
function boxHitsBlock(x, y, z, bx, by, bz) {
  return x + HALF > bx && x - HALF < bx + 1 && y + HEIGHT > by && y < by + 1 && z + HALF > bz && z - HALF < bz + 1;
}

export function createPlayer(world, spawn) {
  const home = {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw: spawn.yaw ?? 0,
    pitch: spawn.pitch ?? 0,
  };
  const state = {
    x: home.x,
    y: home.y,
    z: home.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: home.yaw,
    pitch: home.pitch,
    onGround: false,
    flipped: false,
  };

  /** The direction gravity pulls the body, as a sign on y: -1 down, +1 up. */
  const pull = () => (state.flipped ? 1 : -1);

  /** Whether the body at (x, y, z) overlaps any solid block. */
  function collides(x, y, z) {
    const x0 = Math.floor(x - HALF + EPS);
    const x1 = Math.floor(x + HALF - EPS);
    const y0 = Math.floor(y + EPS);
    const y1 = Math.floor(y + HEIGHT - EPS);
    const z0 = Math.floor(z - HALF + EPS);
    const z1 = Math.floor(z + HALF - EPS);
    for (let by = y0; by <= y1; by += 1) {
      for (let bz = z0; bz <= z1; bz += 1) {
        for (let bx = x0; bx <= x1; bx += 1) {
          if (world.solidAt(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /** Move one axis and stop at the first block: the collision answer for that axis. A blocked walk
   *  over a one-block ledge steps up onto it instead of stopping dead against it; with gravity
   *  flipped the same step goes down, onto the ledge below the feet. */
  function slide(axis, amount) {
    if (amount === 0) return false;
    state[axis] += amount;
    if (!collides(state.x, state.y, state.z)) return false;
    state[axis] -= amount;
    if (axis !== 'y' && state.onGround) {
      state[axis] += amount;
      state.y -= 1.02 * pull();
      if (!collides(state.x, state.y, state.z)) return false;
      state.y += 1.02 * pull();
      state[axis] -= amount;
    }
    if (axis === 'y') {
      if (amount * pull() > 0) state.onGround = true;
      state.vy = 0;
    } else {
      state[axis === 'x' ? 'vx' : 'vz'] = 0;
    }
    return true;
  }

  /** Put the body back at spawn, upright and still. */
  function respawn(yaw = home.yaw, pitch = home.pitch) {
    state.x = home.x;
    state.y = home.y;
    state.z = home.z;
    state.vx = 0;
    state.vy = 0;
    state.vz = 0;
    state.yaw = yaw;
    state.pitch = pitch;
    state.onGround = false;
  }

  /** Turn by a mouse delta, in pixels. */
  function look(dx, dy) {
    state.yaw -= dx * 0.0022;
    state.pitch = Math.max(-1.5, Math.min(1.5, state.pitch - dy * 0.0022));
  }

  /** The unit vector the player is looking along: on the screen's up, which is the world's down
   *  once gravity is flipped. */
  function forward() {
    const cos = Math.cos(state.pitch);
    const lift = -pull();
    return {
      x: -Math.sin(state.yaw) * cos,
      y: Math.sin(state.pitch) * lift,
      z: -Math.cos(state.yaw) * cos,
    };
  }

  /** The eye in the world: near the head, which hangs at the bottom of the body once flipped. */
  function eye() {
    return { x: state.x, y: state.y + (state.flipped ? HEIGHT - EYE : EYE), z: state.z };
  }

  /** The first-person camera pose, up vector included so the world turns over with gravity. */
  function cameraPose() {
    const e = eye();
    const f = forward();
    return {
      position: [e.x, e.y, e.z],
      target: [e.x + f.x, e.y + f.y, e.z + f.z],
      fov: 72,
      up: [0, state.flipped ? -1 : 1, 0],
    };
  }

  /** Whether a block's cell overlaps the body (used to keep placed blocks out of the player). */
  function overlapsBlock(bx, by, bz) {
    return boxHitsBlock(state.x, state.y, state.z, bx, by, bz);
  }

  /** The middle of the body: what the game measures crystal pickups against. */
  function center() {
    return { x: state.x, y: state.y + HEIGHT / 2, z: state.z };
  }

  /** Put the body at a point, still and airborne (the test handle uses this). */
  function teleport(x, y, z) {
    state.x = x;
    state.y = y;
    state.z = z;
    state.vx = 0;
    state.vy = 0;
    state.vz = 0;
    state.onGround = false;
  }

  /** Hang the body from a block's bottom face at `underside`, stuck to it and still: the screenshot
   *  scenes use this to stand the player on an island's underside without simulating the rise. */
  function hangUnder(x, underside, z, yaw, pitch) {
    teleport(x, underside - HEIGHT, z);
    state.yaw = yaw;
    state.pitch = pitch;
    state.onGround = true;
  }

  /**
   * Advance one frame: steer the horizontal velocity toward the wish direction, jump when the feet
   * are down, fall, then slide along each axis. Returns 'fell' when the body drops out of the world.
   */
  function update(dt, input) {
    const rawX = -Math.sin(state.yaw) * input.forward + Math.cos(state.yaw) * input.right;
    const rawZ = -Math.cos(state.yaw) * input.forward - Math.sin(state.yaw) * input.right;
    const magnitude = Math.hypot(rawX, rawZ);
    const wishX = magnitude > 0 ? (rawX / magnitude) * SPEED : 0;
    const wishZ = magnitude > 0 ? (rawZ / magnitude) * SPEED : 0;
    const control = 1 - Math.exp(-(state.onGround ? GROUND_CONTROL : AIR_CONTROL) * dt);
    state.vx += (wishX - state.vx) * control;
    state.vz += (wishZ - state.vz) * control;

    if (input.jump && state.onGround) {
      state.vy = -pull() * JUMP;
      state.onGround = false;
    }
    state.vy = state.flipped
      ? Math.min(state.vy + GRAVITY * dt, TERMINAL)
      : Math.max(state.vy - GRAVITY * dt, -TERMINAL);

    slide('x', state.vx * dt);
    slide('z', state.vz * dt);
    state.onGround = false;
    slide('y', state.vy * dt);

    // Out of the sky either way — risen past the top while flipped, or dropped below the islands:
    // the run is lost, and the game stops updating the body until it restarts.
    if (state.y < -12 || (state.flipped && state.y > world.size.y + 2)) return 'fell';
    return null;
  }

  /** Flip the pull of gravity, or set it: true falls up, false falls down. */
  function setGravity(flipped) {
    if (state.flipped === flipped) return;
    state.flipped = flipped;
    state.onGround = false;
  }

  return {
    state,
    home,
    update,
    look,
    forward,
    eye,
    cameraPose,
    overlapsBlock,
    center,
    teleport,
    hangUnder,
    respawn,
    setGravity,
  };
}
