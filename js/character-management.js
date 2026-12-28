(function () {
  "use strict";

  const CHARACTERS_KEY = "FictionTales.characters.v1";
  const STORIES_KEY = "FictionTales.stories.v1";
  const CAST_GROUPS_KEY = "FictionTales.cast-groups.v1";
  const RELATIONSHIPS_KEY = "FictionTales.character-relationships.v1";
  const WORLD_CONNECTIONS_KEY = "FictionTales.world-connections.v1";
  const CHARACTER_VERSIONS_KEY = "FictionTales.character-versions.v1";
  const root = document.querySelector("#character-management-workspace");
  if (!root) return;

  const state = {
    projectId: "",
    characters: [],
    stories: null,
    places: [],
    worldEntries: [],
    loadError: "",
    storageError: "",
    query: "",
    role: "",
    status: "active",
    sort: "updated",
    view: "grid",
    editingId: "",
    editorOpener: null,
    profileOpener: null,
    activeSection: "identity",
    dirty: false,
    baseline: "",
    editorRoute: "",
    castSection: "library",
    groups: [],
    relationships: [],
    worldConnections: [],
    castQuery: "",
    castGroup: "",
    relationshipQuery: "",
    relationshipView: "list",
    editingGroupId: "",
    editingRelationshipId: "",
    castDataError: ""
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function projectLibrary() {
    return window.FictionTaleProjectLibrary || null;
  }

  function scopedKey(projectId, collectionKey) {
    return "FictionTales.projects." + projectId + "." + collectionKey.slice("FictionTales.".length);
  }

  function currentProfileId() {
    const match = location.hash.match(/^#project-characters\/profile\/(.+)$/);
    if (!match) return "";
    try {
      return decodeURIComponent(match[1]);
    } catch (error) {
      return "";
    }
  }

  function currentEditorId() {
    const match = location.hash.match(/^#project-characters\/edit\/(.+)$/);
    if (!match) return "";
    try {
      return decodeURIComponent(match[1]);
    } catch (error) {
      return "";
    }
  }

  function isNewCharacterRoute() {
    return location.hash === "#project-characters/new";
  }

  function castRouteSection() {
    if (location.hash.startsWith("#project-characters/cast")) return "cast";
    if (location.hash.startsWith("#project-characters/groups")) return "groups";
    if (location.hash.startsWith("#project-characters/relationships")) return "relationships";
    return "";
  }

  function safeImageSource(source) {
    if (window.FictionTaleImagePolicy && typeof window.FictionTaleImagePolicy.safeImageSource === "function") {
      return window.FictionTaleImagePolicy.safeImageSource(source, { allowRemote: true, allowDataUrl: true, allowBlob: false });
    }
    if (typeof source !== "string" || !source.trim()) return "";
    try {
      const url = new URL(source.trim(), location.href);
      return url.protocol === "https:" || url.protocol === "http:" ? source.trim() : "";
    } catch (error) {
      return "";
    }
  }

  // Portrait framing is stored as three optional numbers. The image itself is never changed.
  function clampNumber(value, min, max, fallback) {
    const number = value === null || value === "" ? NaN : Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
  }

  function framing(character) {
    const source = character || {};
    return {
      portraitZoom: clampNumber(source.portraitZoom, 100, 300, 100),
      portraitX: clampNumber(source.portraitX, 0, 100, 50),
      portraitY: clampNumber(source.portraitY, 0, 100, 50)
    };
  }

  function frameCss(character) {
    const frame = framing(character);
    if (frame.portraitZoom === 100 && frame.portraitX === 50 && frame.portraitY === 50) return "";
    const position = frame.portraitX + "% " + frame.portraitY + "%";
    return "object-fit:cover;object-position:" + position + ";transform-origin:" + position + ";scale:" + frame.portraitZoom / 100;
  }

  function frameStyle(character) {
    const css = frameCss(character);
    return css ? ' style="' + css + '"' : "";
  }
  window.FictionTalePortraitFrame = frameStyle;

  function applyFraming() {
    const image = root.querySelector(".character-portrait-editor img");
    const frame = {};
    root.querySelectorAll("[data-portrait-frame]").forEach(function (input) { frame[input.dataset.portraitFrame] = input.value; });
    if (image) image.style.cssText = frameCss(frame);
  }

  function resetFraming() {
    root.querySelectorAll("[data-portrait-frame]").forEach(function (input) {
      input.value = input.dataset.portraitFrame === "portraitZoom" ? 100 : 50;
    });
    applyFraming();
  }

  function handlePortraitInput(event) {
    if (event.target.dataset.portraitFrame) { applyFraming(); return; }
    if (event.target.id !== "character-portrait") return;
    const box = root.querySelector(".character-portrait-editor .character-profile-portrait");
    if (!box) return;
    const raw = event.target.value.trim();
    const source = safeImageSource(/^www\./i.test(raw) ? "https://" + raw : raw);
    const fallback = box.querySelector(".character-avatar-fallback");
    let image = box.querySelector("img");
    if (image) image.remove();
    if (fallback) fallback.hidden = Boolean(source);
    if (source) {
      image = document.createElement("img");
      image.alt = "";
      image.addEventListener("error", function () { image.remove(); if (fallback) fallback.hidden = false; });
      image.src = source;
      box.prepend(image);
    }
    resetFraming();
  }

  function imageFor(character) {
    const keys = ["portrait", "avatar", "portraitSource", "profilePicture", "image"];
    for (let index = 0; index < keys.length; index += 1) {
      const source = safeImageSource(character[keys[index]]);
      if (source) return source;
    }
    return "";
  }

  function labels(value) {
    if (Array.isArray(value)) {
      return value.filter(function (item) { return typeof item === "string" && item.trim(); });
    }
    if (typeof value === "string" && value.trim()) {
      return value.split(",").map(function (item) { return item.trim(); }).filter(Boolean);
    }
    return [];
  }

  function readCollection(service, projectId, key, fallback) {
    const fullKey = scopedKey(projectId, key);
    const storage = window.FictionTaleStorage;
    if (storage && storage.isCorrupted && storage.isCorrupted(fullKey)) {
      throw new Error("Saved character data could not be read because the stored collection is corrupted. Restore it from a backup before editing.");
    }
    return service.readProject(projectId, key, fallback);
  }

  function load(projectId) {
    const service = projectLibrary();
    state.projectId = projectId || "";
    state.loadError = "";
    state.storageError = "";
    state.stories = null;
    state.places = [];
    state.worldEntries = [];
    state.characters = [];
    state.groups = [];
    state.relationships = [];
    state.worldConnections = [];
    state.castDataError = "";
    if (!service || !projectId) return;

    try {
      const characters = readCollection(service, projectId, CHARACTERS_KEY, []);
      if (!Array.isArray(characters)) {
        throw new Error("The saved character collection has an unexpected format. Existing data was left untouched.");
      }
      if (characters.some(function (character) {
        return !character || typeof character !== "object" || Array.isArray(character);
      })) {
        throw new Error("The saved character collection contains unsupported entries. Existing data was left untouched.");
      }
      state.characters = characters;
    } catch (error) {
      state.loadError = error instanceof Error ? error.message : "Characters could not be loaded.";
    }

    try {
      const stories = readCollection(service, projectId, STORIES_KEY, []);
      if (Array.isArray(stories)) state.stories = stories;
    } catch (error) {
      state.stories = null;
    }
    try {
      const places = readCollection(service, projectId, "FictionTales.places.v1", []);
      state.places = Array.isArray(places) ? places : [];
    } catch (error) { state.places = []; }
    try {
      const entries = readCollection(service, projectId, "FictionTales.world-entries.v1", []);
      state.worldEntries = Array.isArray(entries) ? entries : [];
    } catch (error) { state.worldEntries = []; }
    try {
      const groups = readCollection(service, projectId, CAST_GROUPS_KEY, []);
      if (Array.isArray(groups)) state.groups = groups.filter(function (group) {
        return group && typeof group === "object";
      });
    } catch (error) {
      state.groups = [];
      state.castDataError = error instanceof Error ? error.message : "Cast group data could not be loaded.";
    }
    try {
      const relationships = readCollection(service, projectId, RELATIONSHIPS_KEY, []);
      let relationshipRecords = relationships;
      if ((!Array.isArray(relationshipRecords) || relationshipRecords.length === 0) && window.FictionTaleStorage) {
        const legacy = window.FictionTaleStorage.read(RELATIONSHIPS_KEY, null);
        if (Array.isArray(legacy) && legacy.length) {
          relationshipRecords = legacy;
          service.writeProject(projectId, RELATIONSHIPS_KEY, legacy);
        }
      }
      if (Array.isArray(relationshipRecords)) state.relationships = relationshipRecords.filter(function (relationship) {
        return relationship && typeof relationship === "object";
      });
    } catch (error) {
      state.relationships = [];
      state.castDataError = state.castDataError
        ? state.castDataError + " Relationship data could not be loaded."
        : (error instanceof Error ? error.message : "Relationship data could not be loaded.");
    }
    try {
      const worldConnections = readCollection(service, projectId, WORLD_CONNECTIONS_KEY, []);
      state.worldConnections = Array.isArray(worldConnections) ? worldConnections.filter(function (item) {
        return item && typeof item === "object";
      }) : [];
    } catch (error) {
      state.worldConnections = [];
    }
  }

  function renderShell() {
    root.innerHTML =
      '<header class="character-management-header">' +
        '<div>' +
          '<h1 id="character-management-title" tabindex="-1">Characters</h1>' +
          '<p class="story-library-introduction">Profiles, cast groups, and relationships.</p></div>' +
        '<button class="button button-primary" type="button" data-character-action="create">Create character</button>' +
      '</header>' +
      '<nav class="character-management-nav" aria-label="Character sections">' +
        '<button type="button" data-character-section-route="library" class="is-active">Character Library</button>' +
        '<button type="button" data-character-section-route="cast">Cast</button>' +
        '<button type="button" data-character-section-route="groups">Groups</button>' +
        '<button type="button" data-character-section-route="relationships">Relationships</button>' +
      '</nav>' +
      '<div class="character-management-content" id="character-management-content"></div>' +
      '<dialog class="character-workspace-dialog" id="character-group-dialog">' +
        '<form id="character-group-form"><div class="character-dialog-heading"><p class="story-library-eyebrow">Cast group</p>' +
          '<h2 id="character-group-title">Create group</h2></div>' +
          '<label>Group name <input id="character-group-name" required maxlength="120"></label>' +
          '<label>Short description <span class="character-optional">Optional</span><textarea id="character-group-description" rows="3" maxlength="360"></textarea></label>' +
          '<label>Accent <select id="character-group-accent"><option value="#4385e8">Blue</option><option value="#d07852">Clay</option><option value="#648e6b">Green</option><option value="#7c79b5">Violet</option><option value="#ba8452">Amber</option></select></label>' +
          '<p class="character-form-error" id="character-group-error" role="alert" hidden></p>' +
          '<div class="character-dialog-actions"><button class="button button-secondary" type="button" data-character-action="cancel-group">Cancel</button>' +
            '<button class="button button-primary" type="submit">Save group</button></div></form></dialog>' +
      '<dialog class="character-workspace-dialog character-relationship-dialog" id="character-relationship-dialog">' +
        '<form id="character-relationship-form"><div class="character-dialog-heading"><p class="story-library-eyebrow">Character relationship</p>' +
          '<h2 id="character-relationship-title">Add relationship</h2></div>' +
          '<div class="character-field-grid"><label class="character-field">First character<select id="relationship-character-a" required></select></label>' +
            '<label class="character-field">Second character<select id="relationship-character-b" required></select></label>' +
            '<label class="character-field">Relationship type<select id="relationship-type"><option>Family</option><option>Friendship</option><option>Rivalry</option><option>Mentorship</option><option>Professional connection</option><option>Romantic connection</option><option>Trust or alliance</option><option>Other</option></select></label>' +
            '<label class="character-field">Status<select id="relationship-status"><option>Active</option><option>Close</option><option>Strained</option><option>Distant</option><option>Broken</option><option>Changing</option><option>Custom</option></select></label>' +
            '<label class="character-field">Custom relationship label <small>Optional</small><input id="relationship-custom-type" maxlength="100"></label>' +
            '<label class="character-field">Custom status <small>Optional</small><input id="relationship-custom-status" maxlength="100"></label>' +
            '<label class="character-field character-field-wide">Direction<select id="relationship-direction"><option value="mutual">Mutual relationship</option><option value="one-sided-a-to-b">First character feels this toward the second</option><option value="one-sided-b-to-a">Second character feels this toward the first</option></select></label>' +
            '<label class="character-field character-field-wide">Description<textarea id="relationship-description" rows="4" maxlength="2000" placeholder="Add the shared history or context that matters."></textarea></label></div>' +
          '<p class="character-form-error" id="character-relationship-error" role="alert" hidden></p>' +
          '<div class="character-dialog-actions"><button class="button button-secondary" type="button" data-character-action="cancel-relationship">Cancel</button>' +
                '<button class="button button-secondary" type="button" data-character-action="open-relationship-history" hidden id="relationship-history-button">History</button>' +
                '<button class="button button-secondary" type="button" data-character-action="delete-relationship" hidden id="relationship-delete-button">Remove</button>' +
                '<button class="button button-primary" type="submit">Save relationship</button></div></form></dialog>' +
      '<dialog class="character-profile-dialog" id="character-profile-dialog" aria-labelledby="character-profile-dialog-title">' +
        '<div class="character-profile-dialog-shell"><header class="character-profile-dialog-header">' +
          '<div><p class="story-library-eyebrow">Character details</p><h2 id="character-profile-dialog-title">Character profile</h2></div>' +
          '<button class="button button-secondary" type="button" data-character-action="close-profile" aria-label="Close character profile">Close</button>' +
        '</header><div class="character-profile-dialog-content" id="character-profile-dialog-content"></div></div></dialog>';

    root.addEventListener("click", handleClick);
    root.addEventListener("input", handleInput);
    root.addEventListener("input", handlePortraitInput);
    root.addEventListener("change", handleChange);
    root.addEventListener("submit", handleSubmit);
    root.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      const dialog = event.target.closest("dialog");
      if (dialog && dialog.open) {
        event.preventDefault();
        if (dialog.id === "character-profile-dialog") closeProfileDialog();
        else dialog.close();
      }
    });
    root.querySelectorAll("dialog").forEach(function (dialog) {
      dialog.addEventListener("cancel", function (event) {
        event.preventDefault();
        if (dialog.id === "character-profile-dialog") closeProfileDialog();
        else dialog.close();
      });
    });
    root.addEventListener("error", handleImageError, true);
  }

  function renderLibrary() {
    const content = root.querySelector("#character-management-content");
    updateWorkspaceNav("library");
    if (!state.projectId) {
      content.innerHTML = '<section class="character-empty"><h2>Choose a project to see its characters</h2>' +
        '<p>Character records belong to a project and will appear here when one is open.</p>' +
        '<a class="button button-secondary" href="#projects">Open Project Library</a></section>';
      return;
    }
    if (state.loadError) {
      content.innerHTML = '<section class="character-storage-error" role="alert"><h2>Character library unavailable</h2>' +
        '<p>' + escapeHtml(state.loadError) + '</p><button class="button button-secondary" type="button" data-character-action="retry">Retry</button></section>';
      return;
    }

    content.innerHTML =
      '<div class="character-library-controls" role="search">' +
        '<label class="character-search"><span class="visually-hidden">Search characters</span>' +
          '<input id="character-search" type="search" placeholder="Search characters..." autocomplete="off" value="' + escapeHtml(state.query) + '"></label>' +
        '<label><span class="visually-hidden">Filter characters by role</span><select id="character-role-filter">' + roleOptions() + '</select></label>' +
        '<label><span class="visually-hidden">Filter characters by story</span><select id="character-story-filter"><option value="">All stories</option>' +
          (state.stories || []).map(function (story) { return '<option value="' + escapeHtml(story.id) + '"' + (state.story === story.id ? " selected" : "") + '>' + escapeHtml(story.title || "Untitled story") + '</option>'; }).join("") + '</select></label>' +
        '<label><span class="visually-hidden">Show active or archived characters</span><select id="character-status-filter">' +
          '<option value="active"' + (state.status === "active" ? " selected" : "") + '>Active characters</option>' +
          '<option value="archived"' + (state.status === "archived" ? " selected" : "") + '>Archived characters</option>' +
          '<option value="all"' + (state.status === "all" ? " selected" : "") + '>All characters</option></select></label>' +
        '<label><span class="visually-hidden">Sort characters</span><select id="character-sort">' +
          '<option value="updated"' + (state.sort === "updated" ? " selected" : "") + '>Recently updated</option>' +
          '<option value="name-asc"' + (state.sort === "name-asc" ? " selected" : "") + '>Name A to Z</option>' +
          '<option value="name-desc"' + (state.sort === "name-desc" ? " selected" : "") + '>Name Z to A</option></select></label>' +
      '</div>' +
      '<div class="character-library-toolbar"><p id="character-result-count" aria-live="polite"></p>' +
        '<div class="character-view-controls" role="group" aria-label="Character presentation">' +
          '<button type="button" data-character-view="grid" aria-pressed="' + (state.view === "grid") + '" class="' + (state.view === "grid" ? "is-active" : "") + '">Grid</button>' +
          '<button type="button" data-character-view="list" aria-pressed="' + (state.view === "list") + '" class="' + (state.view === "list" ? "is-active" : "") + '">List</button></div></div>' +
      '<div class="character-card-grid' + (state.view === "list" ? " is-list" : "") + '" id="character-card-grid"></div>';
    renderCards();
  }

  function roleOptions() {
    const roles = Array.from(new Set(state.characters.map(function (character) {
      return typeof character.role === "string" ? character.role.trim() : "";
    }).filter(Boolean))).sort(function (a, b) { return a.localeCompare(b); });
    return '<option value="">All roles</option>' + roles.map(function (role) {
      return '<option value="' + escapeHtml(role) + '"' + (state.role === role ? " selected" : "") + '>' + escapeHtml(role) + '</option>';
    }).join("");
  }

  function visibleCharacters() {
    const query = state.query.trim().toLocaleLowerCase();
    return state.characters.filter(function (character) {
      const archived = Boolean(character.archivedAt);
      if (state.status === "active" && archived) return false;
      if (state.status === "archived" && !archived) return false;
      if (state.role && character.role !== state.role) return false;
      const story = state.story && (state.stories || []).find(function (item) { return item.id === state.story; });
      if (story && !(story.characterIds || []).includes(character.id)) return false;
      const searchable = [
        character.name, character.description, character.role, character.species,
        character.pronouns, labels(character.tags).join(" "), labels(character.affiliations).join(" ")
      ].join(" ").toLocaleLowerCase();
      return !query || searchable.includes(query);
    }).sort(function (first, second) {
      if (state.sort === "name-asc") return String(first.name || "").localeCompare(String(second.name || ""));
      if (state.sort === "name-desc") return String(second.name || "").localeCompare(String(first.name || ""));
      return String(second.updatedAt || "").localeCompare(String(first.updatedAt || ""));
    });
  }

  function renderCards() {
    const grid = root.querySelector("#character-card-grid");
    if (!grid) return;
    const characters = visibleCharacters();
    const count = root.querySelector("#character-result-count");
    if (count) count.textContent = characters.length + " " + (characters.length === 1 ? "character" : "characters");
    if (!characters.length) {
      const noCharacters = state.characters.length === 0;
      grid.innerHTML = '<section class="character-empty"><h2>' +
        (noCharacters ? "Your cast starts with one name" : "No characters match these filters") +
        '</h2><p>' + (noCharacters
          ? "Create a character with only a name, then add more detail whenever you are ready."
          : "Try another search or filter, or create a new character.") + '</p>' +
        (noCharacters ? '<button class="button button-primary" type="button" data-character-action="create">Create character</button>' :
          '<button class="button button-secondary" type="button" data-character-action="clear-filters">Clear filters</button>') +
        '</section>';
      return;
    }
    grid.innerHTML = characters.map(renderCard).join("");
  }

  function groupForCharacter(characterId) {
    return state.groups.find(function (group) {
      return Array.isArray(group.characterIds) && group.characterIds.includes(characterId);
    }) || null;
  }

  function relationshipCount(characterId) {
    return state.relationships.filter(function (relationship) {
      if (relationship.characterA !== characterId && relationship.characterB !== characterId) return false;
      return state.characters.some(function (character) {
        return character.id === relationship.characterA;
      }) && state.characters.some(function (character) {
        return character.id === relationship.characterB;
      });
    }).length;
  }

  function renderCastWorkspace() {
    const content = root.querySelector("#character-management-content");
    if (!content) return;
    if (state.castDataError) {
      content.innerHTML = '<section class="character-storage-error" role="alert"><h2>Cast data unavailable</h2>' +
        '<p>' + escapeHtml(state.castDataError) + '</p><button class="button button-secondary" type="button" data-character-action="retry">Retry</button></section>';
      updateWorkspaceNav("cast");
      return;
    }
    const query = state.castQuery.trim().toLocaleLowerCase();
    const characters = state.characters.filter(function (character) {
      if (character.archivedAt) return false;
      if (state.castGroup) {
        const group = groupForCharacter(character.id);
        if (state.castGroup === "__none__" ? Boolean(group) : !group || group.id !== state.castGroup) return false;
      }
      const haystack = [character.name, character.description, character.role, labels(character.tags).join(" ")].join(" ").toLocaleLowerCase();
      return !query || haystack.includes(query);
    });
    content.innerHTML =
      '<div class="cast-workspace-heading"><div><p class="story-library-eyebrow">Cast workspace</p>' +
        '<h2 tabindex="-1">Cast</h2><p>Browse the people who bring this project to life.</p></div>' +
        '<button class="button button-primary" type="button" data-character-action="create">Create character</button></div>' +
      '<div class="cast-roster-controls"><label><span class="visually-hidden">Search the cast</span>' +
        '<input id="cast-search" type="search" placeholder="Search characters..." value="' + escapeHtml(state.castQuery) + '"></label>' +
        '<label><span class="visually-hidden">Filter by cast group</span><select id="cast-group-filter">' +
          '<option value="">All groups</option><option value="__none__"' + (state.castGroup === "__none__" ? " selected" : "") + '>No cast group</option>' +
          state.groups.map(function (group) {
            return '<option value="' + escapeHtml(group.id) + '"' + (state.castGroup === group.id ? " selected" : "") + '>' + escapeHtml(group.name || "Unnamed group") + '</option>';
          }).join("") + '</select></label></div>' +
      (characters.length ? '<div class="character-card-grid cast-roster-grid">' + characters.map(function (character) {
        const group = groupForCharacter(character.id);
        const image = imageFor(character);
        return '<article class="character-card cast-roster-card">' +
          '<div class="character-card-portrait">' + (image ? '<img src="' + escapeHtml(image) + '" alt="" data-character-image' + frameStyle(character) + '>' : '') +
            '<span class="character-avatar-fallback" aria-hidden="true"' + (image ? ' hidden' : '') + '>' + initials(character.name) + '</span></div>' +
          '<div class="character-card-body"><h2>' + escapeHtml(character.name || "Unnamed character") + '</h2>' +
            '<p class="character-card-role">' + escapeHtml(character.role || "Role not set") + '</p>' +
            '<p class="character-card-description">' + escapeHtml(character.description || "No description yet.") + '</p>' +
            '<p class="cast-member-meta">' + escapeHtml(group ? group.name : "No cast group") + ' · ' +
              relationshipCount(character.id) + (relationshipCount(character.id) === 1 ? " relationship" : " relationships") + '</p>' +
            '<label class="cast-group-assignment"><span>Cast group</span><select data-cast-assignment="' + escapeHtml(character.id) + '">' +
              '<option value="">No group</option>' + state.groups.map(function (entry) {
                return '<option value="' + escapeHtml(entry.id) + '"' + (group && group.id === entry.id ? " selected" : "") + '>' + escapeHtml(entry.name || "Unnamed group") + '</option>';
              }).join("") + '</select></label>' +
            '<div class="character-card-actions"><button class="button button-quiet" type="button" data-character-action="view-profile" data-character-id="' + escapeHtml(character.id) + '">View profile</button>' +
              '<a class="button button-quiet" href="#project-characters/edit/' + encodeURIComponent(character.id) + '">Edit profile</a>' +
              '<a class="button button-quiet" href="#project-characters/development/' + encodeURIComponent(character.id) + '/timeline">Development</a>' +
              '<button class="button button-quiet" type="button" data-character-action="add-relationship" data-character-id="' + escapeHtml(character.id) + '">Add relationship</button></div>' +
          '</div></article>';
      }).join("") + '</div>' :
      '<section class="character-empty"><h2>' + (state.characters.length ? "No characters match this view" : "Your cast is ready for its first character") +
        '</h2><p>' + (state.characters.length ? "Try another search or remove the cast-group filter." : "Create a character before assigning groups or relationships.") + '</p>' +
        '<button class="button button-primary" type="button" data-character-action="create">Create character</button></section>');
  }

  function dragHandle(character) {
    return '<button type="button" class="drag-handle" aria-label="Drag ' + escapeHtml(character.name || "character") + ' to another group" tabindex="-1">⠿</button>';
  }

  function ungroupedCard() {
    const loose = state.characters.filter(function (character) { return !character.archivedAt && !groupForCharacter(character.id); });
    return '<article class="cast-group-card" data-drop="member" data-group-id=""><header><div><h3>No group</h3><p>Drag a character here to remove it from its group.</p></div></header>' +
      '<div class="cast-group-members">' + loose.map(function (character) {
        return '<span class="cast-member-drag" data-drag="member" data-drag-id="' + escapeHtml(character.id) + '">' + dragHandle(character) + '<span>' + escapeHtml(character.name || "Unnamed character") + '</span></span>';
      }).join("") + '</div></article>';
  }

  document.addEventListener("ft-drop", async function (event) {
    const card = event.target.closest('[data-drop="member"]');
    if (!card) return;
    const id = event.detail.id;
    const target = card.dataset.groupId;
    const current = groupForCharacter(id);
    if ((current ? current.id : "") === target) return;
    const updated = state.groups.map(function (group) {
      const ids = (Array.isArray(group.characterIds) ? group.characterIds : []).filter(function (member) { return member !== id; });
      if (group.id === target) ids.push(id);
      return { ...group, characterIds: ids, updatedAt: new Date().toISOString() };
    });
    if (await persistProjectCollection(CAST_GROUPS_KEY, updated)) {
      state.groups = updated;
      renderGroupsWorkspace();
      showWorkspaceStatus("Character moved.");
    } else {
      showWorkspaceStatus(state.storageError || "The character could not be moved.");
    }
  });

  function renderGroupsWorkspace() {
    const content = root.querySelector("#character-management-content");
    if (!content) return;
    if (state.castDataError) {
      content.innerHTML = '<section class="character-storage-error" role="alert"><h2>Cast group data unavailable</h2>' +
        '<p>' + escapeHtml(state.castDataError) + '</p><button class="button button-secondary" type="button" data-character-action="retry">Retry</button></section>';
      updateWorkspaceNav("groups");
      return;
    }
    content.innerHTML =
      '<div class="cast-workspace-heading"><div><p class="story-library-eyebrow">Cast workspace</p>' +
        '<h2 tabindex="-1">Groups</h2><p>Organize characters by role, family, team, or any grouping that helps.</p></div>' +
        '<button class="button button-primary" type="button" data-character-action="create-group">Create group</button></div>' +
      (state.groups.length ? '<div class="cast-group-grid">' + state.groups.map(function (group) {
        const members = Array.isArray(group.characterIds) ? group.characterIds.map(function (id) {
          return state.characters.find(function (character) { return character.id === id; });
        }).filter(Boolean) : [];
        return '<article class="cast-group-card" data-drop="member" data-group-id="' + escapeHtml(group.id) + '"><header><span class="cast-group-accent" style="background:' + escapeHtml(group.accent || "#4385e8") + '"></span>' +
          '<div><h3>' + escapeHtml(group.name || "Unnamed group") + '</h3><p>' + members.length + (members.length === 1 ? " character" : " characters") + '</p></div></header>' +
          '<p class="cast-group-description">' + escapeHtml(group.description || "No description yet.") + '</p>' +
          (members.length ? '<div class="cast-group-members">' + members.map(function (character) {
            const image = imageFor(character);
            return '<span class="cast-member-drag" data-drag="member" data-drag-id="' + escapeHtml(character.id) + '">' + dragHandle(character) + '<a href="#project-characters/profile/' + encodeURIComponent(character.id) + '" title="Edit ' + escapeHtml(character.name) + '">' +
              '<span class="cast-member-avatar">' + (image ? '<img src="' + escapeHtml(image) + '" alt="" data-character-image' + frameStyle(character) + '>' : '') +
                '<span class="character-avatar-fallback" aria-hidden="true"' + (image ? ' hidden' : '') + '>' + initials(character.name) + '</span></span>' +
              '<span>' + escapeHtml(character.name || "Unnamed character") + '</span></a></span>';
          }).join("") + '</div>' : '<p class="character-muted">This group has no members.</p>') +
          '<div class="cast-group-actions"><button class="button button-quiet" type="button" data-character-action="assign-group" data-group-id="' + escapeHtml(group.id) + '">Assign characters</button>' +
            '<button class="button button-quiet" type="button" data-character-action="edit-group" data-group-id="' + escapeHtml(group.id) + '">Edit</button>' +
            '<button class="button button-quiet" type="button" data-character-action="delete-group" data-group-id="' + escapeHtml(group.id) + '">Delete</button></div>' +
        '</article>';
      }).join("") + ungroupedCard() + '</div>' :
      '<section class="character-empty"><h2>Create a group for this cast</h2><p>Groups organize existing characters without changing their profiles.</p>' +
        '<button class="button button-primary" type="button" data-character-action="create-group">Create group</button></section>');
  }

  function relationshipTypeLabel(relationship) {
    return relationship.type === "Other" && relationship.customType
      ? relationship.customType
      : relationship.type || "Other";
  }

  function relationshipStatusLabel(relationship) {
    return relationship.status === "Custom" && relationship.customStatus
      ? relationship.customStatus
      : relationship.status || "Active";
  }

  function renderRelationshipsWorkspace() {
    const content = root.querySelector("#character-management-content");
    if (!content) return;
    if (state.castDataError) {
      content.innerHTML = '<section class="character-storage-error" role="alert"><h2>Relationship data unavailable</h2>' +
        '<p>' + escapeHtml(state.castDataError) + '</p><button class="button button-secondary" type="button" data-character-action="retry">Retry</button></section>';
      updateWorkspaceNav("relationships");
      return;
    }
    const query = state.relationshipQuery.trim().toLocaleLowerCase();
    const relationships = state.relationships.filter(function (relationship) {
      const first = state.characters.find(function (character) { return character.id === relationship.characterA; });
      const second = state.characters.find(function (character) { return character.id === relationship.characterB; });
      if (!first || !second) return false;
      const haystack = [first.name, second.name, relationship.type, relationship.status, relationship.description, relationship.context]
        .join(" ").toLocaleLowerCase();
      return !query || haystack.includes(query);
    });
    content.innerHTML =
      '<div class="cast-workspace-heading"><div><p class="story-library-eyebrow">Cast workspace</p>' +
        '<h2 tabindex="-1">Relationships</h2><p>Inspect and manage connections between characters.</p></div>' +
        '<button class="button button-primary" type="button" data-character-action="create-relationship">Add relationship</button></div>' +
      '<div class="relationship-workspace-toolbar"><label><span class="visually-hidden">Search relationships</span>' +
        '<input id="relationship-search" type="search" placeholder="Search characters or relationship types..." value="' + escapeHtml(state.relationshipQuery) + '"></label>' +
        '<div class="character-view-controls" role="group" aria-label="Relationship presentation">' +
          '<button type="button" data-relationship-view="map" class="' + (state.relationshipView === "map" ? "is-active" : "") + '" aria-pressed="' + (state.relationshipView === "map") + '">Map</button>' +
          '<button type="button" data-relationship-view="list" class="' + (state.relationshipView === "list" ? "is-active" : "") + '" aria-pressed="' + (state.relationshipView === "list") + '">List</button></div></div>' +
      (relationships.length ? (state.relationshipView === "map" ? renderRelationshipMap(relationships) : renderRelationshipList(relationships)) :
        '<section class="character-empty"><h2>No relationships to show</h2><p>Create a connection between two existing characters to begin mapping the cast.</p>' +
          '<button class="button button-primary" type="button" data-character-action="create-relationship">Add relationship</button></section>');
  }

  function renderRelationshipList(relationships) {
    return '<div class="relationship-list">' + relationships.map(function (relationship) {
      const first = state.characters.find(function (character) { return character.id === relationship.characterA; });
      const second = state.characters.find(function (character) { return character.id === relationship.characterB; });
      return '<article class="relationship-list-item"><div><h3>' + escapeHtml(first.name) + ' · ' + escapeHtml(second.name) + '</h3>' +
        '<p><strong>' + escapeHtml(relationshipTypeLabel(relationship)) + '</strong> · ' + escapeHtml(relationshipStatusLabel(relationship)) + '</p>' +
        '<p class="character-muted">' + escapeHtml(relationship.description || "No description added.") + '</p></div>' +
        '<div class="relationship-list-actions"><a class="button button-quiet" href="#project-characters/profile/' + encodeURIComponent(first.id) + '">Open ' + escapeHtml(first.name) + '</a>' +
          '<a class="button button-quiet" href="#project-characters/profile/' + encodeURIComponent(second.id) + '">Open ' + escapeHtml(second.name) + '</a>' +
          '<button class="button button-quiet" type="button" data-character-action="edit-relationship" data-relationship-id="' + escapeHtml(relationship.id) + '">Edit</button></div></article>';
    }).join("") + '</div>';
  }

  function renderRelationshipMap(relationships) {
    const connectedIds = new Set();
    relationships.forEach(function (relationship) {
      connectedIds.add(relationship.characterA);
      connectedIds.add(relationship.characterB);
    });
    const characters = state.characters.filter(function (character) {
      return !character.archivedAt;
    });
    return '<div class="relationship-map-layout"><div class="relationship-map" aria-label="Character relationship map">' +
      characters.map(function (character) {
        const image = imageFor(character);
        return '<button type="button" class="relationship-node" data-character-action="show-character-connections" data-character-id="' + escapeHtml(character.id) + '">' +
          '<span class="relationship-node-avatar">' + (image ? '<img src="' + escapeHtml(image) + '" alt="" data-character-image' + frameStyle(character) + '>' : '') +
            '<span class="character-avatar-fallback" aria-hidden="true"' + (image ? ' hidden' : '') + '>' + initials(character.name) + '</span></span>' +
          '<span>' + escapeHtml(character.name || "Unnamed character") + '</span></button>';
      }).join("") +
      '</div><aside class="relationship-map-connections" id="relationship-map-connections"><h3>Select a character or relationship</h3>' +
        '<p class="character-muted">Choose a node to see that character’s connections.</p></aside></div>' +
      '<div class="relationship-map-lines" aria-label="Relationship connections">' + relationships.map(function (relationship) {
        const first = state.characters.find(function (character) { return character.id === relationship.characterA; });
        const second = state.characters.find(function (character) { return character.id === relationship.characterB; });
        if (!first || !second) return "";
        return '<button type="button" data-character-action="edit-relationship" data-relationship-id="' + escapeHtml(relationship.id) + '">' +
          '<strong>' + escapeHtml(relationshipTypeLabel(relationship)) + '</strong><span>' +
          escapeHtml(first.name) + ' · ' + escapeHtml(second.name) + '</span></button>';
      }).join("") + '</div>';
  }

  function renderCard(character) {
    const id = typeof character.id === "string" ? character.id : "";
    const image = imageFor(character);
    const tags = labels(character.tags).concat(labels(character.affiliations)).slice(0, 3);
    const metadata = tags.map(function (tag) {
      return '<span class="character-tag">' + escapeHtml(tag) + '</span>';
    }).join("");
    return '<article class="character-card">' +
      '<div class="character-card-portrait">' + (image
        ? '<img src="' + escapeHtml(image) + '" alt="" data-character-image' + frameStyle(character) + '>'
        : '') + '<span class="character-avatar-fallback" aria-hidden="true"' + (image ? ' hidden' : '') + '>' + initials(character.name) + '</span></div>' +
      '<div class="character-card-body">' +
        (character.archivedAt ? '<span class="character-status-badge">Archived</span>' : '') +
        '<h2>' + escapeHtml(character.name || "Unnamed character") + '</h2>' +
        '<p class="character-card-role">' + escapeHtml(character.role || "Role not set") + '</p>' +
        '<p class="character-card-description">' + escapeHtml(character.description || "No description yet.") + '</p>' +
        (metadata ? '<div class="character-tag-list">' + metadata + '</div>' : '') +
        '<div class="character-card-actions">' +
          (id ? '<button class="button button-quiet" type="button" data-character-action="view-profile" data-character-id="' + escapeHtml(id) + '">View profile</button>' +
            '<a class="button button-quiet" href="#project-characters/edit/' + encodeURIComponent(id) + '">Edit profile</a>' +
            '<a class="button button-quiet" href="#project-characters/development/' + encodeURIComponent(id) + '/timeline">Development</a>' :
            '<button class="button button-secondary" type="button" disabled>Profile unavailable</button>') +
        '</div>' +
      '</div></article>';
  }

  function initials(name) {
    const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    return escapeHtml(parts.slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "?");
  }

  function arrayValue(character, key) {
    return labels(character && character[key]).join(", ");
  }

  // Development shortcuts with record counts, shown on the profile and in the editor.
  function developmentSection(id) {
    const base = "#project-characters/development/" + encodeURIComponent(id) + "/";
    return '<div class="character-development-summary"><h3>Character development</h3><div>' +
      [["timeline", "Timeline"], ["snapshots", "Snapshots"], ["arcs", "Character Arcs"]].map(function (item) {
        let count = 0;
        try {
          const records = projectLibrary().readProject(state.projectId, "FictionTales.character-" + item[0] + ".v1", []);
          count = Array.isArray(records) ? records.filter(function (record) { return record.characterId === id; }).length : 0;
        } catch (error) {
          count = 0;
        }
        return '<a href="' + base + item[0] + '"><strong>' + count + '</strong> ' + item[1] + '</a>';
      }).join("") + '</div></div>';
  }

  function renderEditor(character) {
    const content = root.querySelector("#character-management-content");
    if (!content) return;
    state.editorRoute = location.hash;
    state.editingId = character && typeof character.id === "string" ? character.id : "";
    state.activeSection = state.activeSection || "identity";
    const image = character ? imageFor(character) : "";
    const sections = [
      ["identity", "Identity"],
      ["personality", "Personality"],
      ["appearance", "Appearance"],
      ["background", "Background"],
      ["goals", "Goals and Motivations"],
      ["voice", "Voice and Behavior"],
      ["notes", "Creator Notes"]
    ];
    content.innerHTML =
      '<form class="character-profile-editor" id="character-editor-form">' +
        '<header class="character-editor-header">' +
          '<div class="character-editor-heading"><a class="character-editor-back" href="#project-characters" data-character-action="back">← Character Library</a>' +
            '<p class="story-library-eyebrow">' + (character ? "Editing character" : "New character") + '</p>' +
            '<h2 id="character-editor-title" tabindex="-1">' + escapeHtml(character && character.name ? character.name : "Create a character") + '</h2>' +
            '<p class="character-save-status" id="character-save-status"><span aria-hidden="true"></span>' +
              (character ? "Saved profile" : "New profile") + '</p></div>' +
          '<div class="character-editor-actions">' + ""+
            '<button class="button button-secondary" type="button" data-character-action="cancel-editor">Cancel</button>' +
            '<button class="button button-primary" type="submit" id="character-save-button">' + (character ? "Save changes" : "Save character") + '</button></div>' +
        '</header>' +
        (character ? developmentSection(character.id) : '<p class="character-development-note">Character development opens after you save this character.</p>') +
        '<div class="character-editor-layout">' +
          '<aside class="character-editor-sidebar" aria-label="Profile sections">' +
            '<nav>' + sections.map(function (section) {
              return '<button type="button" data-character-section="' + section[0] + '" class="' +
                (state.activeSection === section[0] ? "is-active" : "") + '" aria-current="' +
                (state.activeSection === section[0] ? "page" : "false") + '">' + section[1] + '</button>';
            }).join("") + '</nav>' +
            '<div class="character-completeness" id="character-completeness"></div>' +
          '</aside>' +
          '<label class="character-mobile-section"><span>Profile section</span><select id="character-mobile-section">' +
            sections.map(function (section) {
              return '<option value="' + section[0] + '"' + (state.activeSection === section[0] ? " selected" : "") + '>' + section[1] + '</option>';
            }).join("") + '</select></label>' +
          '<div class="character-editor-panels">' +
            renderIdentityPanel(character, image) +
            renderPersonalityPanel(character) +
            renderAppearancePanel(character, image) +
            renderBackgroundPanel(character) +
            renderGoalsPanel(character) +
            renderVoicePanel(character) +
            renderNotesPanel(character) +
            '<p class="character-form-error" id="character-form-error" role="alert" hidden></p>' +
          '</div>' +
        '</div>' +
      '</form>';
    updateCompleteness();
    showSection(state.activeSection);
  }

  function fieldValue(value) {
    return escapeHtml(value == null ? "" : value);
  }

  function textField(id, label, value, options) {
    const settings = options || {};
    return '<label class="character-field' + (settings.wide ? " character-field-wide" : "") + '">' +
      '<span>' + escapeHtml(label) + (settings.optional ? ' <small>Optional</small>' : "") + '</span>' +
      '<input id="' + id + '" name="' + id + '" type="' + (settings.type || "text") + '"' +
      (settings.required ? " required" : "") +
      (settings.maxLength ? ' maxlength="' + settings.maxLength + '"' : "") +
      (settings.placeholder ? ' placeholder="' + escapeHtml(settings.placeholder) + '"' : "") +
      ' value="' + fieldValue(value) + '"></label>';
  }

  function textArea(id, label, value, options) {
    const settings = options || {};
    return '<label class="character-field' + (settings.wide ? " character-field-wide" : "") + '">' +
      '<span>' + escapeHtml(label) + (settings.optional ? ' <small>Optional</small>' : "") + '</span>' +
      '<textarea id="' + id + '" name="' + id + '" rows="' + (settings.rows || 4) + '"' +
      (settings.maxLength ? ' maxlength="' + settings.maxLength + '"' : "") +
      (settings.placeholder ? ' placeholder="' + escapeHtml(settings.placeholder) + '"' : "") +
      '>' + fieldValue(value) + '</textarea></label>';
  }

  function panel(section, title, introduction, fields) {
    return '<section class="character-editor-panel" data-character-panel="' + section + '"' +
      (state.activeSection === section ? "" : ' hidden') + '>' +
      '<div class="character-editor-panel-heading"><h3>' + escapeHtml(title) + '</h3><p>' + escapeHtml(introduction) + '</p></div>' +
      '<div class="character-field-grid">' + fields + '</div></section>';
  }

  function renderIdentityPanel(character) {
    return panel("identity", "Identity", "Give this character a clear place in the cast.",
      textField("character-name", "Character name", character && character.name, { required: true, maxLength: 120, placeholder: "For example, Mara Venn", wide: true }) +
      textArea("character-description", "Short introduction", character && character.description, { maxLength: 360, rows: 3, wide: true, optional: true, placeholder: "A brief description readers or authors will recognize." }) +
      textField("character-role", "Character role", character && character.role, { maxLength: 100, placeholder: "For example, coastal cartographer", optional: true }) +
      textField("character-type", "Character type", character && (character.characterType || character.type), { maxLength: 100, placeholder: "For example, protagonist or recurring ally", optional: true }) +
      textField("character-age", "Age or age range", character && character.age, { maxLength: 100, placeholder: "For example, mid twenties", optional: true }) +
      textField("character-pronouns", "Pronouns", character && character.pronouns, { maxLength: 100, placeholder: "For example, she / her", optional: true }) +
      textField("character-species", "Species or origin type", character && character.species, { maxLength: 100, placeholder: "For example, human or forest spirit", optional: true }) +
      textField("character-tags", "Tags or keywords", arrayValue(character, "tags"), { maxLength: 300, placeholder: "Separate entries with commas", optional: true, wide: true }));
  }

  function renderPersonalityPanel(character) {
    return panel("personality", "Personality", "Describe the patterns that make this character feel consistent and human.",
      textArea("character-traits", "Core personality traits", arrayValue(character, "traits"), { wide: true, rows: 3, optional: true, placeholder: "Observant, patient, stubborn" }) +
      textArea("character-strengths", "Strengths", character && (character.strengths || character.positiveTraits), { optional: true }) +
      textArea("character-flaws", "Flaws or limitations", character && (character.flaws || character.limitations), { optional: true }) +
      textArea("character-values", "Values and beliefs", character && character.values, { optional: true }) +
      textArea("character-habits", "Habits and tendencies", character && character.habits, { optional: true }) +
      textArea("character-fears", "Fears or concerns", character && (character.fears || character.fear), { optional: true }) +
      textArea("character-social", "Social behavior", character && (character.socialBehavior || character.social), { optional: true, wide: true }));
  }

  function renderAppearancePanel(character, image) {
    return panel("appearance", "Appearance", "Build a visual reference for the character.",
      '<div class="character-portrait-editor character-field-wide">' +
        '<div class="character-profile-portrait">' + (image ? '<img src="' + escapeHtml(image) + '" alt="" data-character-image' + frameStyle(character) + '>' : '') +
          '<span class="character-avatar-fallback" aria-hidden="true"' + (image ? ' hidden' : '') + '>' +
          initials(character && character.name) + '</span></div>' +
        '<div><label for="character-portrait">Portrait image URL <small>Optional</small></label>' +
          '<input id="character-portrait" name="character-portrait" type="text" value="' +
          escapeHtml(image) + '" placeholder="https://...">' +
          '<div class="character-portrait-actions"><button class="button button-secondary" type="button" data-character-action="remove-portrait">Remove image</button></div>' +
          [["portraitZoom", "Zoom", 100, 300], ["portraitX", "Horizontal position", 0, 100], ["portraitY", "Vertical position", 0, 100]].map(function (slider) {
            return '<label class="portrait-slider">' + slider[1] + '<input type="range" data-portrait-frame="' + slider[0] + '" min="' + slider[2] + '" max="' + slider[3] + '" value="' + framing(character)[slider[0]] + '"></label>';
          }).join("") +
          '<button class="button button-quiet" type="button" data-character-action="reset-framing">Reset framing</button></div>' +
      '</div>' +
      textArea("character-physical", "Physical description", character && (character.physicalDescription || character.appearance), { optional: true, wide: true }) +
      textArea("character-distinctive", "Distinctive features", character && character.distinctiveFeatures, { optional: true }) +
      textArea("character-clothing", "Clothing or style", character && (character.clothing || character.clothingStyle), { optional: true }) +
      textArea("character-visual", "Other visual details", character && character.visualDetails, { optional: true, wide: true }));
  }

  function renderBackgroundPanel(character) {
    return panel("background", "Background", "Capture the history that explains how the character arrived at this point.",
      textArea("character-origin", "Origin and upbringing", character && (character.origin || character.upbringing), { optional: true }) +
      textArea("character-past-events", "Important past events", character && character.pastEvents, { optional: true }) +
      textArea("character-family", "Family and personal background", character && (character.family || character.familyBackground), { optional: true }) +
      textArea("character-experience", "Previous experiences", character && character.previousExperiences, { optional: true }) +
      textArea("character-affiliations", "Important affiliations", arrayValue(character, "affiliations"), { optional: true }) +
      textArea("character-history", "Other relevant history", character && (character.history || character.background), { optional: true, wide: true }));
  }

  function renderGoalsPanel(character) {
    return panel("goals", "Goals and Motivations", "Make it easier to keep choices and decisions true to the character.",
      textArea("character-primary-goal", "Primary goal", character && (character.primaryGoal || character.goal), { optional: true, wide: true }) +
      textArea("character-motivations", "Personal motivations", character && character.motivations, { optional: true }) +
      textArea("character-priorities", "Current priorities", character && character.currentPriorities, { optional: true }) +
      textArea("character-internal-conflict", "Internal conflicts", character && character.internalConflicts, { optional: true }) +
      textArea("character-obstacles", "External obstacles", character && (character.obstacles || character.externalObstacles), { optional: true }) +
      textArea("character-ambitions", "Important ambitions", character && character.ambitions, { optional: true, wide: true }));
  }

  function renderVoicePanel(character) {
    return panel("voice", "Voice and Behavior", "Keep dialogue and recurring mannerisms easy to reference while writing.",
      textArea("character-speaking-style", "Speaking style", character && character.speakingStyle, { optional: true }) +
      textArea("character-tone", "Typical tone", character && character.typicalTone, { optional: true }) +
      textArea("character-communication", "Communication habits", character && character.communicationHabits, { optional: true }) +
      textArea("character-expressions", "Common expressions or vocabulary", character && character.expressions, { optional: true }) +
      textArea("character-mannerisms", "Behavioral mannerisms", character && character.mannerisms, { optional: true }) +
      textArea("character-dialogue", "Optional sample dialogue", character && character.sampleDialogue, { optional: true, wide: true }));
  }

  function renderNotesPanel(character) {
    return panel("notes", "Creator Notes", "Private reminders and development ideas. These notes are not included in public exports.",
      textArea("character-creator-notes", "Private character notes", character && character.creatorNotes, { optional: true, wide: true, rows: 10, placeholder: "Ideas to revisit, unresolved details, or reminders for future scenes." }));
  }

  function profileCardMarkup(id) {
    const character = state.characters.find(function (record) { return record.id === id; });
    if (!character) {
      return '<section class="character-empty"><h2>Character not available</h2>' +
        '<p>This profile may have been removed or its saved identifier is unavailable. No character data was changed.</p>' +
        '<a class="button button-secondary" href="#project-characters">Return to Character Library</a></section>';
    }

    const image = imageFor(character);
    const storyResult = state.stories && state.stories.filter(function (story) {
      return Array.isArray(story.characterIds) && story.characterIds.includes(id);
    });
    const details = [
      ["Pronouns", character.pronouns],
      ["Age", character.age],
      ["Species", character.species],
      ["Affiliations", labels(character.affiliations).join(", ")],
      ["Tags", labels(character.tags).join(", ")]
    ].filter(function (item) { return typeof item[1] === "string" && item[1].trim(); });
    const groups = readCastGroups(id);
    return '<article class="character-profile-card">' +
        '<div class="character-profile-portrait">' + (image
          ? '<img src="' + escapeHtml(image) + '" alt="" data-character-image' + frameStyle(character) + '>'
          : '') + '<span class="character-avatar-fallback" aria-hidden="true"' + (image ? ' hidden' : '') + '>' + initials(character.name) + '</span></div>' +
        '<div class="character-profile-main"><p class="story-library-eyebrow">Character overview</p>' +
          (character.archivedAt ? '<span class="character-status-badge">Archived</span>' : '') +
          '<h2 tabindex="-1">' + escapeHtml(character.name || "Unnamed character") + '</h2>' +
          '<p class="character-profile-role">' + escapeHtml(character.role || "Role not set") + '</p>' +
          '<p class="character-profile-description">' + escapeHtml(character.description || "No description has been added yet.") + '</p>' +
          developmentSection(id) +
          (details.length ? '<dl class="character-profile-details">' + details.map(function (item) {
            return '<div><dt>' + escapeHtml(item[0]) + '</dt><dd>' + escapeHtml(item[1]) + '</dd></div>';
          }).join("") + '</dl>' : '<p class="character-muted">No additional profile details have been added.</p>') +
          '<div class="character-profile-connections"><h3>Connected stories</h3>' +
            (storyResult === null ? '<p class="character-muted">Story links could not be loaded. Retry from the library to check again.</p>' :
              storyResult.length ? '<ul>' + storyResult.map(function (story) {
                return '<li>' + escapeHtml(story.title || story.name || "Untitled story") + '</li>';
              }).join("") + '</ul>' : '<p class="character-muted">No story links are recorded for this character.</p>') +
          '</div>' +
          '<div class="character-profile-connections"><h3>Cast group</h3><p class="character-muted">' +
            escapeHtml(groups) + '</p></div>' +
          '<div class="character-profile-connections"><h3>Relationships</h3>' +
            renderProfileRelationshipSummary(id) +
          '</div>' +
          '<div class="character-profile-connections"><h3>World connections</h3>' +
            renderCharacterWorldConnections(id) +
          '</div>' +
          '<div class="character-profile-actions"><button class="button button-primary" type="button" data-character-action="edit" data-character-id="' + escapeHtml(id) + '">Edit profile</button>' +
            '<a class="button button-secondary" href="#project-characters/development/' + encodeURIComponent(id) + '/export">Export sheet</a>' +
            '<button class="button button-secondary" type="button" data-character-action="' + (character.archivedAt ? "restore" : "archive") + '" data-character-id="' + escapeHtml(id) + '">' +
              (character.archivedAt ? "Restore to library" : "Archive character") + '</button></div>' +
        '</div>' +
      '</article>';
  }

  // Only real records: links saved elsewhere, plus chapters that use the character's full name.
  function renderAppearances(character) {
    const service = window.FictionTaleProjectLibrary;
    const projectId = service.getActiveProjectId();
    const read = function (key, fallback) { return service.readProject(projectId, "FictionTales." + key + ".v1", fallback); };
    const list = function (value) { return Array.isArray(value) ? value : []; };
    const linked = function (record) { return list(record.characterIds).includes(character.id); };
    const item = function (route, label) { return '<li><a href="' + route + '">' + escapeHtml(label) + '</a></li>'; };
    const name = String(character.name || "").trim();
    const pattern = name.length < 3 ? null : new RegExp("(^|[^\\p{L}\\p{N}])" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}])", "iu");
    const chapters = !pattern || !window.FictionTaleStories ? [] : list(read("stories", [])).flatMap(function (story) {
      return window.FictionTaleStories.chapters(story).filter(function (chapter) {
        return pattern.test(String(chapter.body || "").replace(/<[^>]*>/g, " "));
      }).map(function (chapter) {
        return item("#project-stories/" + encodeURIComponent(story.id) + "/writing/" + encodeURIComponent(chapter.chapterId),
          (story.title || "Untitled story") + ": " + (chapter.title || "Untitled chapter"));
      });
    });
    const planning = read("planning", {}) || {};
    const groups = [
      ["Named in chapters", chapters],
      ["Places", list(read("places", [])).filter(function (p) { return !p.archivedAt && linked(p); }).map(function (p) {
        return item("#project-worldbuilding/place/" + encodeURIComponent(p.id), p.name || "Unnamed place");
      })],
      ["Timeline events", list(planning.events).filter(linked).map(function (e) { return item("#project-planning/timeline", e.title || "Untitled event"); })],
      ["Point of view in scenes", list(planning.sceneCards).filter(function (c) { return c.povId === character.id; }).map(function (c) {
        return item("#project-planning/scenes", c.title || "Untitled scene");
      })]
    ].filter(function (group) { return group[1].length; });
    return '<section class="character-appearances"><h3>Appearances</h3>' + (groups.length
      ? groups.map(function (group) { return '<h4>' + group[0] + '</h4><ul>' + group[1].join("") + '</ul>'; }).join("")
      : '<p class="character-muted">No chapters, places, events or scenes include this character yet.</p>') + '</section>';
  }

  function renderProfile(id) {
    const content = root.querySelector("#character-management-content");
    updateWorkspaceNav("library");
    const character = state.characters.find(function (record) { return record.id === id; });
    content.innerHTML = character
      ? '<div class="character-profile-topline"><a href="#project-characters">← Character Library</a>' +
          (character.archivedAt ? '<span class="character-status-badge">Archived</span>' : '') + '</div>' + profileCardMarkup(id) + renderAppearances(character)
      : profileCardMarkup(id);
  }

  function openProfileDialog(id) {
    const dialog = root.querySelector("#character-profile-dialog");
    const content = root.querySelector("#character-profile-dialog-content");
    if (!dialog || !content) return;
    content.innerHTML = profileCardMarkup(id);
    state.profileOpener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    const heading = dialog.querySelector(".character-profile-main h2");
    if (heading) heading.focus();
    else dialog.querySelector("[data-character-action=close-profile]")?.focus();
  }

  function closeProfileDialog() {
    const dialog = root.querySelector("#character-profile-dialog");
    if (dialog && dialog.open) dialog.close();
    const opener = state.profileOpener;
    state.profileOpener = null;
    if (opener && opener.isConnected && typeof opener.focus === "function") opener.focus();
  }

  function renderCharacterWorldConnections(characterId) {
    const connections = state.worldConnections.filter(function (connection) {
      return (connection.sourceType === "character" && connection.sourceId === characterId) ||
        (connection.targetType === "character" && connection.targetId === characterId);
    });
    if (!connections.length) return '<p class="character-muted">No world connections recorded.</p>';
    return '<ul>' + connections.map(function (connection) {
      const otherType = connection.sourceType === "character" && connection.sourceId === characterId
        ? connection.targetType : connection.sourceType;
      const otherId = connection.sourceType === "character" && connection.sourceId === characterId
        ? connection.targetId : connection.sourceId;
      const collection = otherType === "place" ? state.places : otherType === "entry" ? state.worldEntries : state.stories;
      const record = Array.isArray(collection) ? collection.find(function (item) { return item.id === otherId; }) : null;
      const name = record ? (record.name || record.title || "Unnamed record") : "Unavailable " + otherType;
      const route = otherType === "place" ? "#project-worldbuilding/place/" + encodeURIComponent(otherId)
        : otherType === "entry" ? "#project-worldbuilding/entry/" + encodeURIComponent(otherId)
        : otherType === "story" ? "#project-stories/" + encodeURIComponent(otherId)
        : "";
      return '<li>' + (route ? '<a href="' + route + '">' : '<span>') + escapeHtml(name) +
        (route ? '</a>' : '</span>') + ' · ' + escapeHtml(connection.label || "Related to") + '</li>';
    }).join("") + '</ul>';
  }

  function renderProfileRelationshipSummary(characterId) {
    const relationships = state.relationships.filter(function (relationship) {
      if (relationship.characterA !== characterId && relationship.characterB !== characterId) return false;
      const firstExists = state.characters.some(function (character) { return character.id === relationship.characterA; });
      const secondExists = state.characters.some(function (character) { return character.id === relationship.characterB; });
      return firstExists && secondExists;
    });
    if (!relationships.length) {
      return '<p class="character-muted">No relationships recorded.</p>' +
        '<div class="character-profile-actions"><button class="button button-secondary" type="button" data-character-action="add-relationship" data-character-id="' +
        escapeHtml(characterId) + '">Add relationship</button></div>';
    }
    return '<ul>' + relationships.slice(0, 4).map(function (relationship) {
      const otherId = relationship.characterA === characterId ? relationship.characterB : relationship.characterA;
      const other = state.characters.find(function (character) { return character.id === otherId; });
      return '<li><button class="character-inline-link" type="button" data-character-action="edit-relationship" data-relationship-id="' +
        escapeHtml(relationship.id) + '">' + escapeHtml(other ? other.name : "Unavailable character") + ' · ' +
        escapeHtml(relationshipTypeLabel(relationship)) + '</button></li>';
    }).join("") + '</ul>' +
      '<div class="character-profile-actions"><a class="button button-secondary" href="#project-characters/relationships">View all relationships</a>' +
      '<a class="button button-secondary" href="#project-characters/development/' + encodeURIComponent(characterId) + '/relationship-history">Relationship history</a>' +
      '<button class="button button-secondary" type="button" data-character-action="add-relationship" data-character-id="' +
      escapeHtml(characterId) + '">Add relationship</button></div>';
  }

  function openGroupEditor(group) {
    state.editingGroupId = group ? group.id : "";
    const dialog = root.querySelector("#character-group-dialog");
    root.querySelector("#character-group-title").textContent = group ? "Edit group" : "Create group";
    root.querySelector("#character-group-name").value = group ? group.name || "" : "";
    root.querySelector("#character-group-description").value = group ? group.description || "" : "";
    root.querySelector("#character-group-accent").value = group && group.accent ? group.accent : "#4385e8";
    root.querySelector("#character-group-error").hidden = true;
    dialog.showModal();
    root.querySelector("#character-group-name").focus();
  }

  async function saveGroup(event) {
    event.preventDefault();
    const name = root.querySelector("#character-group-name").value.trim();
    if (!name) {
      const error = root.querySelector("#character-group-error");
      error.textContent = "Enter a group name.";
      error.hidden = false;
      return;
    }
    const now = new Date().toISOString();
    let updated;
    if (state.editingGroupId) {
      updated = state.groups.map(function (group) {
        if (group.id !== state.editingGroupId) return group;
        return { ...group, name: name, description: root.querySelector("#character-group-description").value.trim(),
          accent: root.querySelector("#character-group-accent").value, updatedAt: now };
      });
    } else {
      updated = state.groups.concat({
        id: createId("cast"),
        name: name,
        description: root.querySelector("#character-group-description").value.trim(),
        accent: root.querySelector("#character-group-accent").value,
        characterIds: [],
        createdAt: now,
        updatedAt: now
      });
    }
    if (await persistProjectCollection(CAST_GROUPS_KEY, updated)) {
      state.groups = updated;
      root.querySelector("#character-group-dialog").close();
      renderGroupsWorkspace();
      showWorkspaceStatus(state.editingGroupId ? "Cast group updated." : "Cast group created.");
      state.editingGroupId = "";
    } else {
      const error = root.querySelector("#character-group-error");
      error.textContent = state.storageError || "The group could not be saved.";
      error.hidden = false;
    }
  }

  async function deleteGroup(groupId) {
    const group = state.groups.find(function (entry) { return entry.id === groupId; });
    if (!group) return;
    if (!window.confirm('Delete "' + (group.name || "this group") + '"? Its characters will remain in the cast.')) return;
    const updated = state.groups.filter(function (entry) { return entry.id !== groupId; });
    if (await persistProjectCollection(CAST_GROUPS_KEY, updated)) {
      state.groups = updated;
      state.castGroup = "";
      renderGroupsWorkspace();
      showWorkspaceStatus("Cast group deleted. Character profiles were preserved.");
    } else {
      showWorkspaceStatus(state.storageError || "The cast group could not be deleted.");
    }
  }

  function openAssignGroup(groupId) {
    const group = state.groups.find(function (entry) { return entry.id === groupId; });
    if (!group) return;
    const selected = Array.isArray(group.characterIds) ? group.characterIds : [];
    const content = root.querySelector("#character-management-content");
    content.innerHTML =
      '<div class="cast-workspace-heading"><div><p class="story-library-eyebrow">Assign to ' + escapeHtml(group.name || "Unnamed group") + '</p>' +
        '<h2 tabindex="-1">Choose characters</h2></div><button class="button button-secondary" type="button" data-character-action="back-groups">Back to Groups</button></div>' +
      '<form id="character-group-assignment-form" class="cast-assignment-panel">' +
        (state.characters.filter(function (character) { return !character.archivedAt; }).map(function (character) {
          return '<label class="cast-assignment-choice"><input type="checkbox" name="group-character" value="' + escapeHtml(character.id) + '"' +
            (selected.includes(character.id) ? " checked" : "") + '> ' +
            '<span>' + escapeHtml(character.name || "Unnamed character") + '<small>' + escapeHtml(character.role || "Role not set") + '</small></span></label>';
        }).join("") || '<p class="character-muted">Create a character before assigning group membership.</p>') +
        '<div class="cast-group-actions"><button class="button button-primary" type="submit" data-group-id="' + escapeHtml(group.id) + '">Save assignments</button></div>' +
      '</form>';
  }

  function openRelationshipEditor(relationship, firstCharacterId) {
    state.editingRelationshipId = relationship ? relationship.id : "";
    const dialog = root.querySelector("#character-relationship-dialog");
    const first = root.querySelector("#relationship-character-a");
    const second = root.querySelector("#relationship-character-b");
    const characters = state.characters.filter(function (character) { return !character.archivedAt; });
    const options = characters.map(function (character) {
      return '<option value="' + escapeHtml(character.id) + '">' + escapeHtml(character.name || "Unnamed character") + '</option>';
    }).join("");
    first.innerHTML = '<option value="">Choose a character</option>' + options;
    second.innerHTML = '<option value="">Choose a character</option>' + options;
    root.querySelector("#character-relationship-title").textContent = relationship ? "Edit relationship" : "Add relationship";
    first.value = relationship ? relationship.characterA : firstCharacterId || "";
    second.value = relationship ? relationship.characterB : "";
    root.querySelector("#relationship-type").value = relationship && relationship.type ? relationship.type : "Friendship";
    root.querySelector("#relationship-status").value = relationship && relationship.status ? relationship.status : "Active";
    root.querySelector("#relationship-direction").value = relationship && relationship.direction ? relationship.direction : "mutual";
    root.querySelector("#relationship-description").value = relationship ? relationship.description || "" : "";
    root.querySelector("#relationship-custom-type").value = relationship ? relationship.customType || "" : "";
    root.querySelector("#relationship-custom-status").value = relationship ? relationship.customStatus || "" : "";
    root.querySelector("#character-relationship-error").hidden = true;
    root.querySelector("#relationship-delete-button").hidden = !relationship;
    root.querySelector("#relationship-history-button").hidden = !relationship;
    dialog.showModal();
  }

  async function deleteRelationship(relationshipId) {
    if (!relationshipId) return;
    if (!window.confirm("Remove this current relationship? Both character profiles and historical relationship entries will remain available.")) return;
    const updated = state.relationships.filter(function (relationship) { return relationship.id !== relationshipId; });
    if (await persistProjectCollection(RELATIONSHIPS_KEY, updated)) {
      state.relationships = updated;
      root.querySelector("#character-relationship-dialog").close();
      renderRelationshipsWorkspace();
      showWorkspaceStatus("Relationship removed.");
      state.editingRelationshipId = "";
    } else {
      showWorkspaceStatus(state.storageError || "The relationship could not be removed.");
    }
  }

  async function saveRelationship(event) {
    event.preventDefault();
    const characterA = root.querySelector("#relationship-character-a").value;
    const characterB = root.querySelector("#relationship-character-b").value;
    const error = root.querySelector("#character-relationship-error");
    if (!characterA || !characterB) {
      error.textContent = "Choose both characters.";
      error.hidden = false;
      return;
    }
    if (characterA === characterB) {
      error.textContent = "A character cannot have a relationship with itself.";
      error.hidden = false;
      return;
    }
    const validIds = new Set(state.characters.map(function (character) { return character.id; }));
    if (!validIds.has(characterA) || !validIds.has(characterB)) {
      error.textContent = "Choose two existing characters.";
      error.hidden = false;
      return;
    }
    const type = root.querySelector("#relationship-type").value;
    const status = root.querySelector("#relationship-status").value;
    const direction = root.querySelector("#relationship-direction").value;
    const description = root.querySelector("#relationship-description").value.trim();
    const customType = root.querySelector("#relationship-custom-type").value.trim();
    const customStatus = root.querySelector("#relationship-custom-status").value.trim();
    const duplicate = state.relationships.some(function (relationship) {
      if (state.editingRelationshipId && relationship.id === state.editingRelationshipId) return false;
      const pair = [relationship.characterA, relationship.characterB].sort().join("|");
      const nextPair = [characterA, characterB].sort().join("|");
      return pair === nextPair && relationship.type === type &&
        (type !== "Other" || (relationship.customType || "") === customType);
    });
    if (duplicate) {
      error.textContent = "A matching relationship already exists for this pair.";
      error.hidden = false;
      return;
    }
    const now = new Date().toISOString();
    let updated;
    if (state.editingRelationshipId) {
      updated = state.relationships.map(function (relationship) {
        if (relationship.id !== state.editingRelationshipId) return relationship;
        return { ...relationship, characterA: characterA, characterB: characterB, type: type, status: status,
          direction: direction, description: description, customType: customType, customStatus: customStatus, updatedAt: now };
      });
    } else {
      updated = state.relationships.concat({
        id: createId("relationship"),
        characterA: characterA,
        characterB: characterB,
        type: type,
        status: status,
        direction: direction,
        description: description,
        customType: customType,
        customStatus: customStatus,
        createdAt: now,
        updatedAt: now
      });
    }
    if (await persistProjectCollection(RELATIONSHIPS_KEY, updated)) {
      state.relationships = updated;
      root.querySelector("#character-relationship-dialog").close();
      renderRelationshipsWorkspace();
      showWorkspaceStatus(state.editingRelationshipId ? "Relationship updated." : "Relationship created.");
      state.editingRelationshipId = "";
    } else {
      error.textContent = state.storageError || "The relationship could not be saved.";
      error.hidden = false;
    }
  }

  function showCharacterConnections(characterId) {
    const character = state.characters.find(function (entry) { return entry.id === characterId; });
    const panel = root.querySelector("#relationship-map-connections");
    if (!character || !panel) return;
    const connections = state.relationships.filter(function (relationship) {
      return relationship.characterA === characterId || relationship.characterB === characterId;
    });
    panel.innerHTML = '<h3>' + escapeHtml(character.name) + '</h3>' +
      (connections.length ? connections.map(function (relationship) {
        const otherId = relationship.characterA === characterId ? relationship.characterB : relationship.characterA;
        const other = state.characters.find(function (entry) { return entry.id === otherId; });
        return '<button class="relationship-map-detail" type="button" data-character-action="edit-relationship" data-relationship-id="' +
          escapeHtml(relationship.id) + '"><strong>' + escapeHtml(relationshipTypeLabel(relationship)) + '</strong>' +
          '<span>' + escapeHtml(other ? other.name : "Unavailable character") + ' · ' + escapeHtml(relationshipStatusLabel(relationship)) + '</span></button>';
      }).join("") : '<p class="character-muted">This character has no relationships yet.</p>') +
      '<a class="button button-secondary" href="#project-characters/profile/' + encodeURIComponent(characterId) + '">Open profile</a>';
  }

  function readCastGroups(id) {
    const service = projectLibrary();
    if (!service || !state.projectId) return "Cast group details unavailable.";
    try {
      const groups = readCollection(service, state.projectId, CAST_GROUPS_KEY, []);
      if (!Array.isArray(groups)) return "Cast group details are stored in an unsupported format.";
      const group = groups.find(function (entry) {
        return entry && Array.isArray(entry.characterIds) && entry.characterIds.includes(id);
      });
      return group ? group.name || "Unnamed group" : "Not assigned to a cast group.";
    } catch (error) {
      return "Cast group details could not be loaded.";
    }
  }

  function openEditor(character) {
    state.editorOpener = document.activeElement;
    state.dirty = false;
    state.activeSection = "identity";
    location.hash = character
      ? "#project-characters/edit/" + encodeURIComponent(character.id)
      : "#project-characters/new";
  }

  async function saveCharacter(event) {
    event.preventDefault();
    const form = event.target;
    if (!form.reportValidity()) return;
    if (!state.projectId || !projectLibrary()) {
      showFormError("Open a project before saving a character.");
      return;
    }
    const get = function (id) {
      const element = root.querySelector("#" + id);
      return element ? element.value.trim() : "";
    };
    const name = get("character-name");
    const description = get("character-description");
    const role = get("character-role");
    const rawPortrait = get("character-portrait");
    const portrait = /^www\./i.test(rawPortrait) ? "https://" + rawPortrait : rawPortrait;
    const listValue = function (id) {
      return get(id).split(",").map(function (item) { return item.trim(); }).filter(Boolean);
    };
    // A picture already saved on this character (for example, from an older backup) stays valid until changed.
    const current = state.characters.find(function (character) { return character.id === state.editingId; });
    const newPortrait = Boolean(portrait) && !(current && portrait === String(imageFor(current)).trim());
    if (!name) {
      showFormError("Enter a character name.");
      root.querySelector("#character-name").focus();
      return;
    }
    if (newPortrait && !window.FictionTaleUploads?.has(portrait) && /^data:/i.test(portrait)) {
      showFormError("Data image links (starting with \"data:\") are not supported here. Paste an http:// or https:// image URL instead.");
      return;
    }
    if (newPortrait && !window.FictionTaleUploads?.has(portrait) && portrait.length > 2048) {
      showFormError("This image link is too long (maximum 2,048 characters). Use a shorter http:// or https:// URL.");
      return;
    }
    const frame = {};
    root.querySelectorAll("[data-portrait-frame]").forEach(function (input) { frame[input.dataset.portraitFrame] = input.value; });
    const savedFrame = framing(frame);
    if (portrait && !safeImageSource(portrait)) {
      showFormError("Use an http, https, or relative image URL for the portrait.");
      return;
    }
    const now = new Date().toISOString();
    let updated;
    let createdId = "";
    let previousProfile = null;
    if (state.editingId) {
      previousProfile = state.characters.find(function (character) { return character.id === state.editingId; }) || null;
      updated = state.characters.map(function (character) {
        if (character.id !== state.editingId) return character;
        const next = {
          ...character,
          name: name,
          description: description,
          role: role,
          characterType: get("character-type"),
          age: get("character-age"),
          pronouns: get("character-pronouns"),
          species: get("character-species"),
          tags: listValue("character-tags"),
          traits: listValue("character-traits"),
          strengths: get("character-strengths"),
          flaws: get("character-flaws"),
          values: get("character-values"),
          habits: get("character-habits"),
          fears: get("character-fears"),
          socialBehavior: get("character-social"),
          physicalDescription: get("character-physical"),
          distinctiveFeatures: get("character-distinctive"),
          clothingStyle: get("character-clothing"),
          visualDetails: get("character-visual"),
          origin: get("character-origin"),
          pastEvents: get("character-past-events"),
          family: get("character-family"),
          previousExperiences: get("character-experience"),
          affiliations: listValue("character-affiliations"),
          history: get("character-history"),
          primaryGoal: get("character-primary-goal"),
          motivations: get("character-motivations"),
          currentPriorities: get("character-priorities"),
          internalConflicts: get("character-internal-conflict"),
          obstacles: get("character-obstacles"),
          ambitions: get("character-ambitions"),
          speakingStyle: get("character-speaking-style"),
          typicalTone: get("character-tone"),
          communicationHabits: get("character-communication"),
          expressions: get("character-expressions"),
          mannerisms: get("character-mannerisms"),
          sampleDialogue: get("character-dialogue"),
          creatorNotes: get("character-creator-notes"),
          updatedAt: now
        };
        if (portrait) Object.assign(next, savedFrame, { portrait: portrait });
        else ["portraitZoom", "portraitX", "portraitY", "portrait", "avatar", "portraitSource", "profilePicture", "image"].forEach(function (key) {
          if (Object.prototype.hasOwnProperty.call(next, key)) delete next[key];
        });
        return next;
      });
    } else {
      const character = {
        id: createId("character"),
        name: name,
        description: description,
        role: role,
        createdAt: now,
        updatedAt: now
      };
      const fields = [
        ["characterType", "character-type"], ["age", "character-age"], ["pronouns", "character-pronouns"],
        ["species", "character-species"], ["strengths", "character-strengths"], ["flaws", "character-flaws"],
        ["values", "character-values"], ["habits", "character-habits"], ["fears", "character-fears"],
        ["socialBehavior", "character-social"], ["physicalDescription", "character-physical"],
        ["distinctiveFeatures", "character-distinctive"], ["clothingStyle", "character-clothing"],
        ["visualDetails", "character-visual"], ["origin", "character-origin"], ["pastEvents", "character-past-events"],
        ["family", "character-family"], ["previousExperiences", "character-experience"], ["history", "character-history"],
        ["primaryGoal", "character-primary-goal"], ["motivations", "character-motivations"],
        ["currentPriorities", "character-priorities"], ["internalConflicts", "character-internal-conflict"],
        ["obstacles", "character-obstacles"], ["ambitions", "character-ambitions"],
        ["speakingStyle", "character-speaking-style"], ["typicalTone", "character-tone"],
        ["communicationHabits", "character-communication"], ["expressions", "character-expressions"],
        ["mannerisms", "character-mannerisms"], ["sampleDialogue", "character-dialogue"],
        ["creatorNotes", "character-creator-notes"]
      ];
      fields.forEach(function (entry) { character[entry[0]] = get(entry[1]); });
      character.tags = listValue("character-tags");
      character.traits = listValue("character-traits");
      character.affiliations = listValue("character-affiliations");
      if (portrait) Object.assign(character, savedFrame, { portrait: portrait });
      createdId = character.id;
      updated = state.characters.concat(character);
    }

    const saveButton = root.querySelector("#character-save-button");
    const editingId = state.editingId;
    const wasEditing = Boolean(editingId);
    saveButton.disabled = true;
    saveButton.textContent = "Saving…";
    root.querySelector("#character-form-error").hidden = true;
    const saved = await persistCharacters(updated);
    saveButton.disabled = false;
    saveButton.textContent = wasEditing ? "Save changes" : "Save character";
    if (!saved) {
      showFormError(state.storageError || "The character could not be saved. Your form entries are still here; try again or check browser storage.");
      return;
    }
    if (wasEditing && previousProfile) {
      await recordProfileVersion(previousProfile, updated.find(function (character) { return character.id === editingId; }));
    }
    state.dirty = false;
    state.baseline = "";
    if (wasEditing) {
      location.hash = "#project-characters/profile/" + encodeURIComponent(editingId);
      renderProfile(editingId);
      root.querySelector(".character-profile-main h2")?.focus();
    } else {
      if (createdId) location.hash = "#project-characters/profile/" + encodeURIComponent(createdId);
      else location.hash = "#project-characters";
    }
    showWorkspaceStatus("✓ " + name + (wasEditing ? " was updated and saved." : " was created and saved."));
    state.editingId = "";
  }

  async function persistCharacters(updated) {
    const service = projectLibrary();
    const storage = window.FictionTaleStorage;
    const fullKey = scopedKey(state.projectId, CHARACTERS_KEY);
    state.storageError = "";
    try {
      if (!service.writeProject(state.projectId, CHARACTERS_KEY, updated)) {
        throw new Error("Browser storage rejected the save. Your existing character data remains unchanged.");
      }
      if (storage && typeof storage.flush === "function") await storage.flush();
      if (storage && typeof storage.verify === "function" && !(await storage.verify(fullKey, updated))) {
        throw new Error("The saved character data could not be verified. Your existing records were not replaced in the interface.");
      }
      const saved = service.readProject(state.projectId, CHARACTERS_KEY, null);
      if (JSON.stringify(saved) !== JSON.stringify(updated)) {
        throw new Error("The saved character data did not match the changes. Check browser storage and try again.");
      }
      state.characters = updated;
      if (service.touchProjectUpdated) service.touchProjectUpdated(state.projectId);
      return true;
    } catch (error) {
      state.storageError = error instanceof Error ? error.message : "Browser storage failed while saving the character.";
      console.error("Could not save character management changes.", error);
      return false;
    }
  }

  async function recordProfileVersion(previousProfile, currentProfile) {
    if (!previousProfile || !currentProfile) return;
    const normalize = function (profile) {
      const copy = { ...profile };
      delete copy.createdAt;
      delete copy.updatedAt;
      delete copy.archivedAt;
      // Uploaded pictures stay out of history so it does not grow by one copy per save.
      Object.keys(copy).forEach(function (key) { if (/^data:image\//i.test(copy[key])) delete copy[key]; });
      return copy;
    };
    if (JSON.stringify(normalize(previousProfile)) === JSON.stringify(normalize(currentProfile))) return;
    const service = projectLibrary();
    if (!service) return;
    const existing = service.readProject(state.projectId, CHARACTER_VERSIONS_KEY, []);
    const versions = Array.isArray(existing) ? existing : [];
    const now = new Date().toISOString();
    versions.push({
      id: createId("profile-version"),
      characterId: currentProfile.id,
      createdAt: now,
      profile: normalize(currentProfile),
      summary: "Profile saved"
    });
    const retained = versions.filter(function (version) {
      return version && typeof version === "object";
    }).slice(-100);
    if (!service.writeProject(state.projectId, CHARACTER_VERSIONS_KEY, retained)) {
      state.storageError = "The profile was saved, but profile version history could not be stored.";
      showWorkspaceStatus(state.storageError);
      return;
    }
    if (window.FictionTaleStorage && typeof window.FictionTaleStorage.flush === "function") {
      await window.FictionTaleStorage.flush();
    }
    if (window.FictionTaleStorage && typeof window.FictionTaleStorage.verify === "function") {
      const verified = await window.FictionTaleStorage.verify(
        scopedKey(state.projectId, CHARACTER_VERSIONS_KEY),
        retained
      );
      if (!verified) {
        state.storageError = "The profile was saved, but profile version history could not be verified.";
        showWorkspaceStatus(state.storageError);
      }
    }
  }

  async function assignCharacterToGroup(characterId, groupId) {
    if (!characterId) return;
    const updated = state.groups.map(function (group) {
      const ids = Array.isArray(group.characterIds) ? group.characterIds.filter(function (id) { return id !== characterId; }) : [];
      if (group.id === groupId) ids.push(characterId);
      return { ...group, characterIds: Array.from(new Set(ids)), updatedAt: new Date().toISOString() };
    });
    if (await persistProjectCollection(CAST_GROUPS_KEY, updated)) {
      state.groups = updated;
      renderCastWorkspace();
      showWorkspaceStatus(groupId ? "Character assigned to group." : "Character removed from its cast group.");
    } else {
      showWorkspaceStatus(state.storageError || "Group membership could not be saved.");
    }
  }

  async function saveGroupAssignment(event) {
    event.preventDefault();
    const groupId = event.submitter && event.submitter.dataset.groupId;
    if (!groupId) return;
    const selected = Array.from(root.querySelectorAll('#character-group-assignment-form input[name="group-character"]:checked'))
      .map(function (input) { return input.value; });
    const updated = state.groups.map(function (group) {
      if (group.id === groupId) {
        return { ...group, characterIds: Array.from(new Set(selected)), updatedAt: new Date().toISOString() };
      }
      const ids = Array.isArray(group.characterIds)
        ? group.characterIds.filter(function (id) { return !selected.includes(id); })
        : [];
      return { ...group, characterIds: Array.from(new Set(ids)), updatedAt: new Date().toISOString() };
    });
    if (await persistProjectCollection(CAST_GROUPS_KEY, updated)) {
      state.groups = updated;
      renderGroupsWorkspace();
      showWorkspaceStatus("Cast group assignments saved.");
    } else {
      showWorkspaceStatus(state.storageError || "Cast group assignments could not be saved.");
    }
  }

  async function persistProjectCollection(key, updated) {
    const service = projectLibrary();
    const storage = window.FictionTaleStorage;
    const fullKey = scopedKey(state.projectId, key);
    try {
      if (!service || !service.writeProject(state.projectId, key, updated)) {
        throw new Error("Browser storage rejected the change. Existing project data was left unchanged.");
      }
      if (storage && typeof storage.flush === "function") await storage.flush();
      if (storage && typeof storage.verify === "function" && !(await storage.verify(fullKey, updated))) {
        throw new Error("The saved project data could not be verified.");
      }
      const saved = service.readProject(state.projectId, key, null);
      if (JSON.stringify(saved) !== JSON.stringify(updated)) {
        throw new Error("The saved project data did not match the change.");
      }
      if (service.touchProjectUpdated) service.touchProjectUpdated(state.projectId);
      return true;
    } catch (error) {
      state.storageError = error instanceof Error ? error.message : "Browser storage failed.";
      console.error("Could not save character organization data.", error);
      return false;
    }
  }

  function createId(prefix) {
    const uuid = globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    return prefix + "-" + uuid;
  }

  function showFormError(message) {
    const error = root.querySelector("#character-form-error");
    error.textContent = message;
    error.hidden = false;
  }

  function showWorkspaceStatus(message) {
    const status = document.querySelector("#workspace-status");
    if (!status) return;
    status.textContent = message;
    status.classList.add("is-visible");
    window.clearTimeout(showWorkspaceStatus.timer);
    showWorkspaceStatus.timer = window.setTimeout(function () {
      status.classList.remove("is-visible");
    }, 5000);
  }

  function updateWorkspaceNav(section) {
    const workspace = section || "library";
    if (state.shownWorkspace !== workspace) {
      state.shownWorkspace = workspace;
      fadeInSection("#character-management-content");
    }
    root.querySelectorAll("[data-character-section-route]").forEach(function (button) {
      const active = button.dataset.characterSectionRoute === (section || "library");
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
  }

  function showSection(section) {
    state.activeSection = section;
    root.querySelectorAll("[data-character-panel]").forEach(function (panelElement) {
      panelElement.hidden = panelElement.dataset.characterPanel !== section;
    });
    root.querySelectorAll("[data-character-section]").forEach(function (button) {
      const active = button.dataset.characterSection === section;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
    const mobile = root.querySelector("#character-mobile-section");
    if (mobile) mobile.value = section;
  }

  function markDirty() {
    if (!root.querySelector("#character-editor-form")) return;
    state.dirty = true;
    const status = root.querySelector("#character-save-status");
    if (status) status.innerHTML = '<span aria-hidden="true"></span>Unsaved changes';
    updateCompleteness();
    const name = root.querySelector("#character-name");
    const title = root.querySelector("#character-editor-title");
    if (name && title) title.textContent = name.value.trim() || "Create a character";
  }

  function updateCompleteness() {
    const target = root.querySelector("#character-completeness");
    if (!target) return;
    const form = root.querySelector("#character-editor-form");
    const completed = [
      ["Identity", Boolean(form && root.querySelector("#character-name")?.value.trim())],
      ["Personality", Boolean(form && (root.querySelector("#character-traits")?.value.trim() || root.querySelector("#character-strengths")?.value.trim()))],
      ["Appearance", Boolean(form && (root.querySelector("#character-portrait")?.value.trim() || root.querySelector("#character-physical")?.value.trim()))],
      ["Background", Boolean(form && (root.querySelector("#character-origin")?.value.trim() || root.querySelector("#character-history")?.value.trim()))]
    ];
    target.innerHTML = '<p>Profile details</p><ul>' + completed.map(function (item) {
      return '<li class="' + (item[1] ? "is-complete" : "") + '"><span aria-hidden="true">' + (item[1] ? "✓" : "·") +
        '</span>' + item[0] + '</li>';
    }).join("") + '</ul>';
  }

  function handleClick(event) {
    const profileDialog = root.querySelector("#character-profile-dialog");
    if (profileDialog && event.target === profileDialog) {
      closeProfileDialog();
      return;
    }
    const profileLink = event.target.closest('#character-profile-dialog a[href^="#"]');
    if (profileLink) closeProfileDialog();

    const routeButton = event.target.closest("[data-character-section-route]");
    if (routeButton) {
      const section = routeButton.dataset.characterSectionRoute;
      state.castSection = section;
      location.hash = section === "library" ? "#project-characters" :
        "#project-characters/" + section;
      return;
    }

    const relationshipView = event.target.closest("[data-relationship-view]");
    if (relationshipView) {
      state.relationshipView = relationshipView.dataset.relationshipView;
      renderRelationshipsWorkspace();
      return;
    }

    const sectionButton = event.target.closest("[data-character-section]");
    if (sectionButton) {
      showSection(sectionButton.dataset.characterSection);
      return;
    }

    const viewButton = event.target.closest("[data-character-view]");
    if (viewButton) {
      state.view = viewButton.dataset.characterView;
      const grid = root.querySelector("#character-card-grid");
      if (grid) grid.classList.toggle("is-list", state.view === "list");
      root.querySelectorAll("[data-character-view]").forEach(function (button) {
        const active = button.dataset.characterView === state.view;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
      });
      return;
    }

    const action = event.target.closest("[data-character-action]");
    if (!action) return;
    const id = action.dataset.characterId || "";
    const character = state.characters.find(function (record) { return record.id === id; });
    switch (action.dataset.characterAction) {
      case "create":
        openEditor(null);
        break;
      case "view-profile":
        if (character) openProfileDialog(id);
        break;
      case "close-profile":
        closeProfileDialog();
        break;
      case "cancel-editor":
        if (state.dirty && !window.confirm("Discard unsaved character changes?")) break;
        state.dirty = false;
        location.hash = "#project-characters";
        break;
      case "back":
        if (state.dirty && !window.confirm("Discard unsaved character changes?")) {
          event.preventDefault();
          break;
        }
        state.dirty = false;
        break;
      case "reset-framing":
        resetFraming();
        markDirty();
        break;
      case "remove-portrait":
        {
          resetFraming();
          const portrait = root.querySelector("#character-portrait");
          if (portrait) portrait.value = "";
          markDirty();
          const portraitFrame = root.querySelector(".character-profile-editor .character-profile-portrait");
          const image = portraitFrame && portraitFrame.querySelector("img");
          if (image) image.remove();
          const fallback = portraitFrame && portraitFrame.querySelector(".character-avatar-fallback");
          if (fallback) fallback.hidden = false;
        }
        break;
      case "edit":
        if (character) {
          closeProfileDialog();
          openEditor(character);
        }
        break;
      case "archive":
        if (character) {
          closeProfileDialog();
          updateArchived(character, true);
        }
        break;
      case "restore":
        if (character) {
          closeProfileDialog();
          updateArchived(character, false);
        }
        break;
      case "retry":
        refresh();
        break;
      case "clear-filters":
        state.query = "";
        state.role = "";
        state.status = "active";
        state.sort = "updated";
        renderLibrary();
        break;
      case "create-group":
        openGroupEditor(null);
        break;
      case "edit-group":
        openGroupEditor(state.groups.find(function (group) { return group.id === action.dataset.groupId; }));
        break;
      case "delete-group":
        deleteGroup(action.dataset.groupId);
        break;
      case "assign-group":
        openAssignGroup(action.dataset.groupId);
        break;
      case "create-relationship":
        openRelationshipEditor(null, id);
        break;
      case "add-relationship":
        closeProfileDialog();
        openRelationshipEditor(null, id);
        break;
      case "edit-relationship":
        closeProfileDialog();
        openRelationshipEditor(state.relationships.find(function (relationship) { return relationship.id === action.dataset.relationshipId; }), "");
        break;
      case "show-character-connections":
        showCharacterConnections(id);
        break;
      case "cancel-group":
        root.querySelector("#character-group-dialog")?.close();
        break;
      case "cancel-relationship":
        root.querySelector("#character-relationship-dialog")?.close();
        break;
      case "open-relationship-history":
        if (state.editingRelationshipId) {
          const relationship = state.relationships.find(function (item) { return item.id === state.editingRelationshipId; });
          if (relationship) {
            root.querySelector("#character-relationship-dialog")?.close();
            location.hash = "#project-characters/development/" + encodeURIComponent(relationship.characterA) + "/relationship-history";
          }
        }
        break;
      case "back-groups":
        location.hash = "#project-characters/groups";
        renderGroupsWorkspace();
        break;
      case "delete-relationship":
        deleteRelationship(state.editingRelationshipId);
        break;
      default:
        break;
    }
  }

  async function updateArchived(character, archived) {
    const next = state.characters.map(function (record) {
      if (record.id !== character.id) return record;
      return { ...record, archivedAt: archived ? new Date().toISOString() : "", updatedAt: new Date().toISOString() };
    });
    if (await persistCharacters(next)) {
      if (!archived) {
        location.hash = "#project-characters/profile/" + encodeURIComponent(character.id);
        renderProfile(character.id);
        root.querySelector(".character-profile-main h2")?.focus();
      } else {
        location.hash = "#project-characters";
      }
      showWorkspaceStatus(archived
        ? "Character archived. Existing story and scene references were preserved."
        : "Character restored to the active library.");
    } else {
      showWorkspaceStatus(state.storageError || "The archive change could not be saved.");
    }
  }

  function handleInput(event) {
    if (event.target.id === "cast-search") {
      state.castQuery = event.target.value;
      renderCastWorkspace();
    } else if (event.target.id === "relationship-search") {
      state.relationshipQuery = event.target.value;
      renderRelationshipsWorkspace();
    } else if (event.target.id === "character-search") {
      state.query = event.target.value;
      renderCards();
      return;
    }
    if (event.target.closest("#character-editor-form")) markDirty();
  }

  function handleChange(event) {
    if (event.target.matches("[data-cast-assignment]")) {
      assignCharacterToGroup(event.target.dataset.castAssignment, event.target.value);
    } else if (event.target.id === "cast-group-filter") {
      state.castGroup = event.target.value;
      renderCastWorkspace();
    } else if (event.target.id === "character-mobile-section") showSection(event.target.value);
    else if (event.target.id === "character-story-filter") state.story = event.target.value;
    else if (event.target.id === "character-role-filter") state.role = event.target.value;
    else if (event.target.id === "character-status-filter") state.status = event.target.value;
    else if (event.target.id === "character-sort") state.sort = event.target.value;
    else return;
    renderCards();
  }

  function handleSubmit(event) {
    if (event.target.id === "character-editor-form") saveCharacter(event);
    else if (event.target.id === "character-group-form") saveGroup(event);
    else if (event.target.id === "character-relationship-form") saveRelationship(event);
    else if (event.target.id === "character-group-assignment-form") saveGroupAssignment(event);
  }

  function handleImageError(event) {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.hasAttribute("data-character-image")) return;
    image.hidden = true;
    const fallback = image.parentElement && image.parentElement.querySelector(".character-avatar-fallback");
    if (fallback) fallback.hidden = false;
  }

  function refresh() {
    const service = projectLibrary();
    const project = service && service.getProjects().find(function (entry) {
      return entry.id === service.getActiveProjectId();
    });
    load(project && project.id || "");
    if (!root.querySelector("#character-management-content")) renderShell();
    const routeSection = castRouteSection();
    if (routeSection) {
      state.castSection = routeSection;
      if (routeSection === "cast") renderCastWorkspace();
      else if (routeSection === "groups") renderGroupsWorkspace();
      else renderRelationshipsWorkspace();
      updateWorkspaceNav(routeSection);
    } else if (isNewCharacterRoute()) {
      updateWorkspaceNav("library");
      renderEditor(null);
    } else if (currentEditorId()) {
      const character = state.characters.find(function (record) { return record.id === currentEditorId(); });
      if (character) renderEditor(character);
      else renderProfile(currentEditorId());
    } else if (currentProfileId()) {
      renderProfile(currentProfileId());
    } else {
      updateWorkspaceNav("library");
      renderLibrary();
    }
  }

  function fadeInSection(selector) {
    // Wait a frame so the animation lands on the final render.
    window.requestAnimationFrame(function () {
      const element = root.querySelector(selector);
      if (!element || !element.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      element.animate(
        [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
    });
  }

  function render(event) {
    const projectId = event && event.detail ? event.detail.projectId : "";
    load(projectId);
    if (!root.querySelector("#character-management-content")) renderShell();
    const routeSection = castRouteSection();
    if (routeSection) {
      state.castSection = routeSection;
      if (routeSection === "cast") renderCastWorkspace();
      else if (routeSection === "groups") renderGroupsWorkspace();
      else renderRelationshipsWorkspace();
      updateWorkspaceNav(routeSection);
    } else if (isNewCharacterRoute()) renderEditor(null);
    else if (currentEditorId()) {
      const character = state.characters.find(function (record) { return record.id === currentEditorId(); });
      if (character) renderEditor(character);
      else renderProfile(currentEditorId());
    } else if (currentProfileId()) {
      renderProfile(currentProfileId());
    } else renderLibrary();
  }

  document.addEventListener("fictiontale-character-management-render", render);
  window.addEventListener("fictiontale-storage-error", function (event) {
    if (!event.detail || event.detail.key !== scopedKey(state.projectId, CHARACTERS_KEY)) return;
    state.storageError = event.detail.message || "Browser storage reported an error.";
    if (isNewCharacterRoute()) renderEditor(null);
    else if (currentEditorId()) {
      const character = state.characters.find(function (record) { return record.id === currentEditorId(); });
      if (character) renderEditor(character);
    } else if (currentProfileId()) renderProfile(currentProfileId());
  });
  window.addEventListener("beforeunload", function (event) {
    if (!state.dirty) return;
    event.preventDefault();
    event.returnValue = "Your character profile has unsaved changes.";
  });
  window.addEventListener("hashchange", function () {
    if (!state.dirty) {
      refresh();
      return;
    }
    if (location.hash !== state.editorRoute) {
      const requestedRoute = location.hash;
      if (!window.confirm("Leave the Character Profile Editor and discard unsaved changes?")) {
        history.replaceState(null, "", location.pathname + location.search + state.editorRoute);
        refresh();
        return;
      }
      state.dirty = false;
      location.hash = requestedRoute;
    }
  });
})();
