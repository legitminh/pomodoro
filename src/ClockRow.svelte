<!--
  One clock in the roller: hour/minute/second fields and a remove button. The current clock
  gets an outline that fills clockwise from the top-left corner as the clock runs.
-->
<script lang="ts">
  import { Button, NumberBox } from '@legitminh/keyflow';
  import { countdown, describe } from './config';

  let { index, seconds, current, progress, remaining, thickness, can_remove, onchange, onremove, onfocus }: {
    index: number;
    seconds: number;
    current: boolean;
    /** 0..1 through this clock; only drawn when `current`. */
    progress: number;
    remaining: number;
    thickness: number;
    can_remove: boolean;
    onchange: (seconds: number) => void;
    onremove: () => void;
    onfocus: () => void;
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

<div class="clock" class:current bind:clientWidth={width} bind:clientHeight={height} onfocusin={onfocus}>
  <span class="fields" role="group" aria-label="clock {index + 1}, {describe(seconds)}">
    <span class="number" aria-hidden="true">{index + 1}</span>
    <NumberBox value={h} min={0} max={99} label="hours" width="3ch" format={pad} onchange={(v) => set(v, m, s)} /><span class="unit">h</span>
    <NumberBox value={m} min={0} max={59} label="minutes" width="3ch" format={pad} onchange={(v) => set(h, v, s)} /><span class="unit">m</span>
    <NumberBox value={s} min={0} max={59} label="seconds" width="3ch" format={pad} onchange={(v) => set(h, m, v)} /><span class="unit">s</span>
  </span>
  <span class="status" aria-live={current ? 'polite' : 'off'}>{current ? countdown(remaining) : describe(seconds)}</span>
  <span class="remove">
    {#if can_remove}<Button on_close={onremove}>remove</Button>{/if}
  </span>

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
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--min-box) * 0.25) calc(var(--min-box) * 0.4);
    padding: calc(var(--min-box) * 0.3) calc(var(--min-box) * 0.5);
    background: var(--background);
  }
  .number {
    min-width: 2ch;
    margin-right: calc(var(--min-box) * 0.2);
    color: var(--tertiary);
    font-variant-numeric: tabular-nums;
  }
  .fields {
    display: inline-flex;
    align-items: center;
    gap: calc(var(--min-box) * 0.1);
    font-variant-numeric: tabular-nums;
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
  .remove { min-width: 0; }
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
  .fill { stroke: var(--primary); stroke-linecap: butt; }
</style>
