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

    window.addEventListener("hashchange", function () {
      document.querySelectorAll("dialog[open]").forEach(function (dialog) {
        if (dialog.hasAttribute("data-writing-unsaved-dialog") || dialog.hasAttribute("data-lock-dialog")) {
          return;
        }
        closeDialog(dialog);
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
        const items = Array.from(track.querySelectorAll(".mobile-pill-item:not(.is-disabled)"));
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
        track.classList.remove("is-dragging", "is-following");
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

        const active = track.querySelector(".mobile-pill-item.is-drag-target, .mobile-pill-item.is-active");
        if (active) {
          const width = active.offsetWidth;
          const x = event.clientX - track.getBoundingClientRect().left - width / 2;
          track.style.setProperty("--drag-w", width + "px");
          track.style.setProperty("--drag-x", Math.max(0, Math.min(x, track.clientWidth - width)) + "px");
          track.classList.add("is-following");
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

  function confirmDialog(message, options) {
    const dialog = document.getElementById("app-confirm-dialog");
    if (!dialog) return Promise.resolve(window.confirm(message));
    const titleEl = document.getElementById("app-confirm-title");
    const messageEl = document.getElementById("app-confirm-message");
    const okBtn = document.getElementById("app-confirm-ok");
    const cancelBtn = document.getElementById("app-confirm-cancel");
    if (titleEl) titleEl.textContent = (options && options.title) || "Confirm action";
    if (messageEl) messageEl.textContent = message || "";
    if (okBtn) okBtn.textContent = (options && options.confirmLabel) || "Confirm";
    if (cancelBtn) cancelBtn.textContent = (options && options.cancelLabel) || "Cancel";

    return new Promise(function (resolve) {
      let settled = false;
      function finish(result) {
        if (settled) return;
        settled = true;
        if (okBtn) okBtn.removeEventListener("click", onOk);
        if (cancelBtn) cancelBtn.removeEventListener("click", onCancel);
        dialog.removeEventListener("close", onClose);
        closeDialog(dialog);
        resolve(result);
      }
      function onOk() { finish(true); }
      function onCancel() { finish(false); }
      function onClose() { finish(false); }
      if (okBtn) okBtn.addEventListener("click", onOk);
      if (cancelBtn) cancelBtn.addEventListener("click", onCancel);
      dialog.addEventListener("close", onClose);
      if (!dialog.open) dialog.showModal();
    });
  }

  function promptDialog(message, defaultValue, options) {
    const dialog = document.getElementById("app-prompt-dialog");
    if (!dialog) return Promise.resolve(window.prompt(message, defaultValue));
    const form = document.getElementById("app-prompt-form");
    const titleEl = document.getElementById("app-prompt-title");
    const messageEl = document.getElementById("app-prompt-message");
    const input = document.getElementById("app-prompt-input");
    const okBtn = document.getElementById("app-prompt-ok");
    const cancelBtn = document.getElementById("app-prompt-cancel");
    if (titleEl) titleEl.textContent = (options && options.title) || "Enter value";
    if (messageEl) messageEl.textContent = message || "";
    if (okBtn) okBtn.textContent = (options && options.confirmLabel) || "OK";
    if (input) input.value = defaultValue == null ? "" : String(defaultValue);

    return new Promise(function (resolve) {
      let settled = false;
      function finish(result) {
        if (settled) return;
        settled = true;
        if (form) form.removeEventListener("submit", onSubmit);
        if (cancelBtn) cancelBtn.removeEventListener("click", onCancel);
        dialog.removeEventListener("close", onClose);
        closeDialog(dialog);
        resolve(result);
      }
      function onSubmit(event) {
        event.preventDefault();
        finish(input ? input.value : "");
      }
      function onCancel() { finish(null); }
      function onClose() { finish(null); }
      if (form) form.addEventListener("submit", onSubmit);
      if (cancelBtn) cancelBtn.addEventListener("click", onCancel);
      dialog.addEventListener("close", onClose);
      if (!dialog.open) dialog.showModal();
      if (input) input.select();
    });
  }

  function installQuickSwitch() {
    const dialog = document.getElementById("quick-switch-dialog");
    const openBtn = document.getElementById("workspace-quick-jump-open");
    const closeBtn = document.getElementById("quick-switch-close");
    const input = document.getElementById("quick-switch-input");
    const list = document.getElementById("quick-switch-list");
    if (!dialog || !list) return;

    function openPalette() {
      if (input) input.value = "";
      list.querySelectorAll(".quick-switch-item").forEach(function (item) {
        item.hidden = false;
      });
      if (!dialog.open) dialog.showModal();
      if (input) input.focus();
    }

    if (openBtn) openBtn.addEventListener("click", openPalette);
    if (closeBtn) closeBtn.addEventListener("click", function () { closeDialog(dialog); });

    if (input) {
      input.addEventListener("input", function () {
        const q = input.value.trim().toLowerCase();
        list.querySelectorAll(".quick-switch-item").forEach(function (item) {
          const text = item.textContent.toLowerCase();
          item.hidden = Boolean(q) && !text.includes(q);
        });
      });
    }

    list.addEventListener("click", function (event) {
      const actionBtn = event.target.closest("[data-quick-action]");
      if (actionBtn && actionBtn.dataset.quickAction === "toggle-theme") {
        toggleTheme();
        closeDialog(dialog);
        return;
      }
      const link = event.target.closest("[data-quick-jump]");
      if (link) {
        closeDialog(dialog);
      }
    });

    document.addEventListener("keydown", function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialog.open) {
          closeDialog(dialog);
        } else {
          openPalette();
        }
      }
    });
  }

  // B2: Compact collapsible filter disclosure for library toolbars on narrow phones.
  function installMobileFilterDisclosures() {
    const SELECTOR = ".story-library-controls, .character-library-controls, .worldbuilding-controls";
    const filterState = new WeakMap();
    const expandedByKey = new Map();

    function containerKey(container) {
      return (container.className || "").split(/\s+/).filter(Boolean).slice(0, 1).join("") + ":" +
        (container.closest("[id]")?.id || "root");
    }

    function countActiveFilters(container) {
      let active = 0;
      container.querySelectorAll("select").forEach(function (select) {
        const defaultValue = select.options.length ? select.options[0].value : "";
        if (select.value !== defaultValue) active += 1;
      });
      return active;
    }

    function updateContainer(container) {
      const toggle = container.querySelector(".mobile-filter-toggle");
      const clearBtn = container.querySelector(".mobile-filter-clear");
      if (!toggle || !clearBtn) return;
      const count = countActiveFilters(container);
      const isExpanded = expandedByKey.get(containerKey(container)) === true;
      container.classList.toggle("is-filters-collapsed", !isExpanded);
      toggle.setAttribute("aria-expanded", String(isExpanded));
      toggle.textContent = count > 0 ? "Filters (" + count + ")" : "Filters";
      clearBtn.hidden = count === 0;
    }

    function enhance(container) {
      if (filterState.has(container)) {
        updateContainer(container);
        return;
      }
      const selects = container.querySelectorAll("select");
      if (!selects.length) return;
      filterState.set(container, true);

      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "mobile-filter-toggle";
      toggle.setAttribute("aria-expanded", "false");
      toggle.textContent = "Filters";

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "mobile-filter-clear";
      clearBtn.textContent = "Clear filters";
      clearBtn.hidden = true;

      const searchLabel = container.querySelector("label.story-search, label.character-search") ||
        Array.from(container.querySelectorAll("label")).find(function (label) {
          return Boolean(label.querySelector('input[type="search"]'));
        });

      if (searchLabel && searchLabel.nextSibling) {
        container.insertBefore(toggle, searchLabel.nextSibling);
      } else {
        container.prepend(toggle);
      }
      container.appendChild(clearBtn);

      toggle.addEventListener("click", function () {
        const key = containerKey(container);
        const next = !(expandedByKey.get(key) === true);
        expandedByKey.set(key, next);
        updateContainer(container);
      });

      clearBtn.addEventListener("click", function () {
        container.querySelectorAll("select").forEach(function (select) {
          if (select.options.length && select.value !== select.options[0].value) {
            select.value = select.options[0].value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
          }
        });
        updateContainer(container);
      });

      container.addEventListener("change", function (event) {
        if (event.target && event.target.tagName === "SELECT") {
          updateContainer(container);
        }
      });

      updateContainer(container);
    }

    function scan() {
      document.querySelectorAll(SELECTOR).forEach(enhance);
    }

    scan();
    let scheduled = false;
    const observer = new MutationObserver(function () {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(function () {
        scheduled = false;
        scan();
      });
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  // Landing page guides, shown in a dialog. Wording matches content/tutorial/.
  function installGuideDialog() {
    const dialog = document.getElementById("guide-dialog");
    const body = document.getElementById("guide-dialog-body");
    const title = document.getElementById("guide-dialog-title");
    const closeBtn = document.getElementById("guide-dialog-close");
    if (!dialog || !body || !title || !closeBtn) return;
    const GUIDES = {
      quick: { title: "Creative Studio Quick Start", blocks: [["ol", [["strong", "Open a project."], ["", " From the Project Library, open a sample project or create your own. In the workspace, choose "], ["strong", "Overview"], ["", " in the sidebar to review your project details and progress. Your work is saved on this device."]]], ["ol", [["strong", "Start a story."], ["", " Choose "], ["strong", "Stories → New story"], ["", ", add a title, and start writing. Your draft appears in the Stories list so you can return to it."]]], ["ol", [["strong", "Add characters."], ["", " Open "], ["strong", "Characters → Character editor"], ["", ", create a profile, and save it. In your story editor, open "], ["strong", "Story details"], ["", " and select the characters who appear in that story. Use "], ["strong", "Cast"], ["", " to browse the profiles and assign a primary "], ["strong", "Cast Group"], ["", "."]]], ["ol", [["strong", "Build the setting."], ["", " Under "], ["strong", "Worldbuilding"], ["", ", add a "], ["strong", "Place"], ["", " for a location and link it to stories or characters when useful. Add a separate "], ["strong", "World Entry"], ["", " for things like a group, artifact, rule, species, or language."]]], ["ol", [["strong", "Plan your next step."], ["", " Choose "], ["strong", "Planning"], ["", " in the sidebar. On "], ["strong", "Start here"], ["", ", make a prompt or add a scene card. Open "], ["strong", "Ideas"], ["", " for prompts and moodboards, "], ["strong", "Outline"], ["", " for the timeline and plot outline, or "], ["strong", "Tracking"], ["", " for relationships."]]], ["ol", [["strong", "Organize your chapters."], ["", " In an open story, use the "], ["strong", "Chapter Workspace"], ["", " to review and manage chapter structure. Choose "], ["strong", "Planning"], ["", " for writing goals, notes and to-do lists, continuity checks, and scene idea cards."]]], ["p", [["", "For clear steps and the expected result of each tool, open "], ["strong", "Help & guides → Creative Studio Detailed Guide"], ["", ". To keep a separate copy of your work, open "], ["strong", "Settings → Data & Storage"], ["", " and export a backup."]]]] },
      detailed: { title: "Creative Studio Detailed Guide", blocks: [["p", [["", "This guide walks through each workspace module in FictionTale and how your stories, characters, worldbuilding, and plans connect."]]], ["h3", [["", "1. Project Library & Overview"]]], ["ul", [["strong", "Create or open a project:"], ["", " From the Project Library ("], ["code", "#projects"], ["", "), create a new project or open an editable copy of a sample project."]]], ["ul", [["strong", "Continue where you left off:"], ["", " The featured card highlights your most recently opened project."]]], ["ul", [["strong", "Overview:"], ["", " Inside a project, the Overview shows your project identity banner, progress milestones, quick actions, and recent activity."]]], ["ul", [["strong", "Project switcher:"], ["", " Use the dropdown in the workspace header to switch between projects without returning to the library."]]], ["h3", [["", "2. Stories & Chapters"]]], ["ul", [["strong", "Story Library:"], ["", " Create, search, filter by status ("], ["em", "Outlining"], ["", ", "], ["em", "Drafting"], ["", ", "], ["em", "Paused"], ["", ", "], ["em", "Complete"], ["", "), and sort your manuscripts."]]], ["ul", [["strong", "Grid & list views:"], ["", " Toggle between card grid and list presentation using the view buttons."]]], ["ul", [["strong", "Chapters:"], ["", " Inside a story, add, rename, organize, or move chapters to "], ["em", "Recently Deleted"], ["", ". Deleted stories and chapters can be restored later."]]], ["h3", [["", "3. Characters"]]], ["ul", [["strong", "Cast & Profiles:"], ["", " Create character profiles, organize them into cast groups, and define relationships."]]], ["ul", [["strong", "Development:"], ["", " Track deeper character details and revision history."]]], ["ul", [["strong", "Linking:"], ["", " Connect characters to stories and places so your cast stays consistent across drafts."]]], ["h3", [["", "4. Worldbuilding"]]], ["ul", [["strong", "Places:"], ["", " Record locations and link them to related stories or characters."]]], ["ul", [["strong", "World Entries:"], ["", " Document lore such as factions, artifacts, rules, species, or languages."]]], ["ul", [["strong", "Relationships:"], ["", " Connect entries together to map how elements of your world relate."]]], ["h3", [["", "5. Planning"]]], ["ul", [["strong", "Plot & Structure:"], ["", " Organize acts, sequences, and plot beats."]]], ["ul", [["strong", "Scene Cards & Prompts:"], ["", " Capture ideas quickly before placing them into chapters."]]], ["ul", [["strong", "Timeline, Goals & Continuity:"], ["", " Track timeline events, writing goals, tasks/notes, and continuity facts or issues."]]], ["h3", [["", "6. Settings & Backups"]]], ["ul", [["strong", "Local storage:"], ["", " Your work is saved in your browser on this device."]]], ["ul", [["strong", "Export & Import:"], ["", " Use "], ["strong", "Export Project"], ["", " or "], ["strong", "Export library"], ["", " to save JSON backups, and "], ["strong", "Import content"], ["", " / "], ["strong", "Import project"], ["", " to merge or restore collections."]]], ["ul", [["strong", "Theme:"], ["", " Toggle between light and dark mode from the header, sidebar footer, or mobile menu."]]]] }
    };

    document.querySelectorAll("[data-guide]").forEach(function (button) {
      button.addEventListener("click", function () {
        const guide = GUIDES[button.dataset.guide];
        title.textContent = guide.title;
        body.textContent = "";
        let list = null;
        guide.blocks.forEach(function (block) {
          const isItem = block[0] === "ul" || block[0] === "ol";
          if (isItem && (!list || list.localName !== block[0])) list = body.appendChild(document.createElement(block[0]));
          if (!isItem) list = null;
          const node = (isItem ? list : body).appendChild(document.createElement(isItem ? "li" : block[0]));
          block[1].forEach(function (part) {
            const child = part[0] ? document.createElement(part[0]) : document.createTextNode(part[1]);
            if (part[0]) child.textContent = part[1];
            node.appendChild(child);
          });
        });
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
        body.scrollTop = 0;
      });
    });
    closeBtn.addEventListener("click", function () { closeDialog(dialog); });
  }

  // Landing page changelog overlay modal (embedded newest entries, no external .md file access).
  function installChangelogDialog() {
    const trigger = document.getElementById("changelog-open-link");
    const dialog = document.getElementById("changelog-dialog");
    const body = document.getElementById("changelog-dialog-body");
    const closeBtn = document.getElementById("changelog-dialog-close");
    if (!trigger || !dialog || !body || !closeBtn) return;

    const CHANGELOG_ENTRIES = [
      { version: "Version 2.6.0", date: "December 29, 2026", sections: [{ heading: "Changes", items: ["Book series, Research board and Tags on Project Overview.", "Story templates, character and place templates, and a relationship graph.", "Master Timeline plotlines and filtering, and Scene Cards grouped by act.", "Chapter mentions and connections on place and entry pages, and wider Jump to search.", "New dropdown styles, page fades and smoother mobile navigation.", "The backup reminder waits for your edits and shows at most once a day.", "Fixes for updates, the offline copy, page flicker, light mode buttons and small phones."] }] },
      { version: "Version 2.5.0", date: "December 28, 2026", sections: [{ heading: "Changes", items: ["Drag to reorder chapters and to move characters between groups.", "Upload pictures from your device, then zoom and position them.", "Search stories, chapters, characters, places and world entries from Jump to (Ctrl+K).", "Writing Workspace improvements: toolbar stays in view, find and replace, and word counts."] }] },
      {
        version: "Version 2.4.0",
        date: "December 27, 2026",
        sections: [{ heading: "Changes", items: ["World Building: entry pages use the full width and show their picture, pictures on place pages and previews are no longer heavily cropped, and pop-up spacing is fixed.", "Export places and world entries as CSV, Word or Markdown. Private notes are left out unless you choose to include them.", "Adjust a character portrait with zoom and position controls without changing the original image.", "Character development is easier to find, with counts on the profile and editor, a button on library cards and an Export sheet shortcut.", "The landing page guides open in a window, and the duplicate changelog was removed from Settings.", "Project and backup imports skip an unsupported embedded image instead of rejecting the whole file."] }]
      },
      {
        version: "Version 2.3.0",
        date: "December 26, 2026",
        sections: [
          {
            heading: "Changes",
            items: [
              "Continue Writing opens the Writing Workspace directly at the last edited chapter (or first chapter if none recorded); Story Details hides the Story Library header.",
              "Consistent labels: Characters, World Building, Chapter (instead of Section in the Writing Workspace), and Active Stories.",
              "Phone editor: chapter drawer now has a visible close button and auto-closes when a chapter is selected; Undo and Redo stay visible outside the edge-faded scrolling toolbar with 40px+ buttons; bottom nav hides while editing.",
              "Import story now uses a light outlined button aligned with New story; removed the inert top-right profile icon; preserved existing character and place links on story backup import.",
              "Security & storage: moved inline head scripts to js/head-bootstrap.js, added a Content Security Policy, warned on remote image URLs during import, and requested persistent storage once after the first save.",
              "Grouped the 11 Planning views into Outline, Ideas, and Tracking; cleaned up headers, buttons, zero counters, dark-mode Tracking cards, filter controls, view toggles, Settings scrolling tabs, and Project Overview's 2 × 2 card grid.",
              "Fixed undefined CSS variables and missing line-clamp rules, defined shared font-size/radius tokens, aligned movable media queries, and updated service-worker cache to fictiontale-shell-v2.5.4.",
              "Portrait and world image URL fields now add https:// for links starting with www., show clear errors for links over 2,048 characters or starting with data: instead of truncating, and open dialogs close on route changes (including browser Back) while keeping unsaved-changes warnings."
            ]
          }
        ]
      },
      {
        version: "Version 2.2.0",
        date: "December 24, 2026",
        sections: [
          {
            heading: "Changes",
            items: [
              "Export stories as PDF, Word, EPUB or Markdown.",
              "Editing is now limited to one open tab, to stop tabs overwriting each other."
            ]
          }
        ]
      },
      {
        version: "Version 2.1.8",
        date: "December 24, 2026",
        sections: [
          {
            heading: "Changes",
            items: [
              "Story Library can export a story as a reading copy or backup file, and import a story backup as a new story."
            ]
          }
        ]
      },
      {
        version: "Version 2.1.7",
        date: "December 24, 2026",
        sections: [
          {
            heading: "Changes",
            items: [
              "Formatting buttons now clearly show on or off, Enter respects the tools you turned off, and the heading menu was removed."
            ]
          }
        ]
      },
      {
        version: "Version 2.1.6",
        date: "December 24, 2026",
        sections: [
          {
            heading: "Changes",
            items: [
              "Matched the Project Overview card icons to the navigation icons and tightened the card spacing."
            ]
          }
        ]
      },
      {
        version: "Version 2.1.5",
        date: "December 24, 2026",
        sections: [
          {
            heading: "Changes",
            items: [
              "Simplified the writing workspace with a sections sidebar, quick section creation, autosave, and font and text size options."
            ]
          }
        ]
      },
      {
        version: "Version 0.1",
        date: "October 27, 2026",
        sections: [
          {
            heading: "Where it all began",
            items: [
              "Project OC Creation started."
            ]
          }
        ]
      }
    ];

    let rendered = false;

    function renderEntries(entries) {
      body.innerHTML = "";
      entries.forEach(function (entry, index) {
        const card = document.createElement("article");
        card.className = "changelog-card";

        const head = document.createElement("div");
        head.className = "changelog-card__head";

        const titleWrap = document.createElement("div");
        titleWrap.className = "changelog-card__title-wrap";

        const heading = document.createElement("h3");
        heading.className = "changelog-card__version";
        heading.textContent = entry.version;
        titleWrap.appendChild(heading);

        if (index === 0) {
          const badge = document.createElement("span");
          badge.className = "changelog-card__badge";
          badge.textContent = "LATEST";
          titleWrap.appendChild(badge);
        }
        head.appendChild(titleWrap);

        if (entry.date) {
          const dateEl = document.createElement("span");
          dateEl.className = "changelog-card__date";
          dateEl.textContent = entry.date;
          head.appendChild(dateEl);
        }
        card.appendChild(head);

        entry.sections.forEach(function (section) {
          if (entry.sections.length > 1 || section.heading !== "Changes") {
            const sub = document.createElement("h4");
            sub.className = "changelog-card__subheading";
            sub.textContent = section.heading;
            card.appendChild(sub);
          }
          const list = document.createElement("ul");
          list.className = "changelog-card__list";
          section.items.forEach(function (itemText) {
            const li = document.createElement("li");
            li.textContent = itemText;
            list.appendChild(li);
          });
          card.appendChild(list);
        });

        body.appendChild(card);
      });
    }

    function ensureRendered() {
      if (rendered) return;
      renderEntries(CHANGELOG_ENTRIES);
      rendered = true;
    }

    trigger.addEventListener("click", function () {
      ensureRendered();
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    });

    closeBtn.addEventListener("click", function () {
      closeDialog(dialog);
      trigger.focus();
    });

    dialog.addEventListener("cancel", function () {
      window.setTimeout(function () { trigger.focus(); }, 0);
    });
  }

  window.FictionTaleUI = {
    closeDialog: closeDialog,
    hidePopover: hidePopover,
    syncMobilePills: syncAllMobilePills,
    confirmDialog: confirmDialog,
    promptDialog: promptDialog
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
    installQuickSwitch();
    bindMobilePillGestures();
    syncAllMobilePills();
    installMobileFilterDisclosures();
    installChangelogDialog();
    installGuideDialog();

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

// Only one tab may edit: each tab keeps its own copy of the data and would overwrite the others.
if (navigator.locks) {
  navigator.locks.request("fictiontale-editor", { ifAvailable: true }, function (lock) {
    if (lock) return new Promise(function () {}); // held until this tab closes
    const block = function () {
      const dialog = document.createElement("dialog");
      dialog.className = "app-dialog story-create-dialog";
      dialog.setAttribute("data-lock-dialog", "");
      dialog.innerHTML = '<div class="story-create-dialog__content"><h2 class="dialog-title">FictionTale is open in another tab</h2><p>Close the other tab, then reload this one.</p><button class="button button-primary" type="button">Reload</button></div>';
      dialog.addEventListener("cancel", function (event) { event.preventDefault(); });
      dialog.addEventListener("keydown", function (event) { if (event.key === "Escape") event.preventDefault(); });
      dialog.querySelector("button").addEventListener("click", function () { location.reload(); });
      document.body.append(dialog);
      dialog.showModal();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", block);
    else block();
  });
}
