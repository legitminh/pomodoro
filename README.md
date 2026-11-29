# pomodoro

A keyboard-first pomodoro clock built with [Keyflow](https://github.com/legitminh/keyflow) and Svelte 5.

Add as many clocks as you like. They run one after another in a loop: when a clock runs out, a bell rings, a notification is shown (if allowed) and the next clock starts right away. The current clock sits in the middle of a roller and its outline fills clockwise as it runs.

Press **edit clocks** (or click a clock) to switch into clock editing. The toolbar's keys are inactive while you edit, and only the clock in the middle of the roller can be edited. Use previous/next clock to pick one, then set its time, **start here** (move the cycle to the start of that clock), **move up**/**move down** or **remove** it. Escape or **back** returns to the toolbar.

Everything is stored in the URL, so bookmark or copy the link to keep it:

| param | meaning |
| --- | --- |
| `c` | clock durations in seconds, comma separated (`c=1680,240`) |
| `t` | unix time in seconds the cycle started (while running) |
| `p` | seconds into the cycle (while paused) |

```sh
pnpm install
pnpm dev
```

Pushing to `main` builds and deploys to GitHub Pages.
