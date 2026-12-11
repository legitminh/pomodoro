<!--
  Edit view of one clock: its type (countdown or count up) and its time. A count up with no time
  set runs without end.
-->
<script lang="ts">
  import { StaticButton, SubKeyframe } from '@legitminh/keyflow';
  import DurationField from './DurationField.svelte';
  import { type Clock, type Kind } from './config';

  let { stream, index, clock, onchange, ondone }: {
    stream: number;
    index: number;
    clock: Clock;
    onchange: (clock: Clock) => void;
    ondone: () => void;
  } = $props();

  const h = $derived(Math.floor(clock.seconds / 3600));
  const m = $derived(Math.floor((clock.seconds % 3600) / 60));
  const s = $derived(clock.seconds % 60);
  const set = (hours: number, minutes: number, secs: number) =>
    onchange({ kind: clock.kind, seconds: hours * 3600 + minutes * 60 + secs });
  const kinds: { kind: Kind; label: string }[] = [{ kind: 'down', label: 'countdown' }, { kind: 'up', label: 'count up' }];
  const kind_label = (kind: Kind) => kinds.find((k) => k.kind === kind)!.label;
  const items = $derived(kinds.map(({ kind, label }) => ({
    id: kind, label: label + (clock.kind === kind ? ' ✓' : ''),
    on_select: () => onchange({ kind, seconds: clock.seconds })
  })));
  const hint = $derived(clock.kind === 'down' ? 'counts down to zero, then the next clock starts'
    : clock.seconds ? 'counts up, then stops and announces at this time'
    : 'no time set: counts up without end');
</script>

<section class="editor" aria-label="edit clock {index + 1} of stream {stream}">
  <div class="line">
    <span class="title">stream {stream}, clock {index + 1}</span>
    <StaticButton keys="escape" on_close={ondone}>done</StaticButton>
  </div>
  <div class="line">
    <span class="plain">type</span>
    <SubKeyframe label="type" presentation="inline" {items} class="type-menu">
      {#snippet triggerContent()}{kind_label(clock.kind)} ▾{/snippet}
    </SubKeyframe>
  </div>
  <div class="line">
    <span class="plain">{clock.kind === 'down' ? 'time' : 'stop at'}</span>
    <span class="fields">
      <DurationField value={h} max={99} label="hours" onchange={(v) => set(v, m, s)} /><span class="unit">h</span>
      <DurationField value={m} max={59} label="minutes" onchange={(v) => set(h, v, s)} /><span class="unit">m</span>
      <DurationField value={s} max={59} label="seconds" onchange={(v) => set(h, m, v)} /><span class="unit">s</span>
    </span>
  </div>
  <p class="hint">{hint}</p>
</section>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: calc(var(--min-box) * 0.2);
    max-width: calc(var(--min-box) * 22);
    margin-top: calc(var(--min-box) * 0.15);
    padding: calc(var(--min-box) * 0.3) calc(var(--min-box) * 0.4);
    border: 1px solid var(--primary);
    border-radius: calc(var(--min-box) * 0.12);
    background: color-mix(in srgb, var(--primary) 6%, var(--background));
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--min-box) * 0.2) calc(var(--min-box) * 0.4);
  }
  .title { font-weight: 600; }
  .plain { color: var(--tertiary); min-width: 6ch; }
  .fields { display: inline-flex; align-items: center; gap: calc(var(--min-box) * 0.1); font-variant-numeric: tabular-nums; }
  .unit { color: var(--tertiary); margin-right: calc(var(--min-box) * 0.15); }
  .hint { margin: 0; color: var(--tertiary); }
  .editor :global(.type-menu .subkeyframe-panel) {
    position: absolute;
    z-index: 300;
    top: 100%;
    left: 0;
    min-width: 12ch;
  }
</style>
