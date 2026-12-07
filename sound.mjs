export const sounds = Object.freeze({
  up: [[0, .075, 1800, 2600]],
  down: [[0, .095, 2300, 1400]],
  decision: [[0, .025, 3000, 3000], [.025, .215, 4000, 4000]],
  return: [[0, .055, 1700, 1500], [.045, .120, 1200, 850]],
  mission: [[0, .065, 1600, 1600], [.075, .140, 2400, 2400]],
});

export function createSound(makeContext = () => {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return new Context();
}) {
  let context;
  let version = 0;
  const voices = new Set();

  function stop() {
    version++;
    for (const voice of voices) {
      try { voice.stop(); } catch { /* Already stopped. */ }
    }
    voices.clear();
  }

  async function play(kind, { sound, volume }, { gesture = false } = {}) {
    if (!sound || !volume || !Object.hasOwn(sounds, kind)) return false;
    const requested = version;
    try {
      if (!context && !gesture) return false;
      context ??= makeContext();
      if (context.state !== 'running') {
        if (!gesture) return false;
        await context.resume();
      }
      if (requested !== version || context.state !== 'running') return false;
      const start = context.currentTime + .005;
      for (const [offset, length, from, to] of sounds[kind]) {
        if (voices.size >= 8) {
          const oldest = voices.values().next().value;
          voices.delete(oldest);
          oldest.stop();
        }
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const at = start + offset;
        const peak = volume / 100 * .12;
        oscillator.type = kind === 'decision' ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(from, at);
        oscillator.frequency.linearRampToValueAtTime(to, at + length);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(peak, at + .004);
        gain.gain.linearRampToValueAtTime(0, at + length);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.onended = () => {
          voices.delete(oscillator);
          oscillator.disconnect();
          gain.disconnect();
        };
        voices.add(oscillator);
        oscillator.start(at);
        oscillator.stop(at + length);
      }
      return true;
    } catch {
      return false;
    }
  }

  return { play, stop };
}
