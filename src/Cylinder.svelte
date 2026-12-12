<!--
  One slice of the clock cylinder: a stream wrapped around a turning drum, with the red cursor at
  the front. Each clock's outline fills in up to the present moment, and its label is printed on
  the drum at the clock's start, curving with it; a label longer than its clock scrolls. A
  horizontal wheel, shift + wheel or a sideways drag turns the slice to look ahead or back; it
  eases back on its own.
-->
<script lang="ts">
  import { min_box } from '@legitminh/keyflow';
  import { type Clock, describe, reading } from './config';
  import { HALF_ARC, band_path, geometry, layout, position, project, rim_path, segments, surface_matrix } from './cylinder';

  let { clocks, spans, elapsed, view, now, tau, thickness }: {
    clocks: (Clock & { id: number })[];
    spans: number[];
    /** Stream time now. */
    elapsed: number;
    /** Stream time at the front of the cylinder (differs from `elapsed` while it turns to a skip). */
    view: number;
    /** Wall clock in ms, advancing every frame. */
    now: number;
    /** Clock length, in seconds, halfway between the narrowest and widest clock. */
    tau: number;
    thickness: number;
  } = $props();

  const uid = $props.id();
  let width = $state(0);
  let svg = $state<SVGSVGElement>();
  let probe = $state<SVGTextElement>();

  const band = $derived(min_box.value * 1.9);
  const pad = $derived(min_box.value * 0.3);
  const height = $derived(band + pad * 2);
  const g = $derived(geometry(Math.max(1, width), band, pad));
  /** No clock is wider than half the slice, so the running one is always in view; the narrowest is 8 boxes where that fits. */
  const widest = $derived(Math.max(1, width) / 2);
  const narrowest = $derived(Math.min(min_box.value * 8, widest * 0.5));
  const l = $derived(layout(spans, narrowest, widest, tau));

  // ---- looking ahead/back (in px along the surface) ----
  const HOLD_MS = 1400, EASE_MS = 260;
  let peek = $state(0), peek_at = $state(0);
  const peek_now = $derived(now - peek_at < HOLD_MS ? peek : peek * Math.exp(-(now - peek_at - HOLD_MS) / EASE_MS));
  function on_wheel(event: WheelEvent) {
    const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (!sideways && !event.shiftKey) return;
    event.preventDefault();
    peek = peek_now + (sideways ? event.deltaX : event.deltaY) * (event.deltaMode === 1 ? 16 : 1);
    peek_at = Date.now();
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
    peek = drag.peek - dx;
    peek_at = Date.now();
  }
  const on_pointerup = () => { drag = null; peek_at = Date.now(); };

  // ---- drawing ----
  const front = $derived(position(l, view) + peek_now);
  const segs = $derived(width ? segments(g, l, front, elapsed) : []);
  /** Screen x of the present moment; everything left of it is done. */
  const now_x = $derived.by(() => {
    const theta = (position(l, elapsed) - front) / g.radius;
    return theta <= -HALF_ARC ? 0 : theta >= HALF_ARC ? width : project(g, theta, 0)[0];
  });
  const gap = $derived(min_box.value * 0.06);
  const inner = $derived(band - min_box.value * 0.26);

  function shape(a: number, b: number) {
    const inset = gap / g.radius;
    return band_path(g, a + (a > -HALF_ARC ? inset : 0), b - (b < HALF_ARC ? inset : 0), inner);
  }

  // ---- labels, printed on the surface one glyph at a time ----
  type Part = { text: string; tone: 'quiet' | 'main' };
  function label(index: number, start: number, current: boolean): Part[] {
    const clock = clocks[index];
    const main = current
      ? reading(clock, elapsed - start) + (clock.kind === 'up' && clock.seconds ? ` / ${describe(clock.seconds)}` : '')
      : clock.kind === 'up' && !clock.seconds ? 'endless' : describe(clock.seconds);
    return [{ text: `${index + 1} ${clock.kind === 'down' ? '↓' : '↑'} `, tone: 'quiet' }, { text: main, tone: 'main' }];
  }

  const canvas = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  /** The label font, read from the stylesheet so measuring matches drawing. */
  const font = $derived.by(() => {
    void min_box.value; void width;
    if (!probe) return '';
    const style = getComputedStyle(probe);
    return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  });
  const advances = new Map<string, number[]>();
  /** Where each character of `text` starts and ends along the line, in px. */
  function measure(text: string, bold: boolean) {
    const key = `${font}|${bold}|${text}`;
    let edges = advances.get(key);
    if (edges) return edges;
    edges = [0];
    if (canvas) {
      canvas.font = bold ? font.replace(/^(\S+) \S+/, '$1 700') : font;
      for (let i = 1; i <= text.length; i++) edges.push(canvas.measureText(text.slice(0, i)).width);
    } else for (let i = 1; i <= text.length; i++) edges.push(i * 9);
    if (advances.size > 600) advances.clear();
    advances.set(key, edges);
    return edges;
  }

  /** A label too long for its clock scrolls: rest at the start, glide to the end, rest, and start over. */
  const REST_MS = 1400, GLIDE_PX_PER_S = 36;
  function scrolled(overflow: number) {
    if (overflow <= 0) return 0;
    const glide = (overflow / GLIDE_PX_PER_S) * 1000, cycle = REST_MS * 2 + glide;
    const t = now % cycle;
    return t < REST_MS ? 0 : t < REST_MS + glide ? ((t - REST_MS) / glide) * overflow : overflow;
  }

  function glyphs(seg: (typeof segs)[number]) {
    const parts = label(seg.index, seg.start, seg.current);
    const text = parts.map((part) => part.text).join('');
    const edges = measure(text, seg.current);
    const inset = gap + min_box.value * 0.22;
    const room = seg.width - inset * 2;
    const left = seg.s0 + inset - scrolled(edges[text.length] - room);
    const out: { key: number; char: string; tone: Part['tone']; transform: string }[] = [];
    let i = 0;
    for (const part of parts) {
      for (const char of part.text) {
        const at = i++;
        if (char === ' ') continue;
        const theta = (left + (edges[at] + edges[at + 1]) / 2 - front) / g.radius;
        if (Math.abs(theta) > HALF_ARC) continue;
        out.push({ key: at, char, tone: part.tone, transform: surface_matrix(g, theta, 0) });
      }
    }
    return out;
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

      <text class="label probe" bind:this={probe}>0</text>
      <path class="surface" d={band_path(g, -HALF_ARC, HALF_ARC, band)} />
      {#each segs as seg (seg.key)}
        {@const d = shape(seg.a, seg.b)}
        <path class="body" class:current={seg.current} {d} />
        <g class="label" class:current={seg.current} clip-path="url(#clip-{uid}-{seg.key})">
          {#each glyphs(seg) as glyph (glyph.key)}
            <text class={glyph.tone} transform={glyph.transform}>{glyph.char}</text>
          {/each}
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
    font-size: 0.85em;
    font-variant-numeric: tabular-nums;
  }
  .label text { text-anchor: middle; dominant-baseline: central; }
  .label .quiet { fill: var(--tertiary); }
  .label .main { fill: color-mix(in srgb, var(--primary) 70%, var(--tertiary)); }
  .label.current { font-weight: 700; }
  .label.current .main { fill: var(--primary); }
  .probe { visibility: hidden; }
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
