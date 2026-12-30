(function () {
  "use strict";

  const PLACES_KEY = "FictionTales.places.v1";
  const WORLD_ENTRIES_KEY = "FictionTales.world-entries.v1";
  const STORIES_KEY = "FictionTales.stories.v1";
  const CHARACTERS_KEY = "FictionTales.characters.v1";
  const CONNECTIONS_KEY = "FictionTales.world-connections.v1";
  const root = document.querySelector("#worldbuilding-workspace");
  if (!root) return;

  const state = {
    projectId: "",
    section: "places",
    places: [],
    entries: [],
    stories: [],
    characters: [],
    connections: [],
    loadError: "",
    query: "",
    placeType: "",
    placeTag: "",
    entryCategory: "",
    entryTag: "",
    sort: "updated",
    view: "grid",
    editingId: "",
    editorKind: "",
    placeMode: "overview",
    placeSection: "overview",
    placeDirty: false,
    placeBaseline: "",
    entryMode: "detail",
    entrySection: "overview",
    entryDirty: false,
    entryBaseline: "",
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

  function write(key, value) {
    const service = library();
    if (!service || !state.projectId) return false;
    return service.writeProject(state.projectId, key, value);
  }

  function parseRoute() {
    const hash = location.hash;
    if (hash === "#project-worldbuilding/overview" || hash === "#project-worldbuilding/connections") {
      state.section = "overview";
      state.editingId = "";
      state.editorKind = "";
      return;
    }
    if (hash.startsWith("#project-worldbuilding/entries")) state.section = "entries";
    else state.section = "places";

    let match = hash.match(/^#project-worldbuilding\/place\/([^/]+)\/(edit|preview)$/);
    if (match) {
      try { state.editingId = decodeURIComponent(match[1]); } catch (error) { state.editingId = match[1]; }
      state.editorKind = "place";
      state.placeMode = match[2] === "preview" ? "preview" : "edit";
      return;
    }
    match = hash.match(/^#project-worldbuilding\/place\/(.+)$/);
    if (match) {
      try { state.editingId = decodeURIComponent(match[1]); } catch (error) { state.editingId = match[1]; }
      state.editorKind = "place";
      state.placeMode = "detail";
      return;
    }
    match = hash.match(/^#project-worldbuilding\/entry\/([^/]+)\/(edit|preview)$/);
    if (match) {
      try { state.editingId = decodeURIComponent(match[1]); } catch (error) { state.editingId = match[1]; }
      state.editorKind = "entry";
      state.entryMode = match[2] === "preview" ? "preview" : "edit";
      state.section = "entries";
      return;
    }
    match = hash.match(/^#project-worldbuilding\/entry\/(.+)$/);
    if (match) {
      try { state.editingId = decodeURIComponent(match[1]); } catch (error) { state.editingId = match[1]; }
      state.editorKind = "entry";
      state.entryMode = "detail";
      state.section = "entries";
      return;
    }
    state.editingId = "";
    state.editorKind = "";
  }

  function load(projectId) {
    state.projectId = projectId || "";
    state.loadError = "";
    parseRoute();
    if (!state.projectId) {
      state.loadError = "Open a project to view its World Building resources.";
      return;
    }
    try {
      const places = read(PLACES_KEY, []);
      const entries = read(WORLD_ENTRIES_KEY, []);
      if (!Array.isArray(places) || !Array.isArray(entries)) {
        throw new Error("Saved World Building data has an unexpected format. Existing records were left untouched.");
      }
      if (places.some(function (item) { return !item || typeof item !== "object" || Array.isArray(item); }) ||
        entries.some(function (item) { return !item || typeof item !== "object" || Array.isArray(item); })) {
        throw new Error("Saved World Building data contains invalid entries. Existing records were left untouched.");
      }
      state.places = places;
      state.entries = entries;
      state.stories = Array.isArray(read(STORIES_KEY, [])) ? read(STORIES_KEY, []) : [];
      state.characters = Array.isArray(read(CHARACTERS_KEY, [])) ? read(CHARACTERS_KEY, []) : [];
      state.connections = Array.isArray(read(CONNECTIONS_KEY, [])) ? read(CONNECTIONS_KEY, []) : [];
    } catch (error) {
      state.loadError = error instanceof Error ? error.message : "World Building could not be loaded.";
    }
  }

  function safeImageSource(source) {
    if (window.FictionTaleImagePolicy && typeof window.FictionTaleImagePolicy.safeImageSource === "function") {
      return window.FictionTaleImagePolicy.safeImageSource(source, { allowRemote: true, allowDataUrl: true, allowBlob: false });
    }
    if (typeof source !== "string" || !source.trim()) return "";
    try {
      const url = new URL(source.trim(), location.href);
      return url.protocol === "http:" || url.protocol === "https:" ? source.trim() : "";
    } catch (error) {
      return "";
    }
  }

  function placeImage(place) {
    return ["cover", "coverSource", "portrait", "image", "thumbnail"].map(function (key) {
      return safeImageSource(place && place[key]);
    }).find(Boolean) || "";
  }

  function labels(value) {
    if (Array.isArray(value)) return value.filter(function (item) { return typeof item === "string" && item.trim(); });
    if (typeof value === "string" && value.trim()) return value.split(",").map(function (item) { return item.trim(); }).filter(Boolean);
    return [];
  }

  function escapeRoute(kind, id) {
    return "#project-worldbuilding/" + kind + "/" + encodeURIComponent(id);
  }

  function render() {
    setupListeners();
    if (!state.projectId) {
      root.innerHTML = '<section class="worldbuilding-empty"><h1 id="worldbuilding-title">World Building</h1><p>Open or create a project to manage its places and world entries.</p><a class="button button-primary" href="#projects">Open Project Library</a></section>';
      return;
    }
    if (state.loadError) {
      root.innerHTML = '<section class="worldbuilding-error" role="alert"><h1 id="worldbuilding-title">World Building unavailable</h1><p>' + escapeHtml(state.loadError) + '</p><button class="button button-secondary" type="button" data-world-action="retry">Retry</button></section>';
      return;
    }
    if (state.editorKind) {
      renderEditor();
      return;
    }

    const existingNav = root.querySelector(".worldbuilding-nav");
    const existingContent = root.querySelector("#worldbuilding-content");
    if (existingNav && existingContent) {
      const createBtn = root.querySelector('[data-world-action="create"]');
      if (createBtn) {
        createBtn.textContent = state.section === "places" ? "Create place" : state.section === "entries" ? "Create world entry" : "Add connection";
      }
      renderLibrary();
      return;
    }

    root.innerHTML =
      '<header class="worldbuilding-header"><div>' +
      '<h1 id="worldbuilding-title" tabindex="-1">World Building</h1>' +
      '<p>Places, lore, and connections.</p></div>' +
      '<button class="button button-primary" type="button" data-world-action="create">' + (state.section === "places" ? "Create place" : state.section === "entries" ? "Create world entry" : "Add connection") + '</button></header>' +
      '<nav class="worldbuilding-nav" aria-label="World Building sections">' +
      '<button type="button" data-world-section="overview" class="' + (state.section === "overview" ? "is-active" : "") + '" aria-current="' + (state.section === "overview" ? "page" : "false") + '">Connections Overview</button>' +
      '<button type="button" data-world-section="places" class="' + (state.section === "places" ? "is-active" : "") + '" aria-current="' + (state.section === "places" ? "page" : "false") + '">Places</button>' +
      '<button type="button" data-world-section="entries" class="' + (state.section === "entries" ? "is-active" : "") + '" aria-current="' + (state.section === "entries" ? "page" : "false") + '">World Entries</button>' +
      '</nav><div id="worldbuilding-content" class="worldbuilding-content"></div>' +
      '<dialog class="worldbuilding-dialog" id="worldbuilding-create-dialog"><form id="worldbuilding-create-form">' +
      '<div class="worldbuilding-dialog-heading"><p class="story-library-eyebrow" id="worldbuilding-create-eyebrow">World resource</p><h2 id="worldbuilding-create-title">Create resource</h2></div>' +
      '<div id="worldbuilding-create-fields"></div><p class="worldbuilding-form-error" id="worldbuilding-create-error" role="alert" hidden></p>' +
      '<div class="worldbuilding-dialog-actions"><button class="button button-secondary" type="button" data-world-action="close-create">Cancel</button><button class="button button-primary" type="submit">Create</button></div>' +
      '</form></dialog>';

    renderLibrary();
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

  function renderLibrary() {
    const content = root.querySelector("#worldbuilding-content");
    if (!content) return;
    root.querySelectorAll("[data-world-section]").forEach(function (button) {
      const active = button.dataset.worldSection === state.section;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
    if (state.section === "overview") renderConnectionsOverview(content);
    else if (state.section === "entries") renderEntries(content);
    else renderPlaces(content);
  }

  function recordCandidates(type) {
    if (type === "place") return state.places;
    if (type === "entry") return state.entries;
    if (type === "character") return state.characters.filter(function (character) { return !character.archivedAt; });
    if (type === "story") return state.stories;
    return [];
  }

  function recordName(type, id) {
    const record = recordCandidates(type).find(function (item) { return item.id === id; });
    if (!record) return "Unavailable " + type;
    return record.name || record.title || "Unnamed " + type;
  }

  function recordRoute(type, id) {
    if (type === "place") return "#project-worldbuilding/place/" + encodeURIComponent(id);
    if (type === "entry") return "#project-worldbuilding/entry/" + encodeURIComponent(id);
    if (type === "character") return "#project-characters/profile/" + encodeURIComponent(id);
    if (type === "story") return "#project-stories/" + encodeURIComponent(id);
    return "";
  }

  // How a connection reads from the far end. Symmetric labels stay as they are.
  const INVERSE = {
    "Located within": "Contains", "Contains": "Located within", "Controlled by": "Controls", "Owns": "Owned by", "Owned by": "Owns",
    "Lives in": "Home of", "Originally from": "Origin of", "Visits": "Visited by", "Leads": "Led by", "Member of": "Has member",
    "Belongs to": "Includes", "Created by": "Created", "Located at": "Location of", "Governed by": "Governs", "Opposes": "Opposed by",
    "Depends on": "Supports", "Influences": "Influenced by", "Appears in": "Features", "Introduced in": "Introduces",
    "Referenced in": "References", "Takes place in": "Setting of", "Important to": "Relies on", "Explained by": "Explains"
  };

  // Read-only: chapters whose text names this place or entry. Nothing in the manuscript is changed.
  function renderMentions(type, id) {
    const name = recordName(type, id).trim();
    if (name.length < 3 || !window.FictionTaleStories) return "";
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp("(^|[^\\p{L}\\p{N}])" + escaped + "(?![\\p{L}\\p{N}])", "iu");
    const stories = read(STORIES_KEY, []);
    const links = (Array.isArray(stories) ? stories : []).flatMap(function (story) {
      return window.FictionTaleStories.chapters(story).filter(function (chapter) {
        return pattern.test(String(chapter.body || "").replace(/<[^>]*>/g, " "));
      }).map(function (chapter) {
        return '<li><a href="#project-stories/' + encodeURIComponent(story.id) + '/writing/' + encodeURIComponent(chapter.chapterId) + '">' +
          escapeHtml((story.title || "Untitled story") + ": " + (chapter.title || "Untitled chapter")) + '</a></li>';
      });
    });
    return '<section class="worldbuilding-resource-connections"><h3>Mentioned in chapters</h3>' +
      (links.length ? '<ul>' + links.join("") + '</ul>' : '<p class="worldbuilding-empty">No chapter mentions this name yet.</p>') + '</section>';
  }

  function renderResourceConnections(type, id) {
    const connections = state.connections.filter(function (connection) {
      return (connection.sourceType === type && connection.sourceId === id) ||
        (connection.targetType === type && connection.targetId === id);
    });
    return '<section class="worldbuilding-resource-connections"><div class="worldbuilding-section-heading"><div><h3>World relationships</h3>' +
      '<p>Links to places, entries, characters, and stories.</p></div><button class="button button-secondary" type="button" data-world-action="add-resource-connection" data-source-type="' +
      escapeHtml(type) + '" data-source-id="' + escapeHtml(id) + '">Add connection</button></div>' +
      (connections.length ? '<div class="worldbuilding-connection-list">' + connections.map(function (connection) {
        const otherType = connection.sourceType === type && connection.sourceId === id ? connection.targetType : connection.sourceType;
        const otherId = connection.sourceType === type && connection.sourceId === id ? connection.targetId : connection.sourceId;
        const route = recordRoute(otherType, otherId);
        return '<article class="worldbuilding-connection-card"><div><p class="worldbuilding-card-meta">' + escapeHtml(otherType) + '</p><h3>' +
          (route ? '<a href="' + route + '">' : '<span>') + escapeHtml(recordName(otherType, otherId)) + (route ? '</a>' : '</span>') +
          ' · ' + escapeHtml((!(connection.sourceType === type && connection.sourceId === id) && INVERSE[connection.label]) || connection.label || "Related to") + '</h3>' +
          '<p>' + escapeHtml(connection.context || "No context added.") + '</p></div>' +
          '<button class="button button-secondary" type="button" data-world-action="edit-connection" data-connection-id="' + escapeHtml(connection.id) + '">Edit</button></article>';
      }).join("") + '</div>' : '<p class="worldbuilding-empty">No world relationships are recorded yet.</p>') +
      '</section>' + renderMentions(type, id);
  }

  function relationshipTypes() {
    return ["Related to", "Located within", "Contains", "Connected to", "Near", "Associated with", "Controlled by", "Lives in", "Originally from", "Visits", "Owns", "Leads", "Member of", "Belongs to", "Created by", "Owned by", "Located at", "Governed by", "Opposes", "Depends on", "Influences", "Appears in", "Introduced in", "Referenced in", "Takes place in", "Important to", "Explained by"];
  }

  function renderConnectionsOverview(content) {
    const structured = state.connections.filter(function (connection) {
      return connection && typeof connection.sourceId === "string" && typeof connection.targetId === "string";
    });
    const valid = structured.filter(function (connection) {
      return recordCandidates(connection.sourceType).some(function (record) { return record.id === connection.sourceId; }) &&
        recordCandidates(connection.targetType).some(function (record) { return record.id === connection.targetId; });
    });
    const query = state.query.trim().toLocaleLowerCase();
    const displayed = structured;
    const filtered = displayed.filter(function (connection) {
      if (!query) return true;
      const haystack = [
        recordName(connection.sourceType, connection.sourceId),
        recordName(connection.targetType, connection.targetId),
        connection.label,
        connection.context
      ].join(" ").toLocaleLowerCase();
      return haystack.includes(query);
    });
    const grouped = {};
    valid.forEach(function (connection) {
      const key = connection.sourceType + " → " + connection.targetType;
      grouped[key] = (grouped[key] || 0) + 1;
    });
    content.innerHTML =
      '<div class="worldbuilding-section-heading"><div><p class="story-library-eyebrow">World Building</p><h2>Connections Overview</h2>' +
      '<p>Inspect relationships between places, entries, characters, and stories.</p></div>' +
      '<button class="button button-primary" type="button" data-world-action="add-connection">Add connection</button></div>' +
      '<div class="worldbuilding-connection-summary">' +
      '<article><strong>' + valid.length + '</strong><span>Relationships</span></article>' +
      '<article><strong>' + Object.keys(grouped).length + '</strong><span>Connection groups</span></article>' +
      '</div>' +
      '<div class="worldbuilding-controls worldbuilding-connection-controls"><label><span class="visually-hidden">Search connections</span>' +
      '<input id="worldbuilding-connection-search" type="search" placeholder="Search connected records..." value="' + escapeHtml(state.query) + '"></label></div>' +
      (filtered.length
        ? '<div class="worldbuilding-connection-list">' + filtered.map(function (connection) {
          const sourceRoute = recordRoute(connection.sourceType, connection.sourceId);
          const targetRoute = recordRoute(connection.targetType, connection.targetId);
          return '<article class="worldbuilding-connection-card"><div><p class="worldbuilding-card-meta">' +
            escapeHtml(connection.sourceType + " → " + connection.targetType) + '</p>' +
            '<h3>' + (sourceRoute ? '<a href="' + sourceRoute + '">' : '<span>') + escapeHtml(recordName(connection.sourceType, connection.sourceId)) +
            (sourceRoute ? '</a>' : '</span>') + ' <span aria-hidden="true">·</span> ' +
            escapeHtml(connection.label || "Related to") + ' <span aria-hidden="true">·</span> ' +
            (targetRoute ? '<a href="' + targetRoute + '">' : '<span>') + escapeHtml(recordName(connection.targetType, connection.targetId)) +
            (targetRoute ? '</a>' : '</span>') + '</h3>' +
            '<p>' + escapeHtml(connection.context || "No context added.") + '</p>' +
            (connection.privateNote ? '<p class="worldbuilding-private-note">Private author note recorded</p>' : '') + '</div>' +
            '<div class="worldbuilding-detail-actions"><button class="button button-quiet" type="button" data-world-action="edit-connection" data-connection-id="' + escapeHtml(connection.id) + '">Edit</button>' +
            '<button class="button button-quiet" type="button" data-world-action="remove-connection" data-connection-id="' + escapeHtml(connection.id) + '">Remove</button></div></article>';
        }).join("") + '</div>'
        : '<section class="worldbuilding-empty"><h3>No connections found</h3><p>Add a relationship to help the project understand how its world is connected.</p>' +
        '<button class="button button-primary" type="button" data-world-action="add-connection">Add connection</button></section>') +
      connectionDialogMarkup();
  }

  function connectionDialogMarkup(connection) {
    connection = connection || {};
    const sourceType = connection.sourceType || "place";
    const targetType = connection.targetType || "entry";
    return '<dialog class="worldbuilding-dialog" id="world-connection-dialog"><form id="world-connection-form">' +
      '<div class="worldbuilding-dialog-heading"><p class="story-library-eyebrow">Cross-reference</p><h2>' + (connection.id ? "Edit connection" : "Add connection") + '</h2></div>' +
      '<div id="world-connection-fields" class="entry-field-grid">' +
      '<label class="entry-field"><span>Source record type</span><select id="connection-source-type">' +
      ['place', 'entry', 'character', 'story'].map(function (type) { return '<option value="' + type + '"' + (sourceType === type ? " selected" : "") + '>' + type.charAt(0).toUpperCase() + type.slice(1) + '</option>'; }).join("") +
      '</select></label><label class="entry-field"><span>Source record</span><select id="connection-source-id"></select></label>' +
      '<label class="entry-field"><span>Relationship</span><select id="connection-label">' +
      relationshipTypes().map(function (label) { return '<option value="' + escapeHtml(label) + '"' + ((connection.label || "Related to") === label ? " selected" : "") + '>' + escapeHtml(label) + '</option>'; }).join("") +
      '</select></label><label class="entry-field"><span>Target record type</span><select id="connection-target-type">' +
      ['place', 'entry', 'character', 'story'].map(function (type) { return '<option value="' + type + '"' + (targetType === type ? " selected" : "") + '>' + type.charAt(0).toUpperCase() + type.slice(1) + '</option>'; }).join("") +
      '</select></label><label class="entry-field entry-field-wide"><span>Target record</span><select id="connection-target-id"></select></label>' +
      '<label class="entry-field entry-field-wide"><span>Context <small>Optional</small></span><textarea id="connection-context" rows="3" maxlength="2000">' + escapeHtml(connection.context || "") + '</textarea></label>' +
      '<label class="entry-field entry-field-wide"><span>Private author note <small>Optional</small></span><textarea id="connection-private-note" rows="3" maxlength="2000">' + escapeHtml(connection.privateNote || "") + '</textarea></label>' +
      '</div><p class="worldbuilding-form-error" id="world-connection-error" role="alert" hidden></p>' +
      '<div class="worldbuilding-dialog-actions"><button class="button button-secondary" type="button" data-world-action="close-connection">Cancel</button>' +
      '<button class="button button-primary" type="submit">' + (connection.id ? "Save changes" : "Add connection") + '</button></div>' +
      '</form></dialog>';
  }

  function populateConnectionOptions(typeSelectId, idSelectId, selectedId) {
    const typeSelect = root.querySelector("#" + typeSelectId);
    const idSelect = root.querySelector("#" + idSelectId);
    if (!typeSelect || !idSelect) return;
    const candidates = recordCandidates(typeSelect.value);
    idSelect.innerHTML = '<option value="">Choose a record</option>' + candidates.map(function (record) {
      return '<option value="' + escapeHtml(record.id) + '"' + (record.id === selectedId ? " selected" : "") + '>' +
        escapeHtml(recordName(typeSelect.value, record.id)) + '</option>';
    }).join("");
  }

  function openConnectionEditor(connection, sourcePreset) {
    if (!root.querySelector("#world-connection-dialog")) {
      root.insertAdjacentHTML("beforeend", connectionDialogMarkup(connection));
    }
    const dialog = root.querySelector("#world-connection-dialog");
    if (!dialog) return;
    dialog.dataset.editingId = connection && connection.id ? connection.id : "";
    const title = dialog.querySelector("h2");
    if (title) title.textContent = connection ? "Edit connection" : "Add connection";
    const submit = dialog.querySelector("[type=\"submit\"]");
    if (submit) submit.textContent = connection ? "Save changes" : "Add connection";
    if (connection) {
      root.querySelector("#connection-source-type").value = connection.sourceType;
      root.querySelector("#connection-target-type").value = connection.targetType;
      root.querySelector("#connection-label").value = connection.label || "Related to";
      root.querySelector("#connection-context").value = connection.context || "";
      root.querySelector("#connection-private-note").value = connection.privateNote || "";
    } else if (sourcePreset) {
      root.querySelector("#connection-source-type").value = sourcePreset.type;
    }
    populateConnectionOptions("connection-source-type", "connection-source-id", connection ? connection.sourceId : sourcePreset && sourcePreset.id);
    populateConnectionOptions("connection-target-type", "connection-target-id", connection && connection.targetId);
    const error = root.querySelector("#world-connection-error");
    if (error) error.hidden = true;
    dialog.showModal();
  }

  function saveConnection(event) {
    event.preventDefault();
    const dialog = root.querySelector("#world-connection-dialog");
    const sourceType = root.querySelector("#connection-source-type").value;
    const sourceId = root.querySelector("#connection-source-id").value;
    const targetType = root.querySelector("#connection-target-type").value;
    const targetId = root.querySelector("#connection-target-id").value;
    const label = root.querySelector("#connection-label").value;
    const context = root.querySelector("#connection-context").value.trim();
    const privateNote = root.querySelector("#connection-private-note").value.trim();
    const error = root.querySelector("#world-connection-error");
    if (!sourceId || !targetId) {
      error.textContent = "Choose both source and target records.";
      error.hidden = false;
      return;
    }
    if (sourceType === targetType && sourceId === targetId) {
      error.textContent = "A record cannot be connected to itself.";
      error.hidden = false;
      return;
    }
    const editingId = dialog.dataset.editingId || "";
    const now = new Date().toISOString();
    const duplicate = state.connections.some(function (connection) {
      if (connection.id === editingId) return false;
      return connection.sourceType === sourceType && connection.sourceId === sourceId &&
        connection.targetType === targetType && connection.targetId === targetId &&
        (connection.label || "Related to") === label;
    });
    if (duplicate) {
      error.textContent = "A matching connection already exists.";
      error.hidden = false;
      return;
    }
    let updated;
    if (editingId) {
      updated = state.connections.map(function (connection) {
        return connection.id === editingId
          ? {
            ...connection, sourceType: sourceType, sourceId: sourceId, targetType: targetType, targetId: targetId,
            label: label, context: context, privateNote: privateNote, updatedAt: now
          }
          : connection;
      });
    } else {
      updated = state.connections.concat({
        id: createId("world-connection"),
        sourceType: sourceType,
        sourceId: sourceId,
        targetType: targetType,
        targetId: targetId,
        label: label,
        context: context,
        privateNote: privateNote,
        createdAt: now,
        updatedAt: now
      });
    }
    if (!write(CONNECTIONS_KEY, updated)) {
      error.textContent = "Browser storage rejected the connection. Existing relationships were left unchanged.";
      error.hidden = false;
      return;
    }
    state.connections = updated;
    dialog.close();
    render();
  }

  function placeTypes() {
    return ["World", "Continent", "Region", "Country", "City", "Town", "Village", "District", "Building", "Room", "Natural location", "Other"];
  }

  function entryCategories() {
    return ["Factions and Organizations", "Artifacts and Objects", "Rules and Systems", "Species and Creatures", "Languages", "Beliefs and Religions", "Technologies", "Historical Concepts", "Glossary and Terminology", "Other"];
  }

  function canonicalEntryCategory(category) {
    const value = String(category || "").trim().toLocaleLowerCase();
    if (value === "faction" || value === "organization" || value === "organizations" || value.includes("faction")) return "Factions and Organizations";
    if (value === "artifact" || value === "object" || value.includes("artifact")) return "Artifacts and Objects";
    if (value === "system" || value === "rules" || value.includes("system")) return "Rules and Systems";
    if (value === "species" || value === "creature" || value.includes("species")) return "Species and Creatures";
    if (value === "language" || value === "languages") return "Languages";
    if (value === "belief" || value === "religion" || value.includes("belief")) return "Beliefs and Religions";
    if (value === "glossary" || value === "terminology") return "Glossary and Terminology";
    if (value === "technology" || value === "technologies") return "Technologies";
    if (value === "history" || value === "historical concepts") return "Historical Concepts";
    return category || "Other";
  }

  function uniqueValues(items, getter) {
    return Array.from(new Set(items.map(getter).filter(function (value) { return typeof value === "string" && value.trim(); }))).sort(function (a, b) { return a.localeCompare(b); });
  }

  function renderPlaces(content) {
    const query = state.query.trim().toLocaleLowerCase();
    const activePlaces = state.places.filter(function (place) { return !place.archivedAt; });
    const types = uniqueValues(activePlaces, function (place) { return place.kind || place.type || ""; });
    const tags = uniqueValues(activePlaces, function (place) { return labels(place.tags).join("|"); }).flatMap(function (value) { return value.split("|"); }).filter(Boolean);
    let places = activePlaces.filter(function (place) {
      const name = place.name || place.title || "";
      const haystack = [name, place.kind || place.type, place.description || place.summary || "", labels(place.tags).join(" ")].join(" ").toLocaleLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (state.placeType && (place.kind || place.type || "") !== state.placeType) return false;
      if (state.placeTag && !labels(place.tags).includes(state.placeTag)) return false;
      return true;
    });
    places = places.slice().sort(function (a, b) {
      if (state.sort === "name") return String(a.name || a.title || "").localeCompare(String(b.name || b.title || ""));
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
    state.shown = places;
    content.innerHTML =
      '<div class="worldbuilding-section-heading"><div><p class="story-library-eyebrow">Resource library</p><h2>Places</h2><p>Locations, settings, regions, buildings, and natural landmarks.</p></div></div>' +
      '<div class="worldbuilding-controls"><label><span class="visually-hidden">Search places</span><input id="worldbuilding-search" type="search" placeholder="Search places..." value="' + escapeHtml(state.query) + '"></label>' +
      '<label><span class="visually-hidden">Filter place type</span><select id="worldbuilding-place-type"><option value="">All place types</option>' + types.map(function (type) { return '<option value="' + escapeHtml(type) + '"' + (state.placeType === type ? " selected" : "") + '>' + escapeHtml(type) + '</option>'; }).join("") + '</select></label>' +
      '<label><span class="visually-hidden">Filter place tag</span><select id="worldbuilding-place-tag"><option value="">All tags</option>' + Array.from(new Set(tags)).sort().map(function (tag) { return '<option value="' + escapeHtml(tag) + '"' + (state.placeTag === tag ? " selected" : "") + '>' + escapeHtml(tag) + '</option>'; }).join("") + '</select></label>' +
      '<label><span class="visually-hidden">Sort places</span><select id="worldbuilding-sort"><option value="updated"' + (state.sort === "updated" ? " selected" : "") + '>Recently updated</option><option value="name"' + (state.sort === "name" ? " selected" : "") + '>Name A to Z</option></select></label></div>' +
      '<div class="worldbuilding-toolbar"><p aria-live="polite">' + places.length + (places.length === 1 ? " place" : " places") + '</p>' + (places.length ? '<button class="button button-secondary world-export-button" type="button" data-world-action="export-list">Export</button>' : '') + '<div class="worldbuilding-view-controls" role="group" aria-label="Place presentation">' +
      '<button type="button" data-world-view="grid" class="' + (state.view === "grid" ? "is-active" : "") + '" aria-pressed="' + (state.view === "grid") + '">Grid</button>' +
      '<button type="button" data-world-view="list" class="' + (state.view === "list" ? "is-active" : "") + '" aria-pressed="' + (state.view === "list") + '">List</button></div></div>' +
      (places.length ? '<div class="worldbuilding-card-grid' + (state.view === "list" ? " is-list" : "") + '">' + places.map(placeCard).join("") + '</div>' :
        renderEmpty("places"));
  }

  function placeCard(place) {
    const image = placeImage(place);
    const stories = state.stories.filter(function (story) { return Array.isArray(story.placeIds) && place.id && story.placeIds.includes(place.id); }).length;
    const characters = labels(place.characterIds).length;
    return '<article class="worldbuilding-card"><div class="worldbuilding-card-media">' + (image ? '<img src="' + escapeHtml(image) + '" alt="" data-world-image>' : '') +
      '<span class="worldbuilding-card-fallback" aria-hidden="true"' + (image ? ' hidden' : '') + '>⌖</span></div><div class="worldbuilding-card-body">' +
      '<p class="worldbuilding-card-meta">' + escapeHtml(place.kind || place.type || "Place") + '</p><h3>' + escapeHtml(place.name || place.title || "Unnamed place") + '</h3>' +
      '<p>' + escapeHtml(place.summary || place.description || "No description yet.") + '</p>' +
      '<p class="worldbuilding-card-count">' + stories + (stories === 1 ? " story" : " stories") + " · " + characters + (characters === 1 ? " character" : " characters") + '</p>' +
      (labels(place.tags).length ? '<div class="worldbuilding-tag-list">' + labels(place.tags).slice(0, 4).map(function (tag) { return '<span>' + escapeHtml(tag) + '</span>'; }).join("") + '</div>' : '') +
      '<a class="button button-quiet" href="' + escapeRoute("place", place.id) + '">Open place</a></div></article>';
  }

  function renderEntries(content) {
    const query = state.query.trim().toLocaleLowerCase();
    const activeEntries = state.entries.filter(function (entry) { return !entry.archivedAt; });
    const categories = uniqueValues(activeEntries, function (entry) { return entry.category || entry.type || ""; });
    const tags = uniqueValues(activeEntries, function (entry) { return labels(entry.tags).join("|"); }).flatMap(function (value) { return value.split("|"); }).filter(Boolean);
    let entries = activeEntries.filter(function (entry) {
      const haystack = [entry.name || entry.title, entry.category || entry.type, entry.description || entry.summary || "", labels(entry.tags).join(" ")].join(" ").toLocaleLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (state.entryCategory && (entry.category || entry.type || "") !== state.entryCategory) return false;
      if (state.entryTag && !labels(entry.tags).includes(state.entryTag)) return false;
      return true;
    });
    entries = entries.slice().sort(function (a, b) {
      if (state.sort === "name") return String(a.name || a.title || "").localeCompare(String(b.name || b.title || ""));
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
    state.shown = entries;
    content.innerHTML =
      '<div class="worldbuilding-section-heading"><div><p class="story-library-eyebrow">Resource library</p><h2>World Entries</h2><p>Factions, artifacts, systems, languages, beliefs, and other lore.</p></div></div>' +
      '<div class="worldbuilding-controls"><label><span class="visually-hidden">Search world entries</span><input id="worldbuilding-search" type="search" placeholder="Search world entries..." value="' + escapeHtml(state.query) + '"></label>' +
      '<label><span class="visually-hidden">Filter world entry category</span><select id="worldbuilding-entry-category"><option value="">All categories</option>' + categories.map(function (category) { return '<option value="' + escapeHtml(category) + '"' + (state.entryCategory === category ? " selected" : "") + '>' + escapeHtml(category) + '</option>'; }).join("") + '</select></label>' +
      '<label><span class="visually-hidden">Filter world entry tag</span><select id="worldbuilding-entry-tag"><option value="">All tags</option>' + Array.from(new Set(tags)).sort().map(function (tag) { return '<option value="' + escapeHtml(tag) + '"' + (state.entryTag === tag ? " selected" : "") + '>' + escapeHtml(tag) + '</option>'; }).join("") + '</select></label>' +
      '<label><span class="visually-hidden">Sort world entries</span><select id="worldbuilding-sort"><option value="updated"' + (state.sort === "updated" ? " selected" : "") + '>Recently updated</option><option value="name"' + (state.sort === "name" ? " selected" : "") + '>Name A to Z</option></select></label></div>' +
      '<div class="worldbuilding-toolbar"><p aria-live="polite">' + entries.length + (entries.length === 1 ? " world entry" : " world entries") + '</p>' + (entries.length ? '<button class="button button-secondary world-export-button" type="button" data-world-action="export-list">Export</button>' : '') + '<div class="worldbuilding-view-controls" role="group" aria-label="World entry presentation">' +
      '<button type="button" data-world-view="grid" class="' + (state.view === "grid" ? "is-active" : "") + '" aria-pressed="' + (state.view === "grid") + '">Grid</button>' +
      '<button type="button" data-world-view="list" class="' + (state.view === "list" ? "is-active" : "") + '" aria-pressed="' + (state.view === "list") + '">List</button></div></div>' +
      (entries.length ? '<div class="worldbuilding-card-grid' + (state.view === "list" ? " is-list" : "") + '">' + entries.map(entryCard).join("") + '</div>' : renderEmpty("entries"));
  }

  function entryCard(entry) {
    return '<article class="worldbuilding-card worldbuilding-entry-card"><div class="worldbuilding-card-body"><p class="worldbuilding-card-meta">' + escapeHtml(canonicalEntryCategory(entry.category || entry.type || "World Entry")) +
      '</p><h3>' + escapeHtml(entry.name || entry.title || "Unnamed entry") + '</h3><p>' + escapeHtml(entry.summary || entry.description || "No description yet.") + '</p>' +
      (labels(entry.tags).length ? '<div class="worldbuilding-tag-list">' + labels(entry.tags).slice(0, 4).map(function (tag) { return '<span>' + escapeHtml(tag) + '</span>'; }).join("") + '</div>' : '') +
      '<a class="button button-quiet" href="' + escapeRoute("entry", entry.id) + '">Open entry</a></div></article>';
  }

  function renderEmpty(kind) {
    const hasAny = kind === "places"
      ? state.places.some(function (place) { return !place.archivedAt; })
      : state.entries.some(function (entry) { return !entry.archivedAt; });
    if (hasAny) return '<section class="worldbuilding-empty"><h3>No resources match these filters</h3><p>Clear or change the search and filters to see more results.</p><button class="button button-secondary" type="button" data-world-action="clear-filters">Clear filters</button></section>';
    return kind === "places"
      ? '<section class="worldbuilding-empty"><h3>No places created yet</h3><p>Add your first location, setting, building, or landmark.</p><button class="button button-primary" type="button" data-world-action="create-place">Create place</button></section>'
      : '<section class="worldbuilding-empty"><h3>No world entries yet</h3><p>Create lore for factions, artifacts, beliefs, technologies, or custom concepts.</p><button class="button button-primary" type="button" data-world-action="create-entry">Create world entry</button></section>';
  }

  function renderEditor() {
    const isPlace = state.editorKind === "place";
    const record = (isPlace ? state.places : state.entries).find(function (item) { return item.id === state.editingId; });
    if (!record) {
      root.innerHTML = '<section class="worldbuilding-empty"><h1 id="worldbuilding-title">' + (isPlace ? "Place unavailable" : "World entry unavailable") + '</h1>' +
        '<p>This resource may have been removed or its saved identifier is unavailable. No data was changed.</p><a class="button button-secondary" href="#project-worldbuilding/' + (isPlace ? "places" : "entries") + '">Return to library</a></section>';
      return;
    }
    if (isPlace) {
      if (state.placeMode === "preview") {
        renderPlacePreview(record);
      } else if (state.placeMode === "edit") {
        renderPlaceEditor(record);
      } else {
        renderPlaceDetail(record);
      }
      return;
    }
    if (state.entryMode === "preview") {
      renderEntryPreview(record);
      return;
    }
    if (state.entryMode === "edit") {
      renderEntryEditor(record);
      return;
    }
    const image = isPlace ? placeImage(record) : "";
    const storyLinks = isPlace
      ? state.stories.filter(function (story) { return Array.isArray(story.placeIds) && story.placeIds.includes(record.id); })
      : [];
    const characterLinks = isPlace
      ? state.characters.filter(function (character) { return labels(record.characterIds).includes(character.id); })
      : [];
    root.innerHTML =
      '<div class="worldbuilding-detail-topline"><a href="#project-worldbuilding/' + (isPlace ? "places" : "entries") + '">← ' + (isPlace ? "Places" : "World Entries") + '</a></div>' +
      '<article class="worldbuilding-detail">' +
      (isPlace || image ? '<div class="worldbuilding-detail-media">' + (image ? '<img src="' + escapeHtml(image) + '" alt="" data-world-image>' : '') + '<span aria-hidden="true">⌖</span></div>' : '') +
      '<div class="worldbuilding-detail-body"><p class="worldbuilding-card-meta">' + escapeHtml(isPlace ? (record.kind || record.type || "Place") : (record.category || record.type || "World Entry")) + '</p>' +
      '<h1 id="worldbuilding-title" tabindex="-1">' + escapeHtml(record.name || record.title || "Unnamed resource") + '</h1>' +
      '<p class="worldbuilding-detail-description">' + escapeHtml(record.summary || record.description || "No description yet.") + '</p>' +
      (record.description && record.summary && record.description !== record.summary ? '<p>' + escapeHtml(record.description) + '</p>' : '') +
      (labels(record.tags).length ? '<div class="worldbuilding-tag-list">' + labels(record.tags).map(function (tag) { return '<span>' + escapeHtml(tag) + '</span>'; }).join("") + '</div>' : '') +
      (isPlace ? '<div class="worldbuilding-detail-links"><h2>Connections</h2><p><strong>Stories:</strong> ' + (storyLinks.length ? storyLinks.map(function (story) { return escapeHtml(story.title || "Untitled story"); }).join(", ") : "None recorded") + '</p><p><strong>Characters:</strong> ' + (characterLinks.length ? characterLinks.map(function (character) { return escapeHtml(character.name || "Unnamed character"); }).join(", ") : "None recorded") + '</p></div>' : '') +
      '<div class="worldbuilding-detail-actions">' +
      '<button class="button button-quiet" type="button" data-world-action="export-one">Export</button>' +
      '<button class="button button-quiet" type="button" data-duplicate-id="' + escapeHtml(record.id) + '">Duplicate</button>' +
      (isPlace
        ? '<button class="button button-primary" type="button" data-world-action="edit-resource" data-resource-id="' + escapeHtml(record.id) + '">Edit</button>'
        : '<button class="button button-primary" type="button" data-world-action="entry-edit" data-entry-id="' + escapeHtml(record.id) + '">Edit entry</button>' +
        '<button class="button button-secondary" type="button" data-world-action="entry-preview" data-entry-id="' + escapeHtml(record.id) + '">Preview</button>' +
        '<button class="button button-secondary" type="button" data-world-action="entry-archive" data-entry-id="' + escapeHtml(record.id) + '">Archive</button>') +
      '</div>' +
      '</div></article>' +
      renderResourceConnections(isPlace ? "place" : "entry", record.id) +
      '<dialog class="worldbuilding-dialog" id="worldbuilding-create-dialog"><form id="worldbuilding-create-form">' +
      '<div class="worldbuilding-dialog-heading"><p class="story-library-eyebrow" id="worldbuilding-create-eyebrow">World resource</p><h2 id="worldbuilding-create-title">Edit resource</h2></div>' +
      '<div id="worldbuilding-create-fields"></div><p class="worldbuilding-form-error" id="worldbuilding-create-error" role="alert" hidden></p>' +
      '<div class="worldbuilding-dialog-actions"><button class="button button-secondary" type="button" data-world-action="close-create">Cancel</button><button class="button button-primary" type="submit">Save changes</button></div>' +
      '</form></dialog>';
  }

  function placeImageMarkup(record) {
    const image = placeImage(record);
    return '<div class="place-editor-image">' + (image
      ? '<img src="' + escapeHtml(image) + '" alt="" data-world-image>'
      : '<span class="place-editor-image-fallback" aria-hidden="true">⌖</span>') +
      '</div>';
  }

  function placeField(id, label, value, options) {
    const settings = options || {};
    return '<label class="place-field' + (settings.wide ? " place-field-wide" : "") + '">' +
      '<span>' + escapeHtml(label) + (settings.optional ? ' <small>Optional</small>' : "") + '</span>' +
      '<textarea id="' + id + '" name="' + id + '" rows="' + (settings.rows || 4) + '" maxlength="' + (settings.maxLength || 8000) + '">' +
      escapeHtml(value || "") + '</textarea></label>';
  }

  function placeTextField(id, label, value, options) {
    const settings = options || {};
    return '<label class="place-field' + (settings.wide ? " place-field-wide" : "") + '">' +
      '<span>' + escapeHtml(label) + (settings.optional ? ' <small>Optional</small>' : "") + '</span>' +
      '<input id="' + id + '" name="' + id + '" type="text" maxlength="' + (settings.maxLength || 160) +
      '" value="' + escapeHtml(value || "") + '"' + (settings.required ? " required" : "") + '></label>';
  }

  function placePanel(section, title, introduction, fields) {
    return '<section class="place-editor-panel" data-place-panel="' + section + '"' +
      (state.placeSection === section ? "" : ' hidden') + '>' +
      '<div class="place-editor-panel-heading"><h2>' + escapeHtml(title) + '</h2><p>' + escapeHtml(introduction) + '</p></div>' +
      '<div class="place-field-grid">' + fields + '</div></section>';
  }

  function renderPlaceDetail(record) {
    root.innerHTML =
      '<div class="place-detail-topline"><a href="#project-worldbuilding/places">← Places</a></div>' +
      '<article class="place-detail">' + placeImageMarkup(record) +
      '<div class="place-detail-body"><p class="worldbuilding-card-meta">' + escapeHtml(record.kind || record.type || "Place") + '</p>' +
      '<h1 id="worldbuilding-title" tabindex="-1">' + escapeHtml(record.name || record.title || "Unnamed place") + '</h1>' +
      '<p class="place-detail-summary">' + escapeHtml(record.summary || "No summary yet.") + '</p>' +
      '<p>' + escapeHtml(record.description || "No description yet.") + '</p>' +
      (labels(record.tags).length ? '<div class="worldbuilding-tag-list">' + labels(record.tags).map(function (tag) { return '<span>' + escapeHtml(tag) + '</span>'; }).join("") + '</div>' : '') +
      '<div class="place-detail-actions"><button class="button button-secondary" type="button" data-world-action="export-one">Export</button><button class="button button-primary" type="button" data-world-action="place-edit" data-place-id="' + escapeHtml(record.id) + '">Edit place</button>' +
      '<button class="button button-secondary" type="button" data-world-action="place-preview" data-place-id="' + escapeHtml(record.id) + '">Preview</button>' +
      '<button class="button button-secondary" type="button" data-world-action="place-archive" data-place-id="' + escapeHtml(record.id) + '">Archive</button><button class="button button-secondary" type="button" data-duplicate-id="' + escapeHtml(record.id) + '">Duplicate</button></div>' +
      '</div></article>' + renderResourceConnections("place", record.id);
  }

  function renderPlaceEditor(record) {
    const sections = [
      ["overview", "Overview"], ["atmosphere", "Description and Atmosphere"],
      ["geography", "Geography and Structure"], ["history", "History and Lore"],
      ["secrets", "Secrets and Special Details"], ["story", "Story Context"], ["connections", "Connections"]
    ];
    const characterIds = labels(record.characterIds);
    const storyIds = labels(record.placeStoryIds).length
      ? labels(record.placeStoryIds)
      : state.stories.filter(function (story) { return Array.isArray(story.placeIds) && story.placeIds.includes(record.id); }).map(function (story) { return story.id; });
    root.innerHTML =
      '<form class="place-editor" id="place-editor-form">' +
      '<header class="place-editor-header"><div><a class="place-editor-back" href="#project-worldbuilding/places" data-world-action="place-back">← Places</a>' +
      '<p class="story-library-eyebrow">Place Profile</p><h1 id="place-editor-title" tabindex="-1">' + escapeHtml(record.name || "Unnamed place") + '</h1>' +
      '<p class="place-save-status" id="place-save-status"><span aria-hidden="true"></span>Saved place</p></div>' +
      '<div class="place-editor-actions"><button class="button button-secondary" type="button" data-world-action="place-preview" data-place-id="' + escapeHtml(record.id) + '">Preview</button>' +
      '<button class="button button-primary" type="submit" id="place-save-button">Save place</button></div></header>' +
      '<div class="place-editor-layout"><aside class="place-editor-sidebar"><nav aria-label="Place profile sections">' +
      sections.map(function (section) { return '<button type="button" data-place-section="' + section[0] + '" class="' + (state.placeSection === section[0] ? "is-active" : "") + '" aria-current="' + (state.placeSection === section[0] ? "page" : "false") + '">' + section[1] + '</button>'; }).join("") +
      '</nav><label class="place-mobile-section"><span>Place section</span><select id="place-mobile-section">' +
      sections.map(function (section) { return '<option value="' + section[0] + '"' + (state.placeSection === section[0] ? " selected" : "") + '>' + section[1] + '</option>'; }).join("") +
      '</select></label></aside><div class="place-editor-panels">' +
      placePanel("overview", "Overview", "The essential identity of this location.",
        placeTextField("place-name", "Place name", record.name || record.title, { required: true, wide: true, maxLength: 160 }) +
        '<label class="place-field"><span>Place type <small>Optional</small></span><select id="place-kind"><option value="">Choose a type</option>' +
        placeTypes().concat(record.kind || record.type ? [record.kind || record.type] : []).filter(function (value, index, values) { return values.indexOf(value) === index; }).map(function (type) {
          return '<option value="' + escapeHtml(type) + '"' + ((record.kind || record.type || "") === type ? " selected" : "") + '>' + escapeHtml(type) + '</option>';
        }).join("") + '</select></label>' +
        placeTextField("place-summary", "One-line summary", record.summary, { wide: true, maxLength: 240, optional: true }) +
        placeField("place-description", "Main description", record.description, { wide: true, rows: 7, maxLength: 12000, optional: true }) +
        '<label class="place-field place-field-wide"><span>Primary image URL <small>Optional</small></span><input id="place-image" type="text" value="' + escapeHtml(placeImage(record)) + '" placeholder="https://..."></label>' +
        placeTextField("place-tags", "Tags", labels(record.tags).join(", "), { wide: true, maxLength: 300, optional: true }) +
        placeField("place-location-context", "Location context", record.locationContext, { wide: true, rows: 3, maxLength: 2000, optional: true })) +
      placePanel("atmosphere", "Description and Atmosphere", "Capture what the location looks, sounds, smells, and feels like.",
        placeField("place-visual", "Visual appearance", record.visualAppearance, { optional: true }) +
        placeField("place-sounds", "Sounds", record.sounds, { optional: true }) +
        placeField("place-smells", "Smells", record.smells, { optional: true }) +
        placeField("place-environment", "Environmental conditions", record.environmentalConditions, { optional: true }) +
        placeField("place-mood", "General mood", record.mood, { optional: true }) +
        placeField("place-atmosphere", "Overall atmosphere", record.atmosphere, { wide: true, rows: 6, optional: true })) +
      placePanel("geography", "Geography and Structure", "Physical, environmental, and architectural details.",
        placeField("place-terrain", "Terrain", record.terrain, { optional: true }) +
        placeField("place-climate", "Climate", record.climate, { optional: true }) +
        placeField("place-weather", "Weather patterns", record.weatherPatterns, { optional: true }) +
        placeField("place-natural-features", "Natural features", record.naturalFeatures, { optional: true }) +
        placeField("place-landmarks", "Landmarks", record.landmarks, { optional: true }) +
        placeField("place-water", "Water sources", record.waterSources, { optional: true }) +
        placeField("place-resources", "Natural resources", record.naturalResources, { optional: true }) +
        placeField("place-architecture", "Architectural characteristics", record.architecture, { optional: true }) +
        placeField("place-structures", "Important structures", record.importantStructures, { optional: true }) +
        placeField("place-routes", "Routes and access notes", record.routes, { wide: true, optional: true })) +
      placePanel("history", "History and Lore", "Founding, former uses, changes, and historical significance.",
        placeField("place-origin", "Origin or founding", record.origin, { optional: true }) +
        placeField("place-former-uses", "Previous uses", record.previousUses, { optional: true }) +
        placeField("place-historical-events", "Important historical events", record.historicalEvents, { wide: true, optional: true }) +
        placeField("place-former-names", "Former names", record.formerNames, { optional: true }) +
        placeField("place-changes", "Important changes", record.importantChanges, { optional: true }) +
        placeField("place-historical-significance", "Historical significance", record.historicalSignificance, { wide: true, optional: true }) +
        placeField("place-current-state", "Current state", record.currentState, { wide: true, optional: true })) +
      placePanel("secrets", "Secrets and Special Details", "Private location information. This section is excluded from normal previews and exports.",
        placeField("place-hidden-areas", "Hidden areas", record.hiddenAreas, { optional: true }) +
        placeField("place-secret-passages", "Secret passages", record.secretPassages, { optional: true }) +
        placeField("place-unusual-properties", "Unusual properties", record.unusualProperties, { optional: true }) +
        placeField("place-local-rules", "Local rules", record.localRules, { optional: true }) +
        placeField("place-restrictions", "Important restrictions", record.restrictions, { optional: true }) +
        placeField("place-phenomena", "Unexplained phenomena", record.phenomena, { wide: true, optional: true }) +
        placeField("place-secret-notes", "Unpublished story details and author notes", record.secretNotes, { wide: true, rows: 8, optional: true })) +
      placePanel("story", "Story Context", "Narrative significance and relevant author notes.",
        placeField("place-narrative-significance", "Narrative significance", record.narrativeSignificance, { wide: true, optional: true }) +
        placeField("place-important-events", "Important story events", record.importantStoryEvents, { wide: true, optional: true }) +
        placeField("place-purpose", "Purpose within the story", record.storyPurpose, { optional: true }) +
        placeField("place-plot-details", "Relevant plot details", record.plotDetails, { optional: true }) +
        placeField("place-author-notes", "Additional author notes", record.authorNotes, { wide: true, rows: 6, optional: true })) +
      placePanel("connections", "Connections", "Reference existing characters and stories without duplicating records.",
        renderPlaceCharacterConnections(characterIds) +
        renderPlaceStoryConnections(storyIds) +
        renderResourceConnections("place", record.id) +
        '<p class="place-form-error" id="place-form-error" role="alert" hidden></p>') +
      '</div></div></form>';
    state.placeBaseline = placeEditorSnapshot(record);
    state.placeDirty = false;
  }

  function renderPlaceCharacterConnections(selectedIds) {
    const selected = new Set(selectedIds);
    return '<fieldset class="place-connection-fieldset"><legend>Characters</legend>' +
      (state.characters.length ? '<div class="place-connection-list">' + state.characters.filter(function (character) { return !character.archivedAt; }).map(function (character) {
        return '<label><input type="checkbox" name="place-character" value="' + escapeHtml(character.id) + '"' + (selected.has(character.id) ? " checked" : "") + '> ' +
          '<span>' + escapeHtml(character.name || "Unnamed character") + '<small>' + escapeHtml(character.role || "No role set") + '</small></span></label>';
      }).join("") + '</div>' : '<p class="worldbuilding-empty">No characters are available in this project.</p>') + '</fieldset>';
  }

  function renderPlaceStoryConnections(selectedIds) {
    const selected = new Set(selectedIds);
    return '<fieldset class="place-connection-fieldset"><legend>Stories</legend>' +
      (state.stories.length ? '<div class="place-connection-list">' + state.stories.map(function (story) {
        return '<label><input type="checkbox" name="place-story" value="' + escapeHtml(story.id) + '"' + (selected.has(story.id) ? " checked" : "") + '> ' +
          '<span>' + escapeHtml(story.title || story.name || "Untitled story") + '<small>' + escapeHtml(story.progress || story.status || "Story") + '</small></span></label>';
      }).join("") + '</div>' : '<p class="worldbuilding-empty">No stories are available in this project.</p>') + '</fieldset>';
  }

  function placeEditorSnapshot(record) {
    if (!record) return "";
    return JSON.stringify(record);
  }

  function renderPlacePreview(record) {
    const characters = state.characters.filter(function (character) {
      return labels(record.characterIds).includes(character.id) && !character.archivedAt;
    });
    const stories = state.stories.filter(function (story) {
      return Array.isArray(story.placeIds) && story.placeIds.includes(record.id);
    });
    root.innerHTML =
      '<div class="place-preview-topline"><a href="#project-worldbuilding/places">← Places</a>' +
      '<button class="button button-secondary" type="button" data-world-action="place-edit" data-place-id="' + escapeHtml(record.id) + '">Return to editing</button></div>' +
      '<article class="place-preview">' + placeImageMarkup(record) +
      '<div class="place-preview-body"><p class="worldbuilding-card-meta">' + escapeHtml(record.kind || record.type || "Place") + '</p>' +
      '<h1 id="worldbuilding-title">' + escapeHtml(record.name || record.title || "Unnamed place") + '</h1>' +
      '<p class="place-preview-summary">' + escapeHtml(record.summary || "No summary yet.") + '</p>' +
      '<section><h2>Description</h2><p>' + escapeHtml(record.description || "No description yet.") + '</p></section>' +
      '<section><h2>Atmosphere</h2><p>' + escapeHtml(record.atmosphere || record.mood || "No atmosphere has been recorded.") + '</p></section>' +
      '<section><h2>Geography and Structure</h2><p>' + escapeHtml([record.terrain, record.climate, record.naturalFeatures, record.architecture, record.importantStructures].filter(Boolean).join(" · ") || "No geography details recorded.") + '</p></section>' +
      '<section><h2>History and Lore</h2><p>' + escapeHtml(record.historicalSignificance || record.history || record.currentState || "No history recorded.") + '</p></section>' +
      '<section><h2>Characters</h2>' + (characters.length ? '<ul>' + characters.map(function (character) {
        return '<li><button type="button" data-world-action="open-character" data-character-id="' + escapeHtml(character.id) + '">' +
          escapeHtml(character.name || "Unnamed character") + (character.role ? " · " + escapeHtml(character.role) : "") + '</button></li>';
      }).join("") + '</ul>' : '<p>No character connections recorded.</p>') + '</section>' +
      '<section><h2>Stories</h2>' + (stories.length ? '<ul>' + stories.map(function (story) {
        return '<li>' + escapeHtml(story.title || story.name || "Untitled story") + '</li>';
      }).join("") + '</ul>' : '<p>No story connections recorded.</p>') + '</section>' +
      '<p class="place-preview-private">Private secrets and author notes are not shown in this preview.</p>' +
      '</div></article>';
  }

  function entryTextField(id, label, value, options) {
    const settings = options || {};
    return '<label class="entry-field' + (settings.wide ? " entry-field-wide" : "") + '">' +
      '<span>' + escapeHtml(label) + (settings.optional ? ' <small>Optional</small>' : "") + '</span>' +
      (settings.textarea
        ? '<textarea id="' + id + '" rows="' + (settings.rows || 4) + '" maxlength="' + (settings.maxLength || 12000) + '">' + escapeHtml(value || "") + '</textarea>'
        : '<input id="' + id + '" type="text" maxlength="' + (settings.maxLength || 160) + '" value="' + escapeHtml(value || "") + '"' + (settings.required ? " required" : "") + '>') +
      '</label>';
  }

  function entryPanel(section, title, introduction, fields) {
    return '<section class="entry-editor-panel" data-entry-panel="' + section + '"' +
      (state.entrySection === section ? "" : ' hidden') + '>' +
      '<div class="entry-editor-panel-heading"><h2>' + escapeHtml(title) + '</h2><p>' + escapeHtml(introduction) + '</p></div>' +
      '<div class="entry-field-grid">' + fields + '</div></section>';
  }

  function entryCategoryFields(record) {
    const category = canonicalEntryCategory(record.category || record.type);
    const fields = record.categoryFields && typeof record.categoryFields === "object" ? record.categoryFields : {};
    const f = function (id, label, value, options) { return entryTextField(id, label, value, Object.assign({ optional: true, wide: true, textarea: true }, options || {})); };
    if (category === "Factions and Organizations") {
      return f("entry-organization-type", "Organization type", fields.organizationType) +
        f("entry-purpose", "Purpose", fields.purpose) +
        f("entry-goals-values", "Goals and values", fields.goalsValues) +
        f("entry-leadership", "Leadership structure", fields.leadership) +
        f("entry-internal", "Internal organization", fields.internalOrganization) +
        f("entry-membership", "Membership", fields.membership) +
        f("entry-reputation", "Public reputation", fields.publicReputation) +
        f("entry-traditions", "Important traditions", fields.traditions) +
        f("entry-cultural-influence", "Cultural influence", fields.culturalInfluence);
    }
    if (category === "Artifacts and Objects") {
      return f("entry-object-type", "Object type", fields.objectType) +
        f("entry-origin", "Origin", fields.origin) +
        f("entry-originator", "Creator or originator", fields.originator) +
        f("entry-appearance", "Physical appearance", fields.appearance) +
        f("entry-materials", "Materials or composition", fields.materials) +
        f("entry-function", "Purpose or function", fields.function) +
        f("entry-significance", "Cultural or historical significance", fields.significance) +
        f("entry-characteristics", "Known characteristics", fields.characteristics) +
        f("entry-limitations", "Limitations or restrictions", fields.limitations) +
        f("entry-whereabouts", "Current whereabouts", fields.whereabouts);
    }
    if (category === "Rules and Systems") {
      return f("entry-system-category", "System category", fields.systemCategory) +
        f("entry-system-purpose", "Purpose", fields.purpose) +
        f("entry-principles", "Core principles", fields.principles) +
        f("entry-rules", "Rules and limitations", fields.rules) +
        f("entry-exceptions", "Exceptions", fields.exceptions) +
        f("entry-conditions", "Conditions", fields.conditions) +
        f("entry-consequences", "Consequences", fields.consequences) +
        f("entry-interactions", "Interactions with other systems", fields.interactions) +
        f("entry-development", "History or development", fields.development);
    }
    if (category === "Species and Creatures") {
      return f("entry-classification", "Classification", fields.classification) +
        f("entry-characteristics", "Physical characteristics", fields.characteristics) +
        f("entry-habitat", "Habitat", fields.habitat) +
        f("entry-behavior", "Behavior", fields.behavior) +
        f("entry-communication", "Communication", fields.communication) +
        f("entry-social", "Social structure", fields.socialStructure) +
        f("entry-life-cycle", "Life cycle", fields.lifeCycle) +
        f("entry-diet", "Diet or environmental needs", fields.diet) +
        f("entry-abilities", "Abilities and limitations", fields.abilities) +
        f("entry-cultural", "Cultural information", fields.cultural) +
        f("entry-ecological", "Ecological role", fields.ecologicalRole);
    }
    if (category === "Languages") {
      return f("entry-alternative-names", "Alternative names", fields.alternativeNames) +
        f("entry-family", "Language family", fields.languageFamily) +
        f("entry-regions", "Regions or communities", fields.regions) +
        f("entry-writing", "Writing system", fields.writingSystem) +
        f("entry-pronunciation", "Pronunciation notes", fields.pronunciation) +
        f("entry-grammar", "Grammar or structure", fields.grammar) +
        f("entry-vocabulary", "Vocabulary", fields.vocabulary) +
        f("entry-expressions", "Common expressions", fields.expressions) +
        f("entry-sample", "Sample phrases", fields.samplePhrases) +
        f("entry-language-history", "Historical development", fields.history);
    }
    if (category === "Beliefs and Religions") {
      return f("entry-belief-category", "Category", fields.category) +
        f("entry-beliefs", "Central beliefs", fields.centralBeliefs) +
        f("entry-origins", "Origins", fields.origins) +
        f("entry-traditions", "Important traditions", fields.traditions) +
        f("entry-practices", "Practices", fields.practices) +
        f("entry-symbols", "Symbols", fields.symbols) +
        f("entry-figures", "Important figures or institutions", fields.figures) +
        f("entry-festivals", "Festivals or observances", fields.festivals) +
        f("entry-social-influence", "Social influence", fields.socialInfluence) +
        f("entry-regional-differences", "Regional differences", fields.regionalDifferences);
    }
    if (category === "Glossary and Terminology") {
      return f("entry-term-category", "Term category", fields.termCategory) +
        f("entry-pronunciation", "Pronunciation", fields.pronunciation) +
        f("entry-alternative-names", "Alternative spellings or names", fields.alternativeNames) +
        f("entry-definition", "Definition", fields.definition) +
        f("entry-context", "Context of usage", fields.context) +
        f("entry-etymology", "Origin or etymology", fields.etymology) +
        f("entry-related", "Related terminology", fields.related) +
        f("entry-example", "Example usage", fields.example);
    }
    return f("entry-custom-details", "Custom details", fields.customDetails);
  }

  function renderEntryEditor(record) {
    const sections = [
      ["overview", "Overview"], ["lore", "Description and Lore"], ["category", "Category Details"],
      ["history", "History and Origins"], ["rules", "Rules and Characteristics"],
      ["notes", "Additional Notes"]
    ];
    const category = canonicalEntryCategory(record.category || record.type);
    root.innerHTML =
      '<form class="entry-editor" id="entry-editor-form">' +
      '<header class="entry-editor-header"><div><a class="entry-editor-back" href="#project-worldbuilding/entries">← World Entries</a>' +
      '<p class="story-library-eyebrow">World Entry</p><h1 id="entry-editor-title" tabindex="-1">' + escapeHtml(record.name || "Unnamed entry") + '</h1>' +
      '<p class="entry-save-status" id="entry-save-status">Saved entry</p></div>' +
      '<div class="entry-editor-actions"><button class="button button-secondary" type="button" data-world-action="entry-preview" data-entry-id="' + escapeHtml(record.id) + '">Preview</button>' +
      '<button class="button button-primary" type="submit" id="entry-save-button">Save entry</button></div></header>' +
      '<div class="entry-editor-layout"><aside class="entry-editor-sidebar"><nav aria-label="World Entry sections">' +
      sections.map(function (section) { return '<button type="button" data-entry-section="' + section[0] + '" class="' + (state.entrySection === section[0] ? "is-active" : "") + '">' + section[1] + '</button>'; }).join("") +
      '</nav><label class="entry-mobile-section"><span>Entry section</span><select id="entry-mobile-section">' +
      sections.map(function (section) { return '<option value="' + section[0] + '"' + (state.entrySection === section[0] ? " selected" : "") + '>' + section[1] + '</option>'; }).join("") +
      '</select></label></aside><div class="entry-editor-panels">' +
      entryPanel("overview", "Overview", "Identity and basic information.",
        entryTextField("entry-name", "Entry name", record.name || record.title, { required: true, wide: true }) +
        '<label class="entry-field"><span>Category</span><select id="entry-category" required>' +
        entryCategories().concat(category ? [category] : []).filter(function (value, index, values) { return values.indexOf(value) === index; }).map(function (value) {
          return '<option value="' + escapeHtml(value) + '"' + (category === value ? " selected" : "") + '>' + escapeHtml(value) + '</option>';
        }).join("") + '</select></label>' +
        entryTextField("entry-custom-category", "Custom category label", record.customCategory, { optional: true }) +
        entryTextField("entry-summary", "One-line summary", record.summary, { wide: true, maxLength: 240, optional: true }) +
        entryTextField("entry-description", "Main description", record.description, { wide: true, textarea: true, rows: 7, optional: true }) +
        '<label class="entry-field entry-field-wide"><span>Reference image URL <small>Optional</small></span><input id="entry-image" type="text" value="' + escapeHtml(entryImage(record)) + '" placeholder="https://..."></label>' +
        entryTextField("entry-tags", "Tags", labels(record.tags).join(", "), { wide: true, optional: true })) +
      entryPanel("lore", "Description and Lore", "Detailed world information and contextual explanations.",
        entryTextField("entry-detailed-lore", "Detailed lore", record.detailedLore || record.lore, { wide: true, textarea: true, rows: 10, optional: true }) +
        entryTextField("entry-origins", "Origins and background", record.origins, { wide: true, textarea: true, optional: true }) +
        entryTextField("entry-history", "Important historical details", record.importantHistory, { wide: true, textarea: true, optional: true })) +
      entryPanel("category", "Category Details", "Fields adapted to the selected category.",
        entryCategoryFields(record)) +
      entryPanel("history", "History and Origins", "Founding, development, and historical context.",
        entryTextField("entry-founder", "Founders or originators", record.founders, { optional: true }) +
        entryTextField("entry-founding-date", "Founding or origin date", record.foundingDate, { optional: true }) +
        entryTextField("entry-historical-context", "Historical context", record.historicalContext, { wide: true, textarea: true, optional: true }) +
        entryTextField("entry-changes", "Important changes", record.importantChanges, { wide: true, textarea: true, optional: true })) +
      entryPanel("rules", "Rules and Characteristics", "Behavior, limitations, traditions, or category-specific characteristics.",
        entryTextField("entry-core-characteristics", "Core characteristics", record.coreCharacteristics, { wide: true, textarea: true, optional: true }) +
        entryTextField("entry-rules", "Rules or limitations", record.rulesOrLimitations, { wide: true, textarea: true, optional: true }) +
        entryTextField("entry-exceptions", "Exceptions", record.exceptions, { wide: true, textarea: true, optional: true }) +
        entryTextField("entry-behavior", "Behavior or practices", record.behaviorOrPractices, { wide: true, textarea: true, optional: true })) +
      entryPanel("notes", "Additional Notes", "Private Creator Notes are excluded from ordinary previews.",
        entryTextField("entry-creator-notes", "Creator Notes", record.creatorNotes, { wide: true, textarea: true, rows: 10, optional: true }) +
        entryTextField("entry-research-notes", "Research reminders", record.researchNotes, { wide: true, textarea: true, optional: true }) +
        renderResourceConnections("entry", record.id) +
        '<p class="entry-form-error" id="entry-form-error" role="alert" hidden></p>') +
      '</div></div></form>';
    state.entryBaseline = JSON.stringify(record);
    state.entryDirty = false;
  }

  function entryImage(record) {
    const image = ["cover", "coverSource", "image", "portrait", "referenceImage"].map(function (key) {
      return safeImageSource(record && record[key]);
    }).find(Boolean);
    return image || "";
  }

  async function saveEntryEditor(event) {
    event.preventDefault();
    const form = event.target;
    if (!form.reportValidity()) return;
    const record = state.entries.find(function (item) { return item.id === state.editingId; });
    if (!record) return;
    const get = function (id) { const element = root.querySelector("#" + id); return element ? element.value.trim() : ""; };
    const name = get("entry-name");
    const category = get("entry-category");
    if (!name) { showEntryError("Enter an entry name."); return; }
    if (!category) { showEntryError("Choose a category."); return; }
    const rawImage = get("entry-image");
    const image = /^www\./i.test(rawImage) ? "https://" + rawImage : rawImage;
    if (image && image !== entryImage(record)) {
      if (/^data:/i.test(image) && !window.FictionTaleUploads?.has(image)) {
        showEntryError("Data image links (starting with \"data:\") are not supported here. Paste an http:// or https:// image URL instead.");
        return;
      }
      if (image.length > 2048 && !window.FictionTaleUploads?.has(image)) {
        showEntryError("This image link is too long (maximum 2,048 characters). Use a shorter http:// or https:// URL.");
        return;
      }
      try {
        const url = new URL(image, location.href);
        if (url.protocol !== "http:" && url.protocol !== "https:" && !window.FictionTaleUploads?.has(image)) throw new Error("Invalid");
      } catch (error) { showEntryError("Use an http or https image URL."); return; }
    }
    const now = new Date().toISOString();
    const oldCategoryFields = record.categoryFields && typeof record.categoryFields === "object" ? record.categoryFields : {};
    const fieldIds = [
      "organizationType", "purpose", "goalsValues", "leadership", "internalOrganization", "membership", "publicReputation", "traditions", "culturalInfluence",
      "objectType", "origin", "originator", "appearance", "materials", "function", "significance", "characteristics", "limitations", "whereabouts",
      "systemCategory", "principles", "rules", "exceptions", "conditions", "consequences", "interactions", "development",
      "classification", "habitat", "behavior", "communication", "socialStructure", "lifeCycle", "diet", "abilities", "cultural", "ecologicalRole",
      "alternativeNames", "languageFamily", "regions", "writingSystem", "pronunciation", "grammar", "vocabulary", "expressions", "samplePhrases", "history",
      "category", "centralBeliefs", "origins", "practices", "symbols", "figures", "festivals", "socialInfluence", "regionalDifferences",
      "termCategory", "definition", "context", "etymology", "related", "example", "customDetails"
    ];
    const categoryFields = { ...oldCategoryFields };
    const idToKey = {};
    [
      ["organizationType", "entry-organization-type"], ["purpose", "entry-purpose"], ["goalsValues", "entry-goals-values"], ["leadership", "entry-leadership"],
      ["internalOrganization", "entry-internal"], ["membership", "entry-membership"], ["publicReputation", "entry-reputation"], ["traditions", "entry-traditions"], ["culturalInfluence", "entry-cultural-influence"],
      ["objectType", "entry-object-type"], ["origin", "entry-origin"], ["originator", "entry-originator"], ["appearance", "entry-appearance"], ["materials", "entry-materials"],
      ["function", "entry-function"], ["significance", "entry-significance"], ["characteristics", "entry-characteristics"], ["limitations", "entry-limitations"], ["whereabouts", "entry-whereabouts"],
      ["systemCategory", "entry-system-category"], ["principles", "entry-principles"], ["rules", "entry-rules"], ["exceptions", "entry-exceptions"], ["conditions", "entry-conditions"], ["consequences", "entry-consequences"], ["interactions", "entry-interactions"], ["development", "entry-development"],
      ["classification", "entry-classification"], ["habitat", "entry-habitat"], ["behavior", "entry-behavior"], ["communication", "entry-communication"], ["socialStructure", "entry-social"], ["lifeCycle", "entry-life-cycle"], ["diet", "entry-diet"], ["abilities", "entry-abilities"], ["cultural", "entry-cultural"], ["ecologicalRole", "entry-ecological"],
      ["alternativeNames", "entry-alternative-names"], ["languageFamily", "entry-family"], ["regions", "entry-regions"], ["writingSystem", "entry-writing"], ["pronunciation", "entry-pronunciation"], ["grammar", "entry-grammar"], ["vocabulary", "entry-vocabulary"], ["expressions", "entry-expressions"], ["samplePhrases", "entry-sample"], ["history", "entry-language-history"],
      ["category", "entry-belief-category"], ["centralBeliefs", "entry-beliefs"], ["origins", "entry-origins"], ["practices", "entry-practices"], ["symbols", "entry-symbols"], ["figures", "entry-figures"], ["festivals", "entry-festivals"], ["socialInfluence", "entry-social-influence"], ["regionalDifferences", "entry-regional-differences"],
      ["termCategory", "entry-term-category"], ["definition", "entry-definition"], ["context", "entry-context"], ["etymology", "entry-etymology"], ["related", "entry-related"], ["example", "entry-example"], ["customDetails", "entry-custom-details"]
    ].forEach(function (entry) { idToKey[entry[1]] = entry[0]; });
    Array.from(root.querySelectorAll("[id^='entry-']")).forEach(function (element) {
      const key = idToKey[element.id];
      if (key && typeof element.value === "string") categoryFields[key] = element.value.trim();
    });
    const next = {
      ...record,
      name: name,
      category: canonicalEntryCategory(category),
      customCategory: get("entry-custom-category"),
      summary: get("entry-summary"),
      description: get("entry-description"),
      tags: get("entry-tags").split(",").map(function (tag) { return tag.trim().toLocaleLowerCase(); }).filter(function (tag, index, tags) { return tag && tags.indexOf(tag) === index; }),
      detailedLore: get("entry-detailed-lore"),
      lore: get("entry-detailed-lore"),
      origins: get("entry-origins"),
      importantHistory: get("entry-history"),
      founders: get("entry-founder"),
      foundingDate: get("entry-founding-date"),
      historicalContext: get("entry-historical-context"),
      importantChanges: get("entry-changes"),
      coreCharacteristics: get("entry-core-characteristics"),
      rulesOrLimitations: get("entry-rules"),
      exceptions: get("entry-exceptions"),
      behaviorOrPractices: get("entry-behavior"),
      creatorNotes: get("entry-creator-notes"),
      researchNotes: get("entry-research-notes"),
      categoryFields: categoryFields,
      updatedAt: now
    };
    if (image) next.cover = image;
    else["cover", "coverSource", "image", "portrait", "referenceImage"].forEach(function (key) { delete next[key]; });
    const updatedEntries = state.entries.map(function (item) { return item.id === record.id ? next : item; });
    if (!persist(WORLD_ENTRIES_KEY, updatedEntries)) return;
    state.entries = updatedEntries;
    state.entryDirty = false;
    renderEntryEditor(next);
    showEntryStatus("World entry saved.");
  }

  function showEntryError(message) {
    const error = root.querySelector("#entry-form-error");
    if (error) { error.textContent = message; error.hidden = false; }
  }

  function showEntryStatus(message) {
    const status = root.querySelector("#entry-save-status");
    if (status) status.textContent = message;
  }

  function renderEntryPreview(record) {
    const categoryFields = record.categoryFields && typeof record.categoryFields === "object" ? record.categoryFields : {};
    const visibleFields = Object.keys(categoryFields).filter(function (key) {
      return typeof categoryFields[key] === "string" && categoryFields[key].trim();
    }).slice(0, 16);
    root.innerHTML =
      '<div class="entry-preview-topline"><a href="#project-worldbuilding/entries">← World Entries</a>' +
      '<button class="button button-secondary" type="button" data-world-action="entry-edit" data-entry-id="' + escapeHtml(record.id) + '">Return to editing</button></div>' +
      '<article class="entry-preview">' + (entryImage(record)
        ? '<div class="entry-preview-image"><img src="' + escapeHtml(entryImage(record)) + '" alt=""></div>'
        : '<div class="entry-preview-image"><span aria-hidden="true">Lore</span></div>') +
      '<div class="entry-preview-body"><p class="worldbuilding-card-meta">' + escapeHtml(canonicalEntryCategory(record.category || record.type || "World Entry")) + '</p>' +
      '<h1>' + escapeHtml(record.name || record.title || "Unnamed entry") + '</h1>' +
      '<p class="entry-preview-summary">' + escapeHtml(record.summary || "No summary yet.") + '</p>' +
      '<section><h2>Overview</h2><p>' + escapeHtml(record.description || "No description recorded.") + '</p></section>' +
      '<section><h2>Description and Lore</h2><p>' + escapeHtml(record.detailedLore || record.lore || record.origins || "No lore recorded.") + '</p></section>' +
      '<section><h2>Category Details</h2>' +
      (visibleFields.length ? visibleFields.map(function (key) {
        return '<dl><dt>' + escapeHtml(key.replace(/([A-Z])/g, " $1").replace(/^./, function (letter) { return letter.toUpperCase(); })) + '</dt><dd>' + escapeHtml(categoryFields[key]) + '</dd></dl>';
      }).join("") : '<p>No category details recorded.</p>') + '</section>' +
      '<p class="entry-preview-private">Private Creator Notes are not shown in this preview.</p>' +
      '</div></article>';
  }

  function openCreate(kind) {
    state.editorKind = "";
    state.editingId = "";
    const isPlace = kind === "place";
    const dialog = root.querySelector("#worldbuilding-create-dialog");
    root.querySelector("#worldbuilding-create-eyebrow").textContent = isPlace ? "Place" : "World entry";
    root.querySelector("#worldbuilding-create-title").textContent = isPlace ? "Create place" : "Create world entry";
    root.querySelector("#worldbuilding-create-error").hidden = true;
    root.querySelector("#worldbuilding-create-fields").innerHTML = isPlace
      ? '<label>Place name<input id="worldbuilding-resource-name" required maxlength="160" placeholder="For example, Brinewake Harbor"></label>' +
      '<label>Place type<select id="worldbuilding-resource-kind"><option value="">Choose a type</option>' + placeTypes().map(function (type) { return '<option value="' + escapeHtml(type) + '">' + escapeHtml(type) + '</option>'; }).join("") + '</select></label>' +
      '<label>Short description<textarea id="worldbuilding-resource-description" rows="3" maxlength="1200" placeholder="What is this place known for?"></textarea></label>' +
      '<label>Tags<input id="worldbuilding-resource-tags" maxlength="300" placeholder="Separate tags with commas"></label>' +
      '<label>Cover image URL<input id="worldbuilding-resource-image" placeholder="https://..."></label>'
      : '<label>Entry name<input id="worldbuilding-resource-name" required maxlength="160" placeholder="For example, The Tide Council"></label>' +
      '<label>Category<select id="worldbuilding-resource-kind" required><option value="">Choose a category</option>' + entryCategories().map(function (category) { return '<option value="' + escapeHtml(category) + '">' + escapeHtml(category) + '</option>'; }).join("") + '</select></label>' +
      '<label>Short description<textarea id="worldbuilding-resource-description" rows="3" maxlength="1200" placeholder="Describe this part of the world."></textarea></label>' +
      '<label>Tags<input id="worldbuilding-resource-tags" maxlength="300" placeholder="Separate tags with commas"></label>';
    dialog.dataset.kind = kind;
    dialog.dataset.editingId = "";
    dialog.querySelector("[type=\"submit\"]").textContent = "Create";
    dialog.showModal();
    root.querySelector("#worldbuilding-resource-name").focus();
  }

  function openEditor(kind, id) {
    const isPlace = kind === "place";
    const record = (isPlace ? state.places : state.entries).find(function (item) { return item.id === id; });
    if (!record) return;
    const dialog = root.querySelector("#worldbuilding-create-dialog");
    root.querySelector("#worldbuilding-create-eyebrow").textContent = isPlace ? "Place" : "World entry";
    root.querySelector("#worldbuilding-create-title").textContent = isPlace ? "Edit place" : "Edit world entry";
    root.querySelector("#worldbuilding-create-error").hidden = true;
    root.querySelector("#worldbuilding-create-fields").innerHTML = isPlace
      ? '<label>Place name<input id="worldbuilding-resource-name" required maxlength="160" value="' + escapeHtml(record.name || record.title || "") + '"></label>' +
      '<label>Place type<select id="worldbuilding-resource-kind"><option value="">Choose a type</option>' + placeTypes().map(function (type) { return '<option value="' + escapeHtml(type) + '"' + ((record.kind || record.type || "") === type ? " selected" : "") + '>' + escapeHtml(type) + '</option>'; }).join("") + '</select></label>' +
      '<label>Short description<textarea id="worldbuilding-resource-description" rows="3" maxlength="1200">' + escapeHtml(record.summary || record.description || "") + '</textarea></label>' +
      '<label>Tags<input id="worldbuilding-resource-tags" maxlength="300" value="' + escapeHtml(labels(record.tags).join(", ")) + '"></label>' +
      '<label>Cover image URL<input id="worldbuilding-resource-image" value="' + escapeHtml(placeImage(record)) + '" placeholder="https://..."></label>'
      : '<label>Entry name<input id="worldbuilding-resource-name" required maxlength="160" value="' + escapeHtml(record.name || record.title || "") + '"></label>' +
      '<label>Category<select id="worldbuilding-resource-kind" required><option value="">Choose a category</option>' +
      Array.from(new Set(entryCategories().concat(record.category || record.type ? [record.category || record.type] : []))).map(function (category) {
        return '<option value="' + escapeHtml(category) + '"' + ((record.category || record.type || "") === category ? " selected" : "") + '>' + escapeHtml(category) + '</option>';
      }).join("") + '</select></label>' +
      '<label>Short description<textarea id="worldbuilding-resource-description" rows="3" maxlength="1200">' + escapeHtml(record.summary || record.description || "") + '</textarea></label>' +
      '<label>Tags<input id="worldbuilding-resource-tags" maxlength="300" value="' + escapeHtml(labels(record.tags).join(", ")) + '"></label>';
    dialog.dataset.kind = kind;
    dialog.dataset.editingId = id;
    dialog.querySelector("[type=\"submit\"]").textContent = "Save changes";
    dialog.showModal();
    root.querySelector("#worldbuilding-resource-name").focus();
  }

  async function savePlaceEditor(event) {
    event.preventDefault();
    const form = event.target;
    if (!form.reportValidity()) return;
    const record = state.places.find(function (item) { return item.id === state.editingId; });
    if (!record) return;
    const get = function (id) {
      const element = root.querySelector("#" + id);
      return element ? element.value.trim() : "";
    };
    const name = get("place-name");
    if (!name) {
      const error = root.querySelector("#place-form-error");
      if (error) { error.textContent = "Enter a place name."; error.hidden = false; }
      return;
    }
    const rawImage = get("place-image");
    const image = /^www\./i.test(rawImage) ? "https://" + rawImage : rawImage;
    if (image && image !== placeImage(record)) {
      const formError = root.querySelector("#place-form-error");
      if (/^data:/i.test(image) && !window.FictionTaleUploads?.has(image)) {
        if (formError) { formError.textContent = "Data image links (starting with \"data:\") are not supported here. Paste an http:// or https:// image URL instead."; formError.hidden = false; }
        return;
      }
      if (image.length > 2048 && !window.FictionTaleUploads?.has(image)) {
        if (formError) { formError.textContent = "This image link is too long (maximum 2,048 characters). Use a shorter http:// or https:// URL."; formError.hidden = false; }
        return;
      }
      try {
        const url = new URL(image, location.href);
        if (url.protocol !== "http:" && url.protocol !== "https:" && !window.FictionTaleUploads?.has(image)) throw new Error("Invalid");
      } catch (error) {
        if (formError) { formError.textContent = "Use an http or https image URL."; formError.hidden = false; }
        return;
      }
    }
    const now = new Date().toISOString();
    const characterIds = Array.from(root.querySelectorAll('input[name="place-character"]:checked')).map(function (input) { return input.value; });
    const storyIds = Array.from(root.querySelectorAll('input[name="place-story"]:checked')).map(function (input) { return input.value; });
    const fields = [
      ["kind", "place-kind"], ["summary", "place-summary"], ["description", "place-description"],
      ["locationContext", "place-location-context"], ["visualAppearance", "place-visual"],
      ["sounds", "place-sounds"], ["smells", "place-smells"], ["environmentalConditions", "place-environment"],
      ["mood", "place-mood"], ["atmosphere", "place-atmosphere"], ["terrain", "place-terrain"],
      ["climate", "place-climate"], ["weatherPatterns", "place-weather"], ["naturalFeatures", "place-natural-features"],
      ["landmarks", "place-landmarks"], ["waterSources", "place-water"], ["naturalResources", "place-resources"],
      ["architecture", "place-architecture"], ["importantStructures", "place-structures"], ["routes", "place-routes"],
      ["origin", "place-origin"], ["previousUses", "place-former-uses"], ["historicalEvents", "place-historical-events"],
      ["formerNames", "place-former-names"], ["importantChanges", "place-changes"],
      ["historicalSignificance", "place-historical-significance"], ["currentState", "place-current-state"],
      ["hiddenAreas", "place-hidden-areas"], ["secretPassages", "place-secret-passages"],
      ["unusualProperties", "place-unusual-properties"], ["localRules", "place-local-rules"],
      ["restrictions", "place-restrictions"], ["phenomena", "place-phenomena"], ["secretNotes", "place-secret-notes"],
      ["narrativeSignificance", "place-narrative-significance"], ["importantStoryEvents", "place-important-events"],
      ["storyPurpose", "place-purpose"], ["plotDetails", "place-plot-details"], ["authorNotes", "place-author-notes"]
    ];
    const next = {
      ...record, name: name, tags: get("place-tags").split(",").map(function (tag) { return tag.trim(); }).filter(Boolean),
      characterIds: characterIds, placeStoryIds: storyIds, updatedAt: now
    };
    fields.forEach(function (entry) { next[entry[0]] = get(entry[1]); });
    if (image) next.cover = image;
    else["cover", "coverSource", "portrait", "image", "thumbnail"].forEach(function (key) { delete next[key]; });
    const updatedPlaces = state.places.map(function (item) { return item.id === record.id ? next : item; });
    if (!persist(PLACES_KEY, updatedPlaces)) return;
    state.places = updatedPlaces;

    const updatedStories = state.stories.map(function (story) {
      const placeIds = Array.isArray(story.placeIds) ? story.placeIds.filter(function (id) { return id !== record.id; }) : [];
      if (storyIds.includes(story.id)) placeIds.push(record.id);
      return { ...story, placeIds: Array.from(new Set(placeIds)), updatedAt: storyIds.includes(story.id) ? now : story.updatedAt };
    });
    if (JSON.stringify(updatedStories) !== JSON.stringify(state.stories) && !write(STORIES_KEY, updatedStories)) {
      showPlaceSaveError("The place was saved, but story connections could not be saved.");
      return;
    }
    state.stories = updatedStories;
    state.placeDirty = false;
    renderPlaceEditor(next);
    showPlaceStatus("Place saved.");
  }

  function showPlaceStatus(message) {
    const status = root.querySelector("#place-save-status");
    if (status) status.innerHTML = '<span aria-hidden="true"></span>' + escapeHtml(message);
  }

  function showPlaceSaveError(message) {
    const error = root.querySelector("#place-form-error");
    if (error) { error.textContent = message; error.hidden = false; }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (event.target.id === "world-connection-form") {
      saveConnection(event);
      return;
    }
    if (event.target.id === "entry-editor-form") {
      saveEntryEditor(event);
      return;
    }
    if (event.target.id === "place-editor-form") {
      savePlaceEditor(event);
      return;
    }
    if (event.target.id !== "worldbuilding-create-form") return;
    const form = event.target;
    if (!form.reportValidity()) return;
    const kind = root.querySelector("#worldbuilding-create-dialog").dataset.kind;
    const editingId = root.querySelector("#worldbuilding-create-dialog").dataset.editingId || "";
    const name = root.querySelector("#worldbuilding-resource-name").value.trim();
    const description = root.querySelector("#worldbuilding-resource-description").value.trim();
    const resourceKind = root.querySelector("#worldbuilding-resource-kind").value.trim();
    const tags = root.querySelector("#worldbuilding-resource-tags").value.split(",").map(function (tag) { return tag.trim(); }).filter(Boolean);
    if (!name) {
      showCreateError("Enter a name.");
      return;
    }
    if (kind === "entry" && !resourceKind) {
      showCreateError("Choose a category.");
      return;
    }
    const now = new Date().toISOString();
    let updated;
    if (kind === "place") {
      const rawImage = root.querySelector("#worldbuilding-resource-image").value.trim();
      const image = /^www\./i.test(rawImage) ? "https://" + rawImage : rawImage;
      const current = state.places.find(function (place) { return place.id === editingId; });
      if (image && !(current && image === placeImage(current))) {
        if (/^data:/i.test(image) && !window.FictionTaleUploads?.has(image)) {
          showCreateError("Data image links (starting with \"data:\") are not supported here. Paste an http:// or https:// image URL instead.");
          return;
        }
        if (image.length > 2048 && !window.FictionTaleUploads?.has(image)) {
          showCreateError("This image link is too long (maximum 2,048 characters). Use a shorter http:// or https:// URL.");
          return;
        }
        try {
          const url = new URL(image, location.href);
          if (url.protocol !== "http:" && url.protocol !== "https:" && !window.FictionTaleUploads?.has(image)) throw new Error("Invalid");
        } catch (error) {
          showCreateError("Use an http or https image URL.");
          return;
        }
      }
      if (editingId) {
        updated = state.places.map(function (place) {
          if (place.id !== editingId) return place;
          const next = { ...place, name: name, kind: resourceKind, summary: description, description: description, tags: tags, updatedAt: now };
          if (image) next.cover = image;
          else["cover", "coverSource", "portrait", "image", "thumbnail"].forEach(function (key) { delete next[key]; });
          return next;
        });
      } else {
        updated = state.places.concat({
          id: createId("place"), name: name, kind: resourceKind, summary: description, description: description,
          tags: tags, characterIds: [], cover: image, createdAt: now, updatedAt: now
        });
      }
      if (!persist(PLACES_KEY, updated)) return;
      state.places = updated;
      root.querySelector("#worldbuilding-create-dialog").close();
      if (editingId) renderEditor();
      else location.hash = escapeRoute("place", updated[updated.length - 1].id);
    } else {
      if (editingId) {
        updated = state.entries.map(function (entry) {
          return entry.id === editingId
            ? { ...entry, name: name, category: resourceKind, summary: description, description: description, tags: tags, updatedAt: now }
            : entry;
        });
      } else {
        updated = state.entries.concat({
          id: createId("world"), name: name, category: resourceKind, summary: description, description: description,
          tags: tags, createdAt: now, updatedAt: now
        });
      }
      if (!persist(WORLD_ENTRIES_KEY, updated)) return;
      state.entries = updated;
      root.querySelector("#worldbuilding-create-dialog").close();
      if (editingId) renderEditor();
      else location.hash = escapeRoute("entry", updated[updated.length - 1].id);
    }
  }

  document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-duplicate-id]");
    if (!button) return;
    const id = button.dataset.duplicateId;
    const isPlace = state.places.some(function (item) { return item.id === id; });
    const items = isPlace ? state.places : state.entries;
    const original = items.find(function (item) { return item.id === id; });
    if (!original) return;
    const now = new Date().toISOString();
    const copy = { ...JSON.parse(JSON.stringify(original)), id: createId(isPlace ? "place" : "world"),
      name: (original.name || original.title || "Untitled") + " (copy)", createdAt: now, updatedAt: now };
    const updated = items.concat(copy);
    if (!write(isPlace ? PLACES_KEY : WORLD_ENTRIES_KEY, updated)) return;
    if (isPlace) state.places = updated; else state.entries = updated;
    location.hash = escapeRoute(isPlace ? "place" : "entry", copy.id);
  });

  function persist(key, value) {
    if (write(key, value)) return true;
    showCreateError("Browser storage rejected the save. Existing World Building data was left unchanged.");
    return false;
  }

  function showCreateError(message) {
    const error = root.querySelector("#worldbuilding-create-error");
    if (!error) return;
    error.textContent = message;
    error.hidden = false;
  }

  function handleClick(event) {
    const entrySection = event.target.closest("[data-entry-section]");
    if (entrySection) {
      state.entrySection = entrySection.dataset.entrySection;
      root.querySelectorAll("[data-entry-panel]").forEach(function (panel) {
        panel.hidden = panel.dataset.entryPanel !== state.entrySection;
      });
      root.querySelectorAll("[data-entry-section]").forEach(function (button) {
        const active = button.dataset.entrySection === state.entrySection;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-current", active ? "page" : "false");
      });
      const mobile = root.querySelector("#entry-mobile-section");
      if (mobile) mobile.value = state.entrySection;
      return;
    }
    const placeSection = event.target.closest("[data-place-section]");
    if (placeSection) {
      state.placeSection = placeSection.dataset.placeSection;
      root.querySelectorAll("[data-place-panel]").forEach(function (panel) {
        panel.hidden = panel.dataset.placePanel !== state.placeSection;
      });
      root.querySelectorAll("[data-place-section]").forEach(function (button) {
        const active = button.dataset.placeSection === state.placeSection;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-current", active ? "page" : "false");
      });
      const mobile = root.querySelector("#place-mobile-section");
      if (mobile) mobile.value = state.placeSection;
      return;
    }
    const section = event.target.closest("[data-world-section]");
    if (section) {
      state.section = section.dataset.worldSection;
      state.query = "";
      state.placeType = "";
      state.placeTag = "";
      state.entryCategory = "";
      state.entryTag = "";
      const targetHash = state.section === "places"
        ? "#project-worldbuilding/places"
        : state.section === "entries"
          ? "#project-worldbuilding/entries"
          : "#project-worldbuilding/overview";
      if (location.hash !== targetHash) {
        location.hash = targetHash;
      } else {
        renderLibrary();
      }
      return;
    }
    const view = event.target.closest("[data-world-view]");
    if (view) {
      state.view = view.dataset.worldView;
      renderLibrary();
      return;
    }
    const action = event.target.closest("[data-world-action]");
    if (!action) return;
    switch (action.dataset.worldAction) {
      case "export-list":
      case "export-one": {
        const isList = action.dataset.worldAction === "export-list";
        const isPlace = isList ? state.section !== "entries" : /^#project-worldbuilding\/place\//.test(location.hash);
        const id = isList ? "" : decodeURIComponent(location.hash.split("/")[2] || "");
        const records = isList ? state.shown : (isPlace ? state.places : state.entries).filter(function (item) { return item.id === id; });
        if (records && records.length) window.FictionTaleWorldExport.open(isPlace ? "place" : "entry", records, isPlace ? placeImage : entryImage);
        break;
      }
      case "retry":
        refresh();
        break;
      case "create":
        if (state.section === "overview") { openConnectionEditor(null); break; }
        openCreate(state.section === "places" ? "place" : "entry");
        break;
      case "create-place":
        openCreate("place");
        break;
      case "create-entry":
        openCreate("entry");
        break;
      case "close-create":
        root.querySelector("#worldbuilding-create-dialog")?.close();
        break;
      case "clear-filters":
        state.query = "";
        state.placeType = "";
        state.placeTag = "";
        state.entryCategory = "";
        state.entryTag = "";
        renderLibrary();
        break;
      case "edit-resource":
        if (state.editorKind === "place") {
          location.hash = "#project-worldbuilding/place/" + encodeURIComponent(action.dataset.resourceId) + "/edit";
          state.placeMode = "edit";
          refresh(state.projectId);
        } else {
          location.hash = "#project-worldbuilding/entry/" + encodeURIComponent(action.dataset.resourceId) + "/edit";
          state.entryMode = "edit";
          refresh(state.projectId);
        }
        break;
      case "place-edit":
        state.placeMode = "edit";
        state.placeSection = "overview";
        location.hash = "#project-worldbuilding/place/" + encodeURIComponent(action.dataset.placeId) + "/edit";
        refresh(state.projectId);
        break;
      case "place-preview":
        state.placeMode = "preview";
        location.hash = "#project-worldbuilding/place/" + encodeURIComponent(action.dataset.placeId) + "/preview";
        refresh(state.projectId);
        break;
      case "place-archive":
        {
          const placeId = action.dataset.placeId;
          const target = state.places.find(function (item) { return item.id === placeId; });
          if (!target) break;
          if (!window.confirm('Archive "' + (target.name || target.title || "Unnamed place") + '"? You can restore it later from Settings → Recently Deleted → Archived World.')) break;
          const now = new Date().toISOString();
          const updated = state.places.map(function (item) {
            return item.id === placeId ? { ...item, archivedAt: now, updatedAt: now } : item;
          });
          if (persist(PLACES_KEY, updated)) {
            state.places = updated;
            state.editingId = "";
            state.editorKind = "";
            location.hash = "#project-worldbuilding/places";
            refresh(state.projectId);
          }
        }
        break;
      case "place-back":
        if (state.placeDirty && !window.confirm("Discard unsaved place changes?")) {
          event.preventDefault();
        }
        break;
      case "entry-edit":
        state.entryMode = "edit";
        state.entrySection = "overview";
        location.hash = "#project-worldbuilding/entry/" + encodeURIComponent(action.dataset.entryId) + "/edit";
        refresh(state.projectId);
        break;
      case "entry-preview":
        state.entryMode = "preview";
        location.hash = "#project-worldbuilding/entry/" + encodeURIComponent(action.dataset.entryId) + "/preview";
        refresh(state.projectId);
        break;
      case "entry-archive":
        {
          const entryId = action.dataset.entryId;
          const target = state.entries.find(function (item) { return item.id === entryId; });
          if (!target) break;
          if (!window.confirm('Archive "' + (target.name || target.title || "Unnamed entry") + '"? You can restore it later from Settings → Recently Deleted → Archived World.')) break;
          const now = new Date().toISOString();
          const updated = state.entries.map(function (item) {
            return item.id === entryId ? { ...item, archivedAt: now, updatedAt: now } : item;
          });
          if (persist(WORLD_ENTRIES_KEY, updated)) {
            state.entries = updated;
            state.editingId = "";
            state.editorKind = "";
            location.hash = "#project-worldbuilding/entries";
            refresh(state.projectId);
          }
        }
        break;
      case "add-connection":
        openConnectionEditor(null);
        break;
      case "add-resource-connection":
        openConnectionEditor(null, { type: action.dataset.sourceType, id: action.dataset.sourceId });
        break;
      case "edit-connection":
        openConnectionEditor(state.connections.find(function (connection) { return connection.id === action.dataset.connectionId; }));
        break;
      case "remove-connection":
        {
          const connection = state.connections.find(function (item) { return item.id === action.dataset.connectionId; });
          if (!connection) break;
          if (!window.confirm("Remove this relationship? Neither connected source record will be deleted.")) break;
          const updated = state.connections.filter(function (item) { return item.id !== connection.id; });
          if (persist(CONNECTIONS_KEY, updated)) {
            state.connections = updated;
            renderConnectionsOverview(root.querySelector("#worldbuilding-content"));
          }
        }
        break;
      case "close-connection":
        root.querySelector("#world-connection-dialog")?.close();
        break;
      case "open-character":
        location.hash = "#project-characters/profile/" + encodeURIComponent(action.dataset.characterId);
        break;
      default:
        break;
    }
  }

  function handleInput(event) {
    if (event.target.id === "worldbuilding-connection-search") {
      state.query = event.target.value;
      renderConnectionsOverview(root.querySelector("#worldbuilding-content"));
      return;
    }
    if (event.target.closest("#entry-editor-form") && event.target.id !== "entry-mobile-section") {
      state.entryDirty = true;
      const status = root.querySelector("#entry-save-status");
      if (status) status.textContent = "Unsaved changes";
      const title = root.querySelector("#entry-editor-title");
      if (title && event.target.id === "entry-name") title.textContent = event.target.value.trim() || "Unnamed entry";
    }
    if (event.target.closest("#place-editor-form")) {
      state.placeDirty = true;
      const status = root.querySelector("#place-save-status");
      if (status) status.innerHTML = '<span aria-hidden="true"></span>Unsaved changes';
      const title = root.querySelector("#place-editor-title");
      if (title && event.target.id === "place-name") title.textContent = event.target.value.trim() || "Unnamed place";
    }
    if (event.target.id === "worldbuilding-search") {
      state.query = event.target.value;
      renderLibrary();
    }
  }

  function handleChange(event) {
    if (event.target.id === "connection-source-type") {
      populateConnectionOptions("connection-source-type", "connection-source-id", "");
      return;
    }
    if (event.target.id === "connection-target-type") {
      populateConnectionOptions("connection-target-type", "connection-target-id", "");
      return;
    }
    if (event.target.closest("#entry-editor-form")) {
      state.entryDirty = true;
      const status = root.querySelector("#entry-save-status");
      if (status) status.textContent = "Unsaved changes";
    }
    if (event.target.id === "entry-mobile-section") {
      state.entrySection = event.target.value;
      root.querySelectorAll("[data-entry-panel]").forEach(function (panel) {
        panel.hidden = panel.dataset.entryPanel !== state.entrySection;
      });
      root.querySelectorAll("[data-entry-section]").forEach(function (button) {
        const active = button.dataset.entrySection === state.entrySection;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-current", active ? "page" : "false");
      });
      return;
    }
    if (event.target.closest("#place-editor-form") && event.target.id !== "place-mobile-section") {
      state.placeDirty = true;
      const status = root.querySelector("#place-save-status");
      if (status) status.innerHTML = '<span aria-hidden="true"></span>Unsaved changes';
    }
    if (event.target.id === "place-mobile-section") {
      state.placeSection = event.target.value;
      root.querySelectorAll("[data-place-panel]").forEach(function (panel) {
        panel.hidden = panel.dataset.placePanel !== state.placeSection;
      });
      root.querySelectorAll("[data-place-section]").forEach(function (button) {
        const active = button.dataset.placeSection === state.placeSection;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-current", active ? "page" : "false");
      });
      return;
    }
    if (event.target.id === "worldbuilding-place-type") state.placeType = event.target.value;
    else if (event.target.id === "worldbuilding-place-tag") state.placeTag = event.target.value;
    else if (event.target.id === "worldbuilding-entry-category") state.entryCategory = event.target.value;
    else if (event.target.id === "worldbuilding-entry-tag") state.entryTag = event.target.value;
    else if (event.target.id === "worldbuilding-sort") state.sort = event.target.value;
    else return;
    renderLibrary();
  }

  function handleKeydown(event) {
    if (event.key !== "Escape") return;
    const dialog = event.target.closest("dialog");
    if (dialog && dialog.open) {
      event.preventDefault();
      dialog.close();
    }
  }

  function refresh(projectId) {
    load(projectId);
    render();
  }

  document.addEventListener("fictiontale-worldbuilding-render", function (event) {
    refresh(event && event.detail ? event.detail.projectId : "");
  });
  window.addEventListener("hashchange", function () {
    if (!location.hash.startsWith("#project-worldbuilding")) return;
    const service = library();
    refresh(service && service.getActiveProjectId ? service.getActiveProjectId() : state.projectId);
  });
  window.addEventListener("beforeunload", function (event) {
    if (!state.placeDirty && !state.entryDirty) return;
    event.preventDefault();
    event.returnValue = "Your place has unsaved changes.";
  });
})();
