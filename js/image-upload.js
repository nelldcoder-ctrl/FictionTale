(function () {
  "use strict";
  const FIELDS = "#character-portrait, #place-image, #entry-image, #worldbuilding-resource-image, #project-cover";
  const MAX_CHARS = 420000; // about 300 KB of image
  const uploads = new Set();
  window.FictionTaleUploads = uploads;

  async function shrink(file) {
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPEG, GIF or WebP image.");
    if (file.size > 20 * 1024 * 1024) throw new Error("Choose an image under 20 MB.");
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    for (let side = 1200; side >= 300; side = Math.round(side * 0.8)) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      let data = canvas.toDataURL("image/webp", 0.85);
      if (!data.startsWith("data:image/webp")) { // no WebP encoder: use JPEG on white
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        data = canvas.toDataURL("image/jpeg", 0.85);
      }
      if (data.length <= MAX_CHARS) return data;
    }
    throw new Error("That image could not be made small enough.");
  }

  function set(input, value) {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    sync();
  }

  function enhance(input) {
    const box = document.createElement("span");
    box.className = "upload-row";
    box.innerHTML = '<button type="button" class="button button-secondary">Upload image</button>' +
      '<button type="button" class="button button-quiet" hidden>Remove upload</button><small role="status"></small>' +
      '<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>';
    const [pick, remove, note, file] = box.children;
    pick.onclick = (e) => { e.preventDefault(); file.click(); };
    remove.onclick = (e) => { e.preventDefault(); set(input, ""); };
    file.addEventListener("change", async function (event) {
      event.stopPropagation();
      const chosen = file.files[0];
      file.value = "";
      if (!chosen) return;
      note.textContent = "Preparing image…";
      try {
        const data = await shrink(chosen);
        uploads.add(data);
        note.textContent = "";
        set(input, data);
      } catch (error) { note.textContent = error.message || "That image could not be read."; }
    });
    input.after(box);
    input.uploadBox = box;
  }

  function sync() {
    document.querySelectorAll(FIELDS).forEach(function (input) {
      if (!input.uploadBox || !input.uploadBox.isConnected) enhance(input);
      const embedded = /^data:image\//i.test(input.value);
      const [pick, remove, note] = input.uploadBox.children;
      if (input.classList.contains("upload-hidden") === embedded) return;
      input.classList.toggle("upload-hidden", embedded);
      remove.hidden = !embedded;
      pick.textContent = embedded ? "Replace image" : "Upload image";
      note.textContent = embedded ? "Uploaded image" : "";
    });
  }
  let queued = false;
  const later = function () {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; sync(); });
  };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "hidden"] });
  document.addEventListener("click", later);
  document.addEventListener("reset", () => setTimeout(sync));
})();
