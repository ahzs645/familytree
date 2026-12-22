const CACHE_NAME = 'cloudtreeweb-familytree-v3';

// Family tree datasets (the ?url= import flow) must always come from the
// network: cache-first would serve a stale tree one reload behind after the
// published package is updated.
const DATASET_RE = /\.(zip|mftpkg|ged|gedz|gdz|sqlite|locked)$/i;
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './favicon.svg',
  './icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => (key === CACHE_NAME ? null : caches.delete(key))));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (DATASET_RE.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    if (!isAppPage(url)) return;
    event.respondWith(openPage(request));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const fetched = fetch(request).then((response) => {
      if (response?.ok) cache.put(request, response.clone()).catch(() => {});
      return response;
    }).catch(() => cached);
    return cached || fetched;
  })());
});

/** Every address in scope is a page of the app, except real .html files. */
function isAppPage(url) {
  return !/\.html$/.test(url.pathname) || url.pathname.endsWith('/index.html');
}

/**
 * One document serves every page. A static host answers a deep link with its
 * "not found" page, which must never be kept as the app itself.
 */
async function openPage(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    let response = await fetch(request);
    if (response.status === 404) response = await fetch('./index.html', { cache: 'no-cache' });
    if (response.ok && !response.redirected) await cache.put('./index.html', response.clone()).catch(() => {});
    return response;
  } catch (error) {
    const saved = await cache.match('./index.html');
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'save-for-offline') event.waitUntil(saveForOffline());
});

/** Store the rest of the app, a few files at a time, and drop older builds. */
async function saveForOffline() {
  const response = await fetch('./offline.json', { cache: 'no-cache' });
  if (!response.ok) return;
  const wanted = (await response.json()).map((name) => new URL(name, self.registration.scope).href);
  const cache = await caches.open(CACHE_NAME);
  const saved = new Set((await cache.keys()).map((request) => request.url));
  const missing = wanted.filter((url) => !saved.has(url));
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (missing.length) await cache.add(missing.shift()).catch(() => {});
  }));

  // Another window may still be running the build these files belong to.
  if ((await self.clients.matchAll({ type: 'window' })).length > 1) return;
  const assets = new URL('assets/', self.registration.scope).href;
  const current = new Set(wanted);
  await Promise.all([...saved].filter((url) => url.startsWith(assets) && !current.has(url) && /\.(js|css|woff2|geojson)$/.test(url))
    .map((url) => cache.delete(url)));
}
