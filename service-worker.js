importScripts('./app-version.js');

const CACHE_PREFIX = 'fictiontales-shell-';
const CACHE_NAME = self.FICTION_TALE_CACHE_NAME;
const APP_FILES = [
  './index.html',
  './styles.css',
  './app-version.js',
  './domain.js',
  './storage.js',
  './script.js',
  './features.js',
  './reader-experience.js',
  './reader.js',
  './cinema-edition-bootstrap.js',
  './fonts/eb-garamond-400-italic.woff2',
  './fonts/eb-garamond-400-normal.woff2',
  './fonts/eb-garamond-500-italic.woff2',
  './fonts/eb-garamond-500-normal.woff2',
  './fonts/eb-garamond-600-normal.woff2',
  './fonts/karla-400-normal.woff2',
  './fonts/karla-600-normal.woff2',
];
const OPTIONAL_FILES = [
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './icon.svg',
  './screenshots/fiction-tale-desktop.png',
  './screenshots/fiction-tale-mobile.png',
  './content/changelogs.md',
  './content/tutorial/quick-start.md',
  './content/tutorial/detailed-guide.md',
  './content/tutorial/fictioncinema-quick-start.md',
  './content/tutorial/fictioncinema-detailed-guide.md',
];
const DOCUMENTATION_PATHS = new Set([
  './content/changelogs.md',
  './content/tutorial/quick-start.md',
  './content/tutorial/detailed-guide.md',
  './content/tutorial/fictioncinema-quick-start.md',
  './content/tutorial/fictioncinema-detailed-guide.md',
].map((file) => new URL(file, self.location).pathname));
const ROOT_PATH = new URL('./', self.location).pathname;
const INDEX_PATH = new URL('./index.html', self.location).pathname;
const APP_PATHS = new Set([
  ...APP_FILES,
  ...OPTIONAL_FILES,
].map((file) => new URL(file, self.location).pathname));
APP_PATHS.add(ROOT_PATH);

async function cacheFiles(cache, urls) {
  const results = await Promise.allSettled(urls.map((url) => (
    cache.add(new Request(url, { cache: 'reload' }))
  )));
  return urls.filter((url, index) => results[index].status === 'rejected');
}

function offlineResponse(path) {
  console.warn(`FictionTale has no cached copy of ${path}; the request is unavailable offline.`);
  return new Response('This FictionTale resource is not available offline.', {
    status: 503,
    statusText: 'Offline resource unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function cacheResponse(cache, request, response) {
  if (!response.ok || response.type !== 'basic') return;
  try {
    await cache.put(request, response.clone());
  } catch (error) {
    console.error('FictionTale could not update its offline cache.', error);
  }
}

async function cachedDocumentationResponse(cache, request) {
  try {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (!cached) return null;
    const headers = new Headers(cached.headers);
    headers.set('X-FictionTale-Documentation-Source', 'cache');
    return new Response(cached.body, {
      status: cached.status,
      statusText: cached.statusText,
      headers,
    });
  } catch (error) {
    console.error('FictionTale could not read cached documentation.', error);
    return null;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      const missingAppFiles = await cacheFiles(cache, APP_FILES);
      if (missingAppFiles.length) {
        throw new Error(`Required application files could not be cached: ${missingAppFiles.join(', ')}`);
      }
      const missingOptionalFiles = await cacheFiles(cache, OPTIONAL_FILES);
      if (missingOptionalFiles.length) {
        console.warn(`Optional offline files could not be cached: ${missingOptionalFiles.join(', ')}`);
      }
    } catch (error) {
      try {
        await caches.delete(CACHE_NAME);
      } catch (cleanupError) {
        console.error('FictionTale could not remove an incomplete update cache.', cleanupError);
      }
      throw error;
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (DOCUMENTATION_PATHS.has(url.pathname)) {
    event.respondWith((async () => {
      let cache;
      try {
        cache = await caches.open(CACHE_NAME);
      } catch (error) {
        console.error('FictionTale could not open its offline cache for documentation.', error);
        return offlineResponse(url.pathname);
      }

      try {
        const response = await fetch(new Request(request, { cache: 'no-cache' }));
        await cacheResponse(cache, request, response);
        return response;
      } catch (error) {
        const cached = await cachedDocumentationResponse(cache, request);
        if (cached) return cached;
        return offlineResponse(url.pathname);
      }
    })());
    return;
  }

  if (APP_PATHS.has(url.pathname)) {
    event.respondWith((async () => {
      let cache;
      try {
        cache = await caches.open(CACHE_NAME);
      } catch (error) {
        console.error('FictionTale could not open its versioned application cache.', error);
        return offlineResponse(url.pathname);
      }

      const cacheUrl = new URL(url.href);
      if (cacheUrl.pathname === ROOT_PATH) cacheUrl.pathname = INDEX_PATH;
      const cacheKey = new Request(cacheUrl.href);
      try {
        const cached = await cache.match(cacheKey, { ignoreSearch: true });
        if (cached) return cached;
      } catch (error) {
        console.error(`FictionTale could not read its cached file ${url.pathname}.`, error);
      }

      try {
        const response = await fetch(new Request(request, { cache: 'reload' }));
        await cacheResponse(cache, cacheKey, response);
        return response;
      } catch {
        return offlineResponse(url.pathname);
      }
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      return await fetch(request);
    } catch {
      return offlineResponse(url.pathname);
    }
  })());
});
