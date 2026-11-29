// The whole timer lives in the URL: `?c=1500,300&t=1764445000` or `&p=120`.
//   c  clock durations in seconds, in cycle order
//   t  unix time (seconds) the cycle started; present while running
//   p  seconds elapsed in the cycle; present while paused
export type Config = { clocks: number[]; start: number | null; paused: number | null };

export const DEFAULT_CLOCKS = [1500, 300];
export const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59;

const int = (value: string | null) => {
  if (value === null || value.trim() === '') return null;
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export function read_config(search = location.search): Config {
  const params = new URLSearchParams(search);
  const clocks = (params.get('c') ?? '')
    .split(/[,.\s]+/)
    .map(int)
    .filter((n): n is number => n !== null)
    .map((n) => Math.min(n, MAX_SECONDS));
  const start = int(params.get('t'));
  return {
    clocks: clocks.length ? clocks : [...DEFAULT_CLOCKS],
    start,
    paused: start === null ? int(params.get('p')) : null
  };
}

export function config_search({ clocks, start, paused }: Config) {
  let search = `?c=${clocks.join(',')}`;
  if (start !== null) search += `&t=${start}`;
  else if (paused !== null && paused > 0) search += `&p=${paused}`;
  return search;
}

/** `1500` → `25 min`, `5400` → `1 h 30 min`, `90` → `1 min 30 s`. */
export function describe(seconds: number) {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  const parts = [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean);
  return parts.length ? parts.join(' ') : '0 s';
}

/** Countdown text: `4:05`, `1:02:03`. */
export function countdown(seconds: number) {
  const total = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Where `elapsed` seconds falls in a cycle of `clocks`. */
export function locate(clocks: number[], elapsed: number) {
  const total = clocks.reduce((a, b) => a + b, 0);
  if (total <= 0) return { cycle: 0, index: 0, offset: 0, total };
  const cycle = Math.floor(elapsed / total);
  let offset = elapsed - cycle * total;
  for (let index = 0; index < clocks.length; index++) {
    if (offset < clocks[index]) return { cycle, index, offset, total };
    offset -= clocks[index];
  }
  return { cycle: cycle + 1, index: 0, offset: 0, total };
}

/** Elapsed seconds at the start of clock `index`. */
export const clock_start = (clocks: number[], index: number) =>
  clocks.slice(0, index).reduce((a, b) => a + b, 0);
