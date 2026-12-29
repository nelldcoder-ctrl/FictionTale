// A short fade and rise when a page opens. Runs on route changes only, never on re-renders.
(function () {
  "use strict";
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Moving between sections already animates. This covers tabs inside one section, which did not.
  let last = location.hash;
  window.addEventListener("hashchange", () => {
    const before = last.split("/")[0];
    last = location.hash;
    if (calm.matches || before !== last.split("/")[0]) return;
    requestAnimationFrame(() => {
      document.querySelectorAll("#planning-content, #character-management-content, #worldbuilding-content").forEach((el) => {
        if (el.getClientRects().length) el.animate([{ opacity: 0.4, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
          { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      });
    });
  });
})();
