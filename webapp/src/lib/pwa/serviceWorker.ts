import { enqueueSnackbar } from '$lib/components/snackbar/snackbar.svelte';

let registration: ServiceWorkerRegistration | undefined;

export async function registerServiceWorker() {
  registration = await navigator.serviceWorker.register('/sw.js');
  if (registration.waiting) promptUpdate();
  registration.addEventListener('updatefound', () => {
    const worker = registration!.installing!;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) promptUpdate();
    });
  });
}

export async function checkVersion(version: string) {
  if (!registration || version === import.meta.env.VITE_BUILD_ID) return;
  await registration.update();
  if (registration.waiting) promptUpdate();
}

function promptUpdate() {
  enqueueSnackbar('A new version is available', {
    preventDuplicate: true,
    persist: true,
    action: { label: 'reload', onclick: update },
  });
}

function update() {
  const waiting = registration?.waiting;
  if (!waiting) return location.reload();
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());
  waiting.postMessage('skipWaiting');
}
