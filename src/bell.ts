// A synthesized bell. Rings are scheduled ahead on the AudioContext clock, which keeps
// time precisely even when the browser throttles timers in a background tab.
let ctx: AudioContext | null = null;
let scheduled: { at: number; nodes: AudioScheduledSourceNode[] }[] = [];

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
  const nodes: AudioScheduledSourceNode[] = [];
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
    nodes.push(osc);
  }
  return nodes;
}

/** Two strikes of the bell at `at` (AudioContext seconds). */
function ring_at(context: AudioContext, at: number) {
  return [...strike(context, at, 0.35), ...strike(context, at + 0.45, 0.3)];
}

export function ring_now() {
  const context = audio();
  if (context) ring_at(context, context.currentTime + 0.02);
}

/** Replace every scheduled ring with rings at the given wall-clock times (ms). */
export function schedule_rings(times: number[]) {
  cancel_rings();
  const context = ctx;
  if (!context || context.state !== 'running') return;
  const offset = context.currentTime - performance.now() / 1000;
  const wall_to_perf = performance.now() - Date.now();
  for (const time of times) {
    const at = (time + wall_to_perf) / 1000 + offset;
    if (at > context.currentTime) scheduled.push({ at, nodes: ring_at(context, at) });
  }
}

export function cancel_rings() {
  const now = ctx?.currentTime ?? 0;
  for (const ring of scheduled) {
    if (ring.at <= now) continue;
    for (const node of ring.nodes) { try { node.stop(); } catch { /* already stopped */ } }
  }
  scheduled = [];
}
