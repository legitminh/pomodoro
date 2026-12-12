// Geometry of one slice of the clock cylinder. The cylinder stands on a vertical axis and a stream
// is wrapped around it, clock after clock, left to right. The slice turns so that "now" sits at
// the front, under the cursor. Points are projected through a camera a few radii away, so clocks
// foreshorten and the band narrows toward its edges.
//
// Clock widths are measured along the surface. They grow with duration but level off: a clock of
// d seconds is min + (max - min) · d / (d + τ) wide, so a longer clock is always wider, yet no
// clock (not even an endless one) is wider than max, half the slice. The cursor crosses a clock
// in proportion to how far through it is; through an endless clock it slows along the same curve.

/** Half of the visible arc, from the front to either edge. */
export const HALF_ARC = (62 * Math.PI) / 180;
/** Camera distance from the axis, in radii. Farther is flatter. */
const CAMERA = 2.8;
/** How far the camera looks down on the slice: the sides rise by this share of the band. */
const TILT = 0.16;
const STEP = 0.012;

export type Geometry = {
  width: number;
  /** Band height at the front. */
  band: number;
  /** Center of the band. */
  cx: number;
  cy: number;
  radius: number;
};

/** Scale at angle θ relative to the front of the cylinder. */
export const depth = (theta: number) => (CAMERA - 1) / (CAMERA - Math.cos(theta));

export function geometry(width: number, band: number, top: number): Geometry {
  const radius = width / 2 / (Math.sin(HALF_ARC) * depth(HALF_ARC));
  return { width, band, cx: width / 2, cy: top + band / 2, radius };
}

export function project(g: Geometry, theta: number, y: number): [number, number] {
  const k = depth(theta);
  return [g.cx + g.radius * Math.sin(theta) * k, g.cy + y * k - TILT * g.band * (1 - Math.cos(theta))];
}

/** Screen-space horizontal squash at θ: how much a short run of surface shrinks there. */
export const squash = (theta: number) => {
  const e = 1e-3;
  return (Math.sin(theta + e) * depth(theta + e) - Math.sin(theta - e) * depth(theta - e)) / (2 * e);
};

/**
 * SVG transform that lays a small flat drawing (a glyph centred on the origin) onto the surface at
 * angle θ and height y: squashed and sloped with the drum, shorter where it turns away.
 */
export function surface_matrix(g: Geometry, theta: number, y: number) {
  const [x, py] = project(g, theta, y);
  const along = squash(theta), rise = (-TILT * g.band * Math.sin(theta)) / g.radius;
  return `matrix(${along} ${rise} 0 ${depth(theta)} ${x} ${py})`;
}

const fmt = (n: number) => Math.round(n * 10) / 10;

function edge(g: Geometry, from: number, to: number, y: number) {
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / STEP));
  const points: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const [x, py] = project(g, from + ((to - from) * i) / steps, y);
    points.push(`${fmt(x)} ${fmt(py)}`);
  }
  return points;
}

/** Outline of the surface between angles `a` and `b`, `h` tall, drawn clockwise from the top-left. */
export function band_path(g: Geometry, a: number, b: number, h: number) {
  const top = edge(g, a, b, -h / 2), bottom = edge(g, b, a, h / 2);
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

/** An open curve along the surface at height `y`. */
export const rim_path = (g: Geometry, y: number) => `M${edge(g, -HALF_ARC, HALF_ARC, y).join('L')}`;

// ---- laying a stream out along the surface ----

/** Share of a clock's width reached `t` seconds into a clock of `span` seconds. */
const through = (t: number, span: number, tau: number) =>
  Number.isFinite(span) ? Math.min(1, Math.max(0, t / span)) : Math.max(0, t) / (Math.max(0, t) + tau);

export type Layout = {
  spans: number[];
  /** Surface width of each clock and where each starts, in px. */
  widths: number[];
  starts: number[];
  /** Surface length of one pass through the stream. Streams without an endless clock loop. */
  length: number;
  total: number;
  looping: boolean;
  tau: number;
};

/** `min` and `max` are the narrowest and widest a clock can be; `tau` is the duration at the curve's midpoint. */
export function layout(spans: number[], min: number, max: number, tau: number): Layout {
  const widths = spans.map((d) => (d <= 0 ? 0 : Number.isFinite(d) ? min + ((max - min) * d) / (d + tau) : max));
  const starts: number[] = [];
  let at = 0;
  for (const w of widths) { starts.push(at); at += w; }
  const total = spans.reduce((a, b) => a + b, 0);
  return { spans, widths, starts, length: at, total, looping: Number.isFinite(total), tau };
}

/** Surface position (px) of stream time `t`. */
export function position(l: Layout, t: number) {
  if (!(l.total > 0) || !(l.length > 0)) return 0;
  let cycle = 0, offset = Math.max(0, t);
  if (l.looping) { cycle = Math.floor(t / l.total); offset = t - cycle * l.total; }
  for (let i = 0; i < l.spans.length; i++) {
    if (offset < l.spans[i]) return cycle * l.length + l.starts[i] + l.widths[i] * through(offset, l.spans[i], l.tau);
    offset -= l.spans[i];
  }
  return (cycle + 1) * l.length;
}

export type Segment = {
  key: string;
  index: number;
  /** Stream time the clock starts. */
  start: number;
  /** Surface position of the clock's left end, and its width. */
  s0: number;
  width: number;
  /** Visible angles, clipped to the front of the cylinder. */
  a: number;
  b: number;
  current: boolean;
};

/**
 * Every clock occurrence that shows on the front of the cylinder when surface position `front`
 * is under the cursor; the one running at stream time `elapsed` is current.
 */
export function segments(g: Geometry, l: Layout, front: number, elapsed: number): Segment[] {
  if (!(l.length > 0)) return [];
  const reach = HALF_ARC * g.radius, from = front - reach, to = front + reach;
  const out: Segment[] = [];
  const first = l.looping ? Math.floor(from / l.length) : 0, last = l.looping ? Math.floor(to / l.length) : 0;
  for (let cycle = first; cycle <= last && out.length < 400; cycle++) {
    let time = l.looping ? cycle * l.total : 0;
    for (let index = 0; index < l.spans.length; index++) {
      const s0 = cycle * l.length + l.starts[index], width = l.widths[index], span = l.spans[index];
      if (width > 0 && s0 + width > from && s0 < to) {
        out.push({
          key: `${cycle}:${index}`, index, start: time, s0, width,
          a: Math.max(-HALF_ARC, (s0 - front) / g.radius), b: Math.min(HALF_ARC, (s0 + width - front) / g.radius),
          current: time <= elapsed && elapsed < time + span
        });
      }
      time += span;
    }
  }
  return out;
}
