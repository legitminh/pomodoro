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

/** Speak each sentence in turn with a clear pause between them. */
export function say(...sentences: string[]) {
  if (!voice_supported()) return;
  clearTimeout(pending);
  speechSynthesis.cancel();
  const next = (i: number) => {
    if (i >= sentences.length) return;
    const spoken = utterance(sentences[i]);
    spoken.onend = () => { pending = setTimeout(() => next(i + 1), SENTENCE_PAUSE_MS); };
    speechSynthesis.speak(spoken);
  };
  next(0);
}

/** "28 minute timer ended." … "4 minute timer starting." */
export const announce = (ended: number, starting: number) =>
  say(`${spoken(ended)} timer ended.`, `${spoken(starting)} timer starting.`);
