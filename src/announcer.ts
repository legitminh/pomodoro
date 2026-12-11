// Clock changes are announced one at a time: each entry plays (sound, voice, notification) and
// the next waits until it has finished. The queue is bounded so a burst of changes, or a tab that
// slept through many, cannot pile up: past the limit the oldest waiting entries are dropped.
export type Entry = { title: string; body: string; speech: string[] };

/** Most entries waiting at once. */
export const QUEUE_LIMIT = 4;
/** Quiet time between two entries. */
const GAP_MS = 700;
/** Give up waiting on an entry that never reports it finished (e.g. speech cancelled). */
const STUCK_MS = 20_000;

export function create_announcer(play: (entry: Entry) => Promise<void>) {
  let queue: Entry[] = [];
  let playing: { since: number; done: number | null } | null = null;

  /** Start the next entry once the current one is done. Called often (also from the background ticker). */
  function pump() {
    const now = Date.now();
    if (playing) {
      const finished = playing.done !== null ? now >= playing.done + GAP_MS : now - playing.since > STUCK_MS;
      if (!finished) return;
      playing = null;
    }
    const entry = queue.shift();
    if (!entry) return;
    const current = (playing = { since: now, done: null as number | null });
    void play(entry).catch(() => {}).finally(() => { current.done = Date.now(); pump(); });
  }

  return {
    push(entry: Entry) {
      queue.push(entry);
      if (queue.length > QUEUE_LIMIT) queue = queue.slice(-QUEUE_LIMIT);
      pump();
    },
    pump,
    clear() { queue = []; }
  };
}
