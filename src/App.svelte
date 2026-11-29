<script lang="ts">
  import { onMount } from 'svelte';
  import {
    Keyflow, Button, SubKeyframe, keypath_visibility, min_box, set_theme_id, state_theme, themes
  } from '@legitminh/keyflow';
  import '@legitminh/keyflow/styles.css';
  import ClockRow from './ClockRow.svelte';
  import { clock_start, config_search, countdown, describe, locate, read_config, DEFAULT_CLOCKS } from './config';
  import { audio, audio_ready, cancel_rings, ring_now, schedule_rings } from './bell';

  const PREFIX = 'pomodoro:';
  // Phones get a smaller first-run box so the toolbar and a clock fit on screen.
  const DEFAULT_BOX = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 600px)').matches ? 32 : 40;
  const DEFAULT_THICKNESS = 4;

  // ---- state (mirrored into the URL) ----
  const initial = read_config();
  let next_id = 0;
  let clocks = $state(initial.clocks.map((seconds) => ({ id: next_id++, seconds })));
  /** Unix seconds the cycle started, while running. */
  let start = $state<number | null>(initial.start);
  /** Seconds into the cycle, while paused. */
  let paused = $state<number | null>(initial.paused);
  let now = $state(Date.now());

  const durations = $derived(clocks.map((clock) => clock.seconds));
  const running = $derived(start !== null);
  const elapsed = $derived(start !== null ? Math.max(0, now / 1000 - start) : (paused ?? 0));
  const position = $derived(locate(durations, elapsed));
  const remaining = $derived(Math.max(0, (durations[position.index] ?? 0) - position.offset));
  const progress = $derived(durations[position.index] ? position.offset / durations[position.index] : 0);

  $effect(() => {
    const search = config_search({ clocks: durations, start, paused: paused === null ? null : Math.floor(paused) });
    if (search !== location.search) history.replaceState(history.state, '', search + location.hash);
  });

  $effect(() => {
    document.title = running
      ? `${countdown(remaining)} · clock ${position.index + 1} · pomodoro`
      : 'pomodoro';
  });

  // ---- controls ----
  function play() {
    audio();
    request_notifications();
    start = Math.round(Date.now() / 1000 - (paused ?? 0));
    paused = null;
    view = null;
  }
  function pause() {
    paused = elapsed;
    start = null;
  }
  function restart() {
    if (running) start = Math.round(Date.now() / 1000);
    else paused = null;
    view = null;
  }

  /** Apply a clock-list edit while keeping the same clock at the same point in its countdown. */
  function edit(change: () => void, keep: (index: number) => number) {
    const from = position;
    change();
    if (start === null && paused === null) return;
    const list = clocks.map((clock) => clock.seconds);
    const index = Math.min(Math.max(0, keep(from.index)), list.length - 1);
    const offset = keep(from.index) === from.index ? Math.min(from.offset, Math.max(0, list[index] - 1)) : 0;
    const at = clock_start(list, index) + offset;
    if (start !== null) start = Math.round(Date.now() / 1000 - at);
    else paused = at;
  }
  function set_seconds(id: number, seconds: number) {
    edit(() => { const clock = clocks.find((c) => c.id === id); if (clock) clock.seconds = seconds; }, (i) => i);
  }
  function add_clock() {
    const seconds = durations.at(-1) ?? DEFAULT_CLOCKS[0];
    edit(() => clocks.push({ id: next_id++, seconds }), (i) => i);
    view = clocks.length - 1;
  }
  function remove_clock(id: number) {
    const removed = clocks.findIndex((c) => c.id === id);
    edit(() => clocks.splice(removed, 1), (i) => (i === removed ? (removed >= clocks.length ? 0 : removed) : i > removed ? i - 1 : i));
    if (view !== null) view = Math.min(view, clocks.length - 1);
  }

  let copied = $state(false);
  async function copy_link() {
    try {
      await navigator.clipboard.writeText(location.href);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch { /* clipboard blocked: the address bar still holds the link */ }
  }

  // ---- notifications ----
  let permission = $state<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );
  function request_notifications() {
    if (permission !== 'default') return;
    void Notification.requestPermission().then((p) => (permission = p));
  }
  function notify(done: number, next: number) {
    if (permission !== 'granted') return;
    try {
      new Notification(`${describe(durations[done])} clock ran out`, {
        body: `starting the ${describe(durations[next])} clock now`,
        tag: 'pomodoro'
      });
    } catch { /* some mobile browsers only allow notifications from a service worker */ }
  }

  // ---- ticking, rings and transitions ----
  let last: { cycle: number; index: number } | null = null;
  let scheduled_until = 0;
  let schedule_key = '';

  /** Wall-clock times (ms) of the clock changes in the next hour. */
  function upcoming(): number[] {
    if (start === null) return [];
    const list = durations, total = list.reduce((a, b) => a + b, 0);
    if (total <= 0) return [];
    const horizon = Date.now() + 3600_000, times: number[] = [];
    const from = locate(list, Date.now() / 1000 - start);
    let at = start + from.cycle * total + clock_start(list, from.index);
    for (let i = from.index, guard = 0; guard < 500; guard++) {
      at += list[i];
      i = (i + 1) % list.length;
      const ms = at * 1000;
      if (ms > horizon) break;
      if (ms > Date.now() && times.at(-1) !== ms) times.push(ms);
    }
    return times;
  }

  function tick() {
    now = Date.now();
    // Keep the next hour of rings queued on the audio clock.
    const key = `${start}|${durations.join(',')}|${audio_ready()}`;
    if (key !== schedule_key || now > scheduled_until - 600_000) {
      schedule_key = key;
      scheduled_until = now + 3600_000;
      if (start === null) cancel_rings();
      else schedule_rings(upcoming());
    }
    if (start === null) { last = null; return; }
    const here = { cycle: position.cycle, index: position.index };
    if (last && (last.cycle !== here.cycle || last.index !== here.index)) {
      if (!audio_ready()) ring_now();
      notify(last.index, here.index);
      view = null;
    }
    last = here;
  }

  onMount(() => {
    let frame = 0;
    const loop = () => { tick(); frame = requestAnimationFrame(loop); };
    loop();
    // rAF stops in background tabs; the interval keeps transitions and notifications going.
    const interval = setInterval(tick, 500);
    // Browsers only start audio after a gesture, so a running link opened fresh unlocks on first input.
    const unlock = () => audio();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(interval);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  });

  // Editing a clock re-bases the timeline; don't treat that as a clock running out.
  $effect(() => { void durations; void start; last = null; });

  // ---- roller ----
  /** Row the user rolled to; null follows the current clock. */
  let view = $state<number | null>(null);
  const center = $derived(Math.min(view ?? position.index, clocks.length - 1));
  let drum_height = $state(0);
  let row_heights = $state<number[]>([]);
  const pitch = $derived(Math.max(min_box.value * 1.5, ...row_heights.slice(0, clocks.length).map((h) => h ?? 0)) + min_box.value * 0.3);
  const radius = $derived(Math.max(pitch * 1.5, drum_height / 2 - pitch / 2));

  function placement(index: number) {
    const angle = ((index - center) * pitch) / radius;
    const hidden = Math.abs(angle) >= Math.PI / 2;
    const clamped = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, angle));
    const depth = Math.cos(clamped);
    return {
      hidden,
      style: `transform: translateY(calc(-50% + ${radius * Math.sin(clamped)}px)) scale(${0.35 + 0.65 * depth});`
        + `opacity: ${hidden ? 0 : 0.2 + 0.8 * depth ** 2}; z-index: ${100 - Math.abs(index - center)};`
    };
  }
  const roll = (by: number) => (view = Math.max(0, Math.min(clocks.length - 1, center + by)));

  let wheel_at = 0;
  function on_wheel(event: WheelEvent) {
    event.preventDefault();
    if (Math.abs(event.deltaY) < 4 || Date.now() - wheel_at < 120) return;
    wheel_at = Date.now();
    roll(event.deltaY > 0 ? 1 : -1);
  }
  let touch_y: number | null = null;
  function on_touchmove(event: TouchEvent) {
    const y = event.touches[0]?.clientY;
    if (y === undefined || touch_y === null) return;
    if (Math.abs(y - touch_y) > pitch * 0.6) { roll(y < touch_y ? 1 : -1); touch_y = y; }
  }

  // ---- app settings ----
  const read_thickness = () => {
    try { const n = Number(localStorage.getItem(PREFIX + 'line_thickness')); return n >= 1 && n <= 24 ? n : DEFAULT_THICKNESS; }
    catch { return DEFAULT_THICKNESS; }
  };
  let thickness = $state(read_thickness());
  function set_thickness(px: number) {
    thickness = Math.max(1, Math.min(24, Math.round(px)));
    try { localStorage.setItem(PREFIX + 'line_thickness', String(thickness)); } catch { /* storage blocked */ }
  }
  const scale_box = (factor: number) => min_box.set(Math.min(128, Math.max(24, Math.round(min_box.value * factor))));
  const theme_ids: (number | 'system')[] = [...themes.map((_, i) => i), 'system'];
  const mark = (on: boolean) => (on ? ' ✓' : '');
</script>

<Keyflow options={{ storagePrefix: PREFIX, keypathVisible: 'auto', themeId: 'system', minBox: DEFAULT_BOX, lockstep: false }}>
  <div class="app">
    <header class="toolbar">
      <span class="title">pomodoro</span>
      {#if running}
        <Button on_close={pause}>pause</Button>
      {:else}
        <Button on_close={play}>{paused ? 'resume' : 'start'}</Button>
      {/if}
      <Button on_close={restart}>restart</Button>
      <Button on_close={add_clock}>add clock</Button>
      <Button on_close={() => roll(-1)}>roll up</Button>
      <Button on_close={() => roll(1)}>roll down</Button>
      <Button on_close={copy_link}>{copied ? 'copied' : 'copy link'}</Button>
      {#if permission === 'default'}
        <Button on_close={request_notifications}>allow notifications</Button>
      {/if}
      <SubKeyframe label="settings" presentation="overlay">
        {#snippet children()}
          <section class="settings">
            <h2>theme</h2>
            <div class="row">
              {#each theme_ids as id (id)}
                <Button on_close={() => set_theme_id(id)}>
                  {id === 'system' ? 'system' : themes[id].name}{mark(state_theme.theme_id === id)}
                </Button>
              {/each}
            </div>
            <h2>keypaths</h2>
            <div class="row">
              <Button on_close={() => keypath_visibility.set(true)}>shown{mark(keypath_visibility.visible)}</Button>
              <Button on_close={() => keypath_visibility.set(false)}>hidden{mark(!keypath_visibility.visible)}</Button>
            </div>
            <h2>box size</h2>
            <div class="row">
              <Button on_close={() => scale_box(0.75)}>× 0.75</Button>
              <span class="value">{min_box.value} px</span>
              <Button on_close={() => scale_box(1.25)}>× 1.25</Button>
              <Button on_close={() => min_box.set(DEFAULT_BOX)}>reset size</Button>
            </div>
            <h2>progress line thickness</h2>
            <div class="row">
              <Button on_close={() => set_thickness(thickness - 1)}>thinner</Button>
              <span class="value">{thickness} px</span>
              <Button on_close={() => set_thickness(thickness + 1)}>thicker</Button>
              <Button on_close={() => set_thickness(DEFAULT_THICKNESS)}>reset thickness</Button>
            </div>
            <h2>sound and notifications</h2>
            <div class="row">
              <Button on_close={ring_now}>test ring</Button>
              {#if permission === 'default'}
                <Button on_close={request_notifications}>allow notifications</Button>
              {:else}
                <span class="value">notifications {permission === 'granted' ? 'allowed' : permission === 'denied' ? 'blocked in browser settings' : 'not supported'}</span>
              {/if}
            </div>
          </section>
        {/snippet}
      </SubKeyframe>
    </header>

    <main class="drum" bind:clientHeight={drum_height} onwheel={on_wheel}
      ontouchstart={(e) => (touch_y = e.touches[0]?.clientY ?? null)} ontouchmove={on_touchmove} ontouchend={() => (touch_y = null)}>
      <div class="guide" aria-hidden="true"></div>
      {#each clocks as clock, index (clock.id)}
        {@const place = placement(index)}
        <div class="slot" class:hidden={place.hidden} style={place.style} bind:offsetHeight={row_heights[index]}>
          <ClockRow {index} seconds={clock.seconds} current={index === position.index}
            progress={index === position.index ? progress : 0} {remaining} {thickness}
            can_remove={clocks.length > 1}
            onchange={(seconds) => set_seconds(clock.id, seconds)}
            onremove={() => remove_clock(clock.id)}
            onfocus={() => (view = index)} />
        </div>
      {/each}
    </main>
  </div>
</Keyflow>

<style>
  :global(html), :global(body) { margin: 0; height: 100%; overflow: hidden; background: var(--background); }
  .app {
    display: flex;
    flex-direction: column;
    height: 100dvh;
  }
  .toolbar {
    position: sticky;
    top: 0;
    z-index: 200;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--min-box) * 0.2) calc(var(--min-box) * 0.4);
    padding: calc(var(--min-box) * 0.25) 16px;
    border-bottom: 1px solid color-mix(in srgb, var(--tertiary) 35%, transparent);
    background: var(--background);
  }
  .title { font-weight: 600; margin-right: calc(var(--min-box) * 0.2); }
  .drum {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    touch-action: none;
  }
  .guide {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(var(--background), transparent 30%, transparent 70%, var(--background));
    z-index: 150;
    opacity: 0.6;
  }
  .slot {
    position: absolute;
    top: 50%;
    left: 16px;
    right: 16px;
    max-width: calc(var(--min-box) * 22);
    margin: 0 auto;
    transform-origin: center center;
    transition: transform 450ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity 450ms;
  }
  .slot.hidden { pointer-events: none; }
  @media (prefers-reduced-motion: reduce) { .slot { transition: none; } }
  .settings { padding: 0 16px calc(var(--min-box) * 0.5); }
  .settings h2 { font-size: 1em; font-weight: 600; margin: calc(var(--min-box) * 0.5) 0 calc(var(--min-box) * 0.15); }
  .settings .row { display: flex; flex-wrap: wrap; align-items: center; gap: calc(var(--min-box) * 0.2) calc(var(--min-box) * 0.4); }
  .value { color: var(--tertiary); font-variant-numeric: tabular-nums; }
</style>
