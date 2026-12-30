(function () {
  "use strict";

  const installButton = document.getElementById("install-app-button");
  if (!installButton) return;

  const installDialog = document.getElementById("pwa-install-dialog");
  const closeDialogButton = document.getElementById("pwa-install-close");
  const instructionText = document.getElementById("pwa-install-instructions");
  const standaloneQuery = window.matchMedia("(display-mode: standalone)");
  const minimalUiQuery = window.matchMedia("(display-mode: minimal-ui)");
  const fullscreenQuery = window.matchMedia("(display-mode: fullscreen)");
  const windowControlsQuery = window.matchMedia("(display-mode: window-controls-overlay)");
  let deferredInstallPrompt = null;

  function isLocalhost() {
    const hostname = window.location.hostname.toLowerCase();
    return hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]" ||
      hostname === "::1" ||
      hostname.endsWith(".localhost");
  }

  // Service workers and PWA installation require HTTPS, except for localhost.
  // In particular, file:// may report a secure context in some browsers, but
  // ServiceWorkerContainer.register() still rejects file: script URLs.
  function isSupportedPwaOrigin() {
    const protocol = window.location.protocol;
    return protocol === "https:" || (protocol === "http:" && isLocalhost());
  }

  const canUsePwaFeatures = isSupportedPwaOrigin() && window.isSecureContext;

  function isInstalled() {
    return standaloneQuery.matches ||
      minimalUiQuery.matches ||
      fullscreenQuery.matches ||
      windowControlsQuery.matches ||
      window.navigator.standalone === true;
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent) ||
      (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
  }

  function isAndroidFirefox() {
    const ua = window.navigator.userAgent;
    return /android/i.test(ua) && /firefox/i.test(ua);
  }

  function isSafariOnMac() {
    const ua = window.navigator.userAgent;
    const isMac = /macintosh|mac os x/i.test(ua) && window.navigator.maxTouchPoints <= 1;
    return isMac && /safari/i.test(ua) && !/chrome|chromium|crios|edg|firefox|fxios|opr/i.test(ua);
  }

  function hideInstallButton() {
    installButton.hidden = true;
  }

  // The button is always offered on the landing page unless the app is
  // already running as an installed app. Browsers that fire
  // beforeinstallprompt get the native prompt; every other browser (and
  // unsupported origins such as file://) gets a short how-to dialog.
  function showInstallButton() {
    if (!isInstalled()) installButton.hidden = false;
  }

  function setInstructions(message) {
    if (instructionText) instructionText.textContent = message;
  }

  function openInstructions() {
    if (!installDialog) return;
    if (typeof installDialog.showModal === "function") {
      if (!installDialog.open) installDialog.showModal();
    } else {
      window.alert(instructionText ? instructionText.textContent : "Use your browser menu to install FictionTale.");
    }
  }

  function isFirefoxDesktop() {
    const ua = window.navigator.userAgent;
    return /firefox/i.test(ua) && !/android/i.test(ua) && !/mobile|tablet/i.test(ua);
  }

  function openManualInstallInstructions() {
    if (!canUsePwaFeatures) {
      setInstructions("FictionTale can only be installed from its hosted HTTPS address (or from localhost while developing). Open the published site in your browser, then choose Install App again.");
    } else if (isIOS()) {
      setInstructions("Open your browser's Share menu, choose ‘Add to Home Screen’, then tap Add. If that option is unavailable in your browser, open FictionTale in Safari and try again.");
    } else if (isAndroidFirefox()) {
      setInstructions("Open Firefox's menu (⋮), then choose ‘Install’ or ‘Add to Home screen’. Follow the on-screen steps to add FictionTale to your device.");
    } else if (isSafariOnMac()) {
      setInstructions("In Safari on macOS 14 or later, open the File menu and choose ‘Add to Dock’ to install FictionTale as an app.");
    } else if (isFirefoxDesktop()) {
      setInstructions("Firefox on desktop doesn't support installing web apps. Open FictionTale in Chrome, Edge or Brave to install it, or bookmark this page.");
    } else {
      setInstructions("Open your browser's menu (⋮ or ≡) and choose ‘Install FictionTale’, ‘Install app’ or ‘Add to Home screen’. In Chrome and Edge you can also use the install icon in the address bar.");
    }
    openInstructions();
  }

  installButton.addEventListener("click", async function () {
    if (isInstalled()) {
      hideInstallButton();
      return;
    }

    if (deferredInstallPrompt) {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;

      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice && choice.outcome === "accepted") hideInstallButton();
      } catch (error) {
        console.warn("FictionTale install prompt could not be opened:", error);
      }
      return;
    }

    openManualInstallInstructions();
  });

  if (closeDialogButton && installDialog) {
    closeDialogButton.addEventListener("click", function () {
      installDialog.close();
    });
    installDialog.addEventListener("click", function (event) {
      if (event.target === installDialog) installDialog.close();
    });
  }

  window.addEventListener("beforeinstallprompt", function (event) {
    if (isInstalled()) return;
    event.preventDefault();
    deferredInstallPrompt = event;
    showInstallButton();
  });

  window.addEventListener("appinstalled", function () {
    deferredInstallPrompt = null;
    hideInstallButton();
  });

  function syncInstallState() {
    if (isInstalled()) {
      deferredInstallPrompt = null;
      hideInstallButton();
      return;
    }
    showInstallButton();
  }

  [standaloneQuery, minimalUiQuery, fullscreenQuery, windowControlsQuery].forEach(function (query) {
    if (query.addEventListener) query.addEventListener("change", syncInstallState);
    else if (query.addListener) query.addListener(syncInstallState);
  });

  syncInstallState();

  // Never attempt to register a service worker from file:// or another
  // unsupported origin. Browsers require an HTTPS URL (localhost is exempt).
  if (canUsePwaFeatures && "serviceWorker" in navigator) {
    let waitingWorker = null;
    let updateDismissed = false;
    let userRequestedReload = false;
    let reloading = false;
    let updateNoticeEl = null;

    function reloadOnce() {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    }

    function hasUnsavedOtherForm() {
      // Check Character, Planning, and Worldbuilding editors via their beforeunload guards.
      const beforeUnloadEvent = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(beforeUnloadEvent);
      if (beforeUnloadEvent.defaultPrevented) return true;

      // Check for any open dialog containing unsaved form input.
      const openDialogs = document.querySelectorAll("dialog[open]");
      for (let i = 0; i < openDialogs.length; i += 1) {
        const dialog = openDialogs[i];
        if (dialog.id === "pwa-install-dialog" || dialog.id === "reference-panel" || dialog.id === "quick-switch-dialog") {
          continue;
        }
        if (dialog.hasAttribute("data-writing-unsaved-dialog")) return true;
        const fields = dialog.querySelectorAll("input, textarea, select");
        for (let j = 0; j < fields.length; j += 1) {
          const field = fields[j];
          const type = (field.type || "").toLowerCase();
          if (type === "hidden" || type === "submit" || type === "button" || type === "reset") continue;
          if (type === "checkbox" || type === "radio") {
            if (field.checked !== field.defaultChecked) return true;
          } else if (field.tagName === "SELECT") {
            const opts = field.options || [];
            for (let k = 0; k < opts.length; k += 1) {
              if (opts[k].selected !== opts[k].defaultSelected) return true;
            }
          } else if (field.value !== field.defaultValue) {
            return true;
          }
        }
      }
      return false;
    }

    function ensureUpdateNotice() {
      if (updateNoticeEl) return updateNoticeEl;
      const notice = document.createElement("div");
      notice.id = "app-update-notice";
      notice.className = "app-update-notice";
      notice.setAttribute("role", "status");
      notice.setAttribute("aria-live", "polite");
      notice.hidden = true;

      const message = document.createElement("p");
      message.className = "app-update-notice__message";
      message.textContent = "A new version is ready.";

      const errorEl = document.createElement("p");
      errorEl.className = "app-update-notice__error";
      errorEl.hidden = true;

      const actions = document.createElement("div");
      actions.className = "app-update-notice__actions";

      const reloadBtn = document.createElement("button");
      reloadBtn.type = "button";
      reloadBtn.className = "button button-primary";
      reloadBtn.textContent = "Reload";

      const laterBtn = document.createElement("button");
      laterBtn.type = "button";
      laterBtn.className = "button button-quiet";
      laterBtn.textContent = "Later";

      actions.appendChild(reloadBtn);
      actions.appendChild(laterBtn);
      notice.appendChild(message);
      notice.appendChild(errorEl);
      notice.appendChild(actions);
      document.body.appendChild(notice);

      laterBtn.addEventListener("click", function () {
        updateDismissed = true;
        errorEl.hidden = true;
        errorEl.textContent = "";
        notice.hidden = true;
      });

      reloadBtn.addEventListener("click", async function () {
        if (reloadBtn.disabled) return;
        reloadBtn.disabled = true;
        errorEl.hidden = true;
        errorEl.textContent = "";

        try {
          if (window.FictionTaleStories && typeof window.FictionTaleStories.saveActiveDraft === "function") {
            const saveResult = await window.FictionTaleStories.saveActiveDraft();
            if (!saveResult || !saveResult.ok) {
              errorEl.textContent = (saveResult && saveResult.message) || "Could not save your manuscript. Please try again before reloading.";
              errorEl.hidden = false;
              reloadBtn.disabled = false;
              return;
            }
          }

          if (hasUnsavedOtherForm()) {
            errorEl.textContent = "Finish or save your open form before reloading.";
            errorEl.hidden = false;
            reloadBtn.disabled = false;
            return;
          }

          if (waitingWorker) {
            userRequestedReload = true;
            waitingWorker.postMessage({ type: "SKIP_WAITING" });
          } else {
            // Another tab already activated the update.
            reloadOnce();
          }
        } catch (err) {
          errorEl.textContent = (err && err.message) || "Could not save your work before reloading.";
          errorEl.hidden = false;
          reloadBtn.disabled = false;
        }
      });

      updateNoticeEl = notice;
      return notice;
    }

    function showUpdateNotice(worker) {
      if (worker) waitingWorker = worker;
      if (updateDismissed) return;
      const notice = ensureUpdateNotice();
      notice.hidden = false;
    }

    function trackInstallingWorker(worker, hadController) {
      if (!worker) return;
      worker.addEventListener("statechange", function () {
        if (worker.state === "installed" && navigator.serviceWorker.controller && hadController) {
          showUpdateNotice(worker);
        }
      });
    }

    window.addEventListener("load", function () {
      const serviceWorkerUrl = new URL("service-worker.js", document.baseURI);
      const serviceWorkerScope = new URL("./", document.baseURI).pathname;
      const hadController = Boolean(navigator.serviceWorker.controller);

      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (userRequestedReload) {
          reloadOnce();
          return;
        }
        // Another tab activated the update: only show the notice here.
        if (hadController) showUpdateNotice(null);
      });

      navigator.serviceWorker.register(serviceWorkerUrl.href, { scope: serviceWorkerScope })
        .then(function (registration) {
          if (registration.waiting && hadController) {
            showUpdateNotice(registration.waiting);
          }

          registration.addEventListener("updatefound", function () {
            trackInstallingWorker(registration.installing, hadController);
          });

          document.addEventListener("visibilitychange", function () {
            if (document.visibilityState === "visible") {
              registration.update().catch(function () {});
            }
          });
        })
        .catch(function (error) {
          console.warn("FictionTale service worker registration failed:", error);
        });
    });
  }
})();
