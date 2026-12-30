// Smooth page/tab transitions and sliding selection indicators using WAAPI.
(function () {
  "use strict";

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const NAV_SELECTORS = [
    { selector: ".character-management-nav", mode: "pill", key: "characters" },
    { selector: ".worldbuilding-nav", mode: "pill", key: "worldbuilding" },
    { selector: ".character-development-nav", mode: "pill", key: "character-development" },
    { selector: ".settings-nav", mode: "pill", key: "settings" },
    { selector: ".planning-group-nav", mode: "pill", key: "planning-group" },
    { selector: ".planning-nav", mode: "underline", key: "planning-sub" }
  ];
  const NAV_SELECTOR_STRING = NAV_SELECTORS.map(function (c) { return c.selector; }).join(", ");
  const PANEL_SELECTOR =
    "#planning-content, #character-management-content, #worldbuilding-content, #character-development-content, .settings-panel";

  const lastState = new Map();
  const observedNavs = new WeakSet();
  const activeNavAnimations = new WeakMap();
  const activePanelAnimations = new WeakMap();
  const SLIDE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
  const SLIDE_DURATION = 220;

  function motionAllowed() {
    if (calm.matches) return false;
    if (document.documentElement.dataset.reducedEffects === "true") return false;
    if (document.documentElement.dataset.reducedMotion === "reduce") return false;
    return true;
  }

  function findActiveTab(nav) {
    return (
      nav.querySelector(".is-active") ||
      nav.querySelector('[aria-current="page"]') ||
      nav.querySelector('[aria-selected="true"]') ||
      nav.querySelector('[aria-pressed="true"]')
    );
  }

  function ensureIndicator(nav) {
    let indicator = nav.querySelector(":scope > .ft-tab-indicator");
    if (!indicator) {
      indicator = document.createElement("span");
      indicator.className = "ft-tab-indicator";
      indicator.setAttribute("aria-hidden", "true");
      nav.prepend(indicator);
    }
    return indicator;
  }

  function measureTab(nav, active) {
    const navRect = nav.getBoundingClientRect();
    const tabRect = active.getBoundingClientRect();
    return {
      x: Math.round((tabRect.left - navRect.left + nav.scrollLeft - nav.clientLeft) * 100) / 100,
      y: Math.round((tabRect.top - navRect.top + nav.scrollTop - nav.clientTop) * 100) / 100,
      w: Math.round(tabRect.width * 100) / 100,
      h: Math.round(tabRect.height * 100) / 100
    };
  }

  function tabKeyFor(active) {
    return (
      active.dataset.settingsTab ||
      active.dataset.planningGroup ||
      active.dataset.planningSection ||
      active.dataset.worldSection ||
      active.dataset.characterSectionRoute ||
      active.dataset.developmentSection ||
      active.textContent.trim()
    );
  }

  function applyStaticGeometry(indicator, mode, rect) {
    indicator.style.width = rect.w + "px";
    if (mode === "pill") {
      indicator.style.height = rect.h + "px";
      indicator.style.transform = "translate3d(" + rect.x + "px, " + rect.y + "px, 0)";
    } else {
      indicator.style.transform = "translate3d(" + rect.x + "px, 0, 0)";
    }
  }

  function scrollActiveIntoView(nav, active) {
    if (nav.scrollWidth <= nav.clientWidth + 1) return;
    const targetLeft = active.offsetLeft;
    const targetRight = targetLeft + active.offsetWidth;
    const viewLeft = nav.scrollLeft;
    const viewRight = viewLeft + nav.clientWidth;
    const pad = 12;
    if (targetLeft < viewLeft + pad) {
      nav.scrollTo({ left: Math.max(0, targetLeft - pad), behavior: motionAllowed() ? "smooth" : "auto" });
    } else if (targetRight > viewRight - pad) {
      nav.scrollTo({
        left: targetRight - nav.clientWidth + pad,
        behavior: motionAllowed() ? "smooth" : "auto"
      });
    }
  }

  function syncNav(nav, config, allowAnimate) {
    const active = findActiveTab(nav);
    const indicator = ensureIndicator(nav);

    if (!active) {
      indicator.classList.remove("is-ready");
      return;
    }

    const nextRect = measureTab(nav, active);
    if (nextRect.w <= 0) {
      indicator.classList.remove("is-ready");
      return;
    }

    const nextLabel = tabKeyFor(active);
    const nextGroup = nav.getAttribute("aria-label") || "";
    const prev = lastState.get(config.key);
    const isSameGroup = config.key !== "planning-sub" || !prev || prev.group === nextGroup;
    const tabChanged = Boolean(prev && isSameGroup && prev.label !== nextLabel);

    nav.classList.add("has-ft-indicator");

    if (allowAnimate && tabChanged && motionAllowed() && typeof indicator.animate === "function") {
      // Capture current visual box so rapid clicks continue gliding smoothly without snapping.
      const prevAnim = activeNavAnimations.get(indicator);
      let startRect = prev;
      if (prevAnim && prevAnim.playState === "running") {
        const navRect = nav.getBoundingClientRect();
        const indRect = indicator.getBoundingClientRect();
        if (indRect.width > 0) {
          startRect = {
            x: indRect.left - navRect.left + nav.scrollLeft - nav.clientLeft,
            y: indRect.top - navRect.top + nav.scrollTop - nav.clientTop,
            w: indRect.width,
            h: indRect.height
          };
        }
        prevAnim.cancel();
      }

      const distance = Math.abs(startRect.x - nextRect.x) + Math.abs(startRect.w - nextRect.w);
      applyStaticGeometry(indicator, config.mode, nextRect);
      indicator.classList.add("is-ready");

      if (distance > 1) {
        const fromFrame = config.mode === "pill"
          ? {
              transform: "translate3d(" + startRect.x + "px, " + startRect.y + "px, 0)",
              width: startRect.w + "px",
              height: startRect.h + "px"
            }
          : {
              transform: "translate3d(" + startRect.x + "px, 0, 0)",
              width: startRect.w + "px"
            };
        const toFrame = config.mode === "pill"
          ? {
              transform: "translate3d(" + nextRect.x + "px, " + nextRect.y + "px, 0)",
              width: nextRect.w + "px",
              height: nextRect.h + "px"
            }
          : {
              transform: "translate3d(" + nextRect.x + "px, 0, 0)",
              width: nextRect.w + "px"
            };
        const anim = indicator.animate([fromFrame, toFrame], {
          duration: SLIDE_DURATION,
          easing: SLIDE_EASING
        });
        activeNavAnimations.set(indicator, anim);
      }
    } else if (!allowAnimate || !tabChanged || !isSameGroup) {
      const prevAnim = activeNavAnimations.get(indicator);
      if (prevAnim) prevAnim.cancel();
      applyStaticGeometry(indicator, config.mode, nextRect);
      indicator.classList.add("is-ready");
    }

    lastState.set(config.key, {
      x: nextRect.x,
      y: nextRect.y,
      w: nextRect.w,
      h: nextRect.h,
      label: nextLabel,
      group: nextGroup
    });

    if (tabChanged) {
      scrollActiveIntoView(nav, active);
    }

    if (resizeObserver && !observedNavs.has(nav)) {
      observedNavs.add(nav);
      resizeObserver.observe(nav);
    }
  }

  function animatePanel(el) {
    if (!motionAllowed() || !el || !el.getClientRects().length) return;
    if (typeof el.animate !== "function") return;
    const prev = activePanelAnimations.get(el);
    if (prev) prev.cancel();
    const anim = el.animate(
      [
        { opacity: 0.45, transform: "translateY(5px)" },
        { opacity: 1, transform: "translateY(0)" }
      ],
      { duration: 200, easing: SLIDE_EASING }
    );
    activePanelAnimations.set(el, anim);
  }

  function syncAllNavs(allowAnimate) {
    NAV_SELECTORS.forEach(function (config) {
      document.querySelectorAll(config.selector).forEach(function (nav) {
        syncNav(nav, config, allowAnimate);
      });
    });
  }

  let resizeRaf = 0;
  const resizeObserver =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(function () {
          if (resizeRaf) cancelAnimationFrame(resizeRaf);
          resizeRaf = requestAnimationFrame(function () {
            resizeRaf = 0;
            syncAllNavs(false);
          });
        })
      : null;

  // Trigger a single smooth panel fade on tab clicks after the module finishes updating DOM.
  let lastHash = location.hash;
  window.addEventListener("hashchange", function () {
    const before = lastHash.split("/")[0];
    const current = location.hash;
    lastHash = current;
    const sameSection = before === current.split("/")[0];
    syncAllNavs(sameSection);
    if (!sameSection) return;
    document.querySelectorAll(PANEL_SELECTOR).forEach(animatePanel);
  });

  // Cover tabs that do not change the URL hash (Settings & Character Development).
  document.addEventListener("click", function (event) {
    const settingsTab = event.target.closest("[data-settings-tab]");
    if (settingsTab) {
      queueMicrotask(function () {
        syncAllNavs(true);
        animatePanel(document.querySelector(".settings-panel"));
      });
      return;
    }
    const devTab = event.target.closest("[data-development-section]");
    if (devTab) {
      queueMicrotask(function () {
        syncAllNavs(true);
        animatePanel(document.querySelector("#character-development-content"));
      });
    }
  });

  function isRelevantMutation(mutation) {
    if (mutation.type === "attributes") {
      const target = mutation.target;
      return Boolean(target && target.nodeType === 1 && target.matches("button, a") && target.closest(NAV_SELECTOR_STRING));
    }
    if (mutation.type === "childList") {
      const target = mutation.target;
      if (target && target.nodeType === 1 && target.matches && target.matches(NAV_SELECTOR_STRING)) {
        // Ignore inserting our own indicator element.
        if (mutation.removedNodes.length === 0 && mutation.addedNodes.length === 1) {
          const added = mutation.addedNodes[0];
          if (added.nodeType === 1 && added.classList && added.classList.contains("ft-tab-indicator")) return false;
        }
        return true;
      }
      for (let i = 0; i < mutation.addedNodes.length; i++) {
        const node = mutation.addedNodes[i];
        if (node.nodeType !== 1) continue;
        if (node.classList && node.classList.contains("ft-tab-indicator")) continue;
        if (node.matches && (node.matches(NAV_SELECTOR_STRING) || node.querySelector(NAV_SELECTOR_STRING))) {
          return true;
        }
      }
    }
    return false;
  }

  const domObserver = new MutationObserver(function (mutations) {
    for (let i = 0; i < mutations.length; i++) {
      if (isRelevantMutation(mutations[i])) {
        syncAllNavs(true);
        return;
      }
    }
  });

  if (document.body) {
    domObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "aria-current", "aria-selected", "aria-pressed"]
    });
  }

  window.addEventListener("resize", function () {
    syncAllNavs(false);
  });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      syncAllNavs(false);
    });
  }

  syncAllNavs(false);
})();
