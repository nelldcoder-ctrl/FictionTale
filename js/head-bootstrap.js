(function () {
  "use strict";

  // 1. Apply saved or preferred theme before first paint.
  var key = "fictiontale-next-theme";
  var saved = null;
  try {
    var raw = localStorage.getItem(key);
    if (raw === "light" || raw === "dark") saved = raw;
  } catch (e) {}
  var csMeta = document.querySelector('meta[name="color-scheme"]');
  if (csMeta) csMeta.content = saved || "light dark";
  var resolved = saved || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = resolved;
  var tcMeta = document.querySelector('meta[name="theme-color"]');
  if (tcMeta) tcMeta.content = resolved === "dark" ? "#121110" : "#fff3de";

  // 2. Link the web app manifest only over HTTP(S). Browsers block manifest
  // requests from file:// pages (CORS), logging console errors locally.
  if (window.location.protocol !== "http:" && window.location.protocol !== "https:") return;
  var manifest = document.createElement("link");
  manifest.rel = "manifest";
  manifest.href = "manifest.webmanifest";
  document.head.appendChild(manifest);

  // 3. Preload fonts only when served over HTTP(S). Firefox can otherwise
  // report unused file:// font preloads when opened locally.
  [
    "fonts/karla-600-normal.woff2",
    "fonts/karla-400-normal.woff2",
    "fonts/eb-garamond-400-italic.woff2"
  ].forEach(function (fontUrl) {
    var preload = document.createElement("link");
    preload.rel = "preload";
    preload.href = fontUrl;
    preload.as = "font";
    preload.type = "font/woff2";
    preload.crossOrigin = "anonymous";
    document.head.appendChild(preload);
  });
})();
