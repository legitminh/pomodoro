// Geometry of one slice of the clock cylinder. The cylinder stands on a vertical axis; a stream is
// wrapped around it with time running left to right at `px_per_second` along the surface, and
// the slice turns so that "now" sits at the front, under the cursor. Points are projected through
// a camera a few radii away, so clocks foreshorten and the band narrows toward its edges.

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
  px_per_second: number;
};

/** Scale at angle θ relative to the front of the cylinder. */
export const depth = (theta: number) => (CAMERA - 1) / (CAMERA - Math.cos(theta));

/** `window` is how many seconds fit across the visible front of the cylinder. */
export function geometry(width: number, band: number, top: number, window: number): Geometry {
  const radius = width / 2 / (Math.sin(HALF_ARC) * depth(HALF_ARC));
  return { width, band, cx: width / 2, cy: top + band / 2, radius, px_per_second: (2 * radius * HALF_ARC) / window };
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

export type Segment = {
  key: string;
  index: number;
  /** Stream time the clock starts and its length (Infinity for an endless count up). */
  start: number;
  span: number;
  /** Visible angles, clipped to the front of the cylinder. */
  a: number;
  b: number;
  current: boolean;
};

/** Angle of stream time `t` when the front of the cylinder shows stream time `view`. */
export const angle_of = (g: Geometry, t: number, view: number) => ((t - view) * g.px_per_second) / g.radius;

/**
 * Every clock occurrence that shows on the front of the cylinder when it is turned to stream
 * time `view`; the one running at stream time `elapsed` is current.
 */
export function segments(g: Geometry, spans: number[], view: number, elapsed: number): Segment[] {
  const total = spans.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return [];
  const reach = (HALF_ARC * g.radius) / g.px_per_second;
  const from = view - reach, to = view + reach;
  const looping = Number.isFinite(total);
  const out: Segment[] = [];
  let cycle = looping ? Math.floor(from / total) : 0;
  for (let guard = 0; guard < 600; cycle++) {
    const base = looping ? cycle * total : 0;
    if (base > to) break;
    let start = base;
    for (let index = 0; index < spans.length && guard < 600; index++, guard++) {
      const span = spans[index], end = start + span;
      if (span > 0 && end > from && start < to) {
        const angle = (t: number) => angle_of(g, t, view);
        out.push({
          key: `${cycle}:${index}`, index, start, span,
          a: Math.max(-HALF_ARC, angle(start)), b: Math.min(HALF_ARC, angle(end)),
          current: start <= elapsed && elapsed < end
        });
      }
      start = end;
      if (start > to) break;
    }
    if (!looping) break;
  }
  return out;
}
