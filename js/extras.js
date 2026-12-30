(function () {
  "use strict";
  const DAY = 86400000;
  const arr = (v) => (Array.isArray(v) ? v : []);
  const esc = (v) => String(v || "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const id = encodeURIComponent;

  // One flat list of everything in a project, used by all the features below.
  function records(data) {
    const out = [];
    const add = (type, item, name, text, route, at) => out.push({
      type, id: item.id, name: name || "Untitled", text: text || "", route,
      at: at || item.updatedAt || item.createdAt || "",
      isNew: !item.updatedAt || item.updatedAt === item.createdAt
    });
    arr(data.stories).forEach((s) => {
      // A story's updatedAt also changes when it is merely opened, so only its creation counts.
      add("Story", s, s.title, s.summary, "#project-stories/" + id(s.id), s.createdAt);
      out[out.length - 1].isNew = true;
      arr(s.chapters).forEach((c) => {
        add("Chapter", { id: c.chapterId, updatedAt: c.updatedAt }, c.title, c.body,
          "#project-stories/" + id(s.id) + "/writing/" + id(c.chapterId));
        out[out.length - 1].isNew = false;
      });
    });
    arr(data.characters).filter((c) => !c.archivedAt).forEach((c) =>
      add("Character", c, c.name, c.description, "#project-characters/profile/" + id(c.id)));
    arr(data.places).filter((p) => !p.archivedAt).forEach((p) =>
      add("Place", p, p.name, p.description, "#project-worldbuilding/place/" + id(p.id)));
    arr(data.entries).filter((e) => !e.archivedAt).forEach((e) =>
      add("World entry", e, e.title || e.name, e.summary || e.description, "#project-worldbuilding/entry/" + id(e.id)));
    arr(data.scenes).forEach((c) =>
      add("Scene card", c, c.title, [c.description, c.purpose, c.notes, c.act, c.location].join(" "), "#project-planning/scenes"));
    [["Timeline event", data.events, "timeline"], ["Note", data.notes, "notes"], ["Task", data.tasks, "notes"]].forEach(([type, items, view]) =>
      arr(items).forEach((n) => add(type, n, n.title || n.name, [n.description, n.content, n.notes].join(" "), "#project-planning/" + view)));
    return out;
  }
  const activity = (list) => list.filter((r) => r.at)
    .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6);
  function search(list, query) {
    const q = String(query || "").trim().toLowerCase();
    if (q.length < 2) return [];
    const named = list.filter((r) => r.name.toLowerCase().includes(q));
    const inText = list.filter((r) => !named.includes(r) && r.text.toLowerCase().includes(q));
    return named.concat(inText).slice(0, 8);
  }
  function backupDue(history, now, project) {
    const last = arr(history).filter((h) => h.status !== "failed" &&
      (h.type === "full-backup" || (h.type === "project-export" && h.scope === project)))
      .map((h) => Date.parse(h.timestamp)).filter(Number.isFinite);
    return !last.length || now - Math.max(...last) > 7 * DAY;
  }

  if (typeof module !== "undefined") module.exports = { records, activity, search, backupDue };
  if (typeof window === "undefined") return;

  const library = () => window.FictionTaleProjectLibrary;
  function load() {
    const pid = library().getActiveProjectId();
    const read = (key, fallback) => library().readProject(pid, "FictionTales." + key + ".v1", fallback);
    const stories = arr(read("stories", [])).map((s) => ({ ...s, chapters: window.FictionTaleStories.chapters(s) }));
    return { stories, characters: read("characters", []), places: read("places", []),
      entries: read("world-entries", []), scenes: (read("planning", {}) || {}).sceneCards,
      events: (read("planning", {}) || {}).events, notes: (read("planning", {}) || {}).notes, tasks: (read("planning", {}) || {}).tasks };
  }

  let dismissed = false;
  let alertShowing = false;
  function renderOverview(container) {
    const list = records(load());
    container.innerHTML = activity(list).map((r) =>
      '<li class="activity-item"><a href="' + r.route + '">' + (r.isNew ? "Added " : "Updated ") +
      esc(r.type.toLowerCase()) + ": " + esc(r.name) + '</a><time datetime="' + esc(r.at) + '">' +
      esc(new Date(r.at).toLocaleDateString()) + "</time></li>").join("") ||
      '<li class="activity-empty">Your writing and edits will appear here.</li>';
    document.querySelector("#backup-reminder")?.remove();
    const history = window.FictionTaleSettings?.getBackupHistory?.();
    const project = library().getProjects().find((p) => p.id === library().getActiveProjectId());
    // Wait for the user's own edits: a fresh sample copy or import has nothing new to back up.
    const edited = list.some((r) => Date.parse(r.at) > Date.parse(project?.createdAt) + 60000);
    if (location.hash !== "#project-overview" || dismissed || !edited || !backupDue(history, Date.now(), project?.name)) return;
    // Once per calendar day on this device; re-renders during the same visit keep it.
    const today = new Date().toDateString();
    try {
      if (!alertShowing && localStorage.getItem("FictionTales.backup-alert-day.v1") === today) return;
      localStorage.setItem("FictionTales.backup-alert-day.v1", today);
    } catch (error) { /* without storage, "Later" still hides it */ }
    alertShowing = true;
    const note = document.createElement("div");
    note.id = "backup-reminder";
    note.setAttribute("role", "status");
    note.innerHTML = "<p>No backup in the last 7 days. Your work is stored only in this browser.</p>" +
      '<a class="button button-primary" href="#project-settings">Go to backups</a>' +
      '<button class="button button-quiet" type="button">Later</button>';
    note.querySelector("button").addEventListener("click", () => { dismissed = true; note.remove(); });
    // Sits above the two-column hero so it spans the page.
    const hero = document.querySelector("#workspace-continue").closest("section");
    hero.parentElement.before(note);
  }

  const link = (r) => '<a class="quick-switch-item" href="' + r.route + '"><span>' + esc(r.name) +
    "</span><small>" + r.type + "</small></a>";
  document.addEventListener("input", (event) => {
    if (event.target.id !== "quick-switch-input") return;
    let box = document.querySelector("#quick-switch-results");
    if (!box) {
      box = document.createElement("div");
      box.id = "quick-switch-results";
      document.querySelector("#quick-switch-list").append(box);
      box.addEventListener("click", () => document.querySelector("#quick-switch-dialog").close());
    }
    box.innerHTML = search(records(load()), event.target.value).map(link).join("");
  });

  function openReference() {
    let panel = document.querySelector("#reference-panel");
    if (!panel) {
      panel = document.createElement("dialog");
      panel.id = "reference-panel";
      panel.setAttribute("aria-label", "Story reference");
      document.body.append(panel);
    }
    const data = load();
    const storyId = decodeURIComponent(location.hash.split("/")[1] || "");
    const linked = arr(data.stories.find((s) => s.id === storyId)?.characterIds);
    const list = records(data).filter((r) => !["Story", "Chapter"].includes(r.type))
      .sort((a, b) => linked.includes(b.id) - linked.includes(a.id));
    panel.innerHTML = '<form method="dialog"><h2>Reference</h2><button class="button button-quiet">Close</button></form>' +
      (list.map((r) => "<details><summary>" + esc(r.name) + " <small>" + r.type +
        (linked.includes(r.id) ? ", in this story" : "") + "</small></summary><p>" +
        esc(r.text || "No description yet.") + "</p></details>").join("") ||
        "<p>Add characters, places or scene cards to see them here.</p>");
    panel.show();
  }
  const phoneToolbarQuery = window.matchMedia("(max-width: 640px)");
  function addReferenceButton() {
    const actions = document.querySelector(".writing-toolbar-actions");
    if (!actions) return;
    const moreMenu = actions.querySelector(".writing-more-menu");
    const target = phoneToolbarQuery.matches && moreMenu ? moreMenu : actions;
    let button = actions.querySelector("[data-reference]");
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "button button-secondary";
      button.dataset.reference = "";
      button.textContent = "Reference";
      button.addEventListener("click", () => {
        const more = button.closest("details.writing-more");
        if (more) more.open = false;
        openReference();
      });
    }
    if (button.parentElement !== target) {
      target.append(button);
    }
  }
  if (phoneToolbarQuery.addEventListener) phoneToolbarQuery.addEventListener("change", addReferenceButton);
  else if (phoneToolbarQuery.addListener) phoneToolbarQuery.addListener(addReferenceButton);
  new MutationObserver(addReferenceButton).observe(document.body, { childList: true, subtree: true });
  window.addEventListener("hashchange", () => document.querySelector("#reference-panel")?.close());
  // The alert floats, so remove it when leaving the Overview.
  window.addEventListener("hashchange", () => {
    if (location.hash !== "#project-overview") { alertShowing = false; document.querySelector("#backup-reminder")?.remove(); }
  });
  window.FictionTaleExtras = { renderOverview };
})();
