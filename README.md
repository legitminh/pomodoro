# pomodoro

A keyboard-first pomodoro clock built with [Keyflow](https://github.com/legitminh/keyflow) and Svelte 5.

Add as many clocks as you like. They run one after another in a loop: when a clock runs out, a bell rings, a notification is shown (if allowed) and the next clock starts right away. The current clock sits in the middle of a roller and its outline fills clockwise as it runs.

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
