// OS notifications. A service worker shows them where one is available (some browsers only allow
// notifications from a worker); otherwise the page's Notification constructor is used.
type Permission = NotificationPermission | 'unsupported';

export const supported = () => typeof Notification !== 'undefined';
export const permission = (): Permission => (supported() ? Notification.permission : 'unsupported');

let worker: Promise<ServiceWorkerRegistration | null> | null = null;
function registration() {
  worker ??= 'serviceWorker' in navigator
    ? navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).catch(() => null)
    : Promise.resolve(null);
  return worker;
}

export async function request(): Promise<Permission> {
  if (!supported()) return 'unsupported';
  void registration();
  if (Notification.permission !== 'default') return Notification.permission;
  return Notification.requestPermission();
}

/** Calls `onchange` when the user changes the permission in browser settings. */
export function watch_permission(onchange: (value: Permission) => void) {
  void navigator.permissions?.query({ name: 'notifications' }).then((status) => {
    status.onchange = () => onchange(permission());
  }).catch(() => {});
}

export async function show(title: string, body: string) {
  if (permission() !== 'granted') return false;
  // `renotify` makes each one alert again even though the shared tag replaces the previous banner.
  const options = { body, tag: 'pomodoro', renotify: true, icon: './icon.svg' } as NotificationOptions;
  try {
    const reg = await registration();
    if (reg) { await reg.showNotification(title, options); return true; }
  } catch { /* fall back to the page constructor */ }
  try { new Notification(title, options); return true; } catch { return false; }
}

// Timers in a worker keep running on time in background tabs, where the page's own timers
// are throttled to once a minute.
export function background_ticker(callback: () => void, ms: number) {
  try {
    const source = `setInterval(() => postMessage(0), ${ms});`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const ticker = new Worker(url);
    URL.revokeObjectURL(url);
    ticker.onmessage = callback;
    return () => ticker.terminate();
  } catch {
    const id = setInterval(callback, ms);
    return () => clearInterval(id);
  }
}
