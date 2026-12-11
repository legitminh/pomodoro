<script lang="ts">
  import { onMount, tick as settle } from 'svelte';
  import {
    Keyflow, Document, Button, SubKeyframe, InputFrame, create_input_frame, input_frame_manager,
    keypath_visibility, min_box, set_theme_id, state_theme, themes
  } from '@legitminh/keyflow';
  import '@legitminh/keyflow/styles.css';
  import Cylinder from './Cylinder.svelte';
  import StreamNav, { type Action } from './StreamNav.svelte';
  import ClockEditor from './ClockEditor.svelte';
  import {
    type Clock, clock_start, config_search, describe, describe_clock, locate, read_config, reading, span,
    total_span, NEW_CLOCK
  } from './config';
  import { audio, ring_now, RING_MS } from './bell';
  import * as notifications from './notify';
  import { say, spoken_clock, voice_supported } from './voice';
  import { create_announcer, type Entry } from './announcer';

  const PREFIX = 'pomodoro:';
  // Phones get a smaller first-run box so the toolbar and a stream fit on screen.
  const DEFAULT_BOX = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 600px)').matches ? 32 : 40;
  const DEFAULT_THICKNESS = 3;
  const DEFAULT_VISIBLE = 3600;
  /** How long the cylinder takes to turn to a skipped-to clock. */
  const TURN_MS = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900;

  // ---- state (mirrored into the URL) ----
  type LiveClock = Clock & { id: number };
  type LiveStream = { id: number; clocks: LiveClock[]; shift: number };
  const initial = read_config();
  let next_id = 0;
  const live_clock = (clock: Clock): LiveClock => ({ id: next_id++, kind: clock.kind, seconds: clock.seconds });
  let streams = $state<LiveStream[]>(initial.streams.map((stream) => ({
    id: next_id++, clocks: stream.clocks.map(live_clock), shift: stream.shift
  })));
  /** Unix seconds every stream started, while running. */
  let start = $state<number | null>(initial.start);
  /** Seconds elapsed, while paused. */
  let paused = $state<number | null>(initial.paused);
  let now = $state(Date.now());

  const running = $derived(start !== null);
  const elapsed = $derived(start !== null ? Math.max(0, now / 1000 - start) : (paused ?? 0));
  /** Each stream's place in time. */
  const live = $derived(streams.map((stream) => {
    const spans = stream.clocks.map(span);
    const at = elapsed + stream.shift;
    return { spans, at, position: locate(spans, at) };
  }));

  const search = $derived(config_search({
    streams: streams.map((stream) => ({ clocks: stream.clocks, shift: stream.shift })),
    start, paused: paused === null ? null : Math.floor(paused)
  }));
  $effect(() => {
    if (search !== location.search) history.replaceState(history.state, '', search + location.hash);
  });

  $effect(() => {
    const first = streams[0], place = live[0];
    const clock = first?.clocks[place?.position.index ?? 0];
    document.title = running && clock ? `${reading(clock, place.position.offset)} · pomodoro` : 'pomodoro';
  });

  // ---- turning the cylinder ----
  /** A slice still turning toward a skip: its front lags `from` seconds behind its stream's time. */
  let turns = $state<Record<number, { from: number; at: number }>>({});
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  function view_of(index: number) {
    const turn = turns[streams[index].id], at = live[index].at;
    if (!turn || !TURN_MS) return at;
    const t = Math.min(1, (now - turn.at) / TURN_MS);
    return at + turn.from * (1 - ease(t));
  }
  /** Seconds to add to a stream's shift so it reads `target` now, kept small for looping streams. */
  function shift_for(spans: number[], target: number) {
    let shift = Math.ceil(target - elapsed);
    const total = total_span(spans);
    if (Number.isFinite(total) && total > 0) shift = ((shift % total) + total) % total;
    return shift;
  }
  /** Move stream `index` to read `target`, turning its slice forward to get there. */
  function move_stream(index: number, target: number) {
    const stream = streams[index], { spans, at } = live[index];
    stream.shift = shift_for(spans, target);
    const after = elapsed + stream.shift, total = total_span(spans);
    const ahead = Number.isFinite(total) && total > 0 ? (((after - at) % total) + total) % total : after - at;
    turns[stream.id] = { from: -ahead, at: Date.now() };
  }

  // ---- controls ----
  function play() {
    audio();
    request_notifications();
    start = Math.round(Date.now() / 1000 - (paused ?? 0));
    paused = null;
  }
  function pause() {
    paused = elapsed;
    start = null;
  }
  /** Every stream back to the start of its first clock. */
  function restart() {
    const was = live.map((place) => place.at);
    if (running) start = Math.round(Date.now() / 1000);
    else paused = null;
    streams.forEach((stream, index) => {
      const total = total_span(live[index].spans);
      const ahead = Number.isFinite(total) && total > 0 ? (total - (((was[index] % total) + total) % total)) % total : -was[index];
      stream.shift = 0;
      turns[stream.id] = { from: -ahead, at: Date.now() };
    });
  }

  /** Apply a clock-list edit while keeping the same clock at the same point in its run. */
  function edit_stream(index: number, change: (stream: LiveStream) => void) {
    const stream = streams[index], from = live[index].position, id = stream.clocks[from.index]?.id;
    change(stream);
    const spans = stream.clocks.map(span);
    let at = stream.clocks.findIndex((clock) => clock.id === id), offset = from.offset;
    // The running clock was removed: carry on from the start of the one that took its place.
    if (at < 0) { at = Math.min(from.index, stream.clocks.length - 1); offset = 0; }
    offset = Math.min(offset, Math.max(0, spans[at] - 1));
    stream.shift = shift_for(spans, clock_start(spans, at) + offset);
  }
  function set_clock(stream_index: number, id: number, clock: Clock) {
    edit_stream(stream_index, (stream) => {
      const target = stream.clocks.find((c) => c.id === id);
      if (target) { target.kind = clock.kind; target.seconds = clock.seconds; }
    });
  }
  function insert_clock(stream_index: number, at: number) {
    const clock = live_clock(NEW_CLOCK);
    edit_stream(stream_index, (stream) => stream.clocks.splice(at, 0, clock));
    open_editor(stream_index, clock.id);
  }
  function delete_clock(stream_index: number, at: number) {
    if (streams[stream_index].clocks.length <= 1) return;
    edit_stream(stream_index, (stream) => stream.clocks.splice(at, 1));
  }
  function skip_to(stream_index: number, at: number) {
    move_stream(stream_index, clock_start(live[stream_index].spans, at));
  }
  function add_stream() {
    const clock = live_clock(NEW_CLOCK);
    const stream: LiveStream = { id: next_id++, clocks: [clock], shift: 0 };
    stream.shift = shift_for([span(clock)], 0);
    streams.push(stream);
    open_editor(streams.length - 1, clock.id);
  }
  function remove_stream(index: number) {
    if (streams.length > 1) streams.splice(index, 1);
  }

  // ---- views: normal, nav (pick a clock or a gap) and edit ----
  // Each is its own input frame, so only the open view's keys respond.
  type Mode = { kind: 'nav'; stream: number; action: Action } | { kind: 'edit'; stream: number; clock: number };
  let mode = $state<Mode | null>(null);
  const nav_frame = create_input_frame({ name: 'pick a clock' });
  const edit_frame = create_input_frame({ name: 'edit clock' });
  const mode_index = $derived(mode ? streams.findIndex((s) => s.id === mode!.stream) : -1);
  const cylinders: Record<number, Cylinder> = $state({});
  const sections: Record<number, HTMLElement> = $state({});

  function close_view() {
    if (mode?.kind === 'nav') input_frame_manager.pop();
    if (mode?.kind === 'edit') input_frame_manager.pop();
    mode = null;
  }
  async function reveal(stream_id: number) {
    await settle();
    sections[stream_id]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function open_nav(index: number, action: Action) {
    close_view();
    mode = { kind: 'nav', stream: streams[index].id, action };
    input_frame_manager.push(nav_frame);
    void reveal(streams[index].id);
  }
  function open_editor(index: number, clock: number) {
    close_view();
    mode = { kind: 'edit', stream: streams[index].id, clock };
    input_frame_manager.push(edit_frame);
    void reveal(streams[index].id);
  }
  function pick(index: number) {
    if (mode?.kind !== 'nav') return;
    const action = mode.action, stream_index = mode_index;
    if (action === 'insert') { insert_clock(stream_index, index); return; }
    close_view();
    if (action === 'delete') delete_clock(stream_index, index);
    else if (action === 'edit') open_editor(stream_index, streams[stream_index].clocks[index].id);
    else skip_to(stream_index, index);
  }
  function add_clock(index: number) {
    const clock = live_clock(NEW_CLOCK);
    edit_stream(index, (stream) => stream.clocks.push(clock));
    open_editor(index, clock.id);
  }

  let copied = $state(false);
  async function copy_link() {
    try {
      await navigator.clipboard.writeText(location.href);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch { /* clipboard blocked: the address bar still holds the link */ }
  }

  // ---- notifications and sound, one at a time ----
  let permission = $state(notifications.permission());
  function request_notifications() {
    void notifications.request().then((p) => (permission = p));
  }
  let test_result = $state('');
  async function test_notification() {
    permission = await notifications.request();
    const shown = await notifications.show('notifications work', 'you will get one like this whenever a clock runs out');
    test_result = shown ? 'sent: if nothing appeared, allow your browser in your OS notification settings' : 'could not send';
  }
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  function sound_only(entry: Entry) {
    return sound === 'voice' ? say(...entry.speech) : (ring_now(), wait(RING_MS));
  }
  const announcer = create_announcer((entry) => {
    void notifications.show(entry.title, entry.body);
    return sound_only(entry);
  });
  function announce(stream_index: number, ended: Clock, starting: Clock) {
    const many = streams.length > 1, name = `stream ${stream_index + 1}`;
    announcer.push({
      title: `${describe_clock(ended)} ended`,
      body: `${many ? name + ': ' : ''}starting the ${describe_clock(starting)} now`,
      speech: [`${many ? name + '. ' : ''}${spoken_clock(ended)} ended.`, `${spoken_clock(starting)} starting.`]
    });
  }

  // ---- ticking and transitions ----
  /** Last clock seen per stream id, to spot a clock running out. */
  let last = new Map<number, { cycle: number; index: number }>();

  function tick() {
    now = Date.now();
    announcer.pump();
    if (start === null) { last.clear(); return; }
    streams.forEach((stream, index) => {
      const { cycle, index: at } = live[index].position, before = last.get(stream.id);
      if (before && (before.cycle !== cycle || before.index !== at)) {
        const ended = stream.clocks[(at - 1 + stream.clocks.length) % stream.clocks.length];
        if (ended && stream.clocks[at]) announce(index, ended, stream.clocks[at]);
      }
      last.set(stream.id, { cycle, index: at });
    });
  }

  // Editing clocks, skipping or restarting moves streams on purpose; don't treat it as a clock running out.
  $effect(() => { void search; last = new Map(); });

  onMount(() => {
    let frame = 0;
    const loop = () => { tick(); frame = requestAnimationFrame(loop); };
    loop();
    // rAF stops in background tabs; the worker ticker keeps transitions and notifications going.
    const stop_ticker = notifications.background_ticker(tick, 500);
    notifications.watch_permission((p) => (permission = p));
    if (permission === 'granted') void notifications.request();
    // Browsers only start audio after a gesture, so a running link opened fresh unlocks on first input.
    const unlock = () => audio();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      cancelAnimationFrame(frame);
      stop_ticker();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  });

  // ---- app settings ----
  const read_number = (key: string, fallback: number, min: number, max: number) => {
    try { const n = Number(localStorage.getItem(PREFIX + key)); return n >= min && n <= max ? n : fallback; }
    catch { return fallback; }
  };
  const store = (key: string, value: string) => {
    try { localStorage.setItem(PREFIX + key, value); } catch { /* storage blocked */ }
  };
  let thickness = $state(read_number('line_thickness', DEFAULT_THICKNESS, 1, 24));
  function set_thickness(px: number) {
    thickness = Math.max(1, Math.min(24, Math.round(px)));
    store('line_thickness', String(thickness));
  }
  /** Seconds that fit across the front of the cylinder. */
  let visible = $state(read_number('visible_seconds', DEFAULT_VISIBLE, 300, 86400));
  function set_visible(seconds: number) {
    visible = Math.max(300, Math.min(86400, Math.round(seconds)));
    store('visible_seconds', String(visible));
  }

  type Sound = 'ring' | 'voice';
  const read_sound = (): Sound => {
    try { return localStorage.getItem(PREFIX + 'sound') === 'voice' && voice_supported() ? 'voice' : 'ring'; }
    catch { return 'ring'; }
  };
  /** What plays when a clock runs out: a bell, or a spoken "x ended, y starting". */
  let sound = $state<Sound>(read_sound());
  function set_sound(next: Sound) {
    sound = next;
    store('sound', next);
    test_sound();
  }
  function test_sound() {
    const stream = streams[0], at = live[0].position.index;
    const ended = stream.clocks[at], starting = stream.clocks[(at + 1) % stream.clocks.length];
    void sound_only({ title: '', body: '', speech: [`${spoken_clock(ended)} ended.`, `${spoken_clock(starting)} starting.`] });
  }
  const scale_box = (factor: number) => min_box.set(Math.min(128, Math.max(24, Math.round(min_box.value * factor))));
  const theme_ids: (number | 'system')[] = [...themes.map((_, i) => i), 'system'];
  const mark = (on: boolean) => (on ? ' ✓' : '');
  // Keyflow's built-in theme names are the old site's toggle labels ("dark" is the light palette),
  // so label each theme by the scheme it actually applies.
  const theme_label = (id: number) => themes[id].colorScheme ?? themes[id].name;
</script>

<Keyflow options={{ storagePrefix: PREFIX, keypathVisible: 'auto', themeId: 'system', minBox: DEFAULT_BOX, lockstep: false }}>
  <div class="app">
    <header class="toolbar" inert={mode !== null}>
      <span class="title">pomodoro</span>
      {#if running}
        <Button on_close={pause}>pause</Button>
      {:else}
        <Button on_close={play}>{paused ? 'resume' : 'start'}</Button>
      {/if}
      <Button on_close={restart}>restart</Button>
      <Button on_close={add_stream}>+stream</Button>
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
                  {id === 'system' ? 'system' : theme_label(id)}{mark(state_theme.theme_id === id)}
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
            <h2>time across the cylinder</h2>
            <div class="row">
              <Button on_close={() => set_visible(visible / 2)}>zoom in</Button>
              <span class="value">{describe(visible)}</span>
              <Button on_close={() => set_visible(visible * 2)}>zoom out</Button>
              <Button on_close={() => set_visible(DEFAULT_VISIBLE)}>reset zoom</Button>
            </div>
            <h2>progress line thickness</h2>
            <div class="row">
              <Button on_close={() => set_thickness(thickness - 1)}>thinner</Button>
              <span class="value">{thickness} px</span>
              <Button on_close={() => set_thickness(thickness + 1)}>thicker</Button>
              <Button on_close={() => set_thickness(DEFAULT_THICKNESS)}>reset thickness</Button>
            </div>
            <h2>sound when a clock runs out</h2>
            <div class="row">
              <Button on_close={() => set_sound('ring')}>ring{mark(sound === 'ring')}</Button>
              {#if voice_supported()}
                <Button on_close={() => set_sound('voice')}>voiced announcement{mark(sound === 'voice')}</Button>
              {/if}
              <Button on_close={test_sound}>test sound</Button>
            </div>
            <h2>notifications</h2>
            <div class="row">
              <Button on_close={test_notification}>test notification</Button>
              <span class="value">notifications {permission === 'granted' ? 'allowed' : permission === 'denied' ? 'blocked: allow them in this site\'s browser settings' : permission === 'default' ? 'not allowed yet' : 'not supported'}</span>
            </div>
            {#if test_result}<p class="value">{test_result}</p>{/if}
          </section>
        {/snippet}
      </SubKeyframe>
    </header>

    <Document>
      <div class="streams">
        {#each streams as stream, index (stream.id)}
          {@const place = live[index]}
          {@const here = mode !== null && mode.stream === stream.id}
          {@const navigating = here && mode?.kind === 'nav'}
          <section class="stream" class:navigating bind:this={sections[stream.id]} inert={mode !== null && !here}
            aria-label="stream {index + 1}">
            <div class="tools" inert={here}>
              <span class="name">stream {index + 1}</span>
              <SubKeyframe label="config stream" presentation="inline" class="config">
                {#snippet children(menu)}
                  <span class="plain">clocks:</span>
                  <Button on_close={() => { menu.exit(); add_clock(index); }}>add</Button>
                  <Button on_close={() => { menu.exit(); open_nav(index, 'insert'); }}>insert</Button>
                  <Button on_close={() => { menu.exit(); open_nav(index, 'delete'); }} disabled={stream.clocks.length <= 1}>delete</Button>
                  <Button on_close={() => { menu.exit(); open_nav(index, 'edit'); }}>edit</Button>
                  <Button on_close={() => { menu.exit(); open_nav(index, 'skip'); }}>skip_to</Button>
                  <span class="plain">stream:</span>
                  <Button on_close={() => { menu.exit(); remove_stream(index); }} disabled={streams.length <= 1}>remove</Button>
                {/snippet}
              </SubKeyframe>
            </div>
            <div class="stage">
              <div class="drum" class:away={navigating}>
                <Cylinder bind:this={cylinders[stream.id]} clocks={stream.clocks} spans={place.spans}
                  elapsed={place.at} view={view_of(index)} {now} {visible} {thickness} />
              </div>
              {#if navigating && mode?.kind === 'nav'}
                <div class="nav">
                  <InputFrame frame={nav_frame}>
                    <StreamNav stream={index + 1} clocks={stream.clocks} action={mode.action}
                      current={place.position.index} offset={place.position.offset}
                      rect_of={(id) => cylinders[stream.id]?.clock_rects().get(id)}
                      onpick={pick} onback={close_view} />
                  </InputFrame>
                </div>
              {/if}
            </div>
            {#if here && mode?.kind === 'edit'}
              {@const clock_id = mode.clock}
              {@const at = stream.clocks.findIndex((c) => c.id === clock_id)}
              {#if at >= 0}
                <InputFrame frame={edit_frame}>
                  <ClockEditor stream={index + 1} index={at} clock={stream.clocks[at]}
                    onchange={(clock) => set_clock(index, clock_id, clock)} ondone={close_view} />
                </InputFrame>
              {/if}
            {/if}
          </section>
        {/each}
      </div>
    </Document>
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
    position: relative;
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
  .streams {
    display: flex;
    flex-direction: column;
    gap: calc(var(--min-box) * 0.35);
    padding: calc(var(--min-box) * 0.3) 16px calc(var(--min-box) * 1.5);
  }
  .stream { transition: opacity 250ms; }
  .stream[inert] { opacity: 0.45; }
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(var(--min-box) * 0.2) calc(var(--min-box) * 0.4);
    padding-bottom: calc(var(--min-box) * 0.1);
  }
  .name { color: var(--tertiary); font-weight: 600; }
  .plain { color: var(--tertiary); }
  /* The stream config menu opens in place, on the same row as its trigger. */
  .tools :global(.config) { display: contents; }
  .tools :global(.config .subkeyframe-panel) {
    flex: 1 1 20ch; min-width: 0; max-height: none !important; padding: 0 0 0 calc(var(--min-box) * 0.3);
    border: 0; border-left: 2px solid var(--primary); overflow: visible;
  }
  .tools :global(.config [data-keyflow-scroll-viewport]) { overflow: visible; }
  .tools :global(.config .subkeyframe-world) {
    flex-direction: row !important; flex-wrap: wrap; align-items: center; gap: calc(var(--min-box) * 0.2) calc(var(--min-box) * 0.4) !important;
  }
  .tools :global(button:disabled) { opacity: 0.35; }
  .stage { display: grid; }
  .stage > * { grid-area: 1 / 1; min-width: 0; }
  .drum { transition: opacity 300ms, filter 300ms; }
  .drum.away { opacity: 0; pointer-events: none; filter: blur(2px); }
  .settings { padding: 0 16px calc(var(--min-box) * 0.5); }
  .settings h2 { font-size: 1em; font-weight: 600; margin: calc(var(--min-box) * 0.5) 0 calc(var(--min-box) * 0.15); }
  .settings .row { display: flex; flex-wrap: wrap; align-items: center; gap: calc(var(--min-box) * 0.2) calc(var(--min-box) * 0.4); }
  .value { color: var(--tertiary); font-variant-numeric: tabular-nums; }
</style>
