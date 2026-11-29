<!--
  One clock in the roller. Read-only unless `editable`, when it shows hour/minute/second fields and
  its actions. The current clock gets an outline that fills clockwise from the top-left corner.
-->
<script lang="ts">
  import { Button, NumberBox } from '@legitminh/keyflow';
  import { countdown, describe } from './config';

  let { index, count, seconds, current, editable, progress, remaining, thickness,
    onchange, onremove, onmove, onstarthere, onfocus, onpick }: {
    index: number;
    count: number;
    seconds: number;
    current: boolean;
    editable: boolean;
    /** 0..1 through this clock; only drawn when `current`. */
    progress: number;
    remaining: number;
    thickness: number;
    onchange: (seconds: number) => void;
    onremove: () => void;
    onmove: (by: number) => void;
    onstarthere: () => void;
    onfocus: () => void;
    /** Pointer shortcut to select this row; the keyboard rolls instead. */
    onpick: () => void;
  } = $props();

  const h = $derived(Math.floor(seconds / 3600));
  const m = $derived(Math.floor((seconds % 3600) / 60));
  const s = $derived(seconds % 60);
  const set = (hours: number, minutes: number, secs: number) => onchange(hours * 3600 + minutes * 60 + secs);
  const pad = (n: number) => String(n).padStart(2, '0');

  let width = $state(0), height = $state(0);
  // An SVG rect's outline starts at its top-left corner (after the corner radius) and runs clockwise.
  const inset = $derived(thickness / 2);
  const radius = $derived(Math.max(0, Math.min(height / 4, 12) - inset / 2));
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="clock" class:current class:editable bind:clientWidth={width} bind:clientHeight={height}
  onfocusin={onfocus} onclick={() => { if (!editable) onpick(); }}>
  <div class="line">
    <span class="fields" role="group" aria-label="clock {index + 1}, {describe(seconds)}">
      <span class="number" aria-hidden="true">{index + 1}</span>
      {#if editable}
        <NumberBox value={h} min={0} max={99} label="hours" width="3ch" format={pad} onchange={(v) => set(v, m, s)} /><span class="unit">h</span>
        <NumberBox value={m} min={0} max={59} label="minutes" width="3ch" format={pad} onchange={(v) => set(h, v, s)} /><span class="unit">m</span>
        <NumberBox value={s} min={0} max={59} label="seconds" width="3ch" format={pad} onchange={(v) => set(h, m, v)} /><span class="unit">s</span>
      {:else}
        <span class="plain">{pad(h)}</span><span class="unit">h</span>
        <span class="plain">{pad(m)}</span><span class="unit">m</span>
        <span class="plain">{pad(s)}</span><span class="unit">s</span>
      {/if}
    </span>
    <span class="status" aria-live={current ? 'polite' : 'off'}>{current ? countdown(remaining) : describe(seconds)}</span>
  </div>
  {#if editable}
    <div class="line actions">
      <Button on_close={onstarthere}>start here</Button>
      <Button on_close={() => onmove(-1)} disabled={index === 0}>move up</Button>
      <Button on_close={() => onmove(1)} disabled={index === count - 1}>move down</Button>
      <Button on_close={onremove} disabled={count <= 1}>remove</Button>
    </div>
  {/if}

  {#if width && height}
    <svg class="outline" viewBox="0 0 {width} {height}" aria-hidden="true">
      <rect class="track" x={inset} y={inset} width={Math.max(0, width - thickness)} height={Math.max(0, height - thickness)}
        rx={radius} stroke-width={thickness} />
      {#if current}
        <rect class="fill" x={inset} y={inset} width={Math.max(0, width - thickness)} height={Math.max(0, height - thickness)}
          rx={radius} stroke-width={thickness} pathLength="1" stroke-dasharray="{progress} 2" />
      {/if}
    </svg>
  {/if}
</div>

<style>
  .clock {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: calc(var(--min-box) * 0.25);
    padding: calc(var(--min-box) * 0.3) calc(var(--min-box) * 0.5);
    background: var(--background);
    cursor: pointer;
  }
  .clock.editable { cursor: default; }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--min-box) * 0.25) calc(var(--min-box) * 0.4);
  }
  .number {
    min-width: 2ch;
    margin-right: calc(var(--min-box) * 0.2);
    color: var(--tertiary);
  }
  .fields {
    display: inline-flex;
    align-items: center;
    gap: calc(var(--min-box) * 0.1);
    font-variant-numeric: tabular-nums;
  }
  .plain {
    display: inline-block;
    min-width: 3ch;
    text-align: center;
  }
  .unit {
    color: var(--tertiary);
    margin-right: calc(var(--min-box) * 0.15);
  }
  .status {
    flex: 1;
    min-width: 8ch;
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--tertiary);
  }
  .current .status { color: var(--primary); }
  .outline {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
    fill: none;
  }
  .track { stroke: var(--tertiary); opacity: 0.25; }
  .editable .track { opacity: 0.6; }
  .fill { stroke: var(--primary); stroke-linecap: butt; }
  .actions :global(button:disabled) { opacity: 0.35; }
</style>
