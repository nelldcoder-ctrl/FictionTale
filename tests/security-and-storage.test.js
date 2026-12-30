"use strict";

/**
 * FictionTale Phase C automated regression suite (zero external dependencies).
 * Run with: node tests/security-and-storage.test.js
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");

function createEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) || [];
      listeners.set(type, list.filter((item) => item !== fn));
    },
    dispatchEvent(event) {
      const list = listeners.get(event.type) || [];
      list.forEach((fn) => fn(event));
      return true;
    },
  };
}

function makeStorageSandbox({ failPut = false, failPutOnKey = null, failLocalStorageSetOn = null } = {}) {
  const lsStore = new Map();
  const idbData = new Map();
  const storageEvents = [];
  const ls = {
    get length() { return lsStore.size; },
    key(i) { return Array.from(lsStore.keys())[i] ?? null; },
    getItem(k) { return lsStore.has(k) ? lsStore.get(k) : null; },
    setItem(k, v) {
      if (failLocalStorageSetOn && failLocalStorageSetOn(k, v)) {
        throw new Error("Simulated localStorage quota error");
      }
      lsStore.set(k, String(v));
    },
    removeItem(k) { lsStore.delete(k); },
    clear() { lsStore.clear(); },
  };
  const win = createEventTarget();
  win.location = { href: "https://fictiontale.test/", origin: "https://fictiontale.test", hash: "" };
  win.localStorage = ls;
  win.addEventListener("fictiontale-storage-error", (e) => storageEvents.push(e.detail));
  win.setTimeout = setTimeout;
  win.clearTimeout = clearTimeout;
  win.requestAnimationFrame = (cb) => { queueMicrotask(cb); return 1; };
  win.navigator = {};
  win.indexedDB = {
    open() {
      const req = createEventTarget();
      req.result = {
        objectStoreNames: { contains: () => true },
        createObjectStore() {},
        close() {},
        addEventListener() {},
        transaction() {
          const tx = createEventTarget();
          let pendingGets = 0;
          tx.objectStore = () => ({
            get(key) {
              pendingGets += 1;
              const r = createEventTarget();
              queueMicrotask(() => {
                r.result = idbData.get(key);
                r.dispatchEvent({ type: "success" });
                pendingGets -= 1;
                if (pendingGets === 0) tx.dispatchEvent({ type: "complete" });
              });
              return r;
            },
            put(value, key) {
              queueMicrotask(() => {
                if (failPut || (failPutOnKey && failPutOnKey(key))) {
                  tx.error = new Error("Simulated IndexedDB write error");
                  tx.dispatchEvent({ type: "error" });
                } else {
                  idbData.set(key, value);
                  tx.dispatchEvent({ type: "complete" });
                }
              });
            },
            add(value, key) {
              const r = createEventTarget();
              queueMicrotask(() => {
                idbData.set(key, value);
                r.dispatchEvent({ type: "success" });
                tx.dispatchEvent({ type: "complete" });
              });
              return r;
            },
            delete(key) {
              queueMicrotask(() => {
                idbData.delete(key);
                tx.dispatchEvent({ type: "complete" });
              });
            },
            clear() {
              queueMicrotask(() => {
                idbData.clear();
                tx.dispatchEvent({ type: "complete" });
              });
            },
          });
          return tx;
        },
      };
      queueMicrotask(() => req.dispatchEvent({ type: "success" }));
      return req;
    },
  };

  const makeEl = () => ({
    innerHTML: "",
    textContent: "",
    value: "",
    hidden: false,
    disabled: false,
    children: [],
    dataset: {},
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    toggleAttribute() {},
    getAttribute: () => null,
    appendChild() {},
    prepend() {},
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  const doc = createEventTarget();
  doc.querySelector = () => makeEl();
  doc.querySelectorAll = () => [];
  doc.getElementById = () => makeEl();
  doc.createElement = () => makeEl();

  const sandbox = {
    window: win,
    self: win,
    document: doc,
    localStorage: ls,
    indexedDB: win.indexedDB,
    location: win.location,
    navigator: win.navigator,
    console: { log() {}, warn() {}, error() {} },
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    URL,
    Blob,
    Promise,
    Set,
    Map,
    Array,
    Object,
    JSON,
    Number,
    String,
    RegExp,
    Error,
    TypeError,
    SyntaxError,
    Math,
    Date,
    setTimeout,
    clearTimeout,
    queueMicrotask,
  };
  win.window = win;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/file-storage.js"), "utf8"), sandbox, {
    filename: "js/file-storage.js",
  });
  return { sandbox, win, ls, lsStore, idbData, storageEvents };
}

function loadProjectLibrary(ctx) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/project-library.js"), "utf8"), ctx.sandbox, {
    filename: "js/project-library.js",
  });
  return ctx.win.FictionTaleProjectLibrary;
}

const VALID_PNG = "data:image/png;base64,iVBORw0KGgo=";

function validBackup() {
  return {
    format: "FictionTales-library-backup",
    version: 1,
    projects: [
      {
        project: { id: "proj-1", name: "Starlight Archive", genre: "Fantasy", tags: ["epic"] },
        data: {
          "characters.v1": [{ id: "c1", name: "Kael", portrait: VALID_PNG }],
          "stories.v1": [{ id: "s1", title: "Prologue", text: "Once upon a time." }],
          "places.v1": [{ id: "p1", name: "Citadel", cover: "assets/images/CreativeStudio-banner.png" }],
          "world-entries.v1": [{ id: "w1", name: "Sunstone", category: "artifact" }],
          "planning.v1": { outline: [] },
          "project-cover.v1": "assets/images/CreativeStudio-banner.png",
        },
      },
    ],
  };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log("PASS:", name);
}

(async () => {
  // === 1. Import validation ===
  const valCtx = makeStorageSandbox();
  await valCtx.win.FictionTaleStorage.ready;
  const valLib = loadProjectLibrary(valCtx);

  await test("accepts valid v1 backup and project with safe unknown extension key", () => {
    const b = validBackup();
    b.projects[0].data["future-plugin.v9"] = { enabled: true };
    assert.equal(valLib.validateBackupPayload(b).ok, true);
    assert.equal(valLib.validateProjectPayload({
      format: "FictionTales-project",
      version: 1,
      project: b.projects[0].project,
      data: b.projects[0].data,
    }).ok, true);
  });

  await test("rejects invalid top-level backup structures", () => {
    assert.equal(valLib.validateBackupPayload(null).ok, false);
    assert.equal(valLib.validateBackupPayload([]).ok, false);
    assert.equal(valLib.validateBackupPayload({ format: "wrong", version: 1, projects: [] }).ok, false);
    assert.equal(valLib.validateBackupPayload({ format: "FictionTales-library-backup", version: 2, projects: [] }).ok, false);
    assert.equal(valLib.validateBackupPayload({ format: "FictionTales-library-backup", version: 1, projects: "nope" }).ok, false);
  });

  await test("rejects invalid nested records and unsupported types", () => {
    const badChar = validBackup();
    badChar.projects[0].data["characters.v1"] = ["bad-string"];
    assert.equal(valLib.validateBackupPayload(badChar).ok, false);

    const badStories = validBackup();
    badStories.projects[0].data["stories.v1"] = { not: "an-array" };
    assert.equal(valLib.validateBackupPayload(badStories).ok, false);

    const badNum = validBackup();
    badNum.projects[0].data["planning.v1"] = { count: Infinity };
    assert.equal(valLib.validateBackupPayload(badNum).ok, false);
  });

  await test("rejects excessive nesting, excessive array count, oversized string, and oversized image", () => {
    let deep = { leaf: 1 };
    for (let i = 0; i < 36; i += 1) deep = { child: deep };
    const tooDeep = validBackup();
    tooDeep.projects[0].data["planning.v1"] = deep;
    assert.equal(valLib.validateBackupPayload(tooDeep).ok, false);

    const hugeArr = validBackup();
    hugeArr.projects[0].data["world-entries.v1"] = new Array(20005).fill({ id: "x" });
    assert.equal(valLib.validateBackupPayload(hugeArr).ok, false);

    const hugeStr = validBackup();
    hugeStr.projects[0].data["characters.v1"] = [{ id: "c1", bio: "a".repeat(120 * 1024) }];
    assert.equal(valLib.validateBackupPayload(hugeStr).ok, false);

    const hugeImg = validBackup();
    hugeImg.projects[0].data["project-cover.v1"] =
      "data:image/png;base64," + "A".repeat(Math.ceil((2.1 * 1024 * 1024 * 4) / 3));
    assert.equal(valLib.validateBackupPayload(hugeImg).ok, false);
  });

  await test("rejects special prototype-polluting keys (__proto__, prototype, constructor)", () => {
    const protoJson = JSON.parse('{"format":"FictionTales-library-backup","version":1,"projects":[{"project":{"name":"X"},"data":{"characters.v1":[{"__proto__":{"p":1}}]}}]}');
    assert.equal(valLib.validateBackupPayload(protoJson).ok, false);

    const ctor = validBackup();
    ctor.projects[0].data["planning.v1"] = { constructor: { bad: true } };
    assert.equal(valLib.validateBackupPayload(ctor).ok, false);

    const proto = validBackup();
    proto.projects[0].data["planning.v1"] = { prototype: { bad: true } };
    assert.equal(valLib.validateBackupPayload(proto).ok, false);
  });

  await test("image policy rejects SVG data URLs, javascript:, malformed base64, and assets/../ traversal", () => {
    const img = valCtx.win.FictionTaleImagePolicy;
    assert.equal(img.validateImageSource(VALID_PNG).ok, true);
    assert.equal(img.validateImageSource("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=").ok, false);
    assert.equal(img.validateImageSource("javascript:alert(1)").ok, false);
    assert.equal(img.validateImageSource("data:image/png;base64,***notbase64***").ok, false);
    assert.equal(img.validateImageSource("assets/../secret.png").ok, false);
    assert.equal(img.validateImageSource("https://cdn.example.com/a.png", { allowRemote: false }).ok, false);
  });

  // === 2. Storage flush() & atomic import/rollback ===
  await test("flush() rejects when an async IndexedDB write fails", async () => {
    const ctx = makeStorageSandbox({ failPut: true });
    await ctx.win.FictionTaleStorage.ready;
    ctx.win.FictionTaleStorage.write("FictionTales.big-record", { text: "x".repeat(60 * 1024) });
    await assert.rejects(() => ctx.win.FictionTaleStorage.flush(), (err) => {
      return Array.isArray(err.failedKeys) && err.failedKeys.includes("FictionTales.big-record");
    });
    assert.ok(ctx.storageEvents.length >= 1, "storage error event fired");
  });

  await test("importProjectObject succeeds and persists round-trip data", async () => {
    const ctx = makeStorageSandbox();
    await ctx.win.FictionTaleStorage.ready;
    const lib = loadProjectLibrary(ctx);
    const res = await lib.importProjectObject({
      format: "FictionTales-project",
      version: 1,
      project: { id: "imp-1", name: "Round Trip Novel" },
      data: {
        "characters.v1": [{ id: "c1", name: "Mira" }],
        "stories.v1": [{ id: "s1", title: "Chapter One", text: "Start." }],
      },
    });
    assert.equal(res.ok, true, res.message);
    const all = lib.getAllProjects();
    assert.equal(all.length, 1);
    assert.equal(all[0].name, "Round Trip Novel");
    const chars = lib.readProject(all[0].id, "FictionTales.characters.v1", []);
    assert.equal(chars[0].name, "Mira");
  });

  await test("importProjectObject rolls back on write failure without adding project", async () => {
    const ctx = makeStorageSandbox({
      failLocalStorageSetOn: (key) => key.includes(".stories.v1"),
    });
    await ctx.win.FictionTaleStorage.ready;
    const lib = loadProjectLibrary(ctx);
    const res = await lib.importProjectObject({
      format: "FictionTales-project",
      version: 1,
      project: { id: "fail-1", name: "Broken Import" },
      data: {
        "characters.v1": [{ id: "c1", name: "Temp" }],
        "stories.v1": [{ id: "s1", title: "Fails", text: "Nope" }],
      },
    });
    assert.equal(res.ok, false);
    assert.equal(lib.getAllProjects().length, 0);
    const leftoverKeys = Array.from(ctx.lsStore.keys()).filter((k) => k.includes("characters.v1"));
    assert.equal(leftoverKeys.length, 0, "staged character key cleaned up");
  });

  await test("restoreLibraryBackup (replace) preserves existing library on write failure", async () => {
    let blockNew = false;
    const ctx = makeStorageSandbox({
      failLocalStorageSetOn: (key) => blockNew && key.includes(".stories.v1"),
    });
    await ctx.win.FictionTaleStorage.ready;
    const lib = loadProjectLibrary(ctx);
    const seed = await lib.importProjectObject({
      format: "FictionTales-project",
      version: 1,
      project: { id: "orig-1", name: "Original Novel" },
      data: { "characters.v1": [{ id: "c0", name: "Keeper" }] },
    });
    assert.equal(seed.ok, true);

    blockNew = true;
    const replaceRes = await lib.restoreLibraryBackup(validBackup(), "replace");
    assert.equal(replaceRes.ok, false);
    const remaining = lib.getAllProjects();
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].name, "Original Novel");
    assert.equal(lib.readProject(remaining[0].id, "FictionTales.characters.v1", [])[0].name, "Keeper");
  });

  await test("importProjectObject rejects and rolls back when verify() returns false", async () => {
    const ctx = makeStorageSandbox();
    await ctx.win.FictionTaleStorage.ready;
    const lib = loadProjectLibrary(ctx);
    const origVerify = ctx.win.FictionTaleStorage.verify;
    ctx.win.FictionTaleStorage.verify = async () => false;
    const res = await lib.importProjectObject({
      format: "FictionTales-project",
      version: 1,
      project: { id: "ver-1", name: "Verify Fail" },
      data: { "characters.v1": [{ id: "c1", name: "Ghost" }] },
    });
    ctx.win.FictionTaleStorage.verify = origVerify;
    assert.equal(res.ok, false);
    assert.equal(lib.getAllProjects().length, 0);
  });

  // === 3. Editor paste sanitizer checks (isolated function extract) ===
  await test("editor paste sanitizer preserves allowed tags, strips scripts/attrs, validates images, falls back to plain text", () => {
    const storySrc = fs.readFileSync(path.join(ROOT, "js/story-library.js"), "utf8");
    const startIdx = storySrc.indexOf("function buildSafePastedFragment(");
    const endIdx = storySrc.indexOf("function applyEditorInput(");
    assert.ok(startIdx > 0 && endIdx > startIdx, "buildSafePastedFragment present");
    const fnSrc = storySrc.slice(startIdx, endIdx);

    // Minimal DOM stub for sanitizer logic test
    class FakeNode {
      constructor(nodeType, tagName = "", attrs = {}, nodeValue = "") {
        this.nodeType = nodeType;
        this.tagName = tagName;
        this.attrs = attrs;
        this.nodeValue = nodeValue;
        this.childNodes = [];
        this.className = "";
      }
      appendChild(n) { this.childNodes.push(n); return n; }
      getAttribute(k) { return this.attrs[k] ?? null; }
      setAttribute(k, v) { this.attrs[k] = String(v); }
    }
    const sandbox = {
      Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
      document: {
        createDocumentFragment: () => new FakeNode(11),
        createElement: (tag) => new FakeNode(1, tag.toUpperCase()),
        createTextNode: (text) => new FakeNode(3, "", {}, text),
      },
      safeImageSource: (src) => {
        if (/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(src)) return src;
        return "";
      },
      DOMParser: class {
        parseFromString() {
          const body = new FakeNode(1, "BODY");
          const p = new FakeNode(1, "P", { onclick: "evil()" });
          const strong = new FakeNode(1, "STRONG");
          strong.appendChild(new FakeNode(3, "", {}, "Bold"));
          p.appendChild(strong);
          body.appendChild(p);
          const script = new FakeNode(1, "SCRIPT");
          script.appendChild(new FakeNode(3, "", {}, "alert(1)"));
          body.appendChild(script);
          body.appendChild(new FakeNode(1, "IMG", { src: "javascript:alert(1)", alt: "Fallback alt", onerror: "x()" }));
          body.appendChild(new FakeNode(1, "IMG", { src: VALID_PNG, alt: "Good", onerror: "bad()" }));
          return { body };
        }
      },
    };
    vm.createContext(sandbox);
    vm.runInContext(fnSrc, sandbox);
    const frag = sandbox.buildSafePastedFragment("<p onclick=evil()><strong>Bold</strong></p><script>alert(1)</script>", "");
    assert.equal(frag.childNodes[0].tagName, "P");
    assert.equal(frag.childNodes[0].attrs.onclick, undefined, "onclick stripped");
    assert.equal(frag.childNodes[0].childNodes[0].tagName, "STRONG");
    assert.equal(frag.childNodes[1].nodeType, 3);
    assert.equal(frag.childNodes[1].nodeValue, "Fallback alt", "bad img downgraded to alt text");
    assert.equal(frag.childNodes[2].tagName, "IMG");
    assert.equal(frag.childNodes[2].attrs.onerror, undefined, "img onerror stripped");
    assert.equal(frag.childNodes[2].attrs.src, VALID_PNG);

    const plainFrag = sandbox.buildSafePastedFragment("", "Line 1\nLine 2");
    assert.equal(plainFrag.childNodes.length, 3);
    assert.equal(plainFrag.childNodes[0].nodeValue, "Line 1");
    assert.equal(plainFrag.childNodes[1].tagName, "BR");
    assert.equal(plainFrag.childNodes[2].nodeValue, "Line 2");
  });

  // === 4. Service worker checks ===
  await test("service worker caches approved shell, ignores dynamic/stateful, cleans old caches, waits for SKIP_WAITING, bridges v2.6.0, and serves app page cache-first", async () => {
    const swCode = fs.readFileSync(path.join(ROOT, "service-worker.js"), "utf8");
    const deletedCaches = [];
    const putCalls = [];
    const matched = new Map([["./index.html", { body: "cached-shell-v2.7.0" }]]);
    let skipWaitingCalls = 0;
    const existingCaches = new Set(["fictiontale-shell-v2.1.8", "fictiontale-shell-v2.6.0", "other-app-cache-v1"]);
    const swSelf = createEventTarget();
    swSelf.location = { href: "https://fictiontale.test/service-worker.js", origin: "https://fictiontale.test" };
    swSelf.skipWaiting = () => { skipWaitingCalls += 1; return Promise.resolve(); };
    swSelf.clients = { claim: () => Promise.resolve() };
    const listeners = {};
    swSelf.addEventListener = (type, fn) => { listeners[type] = fn; };
    const swSandbox = {
      self: swSelf,
      URL,
      Set,
      Promise,
      Request: class Request { constructor(url, init) { this.url = url; this.init = init; } },
      fetch: async (req) => ({ body: "network:" + (typeof req === "string" ? req : req.url), ok: true, type: "basic", headers: { get: () => "" }, clone() { return this; } }),
      caches: {
        has: async (k) => existingCaches.has(k),
        open: async () => ({
          addAll: async () => {},
          put: async (k, v) => { putCalls.push([k, v]); },
          match: async (req) => matched.get(req) || null,
        }),
        keys: async () => ["fictiontale-shell-v2.1.8", "fictiontale-shell-v2.6.0", "fictiontale-shell-v2.7.0", "other-app-cache-v1"],
        delete: async (k) => { deletedCaches.push(k); return true; },
        match: async (req) => matched.get(req) || null,
      },
    };
    vm.createContext(swSandbox);
    vm.runInContext(swCode, swSandbox, { filename: "service-worker.js" });

    assert.equal(vm.runInContext('APP_SHELL.includes("./assets/images/banner.svg")', swSandbox), true, "banner.svg in APP_SHELL");
    assert.equal(vm.runInContext('CACHE_NAME', swSandbox), "fictiontale-shell-v2.7.0");
    assert.equal(vm.runInContext('isCacheableStaticPath("/index.html")', swSandbox), true);
    assert.equal(vm.runInContext('isCacheableStaticPath("/fonts/karla-400-normal.woff2")', swSandbox), true);
    assert.equal(vm.runInContext('isCacheableStaticPath("/api/user")', swSandbox), false);
    assert.equal(vm.runInContext('isCacheableStaticPath("/backup.json")', swSandbox), false);
    assert.equal(vm.runInContext('isCacheableResponse({ ok: true, type: "basic", headers: { get: () => "private" } })', swSandbox), false);
    assert.equal(vm.runInContext('isCacheableResponse({ ok: true, type: "opaque", headers: { get: () => "" } })', swSandbox), false);

    // Install with v2.6.0 bridge present calls skipWaiting()
    let installPromise;
    listeners.install({ waitUntil: (p) => { installPromise = p; } });
    await installPromise;
    assert.equal(skipWaitingCalls, 1, "one-time v2.6.0 bridge calls skipWaiting");

    // Install without v2.6.0 waits for SKIP_WAITING message
    existingCaches.delete("fictiontale-shell-v2.6.0");
    skipWaitingCalls = 0;
    listeners.install({ waitUntil: (p) => { installPromise = p; } });
    await installPromise;
    assert.equal(skipWaitingCalls, 0, "new worker waits without v2.6.0 cache");

    // Message handler ignores unknown messages and calls skipWaiting for SKIP_WAITING
    listeners.message({ data: { type: "OTHER" } });
    assert.equal(skipWaitingCalls, 0, "ignores unrelated message");
    listeners.message({ data: { type: "SKIP_WAITING" } });
    assert.equal(skipWaitingCalls, 1, "SKIP_WAITING message triggers skipWaiting");

    // Activate cleanup test: v2.7.0 is kept; v2.1.8 and v2.6.0 are deleted
    let activatePromise;
    listeners.activate({ waitUntil: (p) => { activatePromise = p; } });
    await activatePromise;
    assert.deepEqual(deletedCaches, ["fictiontale-shell-v2.1.8", "fictiontale-shell-v2.6.0"], "obsolete fictiontale-shell-* caches deleted");

    // App page navigation serves from CACHE_NAME first and never overwrites index.html
    let navPromise;
    listeners.fetch({
      request: { method: "GET", url: "https://fictiontale.test/#projects", mode: "navigate" },
      respondWith: (p) => { navPromise = p; },
    });
    const navResp = await navPromise;
    assert.deepEqual(navResp, { body: "cached-shell-v2.7.0" });
    assert.equal(putCalls.length, 0, "navigation never overwrites cached index.html");

    // Non-app page navigation fetches normally and is not replaced by index.html
    let otherNavPromise;
    listeners.fetch({
      request: { method: "GET", url: "https://fictiontale.test/other.html", mode: "navigate" },
      respondWith: (p) => { otherNavPromise = p; },
    });
    const otherNavResp = await otherNavPromise;
    assert.equal(otherNavResp.body, "network:https://fictiontale.test/other.html");
  });

  // === 5. Responsive CSS contract assertions ===
  await test("responsive CSS hides only redundant Grid/List switches and protects dock & matrix", () => {
    const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");
    let depth = 0;
    for (const ch of css) {
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      assert.ok(depth >= 0, "no negative brace depth");
    }
    assert.equal(depth, 0, "CSS braces balanced");

    const phaseBStart = css.indexOf("/* ---- Phase B:");
    assert.ok(phaseBStart > 0, "Phase B CSS section present");
    const phaseB = css.slice(phaseBStart);
    assert.ok(phaseB.includes(".story-view-controls"));
    assert.ok(phaseB.includes(".character-library-toolbar .character-view-controls"));
    assert.ok(phaseB.includes(".worldbuilding-toolbar .worldbuilding-view-controls"));
    assert.ok(!phaseB.includes(".relationship-workspace-toolbar .character-view-controls"), "Relationships Map/List never hidden");
    assert.ok(phaseB.includes("@media (max-width: 360px)"));
    assert.ok(phaseB.includes(".planning-relationship-matrix th:first-child"));
    assert.ok(phaseB.includes("position: sticky"));
  });

  // === 6. Story backup link preservation ===
  await test("story backup import keeps existing character/place links and drops missing ones", async () => {
    const storyLibSrc = fs.readFileSync(path.join(ROOT, "js", "story-library.js"), "utf8");
    const filterMatch = storyLibSrc.match(/function filterExistingLinks\([\s\S]*?\n  \}/);
    const importMatch = storyLibSrc.match(/async function importStory\(file\) \{[\s\S]*?\n  \}/);
    assert.ok(filterMatch, "filterExistingLinks helper found");
    assert.ok(importMatch, "importStory function found");

    const savedStories = [];
    const mockProjectData = {
      "FictionTales.stories.v1": [],
      "FictionTales.characters.v1": [{ id: "char-1", name: "Alice" }, { id: "char-2", name: "Bob" }],
      "FictionTales.places.v1": [{ id: "place-1", name: "Harbor" }],
    };
    const sandbox = {
      Set, Array, Object, Number, JSON, SyntaxError, Error,
      BACKUP_FIELDS: ["title", "summary", "text"],
      CHARACTERS_KEY: "FictionTales.characters.v1",
      PLACES_KEY: "FictionTales.places.v1",
      window: {
        FictionTaleProjectLibrary: {
          readProject: (_pid, key, fallback) => mockProjectData[key] ?? fallback,
        },
      },
      getProject: () => ({ id: "proj-1" }),
      safeImageSource: (v) => v,
      createId: () => "story-imported-1",
      readStories: () => [],
      normalizeStory: (s) => s,
      writeStories: (_proj, list) => { savedStories.push(...list); return true; },
      render: () => {},
      showStatus: () => {},
    };
    vm.createContext(sandbox);
    vm.runInContext(filterMatch[0] + "\n" + importMatch[0], sandbox, { filename: "story-library.js" });

    // Case 1: Mix of existing, duplicate, and missing links
    const mixedBackup = JSON.stringify({
      format: "fictiontale-story",
      version: 1,
      story: {
        title: "Mixed Links",
        text: "Chapter text",
        characterIds: ["char-1", "char-missing", "char-1", "char-2"],
        placeIds: ["place-missing", "place-1"],
      },
    });
    await sandbox.importStory({ size: mixedBackup.length, text: async () => mixedBackup });
    assert.deepEqual(savedStories[0].characterIds, ["char-1", "char-2"], "keeps existing character links, drops missing/duplicates");
    assert.deepEqual(savedStories[0].placeIds, ["place-1"], "keeps existing place links, drops missing");

    // Case 2: Only missing links
    savedStories.length = 0;
    const missingBackup = JSON.stringify({
      format: "fictiontale-story",
      version: 1,
      story: {
        title: "Missing Links",
        text: "Chapter text",
        characterIds: ["char-gone"],
        placeIds: ["place-gone"],
      },
    });
    await sandbox.importStory({ size: missingBackup.length, text: async () => missingBackup });
    assert.deepEqual(savedStories[0].characterIds, [], "drops missing character links");
    assert.deepEqual(savedStories[0].placeIds, [], "drops missing place links");
  });

  // === 7. Remote image privacy notice on import ===
  await test("import notice warns on remote image URLs without removing images", async () => {
    const projectLibSrc = fs.readFileSync(path.join(ROOT, "js", "project-library.js"), "utf8");
    const hasRemoteMatch = projectLibSrc.match(/function hasRemoteImages\([\s\S]*?\n  \}/);
    const keysMatch = projectLibSrc.match(/const IMAGE_FIELD_KEYS = new Set\(\[[\s\S]*?\]\);/);
    assert.ok(hasRemoteMatch && keysMatch, "hasRemoteImages helper found");
    const sb = { Set, Array, Object };
    vm.createContext(sb);
    vm.runInContext(keysMatch[0] + "\n" + hasRemoteMatch[0], sb, { filename: "project-library.js" });

    assert.equal(sb.hasRemoteImages({ cover: "https://example.com/cover.jpg" }), true);
    assert.equal(sb.hasRemoteImages({ data: { chars: [{ portrait: "http://example.com/p.png" }] } }), true);
    assert.equal(sb.hasRemoteImages({ cover: "data:image/png;base64,AAAA", local: "assets/icons/icon-192.png" }), false);
    assert.equal(sb.hasRemoteImages({ summary: "Visit https://example.com for info" }), false);

    const storyLibSrc = fs.readFileSync(path.join(ROOT, "js", "story-library.js"), "utf8");
    const storyRemoteMatch = storyLibSrc.match(/function storyHasRemoteImages\([\s\S]*?\n  \}/);
    assert.ok(storyRemoteMatch, "storyHasRemoteImages helper found");
    vm.runInContext(storyRemoteMatch[0], sb, { filename: "story-library.js" });
    assert.equal(sb.storyHasRemoteImages({ cover: "https://example.com/c.jpg", text: "" }), true);
    assert.equal(sb.storyHasRemoteImages({ cover: "", text: "![alt](https://example.com/img.png)" }), true);
    assert.equal(sb.storyHasRemoteImages({ cover: "data:image/png;base64,AAAA", text: "Just text" }), false);
  });

  // === 8. Auto-request persistent storage once after first successful save ===
  await test("requestPersistenceOnce calls requestPersistence once and fails silently", async () => {
    const fileStorageSrc = fs.readFileSync(path.join(ROOT, "js", "file-storage.js"), "utf8");
    const helperMatch = fileStorageSrc.match(/let persistenceRequestedOnSave = false;[\s\S]*?function requestPersistenceOnce\(\) \{[\s\S]*?\n  \}/);
    assert.ok(helperMatch, "requestPersistenceOnce helper found");
    let calls = 0;
    const sb = {
      Promise,
      requestPersistence: () => { calls += 1; return Promise.reject(new Error("denied")); },
    };
    vm.createContext(sb);
    vm.runInContext(helperMatch[0], sb, { filename: "file-storage.js" });

    sb.requestPersistenceOnce();
    sb.requestPersistenceOnce();
    await Promise.resolve();
    assert.equal(calls, 1, "requests persistent storage only once per session");
  });

  // === 9. Image URL normalization & validation ===
  await test("image URL inputs do not truncate and validate www., data:, and >2048 links", () => {
    const charSrc = fs.readFileSync(path.join(ROOT, "js", "character-management.js"), "utf8");
    const worldSrc = fs.readFileSync(path.join(ROOT, "js", "worldbuilding.js"), "utf8");
    assert.ok(!charSrc.includes('id="character-portrait" name="character-portrait" type="text" maxlength="2048"'), "character portrait has no silent maxlength");
    assert.ok(!worldSrc.includes('id="place-image" type="text" maxlength="2048"'), "place image has no silent maxlength");
    assert.ok(!worldSrc.includes('id="entry-image" type="text" maxlength="2048"'), "entry image has no silent maxlength");
    assert.ok(!worldSrc.includes('id="worldbuilding-resource-image" maxlength="2048"'), "world resource dialog image has no silent maxlength");
    assert.ok(charSrc.includes('/^www\\./i.test(rawPortrait) ? "https://" + rawPortrait : rawPortrait'), "character portrait prefixes www.");
    assert.ok(worldSrc.includes('/^www\\./i.test(rawImage) ? "https://" + rawImage : rawImage'), "world image prefixes www.");
    assert.ok(charSrc.includes("2,048 characters") && worldSrc.includes("2,048 characters"), "clear error for >2048 char links");
    assert.ok(charSrc.includes("data:") && worldSrc.includes("data:"), "clear error for data: links");
  });

  await test("unchanged saved images are not blocked by the new link limits", () => {
    const charSrc = fs.readFileSync(path.join(ROOT, "js", "character-management.js"), "utf8");
    const worldSrc = fs.readFileSync(path.join(ROOT, "js", "worldbuilding.js"), "utf8");
    assert.ok(charSrc.includes("newPortrait && !window.FictionTaleUploads?.has(portrait) && /^data:/i.test(portrait)"));
    assert.ok(worldSrc.includes("image !== entryImage(record)") && worldSrc.includes("image !== placeImage(record)") && worldSrc.includes("image === placeImage(current)"));
  });

  await test("project import accepts version history saved as a list and re-links it", async () => {
    const src = fs.readFileSync(path.join(ROOT, "js", "project-library.js"), "utf8");
    assert.ok(src.includes("LIST_HISTORY_KEYS.has(key)"));
    assert.ok(src.includes("projectId: projectId } : record"));
  });

  console.log(`\nALL ${passed} TESTS PASSED`);
})().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
