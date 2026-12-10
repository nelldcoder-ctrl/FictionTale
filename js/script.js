(function () {
  "use strict";

  const STORAGE_KEY = "fictiontale-next-theme";
  const THEME_COLORS = { light: "#fff3de", dark: "#121110" };

  const root = document.documentElement;
  const systemQuery = window.matchMedia("(prefers-color-scheme: dark)");
  let storageUnavailable = false;

  function readSavedTheme() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved === "light" || saved === "dark" ? saved : null;
    } catch (error) {
      if (!(error instanceof DOMException)) {
        throw error;
      }
      storageUnavailable = true;
      return null;
    }
  }

  function saveThemeOverride(theme) {
    try {
      if (theme === null) {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, theme);
      }
      storageUnavailable = false;
      return true;
    } catch (error) {
      if (!(error instanceof DOMException)) {
        throw error;
      }
      storageUnavailable = true;
      return false;
    }
  }

  function systemTheme() {
    return systemQuery.matches ? "dark" : "light";
  }

  function applyThemeState() {
    const saved = readSavedTheme();
    const resolved = saved || systemTheme();

    root.dataset.theme = resolved;

    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      colorSchemeMeta.setAttribute("content", saved || "light dark");
    }

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", THEME_COLORS[resolved]);
    }

    const label = "Switch to " + (resolved === "dark" ? "light" : "dark") + " mode";
    document.querySelectorAll("[data-theme-toggle]").forEach(function (button) {
      button.setAttribute("aria-label", label);
    });

    document.querySelectorAll("[data-theme-switch]").forEach(function (switchButton) {
      switchButton.setAttribute("aria-checked", String(resolved === "dark"));
    });

    return resolved;
  }

  function setTheme(mode) {
    const nextOverride = mode === "light" || mode === "dark" ? mode : null;
    const target = nextOverride || systemTheme();
    const saved = saveThemeOverride(nextOverride);

    if (!saved) {
      root.dataset.theme = target;
      const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
      if (colorSchemeMeta) colorSchemeMeta.setAttribute("content", nextOverride || "light dark");
      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta) themeColorMeta.setAttribute("content", THEME_COLORS[target]);
      const label = "Switch to " + (target === "dark" ? "light" : "dark") + " mode";
      document.querySelectorAll("[data-theme-toggle]").forEach(function (button) {
        button.setAttribute("aria-label", label);
      });
      document.querySelectorAll("[data-theme-switch]").forEach(function (switchButton) {
        switchButton.setAttribute("aria-checked", String(target === "dark"));
      });
    } else {
      applyThemeState();
    }

    window.dispatchEvent(new CustomEvent("fictiontale-theme-changed", {
      detail: { preference: nextOverride || "system", resolved: root.dataset.theme }
    }));

    return saved;
  }

  function toggleTheme() {
    const current = root.dataset.theme === "dark" ? "dark" : "light";
    const target = current === "dark" ? "light" : "dark";
    // Follow Modern Web Guidance two-state override: revert to system preference
    // by clearing the override when target matches the OS scheme.
    const nextOverride = target === systemTheme() ? "system" : target;
    return setTheme(nextOverride);
  }

  // ---- Top-layer Dialog & Popover Fallbacks (Modern Web Guidance) ----
  let supportsDisplayTransition;
  function canTransitionDisplay() {
    if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
    if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
      return false;
    }
    const probe = document.createElement("div");
    probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = "none";
    supportsDisplayTransition = getComputedStyle(probe).display === "block";
    probe.remove();
    return supportsDisplayTransition;
  }

  function supportsTopLayerExit() {
    return Boolean(window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay());
  }

  async function closeDialog(dialog) {
    if (!dialog || !dialog.open) return;
    if (!supportsTopLayerExit()) {
      if (dialog.hasAttribute("data-closing")) return;
      dialog.setAttribute("data-closing", "");
      const animations = typeof dialog.getAnimations === "function"
        ? dialog.getAnimations({ subtree: true })
        : [];
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map(function (anim) { return anim.finished; })),
          new Promise(function (resolve) { window.setTimeout(resolve, 1000); })
        ]);
      }
      if (!dialog.hasAttribute("data-closing")) return;
      dialog.removeAttribute("data-closing");
    }
    if (dialog.open) {
      dialog.close();
    }
  }

  function installDialogEnhancements() {
    const dialogs = document.querySelectorAll("dialog.app-dialog");
    dialogs.forEach(function (dialog) {
      dialog.addEventListener("cancel", function (event) {
        if (!supportsTopLayerExit()) {
          event.preventDefault();
          closeDialog(dialog);
        }
      });
    });

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = function (event, dialog) {
        const rect = dialog.getBoundingClientRect();
        return (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        );
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach(function (dialog) {
        let pressedOutside = false;
        dialog.addEventListener("pointerdown", function (event) {
          pressedOutside = outside(event, dialog);
        });
        dialog.addEventListener("pointerup", function (event) {
          if (pressedOutside && outside(event, dialog)) {
            closeDialog(dialog);
          }
          pressedOutside = false;
        });
      });
    }
  }

  function installPopoverFallback() {
    if (Object.hasOwn(HTMLElement.prototype, "popover")) return;
    document.addEventListener("click", function (event) {
      const trigger = event.target.closest("[popovertarget]");
      if (trigger) {
        const targetId = trigger.getAttribute("popovertarget");
        const pop = targetId ? document.getElementById(targetId) : null;
        if (!pop) return;
        const willOpen = !pop.classList.contains("is-popover-fallback-open");
        document.querySelectorAll("[popover].is-popover-fallback-open").forEach(function (other) {
          other.classList.remove("is-popover-fallback-open");
        });
        if (willOpen) pop.classList.add("is-popover-fallback-open");
        return;
      }
      if (!event.target.closest("[popover]")) {
        document.querySelectorAll("[popover].is-popover-fallback-open").forEach(function (openPop) {
          openPop.classList.remove("is-popover-fallback-open");
        });
      }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        document.querySelectorAll("[popover].is-popover-fallback-open").forEach(function (openPop) {
          openPop.classList.remove("is-popover-fallback-open");
        });
      }
    });
  }

  function hidePopover(element) {
    if (!element) return;
    if (typeof element.hidePopover === "function") {
      try {
        if (element.matches(":popover-open")) {
          element.hidePopover();
        }
      } catch (error) {
        // Ignore if not open.
      }
    } else {
      element.classList.remove("is-popover-fallback-open");
    }
  }

  // ---- Mobile Bottom Sliding Pill Geometry & Swipe Gesture ----
  function syncPillTrack(track) {
    if (!track) return;
    const active = track.querySelector(".mobile-pill-item.is-drag-target") ||
      track.querySelector(".mobile-pill-item.is-active");
    if (!active) {
      track.style.setProperty("--pill-x", "0px");
      track.style.setProperty("--pill-w", "0px");
      return;
    }
    const left = active.offsetLeft;
    const width = active.offsetWidth;
    track.style.setProperty("--pill-x", left + "px");
    track.style.setProperty("--pill-w", width + "px");
  }

  function syncAllMobilePills() {
    document.querySelectorAll("[data-pill-track]").forEach(syncPillTrack);
  }

  function bindMobilePillGestures() {
    const tracks = document.querySelectorAll("[data-pill-track]");
    const resizeObserver = typeof ResizeObserver === "function"
      ? new ResizeObserver(function (entries) {
          entries.forEach(function (entry) { syncPillTrack(entry.target); });
        })
      : null;

    tracks.forEach(function (track) {
      if (resizeObserver) resizeObserver.observe(track);

      let startX = 0;
      let startY = 0;
      let activePointerId = null;
      let dragging = false;
      let dragTarget = null;
      let suppressNextClick = false;

      function itemAtClientX(clientX) {
        const items = Array.from(track.querySelectorAll(".mobile-pill-item"));
        if (!items.length) return null;
        for (const item of items) {
          const rect = item.getBoundingClientRect();
          if (clientX >= rect.left && clientX <= rect.right) {
            return item;
          }
        }
        const firstRect = items[0].getBoundingClientRect();
        return clientX < firstRect.left ? items[0] : items[items.length - 1];
      }

      function clearDragState() {
        track.classList.remove("is-dragging");
        track.querySelectorAll(".is-drag-target").forEach(function (el) {
          el.classList.remove("is-drag-target");
        });
        syncPillTrack(track);
      }

      track.addEventListener("dragstart", function (event) {
        event.preventDefault();
      });

      track.addEventListener("pointerdown", function (event) {
        if (event.button !== 0 && event.pointerType === "mouse") return;
        activePointerId = event.pointerId;
        startX = event.clientX;
        startY = event.clientY;
        dragging = false;
        dragTarget = null;
      });

      track.addEventListener("pointermove", function (event) {
        if (activePointerId !== event.pointerId) return;
        const dx = event.clientX - startX;
        const dy = event.clientY - startY;

        if (!dragging) {
          if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
            dragging = true;
            track.classList.add("is-dragging");
            if (typeof track.setPointerCapture === "function") {
              try { track.setPointerCapture(event.pointerId); } catch (e) {}
            }
          } else if (Math.abs(dy) > 12) {
            activePointerId = null;
            return;
          } else {
            return;
          }
        }

        const candidate = itemAtClientX(event.clientX);
        if (candidate && candidate !== dragTarget) {
          if (dragTarget) dragTarget.classList.remove("is-drag-target");
          dragTarget = candidate;
          dragTarget.classList.add("is-drag-target");
          syncPillTrack(track);
        }
      });

      function finishDrag(event) {
        if (activePointerId !== event.pointerId) return;
        const wasDragging = dragging;
        const target = dragTarget;
        activePointerId = null;
        dragging = false;
        dragTarget = null;
        clearDragState();

        if (wasDragging && target) {
          suppressNextClick = true;
          window.setTimeout(function () { suppressNextClick = false; }, 120);
          target.click();
        }
      }

      track.addEventListener("pointerup", finishDrag);
      track.addEventListener("pointercancel", function () {
        activePointerId = null;
        dragging = false;
        dragTarget = null;
        clearDragState();
      });

      track.addEventListener("click", function (event) {
        if (suppressNextClick && event.isTrusted) {
          suppressNextClick = false;
          event.preventDefault();
          event.stopPropagation();
        }
      }, true);
    });
  }

  window.FictionTaleTheme = {
    toggle: toggleTheme,
    setTheme: setTheme,
    getTheme: function () { return root.dataset.theme; },
    getPreference: function () { return readSavedTheme() || "system"; },
    isSystemDefault: function () { return !readSavedTheme(); }
  };

  window.FictionTaleUI = {
    closeDialog: closeDialog,
    hidePopover: hidePopover,
    syncMobilePills: syncAllMobilePills
  };

  applyThemeState();

  systemQuery.addEventListener("change", function () {
    if (!readSavedTheme()) {
      applyThemeState();
    }
  });

  window.addEventListener("storage", function (event) {
    if (event.key === STORAGE_KEY || event.key === null) {
      applyThemeState();
    }
  });

  document.addEventListener("DOMContentLoaded", function () {
    const themeStatus = document.getElementById("theme-status");
    const updateList = document.querySelector(".update-list");
    const emptyUpdatesMessage = document.querySelector(".updates-empty");

    applyThemeState();
    installDialogEnhancements();
    installPopoverFallback();
    bindMobilePillGestures();
    syncAllMobilePills();

    if (self.FICTION_TALE_VERSION) {
      document.querySelectorAll("[data-app-version]").forEach(function (element) {
        element.textContent = "Version " + self.FICTION_TALE_VERSION;
      });
    }

    if (updateList && emptyUpdatesMessage) {
      emptyUpdatesMessage.hidden = updateList.children.length > 0;
    }

    if (storageUnavailable && themeStatus) {
      themeStatus.textContent =
        "Theme preference could not be read. The theme follows your system preference.";
    }

    const themeButton = document.querySelector("#theme-toggle");
    if (themeButton) {
      themeButton.addEventListener("click", function () {
        const saved = toggleTheme();
        const mode = root.dataset.theme;
        if (themeStatus) {
          themeStatus.textContent = saved
            ? (mode === "dark" ? "Dark mode enabled." : "Light mode enabled.")
            : "Theme changed for this session, but your browser could not save the preference.";
        }
      });
    }
  });
})();
