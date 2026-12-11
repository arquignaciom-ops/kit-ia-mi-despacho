// Service worker: makes the kit an installable web app that opens fast and works offline.
//
// - Own files (HTML, CSS, JS, data, images): NETWORK FIRST. With internet you always get the
//   latest version published on GitHub; without internet the last saved copy is used.
// - Google Fonts: cache first (they never change).
// - AI APIs (Anthropic, Google Gemini) and anything else: never cached, always go to the network.
//   API keys stay in localStorage; this file never reads or stores them.
//
// When you change the list below, bump VERSION so browsers drop the old copy.

const VERSION = 'kit-ia-v5';
const FONTS = 'kit-ia-fonts';

const PRECACHE = [
  './', 'index.html', 'manifest.webmanifest',
  'demo/',
  'shared/css/aec-theme.css',
  'shared/img/app-icon.svg', 'shared/img/app-icon-192.png', 'shared/img/app-icon-512.png',
  'shared/img/apple-touch-icon.png', 'shared/img/logo_igb.png',
  'shared/js/calculo.js', 'shared/js/claude-client.js', 'shared/js/data.js', 'shared/js/gemini-client.js',
  'shared/js/gemini-text.js', 'shared/js/icons.js', 'shared/js/pdf-export.js', 'shared/js/presets.js',
  'shared/js/pwa.js', 'shared/js/ui-components.js',
  'shared/vendor/anthropic-sdk.mjs', 'shared/vendor/jspdf.umd.min.js',
  'shared/vendor/jspdf.plugin.autotable.min.js', 'shared/vendor/xlsx.full.min.js',
  'data/costos_m2_queretaro.json', 'data/fianzas_retenciones.json', 'data/nom_001_sede_2012.json',
  'data/normativa_estructural_qro.json', 'data/precios_materiales_2026.json', 'data/uma_salarios.json', 'data/aranceles_dro_cicq_caeq.json',
  'tools/01-presupuestador/', 'tools/01-presupuestador/prompt.js',
  'tools/02-visualizador/', 'tools/02-visualizador/prompt.js', 'tools/02-visualizador/plan-svg.js', 'tools/02-visualizador/iso-svg.js', 'tools/02-visualizador/mobiliario.js',
  'tools/03-propuestas/', 'tools/03-propuestas/prompt.js',
  'tools/04-contenido/', 'tools/04-contenido/prompt.js',
  'tools/05-factibilidad/',
  'tools/06-aranceles/', 'tools/06-aranceles/arancel.js', 'tools/06-aranceles/prompt.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // One by one: a missing file must not block the whole install.
    await Promise.all(PRECACHE.map((url) => cache.add(url).catch((err) => console.warn('[sw] no se guardó', url, err))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== VERSION && key !== FONTS) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(req, FONTS));
    return;
  }
  if (url.origin !== self.location.origin) return; // APIs and other sites: straight to the network

  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const home = await cache.match('demo/');
      if (home) return home;
    }
    throw err;
  }
}

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}
