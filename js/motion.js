// A short fade and rise when a page opens. Runs on route changes only, never on re-renders.
(function () {
  "use strict";
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let last = location.hash;
  function play() {
    if (calm.matches) return;
    const main = document.querySelector("#project-library:not([hidden])");
    const panels = main ? [main] : [...document.querySelectorAll("main section[id], main div[id$='-workspace']")]
      .filter((el) => el.getClientRects().length && !el.parentElement.closest("section[id], div[id$='-workspace']"));
    panels.forEach((el) => el.animate(
      [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
      { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }));
  }
  // Two frames let the router show the new page first.
  window.addEventListener("hashchange", () => {
    if (location.hash === last) return;
    last = location.hash;
    requestAnimationFrame(() => requestAnimationFrame(play));
  });
})();
