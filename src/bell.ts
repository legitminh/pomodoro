// A synthesized bell, played through Web Audio.
let ctx: AudioContext | null = null;

export function audio() {
  if (!ctx) {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return null;
    ctx = new Context();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export const audio_ready = () => ctx?.state === 'running';

function strike(context: AudioContext, at: number, volume: number) {
  const out = context.createGain();
  out.gain.value = volume;
  out.connect(context.destination);
  for (const [ratio, level, decay] of [[1, 1, 2.4], [2.76, 0.45, 1.4], [5.4, 0.22, 0.8], [8.93, 0.1, 0.5]]) {
    const osc = context.createOscillator(), gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.value = 784 * ratio;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + decay + 0.05);
  }
}

/** Two strikes of the bell at `at` (AudioContext seconds). */
function ring_at(context: AudioContext, at: number) {
  strike(context, at, 0.35);
  strike(context, at + 0.45, 0.3);
}

/** How long a ring sounds, in ms. */
export const RING_MS = 2900;

export function ring_now() {
  const context = audio();
  if (context) ring_at(context, context.currentTime + 0.02);
}
