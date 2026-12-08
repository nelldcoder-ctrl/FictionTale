(function () {
  "use strict";

  const root = document.querySelector("#character-development-workspace");
  if (!root) return;

  const KEYS = {
    characters: "FictionTales.characters.v1",
    stories: "FictionTales.stories.v1",
    scenes: "FictionTales.cinema-scenes.v1",
    relationships: "FictionTales.character-relationships.v1",
    timeline: "FictionTales.character-timeline.v1",
    snapshots: "FictionTales.character-snapshots.v1",
    arcs: "FictionTales.character-arcs.v1",
    relationshipHistory: "FictionTales.relationship-history.v1",
    custom: "FictionTales.character-custom-sections.v1",
    versions: "FictionTales.character-versions.v1"
  };

  const state = {
    projectId: "",
    characterId: "",
    section: "timeline",
    characters: [],
    stories: [],
    sceneData: {},
    relationships: [],
    timeline: [],
    snapshots: [],
    arcs: [],
    relationshipHistory: [],
    custom: [],
    versions: [],
    loadError: "",
    dialogOpener: null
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
    const match = location.hash.match(/^#project-characters\/development\/([^/]+)(?:\/([^/]+))?/);
    if (!match) return;
    try {
      state.characterId = decodeURIComponent(match[1]);
    } catch (error) {
      state.characterId = match[1];
    }
    state.section = match[2] || "timeline";
  }

  function load(projectId) {
    state.projectId = projectId || "";
    state.loadError = "";
    parseRoute();
    if (!state.projectId) {
      state.loadError = "Open a project to view character development.";
      return;
    }
    try {
      state.characters = Array.isArray(read(KEYS.characters, [])) ? read(KEYS.characters, []) : [];
      state.stories = Array.isArray(read(KEYS.stories, [])) ? read(KEYS.stories, []) : [];
      state.sceneData = read(KEYS.scenes, {}) || {};
      state.relationships = Array.isArray(read(KEYS.relationships, [])) ? read(KEYS.relationships, []) : [];
      state.timeline = Array.isArray(read(KEYS.timeline, [])) ? read(KEYS.timeline, []) : [];
      state.snapshots = Array.isArray(read(KEYS.snapshots, [])) ? read(KEYS.snapshots, []) : [];
      state.arcs = Array.isArray(read(KEYS.arcs, [])) ? read(KEYS.arcs, []) : [];
      state.relationshipHistory = Array.isArray(read(KEYS.relationshipHistory, [])) ? read(KEYS.relationshipHistory, []) : [];
      const custom = read(KEYS.custom, []);
      state.custom = Array.isArray(custom)
        ? custom
        : (custom && typeof custom === "object" ? Object.keys(custom).map(function (characterId) {
            const sections = custom[characterId];
            return Array.isArray(sections)
              ? sections.map(function (section) { return { ...section, characterId: section.characterId || characterId }; })
              : [];
          }).flat() : []);
      state.versions = Array.isArray(read(KEYS.versions, [])) ? read(KEYS.versions, []) : [];
    } catch (error) {
      state.loadError = error instanceof Error ? error.message : "Character development data could not be loaded.";
    }
  }

  function character() {
    return state.characters.find(function (item) { return item.id === state.characterId; }) || null;
  }

  function render() {
    const selected = character();
    if (!state.projectId) {
      root.innerHTML = '<section class="character-empty"><h1>No active project</h1><p>Open or create a project to use Character Development.</p><a class="button button-primary" href="#projects">Open Project Library</a></section>';
      return;
    }
    if (!selected) {
      root.innerHTML = '<section class="character-empty"><h1 id="character-development-title">Character unavailable</h1><p>This character may have been removed or archived. No historical records were changed.</p><a class="button button-secondary" href="#project-characters">Return to Character Library</a></section>';
      return;
    }
    if (state.loadError) {
      root.innerHTML = '<section class="character-storage-error" role="alert"><h1>Development unavailable</h1><p>' + escapeHtml(state.loadError) + '</p><button class="button button-secondary" type="button" data-development-action="retry">Retry</button></section>';
      return;
    }

    root.innerHTML =
      '<header class="character-development-header"><div><p class="story-library-eyebrow">Character development</p>' +
        '<h1 id="character-development-title">' + escapeHtml(selected.name || "Unnamed character") + '</h1>' +
        "<p>Understand this character's history, state, and evolution.</p></div>" +
        '<div class="character-development-header-actions"><a class="button button-secondary" href="#project-characters/profile/' + encodeURIComponent(selected.id) + '">Character overview</a>' +
          '<a class="button button-secondary" href="#project-characters/edit/' + encodeURIComponent(selected.id) + '">Edit profile</a></div></header>' +
      '<nav class="character-development-nav" aria-label="Character development sections">' +
        developmentNav("timeline", "Timeline") +
        developmentNav("snapshots", "Snapshots") +
        developmentNav("arcs", "Character Arcs") +
        developmentNav("relationship-history", "Relationship History") +
        developmentNav("custom", "Custom Sections") +
        developmentNav("versions", "Version History") +
        developmentNav("compare", "Compare") +
        developmentNav("export", "Sheet Export") +
      '</nav><div class="character-development-content" id="character-development-content"></div>' +
      '<dialog class="character-workspace-dialog character-development-dialog" id="character-development-dialog"><form id="character-development-form">' +
        '<div id="character-development-dialog-fields"></div>' +
        '<p class="character-form-error" id="character-development-error" role="alert" hidden></p>' +
        '<div class="character-dialog-actions"><button class="button button-secondary" type="button" data-development-action="close-dialog">Cancel</button>' +
          '<button class="button button-primary" type="submit" id="character-development-save">Save</button></div></form></dialog>';

    if (!root.dataset.developmentListeners) {
      root.dataset.developmentListeners = "true";
      root.addEventListener("click", handleClick);
      root.addEventListener("change", handleChange);
      root.addEventListener("submit", handleSubmit);
    }
    const dialog = root.querySelector("#character-development-dialog");
    dialog.addEventListener("cancel", function () {
      if (state.dialogOpener && typeof state.dialogOpener.focus === "function") {
        window.setTimeout(function () { state.dialogOpener.focus(); }, 0);
      }
    });

    renderSection();
  }

  function developmentNav(section, label) {
    const active = state.section === section;
    return '<button type="button" data-development-section="' + section + '" class="' + (active ? "is-active" : "") + '" aria-current="' + (active ? "page" : "false") + '">' + label + '</button>';
  }

  function renderSection() {
    const content = root.querySelector("#character-development-content");
    if (!content) return;
    root.querySelectorAll("[data-development-section]").forEach(function (button) {
      const active = button.dataset.developmentSection === state.section;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
    if (state.section === "snapshots") renderSnapshots(content);
    else if (state.section === "arcs") renderArcs(content);
    else if (state.section === "relationship-history") renderRelationshipHistory(content);
    else if (state.section === "custom") renderCustom(content);
    else if (state.section === "versions") renderVersions(content);
    else if (state.section === "compare") renderComparison(content);
    else if (state.section === "export") renderExport(content);
    else renderTimeline(content);
  }

  function storyOptions(selected, includeEmpty) {
    const empty = includeEmpty === false ? "" : '<option value="">No story</option>';
    return empty + state.stories.map(function (story) {
      return '<option value="' + escapeHtml(story.id) + '"' + (selected === story.id ? " selected" : "") + '>' +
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

  function chapterOptions(storyId, selected) {
    return '<option value="">No chapter</option>' + chaptersFor(storyId).map(function (chapter) {
      return '<option value="' + escapeHtml(chapter.id) + '"' + (selected === chapter.id ? " selected" : "") + '>' +
        escapeHtml(chapter.title) + '</option>';
    }).join("");
  }

  function scenesFor(storyId, chapterId) {
    const organization = state.sceneData && state.sceneData[storyId];
    if (!organization || !Array.isArray(organization.chapters)) return [];
    const chapter = organization.chapters.find(function (item) { return item && item.id === chapterId; });
    return chapter && Array.isArray(chapter.scenes)
      ? chapter.scenes.filter(function (scene) { return scene && typeof scene.id === "string"; })
      : [];
  }

  function sceneOptions(storyId, chapterId, selected) {
    return '<option value="">No scene</option>' + scenesFor(storyId, chapterId).map(function (scene) {
      return '<option value="' + escapeHtml(scene.id) + '"' + (selected === scene.id ? " selected" : "") + '>' +
        escapeHtml(scene.title || "Untitled scene") + '</option>';
    }).join("");
  }

  function turningPointMarkup(point) {
    point = point || {};
    const storyId = point.storyId || "";
    const chapterId = point.chapterId || "";
    const sceneId = point.sceneId || "";
    return '<fieldset class="development-turning-point-row" data-turning-point-row data-point-id="' + escapeHtml(point.id || "") + '">' +
      '<legend>Turning point</legend>' +
      '<div class="character-field-grid">' +
        '<label class="character-field">Title<input data-turning-title required maxlength="160" value="' + escapeHtml(point.title || "") + '"></label>' +
        '<label class="character-field">Description<textarea data-turning-description rows="3" maxlength="2000">' + escapeHtml(point.description || "") + '</textarea></label>' +
        '<label class="character-field">Story<select data-turning-story>' + storyOptions(storyId) + '</select></label>' +
        '<label class="character-field">Chapter<select data-turning-chapter>' + chapterOptions(storyId, chapterId) + '</select></label>' +
        '<label class="character-field">Scene<select data-turning-scene>' + sceneOptions(storyId, chapterId, sceneId) + '</select></label>' +
      '</div>' +
      '<button class="button button-secondary" type="button" data-development-action="remove-turning-point-row">Remove turning point</button>' +
      '</fieldset>';
  }

  function linkedLabel(record) {
    const story = state.stories.find(function (item) { return item.id === record.storyId; });
    if (!record.storyId) return "No story link";
    if (!story) return "Unavailable linked story";
    const chapter = chaptersFor(record.storyId).find(function (item) { return item.id === record.chapterId; });
    let label = story.title || "Untitled story";
    if (record.chapterId) {
      label += chapter ? " · " + chapter.title : " · Unavailable chapter";
    }
    if (record.sceneId) {
      const scene = scenesFor(record.storyId, record.chapterId).find(function (item) { return item.id === record.sceneId; });
      label += scene ? " · " + (scene.title || "Untitled scene") : " · Unavailable scene";
    }
    return label;
  }

  function renderTimeline(content) {
    const records = state.timeline.filter(function (item) { return item.characterId === state.characterId; })
      .sort(function (a, b) {
        const sequenceDifference = Number(a.sequence || 0) - Number(b.sequence || 0);
        if (sequenceDifference) return sequenceDifference;
        return String(a.inWorldDate || "").localeCompare(String(b.inWorldDate || ""));
      });
    content.innerHTML =
      '<div class="development-section-heading"><div><p class="story-library-eyebrow">Development</p><h2>Character Timeline</h2>' +
        '<p>Life events, story milestones, discoveries, and turning moments.</p></div>' +
        '<button class="button button-primary" type="button" data-development-action="add-timeline">Add event</button></div>' +
      (records.length ? '<ol class="development-timeline">' + records.map(function (record) {
        return '<li><article class="development-record"><div><span class="development-record-meta">' +
          escapeHtml(record.category || "Life event") + ' · ' + escapeHtml(record.inWorldDate || "Sequence " + (record.sequence || "unassigned")) + '</span>' +
          '<h3>' + escapeHtml(record.title) + '</h3><p>' + escapeHtml(record.description || "No description.") + '</p>' +
          '<p class="character-muted">' + escapeHtml(linkedLabel(record)) + '</p></div>' +
          '<div class="development-record-actions"><button class="button button-secondary" type="button" data-development-action="edit-timeline" data-record-id="' + escapeHtml(record.id) + '">Edit</button>' +
          '<button class="button button-secondary" type="button" data-development-action="delete-timeline" data-record-id="' + escapeHtml(record.id) + '">Remove</button></div></article></li>';
      }).join("") + '</ol>' : '<section class="character-empty"><h3>No timeline events yet</h3><p>Add the first important event in this character’s life or story.</p></section>');
  }

  function renderSnapshots(content) {
    const records = state.snapshots.filter(function (item) { return item.characterId === state.characterId; });
    content.innerHTML =
      '<div class="development-section-heading"><div><p class="story-library-eyebrow">Development</p><h2>Character Snapshots</h2>' +
        "<p>Preserve this character's state at a specific point without changing the current profile.</p></div>" +
        '<button class="button button-primary" type="button" data-development-action="add-snapshot">Create snapshot</button></div>' +
      (records.length ? '<div class="development-card-grid">' + records.map(function (record) {
        return '<article class="development-card"><span class="development-record-meta">' + escapeHtml(record.inWorldDate || "No in-world date") + '</span>' +
          '<h3>' + escapeHtml(record.title) + '</h3><p>' + escapeHtml(record.description || "No description.") + '</p>' +
          '<p class="character-muted">' + escapeHtml(linkedLabel(record)) + '</p>' +
          '<div class="development-record-actions"><button class="button button-secondary" type="button" data-development-action="edit-snapshot" data-record-id="' + escapeHtml(record.id) + '">Edit</button>' +
            '<button class="button button-secondary" type="button" data-development-action="duplicate-snapshot" data-record-id="' + escapeHtml(record.id) + '">Duplicate</button>' +
            '<button class="button button-secondary" type="button" data-development-action="delete-snapshot" data-record-id="' + escapeHtml(record.id) + '">Delete</button></div></article>';
      }).join("") + '</div>' +
      '<section class="snapshot-comparison"><h3>Compare snapshots</h3>' + snapshotCompareMarkup(records) + '</section>' :
      '<section class="character-empty"><h3>No snapshots yet</h3><p>Create a snapshot to preserve the character’s historical state.</p></section>');
  }

  function snapshotCompareMarkup(records) {
    if (records.length < 2) return '<p class="character-muted">Create at least two snapshots to compare them.</p>';
    const firstOptions = records.map(function (record, index) {
      return '<option value="' + escapeHtml(record.id) + '"' + (index === 0 ? " selected" : "") + '>' + escapeHtml(record.title) + '</option>';
    }).join("");
    const secondOptions = records.map(function (record, index) {
      return '<option value="' + escapeHtml(record.id) + '"' + (index === 1 ? " selected" : "") + '>' + escapeHtml(record.title) + '</option>';
    }).join("");
    return '<div class="development-comparison-controls"><label>First snapshot<select id="snapshot-a">' + firstOptions + '</select></label>' +
      '<label>Second snapshot<select id="snapshot-b">' + secondOptions + '</select></label>' +
      '<button class="button button-secondary" type="button" data-development-action="compare-snapshots">Compare</button></div>' +
      '<div id="snapshot-comparison-result"></div>';
  }

  function renderArcs(content) {
    const records = state.arcs.filter(function (item) { return item.characterId === state.characterId; });
    content.innerHTML =
      '<div class="development-section-heading"><div><p class="story-library-eyebrow">Development</p><h2>Character Arcs</h2>' +
        '<p>Track the change from an initial state to a final outcome.</p></div>' +
        '<button class="button button-primary" type="button" data-development-action="add-arc">Create arc</button></div>' +
      (records.length ? records.map(function (record) {
        const turningPoints = Array.isArray(record.turningPoints) ? record.turningPoints : [];
        return '<article class="development-arc"><div class="development-arc-heading"><div><span class="development-record-meta">' + escapeHtml(record.type || "Custom arc") + '</span>' +
          '<h3>' + escapeHtml(record.title) + '</h3></div><div class="development-record-actions"><button class="button button-secondary" type="button" data-development-action="edit-arc" data-record-id="' + escapeHtml(record.id) + '">Edit</button>' +
          '<button class="button button-secondary" type="button" data-development-action="delete-arc" data-record-id="' + escapeHtml(record.id) + '">Delete</button></div></div>' +
          '<div class="development-progression"><span><strong>Starting state</strong><br>' + escapeHtml(record.startingState || "Not set") + '</span>' +
            '<span><strong>Conflict</strong><br>' + escapeHtml(record.internalConflict || record.externalConflict || "Not set") + '</span>' +
            '<span><strong>Turning points</strong><br>' + escapeHtml(turningPoints.length ? turningPoints.length + " recorded" : "None yet") + '</span>' +
            '<span><strong>Final state</strong><br>' + escapeHtml(record.finalState || "Not set") + '</span></div>' +
          (turningPoints.length ? '<ol class="development-turning-points">' + turningPoints.map(function (point) {
            return '<li><strong>' + escapeHtml(point.title) + '</strong><p>' + escapeHtml(point.description || "") + '</p><p class="character-muted">' + escapeHtml(linkedLabel(point)) + '</p></li>';
          }).join("") + '</ol>' : '') +
        '</article>';
      }).join("") : '<section class="character-empty"><h3>No character arcs yet</h3><p>Create one to map a starting state, conflict, turning points, and outcome.</p></section>');
  }

  function renderRelationshipHistory(content) {
    const relationships = state.relationships.filter(function (relationship) {
      return relationship.characterA === state.characterId || relationship.characterB === state.characterId;
    });
    const historicalRelationshipIds = Array.from(new Set(state.relationshipHistory
      .filter(function (item) { return item.characterId === state.characterId; })
      .map(function (item) { return item.relationshipId; })
      .filter(Boolean)));
    const orphanRelationshipIds = historicalRelationshipIds.filter(function (relationshipId) {
      return !relationships.some(function (relationship) { return relationship.id === relationshipId; });
    });
    const availableRelationshipIds = relationships.map(function (relationship) { return relationship.id; })
      .concat(orphanRelationshipIds);
    content.innerHTML =
      '<div class="development-section-heading"><div><p class="story-library-eyebrow">Development</p><h2>Relationship History</h2>' +
        '<p>Track how selected relationships change while preserving the current relationship state.</p></div></div>' +
      (availableRelationshipIds.length ? '<div class="relationship-history-layout"><label>Relationship<select id="relationship-history-select">' +
        relationships.map(function (relationship) {
          const otherId = relationship.characterA === state.characterId ? relationship.characterB : relationship.characterA;
          const other = state.characters.find(function (item) { return item.id === otherId; });
          return '<option value="' + escapeHtml(relationship.id) + '">' + escapeHtml(other ? other.name : "Unavailable character") + '</option>';
        }).join("") +
        orphanRelationshipIds.map(function (relationshipId) {
          return '<option value="' + escapeHtml(relationshipId) + '">Unavailable relationship · preserved history</option>';
        }).join("") +
        '</select></label>' +
        '<button class="button button-primary" type="button" data-development-action="add-relationship-history">Add historical change</button></div>' +
        '<div id="relationship-history-list"></div>' : '<section class="character-empty"><h3>No relationships available</h3><p>Create a relationship before recording its history.</p></section>');
    if (relationships.length) renderRelationshipHistoryList();
  }

  function renderRelationshipHistoryList() {
    const select = root.querySelector("#relationship-history-select");
    const target = root.querySelector("#relationship-history-list");
    if (!select || !target) return;
    const relationshipId = select.value;
    const addButton = root.querySelector('[data-development-action="add-relationship-history"]');
    const relationshipStillExists = state.relationships.some(function (relationship) { return relationship.id === relationshipId; });
    if (addButton) {
      addButton.disabled = !relationshipStillExists;
      addButton.title = relationshipStillExists ? "" : "This relationship was removed. Its history remains available as a read-only record.";
    }
    const records = state.relationshipHistory.filter(function (item) {
      return item.relationshipId === relationshipId;
    }).sort(function (a, b) { return String(a.inWorldDate || "").localeCompare(String(b.inWorldDate || "")); });
    target.innerHTML = records.length ? '<ol class="development-timeline">' + records.map(function (record) {
      return '<li><article class="development-record"><div><span class="development-record-meta">' + escapeHtml(record.inWorldDate || "Undated") + '</span>' +
        '<h3>' + escapeHtml(record.status || record.type || "Relationship change") + '</h3><p>' + escapeHtml(record.description || "No description.") + '</p>' +
        '<p class="character-muted">' + escapeHtml(linkedLabel(record)) + '</p></div>' +
        '<div class="development-record-actions"><button class="button button-secondary" type="button" data-development-action="edit-relationship-history" data-record-id="' + escapeHtml(record.id) + '">Edit</button>' +
        '<button class="button button-secondary" type="button" data-development-action="delete-relationship-history" data-record-id="' + escapeHtml(record.id) + '">Remove</button></div></article></li>';
    }).join("") + '</ol>' : '<p class="character-muted">No historical changes recorded for this relationship.</p>';
  }

  function renderCustom(content) {
    const records = state.custom.filter(function (item) { return item.characterId === state.characterId; });
    content.innerHTML =
      '<div class="development-section-heading"><div><p class="story-library-eyebrow">Advanced</p><h2>Custom Profile Sections</h2>' +
        '<p>Add flexible author-only fields without changing FictionCinema or public exports.</p></div>' +
        '<button class="button button-primary" type="button" data-development-action="add-custom">Add section</button></div>' +
      (records.length ? records.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).map(function (record) {
        return '<article class="development-card"><h3>' + escapeHtml(record.title) + '</h3><p>' + escapeHtml(record.description || "") + '</p>' +
          '<dl class="character-profile-details">' + (Array.isArray(record.fields) ? record.fields.map(function (field) {
            return '<div><dt>' + escapeHtml(field.label) + '</dt><dd>' + escapeHtml(field.value || "Not set") + '</dd></div>';
          }).join("") : "") + '</dl>' +
          '<div class="development-record-actions"><button class="button button-secondary" type="button" data-development-action="edit-custom" data-record-id="' + escapeHtml(record.id) + '">Edit</button>' +
            '<button class="button button-secondary" type="button" data-development-action="delete-custom" data-record-id="' + escapeHtml(record.id) + '">Remove</button></div></article>';
      }).join("") : '<section class="character-empty"><h3>No custom sections yet</h3><p>Create a private section for information that does not fit the standard profile fields.</p></section>');
  }

  function renderVersions(content) {
    const records = state.versions.filter(function (item) { return item.characterId === state.characterId; })
      .sort(function (a, b) { return String(b.createdAt || "").localeCompare(String(a.createdAt || "")); });
    content.innerHTML =
      '<div class="development-section-heading"><div><p class="story-library-eyebrow">Advanced</p><h2>Profile Version History</h2>' +
        '<p>Recent profile revisions are retained separately from fictional snapshots. The latest 100 versions are kept.</p></div></div>' +
      (records.length ? '<div class="development-card-grid">' + records.map(function (record, index) {
        return '<article class="development-card"><span class="development-record-meta">' + escapeHtml(record.createdAt ? new Date(record.createdAt).toLocaleString() : "Saved revision") + '</span>' +
          '<h3>Revision ' + (records.length - index) + '</h3><p>' + escapeHtml(record.summary || "Profile revision") + '</p>' +
          '<div class="development-record-actions"><button class="button button-secondary" type="button" data-development-action="view-version" data-record-id="' + escapeHtml(record.id) + '">View</button>' +
            '<button class="button button-secondary" type="button" data-development-action="restore-version" data-record-id="' + escapeHtml(record.id) + '">Restore</button></div></article>';
      }).join("") +       '</div>' +
      (records.length > 1 ? '<section class="snapshot-comparison"><h3>Compare profile revisions</h3>' +
        '<div class="development-comparison-controls"><label>Earlier revision<select id="profile-version-a">' +
        records.map(function (record, index) { return '<option value="' + escapeHtml(record.id) + '">' + 'Revision ' + (records.length - index) + '</option>'; }).join("") +
        '</select></label><label>Later revision<select id="profile-version-b">' +
        records.map(function (record, index) { return '<option value="' + escapeHtml(record.id) + '"' + (index === 1 ? " selected" : "") + '>' + 'Revision ' + (records.length - index) + '</option>'; }).join("") +
        '</select></label><button class="button button-secondary" type="button" data-development-action="compare-profile-versions">Compare</button></div>' +
        '<div id="profile-version-comparison-result"></div></section>' : '') :
      '<section class="character-empty"><h3>No profile revisions yet</h3><p>Edit and save the character profile to create a version history.</p></section>');
  }

  function renderComparison(content) {
    const activeCharacters = state.characters.filter(function (item) { return !item.archivedAt; });
    if (activeCharacters.length < 2) {
      content.innerHTML = '<section class="character-empty"><h2>Character comparison needs two characters</h2><p>Create or restore a second character in this project.</p></section>';
      return;
    }
    content.innerHTML =
      '<div class="development-section-heading"><div><p class="story-library-eyebrow">Advanced</p><h2>Character Comparison</h2>' +
        '<p>Select two characters from this project. This view does not modify either profile.</p></div></div>' +
      '<div class="development-comparison-controls"><label>First character<select id="character-compare-a">' +
        activeCharacters.map(function (item) { return '<option value="' + escapeHtml(item.id) + '"' + (item.id === state.characterId ? " selected" : "") + '>' + escapeHtml(item.name) + '</option>'; }).join("") +
      '</select></label><label>Second character<select id="character-compare-b">' +
        activeCharacters.map(function (item) {
          const firstDifferent = activeCharacters.find(function (candidate) { return candidate.id !== state.characterId; });
          return '<option value="' + escapeHtml(item.id) + '"' + (item.id === (firstDifferent && firstDifferent.id) ? " selected" : "") + '>' + escapeHtml(item.name) + '</option>';
        }).join("") +
      '</select></label><button class="button button-secondary" type="button" data-development-action="compare-characters">Compare</button></div>' +
      '<div id="character-comparison-result"></div>';
  }

  function renderExport(content) {
    const selected = character();
    content.innerHTML =
      '<div class="development-section-heading"><div><p class="story-library-eyebrow">Advanced</p><h2>Character Sheet Export</h2>' +
        '<p>Generate a print-friendly, private character reference sheet.</p></div></div>' +
      '<form class="development-export-options" id="character-sheet-options">' +
        '<label><input type="checkbox" name="sheet-section" value="identity" checked> Identity</label>' +
        '<label><input type="checkbox" name="sheet-section" value="personality" checked> Personality</label>' +
        '<label><input type="checkbox" name="sheet-section" value="appearance" checked> Appearance</label>' +
        '<label><input type="checkbox" name="sheet-section" value="background" checked> Background</label>' +
        '<label><input type="checkbox" name="sheet-section" value="goals" checked> Goals and motivations</label>' +
        '<label><input type="checkbox" name="sheet-section" value="relationships" checked> Relationships</label>' +
        '<label><input type="checkbox" name="sheet-section" value="custom" checked> Custom sections</label>' +
        '<label class="development-private-option"><input type="checkbox" name="include-notes"> Include Creator Notes (explicit author-only export)</label>' +
        '<button class="button button-primary" type="button" data-development-action="print-sheet">Print character sheet</button>' +
      '</form><article class="character-sheet-preview" id="character-sheet-preview">' + characterSheetMarkup(selected, null) + '</article>';
  }

  function dialogFields(kind, record) {
    record = record || {};
    const storyId = record.storyId || "";
    const chapterId = record.chapterId || "";
    const linkedFields = '<div class="character-field-grid"><label class="character-field">Story<select id="development-story">' + storyOptions(storyId) + '</select></label>' +
      '<label class="character-field">Chapter<select id="development-chapter">' + chapterOptions(storyId, chapterId) + '</select></label>' +
      '<label class="character-field">Scene<select id="development-scene">' + sceneOptions(storyId, chapterId, record.sceneId || "") + '</select></label>' +
      '<label class="character-field">In-world date<input id="development-in-world-date" value="' + escapeHtml(record.inWorldDate || "") + '" maxlength="120"></label></div>';

    if (kind === "timeline") {
      return '<div class="character-dialog-heading"><p class="story-library-eyebrow">Character timeline</p><h2>' + (record.id ? "Edit event" : "Add event") + '</h2></div>' +
        '<div class="character-field-grid"><label class="character-field character-field-wide">Event title<input id="development-title" required maxlength="160" value="' + escapeHtml(record.title || "") + '"></label>' +
        '<label class="character-field">Category<select id="development-category"><option' + (record.category === "Life event" ? " selected" : "") + '>Life event</option><option' + (record.category === "Family" ? " selected" : "") + '>Family</option><option' + (record.category === "Discovery" ? " selected" : "") + '>Discovery</option><option' + (record.category === "Conflict" ? " selected" : "") + '>Conflict</option><option' + (record.category === "Achievement" ? " selected" : "") + '>Achievement</option><option' + (record.category === "Loss" ? " selected" : "") + '>Loss</option><option' + (record.category === "Story event" ? " selected" : "") + '>Story event</option></select></label>' +
        '<label class="character-field">Chronological sequence<input id="development-sequence" type="number" value="' + escapeHtml(record.sequence == null ? "" : record.sequence) + '" placeholder="For example, 3"></label>' +
        '<label class="character-field character-field-wide">Description<textarea id="development-description" rows="5" maxlength="4000">' + escapeHtml(record.description || "") + '</textarea></label>' +
        '<label class="character-field">Location<input id="development-location" maxlength="160" value="' + escapeHtml(record.location || "") + '"></label></div>' + linkedFields;
    }
    if (kind === "snapshot") {
      const stateInfo = record.state || {};
      return '<div class="character-dialog-heading"><p class="story-library-eyebrow">Character snapshot</p><h2>' + (record.id ? "Edit snapshot" : "Create snapshot") + '</h2></div>' +
        '<div class="character-field-grid"><label class="character-field character-field-wide">Snapshot title<input id="development-title" required maxlength="160" value="' + escapeHtml(record.title || "") + '"></label>' +
        '<label class="character-field character-field-wide">Description<textarea id="development-description" rows="3" maxlength="2000">' + escapeHtml(record.description || "") + '</textarea></label>' +
        '<label class="character-field">Age<input id="snapshot-age" maxlength="100" value="' + escapeHtml(stateInfo.age || "") + '"></label>' +
        '<label class="character-field">Current location<input id="snapshot-location" maxlength="160" value="' + escapeHtml(stateInfo.location || "") + '"></label>' +
        '<label class="character-field character-field-wide">Appearance<textarea id="snapshot-appearance" rows="3">' + escapeHtml(stateInfo.appearance || "") + '</textarea></label>' +
        '<label class="character-field">Knowledge and discoveries<textarea id="snapshot-knowledge" rows="3">' + escapeHtml(stateInfo.knowledge || "") + '</textarea></label>' +
        '<label class="character-field">Possessions<textarea id="snapshot-possessions" rows="3">' + escapeHtml(stateInfo.possessions || "") + '</textarea></label>' +
        '<label class="character-field">Abilities or condition<textarea id="snapshot-abilities" rows="3">' + escapeHtml(stateInfo.abilities || "") + '</textarea></label>' +
        '<label class="character-field">Goals and motivations<textarea id="snapshot-goals" rows="3">' + escapeHtml(stateInfo.goals || "") + '</textarea></label>' +
        '<label class="character-field">Personal circumstances<textarea id="snapshot-circumstances" rows="3">' + escapeHtml(stateInfo.circumstances || "") + '</textarea></label>' +
        '<label class="character-field">Availability or story status<input id="snapshot-status" maxlength="160" value="' + escapeHtml(stateInfo.status || "") + '"></label>' +
        '<label class="character-field character-field-wide">Additional notes<textarea id="snapshot-notes" rows="3">' + escapeHtml(stateInfo.notes || "") + '</textarea></label></div>' + linkedFields;
    }
    if (kind === "arc") {
      const points = Array.isArray(record.turningPoints) ? record.turningPoints : [];
      return '<div class="character-dialog-heading"><p class="story-library-eyebrow">Character arc</p><h2>' + (record.id ? "Edit arc" : "Create arc") + '</h2></div>' +
        '<div class="character-field-grid"><label class="character-field">Arc title<input id="development-title" required maxlength="160" value="' + escapeHtml(record.title || "") + '"></label>' +
        '<label class="character-field">Arc type<input id="development-category" maxlength="100" value="' + escapeHtml(record.type || "") + '" placeholder="Personal growth, redemption..."></label>' +
        '<label class="character-field character-field-wide">Starting state<textarea id="arc-start" rows="3">' + escapeHtml(record.startingState || "") + '</textarea></label>' +
        '<label class="character-field">Initial motivation<textarea id="arc-motivation" rows="3">' + escapeHtml(record.initialMotivation || "") + '</textarea></label>' +
        '<label class="character-field">Internal conflict<textarea id="arc-internal" rows="3">' + escapeHtml(record.internalConflict || "") + '</textarea></label>' +
        '<label class="character-field">External conflict<textarea id="arc-external" rows="3">' + escapeHtml(record.externalConflict || "") + '</textarea></label>' +
        '<label class="character-field">Obstacles<textarea id="arc-obstacles" rows="3">' + escapeHtml(record.obstacles || "") + '</textarea></label>' +
        '<label class="character-field character-field-wide">Development<textarea id="arc-development" rows="3">' + escapeHtml(record.development || "") + '</textarea></label>' +
        '<label class="character-field character-field-wide">Final state<textarea id="arc-final" rows="3">' + escapeHtml(record.finalState || "") + '</textarea></label>' +
        '<label class="character-field character-field-wide">Author notes<textarea id="arc-notes" rows="3">' + escapeHtml(record.authorNotes || "") + '</textarea></label>' +
        '<div class="character-field character-field-wide"><div class="development-turning-point-heading"><span>Turning points</span>' +
          '<button class="button button-secondary" type="button" data-development-action="add-turning-point-row">Add turning point</button></div>' +
          '<div id="development-turning-point-list">' + points.map(turningPointMarkup).join("") + '</div></div></div>';
    }
    if (kind === "relationship-history") {
      const relationship = state.relationships.find(function (item) { return item.id === record.relationshipId; });
      const relationshipId = record.relationshipId || (relationship ? relationship.id : root.querySelector("#relationship-history-select")?.value || "");
      return '<div class="character-dialog-heading"><p class="story-library-eyebrow">Relationship history</p><h2>' + (record.id ? "Edit change" : "Add historical change") + '</h2></div>' +
        '<input id="relationship-history-id" type="hidden" value="' + escapeHtml(relationshipId) + '">' +
        '<div class="character-field-grid"><label class="character-field">Historical status<input id="development-category" maxlength="100" value="' + escapeHtml(record.status || "") + '" placeholder="Strained, restored, close..."></label>' +
        '<label class="character-field">Relationship type<select id="development-type"><option' + (record.type === "Family" ? " selected" : "") + '>Family</option><option' + (record.type === "Friendship" ? " selected" : "") + '>Friendship</option><option' + (record.type === "Rivalry" ? " selected" : "") + '>Rivalry</option><option' + (record.type === "Mentorship" ? " selected" : "") + '>Mentorship</option><option' + (record.type === "Professional connection" ? " selected" : "") + '>Professional connection</option><option' + (record.type === "Romantic connection" ? " selected" : "") + '>Romantic connection</option><option' + (record.type === "Trust or alliance" ? " selected" : "") + '>Trust or alliance</option><option' + (record.type === "Other" ? " selected" : "") + '>Other</option></select></label>' +
        '<label class="character-field character-field-wide">Description<textarea id="development-description" rows="5" maxlength="4000">' + escapeHtml(record.description || "") + '</textarea></label></div>' + linkedFields;
    }
    if (kind === "custom") {
      const fields = Array.isArray(record.fields) ? record.fields : [];
      return '<div class="character-dialog-heading"><p class="story-library-eyebrow">Custom profile section</p><h2>' + (record.id ? "Edit section" : "Add section") + '</h2></div>' +
        '<div class="character-field-grid"><label class="character-field">Section title<input id="development-title" required maxlength="160" value="' + escapeHtml(record.title || "") + '"></label>' +
        '<label class="character-field">Display order<input id="development-sequence" type="number" value="' + escapeHtml(record.order == null ? 0 : record.order) + '"></label>' +
        '<label class="character-field character-field-wide">Description<textarea id="development-description" rows="3" maxlength="2000">' + escapeHtml(record.description || "") + '</textarea></label>' +
        '<label class="character-field character-field-wide">Fields <small>One per line: label | type | value. Types: text, long, number, date, select, boolean.</small><textarea id="custom-fields" rows="8" maxlength="6000">' +
          escapeHtml(fields.map(function (field) { return [field.label, field.type || "text", field.value].join(" | "); }).join("\n")) +
        '</textarea></label></div>';
    }
    return "";
  }

  function openDialog(kind, record) {
    const dialog = root.querySelector("#character-development-dialog");
    const fields = root.querySelector("#character-development-dialog-fields");
    state.dialogOpener = document.activeElement;
    root.querySelector("#character-development-save").hidden = false;
    fields.dataset.kind = kind;
    fields.dataset.recordId = record && record.id ? record.id : "";
    fields.innerHTML = dialogFields(kind, record);
    root.querySelector("#character-development-error").hidden = true;
    dialog.showModal();
  }

  async function persistCollection(key, value) {
    if (!write(key, value)) {
      root.querySelector("#character-development-error").textContent = "Browser storage rejected the change. Existing records were left unchanged.";
      root.querySelector("#character-development-error").hidden = false;
      return false;
    }
    const storage = window.FictionTaleStorage;
    if (storage && typeof storage.flush === "function") await storage.flush();
    if (storage && typeof storage.verify === "function") {
      const fullKey = "FictionTales.projects." + state.projectId + "." + key.slice("FictionTales.".length);
      if (!(await storage.verify(fullKey, value))) {
        root.querySelector("#character-development-error").textContent = "The saved change could not be verified. Existing records may remain unchanged.";
        root.querySelector("#character-development-error").hidden = false;
        return false;
      }
    }
    return true;
  }

  function closeDialog() {
    const dialog = root.querySelector("#character-development-dialog");
    if (dialog?.open) dialog.close();
    if (state.dialogOpener && typeof state.dialogOpener.focus === "function") {
      state.dialogOpener.focus();
    }
  }

  function handleClick(event) {
    const nav = event.target.closest("[data-development-section]");
    if (nav) {
      state.section = nav.dataset.developmentSection;
      location.hash = "#project-characters/development/" + encodeURIComponent(state.characterId) + "/" + state.section;
      renderSection();
      return;
    }
    const action = event.target.closest("[data-development-action]");
    if (!action) return;
    const name = action.dataset.developmentAction;
    const recordId = action.dataset.recordId || "";
    if (name === "retry") load(state.projectId), render();
    if (name === "close-dialog") closeDialog();
    if (name === "add-turning-point-row") {
      const list = root.querySelector("#development-turning-point-list");
      if (list) list.insertAdjacentHTML("beforeend", turningPointMarkup());
      return;
    }
    if (name === "remove-turning-point-row") {
      action.closest("[data-turning-point-row]")?.remove();
      return;
    }
    if (name === "add-timeline") openDialog("timeline");
    if (name === "edit-timeline") openDialog("timeline", state.timeline.find(function (item) { return item.id === recordId; }));
    if (name === "delete-timeline") deleteRecord("timeline", recordId);
    if (name === "add-snapshot") openDialog("snapshot");
    if (name === "edit-snapshot") openDialog("snapshot", state.snapshots.find(function (item) { return item.id === recordId; }));
    if (name === "duplicate-snapshot") duplicateSnapshot(recordId);
    if (name === "delete-snapshot") deleteRecord("snapshot", recordId);
    if (name === "compare-snapshots") compareSnapshots();
    if (name === "add-arc") openDialog("arc");
    if (name === "edit-arc") openDialog("arc", state.arcs.find(function (item) { return item.id === recordId; }));
    if (name === "delete-arc") deleteRecord("arc", recordId);
    if (name === "add-relationship-history") openDialog("relationship-history");
    if (name === "edit-relationship-history") openDialog("relationship-history", state.relationshipHistory.find(function (item) { return item.id === recordId; }));
    if (name === "delete-relationship-history") deleteRecord("relationship-history", recordId);
    if (name === "add-custom") openDialog("custom");
    if (name === "edit-custom") openDialog("custom", state.custom.find(function (item) { return item.id === recordId; }));
    if (name === "delete-custom") deleteRecord("custom", recordId);
    if (name === "view-version") viewVersion(recordId);
    if (name === "restore-version") restoreVersion(recordId);
    if (name === "compare-profile-versions") compareProfileVersions();
    if (name === "compare-characters") compareCharacters();
    if (name === "print-sheet") printCharacterSheet();
  }

  function handleChange(event) {
    if (event.target.matches("[data-turning-story]")) {
      const row = event.target.closest("[data-turning-point-row]");
      const chapter = row && row.querySelector("[data-turning-chapter]");
      const scene = row && row.querySelector("[data-turning-scene]");
      if (chapter) chapter.innerHTML = chapterOptions(event.target.value, "");
      if (scene) scene.innerHTML = '<option value="">No scene</option>';
    } else if (event.target.matches("[data-turning-chapter]")) {
      const row = event.target.closest("[data-turning-point-row]");
      const story = row && row.querySelector("[data-turning-story]");
      const scene = row && row.querySelector("[data-turning-scene]");
      if (scene) scene.innerHTML = sceneOptions(story ? story.value : "", event.target.value, "");
    } else if (event.target.id === "development-story") {
      const chapter = root.querySelector("#development-chapter");
      const scene = root.querySelector("#development-scene");
      if (chapter) chapter.innerHTML = chapterOptions(event.target.value, "");
      if (scene) scene.innerHTML = '<option value="">No scene</option>';
    } else if (event.target.id === "development-chapter") {
      const story = root.querySelector("#development-story");
      const scene = root.querySelector("#development-scene");
      if (scene) scene.innerHTML = sceneOptions(story ? story.value : "", event.target.value, "");
    } else if (event.target.id === "relationship-history-select") {
      renderRelationshipHistoryList();
    }
  }

  function deleteRecord(kind, recordId) {
    const label = kind === "relationship-history" ? "relationship history event" : kind === "snapshot" ? "snapshot" : kind === "arc" ? "character arc" : kind === "custom" ? "custom section" : "timeline event";
    if (!recordId || !window.confirm("Remove this " + label + "? The character profile will remain unchanged.")) return;
    const collection = kind === "timeline" ? "timeline" : kind === "snapshot" ? "snapshots" : kind === "arc" ? "arcs" : kind === "relationship-history" ? "relationshipHistory" : "custom";
    const key = KEYS[collection];
    const next = state[collection].filter(function (item) { return item.id !== recordId; });
    if (persistCollection(key, next)) {
      state[collection] = next;
      renderSection();
      showStatus(label.charAt(0).toUpperCase() + label.slice(1) + " removed.");
    }
  }

  function duplicateSnapshot(recordId) {
    const record = state.snapshots.find(function (item) { return item.id === recordId; });
    if (!record) return;
    const copy = JSON.parse(JSON.stringify(record));
    copy.id = createId("snapshot");
    copy.title = (copy.title || "Snapshot") + " (copy)";
    copy.createdAt = new Date().toISOString();
    const next = state.snapshots.concat(copy);
    if (persistCollection(KEYS.snapshots, next)) {
      state.snapshots = next;
      renderSection();
      showStatus("Snapshot duplicated.");
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    const fields = root.querySelector("#character-development-dialog-fields");
    const kind = fields.dataset.kind;
    const recordId = fields.dataset.recordId;
    const get = function (id) { const element = root.querySelector("#" + id); return element ? element.value.trim() : ""; };
    if (!root.querySelector("#character-development-form").reportValidity()) return;
    const now = new Date().toISOString();
    let next;

    if (kind === "timeline") {
      const record = { id: recordId || createId("timeline"), characterId: state.characterId, title: get("development-title"),
        description: get("development-description"), category: get("development-category"), sequence: Number(get("development-sequence")) || 0,
        inWorldDate: get("development-in-world-date"), storyId: get("development-story"), chapterId: get("development-chapter"),
        sceneId: get("development-scene"), location: get("development-location"), updatedAt: now };
      next = recordId ? state.timeline.map(function (item) { return item.id === recordId ? { ...item, ...record } : item; }) : state.timeline.concat(record);
      if (persistCollection(KEYS.timeline, next)) state.timeline = next;
    } else if (kind === "snapshot") {
      const record = { id: recordId || createId("snapshot"), characterId: state.characterId, title: get("development-title"),
        description: get("development-description"), inWorldDate: get("development-in-world-date"), storyId: get("development-story"),
        chapterId: get("development-chapter"), sceneId: get("development-scene"), createdAt: recordId ? (state.snapshots.find(function (item) { return item.id === recordId; })?.createdAt || now) : now,
        updatedAt: now, state: { age: get("snapshot-age"), location: get("snapshot-location"), appearance: get("snapshot-appearance"),
          knowledge: get("snapshot-knowledge"), possessions: get("snapshot-possessions"), abilities: get("snapshot-abilities"),
          goals: get("snapshot-goals"), circumstances: get("snapshot-circumstances"), status: get("snapshot-status"), notes: get("snapshot-notes") } };
      next = recordId ? state.snapshots.map(function (item) { return item.id === recordId ? { ...item, ...record } : item; }) : state.snapshots.concat(record);
      if (persistCollection(KEYS.snapshots, next)) state.snapshots = next;
    } else if (kind === "arc") {
      const turningPoints = Array.from(root.querySelectorAll("[data-turning-point-row]")).map(function (row) {
        const title = row.querySelector("[data-turning-title]");
        const description = row.querySelector("[data-turning-description]");
        const story = row.querySelector("[data-turning-story]");
        const chapter = row.querySelector("[data-turning-chapter]");
        const scene = row.querySelector("[data-turning-scene]");
        return title && title.value.trim()
          ? {
              id: row.dataset.pointId || createId("turning-point"),
              title: title.value.trim(),
              description: description ? description.value.trim() : "",
              storyId: story ? story.value : "",
              chapterId: chapter ? chapter.value : "",
              sceneId: scene ? scene.value : ""
            }
          : null;
      }).filter(Boolean);
      const record = { id: recordId || createId("arc"), characterId: state.characterId, title: get("development-title"),
        type: get("development-category"), startingState: get("arc-start"), initialMotivation: get("arc-motivation"),
        internalConflict: get("arc-internal"), externalConflict: get("arc-external"), obstacles: get("arc-obstacles"),
        development: get("arc-development"), finalState: get("arc-final"), authorNotes: get("arc-notes"),
        turningPoints: turningPoints, updatedAt: now };
      next = recordId ? state.arcs.map(function (item) { return item.id === recordId ? { ...item, ...record } : item; }) : state.arcs.concat(record);
      if (persistCollection(KEYS.arcs, next)) state.arcs = next;
    } else if (kind === "relationship-history") {
      const record = { id: recordId || createId("relationship-history"), relationshipId: get("relationship-history-id"),
        characterId: state.characterId, status: get("development-category"), type: get("development-type"),
        description: get("development-description"), inWorldDate: get("development-in-world-date"), storyId: get("development-story"),
        chapterId: get("development-chapter"), sceneId: get("development-scene"), updatedAt: now };
      next = recordId ? state.relationshipHistory.map(function (item) { return item.id === recordId ? { ...item, ...record } : item; }) : state.relationshipHistory.concat(record);
      if (persistCollection(KEYS.relationshipHistory, next)) state.relationshipHistory = next;
    } else if (kind === "custom") {
      const fields = get("custom-fields").split("\n").map(function (line) {
        const parts = line.split("|").map(function (part) { return part.trim(); });
        return parts[0] ? { id: createId("custom-field"), label: parts[0], type: parts[1] || "text", value: parts[2] || "" } : null;
      }).filter(Boolean);
      const record = { id: recordId || createId("custom-section"), characterId: state.characterId, title: get("development-title"),
        description: get("development-description"), order: Number(get("development-sequence")) || 0, fields: fields, updatedAt: now };
      next = recordId ? state.custom.map(function (item) { return item.id === recordId ? { ...item, ...record } : item; }) : state.custom.concat(record);
      if (persistCollection(KEYS.custom, next)) state.custom = next;
    }

    closeDialog();
    renderSection();
  }

  function showStatus(message) {
    const status = document.querySelector("#workspace-status");
    if (!status) return;
    status.textContent = message;
    status.classList.add("is-visible");
    window.clearTimeout(showStatus.timer);
    showStatus.timer = window.setTimeout(function () { status.classList.remove("is-visible"); }, 3600);
  }

  function compareProfileVersions() {
    const firstId = root.querySelector("#profile-version-a")?.value;
    const secondId = root.querySelector("#profile-version-b")?.value;
    const target = root.querySelector("#profile-version-comparison-result");
    if (!firstId || !secondId || firstId === secondId) {
      if (target) target.innerHTML = '<p class="character-muted">Select two different revisions.</p>';
      return;
    }
    const first = state.versions.find(function (item) { return item.id === firstId; });
    const second = state.versions.find(function (item) { return item.id === secondId; });
    if (!first || !second || !target) return;
    const keys = Array.from(new Set(Object.keys(first.profile || {}).concat(Object.keys(second.profile || {}))))
      .filter(function (key) { return !["id", "createdAt", "updatedAt", "archivedAt"].includes(key); });
    target.innerHTML = '<div class="development-diff-table"><table><thead><tr><th>Field</th><th>Earlier</th><th>Later</th></tr></thead><tbody>' +
      keys.map(function (key) {
        const a = first.profile && first.profile[key] != null ? first.profile[key] : "";
        const b = second.profile && second.profile[key] != null ? second.profile[key] : "";
        const aText = Array.isArray(a) ? a.join(", ") : String(a);
        const bText = Array.isArray(b) ? b.join(", ") : String(b);
        return '<tr><th>' + escapeHtml(key) + '</th><td>' + escapeHtml(aText || "Not set") + '</td><td>' + escapeHtml(bText || "Not set") + '</td></tr>';
      }).join("") + '</tbody></table></div>';
  }

  function compareSnapshots() {
    const firstId = root.querySelector("#snapshot-a")?.value;
    const secondId = root.querySelector("#snapshot-b")?.value;
    const target = root.querySelector("#snapshot-comparison-result");
    if (!firstId || !secondId || firstId === secondId || !target) {
      if (target) target.innerHTML = '<p class="character-muted">Select two different snapshots.</p>';
      return;
    }
    const first = state.snapshots.find(function (item) { return item.id === firstId; });
    const second = state.snapshots.find(function (item) { return item.id === secondId; });
    if (!first || !second) return;
    const firstState = first.state || {};
    const secondState = second.state || {};
    const keys = Array.from(new Set(Object.keys(firstState).concat(Object.keys(secondState))));
    target.innerHTML = '<div class="development-diff-table"><table><thead><tr><th>Field</th><th>' +
      escapeHtml(first.title) + '</th><th>' + escapeHtml(second.title) + '</th></tr></thead><tbody>' +
      keys.map(function (key) {
        const a = String(firstState[key] || "");
        const b = String(secondState[key] || "");
        const change = a === b ? "Unchanged" : (!a ? "Added" : !b ? "Removed" : "Changed");
        return '<tr class="diff-' + (change === "Unchanged" ? "unchanged" : "changed") + '"><th>' +
          escapeHtml(key) + '<small>' + change + '</small></th><td>' + escapeHtml(a || "Not set") + '</td><td>' +
          escapeHtml(b || "Not set") + '</td></tr>';
      }).join("") + '</tbody></table></div>';
  }

  function compareCharacters() {
    const firstId = root.querySelector("#character-compare-a")?.value;
    const secondId = root.querySelector("#character-compare-b")?.value;
    const target = root.querySelector("#character-comparison-result");
    if (!firstId || !secondId || firstId === secondId) {
      if (target) target.innerHTML = '<p class="character-muted">Select two different characters.</p>';
      return;
    }
    const first = state.characters.find(function (item) { return item.id === firstId; });
    const second = state.characters.find(function (item) { return item.id === secondId; });
    if (!first || !second || !target) return;
    const fields = [
      ["Name", "name"], ["Role", "role"], ["Description", "description"], ["Pronouns", "pronouns"],
      ["Age", "age"], ["Species", "species"], ["Traits", "traits"], ["Strengths", "strengths"],
      ["Flaws", "flaws"], ["Appearance", "physicalDescription"], ["Affiliations", "affiliations"],
      ["Primary goal", "primaryGoal"], ["Motivations", "motivations"]
    ];
    target.innerHTML = '<div class="development-diff-table"><table><thead><tr><th>Field</th><th>' +
      escapeHtml(first.name) + '</th><th>' + escapeHtml(second.name) + '</th></tr></thead><tbody>' +
      fields.map(function (entry) {
        const a = Array.isArray(first[entry[1]]) ? first[entry[1]].join(", ") : (first[entry[1]] || "");
        const b = Array.isArray(second[entry[1]]) ? second[entry[1]].join(", ") : (second[entry[1]] || "");
        return '<tr><th>' + escapeHtml(entry[0]) + '</th><td>' + escapeHtml(a || "Not set") + '</td><td>' + escapeHtml(b || "Not set") + '</td></tr>';
      }).join("") + '</tbody></table></div>';
  }

  function viewVersion(recordId) {
    const record = state.versions.find(function (item) { return item.id === recordId; });
    if (!record) return;
    const profile = record.profile || {};
    const dialog = root.querySelector("#character-development-dialog");
    const fields = root.querySelector("#character-development-dialog-fields");
    fields.dataset.kind = "";
    fields.dataset.recordId = "";
    fields.innerHTML = '<div class="character-dialog-heading"><p class="story-library-eyebrow">Read-only revision</p>' +
      '<h2>Profile at ' + escapeHtml(record.createdAt ? new Date(record.createdAt).toLocaleString() : "this revision") + '</h2></div>' +
      '<dl class="character-profile-details">' +
      ["name", "role", "description", "pronouns", "age", "species", "traits", "strengths", "flaws", "physicalDescription", "primaryGoal", "motivations", "creatorNotes"]
        .filter(function (key) { return profile[key] !== undefined && profile[key] !== ""; })
        .map(function (key) { return '<div><dt>' + escapeHtml(key) + '</dt><dd>' + escapeHtml(Array.isArray(profile[key]) ? profile[key].join(", ") : profile[key]) + '</dd></div>'; }).join("") +
      '</dl>';
    root.querySelector("#character-development-save").hidden = true;
    root.querySelector("#character-development-error").hidden = true;
    dialog.showModal();
  }

  async function restoreVersion(recordId) {
    const record = state.versions.find(function (item) { return item.id === recordId; });
    if (!record || !window.confirm("Restore this earlier profile revision? A new current revision will be saved and the existing history will remain.")) return;
    const current = character();
    if (!current) return;
    const restored = { ...current, ...record.profile, id: current.id, createdAt: current.createdAt, updatedAt: new Date().toISOString() };
    const updated = state.characters.map(function (item) { return item.id === current.id ? restored : item; });
    const saved = write(KEYS.characters, updated);
    const storage = window.FictionTaleStorage;
    if (saved && storage && typeof storage.flush === "function") await storage.flush();
    const fullCharacterKey = "FictionTales.projects." + state.projectId + ".characters.v1";
    const verified = !storage || typeof storage.verify !== "function"
      ? saved
      : await storage.verify(fullCharacterKey, updated);
    if (!saved || !verified) {
      showStatus("The previous version could not be restored. Browser storage rejected the change.");
      return;
    }
    state.characters = updated;
    const now = new Date().toISOString();
    const newVersion = { id: createId("profile-version"), characterId: current.id, createdAt: now, profile: { ...restored }, summary: "Restored an earlier profile revision" };
    const nextVersions = state.versions.concat(newVersion).slice(-100);
    write(KEYS.versions, nextVersions);
    state.versions = nextVersions;
    if (storage && typeof storage.flush === "function") await storage.flush();
    renderSection();
    showStatus("Earlier profile revision restored.");
  }

  function characterSheetMarkup(profile, selections) {
    if (!profile) return "";
    const portrait = ["portrait", "avatar", "portraitSource", "profilePicture", "image"].map(function (key) {
      return typeof profile[key] === "string" ? profile[key].trim() : "";
    }).find(function (source) {
      if (!source) return false;
      try {
        const url = new URL(source, location.href);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch (error) {
        return false;
      }
    });
    const relationships = state.relationships.filter(function (item) {
      return item.characterA === profile.id || item.characterB === profile.id;
    });
    const custom = state.custom.filter(function (item) { return item.characterId === profile.id; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    const includeNotes = selections && selections.includeNotes;
    const sections = selections ? selections.sections : ["identity", "personality", "appearance", "background", "goals", "relationships", "custom"];
    return '<header><p>FICTIONTALE CHARACTER SHEET</p>' + (portrait ? '<img class="character-sheet-portrait" src="' + escapeHtml(portrait) + '" alt="' + escapeHtml(profile.name || "Character portrait") + '">' : "") +
      '<h1>' + escapeHtml(profile.name || "Unnamed character") + '</h1>' +
      (profile.description ? '<p>' + escapeHtml(profile.description) + '</p>' : '') + '</header>' +
      (sections.includes("identity") ? '<section><h2>Identity</h2><p>' + escapeHtml([profile.role, profile.pronouns, profile.age, profile.species].filter(Boolean).join(" · ") || "No identity details.") + '</p></section>' : "") +
      (sections.includes("personality") ? '<section><h2>Personality</h2><p><strong>Traits:</strong> ' + escapeHtml(Array.isArray(profile.traits) ? profile.traits.join(", ") : profile.traits || "Not set") + '</p><p><strong>Strengths:</strong> ' + escapeHtml(profile.strengths || "Not set") + '</p><p><strong>Flaws:</strong> ' + escapeHtml(profile.flaws || "Not set") + '</p></section>' : "") +
      (sections.includes("appearance") ? '<section><h2>Appearance</h2><p>' + escapeHtml(profile.physicalDescription || profile.appearance || "Not set") + '</p></section>' : "") +
      (sections.includes("background") ? '<section><h2>Background</h2><p>' + escapeHtml(profile.origin || profile.history || profile.background || "Not set") + '</p></section>' : "") +
      (sections.includes("goals") ? '<section><h2>Goals and Motivations</h2><p>' + escapeHtml(profile.primaryGoal || profile.goal || "Not set") + '</p><p>' + escapeHtml(profile.motivations || "") + '</p></section>' : "") +
      (sections.includes("relationships") ? '<section><h2>Relationships</h2>' + (relationships.length ? relationships.map(function (relationship) {
        const otherId = relationship.characterA === profile.id ? relationship.characterB : relationship.characterA;
        const other = state.characters.find(function (item) { return item.id === otherId; });
        return '<p>' + escapeHtml((other ? other.name : "Unavailable character") + " — " + (relationship.type || "Relationship") + " (" + (relationship.status || "Active") + ")") + '</p>';
      }).join("") : '<p>No relationships recorded.</p>') + '</section>' : "") +
      (sections.includes("custom") && custom.length ? '<section><h2>Custom Sections</h2>' + custom.map(function (section) {
        return '<h3>' + escapeHtml(section.title) + '</h3>' + (Array.isArray(section.fields) ? section.fields.map(function (field) {
          return '<p><strong>' + escapeHtml(field.label) + ':</strong> ' + escapeHtml(field.value || "Not set") + '</p>';
        }).join("") : "");
      }).join("") + '</section>' : "") +
      (includeNotes ? '<section><h2>Author-only Creator Notes</h2><p>' + escapeHtml(profile.creatorNotes || "No creator notes.") + '</p></section>' : "");
  }

  function printCharacterSheet() {
    const form = root.querySelector("#character-sheet-options");
    if (!form) return;
    const sections = Array.from(form.querySelectorAll('input[name="sheet-section"]:checked')).map(function (input) { return input.value; });
    const includeNotes = form.querySelector('input[name="include-notes"]')?.checked;
    const preview = root.querySelector("#character-sheet-preview");
    preview.innerHTML = characterSheetMarkup(character(), { sections: sections, includeNotes: includeNotes });
    window.print();
  }

  function refresh(projectId) {
    load(projectId);
    render();
  }

  document.addEventListener("fictiontale-character-development-render", function (event) {
    refresh(event && event.detail ? event.detail.projectId : "");
  });
  window.addEventListener("hashchange", function () {
    if (!location.hash.startsWith("#project-characters/development")) return;
    parseRoute();
    const service = library();
    refresh(service && service.getActiveProjectId ? service.getActiveProjectId() : state.projectId);
  });
})();
