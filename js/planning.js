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
    characters: [],
    places: [],
    worldEntries: [],
    loadError: "",
    storageError: "",
    promptQuery: "",
    promptCategory: "",
    promptStatus: "",
    promptSort: "updated",
    sceneQuery: "",
    sceneStatus: "",
    sceneSort: "updated",
    outlineStoryId: "",
    outlineView: "structured",
    outlineExpanded: {},
    editingOutlineId: "",
    editingActId: "",
    editingSequenceId: "",
    editingBeatId: "",
    outlineMode: "",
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
    if (hash.startsWith("#project-planning/outline")) state.section = "outline";
    else if (hash.startsWith("#project-planning/prompts")) state.section = "prompts";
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
    if (!Array.isArray(planning.outlines)) planning.outlines = [];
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
      state.characters = Array.isArray(read("FictionTales.characters.v1", [])) ? read("FictionTales.characters.v1", []) : [];
      state.places = Array.isArray(read("FictionTales.places.v1", [])) ? read("FictionTales.places.v1", []) : [];
      state.worldEntries = Array.isArray(read("FictionTales.world-entries.v1", [])) ? read("FictionTales.world-entries.v1", []) : [];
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
        '<button type="button" data-planning-section="outline" class="' + (state.section === "outline" ? "is-active" : "") + '" aria-current="' + (state.section === "outline" ? "page" : "false") + '">Plot Outline</button>' +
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
      '</form></dialog>' +
      '<dialog class="planning-dialog" id="planning-outline-dialog"><form id="planning-outline-form">' +
        '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Plot Outline</p><h2 id="planning-outline-dialog-title">Create outline</h2></div>' +
        '<div class="planning-field-grid" id="planning-outline-fields"></div>' +
        '<p class="planning-form-error" id="planning-outline-error" role="alert" hidden></p>' +
        '<div class="planning-dialog-actions"><button class="button button-secondary" type="button" data-planning-action="close-outline">Cancel</button>' +
          '<button class="button button-primary" type="submit" id="planning-outline-save">Save</button></div>' +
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
    if (state.section === "outline") renderOutline(content);
    else if (state.section === "prompts") renderPrompts(content);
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

  function outlinesForStory(storyId) {
    return (Array.isArray(state.planning.outlines) ? state.planning.outlines : [])
      .filter(function (outline) { return outline && outline.storyId === storyId; });
  }

  function selectedOutline() {
    const storyId = state.outlineStoryId;
    if (!storyId) return null;
    const outlines = outlinesForStory(storyId);
    return outlines.find(function (outline) { return outline.id === state.editingOutlineId; }) || outlines[0] || null;
  }

  function renderOutline(content) {
    if (!state.outlineStoryId && state.stories.length) state.outlineStoryId = state.stories[0].id;
    const storyId = state.outlineStoryId;
    const outline = selectedOutline();
    const acts = outline && Array.isArray(outline.acts) ? outline.acts : [];
    const sequences = acts.reduce(function (total, act) {
      return total + (Array.isArray(act.sequences) ? act.sequences.length : 0);
    }, 0);
    const beats = acts.reduce(function (total, act) {
      return total + (Array.isArray(act.sequences) ? act.sequences.reduce(function (sum, sequence) {
        return sum + (Array.isArray(sequence.beats) ? sequence.beats.length : 0);
      }, 0) : 0);
    }, 0);
    const linkedCards = acts.reduce(function (total, act) {
      return total + (Array.isArray(act.sequences) ? act.sequences.reduce(function (sum, sequence) {
        return sum + (Array.isArray(sequence.beats) ? sequence.beats.filter(function (beat) { return beat.sceneCardId; }).length : 0);
      }, 0) : 0);
    }, 0);
    content.innerHTML =
      '<div class="planning-section-heading"><div><p class="story-library-eyebrow">Plot Structure</p><h2>Plot Outline</h2>' +
        '<p>Shape a story without changing its manuscript or Scene Studio scenes.</p></div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-outline">Create outline</button></div>' +
      '<div class="planning-outline-toolbar"><label><span>Story</span><select id="planning-outline-story">' +
        storyOptions(storyId, false) + '</select></label>' +
        '<div class="planning-view-controls" role="group" aria-label="Outline presentation">' +
          '<button type="button" data-planning-outline-view="structured" class="' + (state.outlineView === "structured" ? "is-active" : "") + '>Structured</button>' +
          '<button type="button" data-planning-outline-view="list" class="' + (state.outlineView === "list" ? "is-active" : "") + '>List</button></div></div>' +
      (storyId
        ? (outline
          ? '<section class="planning-outline"><div class="planning-outline-summary">' +
              '<article><strong>' + acts.length + '</strong><span>Acts</span></article>' +
              '<article><strong>' + sequences + '</strong><span>Sequences</span></article>' +
              '<article><strong>' + beats + '</strong><span>Plot beats</span></article>' +
              '<article><strong>' + linkedCards + '</strong><span>Linked scene cards</span></article></div>' +
              '<div class="planning-outline-actions"><button class="button button-secondary" type="button" data-planning-action="add-act">Add act</button></div>' +
              (state.outlineView === "list" ? renderBeatList(outline) : renderStructuredOutline(outline)) + '</section>'
          : '<section class="planning-empty"><h3>No plot outline yet</h3><p>Create an outline for ' + escapeHtml(storyName(storyId)) + ' and start with a single act or beat.</p>' +
            '<button class="button button-primary" type="button" data-planning-action="create-outline">Create outline</button></section>')
        : '<section class="planning-empty"><h3>Choose a story</h3><p>Create or open a Story before building a plot outline.</p><a class="button button-primary" href="#project-stories">Open Stories</a></section>');
  }

  function renderStructuredOutline(outline) {
    const acts = Array.isArray(outline.acts) ? outline.acts : [];
    if (!acts.length) {
      return '<section class="planning-empty"><h3>No acts yet</h3><p>Add the first act or build a flexible outline with ungrouped beats later.</p></section>';
    }
    return '<div class="planning-act-list">' + acts.map(function (act, actIndex) {
      const expanded = state.outlineExpanded[act.id] !== false;
      const sequences = Array.isArray(act.sequences) ? act.sequences : [];
      return '<article class="planning-act"><header><button type="button" class="planning-expand-button" data-planning-action="toggle-act" data-act-id="' + escapeHtml(act.id) + '" aria-expanded="' + expanded + '">' +
        '<span>' + escapeHtml(act.title || "Act " + (actIndex + 1)) + '</span></button>' +
        '<div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="move-act-up" data-act-id="' + escapeHtml(act.id) + '"' + (actIndex === 0 ? " disabled" : "") + '>Move up</button>' +
        '<button class="button button-secondary" type="button" data-planning-action="move-act-down" data-act-id="' + escapeHtml(act.id) + '"' + (actIndex === acts.length - 1 ? " disabled" : "") + '>Move down</button>' +
        '<button class="button button-secondary" type="button" data-planning-action="edit-act" data-act-id="' + escapeHtml(act.id) + '">Edit</button>' +
        '<button class="button button-secondary" type="button" data-planning-action="delete-act" data-act-id="' + escapeHtml(act.id) + '">Delete</button></div></header>' +
        (expanded ? '<div class="planning-act-body">' + sequences.map(function (sequence, sequenceIndex) {
          const sequenceExpanded = state.outlineExpanded[sequence.id] !== false;
          const beats = Array.isArray(sequence.beats) ? sequence.beats : [];
          return '<section class="planning-sequence"><header><button type="button" class="planning-expand-button" data-planning-action="toggle-sequence" data-sequence-id="' + escapeHtml(sequence.id) + '" aria-expanded="' + sequenceExpanded + '">' +
            '<span>' + escapeHtml(sequence.title || "Sequence " + (sequenceIndex + 1)) + '</span></button>' +
            '<div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="move-sequence-up" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '"' + (sequenceIndex === 0 ? " disabled" : "") + '>Move up</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="move-sequence-down" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '"' + (sequenceIndex === sequences.length - 1 ? " disabled" : "") + '>Move down</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="edit-sequence" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '">Edit</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="delete-sequence" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '">Delete</button></div></header>' +
            (sequenceExpanded ? '<div class="planning-beat-list">' + beats.map(function (beat, beatIndex) {
              return '<article class="planning-beat"><div><span class="planning-card-meta">' + escapeHtml(beat.category || "Other") + ' · ' + escapeHtml(beat.status || "Idea") + '</span>' +
                '<h3>' + escapeHtml(beat.title || "Untitled beat") + '</h3><p>' + escapeHtml(beat.summary || "No summary.") + '</p>' +
                (beat.characterId ? '<p class="planning-card-link">Character: ' + escapeHtml((state.characters.find(function (character) { return character.id === beat.characterId; })?.name) || "Unavailable character") + '</p>' : '') +
                (beat.placeId ? '<p class="planning-card-link">Place: ' + escapeHtml((state.places.find(function (place) { return place.id === beat.placeId; })?.name) || "Unavailable place") + '</p>' : '') +
                (beat.worldEntryId ? '<p class="planning-card-link">World entry: ' + escapeHtml((state.worldEntries.find(function (entry) { return entry.id === beat.worldEntryId; })?.name) || "Unavailable world entry") + '</p>' : '') +
                (beat.sceneCardId ? '<p class="planning-card-link">Scene card: ' + escapeHtml((state.planning.sceneCards.find(function (card) { return card.id === beat.sceneCardId; })?.title) || "Unavailable scene card") + '</p>' : '') + '</div>' +
                '<div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="move-beat-up" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '" data-beat-id="' + escapeHtml(beat.id) + '"' + (beatIndex === 0 ? " disabled" : "") + '>Move up</button>' +
                '<button class="button button-secondary" type="button" data-planning-action="move-beat-down" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '" data-beat-id="' + escapeHtml(beat.id) + '"' + (beatIndex === beats.length - 1 ? " disabled" : "") + '>Move down</button>' +
                '<button class="button button-secondary" type="button" data-planning-action="edit-beat" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '" data-beat-id="' + escapeHtml(beat.id) + '">Edit</button>' +
                '<button class="button button-secondary" type="button" data-planning-action="delete-beat" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '" data-beat-id="' + escapeHtml(beat.id) + '">Delete</button></div></article>';
            }).join("") + '<button class="button button-secondary" type="button" data-planning-action="add-beat" data-act-id="' + escapeHtml(act.id) + '" data-sequence-id="' + escapeHtml(sequence.id) + '">Add plot beat</button></div>' : '') +
          '</section>';
        }).join("") + '<button class="button button-secondary" type="button" data-planning-action="add-sequence" data-act-id="' + escapeHtml(act.id) + '">Add sequence</button></div>' : '') +
      '</article>';
    }).join("") + '</div>';
  }

  function renderBeatList(outline) {
    const beats = [];
    (outline.acts || []).forEach(function (act) {
      (act.sequences || []).forEach(function (sequence) {
        (sequence.beats || []).forEach(function (beat) {
          beats.push({ beat: beat, act: act, sequence: sequence });
        });
      });
    });
    return beats.length
      ? '<div class="planning-beat-list">' + beats.map(function (entry) {
          return '<article class="planning-beat"><div><span class="planning-card-meta">' + escapeHtml(entry.beat.category || "Other") + ' · ' + escapeHtml(entry.beat.status || "Idea") + '</span>' +
            '<h3>' + escapeHtml(entry.beat.title || "Untitled beat") + '</h3><p>' + escapeHtml(entry.beat.summary || "No summary.") + '</p>' +
            '<small>' + escapeHtml((entry.act.title || "Act") + " · " + (entry.sequence.title || "Sequence")) + '</small></div>' +
            '<button class="button button-secondary" type="button" data-planning-action="edit-beat" data-act-id="' + escapeHtml(entry.act.id) + '" data-sequence-id="' + escapeHtml(entry.sequence.id) + '" data-beat-id="' + escapeHtml(entry.beat.id) + '">Edit</button></article>';
        }).join("") + '</div>'
      : '<section class="planning-empty"><h3>No plot beats yet</h3><p>Add an act and sequence, then create the first beat.</p></section>';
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

  function openOutlineDialog(mode, itemId, actId, sequenceId) {
    state.outlineMode = mode;
    state.editingActId = actId || "";
    state.editingSequenceId = sequenceId || "";
    state.editingBeatId = itemId && mode === "beat" ? itemId : "";
    state.editingOutlineId = mode === "outline" ? itemId || "" : state.editingOutlineId;
    const outline = selectedOutline();
    const act = actId && outline ? (outline.acts || []).find(function (item) { return item.id === actId; }) : null;
    const sequence = sequenceId && act ? (act.sequences || []).find(function (item) { return item.id === sequenceId; }) : null;
    const beat = itemId && sequence ? (sequence.beats || []).find(function (item) { return item.id === itemId; }) : null;
    const dialog = root.querySelector("#planning-outline-dialog");
    const fields = root.querySelector("#planning-outline-fields");
    const title = root.querySelector("#planning-outline-dialog-title");
    const storyId = state.outlineStoryId || (outline ? outline.storyId : "");
    let html = "";
    if (mode === "outline") {
      title.textContent = outline && itemId ? "Edit outline" : "Create outline";
      html = '<label class="planning-field planning-field-wide"><span>Outline title</span><input id="outline-title" maxlength="160" value="' + escapeHtml(outline && outline.title || storyName(storyId) + " Plot Outline") + '" required></label>' +
        '<label class="planning-field planning-field-wide"><span>Summary <small>Optional</small></span><textarea id="outline-summary" rows="4" maxlength="4000">' + escapeHtml(outline ? outline.summary || "" : "") + '</textarea></label>';
    } else if (mode === "act") {
      title.textContent = act ? "Edit act" : "Create act";
      html = '<label class="planning-field planning-field-wide"><span>Act title</span><input id="outline-act-title" maxlength="160" value="' + escapeHtml(act ? act.title : "") + '" required></label>' +
        '<label class="planning-field planning-field-wide"><span>Description <small>Optional</small></span><textarea id="outline-act-description" rows="4" maxlength="4000">' + escapeHtml(act ? act.description || "" : "") + '</textarea></label>' +
        '<label class="planning-field planning-field-wide"><span>Purpose <small>Optional</small></span><textarea id="outline-act-purpose" rows="3" maxlength="3000">' + escapeHtml(act ? act.purpose || "" : "") + '</textarea></label>';
    } else if (mode === "sequence") {
      title.textContent = sequence ? "Edit sequence" : "Create sequence";
      html = '<label class="planning-field planning-field-wide"><span>Sequence title</span><input id="outline-sequence-title" maxlength="160" value="' + escapeHtml(sequence ? sequence.title : "") + '" required></label>' +
        '<label class="planning-field planning-field-wide"><span>Description <small>Optional</small></span><textarea id="outline-sequence-description" rows="4" maxlength="4000">' + escapeHtml(sequence ? sequence.description || "" : "") + '</textarea></label>' +
        '<label class="planning-field planning-field-wide"><span>Narrative purpose <small>Optional</small></span><textarea id="outline-sequence-purpose" rows="3" maxlength="3000">' + escapeHtml(sequence ? sequence.purpose || "" : "") + '</textarea></label>';
    } else {
      title.textContent = beat ? "Edit plot beat" : "Create plot beat";
      const characterOptions = state.characters.map(function (character) { return '<option value="' + escapeHtml(character.id) + '"' + (beat && beat.characterId === character.id ? " selected" : "") + '>' + escapeHtml(character.name || "Unnamed character") + '</option>'; }).join("");
      const placeOptions = state.places.map(function (place) { return '<option value="' + escapeHtml(place.id) + '"' + (beat && beat.placeId === place.id ? " selected" : "") + '>' + escapeHtml(place.name || "Unnamed place") + '</option>'; }).join("");
      const worldOptions = state.worldEntries.map(function (entry) { return '<option value="' + escapeHtml(entry.id) + '"' + (beat && beat.worldEntryId === entry.id ? " selected" : "") + '>' + escapeHtml(entry.name || "Unnamed entry") + '</option>'; }).join("");
      const cardOptions = (state.planning.sceneCards || []).map(function (card) { return '<option value="' + escapeHtml(card.id) + '"' + (beat && beat.sceneCardId === card.id ? " selected" : "") + '>' + escapeHtml(card.title || "Untitled scene card") + '</option>'; }).join("");
      const chapters = storyId ? chaptersFor(storyId).map(function (chapter) { return '<option value="' + escapeHtml(chapter.id) + '"' + (beat && beat.chapterId === chapter.id ? " selected" : "") + '>' + escapeHtml(chapter.title) + '</option>'; }).join("") : "";
      html = '<label class="planning-field planning-field-wide"><span>Beat title</span><input id="outline-beat-title" maxlength="160" value="' + escapeHtml(beat ? beat.title : "") + '" required></label>' +
        '<label class="planning-field planning-field-wide"><span>Short summary <small>Optional</small></span><textarea id="outline-beat-summary" rows="3" maxlength="3000">' + escapeHtml(beat ? beat.summary || "" : "") + '</textarea></label>' +
        '<label class="planning-field"><span>Category</span><select id="outline-beat-category">' + ["Opening","Inciting Incident","Rising Action","Turning Point","Midpoint","Complication","Climax","Resolution","Character Moment","Worldbuilding Reveal","Other"].map(function (category) { return '<option value="' + category + '"' + (beat && beat.category === category ? " selected" : "") + '>' + category + '</option>'; }).join("") + '</select></label>' +
        '<label class="planning-field"><span>Status</span><select id="outline-beat-status"><option>Idea</option><option>Planned</option><option>In Progress</option><option>Ready</option><option>Completed</option></select></label>' +
        '<label class="planning-field planning-field-wide"><span>What happens? <small>Optional</small></span><textarea id="outline-beat-details" rows="4" maxlength="5000">' + escapeHtml(beat ? beat.details || "" : "") + '</textarea></label>' +
        '<label class="planning-field planning-field-wide"><span>Why it matters <small>Optional</small></span><textarea id="outline-beat-purpose" rows="3" maxlength="3000">' + escapeHtml(beat ? beat.purpose || "" : "") + '</textarea></label>' +
        '<label class="planning-field planning-field-wide"><span>Conflict or obstacle <small>Optional</small></span><textarea id="outline-beat-conflict" rows="3" maxlength="3000">' + escapeHtml(beat ? beat.conflict || "" : "") + '</textarea></label>' +
        '<label class="planning-field"><span>Character <small>Optional</small></span><select id="outline-beat-character"><option value="">No character</option>' + characterOptions + '</select></label>' +
        '<label class="planning-field"><span>Place <small>Optional</small></span><select id="outline-beat-place"><option value="">No place</option>' + placeOptions + '</select></label>' +
        '<label class="planning-field"><span>World Entry <small>Optional</small></span><select id="outline-beat-world"><option value="">No world entry</option>' + worldOptions + '</select></label>' +
        '<label class="planning-field"><span>Chapter <small>Optional</small></span><select id="outline-beat-chapter"><option value="">No chapter</option>' + chapters + '</select></label>' +
        '<label class="planning-field planning-field-wide"><span>Planning Scene Card <small>Optional</small></span><select id="outline-beat-card"><option value="">No scene card</option>' + cardOptions + '</select></label>' +
        '<label class="planning-field planning-field-wide"><span>Private author notes <small>Optional</small></span><textarea id="outline-beat-notes" rows="4" maxlength="4000">' + escapeHtml(beat ? beat.privateNotes || "" : "") + '</textarea></label>';
    }
    fields.innerHTML = html;
    if (beat) {
      if (root.querySelector("#outline-beat-status")) root.querySelector("#outline-beat-status").value = beat.status || "Idea";
      if (root.querySelector("#outline-beat-category")) root.querySelector("#outline-beat-category").value = beat.category || "Other";
    }
    root.querySelector("#planning-outline-error").hidden = true;
    dialog.showModal();
  }

  function saveOutlineItem(event) {
    event.preventEvent && event.preventEvent();
    event.preventDefault();
    const mode = state.outlineMode;
    const now = new Date().toISOString();
    let outlines = Array.isArray(state.planning.outlines) ? state.planning.outlines : [];
    if (mode === "outline") {
      const title = root.querySelector("#outline-title").value.trim();
      if (!title) { showPlanningError("planning-outline-error", "Enter an outline title."); return; }
      if (!state.outlineStoryId) { showPlanningError("planning-outline-error", "Choose a Story."); return; }
      if (state.editingOutlineId) {
        outlines = outlines.map(function (outline) { return outline.id === state.editingOutlineId ? { ...outline, title: title, summary: root.querySelector("#outline-summary").value.trim(), updatedAt: now } : outline; });
      } else {
        const outline = { id: createId("plot-outline"), storyId: state.outlineStoryId, title: title, summary: root.querySelector("#outline-summary").value.trim(), acts: [], createdAt: now, updatedAt: now };
        outlines = outlines.concat(outline);
        state.editingOutlineId = outline.id;
      }
    } else {
      const outline = selectedOutline();
      if (!outline) { showPlanningError("planning-outline-error", "Create an outline first."); return; }
      let acts = Array.isArray(outline.acts) ? outline.acts : [];
      if (mode === "act") {
        const title = root.querySelector("#outline-act-title").value.trim();
        if (!title) { showPlanningError("planning-outline-error", "Enter an act title."); return; }
        const record = { id: state.editingActId || createId("plot-act"), title: title, description: root.querySelector("#outline-act-description").value.trim(), purpose: root.querySelector("#outline-act-purpose").value.trim(), status: "Idea", order: state.editingActId ? undefined : acts.length + 1, sequences: [], updatedAt: now };
        acts = state.editingActId
          ? acts.map(function (act) { return act.id === state.editingActId ? { ...act, title: record.title, description: record.description, purpose: record.purpose, updatedAt: now } : act; })
          : acts.concat(record);
      } else if (mode === "sequence") {
        const title = root.querySelector("#outline-sequence-title").value.trim();
        if (!title) { showPlanningError("planning-outline-error", "Enter a sequence title."); return; }
        acts = acts.map(function (act) {
          if (act.id !== state.editingActId) return act;
          const sequences = Array.isArray(act.sequences) ? act.sequences : [];
          const record = { id: state.editingSequenceId || createId("plot-sequence"), title: title, description: root.querySelector("#outline-sequence-description").value.trim(), purpose: root.querySelector("#outline-sequence-purpose").value.trim(), status: "Idea", beats: [], updatedAt: now };
          const nextSequences = state.editingSequenceId
            ? sequences.map(function (sequence) { return sequence.id === state.editingSequenceId ? { ...sequence, title: record.title, description: record.description, purpose: record.purpose, updatedAt: now } : sequence; })
            : sequences.concat(record);
          return { ...act, sequences: nextSequences };
        });
      } else if (mode === "beat") {
        const title = root.querySelector("#outline-beat-title").value.trim();
        if (!title) { showPlanningError("planning-outline-error", "Enter a plot beat title."); return; }
        acts = acts.map(function (act) {
          if (act.id !== state.editingActId) return act;
          const sequences = (act.sequences || []).map(function (sequence) {
            if (sequence.id !== state.editingSequenceId) return sequence;
            const beats = Array.isArray(sequence.beats) ? sequence.beats : [];
            const record = {
              id: state.editingBeatId || createId("plot-beat"),
              title: title,
              summary: root.querySelector("#outline-beat-summary").value.trim(),
              category: root.querySelector("#outline-beat-category").value,
              status: root.querySelector("#outline-beat-status").value,
              details: root.querySelector("#outline-beat-details").value.trim(),
              purpose: root.querySelector("#outline-beat-purpose").value.trim(),
              conflict: root.querySelector("#outline-beat-conflict").value.trim(),
              characterId: root.querySelector("#outline-beat-character").value,
              placeId: root.querySelector("#outline-beat-place").value,
              worldEntryId: root.querySelector("#outline-beat-world").value,
              chapterId: root.querySelector("#outline-beat-chapter").value,
              sceneCardId: root.querySelector("#outline-beat-card").value,
              privateNotes: root.querySelector("#outline-beat-notes").value.trim(),
              storyId: state.outlineStoryId,
              updatedAt: now
            };
            const nextBeats = state.editingBeatId
              ? beats.map(function (beat) { return beat.id === state.editingBeatId ? { ...beat, ...record } : beat; })
              : beats.concat({ ...record, createdAt: now });
            return { ...sequence, beats: nextBeats };
          });
          return { ...act, sequences: sequences };
        });
      }
      outlines = outlines.map(function (item) { return item.id === outline.id ? { ...item, acts: acts, updatedAt: now } : item; });
    }
    const next = { ...state.planning, outlines: outlines };
    if (!persistPlanning(next)) {
      showPlanningError("planning-outline-error", state.storageError);
      return;
    }
    state.planning = next;
    if (mode === "outline" && !state.editingOutlineId) {
      const created = next.outlines.filter(function (item) { return item.storyId === state.outlineStoryId; }).slice(-1)[0];
      if (created) state.editingOutlineId = created.id;
    }
    state.dirty = false;
    root.querySelector("#planning-outline-dialog").close();
    renderSection();
    showStatus("Plot outline updated.");
  }

  function deleteAct(actId) {
    const outline = selectedOutline();
    const act = outline && (outline.acts || []).find(function (item) { return item.id === actId; });
    if (!act || !window.confirm('Delete "' + (act.title || "this act") + '" and its sequences and beats?')) return;
    persistOutlineMutation(selectedOutline().id, function (nextOutline) {
      return { ...nextOutline, acts: (nextOutline.acts || []).filter(function (item) { return item.id !== actId; }) };
    });
  }

  function deleteSequence(actId, sequenceId) {
    if (!window.confirm("Delete this sequence and its plot beats?")) return;
    persistOutlineMutation(selectedOutline().id, function (nextOutline) {
      return { ...nextOutline, acts: (nextOutline.acts || []).map(function (act) {
        if (act.id !== actId) return act;
        return { ...act, sequences: (act.sequences || []).filter(function (sequence) { return sequence.id !== sequenceId; }) };
      }) };
    });
  }

  function deleteBeat(actId, sequenceId, beatId) {
    if (!window.confirm("Delete this plot beat?")) return;
    persistOutlineMutation(selectedOutline().id, function (nextOutline) {
      return { ...nextOutline, acts: (nextOutline.acts || []).map(function (act) {
        if (act.id !== actId) return act;
        return { ...act, sequences: (act.sequences || []).map(function (sequence) {
          if (sequence.id !== sequenceId) return sequence;
          return { ...sequence, beats: (sequence.beats || []).filter(function (beat) { return beat.id !== beatId; }) };
        }) };
      }) };
    });
  }

  function moveAct(actId, offset) {
    persistOutlineMutation(selectedOutline().id, function (nextOutline) {
      const acts = [...(nextOutline.acts || [])];
      const index = acts.findIndex(function (act) { return act.id === actId; });
      const target = index + offset;
      if (index < 0 || target < 0 || target >= acts.length) return nextOutline;
      [acts[index], acts[target]] = [acts[target], acts[index]];
      acts.forEach(function (act, index) { act.order = index + 1; });
      return { ...nextOutline, acts: acts };
    });
  }

  function moveSequence(actId, sequenceId, offset) {
    persistOutlineMutation(selectedOutline().id, function (nextOutline) {
      return { ...nextOutline, acts: (nextOutline.acts || []).map(function (act) {
        if (act.id !== actId) return act;
        const sequences = [...(act.sequences || [])];
        const index = sequences.findIndex(function (sequence) { return sequence.id === sequenceId; });
        const target = index + offset;
        if (index >= 0 && target >= 0 && target < sequences.length) {
          [sequences[index], sequences[target]] = [sequences[target], sequences[index]];
          sequences.forEach(function (sequence, index) { sequence.order = index + 1; });
        }
        return { ...act, sequences: sequences };
      }) };
    });
  }

  function moveBeat(actId, sequenceId, beatId, offset) {
    persistOutlineMutation(selectedOutline().id, function (nextOutline) {
      return { ...nextOutline, acts: (nextOutline.acts || []).map(function (act) {
        if (act.id !== actId) return act;
        return { ...act, sequences: (act.sequences || []).map(function (sequence) {
          if (sequence.id !== sequenceId) return sequence;
          const beats = [...(sequence.beats || [])];
          const index = beats.findIndex(function (beat) { return beat.id === beatId; });
          const target = index + offset;
          if (index >= 0 && target >= 0 && target < beats.length) {
            [beats[index], beats[target]] = [beats[target], beats[index]];
            beats.forEach(function (beat, index) { beat.order = index + 1; });
          }
          return { ...sequence, beats: beats };
        }) };
      }) };
    });
  }

  function persistOutlineMutation(outlineId, mutate) {
    const outline = state.planning.outlines.find(function (item) { return item.id === outlineId; });
    if (!outline) return;
    const updated = mutate(outline);
    const next = { ...state.planning, outlines: state.planning.outlines.map(function (item) { return item.id === outlineId ? { ...updated, updatedAt: new Date().toISOString() } : item; }) };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
    showStatus("Plot outline updated.");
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
    const outlineView = event.target.closest("[data-planning-outline-view]");
    if (outlineView) {
      state.outlineView = outlineView.dataset.planningOutlineView;
      renderSection();
      return;
    }
    const nav = event.target.closest("[data-planning-section]");
    if (nav) {
      state.section = nav.dataset.planningSection;
      location.hash = state.section === "start"
        ? "#project-planning"
        : "#project-planning/" + (state.section === "prompts" ? "prompts" : state.section === "scenes" ? "scenes" : "outline");
      renderSection();
      return;
    }
    const action = event.target.closest("[data-planning-action]");
    if (!action) return;
    const name = action.dataset.planningAction;
    if (name === "create-outline") openOutlineDialog("outline");
    if (name === "add-act") openOutlineDialog("act");
    if (name === "edit-act") openOutlineDialog("act", action.dataset.actId);
    if (name === "delete-act") deleteAct(action.dataset.actId);
    if (name === "move-act-up") moveAct(action.dataset.actId, -1);
    if (name === "move-act-down") moveAct(action.dataset.actId, 1);
    if (name === "toggle-act") {
      state.outlineExpanded[action.dataset.actId] = state.outlineExpanded[action.dataset.actId] === false;
      renderSection();
    }
    if (name === "toggle-sequence") {
      state.outlineExpanded[action.dataset.sequenceId] = state.outlineExpanded[action.dataset.sequenceId] === false;
      renderSection();
    }
    if (name === "add-sequence") openOutlineDialog("sequence", "", action.dataset.actId);
    if (name === "edit-sequence") openOutlineDialog("sequence", action.dataset.sequenceId, action.dataset.actId);
    if (name === "delete-sequence") deleteSequence(action.dataset.actId, action.dataset.sequenceId);
    if (name === "move-sequence-up") moveSequence(action.dataset.actId, action.dataset.sequenceId, -1);
    if (name === "move-sequence-down") moveSequence(action.dataset.actId, action.dataset.sequenceId, 1);
    if (name === "add-beat") openOutlineDialog("beat", "", action.dataset.actId, action.dataset.sequenceId);
    if (name === "edit-beat") openOutlineDialog("beat", action.dataset.beatId, action.dataset.actId, action.dataset.sequenceId);
    if (name === "delete-beat") deleteBeat(action.dataset.actId, action.dataset.sequenceId, action.dataset.beatId);
    if (name === "move-beat-up") moveBeat(action.dataset.actId, action.dataset.sequenceId, action.dataset.beatId, -1);
    if (name === "move-beat-down") moveBeat(action.dataset.actId, action.dataset.sequenceId, action.dataset.beatId, 1);
    if (name === "close-outline") root.querySelector("#planning-outline-dialog")?.close();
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
    if (event.target.id === "planning-outline-story") {
      state.outlineStoryId = event.target.value;
      state.editingOutlineId = "";
      renderSection();
      return;
    }
    if (event.target.dataset && event.target.dataset.outlineView) {
      state.outlineView = event.target.dataset.outlineView;
      renderSection();
      return;
    }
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
    if (event.target.id === "planning-outline-form") {
      saveOutlineItem(event);
      return;
    }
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
