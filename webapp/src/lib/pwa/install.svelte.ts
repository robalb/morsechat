interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

type InstallMethod = 'prompt' | 'ios' | 'safari-mac' | 'firefox-android' | null;

function manualMethod(): InstallMethod {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android.*Firefox/.test(ua)) return 'firefox-android';
  const safari = /Macintosh.*Version\/(\d+).*Safari/.exec(ua);
  if (safari && Number(safari[1]) >= 17) return 'safari-mac';
  return null;
}

const standalone =
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const install = $state<{ method: InstallMethod }>({ method: standalone ? null : manualMethod() });

let deferredPrompt: BeforeInstallPromptEvent | null = null;

window.addEventListener('beforeinstallprompt', (event) => {
  deferredPrompt = event as BeforeInstallPromptEvent;
  install.method = 'prompt';
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  install.method = null;
});

export function promptInstall() {
  install.method = null;
  void deferredPrompt?.prompt();
  deferredPrompt = null;
}
