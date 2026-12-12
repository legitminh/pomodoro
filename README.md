# pomodoro

A keyboard-first pomodoro clock built with [Keyflow](https://github.com/legitminh/keyflow) and Svelte 5.

Clocks run in **streams**. Each stream is a horizontal slice of a cylinder that turns as time passes: the red cursor at the front marks now and each clock's outline fills in as it runs. Streams loop on their own and don't have to line up. A longer clock is always wider, but widths level off: a clock of d seconds is `min + (max − min) · d / (d + τ)` wide, where max is half the slice (so the running clock is always in view, even an endless one), min is 8 boxes and τ is set in settings. Each label is printed on the drum at its clock's start and scrolls when it doesn't fit. Drag a slice sideways (or use a horizontal wheel / shift + wheel) to look ahead or back; it eases back to now.

A clock is a **countdown** (runs down from its time) or a **count up** (counts up and stops at its time, or runs without end if no time is set). When a clock ends, the next one in its stream starts. Announcements, rings and notifications are queued and play one at a time; if many pile up, only the latest few are kept.

The toolbar starts, pauses and restarts every stream at once, and **+stream** adds one. Above each slice, **config stream** opens `clocks: add · insert · delete · edit · skip_to`:

- **add** appends a clock and opens its edit view.
- **insert**, **delete**, **edit** and **skip_to** lay the stream out as a column; pick the gap or clock. skip_to turns the stream forward to the start of that clock.

Settings hold the theme, keypaths, box size, the clock width curve, line thickness, sound and notifications.

Everything is stored in the URL, so bookmark or copy the link to keep it:

| param | meaning |
| --- | --- |
| `s` | one per stream: its clocks in seconds, comma separated. `1680` counts down, `u1680` counts up to 1680 s, `u0` counts up without end. `~n` puts the stream n seconds ahead (`s=1680,240~300`) |
| `t` | unix time in seconds every stream started (while running) |
| `p` | seconds elapsed (while paused) |

With no parameters the page opens `?s=1680,240&s=u0`: a 28 + 4 minute countdown loop and an endless count up. Older `c=` links open as a single countdown stream.

```sh
pnpm install
pnpm dev
```

Pushing to `main` builds and deploys to GitHub Pages.
