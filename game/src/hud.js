// The on-screen layer of Flipfall Isles: the crosshair, the block the player is holding, a short
// controls reminder and the one-line message the game flashes (a fall, a block placed out of reach).
// It only touches the little HUD markup index.html already holds; it never draws the world.
export function createHud() {
  const label = document.getElementById('block-label');
  const message = document.getElementById('message');
  let timer = 0;

  const titled = (name) => name.charAt(0).toUpperCase() + name.slice(1);

  return {
    /** Name the block number `number` (1-based) in the held-block pill. */
    setSelected(number, name) {
      if (label !== null) label.textContent = `${number} · ${titled(name)}`;
    },
    /** Show the HUD during play. */
    setPlaying(on) {
      document.body.classList.toggle('playing', on);
    },
    /** Hide the click-to-look veil once the pointer is locked. */
    setLocked(on) {
      document.body.classList.toggle('locked', on);
    },
    /** Screenshot scenes keep the veil out of the picture. */
    setShot(on) {
      document.body.classList.toggle('shot', on);
    },
    /** Show one line for a moment. */
    flash(text) {
      if (message === null) return;
      message.textContent = text;
      message.classList.add('on');
      clearTimeout(timer);
      timer = setTimeout(() => message.classList.remove('on'), 2200);
    },
  };
}
