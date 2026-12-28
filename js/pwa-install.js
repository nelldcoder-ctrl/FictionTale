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
    window.addEventListener("load", function () {
      const serviceWorkerUrl = new URL("service-worker.js", document.baseURI);
      const serviceWorkerScope = new URL("./", document.baseURI).pathname;

      navigator.serviceWorker.register(serviceWorkerUrl.href, { scope: serviceWorkerScope })
        .catch(function (error) {
          console.warn("FictionTale service worker registration failed:", error);
        });
    });
  }
})();
