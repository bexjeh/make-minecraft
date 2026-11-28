// Flipfall Isles' whole soundtrack: a handful of WebAudio blips made on the spot, no audio files and
// no network. The context is opened on the first gesture (the click that starts a run) and every
// sound is a short oscillator with a pitch slide and an envelope. Audio is a nicety: if the browser
// has none, or refuses the context, every call quietly does nothing.
export function createSound() {
  let context = null;
  let bus = null;

  /** The shared AudioContext, made on first use. */
  function audio() {
    if (context !== null) return context;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return null;
    try {
      context = new Audio();
    } catch {
      return null;
    }
    return context;
  }

  /**
   * The mix bus every sound goes through: a high-pass that clears the rumble at 35 Hz, a compressor
   * that levels the blips, a low-pass that takes the fizz off at 18 kHz, and a limiter that catches
   * the peaks, so a mine and a win sit in the same mix instead of one drowning the other.
   */
  function mix() {
    if (bus !== null) return bus;
    const ctx = audio();
    if (ctx === null) return null;
    try {
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 35;
      highpass.Q.value = 0.7;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 18000;
      lowpass.Q.value = 0.7;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -2;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.08;

      highpass.connect(compressor);
      compressor.connect(lowpass);
      lowpass.connect(limiter);
      limiter.connect(ctx.destination);
      bus = highpass;
    } catch {
      return null;
    }
    return bus;
  }

  /** One short tone: sweep `freq` to `to` over `dur`, with a quick attack and decay. */
  function blip({ freq, to = freq, dur = 0.1, type = 'sine', gain = 0.08, at = 0 }) {
    const ctx = audio();
    if (ctx === null) return;
    try {
      const start = ctx.currentTime + at;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur);
      amp.gain.setValueAtTime(0.0001, start);
      amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(amp);
      const output = mix();
      if (output === null) return;
      amp.connect(output);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    } catch {
      // A refused or closed context is not worth a broken frame.
    }
  }

  return {
    /** Open or resume the context, from inside a click or a key press. */
    unlock() {
      const ctx = audio();
      if (ctx !== null && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /** A block breaking: a dry wooden tick. */
    mine() {
      blip({ freq: 240, to: 150, dur: 0.06, type: 'square', gain: 0.05 });
    },
    /** A block set down: a low thunk. */
    place() {
      blip({ freq: 150, to: 70, dur: 0.11, type: 'sine', gain: 0.12 });
    },
    /** Gravity turning over: a rising whoosh. */
    flip() {
      blip({ freq: 220, to: 920, dur: 0.3, type: 'triangle', gain: 0.07 });
    },
    /** A sky crystal found: a two-note chime. */
    chime() {
      blip({ freq: 880, dur: 0.16, gain: 0.07 });
      blip({ freq: 1320, dur: 0.22, gain: 0.05, at: 0.07 });
    },
    /** All six crystals: a rising four-note arpeggio. */
    win() {
      [523, 659, 784, 1046].forEach((freq, i) => {
        blip({ freq, dur: 0.2, type: 'triangle', gain: 0.09, at: i * 0.12 });
      });
    },
    /** Feet back on the isle: a soft wooden thud, harder the faster the landing. */
    land(hard = false) {
      blip({ freq: hard ? 120 : 96, to: hard ? 48 : 62, dur: hard ? 0.16 : 0.1, type: 'sine', gain: hard ? 0.13 : 0.07 });
      if (hard) blip({ freq: 70, to: 40, dur: 0.2, type: 'triangle', gain: 0.08, at: 0.01 });
    },
    /** Lost to the void: one low, falling note. */
    lose() {
      blip({ freq: 130, to: 65, dur: 0.7, type: 'sawtooth', gain: 0.09 });
    },
  };
}
