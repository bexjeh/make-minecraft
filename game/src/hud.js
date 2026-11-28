// The on-screen layer of Flipfall Isles: the crosshair, the block the player is holding, the
// gravity readout with its flip button, the sky-crystal count, a short controls reminder, the
// title card, the win and lose cards and the one-line message the game flashes. It only touches the
// little markup index.html already holds; it never draws the world.
export function createHud() {
  const label = document.getElementById('block-label');
  const message = document.getElementById('message');
  const gravity = document.getElementById('gravity-status');
  const gravityButton = document.getElementById('gravity-toggle');
  const crystals = document.getElementById('crystal-count');
  const title = document.getElementById('title');
  const end = document.getElementById('end');
  const endTitle = document.getElementById('end-title');
  const endDetail = document.getElementById('end-detail');
  const endButton = document.getElementById('end-button');
  let timer = 0;

  const capitalize = (name) => name.charAt(0).toUpperCase() + name.slice(1);
  // Seconds as m:ss for the end card; the run's clock never shows a negative time.
  const clock = (seconds) => {
    const whole = Math.max(0, Math.floor(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  };

  return {
    /** Name the block number `number` (1-based) in the held-block pill. */
    setSelected(number, name) {
      if (label !== null) label.textContent = `${number} · ${capitalize(name)}`;
    },
    /** Say which way gravity pulls, and light the whole HUD for the flipped sky. */
    setGravity(flipped) {
      if (gravity !== null) gravity.textContent = flipped ? 'GRAVITY: UP' : 'GRAVITY: DOWN';
      if (gravityButton !== null) gravityButton.textContent = flipped ? 'Drop back down (F)' : 'Flip gravity (F)';
      document.body.classList.toggle('flipped', flipped);
    },
    /** Call `callback` when the flip button is pressed. */
    onFlip(callback) {
      if (gravityButton !== null) gravityButton.addEventListener('click', callback);
    },
    /** Show how many sky crystals have been collected of how many there are. */
    setCrystals(count, total) {
      if (crystals !== null) crystals.textContent = `CRYSTALS ${count} / ${total}`;
    },
    /** Show the title card before a run; the click on it is wired through `onStart`. */
    setTitle(on) {
      if (title !== null) title.classList.toggle('hidden', !on);
      document.body.classList.toggle('titling', on);
      document.body.classList.toggle('started', !on);
    },
    /** Call `callback` when the player clicks the title card. */
    onStart(callback) {
      if (title !== null) title.addEventListener('click', callback);
    },
    /** Show the win or lose card with the crystal count and the run's clock. */
    showEnd(kind, { crystals: found, total, seconds }) {
      if (end === null) return;
      if (endTitle !== null) endTitle.textContent = kind === 'win' ? 'THE SKY IS YOURS' : 'LOST TO THE VOID';
      if (endDetail !== null) {
        endDetail.textContent = `${found} / ${total} sky crystals · ${clock(seconds)}`;
      }
      if (endButton !== null) endButton.textContent = kind === 'win' ? 'Play again' : 'Try again';
      end.classList.remove('hidden');
      end.classList.toggle('win', kind === 'win');
      end.classList.toggle('lose', kind === 'lose');
    },
    /** Take the win or lose card away again. */
    hideEnd() {
      if (end !== null) end.classList.add('hidden');
    },
    /** Call `callback` when the card's play-again button is pressed. */
    onEndButton(callback) {
      if (endButton !== null) endButton.addEventListener('click', callback);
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
