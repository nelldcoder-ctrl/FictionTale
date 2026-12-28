// Zoom and position for place, world entry and project cover images. The image itself is never changed.
(function () {
  "use strict";
  const KEY = "FictionTales.image-frames.v1";
  const FIELDS = "#place-image, #entry-image, #worldbuilding-resource-image, #project-cover";
  const lib = () => window.FictionTaleProjectLibrary;
  const id = function (src) {
    let hash = 5381;
    for (let i = 0; i < src.length; i += 1) hash = ((hash * 33) ^ src.charCodeAt(i)) >>> 0;
    return hash.toString(36) + "-" + src.length;
  };
  const source = (input) => input.value.trim().replace(/^www\./i, "https://www.");
  const valid = (f) => Array.isArray(f) && f.length === 3 && f.every(Number.isFinite);
  const read = (project) => lib().readProject(project, KEY, {}) || {};
  function allFrames() {
    return lib().getProjects().reduce((all, p) => Object.assign(all, read(p.id)), {});
  }
  function paint(img, f) {
    const custom = valid(f) && !(f[0] === 100 && f[1] === 50 && f[2] === 50);
    if (!custom && !img.dataset.framed) return;
    const position = custom ? f[1] + "% " + f[2] + "%" : "";
    img.style.objectFit = custom ? "cover" : "";
    img.style.objectPosition = img.style.transformOrigin = position;
    img.style.scale = custom ? String(Math.min(3, Math.max(1, f[0] / 100))) : "";
    img.parentNode.style.overflow = custom ? "hidden" : "";
    img.dataset.framed = custom ? "1" : "";
  }

  function controls(input) {
    const box = document.createElement("div");
    box.className = "frame-box";
    box.innerHTML = '<div class="frame-preview"><img alt="Framing preview"></div>' +
      ["Zoom|100|300", "Left / right|0|100", "Up / down|0|100"].map(function (s) {
        const part = s.split("|");
        return "<label>" + part[0] + '<input type="range" min="' + part[1] + '" max="' + part[2] + '"></label>';
      }).join("") + '<button type="button" class="button button-quiet">Reset framing</button>';
    const sliders = Array.from(box.querySelectorAll("input"));
    const img = box.querySelector("img");
    const show = (f) => { sliders.forEach((s, i) => { s.value = f[i]; }); paint(img, f); };
    box.addEventListener("input", function (e) {
      e.stopPropagation();
      input.frame = sliders.map((s) => Number(s.value));
      paint(img, input.frame);
    });
    box.querySelector("button").onclick = function (e) { e.preventDefault(); input.frame = [100, 50, 50]; show(input.frame); };
    input.frameBox = box;
    input.showFrame = show;
    (input.uploadBox || input).after(box);
  }

  function sync() {
    if (!lib()) return;
    const frames = allFrames();
    document.querySelectorAll(FIELDS).forEach(function (input) {
      if (!input.frameBox || !input.frameBox.isConnected) controls(input);
      const src = source(input);
      const usable = /^(https?:|data:image\/|assets\/)/i.test(src);
      input.frameBox.hidden = !usable;
      if (input.frameSource === src && input.frameBox.firstChild.firstChild.getAttribute("src")) return;
      input.frameSource = src;
      input.frame = null;
      if (usable) {
        input.frameBox.firstChild.firstChild.src = src;
        input.showFrame(valid(frames[id(src)]) ? frames[id(src)] : [100, 50, 50]);
      }
    });
    document.querySelectorAll("img").forEach(function (img) {
      if (img.closest(".frame-box, .character-profile-portrait")) return;
      const src = img.getAttribute("src");
      if (src) paint(img, frames[id(src)]);
    });
  }

  document.addEventListener("submit", function (e) {
    const input = e.target.querySelector(FIELDS);
    if (!input || !input.frame) return;
    const src = source(input), frame = input.frame, cover = input.id === "project-cover";
    setTimeout(function () { // after the form has saved
      const targets = cover
        ? lib().getProjects().filter((p) => lib().readProject(p.id, "FictionTales.project-cover.v1", "") === src).map((p) => p.id)
        : [lib().getActiveProjectId()];
      targets.forEach(function (project) {
        lib().writeProject(project, KEY, Object.assign({}, read(project), { [id(src)]: frame }));
      });
      sync();
    }, 400);
  }, true);

  let queued = false;
  const later = function () {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; sync(); });
  };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "open", "hidden"] });
  document.addEventListener("input", later);
  document.addEventListener("click", later);
  later();
})();
