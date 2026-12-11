// The whole timer lives in the URL: `?s=1680,240&s=u0~-300&t=1764445000` or `&p=120`.
//   s  one per stream, its clocks in order: `1680` counts down from 1680 s, `u1680` counts up
//      and stops at 1680 s, `u0` counts up without end. An optional `~n` puts the stream n
//      seconds ahead of the others (set by skip to).
//   t  unix time (seconds) every stream started; present while running
//   p  seconds elapsed; present while paused
// Older links with `c=1500,300` open as one countdown stream.
export type Kind = 'down' | 'up';
export type Clock = { kind: Kind; seconds: number };
export type Stream = { clocks: Clock[]; shift: number };
export type Config = { streams: Stream[]; start: number | null; paused: number | null };

export const DEFAULT_STREAMS = (): Stream[] => [
  { clocks: [{ kind: 'down', seconds: 1680 }, { kind: 'down', seconds: 240 }], shift: 0 },
  { clocks: [{ kind: 'up', seconds: 0 }], shift: 0 }
];
export const NEW_CLOCK: Clock = { kind: 'down', seconds: 1500 };
export const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59;

const int = (value: string | null) => {
  if (value === null || value.trim() === '') return null;
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

function read_clock(token: string): Clock | null {
  const match = /^(u?)(\d+)$/.exec(token.trim());
  if (!match) return null;
  return { kind: match[1] ? 'up' : 'down', seconds: Math.min(Number(match[2]), MAX_SECONDS) };
}

function read_stream(value: string): Stream | null {
  const [list, shift_text] = value.split('~');
  const clocks = list.split(/[,.\s]+/).map(read_clock).filter((c): c is Clock => c !== null);
  if (!clocks.length) return null;
  const shift = Math.round(Number(shift_text ?? 0));
  return { clocks, shift: Number.isFinite(shift) ? shift : 0 };
}

export function read_config(search = location.search): Config {
  const params = new URLSearchParams(search);
  let streams = params.getAll('s').map(read_stream).filter((s): s is Stream => s !== null);
  if (!streams.length && params.has('c')) {
    const old = read_stream(params.get('c') ?? '');
    if (old) streams = [old];
  }
  const start = int(params.get('t'));
  return {
    streams: streams.length ? streams : DEFAULT_STREAMS(),
    start,
    paused: start === null ? int(params.get('p')) : null
  };
}

const clock_token = (clock: Clock) => (clock.kind === 'up' ? 'u' : '') + clock.seconds;

export function config_search({ streams, start, paused }: Config) {
  const parts = streams.map((stream) =>
    's=' + stream.clocks.map(clock_token).join(',') + (stream.shift ? `~${stream.shift}` : ''));
  if (start !== null) parts.push(`t=${start}`);
  else if (paused !== null && paused > 0) parts.push(`p=${paused}`);
  return '?' + parts.join('&');
}

/** How long a clock holds its stream: a count up with no time set never ends. */
export const span = (clock: Clock) => (clock.kind === 'up' && clock.seconds === 0 ? Infinity : clock.seconds);

/** `1500` → `25 min`, `5400` → `1 h 30 min`, `90` → `1 min 30 s`. */
export function describe(seconds: number) {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  const parts = [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean);
  return parts.length ? parts.join(' ') : '0 s';
}

/** `25 min countdown`, `25 min count up`, `endless count up`. */
export const describe_clock = (clock: Clock) =>
  clock.kind === 'down' ? `${describe(clock.seconds)} countdown`
    : clock.seconds ? `${describe(clock.seconds)} count up` : 'endless count up';

/** Clock text: `4:05`, `1:02:03`. */
export function countdown(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** What a clock shows `offset` seconds in: time left for a countdown, time so far for a count up. */
export const reading = (clock: Clock, offset: number) =>
  clock.kind === 'down' ? countdown(Math.ceil(clock.seconds - offset)) : countdown(offset);

export const total_span = (spans: number[]) => spans.reduce((a, b) => a + b, 0);

/** Where `elapsed` seconds falls in a stream. Finite streams loop; an endless clock holds the stream. */
export function locate(spans: number[], elapsed: number) {
  const total = total_span(spans);
  if (!(total > 0)) return { cycle: 0, index: 0, offset: 0 };
  let cycle = 0, offset = Math.max(0, elapsed);
  if (Number.isFinite(total)) {
    cycle = Math.floor(elapsed / total);
    offset = elapsed - cycle * total;
  }
  for (let index = 0; index < spans.length; index++) {
    if (offset < spans[index]) return { cycle, index, offset };
    offset -= spans[index];
  }
  return { cycle: cycle + 1, index: 0, offset: 0 };
}

/** Elapsed seconds at the start of clock `index`. */
export const clock_start = (spans: number[], index: number) => total_span(spans.slice(0, index));
