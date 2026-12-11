// Web app (PWA): registers the service worker and offers "Instalar app".
// Loaded by every page: <script type="module" src="…/shared/js/pwa.js"></script>

const SW_URL = new URL('../../sw.js', import.meta.url);
const SCOPE = new URL('../../', import.meta.url);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(SW_URL, { scope: SCOPE.pathname })
      .catch((err) => console.warn('[pwa] service worker', err));
  });
}

let deferred = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

// Chrome / Edge / Android: the browser offers installation; keep the event for our own button.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; notify(); });
window.addEventListener('appinstalled', () => { deferred = null; notify(); });

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * Mount an "Instalar app" button in `el`. Hidden when already installed.
 * On iPhone/iPad (no install prompt) it explains Compartir → Agregar a inicio.
 */
export function installButton(el) {
  if (!el) return;
  const render = () => {
    if (isStandalone()) { el.innerHTML = ''; return; }
    if (deferred) {
      el.innerHTML = '<button class="btn btn-sm" type="button">⤓ Instalar app</button>';
      el.querySelector('button').onclick = async () => {
        const e = deferred; deferred = null;
        e.prompt();
        await e.userChoice.catch(() => {});
        render();
      };
    } else if (isIOS()) {
      el.innerHTML = '<span class="dim" style="font-size:.82rem">Para instalar: toca <b>Compartir</b> ⬆︎ y luego <b>Agregar a inicio</b>.</span>';
    } else {
      el.innerHTML = '';
    }
  };
  listeners.add(render);
  render();
}
