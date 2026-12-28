// Drag and drop for mouse, pen and touch. Drag the handle, or press and hold the item on touch screens.
(function () {
  "use strict";
  const HOLD = 300;
  let drag = null;

  function scroller(node) {
    for (let n = node.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n;
    }
    return null;
  }

  function mark(target) {
    if (drag.target) drag.target.classList.remove("drop-target", "drop-before", "drop-after");
    drag.target = target;
    if (!target || target === drag.item || target.contains(drag.item)) return;
    if (drag.type !== "chapter") target.classList.add("drop-target");
    else target.classList.add(Number(target.dataset.chapterIndex) < Number(drag.id) ? "drop-before" : "drop-after");
  }

  function update() {
    drag.ghost.style.transform = "translate(" + (drag.x - drag.dx) + "px," + (drag.y - drag.dy) + "px) scale(1.02)";
    const hit = document.elementFromPoint(drag.x, drag.y);
    mark(hit && hit.closest('[data-drop="' + drag.type + '"]'));
  }

  // The closer to the top or bottom edge, the faster the page moves.
  function autoScroll() {
    if (!drag || !drag.ghost) return;
    const top = 140, bottom = window.innerHeight - 190;
    const depth = drag.y < top ? (drag.y - top) / top : drag.y > bottom ? (drag.y - bottom) / 150 : 0;
    if (depth && drag.moved) {
      const step = Math.sign(depth) * (3 + Math.min(1, Math.abs(depth)) * 17);
      (drag.scroll || window).scrollBy({ top: step, behavior: "instant" });
      update();
    }
    drag.frame = requestAnimationFrame(autoScroll);
  }

  function lift() {
    const box = drag.item.getBoundingClientRect();
    const ghost = drag.item.cloneNode(true);
    ghost.removeAttribute("data-drop");
    ghost.removeAttribute("data-drag");
    ghost.classList.add("drag-ghost");
    ghost.style.width = box.width + "px";
    drag.dx = drag.x - box.left;
    drag.dy = drag.y - box.top;
    drag.ghost = ghost;
    drag.scroll = scroller(drag.item);
    document.body.append(ghost);
    drag.dy = Math.min(drag.dy, ghost.offsetHeight - 16);
    drag.item.classList.add("dragging");
    document.body.classList.add("is-dragging");
    if (navigator.vibrate) navigator.vibrate(15);
    update();
    autoScroll();
  }

  function finish(drop) {
    if (!drag) return;
    const done = drag;
    clearTimeout(done.timer);
    if (done.ghost) {
      cancelAnimationFrame(done.frame);
      mark(null);
      done.ghost.remove();
      done.item.classList.remove("dragging");
      document.body.classList.remove("is-dragging");
      // Stop the release from also opening a link.
      const swallow = function (e) { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener("click", swallow, true);
      setTimeout(function () { window.removeEventListener("click", swallow, true); }, 50);
    }
    drag = null;
    if (drop && done.ghost && drop.isConnected) drop.dispatchEvent(new CustomEvent("ft-drop", { bubbles: true, detail: { id: done.id } }));
  }

  document.addEventListener("pointerdown", function (e) {
    const item = e.target.closest("[data-drag]");
    if (!item || e.button !== 0 || drag) return;
    const handle = e.target.closest(".drag-handle");
    if (!handle && e.target.closest("button, input, select, textarea, .chapter-row-actions")) return;
    drag = { type: item.dataset.drag, id: item.dataset.dragId, item: item, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY,
      touch: e.pointerType === "touch", handle: Boolean(handle) };
    if (handle) e.preventDefault();
    if (drag.touch && !handle) drag.timer = setTimeout(lift, HOLD);
  });

  document.addEventListener("pointermove", function (e) {
    if (!drag) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    const far = Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 6;
    if (!drag.ghost) {
      if (!far) return;
      if (drag.touch && !drag.handle) { finish(null); return; } // a swipe: let the page scroll
      lift();
    }
    if (far) drag.moved = true;
    update();
  });

  // Once an item is lifted, the finger moves the item and not the page.
  document.addEventListener("touchmove", function (e) { if (drag && (drag.ghost || drag.handle)) e.preventDefault(); }, { passive: false });
  document.addEventListener("pointerup", function () { if (drag) finish(drag.target); });
  document.addEventListener("pointercancel", function () { finish(null); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") finish(null); });
  document.addEventListener("contextmenu", function (e) { if (drag) e.preventDefault(); });
  document.addEventListener("dragstart", function (e) { if (e.target.closest && e.target.closest("[data-drag]")) e.preventDefault(); });
  window.addEventListener("hashchange", function () { finish(null); });
})();
