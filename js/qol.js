(function () {
  "use strict";
  const lib = () => window.FictionTaleProjectLibrary;
  const pid = () => lib() && lib().getActiveProjectId();
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; if (tag === "button") n.type = "button"; return n; };
  const list = (key) => { const v = pid() && lib().readProject(pid(), "FictionTales." + key + ".v1", []); return Array.isArray(v) ? v : []; };

  document.addEventListener("keydown", function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "s" || !$("[data-writing-editor]")) return;
    e.preventDefault();
    const save = $("[data-writing-save]");
    if (save) save.click();
  }, true);

  document.addEventListener("click", function (e) {
    const link = e.target.closest(".writing-empty-page a");
    const add = $("[data-writing-add]");
    if (!link || !add || add.disabled) return;
    e.preventDefault();
    add.click();
    let tries = 0;
    const timer = setInterval(function () {
      const editor = $("[data-writing-editor]");
      if (editor) editor.focus();
      if (editor || ++tries > 20) clearInterval(timer);
    }, 100);
  });

  function results(query) {
    const out = [];
    const add = (name, kind, href) => { if (String(name || "").toLowerCase().includes(query)) out.push([name, kind, href]); };
    const id = encodeURIComponent;
    list("stories").forEach(function (s) {
      add(s.title, "Story", "#project-stories/" + id(s.id));
      (s.chapterMeta || []).forEach((c) => add(c.title, "Chapter in " + s.title, "#project-stories/" + id(s.id) + "/writing/" + id(c.chapterId)));
    });
    list("characters").forEach((c) => add(c.name, "Character", "#project-characters/profile/" + id(c.id)));
    list("places").forEach((p) => add(p.name || p.title, "Place", "#project-worldbuilding/place/" + id(p.id)));
    list("world-entries").forEach((w) => add(w.name || w.title, "World entry", "#project-worldbuilding/entry/" + id(w.id)));
    return out.slice(0, 12);
  }
  document.addEventListener("input", function (e) {
    const dialog = e.target.closest("dialog");
    const item = dialog && $(".quick-switch-item:not(.qol-result)", dialog);
    if (!item) return;
    dialog.querySelectorAll(".qol-result").forEach((n) => n.remove());
    const query = e.target.value.trim().toLowerCase();
    if (!query) return;
    results(query).forEach(function (r) {
      const a = el("a", "quick-switch-item qol-result");
      a.href = r[2]; a.setAttribute("data-quick-jump", "");
      a.append(el("span", "", r[0]), el("small", "", r[1]));
      item.parentNode.prepend(a);
    });
  });

  function replacePanel(editor, host) {
    const panel = el("div", "qol-panel");
    const find = el("input"), repl = el("input"), note = el("span");
    find.placeholder = "Find in this chapter"; repl.placeholder = "Replace with"; note.setAttribute("role", "status");
    find.setAttribute("aria-label", find.placeholder); repl.setAttribute("aria-label", repl.placeholder);
    const run = function (replace) {
      if (!find.value) return;
      const re = new RegExp(find.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      let node, count = 0;
      while ((node = walker.nextNode())) {
        const found = (node.data.match(re) || []).length;
        count += found;
        if (replace && found) node.data = node.data.replace(re, () => repl.value);
      }
      if (replace && count) editor.dispatchEvent(new Event("input", { bubbles: true }));
      note.textContent = count + (replace ? " replaced" : " found");
    };
    const count = el("button", "button button-secondary", "Count"), all = el("button", "button button-primary", "Replace all");
    count.onclick = () => run(false);
    all.onclick = () => run(true);
    panel.append(find, repl, count, all, note);
    host.append(panel);
    find.focus();
  }

  let seen = null, last = 0;
  function writing() {
    const counter = $("[data-writing-word-count]"), editor = $("[data-writing-editor]");
    if (!counter || !editor) return;
    const words = Number(counter.textContent.replace(/\D/g, "")) || 0;
    const key = "FictionTales.qol.words." + pid();
    const day = new Date().toDateString();
    let data = {};
    try { data = JSON.parse(localStorage.getItem(key)) || {}; } catch (error) {}
    if (data.day !== day) data = { day: day, words: 0 };
    if (counter === seen && words !== last) {
      data.words += words - last;
      try { localStorage.setItem(key, JSON.stringify(data)); } catch (error) {}
    }
    seen = counter; last = words;
    const row = counter.parentNode.parentNode;
    let today = $(".qol-today", row);
    if (!today) {
      today = el("span", "qol-today");
      row.append(today, el("span", "qol-selected"));
    }
    if (!$(".qol-find", row)) {
      const open = el("button", "button button-quiet qol-find", "Find & replace");
      open.onclick = function () {
        const panel = $(".qol-panel");
        if (panel) panel.remove(); else replacePanel($("[data-writing-editor]"), row);
      };
      row.append(open);
    }
    // Keep the open chapter's count in the chapter list up to date.
    const current = $('[data-writing-chapter-id][aria-current="page"]');
    if (current) {
      const label = Array.from(current.querySelectorAll("*")).find((n) => !n.children.length && /^[\d,. ]+words?$/.test(n.textContent.trim()));
      const next = words.toLocaleString() + (words === 1 ? " word" : " words");
      if (label && label.textContent !== next) label.textContent = next;
    }
    restorePlace(editor);
    const text = (data.words >= 0 ? "+" : "") + data.words.toLocaleString() + " words today";
    if (today.textContent !== text) today.textContent = text;
  }

  function chapterNav() {
    const counter = $("[data-writing-word-count]");
    const links = Array.from(document.querySelectorAll("[data-writing-chapter-id][href]"));
    if (!counter || links.length < 2) return;
    const current = links.findIndex((a) => a.getAttribute("aria-current") === "page");
    const row = counter.parentNode.parentNode;
    if (current < 0 || row.parentNode.querySelector(".qol-chapter-nav")) return;
    const nav = el("div", "qol-chapter-nav");
    [["← Previous chapter", -1], ["Next chapter →", 1]].forEach(function (step) {
      const button = el("button", "button button-secondary", step[0]);
      button.disabled = !links[current + step[1]];
      button.onclick = () => links[current + step[1]].click();
      nav.append(button);
    });
    row.after(nav);
  }

  const placeKey = () => "FictionTales.qol.place." + location.hash;
  function offsetIn(editor, node, offset) {
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.setEnd(node, offset);
    return range.toString().length;
  }
  let restored = null, saveTimer = 0;
  function restorePlace(editor) {
    if (restored === editor) return;
    restored = editor;
    let left = 0;
    try { left = Number(localStorage.getItem(placeKey())) || 0; } catch (error) {}
    if (left < 1) return;
    setTimeout(function () {
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      let node, seenChars = 0;
      while ((node = walker.nextNode())) {
        if (seenChars + node.length >= left) break;
        seenChars += node.length;
      }
      if (!node || !editor.isConnected) return;
      if (!window.matchMedia("(pointer: coarse)").matches) { // on touch screens, avoid opening the keyboard
        editor.focus({ preventScroll: true });
        getSelection().collapse(node, left - seenChars);
      }
      node.parentElement.scrollIntoView({ block: "center" });
    }, 250);
  }
  document.addEventListener("selectionchange", function () {
    const editor = $("[data-writing-editor]"), selection = getSelection();
    if (!editor || !selection.rangeCount || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) return;
    const text = selection.toString().trim();
    const note = $(".qol-selected");
    if (note) note.textContent = text ? text.split(/\s+/).length + " selected" : "";
    const key = placeKey(), at = offsetIn(editor, selection.focusNode, selection.focusOffset);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { try { localStorage.setItem(key, at); } catch (error) {} }, 300);
  });

  function backup() {
    const settings = window.FictionTaleSettings;
    const heading = Array.from(document.querySelectorAll("h2, h3")).find((h) => h.textContent.trim() === "Creative Tools" && h.offsetParent);
    if (!heading || !pid() || !settings || $(".qol-backup")) return;
    const project = lib().getProjects().find((p) => p.id === pid());
    const entry = (settings.getBackupHistory() || []).find((h) => h.type === "full-backup" || (h.type === "project-export" && project && h.scope === project.name));
    const days = entry ? Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(entry.timestamp).setHours(0, 0, 0, 0)) / 86400000) : -1;
    const row = el("div", "qol-backup");
    row.append(el("span", "", days < 0 ? "No backup recorded for this project yet." : "Last backup: " + (days === 0 ? "today" : days + (days === 1 ? " day ago" : " days ago"))));
    const button = el("button", "button button-secondary", "Export now");
    button.onclick = function () { lib().exportProject(pid()); row.remove(); backup(); };
    row.append(button);
    (heading.closest("section") || heading.parentNode).before(row);
  }

  function emptyPage() {
    const link = $(".writing-empty-page a");
    if (!link || link.dataset.qol) return;
    link.dataset.qol = "1";
    link.textContent = "+ Create first chapter";
    const note = $(".writing-reader-empty p");
    if (note) note.textContent = "Create your first chapter to start writing.";
  }

  let queued = false;
  new MutationObserver(function () {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; emptyPage(); writing(); chapterNav(); backup(); });
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "class"] });
})();

// Keep the writing status bar above the phone navigation bar whenever that bar is showing.
(function () {
  "use strict";
  function place() {
    const bar = document.querySelector(".writing-status-bar");
    const nav = document.getElementById("mobile-pill-dock");
    if (!bar) return;
    const box = nav && nav.getBoundingClientRect();
    const style = nav && getComputedStyle(nav);
    const covering = box && box.height && style.visibility !== "hidden" && style.opacity !== "0" &&
      box.top > window.innerHeight / 2 && box.top < window.innerHeight;
    const bottom = covering ? Math.round(window.innerHeight - box.top + 4) + "px" : "";
    if (bar.style.bottom !== bottom) bar.style.bottom = bottom;
  }
  ["scroll", "resize", "focusin", "focusout", "click"].forEach(function (type) {
    window.addEventListener(type, function () { setTimeout(place, 350); }, { passive: true, capture: true });
  });
})();
