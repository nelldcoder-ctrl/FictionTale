// Book series, research board and shared tags, opened from Project Overview.
(function () {
  "use strict";
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const arr = (v) => (Array.isArray(v) ? v : []);
  const tagList = (v) => (Array.isArray(v) ? v : String(v || "").split(",")).map((t) => String(t).trim()).filter(Boolean);
  const newId = (p) => p + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const lib = () => window.FictionTaleProjectLibrary;
  const read = (key) => arr(lib().readProject(lib().getActiveProjectId(), "FictionTales." + key + ".v1", []));
  const button = (act, id, label, extra) => '<button type="button" class="button button-quiet" data-act="' + act + '" data-id="' + esc(id) + '"' + (extra || "") + ">" + label + "</button>";
  let dialog, view = "series", editing = "", query = "", tag = "", message = "";

  function write(key, value) {
    const ok = lib().writeProject(lib().getActiveProjectId(), "FictionTales." + key + ".v1", value);
    message = ok ? "" : "That could not be saved. Your browser storage may be full.";
    return ok;
  }

  // Series saved before books could be listed only name their books on events.
  const booksOf = (s) => (Array.isArray(s.storyIds) ? s.storyIds : [...new Set(arr(s.events).map((e) => e.bookId).filter(Boolean))]);

  function seriesForm() {
    const item = read("book-series").find((s) => s.id === editing) || {};
    return '<form data-form="series"><label>Series name <input name="name" required maxlength="120" value="' + esc(item.name) + '"></label>' +
      '<label>Logline <input name="logline" maxlength="240" value="' + esc(item.logline) + '" placeholder="The series in one sentence"></label>' +
      '<label>Description <textarea name="summary" rows="3" maxlength="3000">' + esc(item.summary) + "</textarea></label>" +
      '<button class="button button-primary" type="submit">' + (item.id ? "Save changes" : "Create series") + "</button> " +
      (item.id ? button("cancel", "", "Cancel") : "") + "</form>";
  }

  function seriesView() {
    const stories = read("stories");
    const title = (id) => (stories.find((s) => s.id === id) || {}).title || "Untitled story";
    return "<p>Put the books of a series in reading order. Each book is a story in this project, so they share its characters and world.</p>" + seriesForm() +
      read("book-series").map((s) => {
        const books = booksOf(s).filter((id) => stories.some((x) => x.id === id));
        const rest = stories.filter((x) => !books.includes(x.id));
        return "<section><h3>" + esc(s.name || "Untitled series") + "</h3>" + (s.logline ? "<p><em>" + esc(s.logline) + "</em></p>" : "") + (s.summary ? "<p>" + esc(s.summary) + "</p>" : "") + "<ol>" +
          books.map((id, i) => '<li><a href="#project-stories/' + encodeURIComponent(id) + '">' + esc(title(id)) + "</a> " +
            (i ? button("up", s.id, "Move up", ' data-book="' + esc(id) + '"') : "") + button("drop", s.id, "Remove", ' data-book="' + esc(id) + '"') + "</li>").join("") + "</ol>" +
          (rest.length ? '<label>Add a book <select data-add="' + esc(s.id) + '"><option value="">Choose a story</option>' + rest.map((x) => '<option value="' + esc(x.id) + '">' + esc(x.title || "Untitled story") + "</option>").join("") + "</select></label> " : "") +
          button("edit", s.id, "Edit details") + button("delete-series", s.id, "Delete series") + "</section>";
      }).join("");
  }

  function researchView() {
    const all = read("research");
    const item = all.find((r) => r.id === editing) || {};
    const shown = all.filter((r) => [r.title, r.notes, r.url, tagList(r.tags).join(" ")].join(" ").toLowerCase().includes(query.toLowerCase()));
    return '<form data-form="research"><label>Title <input name="title" required maxlength="160" value="' + esc(item.title) + '"></label>' +
      '<label>Link <input name="url" type="url" maxlength="2048" placeholder="https://" value="' + esc(item.url) + '"></label>' +
      '<label>Tags, separated by commas <input name="tags" maxlength="300" value="' + esc(tagList(item.tags).join(", ")) + '"></label>' +
      '<label>Notes <textarea name="notes" rows="3" maxlength="6000">' + esc(item.notes) + "</textarea></label>" +
      '<button class="button button-primary" type="submit">' + (item.id ? "Save changes" : "Add to board") + "</button></form>" +
      '<label>Search research <input type="search" data-query value="' + esc(query) + '"></label><div class="research-grid">' +
      shown.map((r) => "<article><h3>" + esc(r.title) + "</h3><p>" + esc(r.notes) + "</p>" +
        (/^https?:\/\//i.test(r.url || "") ? '<p><a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">Open link</a></p>' : "") +
        "<p>" + tagList(r.tags).map((t) => "#" + esc(t)).join(" ") + "</p>" + button("edit", r.id, "Edit") + button("delete-research", r.id, "Delete") + "</article>").join("") +
      "</div>" + (shown.length ? "" : "<p>Nothing on the board matches yet.</p>");
  }

  function tagsView() {
    const found = new Map();
    [["stories", "Story", (r) => "#project-stories/" + encodeURIComponent(r.id)],
      ["characters", "Character", (r) => "#project-characters/profile/" + encodeURIComponent(r.id)],
      ["places", "Place", (r) => "#project-worldbuilding/place/" + encodeURIComponent(r.id)],
      ["world-entries", "World entry", (r) => "#project-worldbuilding/entry/" + encodeURIComponent(r.id)],
      ["research", "Research", () => ""]].forEach(([key, type, route]) => read(key).filter((r) => !r.archivedAt).forEach((r) => {
      new Set(tagList(r.tags).map((t) => t.toLowerCase())).forEach((t) => {
        if (!found.has(t)) found.set(t, []);
        found.get(t).push({ type, name: r.title || r.name || "Untitled", route: route(r) });
      });
    }));
    if (!found.size) return "<p>Tags you add to stories, characters, places, world entries or research appear here.</p>";
    return '<div class="tag-cloud">' + [...found.keys()].sort().map((t) => button("tag", t, esc(t) + " (" + found.get(t).length + ")", ' aria-pressed="' + (t === tag) + '"')).join("") + "</div><ul>" +
      arr(found.get(tag)).map((x) => "<li>" + x.type + ": " + (x.route ? '<a href="' + x.route + '">' + esc(x.name) + "</a>" : esc(x.name)) + "</li>").join("") + "</ul>";
  }

  const VIEWS = { series: ["Book series", seriesView], research: ["Research board", researchView], tags: ["Tags", tagsView] };

  function render() {
    dialog.innerHTML = '<div class="collections-head"><h2 id="collections-title">' + VIEWS[view][0] + "</h2>" + button("close", "", "Close") + "</div>" +
      '<p role="status">' + esc(message) + "</p>" + VIEWS[view][1]();
  }

  function saveSeries(id, change) {
    write("book-series", read("book-series").map((s) => (s.id === id ? { ...s, ...change(booksOf(s).slice()), updatedAt: new Date().toISOString() } : s)));
    render();
  }

  function create() {
    dialog = document.createElement("dialog");
    dialog.className = "collections-dialog";
    dialog.setAttribute("aria-labelledby", "collections-title");
    dialog.addEventListener("click", (e) => {
      if (e.target.closest("a[href^='#']")) return dialog.close();
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const { act, id, book } = b.dataset;
      if (act === "close") return dialog.close();
      if (act.startsWith("delete") && !b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Click again to delete"; return; }
      if (act === "up") return saveSeries(id, (ids) => { const i = ids.indexOf(book); if (i > 0) [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; return { storyIds: ids }; });
      if (act === "drop") return saveSeries(id, (ids) => ({ storyIds: ids.filter((x) => x !== book) }));
      if (act === "delete-series") write("book-series", read("book-series").filter((s) => s.id !== id));
      if (act === "delete-research") write("research", read("research").filter((r) => r.id !== id));
      if (act === "edit") editing = id;
      if (act === "tag") tag = id;
      if (act === "cancel") editing = "";
      render();
    });
    dialog.addEventListener("change", (e) => {
      const id = e.target.dataset.add;
      if (id && e.target.value) saveSeries(id, (ids) => ({ storyIds: ids.concat(e.target.value) }));
    });
    dialog.addEventListener("input", (e) => {
      if (!e.target.hasAttribute("data-query")) return;
      query = e.target.value;
      render();
      const box = dialog.querySelector("[data-query]");
      box.focus();
    });
    dialog.addEventListener("submit", (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      const now = new Date().toISOString();
      if (e.target.dataset.form === "series") {
        const all = read("book-series");
        const fields = { name: data.name.trim(), logline: data.logline.trim(), summary: data.summary.trim(), updatedAt: now };
        const saved = editing ? all.map((s) => (s.id === editing ? { ...s, ...fields } : s))
          : all.concat({ id: newId("series"), storyIds: [], events: [], ...fields });
        if (write("book-series", saved)) editing = "";
      } else {
        const all = read("research");
        const record = { id: editing || newId("research"), title: data.title.trim(), url: data.url.trim(), notes: data.notes.trim(), tags: tagList(data.tags), updatedAt: now };
        if (write("research", editing ? all.map((r) => (r.id === editing ? record : r)) : all.concat(record))) editing = "";
      }
      render();
    });
    document.body.append(dialog);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const after = document.querySelector("#workspace-continue");
    if (!after) return;
    const row = document.createElement("div");
    row.className = "collections-buttons";
    Object.entries(VIEWS).forEach(([key, [label]]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button button-quiet";
      b.textContent = label;
      b.addEventListener("click", () => {
        if (!dialog) create();
        view = key; editing = ""; query = ""; tag = ""; message = "";
        render();
        dialog.showModal();
      });
      row.append(b);
    });
    const guide = after.nextElementSibling;
    after.after(row);
    if (guide && guide.textContent === "How this project works") row.append(guide);
  });
})();
