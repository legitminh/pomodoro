// Spoken announcements with the browser's built-in English speech synthesis.
export const voice_supported = () => typeof speechSynthesis !== 'undefined';

/** `1680` → `28 minute`, `5400` → `1 hour 30 minute`: the form that reads well before "timer". */
export function spoken(seconds: number) {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  const parts = [h && `${h} hour`, m && `${m} minute`, s && `${s} second`].filter(Boolean);
  return parts.length ? parts.join(' ') : 'zero second';
}

function english_voice() {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
  const preferred = navigator.language.toLowerCase().startsWith('en') ? navigator.language.toLowerCase() : 'en-us';
  return voices.find((v) => v.lang.toLowerCase() === preferred && v.localService)
    ?? voices.find((v) => v.lang.toLowerCase() === preferred)
    ?? voices[0];
}

/** Pause between sentences; a period alone barely pauses in most voices. */
const SENTENCE_PAUSE_MS = 700;

function utterance(text: string) {
  const spoken = new SpeechSynthesisUtterance(text);
  const voice = english_voice();
  if (voice) spoken.voice = voice;
  spoken.lang = voice?.lang ?? 'en-US';
  return spoken;
}

let pending: ReturnType<typeof setTimeout> | undefined;
let finish: (() => void) | undefined;

/** Speak each sentence in turn with a clear pause between them; resolves when done or cut off. */
export function say(...sentences: string[]): Promise<void> {
  if (!voice_supported()) return Promise.resolve();
  clearTimeout(pending);
  finish?.();
  speechSynthesis.cancel();
  return new Promise((resolve) => {
    const done = (finish = () => { if (finish === done) finish = undefined; resolve(); });
    const next = (i: number) => {
      if (finish !== done) return;
      if (i >= sentences.length) { done(); return; }
      const spoken = utterance(sentences[i]);
      spoken.onend = () => { pending = setTimeout(() => next(i + 1), SENTENCE_PAUSE_MS); };
      spoken.onerror = () => done();
      speechSynthesis.speak(spoken);
    };
    next(0);
  });
}

/** `28 minute timer`, `28 minute count up`, `endless count up`. */
export const spoken_clock = (clock: { kind: 'down' | 'up'; seconds: number }) =>
  clock.kind === 'down' ? `${spoken(clock.seconds)} timer`
    : clock.seconds ? `${spoken(clock.seconds)} count up` : 'endless count up';
