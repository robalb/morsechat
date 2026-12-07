let registration: ServiceWorkerRegistration | undefined;

export const pwa = $state({ updateAvailable: false });

export async function registerServiceWorker() {
  registration = await navigator.serviceWorker.register('/sw.js');
  if (registration.waiting) pwa.updateAvailable = true;
  registration.addEventListener('updatefound', () => {
    const worker = registration!.installing!;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) pwa.updateAvailable = true;
    });
  });
}

export async function checkVersion(version: string) {
  if (!registration || version === import.meta.env.VITE_BUILD_ID) return;
  await registration.update();
  if (registration.waiting) pwa.updateAvailable = true;
}

export function update() {
  const waiting = registration?.waiting;
  if (!waiting) return location.reload();
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
  waiting.postMessage('skipWaiting');
}
