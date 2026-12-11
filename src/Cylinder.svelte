<!--
  One slice of the clock cylinder: a stream wrapped around a turning drum, with the red cursor at
  the front. Each clock's outline fills in up to the present moment. A horizontal wheel, shift +
  wheel or a sideways drag turns the slice to look ahead or back; it eases back on its own.
-->
<script lang="ts">
  import { min_box } from '@legitminh/keyflow';
  import { type Clock, describe, reading } from './config';
  import { HALF_ARC, angle_of, band_path, geometry, project, rim_path, segments, squash } from './cylinder';

  let { clocks, spans, elapsed, view, now, visible, thickness }: {
    clocks: (Clock & { id: number })[];
    spans: number[];
    /** Stream time now. */
    elapsed: number;
    /** Stream time at the front of the cylinder (differs from `elapsed` while it turns to a skip). */
    view: number;
    /** Wall clock in ms, advancing every frame. */
    now: number;
    /** Seconds across the visible front. */
    visible: number;
    thickness: number;
  } = $props();

  const uid = $props.id();
  let width = $state(0);
  let svg = $state<SVGSVGElement>();

  const band = $derived(min_box.value * 1.9);
  const pad = $derived(min_box.value * 0.3);
  const height = $derived(band + pad * 2);
  const g = $derived(geometry(Math.max(1, width), band, pad, visible));

  // ---- looking ahead/back ----
  const HOLD_MS = 1400, EASE_MS = 260;
  let peek = $state(0), peek_at = $state(0);
  const peek_now = $derived(now - peek_at < HOLD_MS ? peek : peek * Math.exp(-(now - peek_at - HOLD_MS) / EASE_MS));
  function nudge(seconds: number) {
    peek = peek_now + seconds;
    peek_at = Date.now();
  }
  function on_wheel(event: WheelEvent) {
    const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (!sideways && !event.shiftKey) return;
    event.preventDefault();
    const px = sideways ? event.deltaX : event.deltaY;
    nudge((px * (event.deltaMode === 1 ? 16 : 1)) / g.px_per_second);
  }
  let drag: { x: number; peek: number; moved: boolean } | null = null;
  function on_pointerdown(event: PointerEvent) {
    if (event.button !== 0) return;
    drag = { x: event.clientX, peek: peek_now, moved: false };
  }
  function on_pointermove(event: PointerEvent) {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 6) return;
    if (!drag.moved) (event.currentTarget as Element).setPointerCapture(event.pointerId);
    drag.moved = true;
    peek = drag.peek - dx / g.px_per_second;
    peek_at = Date.now();
  }
  const on_pointerup = () => { drag = null; peek_at = Date.now(); };

  // ---- drawing ----
  const front = $derived(view + peek_now);
  const segs = $derived(width ? segments(g, spans, front, elapsed) : []);
  /** Screen x of the present moment; everything left of it is done. */
  const now_x = $derived.by(() => {
    const theta = angle_of(g, elapsed, front);
    return theta <= -HALF_ARC ? 0 : theta >= HALF_ARC ? width : project(g, theta, 0)[0];
  });
  const gap = $derived(min_box.value * 0.06);
  const inner = $derived(band - min_box.value * 0.26);

  function shape(a: number, b: number) {
    const inset = gap / g.radius;
    return band_path(g, a + (a > -HALF_ARC ? inset : 0), b - (b < HALF_ARC ? inset : 0), inner);
  }

  const glyph = (clock: Clock) => (clock.kind === 'down' ? '↓' : '↑');
  function label(index: number, start: number, current: boolean) {
    const clock = clocks[index];
    if (current) return reading(clock, elapsed - start) + (clock.kind === 'up' && clock.seconds ? ` / ${describe(clock.seconds)}` : '');
    return clock.kind === 'up' && !clock.seconds ? 'endless' : describe(clock.seconds);
  }
  /**
   * Labels stick to the left of their clock's visible part, but not out where the drum turns away.
   * The running clock's label reads just after the present moment, clear of the cursor.
   */
  function label_at(a: number, current: boolean) {
    const lead = (gap * 3) / g.radius;
    const theta = Math.max(a + lead, current ? angle_of(g, elapsed, front) + lead * 1.5 : -HALF_ARC * 0.62);
    const [x, y] = project(g, theta, 0);
    return { x, y, sx: squash(theta), sy: project(g, theta, 1)[1] - project(g, theta, 0)[1] };
  }

  /** Where each clock is on screen (its occurrence nearest the front), for animating out of the drum. */
  export function clock_rects() {
    const rects = new Map<number, DOMRect>();
    const box = svg?.getBoundingClientRect();
    if (!box) return rects;
    const best = new Map<number, number>();
    for (const seg of segs) {
      const distance = Math.abs((seg.a + seg.b) / 2);
      if ((best.get(seg.index) ?? Infinity) <= distance || seg.b - seg.a < 0.02) continue;
      best.set(seg.index, distance);
      const [x0, y0] = project(g, seg.a, -inner / 2), [x1] = project(g, seg.b, -inner / 2);
      rects.set(clocks[seg.index].id, new DOMRect(box.left + x0, box.top + y0, Math.max(1, x1 - x0), inner));
    }
    return rects;
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="slice" bind:clientWidth={width} onwheel={on_wheel}
  onpointerdown={on_pointerdown} onpointermove={on_pointermove} onpointerup={on_pointerup} onpointercancel={on_pointerup}>
  {#if width}
    <svg bind:this={svg} {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true">
      <defs>
        <!-- Light from the front left: a soft sheen, then the drum darkens and fades as it turns away. -->
        <linearGradient id="shade-{uid}" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" class="dark" stop-opacity="0.30" />
          <stop offset="0.12" class="dark" stop-opacity="0.16" />
          <stop offset="0.3" class="dark" stop-opacity="0.04" />
          <stop offset="0.42" class="light" stop-opacity="0.16" />
          <stop offset="0.5" class="dark" stop-opacity="0" />
          <stop offset="0.72" class="dark" stop-opacity="0.06" />
          <stop offset="0.9" class="dark" stop-opacity="0.2" />
          <stop offset="1" class="dark" stop-opacity="0.32" />
        </linearGradient>
        <linearGradient id="fade-{uid}" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" class="back" stop-opacity="0.9" />
          <stop offset="0.07" class="back" stop-opacity="0.35" />
          <stop offset="0.16" class="back" stop-opacity="0" />
          <stop offset="0.84" class="back" stop-opacity="0" />
          <stop offset="0.93" class="back" stop-opacity="0.35" />
          <stop offset="1" class="back" stop-opacity="0.9" />
        </linearGradient>
        <linearGradient id="gloss-{uid}" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" class="light" stop-opacity="0.22" />
          <stop offset="0.35" class="light" stop-opacity="0" />
          <stop offset="0.8" class="dark" stop-opacity="0" />
          <stop offset="1" class="dark" stop-opacity="0.12" />
        </linearGradient>
        <clipPath id="past-{uid}"><rect x="0" y="0" width={now_x} {height} /></clipPath>
        {#each segs as seg (seg.key)}
          <clipPath id="clip-{uid}-{seg.key}"><path d={shape(seg.a, seg.b)} /></clipPath>
        {/each}
      </defs>

      <path class="surface" d={band_path(g, -HALF_ARC, HALF_ARC, band)} />
      {#each segs as seg (seg.key)}
        {@const d = shape(seg.a, seg.b)}
        {@const at = label_at(seg.a, seg.current)}
        <path class="body" class:current={seg.current} {d} />
        <g clip-path="url(#clip-{uid}-{seg.key})">
          <text class="label" class:current={seg.current} transform="translate({at.x} {at.y}) scale({at.sx} {at.sy})">
            <tspan class="number">{seg.index + 1}</tspan><tspan class="glyph" dx="0.5em">{glyph(clocks[seg.index])}</tspan><tspan dx="0.35em">{label(seg.index, seg.start, seg.current)}</tspan>
          </text>
        </g>
        <path class="track" {d} stroke-width={thickness} />
      {/each}
      <g clip-path="url(#past-{uid})">
        {#each segs as seg (seg.key)}
          <path class="done" d={shape(seg.a, seg.b)} stroke-width={thickness} />
        {/each}
      </g>
      <path class="shade" d={band_path(g, -HALF_ARC, HALF_ARC, band)} fill="url(#gloss-{uid})" />
      <path class="shade" d={band_path(g, -HALF_ARC, HALF_ARC, band + 2)} fill="url(#shade-{uid})" />
      <path class="shade" d={band_path(g, -HALF_ARC, HALF_ARC, band + 2)} fill="url(#fade-{uid})" />
      <path class="rim" d={rim_path(g, -band / 2)} />
      <path class="rim" d={rim_path(g, band / 2)} />
      <line class="cursor" x1={g.cx} x2={g.cx} y1={pad * 0.35} y2={height - pad * 0.35} />
      <path class="cursor-cap" d="M{g.cx - pad * 0.45} {pad * 0.1}L{g.cx + pad * 0.45} {pad * 0.1}L{g.cx} {pad * 0.6}Z" />
      <path class="cursor-cap" d="M{g.cx - pad * 0.45} {height - pad * 0.1}L{g.cx + pad * 0.45} {height - pad * 0.1}L{g.cx} {height - pad * 0.6}Z" />
    </svg>
  {/if}
</div>

<style>
  .slice {
    position: relative;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    cursor: grab;
  }
  svg { display: block; overflow: visible; }
  .surface { fill: color-mix(in srgb, var(--tertiary) 7%, var(--background)); }
  .body { fill: color-mix(in srgb, var(--tertiary) 12%, var(--background)); }
  .body.current { fill: color-mix(in srgb, var(--primary) 14%, var(--background)); }
  .label {
    fill: var(--tertiary);
    font-size: 0.8em;
    font-variant-numeric: tabular-nums;
    dominant-baseline: central;
  }
  .label.current { fill: var(--primary); font-weight: 600; font-size: 0.95em; }
  .label .number, .label .glyph { fill: var(--tertiary); font-weight: 400; }
  .track { fill: none; stroke: var(--tertiary); stroke-opacity: 0.45; stroke-linejoin: round; }
  .done { fill: none; stroke: var(--primary); stroke-linejoin: round; }
  .shade { pointer-events: none; }
  .dark { stop-color: #000; }
  .light { stop-color: #fff; }
  .back { stop-color: var(--background); }
  .rim { fill: none; stroke: var(--tertiary); stroke-opacity: 0.35; stroke-width: 1; }
  .cursor { stroke: #e5484d; stroke-width: 2; stroke-linecap: round; }
  .cursor-cap { fill: #e5484d; }
</style>
