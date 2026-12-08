(function () {
  "use strict";

  const PLANNING_KEY = "FictionTales.planning.v1";
  const STORIES_KEY = "FictionTales.stories.v1";
  const root = document.querySelector("#planning-workspace");
  if (!root) return;

  const state = {
    projectId: "",
    section: "start",
    planning: null,
    stories: [],
    loadError: "",
    storageError: "",
    promptQuery: "",
    promptCategory: "",
    promptStatus: "",
    promptSort: "updated",
    sceneQuery: "",
    sceneStatus: "",
    sceneSort: "updated",
    editingPromptId: "",
    editingSceneId: "",
    dirty: false,
    listenersAttached: false
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function createId(prefix) {
    const uuid = globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    return prefix + "-" + uuid;
  }

  function library() {
    return window.FictionTaleProjectLibrary || null;
  }

  function read(key, fallback) {
    const service = library();
    if (!service || !state.projectId) return fallback;
    return service.readProject(state.projectId, key, fallback);
  }

  function write(value) {
    const service = library();
    if (!service || !state.projectId) return false;
    return service.writeProject(state.projectId, PLANNING_KEY, value);
  }

  function parseRoute() {
    const hash = location.hash;
    if (hash.startsWith("#project-planning/prompts")) state.section = "prompts";
    else if (hash.startsWith("#project-planning/scenes")) state.section = "scenes";
    else state.section = "start";
  }

  function normalizePlanning(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Saved Planning data has an unexpected format. Existing data was left untouched.");
    }
    const planning = { ...value };
    if (!Array.isArray(planning.outline)) planning.outline = [];
    if (!Array.isArray(planning.events)) planning.events = [];
    if (!Array.isArray(planning.moodboards)) planning.moodboards = [];
    if (!Array.isArray(planning.prompts)) planning.prompts = [];
    if (!Array.isArray(planning.sceneCards)) planning.sceneCards = [];
    return planning;
  }

  function load(projectId) {
    state.projectId = projectId || "";
    state.loadError = "";
    state.storageError = "";
    parseRoute();
    if (!state.projectId) {
      state.loadError = "Open a project to view its planning records.";
      state.planning = null;
      state.stories = [];
      return;
    }
    try {
      const raw = read(PLANNING_KEY, {});
      state.planning = normalizePlanning(raw);
      state.stories = Array.isArray(read(STORIES_KEY, [])) ? read(STORIES_KEY, []) : [];
    } catch (error) {
      state.loadError = error instanceof Error ? error.message : "Planning could not be loaded.";
      state.planning = null;
      state.stories = [];
    }
  }

  function setupListeners() {
    if (state.listenersAttached) return;
    state.listenersAttached = true;
    root.addEventListener("click", handleClick);
    root.addEventListener("input", handleInput);
    root.addEventListener("change", handleChange);
    root.addEventListener("submit", handleSubmit);
    root.addEventListener("keydown", handleKeydown);
  }

  function render() {
    setupListeners();
    if (!state.projectId) {
      root.innerHTML = '<section class="planning-empty"><h1 id="planning-title">Planning</h1><p>Open or create a project to organize prompts and scene ideas.</p><a class="button button-primary" href="#projects">Open Project Library</a></section>';
      return;
    }
    if (state.loadError) {
      root.innerHTML = '<section class="planning-storage-error" role="alert"><h1 id="planning-title">Planning unavailable</h1><p>' + escapeHtml(state.loadError) + '</p><button class="button button-secondary" type="button" data-planning-action="retry">Retry</button></section>';
      return;
    }

    root.innerHTML =
      '<header class="planning-header"><div><p class="story-library-eyebrow">Creative Studio</p>' +
        '<h1 id="planning-title" tabindex="-1">Planning</h1>' +
        '<p>Turn story ideas into clear next steps before they reach the manuscript or Scene Studio.</p></div></header>' +
      '<nav class="planning-nav" aria-label="Planning sections">' +
        '<button type="button" data-planning-section="start" class="' + (state.section === "start" ? "is-active" : "") + '" aria-current="' + (state.section === "start" ? "page" : "false") + '">Start Here</button>' +
        '<button type="button" data-planning-section="prompts" class="' + (state.section === "prompts" ? "is-active" : "") + '" aria-current="' + (state.section === "prompts" ? "page" : "false") + '">Prompts</button>' +
        '<button type="button" data-planning-section="scenes" class="' + (state.section === "scenes" ? "is-active" : "") + '" aria-current="' + (state.section === "scenes" ? "page" : "false") + '">Scene Cards</button>' +
      '</nav><div id="planning-content" class="planning-content"></div>' +
      '<dialog class="planning-dialog" id="planning-prompt-dialog"><form id="planning-prompt-form">' +
        '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Planning prompt</p><h2 id="planning-prompt-title">Create prompt</h2></div>' +
        '<div class="planning-field-grid">' +
          '<label class="planning-field planning-field-wide"><span>Prompt title</span><input id="planning-prompt-name" required maxlength="160"></label>' +
          '<label class="planning-field planning-field-wide"><span>Prompt content</span><textarea id="planning-prompt-content" rows="5" maxlength="6000"></textarea></label>' +
          '<label class="planning-field"><span>Category</span><select id="planning-prompt-dialog-category"><option>General</option><option>Story Development</option><option>Character Development</option><option>Scene Ideas</option><option>Conflict</option><option>Worldbuilding</option><option>Plot Direction</option></select></label>' +
          '<label class="planning-field"><span>Status</span><select id="planning-prompt-dialog-status"><option>Open</option><option>Completed</option></select></label>' +
          '<label class="planning-field planning-field-wide"><span>Associated Story <small>Optional</small></span><select id="planning-prompt-story"></select></label>' +
        '</div><p class="planning-form-error" id="planning-prompt-error" role="alert" hidden></p>' +
        '<div class="planning-dialog-actions"><button class="button button-secondary" type="button" data-planning-action="close-prompt">Cancel</button><button class="button button-primary" type="submit">Save prompt</button></div>' +
      '</form></dialog>' +
      '<dialog class="planning-dialog" id="planning-scene-dialog"><form id="planning-scene-form">' +
        '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Planning scene card</p><h2 id="planning-scene-title">Create scene card</h2></div>' +
        '<div class="planning-field-grid">' +
          '<label class="planning-field planning-field-wide"><span>Scene title</span><input id="planning-scene-name" required maxlength="160"></label>' +
          '<label class="planning-field planning-field-wide"><span>Short description</span><textarea id="planning-scene-description" rows="4" maxlength="4000"></textarea></label>' +
          '<label class="planning-field planning-field-wide"><span>Purpose or narrative function</span><textarea id="planning-scene-purpose" rows="3" maxlength="3000"></textarea></label>' +
          '<label class="planning-field"><span>Associated Story <small>Optional</small></span><select id="planning-scene-story"></select></label>' +
          '<label class="planning-field"><span>Associated Chapter <small>Optional</small></span><select id="planning-scene-chapter"></select></label>' +
          '<label class="planning-field planning-field-wide"><span>Status</span><select id="planning-scene-dialog-status"><option>Idea</option><option>Planned</option><option>Ready</option></select></label>' +
          '<label class="planning-field planning-field-wide"><span>Notes <small>Optional</small></span><textarea id="planning-scene-notes" rows="4" maxlength="4000"></textarea></label>' +
        '</div><p class="planning-form-error" id="planning-scene-error" role="alert" hidden></p>' +
        '<div class="planning-dialog-actions"><button class="button button-secondary" type="button" data-planning-action="close-scene">Cancel</button><button class="button button-primary" type="submit">Save scene card</button></div>' +
      '</form></dialog>';

    renderSection();
  }

  function storyOptions(selectedId, includeEmpty) {
    const empty = includeEmpty === false ? "" : '<option value="">No story</option>';
    return empty + state.stories.map(function (story) {
      return '<option value="' + escapeHtml(story.id) + '"' + (selectedId === story.id ? " selected" : "") + '>' +
        escapeHtml(story.title || story.name || "Untitled story") + '</option>';
    }).join("");
  }

  function chaptersFor(storyId) {
    const story = state.stories.find(function (item) { return item.id === storyId; });
    if (!story) return [];
    return (Array.isArray(story.chapterMeta) ? story.chapterMeta : [])
      .filter(function (chapter) { return chapter && typeof chapter.chapterId === "string"; })
      .map(function (chapter) { return { id: chapter.chapterId, title: chapter.title || "Untitled chapter" }; });
  }

  function chapterOptions(storyId, selectedId) {
    return '<option value="">No chapter</option>' + chaptersFor(storyId).map(function (chapter) {
      return '<option value="' + escapeHtml(chapter.id) + '"' + (selectedId === chapter.id ? " selected" : "") + '>' +
        escapeHtml(chapter.title) + '</option>';
    }).join("");
  }

  function renderSection() {
    const content = root.querySelector("#planning-content");
    if (!content) return;
    root.querySelectorAll("[data-planning-section]").forEach(function (button) {
      const active = button.dataset.planningSection === state.section;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
    if (state.section === "prompts") renderPrompts(content);
    else if (state.section === "scenes") renderSceneCards(content);
    else renderStart(content);
  }

  function storyName(storyId) {
    if (!storyId) return "";
    const story = state.stories.find(function (item) { return item.id === storyId; });
    return story ? (story.title || story.name || "Untitled story") : "Unavailable story";
  }

  function recentDate(record) {
    const value = record.updatedAt || record.createdAt;
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
  }

  function renderStart(content) {
    const planning = state.planning;
    const prompts = Array.isArray(planning.prompts) ? planning.prompts : [];
    const cards = Array.isArray(planning.sceneCards) ? planning.sceneCards : [];
    const recent = prompts.concat(cards).filter(function (record) { return record && (record.updatedAt || record.createdAt); })
      .sort(function (a, b) { return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")); })
      .slice(0, 5);
    content.innerHTML =
      '<div class="planning-start-heading"><div><p class="story-library-eyebrow">Start Here</p><h2>Planning workspace</h2>' +
        '<p>Capture decisions, explore scene ideas, and prepare the next step without adding it to the manuscript.</p></div></div>' +
      '<div class="planning-summary-grid">' +
        '<article><strong>' + prompts.length + '</strong><span>Planning prompts</span></article>' +
        '<article><strong>' + cards.length + '</strong><span>Scene cards</span></article>' +
        '<article><strong>' + (Array.isArray(planning.outline) ? planning.outline.length : 0) + '</strong><span>Outline beats</span></article>' +
        '<article><strong>' + (Array.isArray(planning.events) ? planning.events.length : 0) + '</strong><span>Planning events</span></article>' +
      '</div>' +
      '<section class="planning-start-actions"><h2>Quick actions</h2><div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-prompt">Create a planning prompt</button>' +
        '<button class="button button-secondary" type="button" data-planning-action="create-scene">Add a scene card</button>' +
        '<a class="button button-secondary" href="#project-stories">Open an existing Story</a>' +
        '<button class="button button-secondary" type="button" data-planning-action="view-prompts">View planning records</button>' +
      '</div></section>' +
      '<section class="planning-recent"><div class="planning-section-heading"><div><p class="story-library-eyebrow">Recent activity</p><h2>Latest planning records</h2></div></div>' +
      (recent.length ? '<div class="planning-recent-list">' + recent.map(function (record) {
        const isCard = Boolean(record.status && ["Idea", "Planned", "Ready"].includes(record.status));
        return '<article><span class="planning-record-type">' + (isCard ? "Scene Card" : "Prompt") + '</span>' +
          '<h3>' + escapeHtml(record.title || record.name || "Untitled record") + '</h3>' +
          '<p>' + escapeHtml(record.description || record.content || "No description.") + '</p>' +
          '<small>' + escapeHtml(recentDate(record)) + '</small></article>';
      }).join("") + '</div>' :
      '<section class="planning-empty"><h3>No planning activity yet</h3><p>Create a prompt or scene card to begin organizing this project.</p></section>') +
      '</section>';
  }

  function renderPrompts(content) {
    const all = Array.isArray(state.planning.prompts) ? state.planning.prompts : [];
    const query = state.promptQuery.trim().toLocaleLowerCase();
    let prompts = all.filter(function (prompt) {
      const haystack = [prompt.title, prompt.content, prompt.category, prompt.status].join(" ").toLocaleLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (state.promptCategory && prompt.category !== state.promptCategory) return false;
      if (state.promptStatus && prompt.status !== state.promptStatus) return false;
      return true;
    });
    prompts = prompts.slice().sort(function (a, b) {
      if (state.promptSort === "title") return String(a.title || "").localeCompare(String(b.title || ""));
      return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
    });
    const categories = Array.from(new Set(all.map(function (prompt) { return prompt.category; }).filter(Boolean))).sort();
    content.innerHTML =
      '<div class="planning-section-heading"><div><p class="story-library-eyebrow">Planning tools</p><h2>Planning Prompts</h2><p>Questions and creative prompts that help shape a story.</p></div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-prompt">Create prompt</button></div>' +
      '<div class="planning-controls">' +
        '<label><span class="visually-hidden">Search prompts</span><input id="planning-prompt-search" type="search" placeholder="Search prompts..." value="' + escapeHtml(state.promptQuery) + '"></label>' +
        '<label><span class="visually-hidden">Filter prompt category</span><select id="planning-prompt-category"><option value="">All categories</option>' +
          categories.map(function (category) { return '<option value="' + escapeHtml(category) + '"' + (state.promptCategory === category ? " selected" : "") + '>' + escapeHtml(category) + '</option>'; }).join("") +
        '</select></label><label><span class="visually-hidden">Filter prompt status</span><select id="planning-prompt-status"><option value="">All statuses</option><option value="Open"' + (state.promptStatus === "Open" ? " selected" : "") + '>Open</option><option value="Completed"' + (state.promptStatus === "Completed" ? " selected" : "") + '>Completed</option></select></label>' +
        '<label><span class="visually-hidden">Sort prompts</span><select id="planning-prompt-sort"><option value="updated"' + (state.promptSort === "updated" ? " selected" : "") + '>Recently updated</option><option value="title"' + (state.promptSort === "title" ? " selected" : "") + '>Title A to Z</option></select></label>' +
      '</div>' +
      (prompts.length ? '<div class="planning-card-grid">' + prompts.map(function (prompt) {
        return '<article class="planning-card"><div><span class="planning-card-meta">' + escapeHtml(prompt.category || "General") + ' · ' + escapeHtml(prompt.status || "Open") + '</span>' +
          '<h3>' + escapeHtml(prompt.title || "Untitled prompt") + '</h3><p>' + escapeHtml(prompt.content || "No prompt content.") + '</p>' +
          (prompt.storyId ? '<p class="planning-card-link">Story: ' + escapeHtml(storyName(prompt.storyId)) + '</p>' : '') +
          '<small>' + escapeHtml(recentDate(prompt)) + '</small></div>' +
          '<div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="edit-prompt" data-prompt-id="' + escapeHtml(prompt.id) + '">Edit</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="toggle-prompt" data-prompt-id="' + escapeHtml(prompt.id) + '">' + (prompt.status === "Completed" ? "Reopen" : "Complete") + '</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="delete-prompt" data-prompt-id="' + escapeHtml(prompt.id) + '">Delete</button></div></article>';
      }).join("") + '</div>' :
      '<section class="planning-empty"><h3>No prompts found</h3><p>Create a prompt or change the current filters.</p><button class="button button-primary" type="button" data-planning-action="create-prompt">Create prompt</button></section>');
  }

  function renderSceneCards(content) {
    const all = Array.isArray(state.planning.sceneCards) ? state.planning.sceneCards : [];
    const query = state.sceneQuery.trim().toLocaleLowerCase();
    let cards = all.filter(function (card) {
      const haystack = [card.title, card.description, card.purpose, card.status, card.notes].join(" ").toLocaleLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (state.sceneStatus && card.status !== state.sceneStatus) return false;
      return true;
    });
    cards = cards.slice().sort(function (a, b) {
      if (state.sceneSort === "title") return String(a.title || "").localeCompare(String(b.title || ""));
      return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
    });
    content.innerHTML =
      '<div class="planning-section-heading"><div><p class="story-library-eyebrow">Planning tools</p><h2>Scene Cards</h2><p>Lightweight ideas for scenes that have not yet been written in Scene Studio.</p></div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-scene">Create scene card</button></div>' +
      '<div class="planning-controls"><label><span class="visually-hidden">Search scene cards</span><input id="planning-scene-search" type="search" placeholder="Search scene cards..." value="' + escapeHtml(state.sceneQuery) + '"></label>' +
        '<label><span class="visually-hidden">Filter scene status</span><select id="planning-scene-status"><option value="">All statuses</option><option value="Idea"' + (state.sceneStatus === "Idea" ? " selected" : "") + '>Idea</option><option value="Planned"' + (state.sceneStatus === "Planned" ? " selected" : "") + '>Planned</option><option value="Ready"' + (state.sceneStatus === "Ready" ? " selected" : "") + '>Ready</option></select></label>' +
        '<label><span class="visually-hidden">Sort scene cards</span><select id="planning-scene-sort"><option value="updated"' + (state.sceneSort === "updated" ? " selected" : "") + '>Recently updated</option><option value="title"' + (state.sceneSort === "title" ? " selected" : "") + '>Title A to Z</option></select></label></div>' +
      (cards.length ? '<ol class="planning-scene-list">' + cards.map(function (card, index) {
        const story = state.stories.find(function (item) { return item.id === card.storyId; });
        const chapter = story && chaptersFor(story.id).find(function (item) { return item.id === card.chapterId; });
        return '<li class="planning-scene-card" data-card-id="' + escapeHtml(card.id) + '"><div><span class="planning-card-meta">' + escapeHtml(card.status || "Idea") + '</span>' +
          '<h3>' + escapeHtml(card.title || "Untitled scene") + '</h3><p>' + escapeHtml(card.description || "No description.") + '</p>' +
          (card.purpose ? '<p><strong>Purpose:</strong> ' + escapeHtml(card.purpose) + '</p>' : '') +
          (story ? '<p class="planning-card-link"><a href="#project-stories/' + encodeURIComponent(story.id) + '">' + escapeHtml(story.title || story.name || "Untitled story") + '</a>' +
            (chapter ? ' · ' + escapeHtml(chapter.title) : '') + '</p>' : '') +
          '<small>' + escapeHtml(recentDate(card)) + '</small></div>' +
          '<div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="move-scene-up" data-card-id="' + escapeHtml(card.id) + '"' + (index === 0 ? " disabled" : "") + '>Move up</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="move-scene-down" data-card-id="' + escapeHtml(card.id) + '"' + (index === cards.length - 1 ? " disabled" : "") + '>Move down</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="edit-scene" data-card-id="' + escapeHtml(card.id) + '">Edit</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="delete-scene" data-card-id="' + escapeHtml(card.id) + '">Delete</button></div></li>';
      }).join("") + '</ol>' :
      '<section class="planning-empty"><h3>No scene cards found</h3><p>Create a lightweight scene idea without creating a Scene Studio scene.</p><button class="button button-primary" type="button" data-planning-action="create-scene">Create scene card</button></section>');
  }

  function openPromptEditor(prompt) {
    state.editingPromptId = prompt ? prompt.id : "";
    const dialog = root.querySelector("#planning-prompt-dialog");
    root.querySelector("#planning-prompt-title").textContent = prompt ? "Edit prompt" : "Create prompt";
    root.querySelector("#planning-prompt-name").value = prompt ? prompt.title || "" : "";
    root.querySelector("#planning-prompt-content").value = prompt ? prompt.content || "" : "";
    root.querySelector("#planning-prompt-dialog-category").value = prompt && prompt.category ? prompt.category : "General";
    root.querySelector("#planning-prompt-dialog-status").value = prompt && prompt.status ? prompt.status : "Open";
    root.querySelector("#planning-prompt-story").innerHTML = storyOptions(prompt ? prompt.storyId : "");
    root.querySelector("#planning-prompt-error").hidden = true;
    dialog.showModal();
    root.querySelector("#planning-prompt-name").focus();
  }

  function openSceneEditor(card) {
    state.editingSceneId = card ? card.id : "";
    const dialog = root.querySelector("#planning-scene-dialog");
    root.querySelector("#planning-scene-title").textContent = card ? "Edit scene card" : "Create scene card";
    root.querySelector("#planning-scene-name").value = card ? card.title || "" : "";
    root.querySelector("#planning-scene-description").value = card ? card.description || "" : "";
    root.querySelector("#planning-scene-purpose").value = card ? card.purpose || "" : "";
    root.querySelector("#planning-scene-dialog-status").value = card && card.status ? card.status : "Idea";
    root.querySelector("#planning-scene-notes").value = card ? card.notes || "" : "";
    const storySelect = root.querySelector("#planning-scene-story");
    storySelect.innerHTML = storyOptions(card ? card.storyId : "");
    root.querySelector("#planning-scene-chapter").innerHTML = chapterOptions(card ? card.storyId : "", card ? card.chapterId : "");
    root.querySelector("#planning-scene-error").hidden = true;
    dialog.showModal();
    root.querySelector("#planning-scene-name").focus();
  }

  function persistPlanning(next) {
    if (write(next)) return true;
    state.storageError = "Browser storage rejected the change. Existing planning records were left unchanged.";
    return false;
  }

  function showPlanningError(id, message) {
    const error = root.querySelector("#" + id);
    if (!error) return;
    error.textContent = message;
    error.hidden = false;
  }

  function showStatus(message) {
    const status = document.querySelector("#workspace-status");
    if (!status) return;
    status.textContent = message;
    status.classList.add("is-visible");
    window.clearTimeout(showStatus.timer);
    showStatus.timer = window.setTimeout(function () { status.classList.remove("is-visible"); }, 3600);
  }

  function handleClick(event) {
    const nav = event.target.closest("[data-planning-section]");
    if (nav) {
      state.section = nav.dataset.planningSection;
      location.hash = state.section === "start"
        ? "#project-planning"
        : "#project-planning/" + (state.section === "prompts" ? "prompts" : "scenes");
      renderSection();
      return;
    }
    const action = event.target.closest("[data-planning-action]");
    if (!action) return;
    const name = action.dataset.planningAction;
    if (name === "retry") refresh(state.projectId);
    if (name === "create-prompt" || name === "view-prompts") {
      if (name === "create-prompt") openPromptEditor(null);
      else {
        state.section = "prompts";
        location.hash = "#project-planning/prompts";
        renderSection();
      }
    }
    if (name === "create-scene") openSceneEditor(null);
    if (name === "close-prompt") root.querySelector("#planning-prompt-dialog")?.close();
    if (name === "close-scene") root.querySelector("#planning-scene-dialog")?.close();
    if (name === "edit-prompt") openPromptEditor(state.planning.prompts.find(function (item) { return item.id === action.dataset.promptId; }));
    if (name === "toggle-prompt") togglePrompt(action.dataset.promptId);
    if (name === "delete-prompt") deletePrompt(action.dataset.promptId);
    if (name === "edit-scene") openSceneEditor(state.planning.sceneCards.find(function (item) { return item.id === action.dataset.cardId; }));
    if (name === "delete-scene") deleteSceneCard(action.dataset.cardId);
    if (name === "move-scene-up") moveSceneCard(action.dataset.cardId, -1);
    if (name === "move-scene-down") moveSceneCard(action.dataset.cardId, 1);
  }

  function handleInput(event) {
    if (event.target.id === "planning-prompt-search") {
      state.promptQuery = event.target.value;
      renderPrompts(root.querySelector("#planning-content"));
    } else if (event.target.id === "planning-scene-search") {
      state.sceneQuery = event.target.value;
      renderSceneCards(root.querySelector("#planning-content"));
    } else if (event.target.closest("#planning-prompt-form") || event.target.closest("#planning-scene-form")) {
      state.dirty = true;
    }
  }

  function handleChange(event) {
    if (event.target.id === "planning-prompt-category") {
      state.promptCategory = event.target.value;
      renderPrompts(root.querySelector("#planning-content"));
    } else if (event.target.id === "planning-prompt-status") {
      if (event.target.closest("#planning-prompt-form")) return;
      state.promptStatus = event.target.value;
      renderPrompts(root.querySelector("#planning-content"));
    } else if (event.target.id === "planning-prompt-sort") {
      state.promptSort = event.target.value;
      renderPrompts(root.querySelector("#planning-content"));
    } else if (event.target.id === "planning-scene-status") {
      if (event.target.closest("#planning-scene-form")) return;
      state.sceneStatus = event.target.value;
      renderSceneCards(root.querySelector("#planning-content"));
    } else if (event.target.id === "planning-scene-sort") {
      state.sceneSort = event.target.value;
      renderSceneCards(root.querySelector("#planning-content"));
    } else if (event.target.id === "planning-scene-story") {
      root.querySelector("#planning-scene-chapter").innerHTML = chapterOptions(event.target.value, "");
    } else if (event.target.closest("#planning-prompt-form") || event.target.closest("#planning-scene-form")) {
      state.dirty = true;
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (event.target.id === "planning-prompt-form") savePrompt(event);
    else if (event.target.id === "planning-scene-form") saveSceneCard(event);
  }

  function handleKeydown(event) {
    if (event.key !== "Escape") return;
    const dialog = event.target.closest("dialog");
    if (dialog && dialog.open) {
      event.preventDefault();
      dialog.close();
    }
  }

  function savePrompt(event) {
    event.preventDefault();
    const title = root.querySelector("#planning-prompt-name").value.trim();
    if (!title) {
      showPlanningError("planning-prompt-error", "Enter a prompt title.");
      return;
    }
    const now = new Date().toISOString();
    const record = {
      id: state.editingPromptId || createId("planning-prompt"),
      title: title,
      content: root.querySelector("#planning-prompt-content").value.trim(),
      category: root.querySelector("#planning-prompt-dialog-category").value,
      status: root.querySelector("#planning-prompt-dialog-status").value,
      storyId: root.querySelector("#planning-prompt-story").value,
      createdAt: state.editingPromptId
        ? (state.planning.prompts.find(function (item) { return item.id === state.editingPromptId; })?.createdAt || now)
        : now,
      updatedAt: now
    };
    const prompts = state.editingPromptId
      ? state.planning.prompts.map(function (item) { return item.id === state.editingPromptId ? { ...item, ...record } : item; })
      : state.planning.prompts.concat(record);
    const next = { ...state.planning, prompts: prompts };
    if (!persistPlanning(next)) {
      showPlanningError("planning-prompt-error", state.storageError);
      return;
    }
    state.planning = next;
    state.dirty = false;
    root.querySelector("#planning-prompt-dialog").close();
    state.editingPromptId = "";
    state.section = "prompts";
    location.hash = "#project-planning/prompts";
    renderSection();
    showStatus("Planning prompt saved.");
  }

  function togglePrompt(promptId) {
    const now = new Date().toISOString();
    const prompts = state.planning.prompts.map(function (prompt) {
      if (prompt.id !== promptId) return prompt;
      return { ...prompt, status: prompt.status === "Completed" ? "Open" : "Completed", updatedAt: now };
    });
    const next = { ...state.planning, prompts: prompts };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
    showStatus("Prompt status updated.");
  }

  function deletePrompt(promptId) {
    const prompt = state.planning.prompts.find(function (item) { return item.id === promptId; });
    if (!prompt || !window.confirm('Delete "' + (prompt.title || "this prompt") + '"?')) return;
    const next = { ...state.planning, prompts: state.planning.prompts.filter(function (item) { return item.id !== promptId; }) };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
    showStatus("Planning prompt deleted.");
  }

  function saveSceneCard(event) {
    event.preventDefault();
    const title = root.querySelector("#planning-scene-name").value.trim();
    if (!title) {
      showPlanningError("planning-scene-error", "Enter a scene card title.");
      return;
    }
    const now = new Date().toISOString();
    const storyId = root.querySelector("#planning-scene-story").value;
    const chapterId = root.querySelector("#planning-scene-chapter").value;
    if (chapterId) {
      const story = state.stories.find(function (item) { return item.id === storyId; });
      if (!story || !chaptersFor(storyId).some(function (chapter) { return chapter.id === chapterId; })) {
        showPlanningError("planning-scene-error", "Choose a valid chapter from the selected Story.");
        return;
      }
    }
    const record = {
      id: state.editingSceneId || createId("planning-scene"),
      title: title,
      description: root.querySelector("#planning-scene-description").value.trim(),
      purpose: root.querySelector("#planning-scene-purpose").value.trim(),
      storyId: storyId,
      chapterId: chapterId,
      characterIds: [],
      status: root.querySelector("#planning-scene-dialog-status").value,
      notes: root.querySelector("#planning-scene-notes").value.trim(),
      createdAt: state.editingSceneId
        ? (state.planning.sceneCards.find(function (item) { return item.id === state.editingSceneId; })?.createdAt || now)
        : now,
      updatedAt: now
    };
    const cards = state.editingSceneId
      ? state.planning.sceneCards.map(function (item) { return item.id === state.editingSceneId ? { ...item, ...record } : item; })
      : state.planning.sceneCards.concat(record);
    const next = { ...state.planning, sceneCards: cards };
    if (!persistPlanning(next)) {
      showPlanningError("planning-scene-error", state.storageError);
      return;
    }
    state.planning = next;
    state.dirty = false;
    root.querySelector("#planning-scene-dialog").close();
    state.editingSceneId = "";
    state.section = "scenes";
    location.hash = "#project-planning/scenes";
    renderSection();
    showStatus("Planning scene card saved.");
  }

  function deleteSceneCard(cardId) {
    const card = state.planning.sceneCards.find(function (item) { return item.id === cardId; });
    if (!card || !window.confirm('Delete "' + (card.title || "this scene card") + '"? It does not affect Scene Studio.')) return;
    const next = { ...state.planning, sceneCards: state.planning.sceneCards.filter(function (item) { return item.id !== cardId; }) };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
    showStatus("Planning scene card deleted.");
  }

  function moveSceneCard(cardId, offset) {
    const cards = [...state.planning.sceneCards];
    const index = cards.findIndex(function (card) { return card.id === cardId; });
    const target = index + offset;
    if (index < 0 || target < 0 || target >= cards.length) return;
    [cards[index], cards[target]] = [cards[target], cards[index]];
    const now = new Date().toISOString();
    cards.forEach(function (card) { card.updatedAt = now; });
    const next = { ...state.planning, sceneCards: cards };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
  }

  function showPlanningError(id, message) {
    const error = root.querySelector("#" + id);
    if (!error) return;
    error.textContent = message;
    error.hidden = false;
  }

  function refresh(projectId) {
    load(projectId);
    render();
  }

  document.addEventListener("fictiontale-planning-render", function (event) {
    refresh(event && event.detail ? event.detail.projectId : "");
  });
  window.addEventListener("hashchange", function () {
    if (!location.hash.startsWith("#project-planning")) return;
    const service = library();
    refresh(service && service.getActiveProjectId ? service.getActiveProjectId() : state.projectId);
  });
  window.addEventListener("beforeunload", function (event) {
    if (!state.dirty) return;
    event.preventDefault();
    event.returnValue = "Your planning changes have not been saved.";
  });
})();
