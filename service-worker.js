"use strict";

const CACHE_NAME = "fictiontale-shell-v2.7.0";
const LEGACY_BRIDGE_CACHE = "fictiontale-shell-v2.6.0";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./js/head-bootstrap.js",
  "./js/app-version.js",
  "./js/file-storage.js",
  "./js/script.js",
  "./js/project-library.js",
  "./js/project-overview.js",
  "./js/character-management.js",
  "./js/character-development.js",
  "./js/worldbuilding.js",
  "./js/world-export.js",
  "./js/planning.js",
  "./js/story-export.js",
  "./js/story-library.js",
  "./js/drag.js",
  "./js/guide.js",
  "./js/templates.js",
  "./js/collections.js",
  "./js/motion.js",
  "./js/qol.js",
  "./js/image-upload.js",
  "./js/image-frame.js",
  "./js/settings.js",
  "./js/pwa-install.js",
  "./js/extras.js",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/images/banner.svg",
  "./assets/images/icon.svg",
  "./fonts/eb-garamond-400-italic.woff2",
  "./fonts/eb-garamond-400-normal.woff2",
  "./fonts/eb-garamond-500-italic.woff2",
  "./fonts/eb-garamond-500-normal.woff2",
  "./fonts/eb-garamond-600-normal.woff2",
  "./fonts/karla-400-normal.woff2",
  "./fonts/karla-600-normal.woff2"
];
const APP_SHELL_PATHS = new Set(APP_SHELL.map(function (path) {
  return new URL(path, self.location.href).pathname;
}));
// Only these addresses may refresh the offline copy of the app page.
const APP_PAGE_PATHS = new Set(["./", "./index.html"].map(function (path) {
  return new URL(path, self.location.href).pathname;
}));
const STATIC_ASSET_PREFIXES = [
  new URL("./assets/", self.location.href).pathname,
  new URL("./fonts/", self.location.href).pathname,
  new URL("./content/", self.location.href).pathname
];

function isCacheableStaticPath(pathname) {
  if (APP_SHELL_PATHS.has(pathname)) return true;
  return STATIC_ASSET_PREFIXES.some(function (prefix) {
    return pathname.startsWith(prefix);
  });
}

function isCacheableResponse(response) {
  if (!response || !response.ok || response.type !== "basic") return false;
  const cacheControl = (response.headers.get("Cache-Control") || "").toLowerCase();
  if (cacheControl.includes("no-store") || cacheControl.includes("private")) return false;
  return true;
}

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function (cache) {
    // Skip the browser's HTTP cache so a new release never mixes in old files.
    return cache.addAll(APP_SHELL.map(function (path) {
      return new Request(path, { cache: "reload" });
    }));
  }).then(function () {
    // One-time bridge: visitors on 2.6.0 have no update notice code.
    return caches.has(LEGACY_BRIDGE_CACHE);
  }).then(function (hasLegacyCache) {
    if (hasLegacyCache) return self.skipWaiting();
  }));
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) {
      return key.startsWith("fictiontale-shell-") && key !== CACHE_NAME;
    }).map(function (key) { return caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (APP_PAGE_PATHS.has(url.pathname)) {
      event.respondWith(caches.open(CACHE_NAME).then(function (cache) {
        return cache.match("./index.html");
      }).then(function (cached) {
        if (cached) return cached;
        return fetch(request);
      }));
      return;
    }
    event.respondWith(fetch(request));
    return;
  }

  if (!isCacheableStaticPath(url.pathname)) {
    return;
  }

  event.respondWith(caches.match(request).then(function (cached) {
    if (cached) return cached;
    return fetch(request).then(function (response) {
      if (isCacheableResponse(response)) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    });
  }));
});
