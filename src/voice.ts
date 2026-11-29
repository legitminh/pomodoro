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

export function say(text: string) {
  if (!voice_supported()) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = english_voice();
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? 'en-US';
  speechSynthesis.speak(utterance);
}

/** "28 minute timer ended. 4 minute timer starting." */
export const announce = (ended: number, starting: number) =>
  say(`${spoken(ended)} timer ended. ${spoken(starting)} timer starting.`);
