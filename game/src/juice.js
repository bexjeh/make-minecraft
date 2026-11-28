// The game's feel layer, live play only: how hard the camera is shaken after a hit, how long the
// world holds still on a big one, and how far the view squashes when the player lands. Trauma runs
// 0..1 and the shake is trauma squared, so a small hit wobbles and a big one rings; it drains on a
// fixed step and never above 1. Nothing here touches the ?shot= scenes: they never add trauma, so a
// staged screenshot stays the same bytes.
const STEP = 1 / 60;
const TRAUMA_PER_STEP = STEP * 1.5;
const SQUASH_SECONDS = 0.2;

export function createJuice() {
  let trauma = 0;
  let hitStop = 0;
  let squash = 0;
  let carry = 0;

  return {
    /** Add to the camera's trauma, 0..1, capped. A mine is a knock, a flip a shove. */
    addTrauma(amount) {
      trauma = Math.min(1, trauma + amount);
    },
    /** Hold the world still for `ms` (30 to 80): a big hit only, never a routine action. */
    hitStop(ms) {
      hitStop = Math.max(hitStop, ms / 1000);
    },
    /** A landing squash, easing back to normal in about 200ms. */
    squash() {
      squash = 1;
    },
    /** Whether the update step should be skipped this frame while a hit-stop runs. */
    frozen() {
      return hitStop > 0;
    },
    /** The shake strength the renderer reads: trauma squared, 0..1. */
    shake() {
      return trauma * trauma;
    },
    /** How much of the landing squash is left, 1 down to 0. */
    squashLeft() {
      return squash;
    },
    /** Advance the feel on fixed 1/60 steps, carrying the leftover into the next frame. */
    step(dt) {
      hitStop = Math.max(0, hitStop - dt);
      carry += dt;
      while (carry >= STEP) {
        carry -= STEP;
        trauma = Math.max(0, trauma - TRAUMA_PER_STEP);
        squash = Math.max(0, squash - STEP / SQUASH_SECONDS);
      }
    },
  };
}
