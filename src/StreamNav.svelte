<!--
  A stream laid out as a column so one clock, or a place between clocks, can be picked. Clocks fly
  out of the cylinder into the column and back when it closes.
-->
<script lang="ts" module>
  export type Action = 'insert' | 'delete' | 'edit' | 'skip';
</script>

<script lang="ts">
  import { Button, StaticButton } from '@legitminh/keyflow';
  import { cubicOut } from 'svelte/easing';
  import { type Clock, describe_clock, reading } from './config';

  let { stream, clocks, action, current, offset, rect_of, onpick, onback }: {
    stream: number;
    clocks: (Clock & { id: number })[];
    action: Action;
    /** Index of the clock running now, and how far into it. */
    current: number;
    offset: number;
    /** Where a clock sits on the cylinder right now, in client coordinates. */
    rect_of: (id: number) => DOMRect | undefined;
    onpick: (index: number) => void;
    onback: () => void;
  } = $props();

  const titles: Record<Action, string> = {
    insert: 'pick where the new clock goes',
    delete: 'pick a clock to delete',
    edit: 'pick a clock to edit',
    skip: 'pick a clock to skip to'
  };
  const verbs: Record<Exclude<Action, 'insert'>, string> = { delete: 'delete', edit: 'edit', skip: 'skip to' };

  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Fly between the clock's place on the cylinder and its row. */
  function drum(node: Element, { id, index }: { id: number; index: number }) {
    const to = node.getBoundingClientRect(), from = rect_of(id);
    const delay = Math.min(index, 12) * 22;
    if (reduced) return { duration: 0 };
    if (!from || !to.width || !to.height)
      return { delay, duration: 380, easing: cubicOut, css: (t: number, u: number) => `opacity: ${t}; transform: translateX(${u * 48}px);` };
    const dx = from.left - to.left, dy = from.top - to.top;
    const sx = from.width / to.width, sy = from.height / to.height;
    return {
      delay, duration: 560, easing: cubicOut,
      css: (t: number, u: number) => `transform-origin: 0 0; opacity: ${0.4 + 0.6 * t};`
        + `transform: translate(${dx * u}px, ${dy * u}px) scale(${sx + (1 - sx) * t}, ${sy + (1 - sy) * t});`
    };
  }
  const fade = (_node: Element) => ({ duration: reduced ? 0 : 260, css: (t: number) => `opacity: ${t};` });
</script>

<section class="nav" aria-label="stream {stream}: {titles[action]}">
  <div class="head" transition:fade|global>
    <span class="title">stream {stream}: {titles[action]}</span>
    <StaticButton keys="escape" on_close={onback}>back</StaticButton>
  </div>
  <div class="column">
    {#if action === 'insert'}
      <div class="pick gap" transition:fade|global><Button on_close={() => onpick(0)}>insert</Button></div>
      <span class="line" transition:fade|global></span>
    {/if}
    {#each clocks as clock, index (clock.id)}
      {#if action !== 'insert'}
        <div class="pick" transition:fade|global>
          <Button on_close={() => onpick(index)} disabled={action === 'delete' && clocks.length <= 1}>{verbs[action]}</Button>
        </div>
      {:else}
        <span class="pick"></span>
      {/if}
      <div class="clock" class:current={index === current} transition:drum|global={{ id: clock.id, index }}>
        <span class="number">{index + 1}</span>
        <span class="glyph">{clock.kind === 'down' ? '↓' : '↑'}</span>
        <span class="what">{describe_clock(clock)}</span>
        {#if index === current}<span class="now">{reading(clock, offset)}</span>{/if}
      </div>
      {#if action === 'insert'}
        <div class="pick gap" transition:fade|global><Button on_close={() => onpick(index + 1)}>insert</Button></div>
        <span class="line" transition:fade|global></span>
      {/if}
    {/each}
  </div>
</section>

<style>
  .nav { padding: calc(var(--min-box) * 0.15) 0 calc(var(--min-box) * 0.3); }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--min-box) * 0.2) calc(var(--min-box) * 0.4);
    margin-bottom: calc(var(--min-box) * 0.25);
  }
  .title { font-weight: 600; }
  .column {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: center;
    column-gap: calc(var(--min-box) * 0.4);
    row-gap: calc(var(--min-box) * 0.12);
    max-width: calc(var(--min-box) * 22);
  }
  .pick { display: flex; align-items: center; min-height: calc(var(--min-box) * 0.6); }
  .gap { min-height: 0; }
  .line {
    height: 0;
    border-top: 2px solid color-mix(in srgb, var(--primary) 70%, transparent);
  }
  .clock {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--min-box) * 0.15) calc(var(--min-box) * 0.3);
    min-height: calc(var(--min-box) * 1.05);
    box-sizing: border-box;
    padding: calc(var(--min-box) * 0.15) calc(var(--min-box) * 0.4);
    border: 1px solid color-mix(in srgb, var(--tertiary) 45%, transparent);
    border-radius: calc(var(--min-box) * 0.12);
    background: color-mix(in srgb, var(--tertiary) 10%, var(--background));
    font-variant-numeric: tabular-nums;
  }
  .clock.current {
    border-color: var(--primary);
    background: color-mix(in srgb, var(--primary) 12%, var(--background));
  }
  .number, .glyph { color: var(--tertiary); }
  .now { margin-left: auto; color: var(--primary); font-weight: 600; }
  .pick :global(button:disabled) { opacity: 0.35; }
</style>
