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
    sceneSort: "board",
    moodboardQuery: "",
    moodboardCategory: "",
    moodboardSort: "updated",
    editingMoodboardId: "",
    editingMoodboardItemId: "",
    whatIfStoryId: "",
    whatIfCategory: "Unexpected Events",
    timelineView: "timeline",
    timelineQuery: "",
    timelineCategory: "",
    timelineCharacter: "",
    timelinePlotline: "",
    timelineStoryId: "",
    timelineSort: "chronological",
    editingTimelineId: "",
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
    goalFilter: "active",
    editingGoalId: "",
    notesTab: "notes",
    noteSearch: "",
    noteCategory: "",
    noteStatus: "active",
    editingNoteId: "",
    taskSearch: "",
    taskStatus: "all",
    taskDueFilter: "",
    editingTaskId: "",
    continuityTab: "facts",
    continuitySearch: "",
    continuityCategory: "",
    continuityIssueStatus: "open",
    editingFactId: "",
    editingIssueId: "",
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
    if (hash.startsWith("#project-planning/moodboards")) state.section = "moodboards";
    else if (hash.startsWith("#project-planning/what-if")) state.section = "what-if";
    else if (hash.startsWith("#project-planning/relationships")) state.section = "relationships";
    else if (hash.startsWith("#project-planning/timeline")) state.section = "timeline";
    else if (hash.startsWith("#project-planning/outline")) state.section = "outline";
    else if (hash.startsWith("#project-planning/prompts")) state.section = "prompts";
    else if (hash.startsWith("#project-planning/scenes")) state.section = "scenes";
    else if (hash.startsWith("#project-planning/goals")) state.section = "goals";
    else if (hash.startsWith("#project-planning/notes")) state.section = "notes";
    else if (hash.startsWith("#project-planning/continuity")) state.section = "continuity";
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
    if (!Array.isArray(planning.goals)) planning.goals = [];
    if (!Array.isArray(planning.notes)) planning.notes = [];
    if (!Array.isArray(planning.tasks)) planning.tasks = [];
    if (!Array.isArray(planning.continuityFacts)) planning.continuityFacts = [];
    if (!Array.isArray(planning.continuityIssues)) planning.continuityIssues = [];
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

  const PLANNING_GROUPS = [
    {
      id: "outline",
      label: "Outline",
      sections: [
        { id: "start", label: "Start Here" },
        { id: "outline", label: "Plot Outline" },
        { id: "timeline", label: "Master Timeline" },
        { id: "scenes", label: "Scene Cards" }
      ]
    },
    {
      id: "ideas",
      label: "Ideas",
      sections: [
        { id: "prompts", label: "Prompts" },
        { id: "moodboards", label: "Moodboards" },
        { id: "what-if", label: "What If?" }
      ]
    },
    {
      id: "tracking",
      label: "Tracking",
      sections: [
        { id: "relationships", label: "Relationships" },
        { id: "goals", label: "Writing Goals" },
        { id: "notes", label: "Notes & Tasks" },
        { id: "continuity", label: "Continuity" }
      ]
    }
  ];
  const lastSectionByGroup = {};

  function planningGroupForSection(sectionId) {
    return PLANNING_GROUPS.find(function (group) {
      return group.sections.some(function (section) { return section.id === sectionId; });
    }) || PLANNING_GROUPS[0];
  }

  function renderPlanningNav() {
    const activeGroup = planningGroupForSection(state.section);
    lastSectionByGroup[activeGroup.id] = state.section;
    const groupButtons = PLANNING_GROUPS.map(function (group) {
      const active = group.id === activeGroup.id;
      return '<button type="button" data-planning-group="' + group.id + '" class="' + (active ? "is-active" : "") + '" aria-pressed="' + (active ? "true" : "false") + '">' + escapeHtml(group.label) + '</button>';
    }).join("");
    const sectionButtons = activeGroup.sections.map(function (section) {
      const active = section.id === state.section;
      return '<button type="button" data-planning-section="' + section.id + '" class="' + (active ? "is-active" : "") + '" aria-current="' + (active ? "page" : "false") + '">' + escapeHtml(section.label) + '</button>';
    }).join("");
    return '<nav class="planning-nav-shell" aria-label="Planning sections">' +
      '<div class="planning-group-nav" role="group" aria-label="Planning categories">' + groupButtons + '</div>' +
      '<div class="planning-nav" role="group" aria-label="' + escapeHtml(activeGroup.label) + ' views">' + sectionButtons + '</div>' +
    '</nav>';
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

    const existingShell = root.querySelector(".planning-nav-shell");
    const existingContent = root.querySelector("#planning-content");
    if (existingShell && existingContent) {
      syncPlanningNav(existingShell);
      renderSection();
      return;
    }

    root.innerHTML =
      '<header class="planning-header"><div>' +
        '<h1 id="planning-title" tabindex="-1">Planning</h1>' +
        '<p>Outlines, ideas, and story tracking.</p></div></header>' +
      renderPlanningNav() +
      '<div id="planning-content" class="planning-content"></div>' +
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
          '<label class="planning-field"><span>Act or group</span><input id="planning-scene-act" maxlength="80" placeholder="Act 1"></label>' +
          '<label class="planning-field"><span>POV character</span><select id="planning-scene-pov"></select></label>' +
          '<label class="planning-field"><span>Location</span><input id="planning-scene-location" maxlength="120"></label>' +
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
        '</form></dialog>' +
        '<dialog class="planning-dialog" id="planning-timeline-event-dialog"><form id="planning-timeline-event-form">' +
          '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Master Timeline</p><h2 id="planning-timeline-event-title">Create event</h2></div>' +
          '<div class="planning-field-grid" id="planning-timeline-event-fields"></div>' +
          '<p class="planning-form-error" id="planning-timeline-event-error" role="alert" hidden></p>' +
          '<div class="planning-dialog-actions"><button class="button button-secondary" type="button" data-planning-action="close-timeline-event">Cancel</button>' +
            '<button class="button button-primary" type="submit">Save event</button></div>' +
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

  function syncPlanningNav(navShell) {
    if (!navShell) return;
    const activeGroup = planningGroupForSection(state.section);
    lastSectionByGroup[activeGroup.id] = state.section;
    navShell.querySelectorAll("[data-planning-group]").forEach(function (btn) {
      const active = btn.dataset.planningGroup === activeGroup.id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const subNav = navShell.querySelector(".planning-nav");
    if (!subNav) return;
    const expectedLabel = activeGroup.label + " views";
    if (subNav.getAttribute("aria-label") !== expectedLabel) {
      subNav.setAttribute("aria-label", expectedLabel);
      const indicator = subNav.querySelector(":scope > .ft-tab-indicator");
      subNav.innerHTML = activeGroup.sections.map(function (section) {
        const active = section.id === state.section;
        return '<button type="button" data-planning-section="' + section.id + '" class="' + (active ? "is-active" : "") + '" aria-current="' + (active ? "page" : "false") + '">' + escapeHtml(section.label) + '</button>';
      }).join("");
      if (indicator) subNav.prepend(indicator);
    } else {
      subNav.querySelectorAll("[data-planning-section]").forEach(function (btn) {
        const active = btn.dataset.planningSection === state.section;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-current", active ? "page" : "false");
      });
    }
  }

  function renderSection() {
    const content = root.querySelector("#planning-content");
    if (!content) return;
    const navShell = root.querySelector(".planning-nav-shell");
    if (navShell) syncPlanningNav(navShell);
    if (state.section === "timeline") renderTimeline(content);
    else if (state.section === "moodboards") renderMoodboards(content);
    else if (state.section === "what-if") renderWhatIf(content);
    else if (state.section === "relationships") renderRelationshipMap(content);
    else if (state.section === "outline") renderOutline(content);
    else if (state.section === "prompts") renderPrompts(content);
    else if (state.section === "scenes") renderSceneCards(content);
    else if (state.section === "goals") renderGoals(content);
    else if (state.section === "notes") renderNotesAndTasks(content);
    else if (state.section === "continuity") renderContinuity(content);
    else renderStart(content);
    state.shownSection = state.section;
  }

  function storyName(storyId) {
    if (!storyId) return "";
    const story = state.stories.find(function (item) { return item.id === storyId; });
    return story ? (story.title || story.name || "Untitled story") : "Unavailable story";
  }

  function timelineEvents() {
    return Array.isArray(state.planning.events) ? state.planning.events : [];
  }

  function chapterName(storyId, chapterId) {
    if (!chapterId) return "";
    const chapter = chaptersFor(storyId).find(function (item) { return item.id === chapterId; });
    return chapter ? chapter.title : "Unavailable chapter";
  }

  function entityName(type, id) {
    if (!id) return "";
    if (type === "story") return storyName(id);
    if (type === "character") {
      const character = state.characters.find(function (item) { return item.id === id; });
      return character ? (character.name || "Unnamed character") : "Unavailable character";
    }
    if (type === "place") {
      const place = state.places.find(function (item) { return item.id === id; });
      return place ? (place.name || "Unnamed place") : "Unavailable place";
    }
    if (type === "entry") {
      const entry = state.worldEntries.find(function (item) { return item.id === id; });
      return entry ? (entry.name || "Unnamed world entry") : "Unavailable world entry";
    }
    if (type === "sceneCard") {
      const card = (state.planning.sceneCards || []).find(function (item) { return item.id === id; });
      return card ? (card.title || "Untitled scene card") : "Unavailable scene card";
    }
    if (type === "beat") {
      let found = null;
      (state.planning.outlines || []).forEach(function (outline) {
        (outline.acts || []).forEach(function (act) {
          (act.sequences || []).forEach(function (sequence) {
            (sequence.beats || []).forEach(function (beat) {
              if (beat.id === id) found = beat;
            });
          });
        });
      });
      return found ? (found.title || "Untitled plot beat") : "Unavailable plot beat";
    }
    return "Unavailable record";
  }

  function normalizeTimelineEvent(event) {
    return {
      id: typeof event.id === "string" ? event.id : createId("timeline-event"),
      title: typeof event.title === "string" ? event.title : "Untitled event",
      summary: typeof event.summary === "string" ? event.summary : "",
      description: typeof event.description === "string" ? event.description : "",
      category: typeof event.category === "string" ? event.category : "Other",
      status: typeof event.status === "string" ? event.status : "Idea",
      tags: Array.isArray(event.tags) ? event.tags : [],
      dateText: typeof event.dateText === "string" ? event.dateText : "",
      dateStart: typeof event.dateStart === "string" ? event.dateStart : "",
      dateEnd: typeof event.dateEnd === "string" ? event.dateEnd : "",
      approximate: event.approximate === true,
      era: typeof event.era === "string" ? event.era : "",
      plotline: typeof event.plotline === "string" ? event.plotline : "",
      manualOrder: Number.isFinite(Number(event.manualOrder)) ? Number(event.manualOrder) : 0,
      unknownDate: event.unknownDate === true,
      narrativeOrder: typeof event.narrativeOrder === "string" ? event.narrativeOrder : "",
      privateNotes: typeof event.privateNotes === "string" ? event.privateNotes : "",
      storyId: typeof event.storyId === "string" ? event.storyId : "",
      chapterId: typeof event.chapterId === "string" ? event.chapterId : "",
      characterIds: Array.isArray(event.characterIds) ? event.characterIds.filter(function (id) { return typeof id === "string"; }) : [],
      placeIds: Array.isArray(event.placeIds) ? event.placeIds.filter(function (id) { return typeof id === "string"; }) : [],
      worldEntryIds: Array.isArray(event.worldEntryIds) ? event.worldEntryIds.filter(function (id) { return typeof id === "string"; }) : [],
      plotBeatIds: Array.isArray(event.plotBeatIds) ? event.plotBeatIds.filter(function (id) { return typeof id === "string"; }) : [],
      sceneCardIds: Array.isArray(event.sceneCardIds) ? event.sceneCardIds.filter(function (id) { return typeof id === "string"; }) : [],
      seriesId: typeof event.seriesId === "string" ? event.seriesId : "",
      createdAt: typeof event.createdAt === "string" ? event.createdAt : "",
      updatedAt: typeof event.updatedAt === "string" ? event.updatedAt : ""
    };
  }

  function chronologicalDateKey(event) {
    if (event.unknownDate || (!event.dateText && !event.dateStart && !event.dateEnd)) return "9999~";
    const value = event.dateText || event.dateStart;
    const normalized = String(value).trim();
    if (/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(normalized)) return normalized.replace(/-/g, "");
    return "9998~" + normalized.toLocaleLowerCase();
  }

  function eventDateLabel(event) {
    if (event.unknownDate) return "Unspecified date";
    if (event.era) return event.era + (event.dateText ? " · " + event.dateText : "");
    if (event.dateStart && event.dateEnd) return event.dateStart + " — " + event.dateEnd;
    if (event.dateText) return event.approximate ? "Approximately " + event.dateText : event.dateText;
    if (event.dateStart) return event.dateStart;
    return "Unspecified date";
  }

  function renderTimelineList(events) {
    return '<div class="planning-timeline-list">' + events.map(function (event) {
      return timelineEventCard(event);
    }).join("") + '</div>';
  }

  function renderTimelineView(dated, undated) {
    const groups = {};
    dated.forEach(function (event) {
      const label = event.era || (event.dateText ? event.dateText : event.dateStart || "Other date");
      groups[label] = groups[label] || [];
      groups[label].push(event);
    });
    return '<div class="planning-timeline-view">' +
      Object.keys(groups).map(function (label) {
        return '<section class="planning-timeline-period"><h3>' + escapeHtml(label) + '</h3><div>' +
          groups[label].map(function (event) { return timelineEventCard(event); }).join("") + '</div></section>';
      }).join("") +
      (undated.length ? '<section class="planning-timeline-period"><h3>Unplaced / Manual order</h3><div>' +
        undated.map(function (event) { return timelineEventCard(event); }).join("") + '</div></section>' : '') +
      '</div>';
  }

  function timelineEventCard(event) {
    const linkedNames = [];
    event.characterIds.forEach(function (id) { linkedNames.push(entityName("character", id)); });
    event.placeIds.forEach(function (id) { linkedNames.push(entityName("place", id)); });
    event.worldEntryIds.forEach(function (id) { linkedNames.push(entityName("entry", id)); });
    event.sceneCardIds.forEach(function (id) { linkedNames.push(entityName("sceneCard", id)); });
    event.plotBeatIds.forEach(function (id) { linkedNames.push(entityName("beat", id)); });
    if (event.storyId) linkedNames.push(storyName(event.storyId));
    return '<article class="planning-timeline-event"><div><span class="planning-card-meta">' + escapeHtml(event.category) + ' · ' + escapeHtml(event.status) + '</span>' +
      '<h3>' + escapeHtml(event.title) + '</h3><p class="planning-timeline-date">' + escapeHtml(eventDateLabel(event)) + '</p>' +
      '<p>' + escapeHtml(event.summary || "No summary.") + '</p>' + dateWarning(event) +
      (event.plotline ? '<p>Plotline: ' + escapeHtml(event.plotline) + '</p>' : '') +
      (linkedNames.length ? '<p class="planning-card-link">Linked: ' + linkedNames.map(escapeHtml).join(" · ") + '</p>' : '') +
      '</div><div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="edit-timeline-event" data-event-id="' + escapeHtml(event.id) + '">Edit</button>' +
      '<button class="button button-secondary" type="button" data-planning-action="duplicate-timeline-event" data-event-id="' + escapeHtml(event.id) + '">Duplicate</button>' +
      '<button class="button button-secondary" type="button" data-planning-action="delete-timeline-event" data-event-id="' + escapeHtml(event.id) + '">Delete</button></div></article>';
  }

  function optionIds(items, selectedIds) {
    const selected = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    return items.map(function (item) {
      return '<option value="' + escapeHtml(item.id) + '"' + (selected.has(item.id) ? " selected" : "") + '>' +
        escapeHtml(item.name || item.title || "Untitled record") + '</option>';
    }).join("");
  }

  function openTimelineEditor(event) {
    state.editingTimelineId = event ? event.id : "";
    const dialog = root.querySelector("#planning-timeline-event-dialog");
    if (!dialog) return;
    root.querySelector("#planning-timeline-event-title").textContent = event ? "Edit timeline event" : "Create timeline event";
    root.querySelector("#planning-timeline-event-error").hidden = true;
    root.querySelector("#planning-timeline-event-fields").innerHTML =
      '<label class="planning-field planning-field-wide"><span>Event title</span><input id="timeline-event-name" required maxlength="160" value="' + escapeHtml(event ? event.title : "") + '"></label>' +
      '<label class="planning-field planning-field-wide"><span>Summary</span><textarea id="timeline-event-summary" rows="3" maxlength="4000">' + escapeHtml(event ? event.summary : "") + '</textarea></label>' +
      '<label class="planning-field planning-field-wide"><span>Detailed description <small>Optional</small></span><textarea id="timeline-event-description" rows="5" maxlength="8000">' + escapeHtml(event ? event.description : "") + '</textarea></label>' +
      '<label class="planning-field"><span>Category</span><select id="timeline-event-category">' +
        ["Historical Event","World Event","Political Event","Cultural Event","Conflict or Crisis","Discovery or Invention","Character Life Event","Story Event","Relationship Event","Worldbuilding Event","Other"].map(function (category) {
          return '<option value="' + escapeHtml(category) + '"' + ((event ? event.category : "Other") === category ? " selected" : "") + '>' + escapeHtml(category) + '</option>';
        }).join("") + '</select></label>' +
      '<label class="planning-field"><span>Status</span><select id="timeline-event-status"><option>Idea</option><option>Planned</option><option>Occurred</option><option>Resolved</option></select></label>' +
      '<label class="planning-field planning-field-wide"><span>Tags <small>Comma separated</small></span><input id="timeline-event-tags" maxlength="300" value="' + escapeHtml(event ? event.tags.join(", ") : "") + '"></label>' +
      '<label class="planning-field planning-field-wide"><span>Fictional or display date <small>Preserved as entered</small></span><input id="timeline-event-date" maxlength="160" value="' + escapeHtml(event ? event.dateText : "") + '" placeholder="Year 412, Third Age, Winter of the Red Moon"></label>' +
      '<label class="planning-field"><span>Date start <small>Optional</small></span><input id="timeline-event-start" maxlength="160" value="' + escapeHtml(event ? event.dateStart : "") + '"></label>' +
      '<label class="planning-field"><span>Date end <small>Optional</small></span><input id="timeline-event-end" maxlength="160" value="' + escapeHtml(event ? event.dateEnd : "") + '"></label>' +
      '<label class="planning-field planning-field-wide"><span>Plotline <small>Optional</small></span><input id="timeline-event-plotline" maxlength="80" value="' + escapeHtml(event ? event.plotline : "") + '"></label>' +
      '<label class="planning-field planning-field-wide"><span>Era or period <small>Optional</small></span><input id="timeline-event-era" maxlength="160" value="' + escapeHtml(event ? event.era : "") + '"></label>' +
      '<label class="planning-field"><span>Manual chronological position</span><input id="timeline-event-manual" type="number" value="' + escapeHtml(event ? event.manualOrder : 0) + '"></label>' +
      '<label class="planning-field"><span>Approximate date</span><select id="timeline-event-approximate"><option value="false">No</option><option value="true"' + (event && event.approximate ? " selected" : "") + '>Yes</option></select></label>' +
      '<label class="planning-field planning-field-wide"><span>Unknown or unspecified date</span><select id="timeline-event-unknown"><option value="false">No</option><option value="true"' + (event && event.unknownDate ? " selected" : "") + '>Yes</option></select></label>' +
      '<label class="planning-field planning-field-wide"><span>Narrative order note <small>Optional</small></span><input id="timeline-event-narrative" maxlength="300" value="' + escapeHtml(event ? event.narrativeOrder : "") + '"></label>' +
      '<label class="planning-field planning-field-wide"><span>Private author notes <small>Optional</small></span><textarea id="timeline-event-private" rows="4" maxlength="5000">' + escapeHtml(event ? event.privateNotes : "") + '</textarea></label>' +
      '<label class="planning-field planning-field-wide"><span>Story <small>Optional</small></span><select id="timeline-event-story">' + storyOptions(event ? event.storyId : "") + '</select></label>' +
      '<label class="planning-field planning-field-wide"><span>Chapter <small>Optional</small></span><select id="timeline-event-chapter">' + chapterOptions(event ? event.storyId : "", event ? event.chapterId : "") + '</select></label>' +
      '<label class="planning-field"><span>Characters <small>Optional</small></span><select id="timeline-event-characters" multiple>' + optionIds(state.characters.filter(function (item) { return !item.archivedAt; }), event ? event.characterIds : []) + '</select></label>' +
      '<label class="planning-field"><span>Places <small>Optional</small></span><select id="timeline-event-places" multiple>' + optionIds(state.places, event ? event.placeIds : []) + '</select></label>' +
      '<label class="planning-field"><span>World Entries <small>Optional</small></span><select id="timeline-event-world" multiple>' + optionIds(state.worldEntries, event ? event.worldEntryIds : []) + '</select></label>' +
      '<label class="planning-field"><span>Planning Scene Cards <small>Optional</small></span><select id="timeline-event-cards" multiple>' + optionIds(state.planning.sceneCards || [], event ? event.sceneCardIds : []) + '</select></label>' +
      '<label class="planning-field planning-field-wide"><span>Plot Beats <small>Optional</small></span><select id="timeline-event-beats" multiple>' + timelineBeatOptions(event ? event.plotBeatIds : []) + '</select></label>';
    if (event) root.querySelector("#timeline-event-status").value = event.status || "Idea";
    dialog.showModal();
  }

  function timelineBeatOptions(selectedIds) {
    const selected = new Set(Array.isArray(selectedIds) ? selectedIds : []);
    const beats = [];
    (state.planning.outlines || []).forEach(function (outline) {
      (outline.acts || []).forEach(function (act) {
        (act.sequences || []).forEach(function (sequence) {
          (sequence.beats || []).forEach(function (beat) {
            beats.push({ id: beat.id, title: beat.title || "Untitled plot beat" });
          });
        });
      });
    });
    return beats.map(function (beat) {
      return '<option value="' + escapeHtml(beat.id) + '"' + (selected.has(beat.id) ? " selected" : "") + '>' + escapeHtml(beat.title) + '</option>';
    }).join("");
  }

  function selectedMultiOptions(id) {
    const select = root.querySelector("#" + id);
    return select ? Array.from(select.selectedOptions).map(function (option) { return option.value; }) : [];
  }

  function recentDate(record) {
    const value = record.updatedAt || record.createdAt;
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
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

  function renderMoodboards(content) {
    const boards = Array.isArray(state.planning.moodboards) ? state.planning.moodboards : [];
    const query = state.moodboardQuery.trim().toLocaleLowerCase();
    const filtered = boards.filter(function (board) {
      const haystack = [board.title, board.description, board.theme, board.category, (board.tags || []).join(" ")].join(" ").toLocaleLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (state.moodboardCategory && (board.category || "Other") !== state.moodboardCategory) return false;
      return true;
    }).slice().sort(function (a, b) {
      if (state.moodboardSort === "title") return String(a.title || "").localeCompare(String(b.title || ""));
      return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
    });
    const categories = Array.from(new Set(boards.map(function (board) { return board.category || "Other"; }))).sort();
    content.innerHTML =
      '<div class="planning-section-heading"><div><p class="story-library-eyebrow">Creative planning</p><h2>Moodboards</h2>' +
        '<p>Collect visual direction, atmosphere, and creative references.</p></div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-moodboard">Create board</button></div>' +
      '<div class="planning-controls">' +
        '<label><span class="visually-hidden">Search moodboards</span><input id="planning-moodboard-search" type="search" placeholder="Search moodboards..." value="' + escapeHtml(state.moodboardQuery) + '"></label>' +
        '<label><span class="visually-hidden">Filter moodboard category</span><select id="planning-moodboard-category"><option value="">All categories</option>' +
          categories.map(function (category) { return '<option value="' + escapeHtml(category) + '"' + (state.moodboardCategory === category ? " selected" : "") + '>' + escapeHtml(category) + '</option>'; }).join("") +
        '</select></label><label><span class="visually-hidden">Sort moodboards</span><select id="planning-moodboard-sort"><option value="updated"' + (state.moodboardSort === "updated" ? " selected" : "") + '>Recently updated</option><option value="title"' + (state.moodboardSort === "title" ? " selected" : "") + '>Title A to Z</option></select></label>' +
      '</div>' +
      (filtered.length ? '<div class="planning-moodboard-grid">' + filtered.map(function (board) {
        const items = Array.isArray(board.items) ? board.items : [];
        const cover = items.map(function (item) { return safeImageSource(item.image || item.source); }).find(Boolean);
        return '<article class="planning-moodboard-card"><div class="planning-moodboard-cover">' +
          (cover ? '<img src="' + escapeHtml(cover) + '" alt="" data-planning-image>' : '<span aria-hidden="true">Mood</span>') +
          '</div><div><span class="planning-card-meta">' + escapeHtml(board.category || "Moodboard") + '</span>' +
          '<h3>' + escapeHtml(board.title || "Untitled board") + '</h3><p>' + escapeHtml(board.description || "No description.") + '</p>' +
          '<small>' + items.length + (items.length === 1 ? " reference" : " references") + '</small></div>' +
          '<div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="edit-moodboard" data-moodboard-id="' + escapeHtml(board.id) + '">Edit board</button>' +
          '<button class="button button-secondary" type="button" data-planning-action="delete-moodboard" data-moodboard-id="' + escapeHtml(board.id) + '">Delete</button></div></article>';
      }).join("") + '</div>' :
      '<section class="planning-empty"><h3>No moodboards found</h3><p>Create a board or change the current filters.</p><button class="button button-primary" type="button" data-planning-action="create-moodboard">Create board</button></section>');
  }

  function renderWhatIf(content) {
    const categories = ["Unexpected Events", "Character Choices", "Setting and Atmosphere", "World Rules", "Relationships", "Plot Consequences"];
    content.innerHTML =
      '<div class="planning-section-heading"><div><p class="story-library-eyebrow">Creative prompts</p><h2>What If?</h2>' +
        '<p>Explore local writing possibilities using existing project records.</p></div></div>' +
      '<div class="planning-what-if-controls"><label>Story<select id="what-if-story"><option value="">Choose a story</option>' +
        state.stories.map(function (story) { return '<option value="' + escapeHtml(story.id) + '"' + (state.whatIfStoryId === story.id ? " selected" : "") + '>' + escapeHtml(story.title || "Untitled story") + '</option>'; }).join("") +
      '</select></label><label>Prompt category<select id="what-if-category">' +
        categories.map(function (category) { return '<option value="' + escapeHtml(category) + '"' + (state.whatIfCategory === category ? " selected" : "") + '>' + escapeHtml(category) + '</option>'; }).join("") +
      '</select></label><button class="button button-primary" type="button" data-planning-action="generate-what-if">Generate prompt</button></div>' +
      '<div id="what-if-result" class="planning-what-if-result"><p>Select a Story and generate a local writing prompt.</p></div>';
  }

  function generateWhatIf() {
    const story = state.stories.find(function (item) { return item.id === state.whatIfStoryId; });
    if (!story) {
      const target = root.querySelector("#what-if-result");
      if (target) target.innerHTML = '<p>Choose an existing Story first.</p>';
      return;
    }
    const character = state.characters[Math.floor(Math.random() * state.characters.length)];
    const place = state.places[Math.floor(Math.random() * state.places.length)];
    const entry = state.worldEntries[Math.floor(Math.random() * state.worldEntries.length)];
    const title = story.title || "this story";
    const prompts = {
      "Unexpected Events": "What if " + (character ? character.name : "a key character") + " discovered something unexpected in " + (place ? place.name : "a familiar place") + " during " + title + "?",
      "Character Choices": "What if " + (character ? character.name : "a main character") + " chose to protect " + (entry ? entry.name : "a world secret") + " instead of following the expected plan?",
      "Setting and Atmosphere": "What if " + (place ? place.name : "a familiar setting") + " suddenly felt unsafe for " + (character ? character.name : "the characters") + "?",
      "World Rules": "What if a rule governing " + (entry ? entry.name : "the world") + " stopped working in the middle of " + title + "?",
      "Relationships": "What if " + (character ? character.name : "two characters") + " learned that a trusted relationship had been based on a hidden choice?",
      "Plot Consequences": "What if the next decision in " + title + " created a consequence that no character could undo?"
    };
    const prompt = prompts[state.whatIfCategory] || prompts["Unexpected Events"];
    const target = root.querySelector("#what-if-result");
    if (target) target.innerHTML = '<article class="planning-what-if-card"><span class="planning-card-meta">' + escapeHtml(state.whatIfCategory) + '</span><h3>' + escapeHtml(prompt) + '</h3>' +
      '<button class="button button-primary" type="button" data-planning-action="save-what-if" data-prompt="' + escapeHtml(prompt) + '">Save as prompt</button></article>';
  }

  function relationshipRecords() {
    const relationships = read("FictionTales.character-relationships.v1", []);
    return Array.isArray(relationships) ? relationships.filter(function (relationship) {
      return relationship && typeof relationship.characterA === "string" && typeof relationship.characterB === "string";
    }) : [];
  }

  function renderRelationshipMap(content) {
    const characters = Array.isArray(state.characters)
      ? state.characters.filter(function (character) { return !character.archivedAt; })
      : [];
    const relationships = relationshipRecords();
    content.innerHTML =
      '<div class="planning-section-heading"><div><p class="story-library-eyebrow">Character planning</p><h2>Character Relationships</h2>' +
        '<p>View existing Characters relationships without creating duplicate records.</p></div></div>' +
      '<div class="planning-view-controls"><button type="button" data-planning-relationship-view="map" class="is-active">Map</button>' +
        '<button type="button" data-planning-relationship-view="matrix">Matrix</button></div>' +
      '<div id="planning-relationship-view">' +
        (relationships.length
          ? renderRelationshipMapGrid(characters, relationships)
          : renderRelationshipMapGrid(characters, [])) +
      '</div>' +
      (relationships.length ? '' : '<section class="planning-empty"><h3>No character relationships yet</h3><p>Create relationships in Characters; they will appear here automatically.</p>' +
        '<a class="button button-secondary" href="#project-characters/cast">Open Cast</a></section>');
  }

  // Characters with a relationship, placed around a circle. The cards below remain the text view.
  function renderRelationshipGraph(characters, relationships) {
    const linked = characters.filter(function (c) { return relationships.some(function (r) { return r.characterA === c.id || r.characterB === c.id; }); });
    if (linked.length < 2 || linked.length > 24) return "";
    const at = new Map(linked.map(function (c, i) {
      const angle = 2 * Math.PI * i / linked.length - Math.PI / 2;
      return [c.id, { x: 400 + 290 * Math.cos(angle), y: 250 + 190 * Math.sin(angle) }];
    }));
    const lines = relationships.map(function (r) {
      const a = at.get(r.characterA), b = at.get(r.characterB);
      if (!a || !b) return "";
      return '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/><text class="edge" x="' + (a.x + (b.x - a.x) * .4) + '" y="' + (a.y + (b.y - a.y) * .4) + '">' + escapeHtml(r.type || "Relationship") + '</text>';
    }).join("");
    const nodes = linked.map(function (c) {
      const p = at.get(c.id);
      return '<a href="#project-characters/profile/' + encodeURIComponent(c.id) + '"><circle cx="' + p.x + '" cy="' + p.y + '" r="26"/><text x="' + p.x + '" y="' + (p.y + 44) + '">' + escapeHtml(c.name || "Unnamed character") + '</text></a>';
    }).join("");
    return '<svg class="relationship-graph" viewBox="0 0 800 500" role="group" aria-label="Relationship graph">' + lines + nodes + '</svg>';
  }

  function renderRelationshipMapGrid(characters, relationships) {
    characters = Array.isArray(characters) ? characters : [];
    relationships = Array.isArray(relationships) ? relationships : [];
    return renderRelationshipGraph(characters, relationships) + '<div class="planning-relationship-map"><div class="planning-relationship-nodes">' +
      characters.map(function (character) {
        return '<article class="planning-relationship-node"><h3>' + escapeHtml(character.name || "Unnamed character") + '</h3>' +
          '<p>' + escapeHtml(character.role || "Role not set") + '</p></article>';
      }).join("") + '</div><div class="planning-relationship-edges">' +
      relationships.map(function (relationship) {
        const first = characters.find(function (character) { return character.id === relationship.characterA; });
        const second = characters.find(function (character) { return character.id === relationship.characterB; });
        if (!first || !second) return "";
        return '<article><strong>' + escapeHtml(relationship.type || "Relationship") + '</strong><p>' +
          escapeHtml(first.name || "Unnamed character") + ' ↔ ' + escapeHtml(second.name || "Unnamed character") +
          (relationship.status ? " · " + escapeHtml(relationship.status) : "") + '</p></article>';
      }).join("") + '</div></div>';
  }

  function renderRelationshipMatrix() {
    const characters = Array.isArray(state.characters)
      ? state.characters.filter(function (character) { return !character.archivedAt; })
      : [];
    const relationships = relationshipRecords();
    if (!characters.length) return '<section class="planning-empty"><h3>No characters to compare</h3></section>';
    return '<p class="planning-matrix-hint" id="planning-matrix-hint">Scroll horizontally to compare all characters →</p>' +
      '<div class="planning-relationship-matrix" role="region" aria-label="Character relationship matrix" aria-describedby="planning-matrix-hint" tabindex="0">' +
      '<table><thead><tr><th scope="col">Character</th>' + characters.map(function (character) {
        return '<th scope="col">' + escapeHtml(character.name || "Unnamed") + '</th>';
      }).join("") + '</tr></thead><tbody>' + characters.map(function (row) {
        return '<tr><th scope="row">' + escapeHtml(row.name || "Unnamed") + '</th>' + characters.map(function (column) {
          if (row.id === column.id) return '<td>—</td>';
          const relationship = relationships.find(function (item) {
            return (item.characterA === row.id && item.characterB === column.id) ||
              (item.characterB === row.id && item.characterA === column.id);
          });
          return '<td>' + (relationship ? escapeHtml(relationship.type || relationship.status || "Related") : "None") + '</td>';
        }).join("") + '</tr>';
      }).join("") + '</tbody></table></div>';
  }

  function renderStart(content) {
    const planning = state.planning;
    const prompts = Array.isArray(planning.prompts) ? planning.prompts : [];
    const cards = Array.isArray(planning.sceneCards) ? planning.sceneCards : [];
    const recent = prompts.concat(cards).filter(function (record) { return record && (record.updatedAt || record.createdAt); })
      .sort(function (a, b) { return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")); })
      .slice(0, 5);
    const goals = Array.isArray(planning.goals) ? planning.goals : [];
    const tasks = Array.isArray(planning.tasks) ? planning.tasks : [];
    const issues = Array.isArray(planning.continuityIssues) ? planning.continuityIssues : [];
    const activeGoalsCount = goals.filter(function (g) { return g && g.status === "active"; }).length;
    const openTasksCount = tasks.filter(function (t) { return t && (t.status === "todo" || t.status === "in_progress"); }).length;
    const openIssuesCount = issues.filter(function (i) { return i && (i.status === "open" || i.status === "reviewing"); }).length;
    const summaryItems = [
      [prompts.length, "Planning prompts"],
      [cards.length, "Scene cards"],
      [Array.isArray(planning.outline) ? planning.outline.length : 0, "Outline beats"],
      [Array.isArray(planning.events) ? planning.events.length : 0, "Timeline events"],
      [activeGoalsCount, "Active goals"],
      [openTasksCount, "Open tasks"],
      [openIssuesCount, "Continuity issues"]
    ].filter(function (item) { return item[0] > 0; });
    const summaryMarkup = summaryItems.length
      ? '<div class="planning-summary-grid">' +
          summaryItems.map(function (item) {
            return '<article><strong>' + item[0] + '</strong><span>' + item[1] + '</span></article>';
          }).join("") +
        '</div>'
      : '';
    content.innerHTML =
      '<div class="planning-start-heading"><div><p class="story-library-eyebrow">Start Here</p><h2>Planning workspace</h2>' +
        '<p>Capture decisions, explore scene ideas, and prepare the next step without adding it to the manuscript.</p></div></div>' +
      summaryMarkup +
      '<section class="planning-start-actions"><h2>Quick actions</h2><div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-prompt">Create a planning prompt</button>' +
        '<button class="button button-quiet" type="button" data-planning-action="create-scene">Add a scene card</button>' +
        '<button class="button button-secondary" type="button" data-planning-action="open-timeline">Open Master Timeline</button>' +
        '<a class="button button-secondary" href="#project-planning/goals">Writing Goals</a>' +
        '<a class="button button-secondary" href="#project-planning/notes">Notes &amp; Tasks</a>' +
        '<a class="button button-secondary" href="#project-planning/continuity">Continuity</a>' +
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

  function timelineEventDate(event) {
    if (event.dateText) return event.dateText;
    if (event.era || event.period) return [event.era, event.period].filter(Boolean).join(" · ");
    if (event.startDate || event.endDate) return event.startDate === event.endDate
      ? (event.startDate || "Unknown date")
      : [event.startDate, event.endDate].filter(Boolean).join(" — ");
    if (event.manualPosition != null) return "Manual position " + event.manualPosition;
    return "Undated";
  }

  function renderTimeline(content) {
    const all = Array.isArray(state.planning.events) ? state.planning.events : [];
    const query = state.timelineQuery.trim().toLocaleLowerCase();
    let events = all.filter(function (event) {
      const haystack = [event.title, event.summary, event.description, event.category, event.era, event.period, event.dateText, event.privateNotes]
        .join(" ").toLocaleLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (state.timelineCategory && (event.category || "Other") !== state.timelineCategory) return false;
      if (state.timelineStoryId && event.storyId !== state.timelineStoryId) return false;
      if (state.timelineCharacter && !(event.characterIds || []).includes(state.timelineCharacter)) return false;
      if (state.timelinePlotline && event.plotline !== state.timelinePlotline) return false;
      return true;
    });
    events = events.slice().sort(function (a, b) {
      if (state.timelineSort === "title") return String(a.title || "").localeCompare(String(b.title || ""));
      if (state.timelineSort === "updated") return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
      const aManual = Number(a.manualPosition);
      const bManual = Number(b.manualPosition);
      if (Number.isFinite(aManual) && Number.isFinite(bManual) && aManual !== bManual) return aManual - bManual;
      if (a.dateText && b.dateText) return String(a.dateText).localeCompare(String(b.dateText));
      if (a.dateText) return -1;
      if (b.dateText) return 1;
      return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
    });
    const categories = Array.from(new Set(all.map(function (event) { return event.category || "Other"; }))).sort();
    content.innerHTML =
      '<div class="planning-section-heading"><div><p class="story-library-eyebrow">Planning</p><h2>Master Timeline</h2>' +
        '<p>Organize in-world events while keeping their story presentation separate.</p></div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-timeline-event">Create event</button></div>' +
      '<div class="planning-controls planning-timeline-controls">' +
        '<label><span class="visually-hidden">Search timeline events</span><input id="planning-timeline-search" type="search" placeholder="Search events..." value="' + escapeHtml(state.timelineQuery) + '"></label>' +
        '<label><span class="visually-hidden">Filter event category</span><select id="planning-timeline-category"><option value="">All categories</option>' +
          categories.map(function (category) { return '<option value="' + escapeHtml(category) + '"' + (state.timelineCategory === category ? " selected" : "") + '>' + escapeHtml(category) + '</option>'; }).join("") +
        '</select></label>' +
        '<label><span class="visually-hidden">Filter event story</span><select id="planning-timeline-story"><option value="">All stories</option>' +
          state.stories.map(function (story) { return '<option value="' + escapeHtml(story.id) + '"' + (state.timelineStoryId === story.id ? " selected" : "") + '>' + escapeHtml(story.title || story.name || "Untitled story") + '</option>'; }).join("") +
        '</select></label>' +
        '<label><span class="visually-hidden">Filter event character</span><select id="planning-timeline-character"><option value="">All characters</option>' +
          state.characters.map(function (c) { return '<option value="' + escapeHtml(c.id) + '"' + (state.timelineCharacter === c.id ? " selected" : "") + '>' + escapeHtml(c.name || "Unnamed character") + '</option>'; }).join("") +
        '</select></label>' +
        '<label><span class="visually-hidden">Filter plotline</span><select id="planning-timeline-plotline"><option value="">All plotlines</option>' +
          Array.from(new Set(all.map(function (e) { return e.plotline; }).filter(Boolean))).sort().map(function (p) { return '<option' + (state.timelinePlotline === p ? " selected" : "") + '>' + escapeHtml(p) + '</option>'; }).join("") +
        '</select></label>' +
        '<label><span class="visually-hidden">Sort timeline</span><select id="planning-timeline-sort"><option value="chronological"' + (state.timelineSort === "chronological" ? " selected" : "") + '>Chronological</option><option value="title"' + (state.timelineSort === "title" ? " selected" : "") + '>Title A to Z</option><option value="updated"' + (state.timelineSort === "updated" ? " selected" : "") + '>Recently updated</option></select></label>' +
      '</div>' +
      '<div class="planning-view-controls planning-timeline-view" role="group" aria-label="Timeline presentation">' +
        '<button type="button" data-planning-timeline-view="timeline" class="' + (state.timelineView === "timeline" ? "is-active" : "") + '">Timeline</button>' +
        '<button type="button" data-planning-timeline-view="list" class="' + (state.timelineView === "list" ? "is-active" : "") + '">List</button></div>' +
      (events.length
        ? (state.timelineView === "timeline" ? renderTimelineVisual(events) : renderTimelineList(events))
        : (all.length
          ? '<section class="planning-empty"><h3>No events match these filters</h3><p>Clear or change the timeline filters to see more events.</p><button class="button button-secondary" type="button" data-planning-action="clear-timeline">Clear filters</button></section>'
          : '<section class="planning-empty"><h3>No timeline events yet</h3><p>Create the first event and give it an in-world date or a manual position.</p><button class="button button-primary" type="button" data-planning-action="create-timeline-event">Create event</button></section>'));
  }

  function renderTimelineVisual(events) {
    const dated = events.filter(function (event) { return timelineEventDate(event) !== "Undated"; });
    const undated = events.filter(function (event) { return timelineEventDate(event) === "Undated"; });
    return '<div class="planning-timeline-layout">' +
      '<ol class="planning-timeline-list">' + dated.map(function (event) {
        return timelineEventCard(event, true);
      }).join("") + '</ol>' +
      (undated.length ? '<section class="planning-timeline-undated"><h3>Undated or manually positioned</h3>' +
        '<ol>' + undated.map(function (event) { return timelineEventCard(event, false); }).join("") + '</ol></section>' : '') +
      '</div>';
  }

  function renderTimelineList(events) {
    return '<div class="planning-timeline-list-view">' + events.map(function (event) {
      return timelineEventCard(event, false);
    }).join("") + '</div>';
  }

  function timelineEventCard(event, visual) {
    const dateLabel = timelineEventDate(event);
    return '<li class="planning-timeline-event"><article><span class="planning-card-meta">' + escapeHtml(dateLabel) + ' · ' + escapeHtml(event.category || "Other") + '</span>' +
      '<h3>' + escapeHtml(event.title || "Untitled event") + '</h3><p>' + escapeHtml(event.summary || "No summary.") + '</p>' + dateWarning(event) +
      (event.plotline ? '<p>Plotline: ' + escapeHtml(event.plotline) + '</p>' : '') +
      '<div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="edit-timeline-event" data-event-id="' + escapeHtml(event.id) + '">View and edit</button>' +
      '<button class="button button-secondary" type="button" data-planning-action="duplicate-timeline-event" data-event-id="' + escapeHtml(event.id) + '">Duplicate</button>' +
      '<button class="button button-secondary" type="button" data-planning-action="delete-timeline-event" data-event-id="' + escapeHtml(event.id) + '">Delete</button></div></article></li>';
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
        '<p>Shape a story outline without changing the manuscript.</p></div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-outline">Create outline</button></div>' +
      '<div class="planning-outline-toolbar"><label><span>Story</span><select id="planning-outline-story">' +
        storyOptions(storyId, false) + '</select></label>' +
        '<div class="planning-view-controls" role="group" aria-label="Outline presentation">' +
          '<button type="button" data-planning-outline-view="structured" class="' + (state.outlineView === "structured" ? "is-active" : "") + '">Structured</button>' +
          '<button type="button" data-planning-outline-view="list" class="' + (state.outlineView === "list" ? "is-active" : "") + '">List</button></div></div>' +
      (storyId
        ? (outline
          ? (function () {
              const outlineCounts = [
                [acts.length, "Acts"],
                [sequences, "Sequences"],
                [beats, "Plot beats"],
                [linkedCards, "Linked scene cards"]
              ].filter(function (item) { return item[0] > 0; });
              return '<section class="planning-outline">' +
                (outlineCounts.length
                  ? '<div class="planning-outline-summary">' +
                      outlineCounts.map(function (item) {
                        return '<article><strong>' + item[0] + '</strong><span>' + item[1] + '</span></article>';
                      }).join("") +
                    '</div>'
                  : '');
            })() +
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
        '<button class="button button-primary" type="button" data-planning-action="create-prompt">Create prompt</button>' +
        '<button class="button button-secondary" type="button" data-planning-action="random-prompt">Random idea</button></div>' +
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
            '<button class="button button-secondary" type="button" data-scene-from="' + escapeHtml(prompt.id) + '">Make scene card</button>' +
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
    const board = state.sceneSort === "board";
    const acts = Array.from(new Set(all.map(function (c) { return c.act || ""; }))).sort(function (a, b) { return !a - !b; });
    const nameOf = function (id) { return (state.characters.find(function (c) { return c.id === id; }) || {}).name; };
    cards = cards.slice().sort(function (a, b) {
      if (board) return acts.indexOf(a.act || "") - acts.indexOf(b.act || "");
      if (state.sceneSort === "title") return String(a.title || "").localeCompare(String(b.title || ""));
      return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
    });
    content.innerHTML =
      '<div class="planning-section-heading"><div><p class="story-library-eyebrow">Planning tools</p><h2>Scene Cards</h2><p>Lightweight planning cards for scene ideas, kept separate from the manuscript.</p></div>' +
        '<button class="button button-primary" type="button" data-planning-action="create-scene">Create scene card</button></div>' +
      '<div class="planning-controls"><label><span class="visually-hidden">Search scene cards</span><input id="planning-scene-search" type="search" placeholder="Search scene cards..." value="' + escapeHtml(state.sceneQuery) + '"></label>' +
        '<label><span class="visually-hidden">Filter scene status</span><select id="planning-scene-status"><option value="">All statuses</option><option value="Idea"' + (state.sceneStatus === "Idea" ? " selected" : "") + '>Idea</option><option value="Planned"' + (state.sceneStatus === "Planned" ? " selected" : "") + '>Planned</option><option value="Ready"' + (state.sceneStatus === "Ready" ? " selected" : "") + '>Ready</option></select></label>' +
        '<label><span class="visually-hidden">Sort scene cards</span><select id="planning-scene-sort"><option value="board"' + (board ? " selected" : "") + '>Board order</option><option value="updated"' + (state.sceneSort === "updated" ? " selected" : "") + '>Recently updated</option><option value="title"' + (state.sceneSort === "title" ? " selected" : "") + '>Title A to Z</option></select></label></div>' +
      (cards.length ? '<ol class="planning-scene-list">' + cards.map(function (card, index) {
        const story = state.stories.find(function (item) { return item.id === card.storyId; });
        const chapter = story && chaptersFor(story.id).find(function (item) { return item.id === card.chapterId; });
        const act = card.act || "";
        const first = !index || (cards[index - 1].act || "") !== act;
        const last = index === cards.length - 1 || (cards[index + 1].act || "") !== act;
        const details = [nameOf(card.povId) && "POV: " + nameOf(card.povId), card.location && "Location: " + card.location].filter(Boolean);
        return (board && first && acts.length > 1 ? '<li class="scene-group-heading"><h3>' + escapeHtml(act || "Ungrouped") + '</h3></li>' : '') +
          '<li class="planning-scene-card" data-card-id="' + escapeHtml(card.id) + '"' + (board ? ' data-drag="scene" data-drop="scene" data-drag-id="' + escapeHtml(card.id) + '"' : '') + '><div>' +
          (board ? '<span class="drag-handle scene-handle" aria-hidden="true">⠿</span>' : '') + '<span class="planning-card-meta">' + escapeHtml(card.status || "Idea") + '</span>' +
          '<h3>' + escapeHtml(card.title || "Untitled scene") + '</h3><p>' + escapeHtml(card.description || "No description.") + '</p>' +
          (details.length ? '<p>' + escapeHtml(details.join(", ")) + '</p>' : '') +
          (card.purpose ? '<p><strong>Purpose:</strong> ' + escapeHtml(card.purpose) + '</p>' : '') +
          (story ? '<p class="planning-card-link"><a href="#project-stories/' + encodeURIComponent(story.id) + '">' + escapeHtml(story.title || story.name || "Untitled story") + '</a>' +
            (chapter ? ' · ' + escapeHtml(chapter.title) : '') + '</p>' : '') +
          '<small>' + escapeHtml(recentDate(card)) + '</small></div>' +
          '<div class="planning-card-actions"><button class="button button-secondary" type="button" data-planning-action="move-scene-up" data-card-id="' + escapeHtml(card.id) + '"' + (!board || first ? " disabled" : "") + '>Move up</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="move-scene-down" data-card-id="' + escapeHtml(card.id) + '"' + (!board || last ? " disabled" : "") + '>Move down</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="edit-scene" data-card-id="' + escapeHtml(card.id) + '">Edit</button>' +
            '<button class="button button-secondary" type="button" data-planning-action="delete-scene" data-card-id="' + escapeHtml(card.id) + '">Delete</button></div></li>';
      }).join("") + '</ol>' :
      '<section class="planning-empty"><h3>No scene cards found</h3><p>Create a lightweight scene idea for your planning notes.</p><button class="button button-primary" type="button" data-planning-action="create-scene">Create scene card</button></section>');
  }

  // Fills the new-prompt form. Nothing is saved until the writer saves it.
  const IDEAS = [
    ["A secret surfaces", "Someone learns what your main character hoped would stay hidden. Who tells them, and why now?"],
    ["The wrong ally", "Your character can only succeed with help from a person they distrust. What is the price?"],
    ["A rule breaks", "Something everyone in your world takes for granted stops working. Who notices first?"],
    ["Two promises", "Keeping one promise means breaking another. Which does your character choose?"],
    ["Return home", "Your character goes back to a familiar place that has changed. What is missing?"],
    ["The quiet scene", "Two characters wait for something together. What do they avoid saying?"],
    ["Getting it wrong", "Your character is certain about someone and mistaken. What did they overlook?"],
    ["An object with history", "A small possession turns out to matter. Who owned it before?"],
    ["The other side", "Retell a key moment from the point of view of the person opposing your character."],
    ["One hour left", "A deadline moves much closer. What gets abandoned?"]
  ];
  let lastIdea = -1;
  function openRandomPrompt() {
    let next = Math.floor(Math.random() * (IDEAS.length - 1));
    if (next >= lastIdea && lastIdea >= 0) next += 1;
    lastIdea = next;
    openPromptEditor(null);
    root.querySelector("#planning-prompt-name").value = IDEAS[next][0];
    root.querySelector("#planning-prompt-content").value = IDEAS[next][1];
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
    root.querySelector("#planning-scene-act").value = card ? card.act || "" : "";
    root.querySelector("#planning-scene-location").value = card ? card.location || "" : "";
    root.querySelector("#planning-scene-pov").innerHTML = '<option value="">None</option>' + state.characters.filter(function (c) { return !c.archivedAt || c.id === card?.povId; }).map(function (c) {
      return '<option value="' + escapeHtml(c.id) + '"' + (c.id === card?.povId ? " selected" : "") + '>' + escapeHtml(c.name || "Unnamed character") + '</option>';
    }).join("");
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

  // A dropped card takes the target's place and group.
  document.addEventListener("ft-drop", function (event) {
    const target = event.target.closest('[data-drop="scene"]');
    if (!target || target.dataset.cardId === event.detail.id) return;
    const cards = [...state.planning.sceneCards];
    const find = function (id) { return cards.findIndex(function (card) { return card.id === id; }); };
    const from = find(event.detail.id), to = find(target.dataset.cardId);
    if (from < 0 || to < 0) return;
    const moved = { ...cards[from], act: cards[to].act || "", updatedAt: new Date().toISOString() };
    cards.splice(from, 1);
    cards.splice(to, 0, moved);
    const next = { ...state.planning, sceneCards: cards };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
  });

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
    if (handlePhase95Click(event)) return;
    const relationshipView = event.target.closest("[data-planning-relationship-view]");
    if (relationshipView) {
      const target = root.querySelector("#planning-relationship-view");
      if (target) target.innerHTML = relationshipView.dataset.planningRelationshipView === "matrix"
        ? renderRelationshipMatrix()
        : renderRelationshipMapGrid(state.characters.filter(function (character) { return !character.archivedAt; }), relationshipRecords());
      root.querySelectorAll("[data-planning-relationship-view]").forEach(function (button) {
        const active = button.dataset.planningRelationshipView === relationshipView.dataset.planningRelationshipView;
        button.classList.toggle("is-active", active);
      });
      return;
    }
    const timelineView = event.target.closest("[data-planning-timeline-view]");
    if (timelineView) {
      state.timelineView = timelineView.dataset.planningTimelineView;
      renderSection();
      return;
    }
    const outlineView = event.target.closest("[data-planning-outline-view]");
    if (outlineView) {
      state.outlineView = outlineView.dataset.planningOutlineView;
      renderSection();
      return;
    }
    const groupNav = event.target.closest("[data-planning-group]");
    if (groupNav) {
      const group = PLANNING_GROUPS.find(function (entry) { return entry.id === groupNav.dataset.planningGroup; });
      if (group) {
        const target = lastSectionByGroup[group.id] || group.sections[0].id;
        const route = target === "start" ? "#project-planning" : "#project-planning/" + target;
        if (location.hash !== route) {
          location.hash = route;
        } else {
          state.section = target;
          renderSection();
        }
      }
      return;
    }
    const nav = event.target.closest("[data-planning-section]");
    if (nav) {
      const section = nav.dataset.planningSection;
      const route = section === "start" ? "#project-planning" : "#project-planning/" + section;
      // A new address is rendered once, by the hashchange listener.
      if (location.hash !== route) {
        location.hash = route;
      } else {
        state.section = section;
        renderSection();
      }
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
    if (name === "create-timeline-event") openTimelineEditor(null);
    if (name === "create-moodboard") openMoodboardEditor(null);
    if (name === "close-moodboard") root.querySelector("#planning-moodboard-dialog")?.close();
    if (name === "add-moodboard-item") {
      const items = root.querySelector("#moodboard-items");
      if (items) {
        const index = items.querySelectorAll("[data-moodboard-item-id]").length + 1;
        items.insertAdjacentHTML("beforeend",
          '<fieldset class="planning-moodboard-item" data-moodboard-item-id="' + createId("moodboard-item") + '">' +
          '<legend>Reference ' + index + '</legend>' +
          '<label>Image or reference URL <input data-moodboard-item-image maxlength="2048" placeholder="https://..."></label>' +
          '<label>Label <input data-moodboard-item-title maxlength="160"></label>' +
          '<label>Caption <textarea data-moodboard-item-caption rows="2" maxlength="2000"></textarea></label>' +
          '<label>Private notes <textarea data-moodboard-item-private rows="2" maxlength="2000"></textarea></label>' +
          '<button class="button button-secondary" type="button" data-planning-action="remove-moodboard-item">Remove item</button></fieldset>');
      }
    }
    if (name === "remove-moodboard-item") action.closest("[data-moodboard-item-id]")?.remove();
    if (name === "edit-moodboard") openMoodboardEditor((state.planning.moodboards || []).find(function (board) { return board.id === action.dataset.moodboardId; }));
    if (name === "delete-moodboard") deleteMoodboard(action.dataset.moodboardId);
    if (name === "generate-what-if") generateWhatIf();
    if (name === "save-what-if") saveWhatIfPrompt(action.dataset.prompt);
    if (name === "edit-timeline-event") openTimelineEditor((state.planning.events || []).find(function (event) { return event.id === action.dataset.eventId; }));
    if (name === "delete-timeline-event") deleteTimelineEvent(action.dataset.eventId);
    if (name === "random-prompt") openRandomPrompt();
    if (name === "duplicate-timeline-event") duplicateTimelineEvent(action.dataset.eventId);
    if (name === "close-timeline-event") root.querySelector("#planning-timeline-event-dialog")?.close();
    if (name === "open-timeline") {
      state.section = "timeline";
      location.hash = "#project-planning/timeline";
      renderSection();
    }
    if (name === "clear-timeline") {
      state.timelineQuery = "";
      state.timelineCategory = "";
      state.timelineStoryId = "";
      state.timelineCharacter = "";
      state.timelinePlotline = "";
      renderSection();
    }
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
    if (handlePhase95Input(event)) return;
    if (event.target.id === "planning-timeline-search") {
      state.timelineQuery = event.target.value;
      renderTimeline(root.querySelector("#planning-content"));
    } else if (event.target.id === "planning-prompt-search") {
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
    if (handlePhase95Change(event)) return;
    if (event.target.id === "what-if-story") {
      state.whatIfStoryId = event.target.value;
      return;
    }
    if (event.target.id === "what-if-category") {
      state.whatIfCategory = event.target.value;
      return;
    }
    if (event.target.id === "planning-timeline-category") {
      state.timelineCategory = event.target.value;
      renderSection();
      return;
    }
    if (event.target.id === "planning-timeline-character" || event.target.id === "planning-timeline-plotline") {
      state[event.target.id === "planning-timeline-character" ? "timelineCharacter" : "timelinePlotline"] = event.target.value;
      renderSection();
      return;
    }
    if (event.target.id === "planning-timeline-story") {
      state.timelineStoryId = event.target.value;
      renderSection();
      return;
    }
    if (event.target.id === "planning-timeline-sort") {
      state.timelineSort = event.target.value;
      renderSection();
      return;
    }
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
    } else if (event.target.id === "timeline-event-story") {
      root.querySelector("#timeline-event-chapter").innerHTML = chapterOptions(event.target.value, "");
    } else if (event.target.closest("#planning-prompt-form") || event.target.closest("#planning-scene-form")) {
      state.dirty = true;
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (handlePhase95Submit(event)) return;
    if (event.target.id === "planning-moodboard-form") {
      saveMoodboard(event);
      return;
    }
    if (event.target.id === "planning-timeline-event-form") {
      saveTimelineEvent(event);
      return;
    }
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

  document.addEventListener("click", function (event) {
    const button = event.target.closest("[data-scene-from]");
    if (!button) return;
    const prompt = state.planning.prompts.find(function (item) { return item.id === button.dataset.sceneFrom; });
    if (!prompt) return;
    const now = new Date().toISOString();
    const card = { id: createId("planning-scene"), title: prompt.title, description: prompt.content || "", purpose: "",
      storyId: prompt.storyId || "", chapterId: "", characterIds: [], status: "", notes: "", createdAt: now, updatedAt: now };
    const select = root.querySelector("#planning-scene-dialog-status");
    card.status = select && select.options.length ? select.options[0].value : "Planned";
    const next = { ...state.planning, sceneCards: state.planning.sceneCards.concat(card) };
    if (!persistPlanning(next)) return;
    state.planning = next;
    button.textContent = "Scene card added";
    button.disabled = true;
  });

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
      act: root.querySelector("#planning-scene-act").value.trim(),
      location: root.querySelector("#planning-scene-location").value.trim(),
      povId: root.querySelector("#planning-scene-pov").value,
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
    if (!card || !window.confirm('Delete "' + (card.title || "this scene card") + '"? This planning card will be removed.')) return;
    const next = { ...state.planning, sceneCards: state.planning.sceneCards.filter(function (item) { return item.id !== cardId; }) };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
    showStatus("Planning scene card deleted.");
  }

  function openMoodboardEditor(board) {
    const existing = root.querySelector("#planning-moodboard-dialog");
    if (existing) existing.remove();
    const items = board && Array.isArray(board.items) ? board.items : [];
    state.editingMoodboardId = board ? board.id : "";
    root.insertAdjacentHTML("beforeend",
      '<dialog class="planning-dialog" id="planning-moodboard-dialog"><form id="planning-moodboard-form">' +
      '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Aesthetic board</p><h2>' + (board ? "Edit moodboard" : "Create moodboard") + '</h2></div>' +
      '<div class="planning-field-grid">' +
        '<label class="planning-field planning-field-wide"><span>Board title</span><input id="moodboard-title" required maxlength="160" value="' + escapeHtml(board ? board.title : "") + '"></label>' +
        '<label class="planning-field planning-field-wide"><span>Description</span><textarea id="moodboard-description" rows="3" maxlength="3000">' + escapeHtml(board ? board.description : "") + '</textarea></label>' +
        '<label class="planning-field"><span>Creative direction</span><input id="moodboard-theme" maxlength="300" value="' + escapeHtml(board ? board.theme : "") + '"></label>' +
        '<label class="planning-field"><span>Category</span><input id="moodboard-category" maxlength="100" value="' + escapeHtml(board ? board.category : "Atmosphere") + '"></label>' +
        '<label class="planning-field planning-field-wide"><span>Tags <small>Comma separated</small></span><input id="moodboard-tags" maxlength="300" value="' + escapeHtml(board && board.tags ? board.tags.join(", ") : "") + '"></label>' +
        '<div class="planning-field planning-field-wide"><span>Reference items</span><div id="moodboard-items" class="planning-moodboard-items">' +
          items.map(function (item, index) {
            return '<fieldset class="planning-moodboard-item" data-moodboard-item-id="' + escapeHtml(item.id || createId("moodboard-item")) + '">' +
              '<legend>Reference ' + (index + 1) + '</legend>' +
              '<label>Image or reference URL <input data-moodboard-item-image maxlength="2048" value="' + escapeHtml(item.image || item.source || "") + '" placeholder="https://..."></label>' +
              '<label>Label <input data-moodboard-item-title maxlength="160" value="' + escapeHtml(item.title || "") + '"></label>' +
              '<label>Caption <textarea data-moodboard-item-caption rows="2" maxlength="2000">' + escapeHtml(item.caption || item.description || "") + '</textarea></label>' +
              '<label>Private notes <textarea data-moodboard-item-private rows="2" maxlength="2000">' + escapeHtml(item.privateNotes || "") + '</textarea></label>' +
              '<button class="button button-secondary" type="button" data-planning-action="remove-moodboard-item">Remove item</button>' +
            '</fieldset>';
          }).join("") +
        '</div><button class="button button-secondary" type="button" data-planning-action="add-moodboard-item">Add reference item</button></div>' +
      '</div><p class="planning-form-error" id="planning-moodboard-error" role="alert" hidden></p>' +
      '<div class="planning-dialog-actions"><button class="button button-secondary" type="button" data-planning-action="close-moodboard">Cancel</button>' +
      '<button class="button button-primary" type="submit">Save board</button></div>' +
      '</form></dialog>');
    root.querySelector("#planning-moodboard-dialog").showModal();
  }

  function saveMoodboard(event) {
    event.preventDefault();
    const title = root.querySelector("#moodboard-title").value.trim();
    if (!title) {
      showPlanningError("planning-moodboard-error", "Enter a board title.");
      return;
    }
    const now = new Date().toISOString();
    const items = Array.from(root.querySelectorAll("#moodboard-items [data-moodboard-item-id]")).map(function (fieldset, index) {
      const source = fieldset.querySelector("[data-moodboard-item-image]").value.trim();
      if (source) {
        try {
          const url = new URL(source, location.href);
          if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Invalid");
        } catch (error) {
          showPlanningError("planning-moodboard-error", "Use an http or https URL for reference images.");
          return null;
        }
      }
      return {
        id: fieldset.dataset.moodboardItemId,
        image: source,
        title: fieldset.querySelector("[data-moodboard-item-title]").value.trim(),
        caption: fieldset.querySelector("[data-moodboard-item-caption]").value.trim(),
        privateNotes: fieldset.querySelector("[data-moodboard-item-private]").value.trim(),
        order: index + 1
      };
    }).filter(Boolean);
    const existing = (state.planning.moodboards || []).find(function (board) { return board.id === state.editingMoodboardId; });
    const board = {
      ...(existing || {}),
      id: state.editingMoodboardId || createId("moodboard"),
      title: title,
      description: root.querySelector("#moodboard-description").value.trim(),
      theme: root.querySelector("#moodboard-theme").value.trim(),
      category: root.querySelector("#moodboard-category").value.trim() || "Other",
      tags: root.querySelector("#moodboard-tags").value.split(",").map(function (tag) { return tag.trim(); }).filter(function (tag, index, tags) { return tag && tags.indexOf(tag) === index; }),
      items: items,
      createdAt: existing && existing.createdAt ? existing.createdAt : now,
      updatedAt: now
    };
    const moodboards = state.editingMoodboardId
      ? (state.planning.moodboards || []).map(function (item) { return item.id === state.editingMoodboardId ? board : item; })
      : (state.planning.moodboards || []).concat(board);
    const next = { ...state.planning, moodboards: moodboards };
    if (!persistPlanning(next)) {
      showPlanningError("planning-moodboard-error", state.storageError);
      return;
    }
    state.planning = next;
    state.editingMoodboardId = "";
    root.querySelector("#planning-moodboard-dialog").close();
    renderSection();
    showStatus("Moodboard saved.");
  }

  function deleteMoodboard(boardId) {
    const board = (state.planning.moodboards || []).find(function (item) { return item.id === boardId; });
    if (!board || !window.confirm('Delete "' + (board.title || "this moodboard") + '"? Reference items will be removed only from this board.')) return;
    const next = { ...state.planning, moodboards: (state.planning.moodboards || []).filter(function (item) { return item.id !== boardId; }) };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
    showStatus("Moodboard deleted.");
  }

  function generateWhatIf() {
    const story = state.stories.find(function (item) { return item.id === state.whatIfStoryId; });
    const target = root.querySelector("#what-if-result");
    if (!story) {
      if (target) target.innerHTML = '<p>Choose an existing Story first.</p>';
      return;
    }
    const character = state.characters[Math.floor(Math.random() * state.characters.length)];
    const place = state.places[Math.floor(Math.random() * state.places.length)];
    const entry = state.worldEntries[Math.floor(Math.random() * state.worldEntries.length)];
    const title = story.title || story.name || "this story";
    const templates = {
      "Unexpected Events": "What if " + (character ? character.name : "a key character") + " discovered something unexpected in " + (place ? place.name : "a familiar place") + " during " + title + "?",
      "Character Choices": "What if " + (character ? character.name : "the main character") + " chose to protect " + (entry ? entry.name : "a world secret") + " instead of following the expected plan?",
      "Setting and Atmosphere": "What if " + (place ? place.name : "a familiar setting") + " suddenly felt unsafe for " + (character ? character.name : "the characters") + "?",
      "World Rules": "What if a rule governing " + (entry ? entry.name : "the world") + " stopped working in the middle of " + title + "?",
      "Relationships": "What if " + (character ? character.name : "two characters") + " learned that a trusted relationship rested on a hidden choice?",
      "Plot Consequences": "What if the next decision in " + title + " created a consequence no character could undo?"
    };
    const prompt = templates[state.whatIfCategory] || templates["Unexpected Events"];
    if (target) target.innerHTML = '<article class="planning-what-if-card"><span class="planning-card-meta">' + escapeHtml(state.whatIfCategory) + '</span><h3>' + escapeHtml(prompt) + '</h3>' +
      '<button class="button button-primary" type="button" data-planning-action="save-what-if" data-prompt="' + escapeHtml(prompt) + '">Save as prompt</button></article>';
  }

  function saveWhatIfPrompt(promptText) {
    const now = new Date().toISOString();
    const prompt = { id: createId("planning-prompt"), title: "What if?", content: promptText, category: state.whatIfCategory || "Other", status: "Open", storyId: state.whatIfStoryId, createdAt: now, updatedAt: now };
    const next = { ...state.planning, prompts: (state.planning.prompts || []).concat(prompt) };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    showStatus("What If prompt saved.");
  }

  function saveTimelineEvent(event) {
    event.preventDefault();
    const title = root.querySelector("#timeline-event-name").value.trim();
    if (!title) {
      showPlanningError("planning-timeline-event-error", "Enter an event title.");
      return;
    }
    const existing = state.editingTimelineId
      ? (state.planning.events || []).find(function (item) { return item.id === state.editingTimelineId; })
      : null;
    const now = new Date().toISOString();
    const tags = root.querySelector("#timeline-event-tags").value
      .split(",").map(function (tag) { return tag.trim(); }).filter(function (tag, index, tags) { return tag && tags.indexOf(tag) === index; });
    const record = {
      ...(existing || {}),
      id: state.editingTimelineId || createId("timeline-event"),
      title: title,
      summary: root.querySelector("#timeline-event-summary").value.trim(),
      description: root.querySelector("#timeline-event-description").value.trim(),
      category: root.querySelector("#timeline-event-category").value,
      status: root.querySelector("#timeline-event-status").value,
      tags: tags,
      dateText: root.querySelector("#timeline-event-date").value.trim(),
      dateStart: root.querySelector("#timeline-event-start").value.trim(),
      dateEnd: root.querySelector("#timeline-event-end").value.trim(),
      era: root.querySelector("#timeline-event-era").value.trim(),
      plotline: root.querySelector("#timeline-event-plotline").value.trim(),
      manualOrder: Number(root.querySelector("#timeline-event-manual").value) || 0,
      approximate: root.querySelector("#timeline-event-approximate").value === "true",
      unknownDate: root.querySelector("#timeline-event-unknown").value === "true",
      narrativeOrder: root.querySelector("#timeline-event-narrative").value.trim(),
      privateNotes: root.querySelector("#timeline-event-private").value.trim(),
      storyId: root.querySelector("#timeline-event-story").value,
      chapterId: root.querySelector("#timeline-event-chapter").value,
      characterIds: selectedMultiOptions("timeline-event-characters"),
      placeIds: selectedMultiOptions("timeline-event-places"),
      worldEntryIds: selectedMultiOptions("timeline-event-world"),
      sceneCardIds: selectedMultiOptions("timeline-event-cards"),
      plotBeatIds: selectedMultiOptions("timeline-event-beats"),
      createdAt: existing && existing.createdAt ? existing.createdAt : now,
      updatedAt: now
    };
    const events = state.editingTimelineId
      ? (state.planning.events || []).map(function (item) { return item.id === state.editingTimelineId ? record : item; })
      : (state.planning.events || []).concat(record);
    const next = { ...state.planning, events: events };
    if (!persistPlanning(next)) {
      showPlanningError("planning-timeline-event-error", state.storageError);
      return;
    }
    state.planning = next;
    state.dirty = false;
    root.querySelector("#planning-timeline-event-dialog").close();
    state.editingTimelineId = "";
    renderSection();
    showStatus("Timeline event saved.");
  }

  function duplicateTimelineEvent(eventId) {
    const source = (state.planning.events || []).find(function (item) { return item.id === eventId; });
    if (!source) return;
    const now = new Date().toISOString();
    const copy = { ...source, id: createId("timeline-event"), title: (source.title || "Untitled event") + " (copy)", createdAt: now, updatedAt: now };
    const next = { ...state.planning, events: state.planning.events.concat(copy) };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
    showStatus("Timeline event duplicated.");
  }

  // Only compares full ISO-style dates; invented calendars are never judged.
  function dateWarning(event) {
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    return iso.test(event.dateStart) && iso.test(event.dateEnd) && event.dateEnd < event.dateStart
      ? '<p role="note"><strong>Check the dates:</strong> this ends (' + escapeHtml(event.dateEnd) + ') before it starts (' + escapeHtml(event.dateStart) + ').</p>' : '';
  }

  function deleteTimelineEvent(eventId) {
    const event = (state.planning.events || []).find(function (item) { return item.id === eventId; });
    if (!event || !window.confirm('Delete "' + (event.title || "this timeline event") + '"? Linked records will not be deleted.')) return;
    const next = { ...state.planning, events: (state.planning.events || []).filter(function (item) { return item.id !== eventId; }) };
    if (!persistPlanning(next)) { showStatus(state.storageError); return; }
    state.planning = next;
    renderSection();
    showStatus("Timeline event deleted.");
  }

  function moveSceneCard(cardId, offset) {
    const cards = [...state.planning.sceneCards];
    const index = cards.findIndex(function (card) { return card.id === cardId; });
    if (index < 0) return;
    const group = cards.filter(function (card) { return (card.act || "") === (cards[index].act || ""); });
    const other = group[group.indexOf(cards[index]) + offset];
    if (!other) return;
    const target = cards.indexOf(other);
    [cards[index], cards[target]] = [cards[target], cards[index]];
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

  // =========================================================================
  // Phase 09.5: Writing Goals, Notes & Tasks, and Continuity Management
  // =========================================================================

  function localDateKey(date) {
    const d = date instanceof Date ? date : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function countWordsFromText(text) {
    const trimmed = String(text || "").replace(/<[^>]+>/g, " ").trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
  }

  function storySavedWordCount(story) {
    if (!story) return 0;
    if (window.FictionTaleStories) return window.FictionTaleStories.wordCount(story);
    const chapters = Array.isArray(story.chapters) ? story.chapters : [];
    if (!chapters.length) return countWordsFromText(story.text || "");
    return chapters.reduce(function (sum, ch) {
      return sum + countWordsFromText(ch.text || ch.content || "");
    }, 0);
  }

  function chapterSavedWordCount(storyId, chapterId) {
    const story = (state.stories || []).find(function (s) { return s.id === storyId; });
    if (!story || !Array.isArray(story.chapters)) return 0;
    const ch = story.chapters.find(function (c) { return c.id === chapterId; });
    return ch ? countWordsFromText(ch.text || ch.content || "") : 0;
  }

  function projectSavedWordCount() {
    return (state.stories || []).reduce(function (sum, story) {
      return sum + storySavedWordCount(story);
    }, 0);
  }

  function resolveScopeWordCount(scope, storyId, chapterId) {
    if (scope === "chapter" && storyId && chapterId) {
      return chapterSavedWordCount(storyId, chapterId);
    }
    if (scope === "story" && storyId) {
      const story = (state.stories || []).find(function (s) { return s.id === storyId; });
      return storySavedWordCount(story);
    }
    return projectSavedWordCount();
  }

  function resolveEntityLabel(type, id) {
    if (!id) return "";
    if (type === "story") {
      const s = (state.stories || []).find(function (item) { return item.id === id; });
      return s ? (s.title || "Untitled Story") : "Missing Story (" + id + ")";
    }
    if (type === "chapter") {
      for (let i = 0; i < (state.stories || []).length; i++) {
        const ch = (state.stories[i].chapters || []).find(function (c) { return c.id === id; });
        if (ch) return ch.title || "Untitled Chapter";
      }
      return "Missing Chapter (" + id + ")";
    }
    if (type === "character") {
      const c = (state.characters || []).find(function (item) { return item.id === id; });
      return c ? (c.name || "Unnamed Character") : "Missing Character (" + id + ")";
    }
    if (type === "place") {
      const p = (state.places || []).find(function (item) { return item.id === id; });
      return p ? (p.name || "Unnamed Place") : "Missing Place (" + id + ")";
    }
    if (type === "world") {
      const w = (state.worldEntries || []).find(function (item) { return item.id === id; });
      return w ? (w.title || w.name || "Unnamed World Entry") : "Missing World Entry (" + id + ")";
    }
    if (type === "event") {
      const ev = (state.planning.events || []).find(function (item) { return item.id === id; });
      return ev ? (ev.title || "Untitled Event") : "Missing Event (" + id + ")";
    }
    if (type === "sceneCard") {
      const sc = (state.planning.sceneCards || []).find(function (item) { return item.id === id; });
      return sc ? (sc.title || "Untitled Scene Card") : "Missing Scene Card (" + id + ")";
    }
    return id;
  }

  function buildEntityOptions(list, selectedId, emptyLabel, labelKey) {
    let html = '<option value="">' + escapeHtml(emptyLabel) + '</option>';
    (list || []).forEach(function (item) {
      const label = item[labelKey] || item.title || item.name || "Untitled";
      html += '<option value="' + escapeHtml(item.id) + '"' + (item.id === selectedId ? " selected" : "") + '>' + escapeHtml(label) + '</option>';
    });
    return html;
  }

  function filterProjectRecords(list) {
    return (Array.isArray(list) ? list : []).filter(function (item) {
      return item && (!item.projectId || item.projectId === state.projectId);
    });
  }

  function resolveEntityLinkHtml(type, id) {
    if (!id) return "";
    let found = null;
    let label = "";
    let href = "";
    if (type === "story") {
      found = (state.stories || []).find(function (item) { return item.id === id; });
      label = found ? (found.title || "Untitled Story") : "";
      href = "#project-stories";
    } else if (type === "character") {
      found = (state.characters || []).find(function (item) { return item.id === id; });
      label = found ? (found.name || "Unnamed Character") : "";
      href = "#project-characters";
    } else if (type === "place") {
      found = (state.places || []).find(function (item) { return item.id === id; });
      label = found ? (found.name || "Unnamed Place") : "";
      href = "#project-worldbuilding";
    } else if (type === "world") {
      found = (state.worldEntries || []).find(function (item) { return item.id === id; });
      label = found ? (found.title || found.name || "Unnamed World Entry") : "";
      href = "#project-worldbuilding";
    } else if (type === "event") {
      found = (state.planning.events || []).find(function (item) { return item.id === id; });
      label = found ? (found.title || "Untitled Event") : "";
      href = "#project-planning/timeline";
    }
    if (!found) {
      return '<span class="planning-badge planning-badge-missing">Missing ' + escapeHtml(type) + ' (' + escapeHtml(id) + ')</span>';
    }
    return '<a class="planning-entity-link" href="' + href + '">' + escapeHtml(type) + ': ' + escapeHtml(label) + '</a>';
  }

  // --- WRITING GOALS ---

  function computeGoalProgress(goal) {
    const manual = Number(goal.manualProgress || 0);
    if (goal.type === "writing_session") {
      return { current: manual, sourceLabel: "Manual session log", isManual: true };
    }
    const savedNow = resolveScopeWordCount(goal.scope || "project", goal.storyId, goal.chapterId);
    const baseline = Number(goal.baselineWords || 0);
    const savedGrowth = Math.max(0, savedNow - baseline);
    const total = savedGrowth + manual;
    const sourceLabel = manual > 0 && savedGrowth > 0
      ? "Saved manuscript growth + manual"
      : (manual > 0 ? "Manual progress" : "Saved manuscript growth");
    return { current: total, savedNow: savedNow, savedGrowth: savedGrowth, manual: manual, sourceLabel: sourceLabel, isManual: manual > 0 && savedGrowth === 0 };
  }

  function renderGoals(content) {
    if (!content) return;
    const goals = filterProjectRecords(state.planning.goals);
    const activeGoals = goals.filter(function (g) { return g.status === "active" || g.status === "paused"; });
    const completedGoals = goals.filter(function (g) { return g.status === "completed"; });
    const filtered = goals.filter(function (g) {
      if (state.goalFilter === "all") return true;
      if (state.goalFilter === "active") return g.status === "active" || g.status === "paused";
      return g.status === state.goalFilter;
    });

    const totalWords = projectSavedWordCount();

    let html = '<section class="planning-section-header">' +
      '<div><h2>Writing Goals</h2><p class="planning-muted">Track word-count targets and writing sessions using saved manuscript counts or manual logs.</p></div>' +
      '<div class="planning-header-actions">' +
        '<button type="button" class="button button-primary" data-p95-action="open-goal-dialog">Create Goal</button>' +
      '</div>' +
    '</section>';

    html += '<div class="planning-summary-strip">' +
      '<div class="planning-summary-card"><span class="planning-summary-label">Saved Manuscript Words</span><strong class="planning-summary-value">' + totalWords.toLocaleString() + '</strong></div>' +
      '<div class="planning-summary-card"><span class="planning-summary-label">Active Goals</span><strong class="planning-summary-value">' + activeGoals.length + '</strong></div>' +
      '<div class="planning-summary-card"><span class="planning-summary-label">Completed Goals</span><strong class="planning-summary-value">' + completedGoals.length + '</strong></div>' +
    '</div>';

    html += '<div class="planning-filter-bar">' +
      '<label><span>Status</span><select id="p95-goal-filter">' +
        '<option value="active"' + (state.goalFilter === "active" ? " selected" : "") + '>Active &amp; Paused</option>' +
        '<option value="completed"' + (state.goalFilter === "completed" ? " selected" : "") + '>Completed</option>' +
        '<option value="archived"' + (state.goalFilter === "archived" ? " selected" : "") + '>Archived</option>' +
        '<option value="all"' + (state.goalFilter === "all" ? " selected" : "") + '>All</option>' +
      '</select></label>' +
    '</div>';

    if (!filtered.length) {
      html += '<div class="planning-empty-card"><p>' +
        (goals.length ? "No goals match this filter." : "No writing goals yet. Create a word-count or writing-session goal to get started.") +
      '</p></div>';
    } else {
      html += '<div class="planning-goals-grid">';
      filtered.forEach(function (goal) {
        const prog = computeGoalProgress(goal);
        const target = Math.max(1, Number(goal.targetAmount || 1));
        const pct = Math.min(100, Math.max(0, Math.round((prog.current / target) * 100)));
        const remaining = Math.max(0, target - prog.current);
        const scopeLabel = goal.scope === "chapter"
          ? "Chapter: " + resolveEntityLabel("chapter", goal.chapterId)
          : (goal.scope === "story" ? "Story: " + resolveEntityLabel("story", goal.storyId) : "Project-wide");
        const unit = goal.type === "writing_session" ? "sessions" : "words";

        html += '<article class="planning-goal-card" data-goal-id="' + escapeHtml(goal.id) + '">' +
          '<div class="planning-card-top">' +
            '<div>' +
              '<span class="planning-badge planning-badge-' + escapeHtml(goal.status) + '">' + escapeHtml(goal.status) + '</span> ' +
              '<span class="planning-badge">' + escapeHtml(goal.period || "daily") + '</span>' +
              '<h3>' + escapeHtml(goal.title) + '</h3>' +
            '</div>' +
            '<div class="planning-card-actions">' +
              '<button type="button" class="button button-secondary button-sm" data-p95-action="log-goal-progress" data-id="' + escapeHtml(goal.id) + '">+ Log</button>' +
              '<button type="button" class="button button-secondary button-sm" data-p95-action="edit-goal" data-id="' + escapeHtml(goal.id) + '">Edit</button>' +
            '</div>' +
          '</div>' +
          '<p class="planning-muted">' + escapeHtml(scopeLabel) + ' · ' + escapeHtml(prog.sourceLabel) + '</p>' +
          '<div class="planning-progress-wrap" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + escapeHtml(goal.title) + ' progress">' +
            '<div class="planning-progress-bar" style="width:' + pct + '%"></div>' +
          '</div>' +
          '<div class="planning-goal-stats">' +
            '<span><strong>' + prog.current.toLocaleString() + '</strong> / ' + target.toLocaleString() + ' ' + unit + ' (' + pct + '%)</span>' +
            '<span>' + remaining.toLocaleString() + ' remaining</span>' +
          '</div>' +
          (goal.description ? '<p class="planning-card-note">' + escapeHtml(goal.description) + '</p>' : '') +
          '<div class="planning-card-footer">' +
            (goal.status === "active"
              ? '<button type="button" class="button button-secondary button-sm" data-p95-action="goal-status" data-status="paused" data-id="' + escapeHtml(goal.id) + '">Pause</button>'
              : (goal.status === "paused" ? '<button type="button" class="button button-secondary button-sm" data-p95-action="goal-status" data-status="active" data-id="' + escapeHtml(goal.id) + '">Resume</button>' : '')) +
            (goal.status !== "completed" ? '<button type="button" class="button button-secondary button-sm" data-p95-action="goal-status" data-status="completed" data-id="' + escapeHtml(goal.id) + '">Complete</button>' : '') +
            (goal.status !== "archived" ? '<button type="button" class="button button-secondary button-sm" data-p95-action="goal-status" data-status="archived" data-id="' + escapeHtml(goal.id) + '">Archive</button>' : '') +
            '<button type="button" class="button button-danger button-sm" data-p95-action="delete-goal" data-id="' + escapeHtml(goal.id) + '">Delete</button>' +
          '</div>' +
        '</article>';
      });
      html += '</div>';
    }

    html += renderGoalDialogHtml();
    content.innerHTML = html;
  }

  function buildChapterOptions(storyId, selectedChapterId) {
    const story = (state.stories || []).find(function (s) { return s.id === storyId; });
    const chapters = story && Array.isArray(story.chapters) ? story.chapters : [];
    return buildEntityOptions(chapters, selectedChapterId, "None", "title");
  }

  function renderGoalDialogHtml() {
    const goal = state.editingGoalId
      ? (state.planning.goals || []).find(function (g) { return g.id === state.editingGoalId; })
      : null;
    const selectedStoryId = goal ? goal.storyId : "";
    return '<dialog class="planning-dialog" id="p95-goal-dialog" aria-labelledby="p95-goal-dialog-title">' +
      '<form id="p95-goal-form">' +
        '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Writing Goal</p><h2 id="p95-goal-dialog-title">' + (goal ? "Edit Goal" : "Create Goal") + '</h2></div>' +
        '<div class="planning-field-grid">' +
          '<label class="planning-field planning-field-wide"><span>Title</span><input id="p95-goal-title" required maxlength="140" value="' + escapeHtml(goal ? goal.title : "") + '"></label>' +
          '<label class="planning-field"><span>Type</span><select id="p95-goal-type">' +
            '<option value="word_count"' + (!goal || goal.type === "word_count" ? " selected" : "") + '>Word Count</option>' +
            '<option value="writing_session"' + (goal && goal.type === "writing_session" ? " selected" : "") + '>Writing Sessions</option>' +
          '</select></label>' +
          '<label class="planning-field"><span>Target Amount</span><input id="p95-goal-target" type="number" min="1" required value="' + escapeHtml(goal ? goal.targetAmount : 500) + '"></label>' +
          '<label class="planning-field"><span>Period</span><select id="p95-goal-period">' +
            '<option value="daily"' + (!goal || goal.period === "daily" ? " selected" : "") + '>Daily</option>' +
            '<option value="weekly"' + (goal && goal.period === "weekly" ? " selected" : "") + '>Weekly</option>' +
            '<option value="total"' + (goal && goal.period === "total" ? " selected" : "") + '>Overall / Custom</option>' +
          '</select></label>' +
          '<label class="planning-field"><span>Scope</span><select id="p95-goal-scope">' +
            '<option value="project"' + (!goal || goal.scope === "project" ? " selected" : "") + '>Project-wide</option>' +
            '<option value="story"' + (goal && goal.scope === "story" ? " selected" : "") + '>Specific Story</option>' +
            '<option value="chapter"' + (goal && goal.scope === "chapter" ? " selected" : "") + '>Specific Chapter</option>' +
          '</select></label>' +
          '<label class="planning-field"><span>Story (optional)</span><select id="p95-goal-story">' + buildEntityOptions(state.stories, selectedStoryId, "None", "title") + '</select></label>' +
          '<label class="planning-field"><span>Chapter (optional)</span><select id="p95-goal-chapter">' + buildChapterOptions(selectedStoryId, goal ? goal.chapterId : "") + '</select></label>' +
          '<label class="planning-field planning-field-wide"><span>Description / Private Note</span><textarea id="p95-goal-desc" rows="2" maxlength="1000">' + escapeHtml(goal ? goal.description || "" : "") + '</textarea></label>' +
        '</div>' +
        '<p class="planning-form-error" id="p95-goal-error" role="alert" hidden></p>' +
        '<div class="planning-dialog-actions">' +
          '<button type="button" class="button button-secondary" data-p95-action="close-dialog" data-dialog="p95-goal-dialog">Cancel</button>' +
          '<button type="submit" class="button button-primary">Save Goal</button>' +
        '</div>' +
      '</form>' +
    '</dialog>';
  }

  // --- NOTES AND TASKS ---

  const NOTE_CATEGORIES = [
    "General Note", "Story Idea", "Revision Note", "Research",
    "Character Note", "Worldbuilding Note", "Scene Note",
    "Continuity Note", "Reminder", "Other"
  ];

  function renderNotesAndTasks(content) {
    if (!content) return;
    const isTasks = state.notesTab === "tasks";
    let html = '<section class="planning-section-header">' +
      '<div><h2>Notes &amp; Tasks</h2><p class="planning-muted">Author-only project notes, reminders, and actionable tasks linked to your story records.</p></div>' +
      '<div class="planning-header-actions">' +
        '<button type="button" class="button ' + (!isTasks ? "button-primary" : "button-secondary") + '" data-p95-action="notes-tab" data-tab="notes">Notes</button>' +
        '<button type="button" class="button ' + (isTasks ? "button-primary" : "button-secondary") + '" data-p95-action="notes-tab" data-tab="tasks">Tasks</button>' +
        (isTasks
          ? '<button type="button" class="button button-primary" data-p95-action="open-task-dialog">New Task</button>'
          : '<button type="button" class="button button-primary" data-p95-action="open-note-dialog">New Note</button>') +
      '</div>' +
    '</section>';

    if (isTasks) {
      html += renderTasksView();
    } else {
      html += renderNotesView();
    }
    html += renderNoteDialogHtml() + renderTaskDialogHtml();
    content.innerHTML = html;
  }

  function renderNotesView() {
    const notes = filterProjectRecords(state.planning.notes);
    const q = (state.noteSearch || "").toLowerCase();
    const filtered = notes.filter(function (n) {
      if (state.noteStatus && n.status !== state.noteStatus) return false;
      if (state.noteCategory && n.category !== state.noteCategory) return false;
      if (q && !(n.title || "").toLowerCase().includes(q) && !(n.content || "").toLowerCase().includes(q)) return false;
      return true;
    });

    let html = '<div class="planning-filter-bar">' +
      '<label><span>Search</span><input type="search" id="p95-note-search" placeholder="Search notes..." value="' + escapeHtml(state.noteSearch) + '"></label>' +
      '<label><span>Category</span><select id="p95-note-category"><option value="">All Categories</option>' +
        NOTE_CATEGORIES.map(function (c) {
          return '<option value="' + escapeHtml(c) + '"' + (state.noteCategory === c ? " selected" : "") + '>' + escapeHtml(c) + '</option>';
        }).join("") +
      '</select></label>' +
      '<label><span>Status</span><select id="p95-note-status">' +
        '<option value="active"' + (state.noteStatus === "active" ? " selected" : "") + '>Active</option>' +
        '<option value="archived"' + (state.noteStatus === "archived" ? " selected" : "") + '>Archived</option>' +
      '</select></label>' +
    '</div>';

    if (!filtered.length) {
      return html + '<div class="planning-empty-card"><p>' + (notes.length ? "No notes match your filters." : "No notes yet. Capture an idea, revision note, or research reminder.") + '</p></div>';
    }

    html += '<div class="planning-notes-grid">';
    filtered.forEach(function (note) {
      const links = [];
      if (note.storyId) links.push(resolveEntityLinkHtml("story", note.storyId));
      if (note.characterId) links.push(resolveEntityLinkHtml("character", note.characterId));
      if (note.placeId) links.push(resolveEntityLinkHtml("place", note.placeId));
      if (note.worldEntryId) links.push(resolveEntityLinkHtml("world", note.worldEntryId));

      html += '<article class="planning-note-card">' +
        '<div class="planning-card-top">' +
          '<div><span class="planning-badge">' + escapeHtml(note.category || "General Note") + '</span><h3>' + escapeHtml(note.title) + '</h3></div>' +
          '<div class="planning-card-actions">' +
            '<button type="button" class="button button-secondary button-sm" data-p95-action="edit-note" data-id="' + escapeHtml(note.id) + '">Edit</button>' +
          '</div>' +
        '</div>' +
        '<p class="planning-card-body">' + escapeHtml(note.content || "") + '</p>' +
        (note.excerpt ? '<p class="planning-muted"><em>Ref: ' + escapeHtml(note.excerpt) + '</em></p>' : '') +
        (links.length ? '<div class="planning-entity-links">' + links.join(" ") + '</div>' : '') +
        '<div class="planning-card-footer">' +
          '<button type="button" class="button button-secondary button-sm" data-p95-action="toggle-note-archive" data-id="' + escapeHtml(note.id) + '">' + (note.status === "archived" ? "Restore" : "Archive") + '</button>' +
          '<button type="button" class="button button-danger button-sm" data-p95-action="delete-note" data-id="' + escapeHtml(note.id) + '">Delete</button>' +
        '</div>' +
      '</article>';
    });
    return html + '</div>';
  }

  function renderTasksView() {
    const tasks = filterProjectRecords(state.planning.tasks);
    const q = (state.taskSearch || "").toLowerCase();
    const filtered = tasks.filter(function (t) {
      if (state.taskStatus !== "all" && t.status !== state.taskStatus) return false;
      if (q && !(t.title || "").toLowerCase().includes(q) && !(t.description || "").toLowerCase().includes(q)) return false;
      return true;
    });

    let html = '<div class="planning-filter-bar">' +
      '<label><span>Search</span><input type="search" id="p95-task-search" placeholder="Search tasks..." value="' + escapeHtml(state.taskSearch) + '"></label>' +
      '<label><span>Status</span><select id="p95-task-status">' +
        '<option value="all"' + (state.taskStatus === "all" ? " selected" : "") + '>All</option>' +
        '<option value="todo"' + (state.taskStatus === "todo" ? " selected" : "") + '>To Do</option>' +
        '<option value="in_progress"' + (state.taskStatus === "in_progress" ? " selected" : "") + '>In Progress</option>' +
        '<option value="completed"' + (state.taskStatus === "completed" ? " selected" : "") + '>Completed</option>' +
        '<option value="archived"' + (state.taskStatus === "archived" ? " selected" : "") + '>Archived</option>' +
      '</select></label>' +
    '</div>';

    if (!filtered.length) {
      return html + '<div class="planning-empty-card"><p>' + (tasks.length ? "No tasks match your filters." : "No tasks yet. Create a task to track revisions or planning work.") + '</p></div>';
    }

    html += '<div class="planning-tasks-list">';
    filtered.forEach(function (task) {
      const isDone = task.status === "completed";
      html += '<article class="planning-task-row' + (isDone ? " is-completed" : "") + '">' +
        '<div class="planning-task-main">' +
          '<button type="button" class="button button-secondary button-sm" data-p95-action="toggle-task-complete" data-id="' + escapeHtml(task.id) + '" aria-pressed="' + (isDone ? "true" : "false") + '">' + (isDone ? "Reopen" : "Complete") + '</button>' +
          '<div>' +
            '<strong>' + escapeHtml(task.title) + '</strong> ' +
            '<span class="planning-badge planning-badge-' + escapeHtml(task.status) + '">' + escapeHtml(task.status.replace("_", " ")) + '</span> ' +
            (task.priority ? '<span class="planning-badge">' + escapeHtml(task.priority) + '</span> ' : '') +
            (task.dueDate ? '<span class="planning-muted">Due: ' + escapeHtml(task.dueDate) + '</span>' : '') +
            (task.description ? '<p class="planning-muted">' + escapeHtml(task.description) + '</p>' : '') +
          '</div>' +
        '</div>' +
        '<div class="planning-card-actions">' +
          '<button type="button" class="button button-secondary button-sm" data-p95-action="edit-task" data-id="' + escapeHtml(task.id) + '">Edit</button>' +
          '<button type="button" class="button button-danger button-sm" data-p95-action="delete-task" data-id="' + escapeHtml(task.id) + '">Delete</button>' +
        '</div>' +
      '</article>';
    });
    return html + '</div>';
  }

  function renderNoteDialogHtml() {
    const note = state.editingNoteId
      ? (state.planning.notes || []).find(function (n) { return n.id === state.editingNoteId; })
      : null;
    return '<dialog class="planning-dialog" id="p95-note-dialog" aria-labelledby="p95-note-dialog-title">' +
      '<form id="p95-note-form">' +
        '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Author Note</p><h2 id="p95-note-dialog-title">' + (note ? "Edit Note" : "New Note") + '</h2></div>' +
        '<div class="planning-field-grid">' +
          '<label class="planning-field planning-field-wide"><span>Title</span><input id="p95-note-title" required maxlength="160" value="' + escapeHtml(note ? note.title : "") + '"></label>' +
          '<label class="planning-field"><span>Category</span><select id="p95-note-category-input">' +
            NOTE_CATEGORIES.map(function (c) {
              return '<option value="' + escapeHtml(c) + '"' + (note && note.category === c ? " selected" : "") + '>' + escapeHtml(c) + '</option>';
            }).join("") +
          '</select></label>' +
          '<label class="planning-field"><span>Linked Story</span><select id="p95-note-story">' + buildEntityOptions(state.stories, note ? note.storyId : "", "None", "title") + '</select></label>' +
          '<label class="planning-field"><span>Linked Character</span><select id="p95-note-character">' + buildEntityOptions(state.characters, note ? note.characterId : "", "None", "name") + '</select></label>' +
          '<label class="planning-field"><span>Linked Place</span><select id="p95-note-place">' + buildEntityOptions(state.places, note ? note.placeId : "", "None", "name") + '</select></label>' +
          '<label class="planning-field planning-field-wide"><span>Content</span><textarea id="p95-note-content" rows="4" maxlength="6000">' + escapeHtml(note ? note.content || "" : "") + '</textarea></label>' +
          '<label class="planning-field planning-field-wide"><span>Descriptive Location / Excerpt (optional)</span><input id="p95-note-excerpt" maxlength="240" value="' + escapeHtml(note ? note.excerpt || "" : "") + '"></label>' +
        '</div>' +
        '<p class="planning-form-error" id="p95-note-error" role="alert" hidden></p>' +
        '<div class="planning-dialog-actions">' +
          '<button type="button" class="button button-secondary" data-p95-action="close-dialog" data-dialog="p95-note-dialog">Cancel</button>' +
          '<button type="submit" class="button button-primary">Save Note</button>' +
        '</div>' +
      '</form>' +
    '</dialog>';
  }

  function renderTaskDialogHtml() {
    const task = state.editingTaskId
      ? (state.planning.tasks || []).find(function (t) { return t.id === state.editingTaskId; })
      : null;
    return '<dialog class="planning-dialog" id="p95-task-dialog" aria-labelledby="p95-task-dialog-title">' +
      '<form id="p95-task-form">' +
        '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Project Task</p><h2 id="p95-task-dialog-title">' + (task ? "Edit Task" : "New Task") + '</h2></div>' +
        '<div class="planning-field-grid">' +
          '<label class="planning-field planning-field-wide"><span>Title</span><input id="p95-task-title" required maxlength="160" value="' + escapeHtml(task ? task.title : "") + '"></label>' +
          '<label class="planning-field"><span>Status</span><select id="p95-task-status-input">' +
            '<option value="todo"' + (!task || task.status === "todo" ? " selected" : "") + '>To Do</option>' +
            '<option value="in_progress"' + (task && task.status === "in_progress" ? " selected" : "") + '>In Progress</option>' +
            '<option value="completed"' + (task && task.status === "completed" ? " selected" : "") + '>Completed</option>' +
            '<option value="archived"' + (task && task.status === "archived" ? " selected" : "") + '>Archived</option>' +
          '</select></label>' +
          '<label class="planning-field"><span>Priority</span><select id="p95-task-priority">' +
            '<option value=""' + (!task || !task.priority ? " selected" : "") + '>None</option>' +
            '<option value="low"' + (task && task.priority === "low" ? " selected" : "") + '>Low</option>' +
            '<option value="medium"' + (task && task.priority === "medium" ? " selected" : "") + '>Medium</option>' +
            '<option value="high"' + (task && task.priority === "high" ? " selected" : "") + '>High</option>' +
          '</select></label>' +
          '<label class="planning-field"><span>Due Date (optional)</span><input id="p95-task-due" type="date" value="' + escapeHtml(task ? task.dueDate || "" : "") + '"></label>' +
          '<label class="planning-field"><span>Linked Story</span><select id="p95-task-story">' + buildEntityOptions(state.stories, task ? task.storyId : "", "None", "title") + '</select></label>' +
          '<label class="planning-field planning-field-wide"><span>Description</span><textarea id="p95-task-desc" rows="3" maxlength="2000">' + escapeHtml(task ? task.description || "" : "") + '</textarea></label>' +
        '</div>' +
        '<p class="planning-form-error" id="p95-task-error" role="alert" hidden></p>' +
        '<div class="planning-dialog-actions">' +
          '<button type="button" class="button button-secondary" data-p95-action="close-dialog" data-dialog="p95-task-dialog">Cancel</button>' +
          '<button type="submit" class="button button-primary">Save Task</button>' +
        '</div>' +
      '</form>' +
    '</dialog>';
  }

  // --- CONTINUITY MANAGEMENT ---

  const CONTINUITY_CATEGORIES = [
    "Character Details", "Character Relationships", "Places and Geography",
    "World Rules and Systems", "History and Chronology", "Objects and Artifacts",
    "Cultural Details", "Story Events", "Terminology and Naming", "Other"
  ];

  function detectPotentialConflicts(facts) {
    const groups = {};
    (facts || []).forEach(function (f) {
      if (!f.propertyName || !f.propertyValue) return;
      const key = [
        (f.scope || "project").toLowerCase(),
        (f.characterId || f.placeId || f.worldEntryId || f.storyId || f.eventId || "global"),
        f.propertyName.trim().toLowerCase()
      ].join("::");
      if (!groups[key]) groups[key] = [];
      groups[key].push(f);
    });
    const conflicts = [];
    Object.keys(groups).forEach(function (key) {
      const list = groups[key];
      const values = new Set(list.map(function (item) { return item.propertyValue.trim().toLowerCase(); }));
      if (values.size > 1) {
        conflicts.push({ key: key, propertyName: list[0].propertyName, facts: list });
      }
    });
    return conflicts;
  }

  function renderContinuity(content) {
    if (!content) return;
    const facts = filterProjectRecords(state.planning.continuityFacts);
    const issues = filterProjectRecords(state.planning.continuityIssues);
    const conflicts = detectPotentialConflicts(facts);
    const tab = state.continuityTab || "facts";

    let html = '<section class="planning-section-header">' +
      '<div><h2>Continuity</h2><p class="planning-muted">Record established story facts, track potential inconsistencies, and review structured conflicts.</p></div>' +
      '<div class="planning-header-actions">' +
        '<button type="button" class="button ' + (tab === "facts" ? "button-primary" : "button-secondary") + '" data-p95-action="continuity-tab" data-tab="facts">Facts' + (facts.length ? ' (' + facts.length + ')' : '') + '</button>' +
        '<button type="button" class="button ' + (tab === "issues" ? "button-primary" : "button-secondary") + '" data-p95-action="continuity-tab" data-tab="issues">Issues' + (issues.length ? ' (' + issues.length + ')' : '') + '</button>' +
        '<button type="button" class="button ' + (tab === "review" ? "button-primary" : "button-secondary") + '" data-p95-action="continuity-tab" data-tab="review">Needs Review' + (conflicts.length ? ' (' + conflicts.length + ')' : '') + '</button>' +
        '<button type="button" class="button button-primary" data-p95-action="open-fact-dialog">Add Fact</button>' +
        '<button type="button" class="button button-secondary" data-p95-action="open-issue-dialog">Report Issue</button>' +
      '</div>' +
    '</section>';

    if (tab === "issues") {
      html += renderContinuityIssuesView(issues);
    } else if (tab === "review") {
      html += renderContinuityReviewView(conflicts);
    } else {
      html += renderContinuityFactsView(facts);
    }

    html += renderFactDialogHtml() + renderIssueDialogHtml();
    content.innerHTML = html;
  }

  function renderContinuityFactsView(facts) {
    const q = (state.continuitySearch || "").toLowerCase();
    const filtered = facts.filter(function (f) {
      if (state.continuityCategory && f.category !== state.continuityCategory) return false;
      if (q && !(f.title || "").toLowerCase().includes(q) && !(f.detail || "").toLowerCase().includes(q)) return false;
      return true;
    });

    let html = '<div class="planning-filter-bar">' +
      '<label><span>Search</span><input type="search" id="p95-continuity-search" placeholder="Search facts..." value="' + escapeHtml(state.continuitySearch) + '"></label>' +
      '<label><span>Category</span><select id="p95-continuity-category"><option value="">All Categories</option>' +
        CONTINUITY_CATEGORIES.map(function (c) {
          return '<option value="' + escapeHtml(c) + '"' + (state.continuityCategory === c ? " selected" : "") + '>' + escapeHtml(c) + '</option>';
        }).join("") +
      '</select></label>' +
    '</div>';

    if (!filtered.length) {
      return html + '<div class="planning-empty-card"><p>' + (facts.length ? "No continuity facts match your filters." : "No established facts recorded yet.") + '</p></div>';
    }

    html += '<div class="planning-continuity-grid">';
    filtered.forEach(function (fact) {
      const links = [];
      if (fact.storyId) links.push(resolveEntityLinkHtml("story", fact.storyId));
      if (fact.characterId) links.push(resolveEntityLinkHtml("character", fact.characterId));
      if (fact.worldEntryId) links.push(resolveEntityLinkHtml("world", fact.worldEntryId));
      if (fact.eventId) links.push(resolveEntityLinkHtml("event", fact.eventId));
      html += '<article class="planning-note-card">' +
        '<div class="planning-card-top">' +
          '<div>' +
            '<span class="planning-badge">' + escapeHtml(fact.category || "Other") + '</span> ' +
            '<span class="planning-badge">' + escapeHtml((fact.certainty || "established").replace("_", " ")) + '</span>' +
            '<h3>' + escapeHtml(fact.title) + '</h3>' +
          '</div>' +
          '<button type="button" class="button button-secondary button-sm" data-p95-action="edit-fact" data-id="' + escapeHtml(fact.id) + '">Edit</button>' +
        '</div>' +
        '<p class="planning-card-body">' + escapeHtml(fact.detail || "") + '</p>' +
        (fact.propertyName ? '<p class="planning-muted"><strong>' + escapeHtml(fact.propertyName) + ':</strong> ' + escapeHtml(fact.propertyValue || "") + '</p>' : '') +
        (links.length ? '<div class="planning-entity-links">' + links.join(" ") + '</div>' : '') +
        '<div class="planning-card-footer">' +
          '<button type="button" class="button button-danger button-sm" data-p95-action="delete-fact" data-id="' + escapeHtml(fact.id) + '">Delete</button>' +
        '</div>' +
      '</article>';
    });
    return html + '</div>';
  }

  function renderContinuityIssuesView(issues) {
    const filtered = issues.filter(function (i) {
      if (state.continuityIssueStatus !== "all" && i.status !== state.continuityIssueStatus) return false;
      return true;
    });

    let html = '<div class="planning-filter-bar">' +
      '<label><span>Status</span><select id="p95-issue-status-filter">' +
        '<option value="open"' + (state.continuityIssueStatus === "open" ? " selected" : "") + '>Open</option>' +
        '<option value="reviewing"' + (state.continuityIssueStatus === "reviewing" ? " selected" : "") + '>Reviewing</option>' +
        '<option value="resolved"' + (state.continuityIssueStatus === "resolved" ? " selected" : "") + '>Resolved</option>' +
        '<option value="dismissed"' + (state.continuityIssueStatus === "dismissed" ? " selected" : "") + '>Dismissed</option>' +
        '<option value="all"' + (state.continuityIssueStatus === "all" ? " selected" : "") + '>All</option>' +
      '</select></label>' +
    '</div>';

    if (!filtered.length) {
      return html + '<div class="planning-empty-card"><p>' + (issues.length ? "No continuity issues match this status." : "No continuity issues reported.") + '</p></div>';
    }

    html += '<div class="planning-continuity-grid">';
    filtered.forEach(function (issue) {
      const links = [];
      if (issue.storyId) links.push(resolveEntityLinkHtml("story", issue.storyId));
      if (issue.eventId) links.push(resolveEntityLinkHtml("event", issue.eventId));
      html += '<article class="planning-note-card">' +
        '<div class="planning-card-top">' +
          '<div>' +
            '<span class="planning-badge planning-badge-' + escapeHtml(issue.status) + '">' + escapeHtml(issue.status) + '</span> ' +
            (issue.severity ? '<span class="planning-badge">' + escapeHtml(issue.severity) + '</span>' : '') +
            '<h3>' + escapeHtml(issue.title) + '</h3>' +
          '</div>' +
          '<button type="button" class="button button-secondary button-sm" data-p95-action="edit-issue" data-id="' + escapeHtml(issue.id) + '">Edit</button>' +
        '</div>' +
        '<p class="planning-card-body">' + escapeHtml(issue.description || "") + '</p>' +
        (links.length ? '<div class="planning-entity-links">' + links.join(" ") + '</div>' : '') +
        (issue.resolutionNote ? '<p class="planning-muted"><strong>Resolution:</strong> ' + escapeHtml(issue.resolutionNote) + '</p>' : '') +
        '<div class="planning-card-footer">' +
          '<button type="button" class="button button-danger button-sm" data-p95-action="delete-issue" data-id="' + escapeHtml(issue.id) + '">Delete</button>' +
        '</div>' +
      '</article>';
    });
    return html + '</div>';
  }

  function renderContinuityReviewView(conflicts) {
    if (!conflicts.length) {
      return '<div class="planning-empty-card"><p>No structured property conflicts detected. Add structured property names and values to facts to enable deterministic review.</p></div>';
    }
    let html = '<div class="planning-continuity-grid">';
    conflicts.forEach(function (conflict) {
      html += '<article class="planning-note-card">' +
        '<div class="planning-card-top"><div><span class="planning-badge planning-badge-reviewing">Needs Review</span><h3>Conflicting "' + escapeHtml(conflict.propertyName) + '"</h3></div></div>' +
        '<ul class="planning-conflict-list">' +
          conflict.facts.map(function (f) {
            return '<li><strong>' + escapeHtml(f.title) + ':</strong> ' + escapeHtml(f.propertyValue) + ' (' + escapeHtml(f.scope || "project") + ')</li>';
          }).join("") +
        '</ul>' +
      '</article>';
    });
    return html + '</div>';
  }

  function renderFactDialogHtml() {
    const fact = state.editingFactId
      ? (state.planning.continuityFacts || []).find(function (f) { return f.id === state.editingFactId; })
      : null;
    return '<dialog class="planning-dialog" id="p95-fact-dialog" aria-labelledby="p95-fact-dialog-title">' +
      '<form id="p95-fact-form">' +
        '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Continuity Fact</p><h2 id="p95-fact-dialog-title">' + (fact ? "Edit Fact" : "Add Fact") + '</h2></div>' +
        '<div class="planning-field-grid">' +
          '<label class="planning-field planning-field-wide"><span>Title</span><input id="p95-fact-title" required maxlength="160" value="' + escapeHtml(fact ? fact.title : "") + '"></label>' +
          '<label class="planning-field"><span>Category</span><select id="p95-fact-category">' +
            CONTINUITY_CATEGORIES.map(function (c) {
              return '<option value="' + escapeHtml(c) + '"' + (fact && fact.category === c ? " selected" : "") + '>' + escapeHtml(c) + '</option>';
            }).join("") +
          '</select></label>' +
          '<label class="planning-field"><span>Certainty</span><select id="p95-fact-certainty">' +
            '<option value="established"' + (!fact || fact.certainty === "established" ? " selected" : "") + '>Established Canon</option>' +
            '<option value="assumption"' + (fact && fact.certainty === "assumption" ? " selected" : "") + '>Working Assumption</option>' +
            '<option value="needs_verification"' + (fact && fact.certainty === "needs_verification" ? " selected" : "") + '>Needs Verification</option>' +
          '</select></label>' +
          '<label class="planning-field"><span>Structured Property (optional)</span><input id="p95-fact-prop" maxlength="80" placeholder="e.g. Eye Color" value="' + escapeHtml(fact ? fact.propertyName || "" : "") + '"></label>' +
          '<label class="planning-field"><span>Property Value (optional)</span><input id="p95-fact-val" maxlength="160" placeholder="e.g. Green" value="' + escapeHtml(fact ? fact.propertyValue || "" : "") + '"></label>' +
          '<label class="planning-field"><span>Linked Character</span><select id="p95-fact-character">' + buildEntityOptions(state.characters, fact ? fact.characterId : "", "None", "name") + '</select></label>' +
          '<label class="planning-field"><span>Linked Story</span><select id="p95-fact-story">' + buildEntityOptions(state.stories, fact ? fact.storyId : "", "None", "title") + '</select></label>' +
          '<label class="planning-field"><span>Linked World Entry</span><select id="p95-fact-world">' + buildEntityOptions(state.worldEntries, fact ? fact.worldEntryId : "", "None", "title") + '</select></label>' +
          '<label class="planning-field"><span>Linked Timeline Event</span><select id="p95-fact-event">' + buildEntityOptions(state.planning.events, fact ? fact.eventId : "", "None", "title") + '</select></label>' +
          '<label class="planning-field planning-field-wide"><span>Established Detail</span><textarea id="p95-fact-detail" rows="3" maxlength="3000">' + escapeHtml(fact ? fact.detail || "" : "") + '</textarea></label>' +
        '</div>' +
        '<p class="planning-form-error" id="p95-fact-error" role="alert" hidden></p>' +
        '<div class="planning-dialog-actions">' +
          '<button type="button" class="button button-secondary" data-p95-action="close-dialog" data-dialog="p95-fact-dialog">Cancel</button>' +
          '<button type="submit" class="button button-primary">Save Fact</button>' +
        '</div>' +
      '</form>' +
    '</dialog>';
  }

  function renderIssueDialogHtml() {
    const issue = state.editingIssueId
      ? (state.planning.continuityIssues || []).find(function (i) { return i.id === state.editingIssueId; })
      : null;
    return '<dialog class="planning-dialog" id="p95-issue-dialog" aria-labelledby="p95-issue-dialog-title">' +
      '<form id="p95-issue-form">' +
        '<div class="planning-dialog-heading"><p class="story-library-eyebrow">Continuity Issue</p><h2 id="p95-issue-dialog-title">' + (issue ? "Edit Issue" : "Report Issue") + '</h2></div>' +
        '<div class="planning-field-grid">' +
          '<label class="planning-field planning-field-wide"><span>Title</span><input id="p95-issue-title" required maxlength="160" value="' + escapeHtml(issue ? issue.title : "") + '"></label>' +
          '<label class="planning-field"><span>Status</span><select id="p95-issue-status">' +
            '<option value="open"' + (!issue || issue.status === "open" ? " selected" : "") + '>Open</option>' +
            '<option value="reviewing"' + (issue && issue.status === "reviewing" ? " selected" : "") + '>Reviewing</option>' +
            '<option value="resolved"' + (issue && issue.status === "resolved" ? " selected" : "") + '>Resolved</option>' +
            '<option value="dismissed"' + (issue && issue.status === "dismissed" ? " selected" : "") + '>Dismissed</option>' +
          '</select></label>' +
          '<label class="planning-field"><span>Severity</span><select id="p95-issue-severity">' +
            '<option value="low"' + (!issue || issue.severity === "low" ? " selected" : "") + '>Low</option>' +
            '<option value="medium"' + (issue && issue.severity === "medium" ? " selected" : "") + '>Medium</option>' +
            '<option value="high"' + (issue && issue.severity === "high" ? " selected" : "") + '>High</option>' +
          '</select></label>' +
          '<label class="planning-field"><span>Linked Story</span><select id="p95-issue-story">' + buildEntityOptions(state.stories, issue ? issue.storyId : "", "None", "title") + '</select></label>' +
          '<label class="planning-field"><span>Linked Timeline Event</span><select id="p95-issue-event">' + buildEntityOptions(state.planning.events, issue ? issue.eventId : "", "None", "title") + '</select></label>' +
          '<label class="planning-field planning-field-wide"><span>Description</span><textarea id="p95-issue-desc" rows="3" maxlength="3000">' + escapeHtml(issue ? issue.description || "" : "") + '</textarea></label>' +
          '<label class="planning-field planning-field-wide"><span>Resolution Note (optional)</span><textarea id="p95-issue-resolution" rows="2" maxlength="1500">' + escapeHtml(issue ? issue.resolutionNote || "" : "") + '</textarea></label>' +
        '</div>' +
        '<p class="planning-form-error" id="p95-issue-error" role="alert" hidden></p>' +
        '<div class="planning-dialog-actions">' +
          '<button type="button" class="button button-secondary" data-p95-action="close-dialog" data-dialog="p95-issue-dialog">Cancel</button>' +
          '<button type="submit" class="button button-primary">Save Issue</button>' +
        '</div>' +
      '</form>' +
    '</dialog>';
  }

  // --- PHASE 09.5 EVENT HANDLERS ---

  function openP95Dialog(id) {
    const dlg = root.querySelector("#" + id);
    if (dlg && typeof dlg.showModal === "function") dlg.showModal();
  }

  function closeP95Dialog(id) {
    const dlg = root.querySelector("#" + id);
    if (dlg && dlg.open) dlg.close();
  }

  function handlePhase95Click(event) {
    const btn = event.target.closest("[data-p95-action]");
    if (!btn) return false;
    const action = btn.dataset.p95Action;
    const id = btn.dataset.id || "";

    if (action === "close-dialog") {
      closeP95Dialog(btn.dataset.dialog);
      return true;
    }
    if (action === "open-goal-dialog") {
      state.editingGoalId = "";
      renderSection();
      openP95Dialog("p95-goal-dialog");
      return true;
    }
    if (action === "edit-goal") {
      state.editingGoalId = id;
      renderSection();
      openP95Dialog("p95-goal-dialog");
      return true;
    }
    if (action === "log-goal-progress") {
      const val = window.prompt("Enter manual progress to add (words or sessions):", "100");
      const num = Number(val);
      if (!val || !Number.isFinite(num) || num <= 0) return true;
      const goals = (state.planning.goals || []).map(function (g) {
        if (g.id !== id) return g;
        return { ...g, manualProgress: Number(g.manualProgress || 0) + num, updatedAt: new Date().toISOString() };
      });
      const next = { ...state.planning, goals: goals };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      showStatus("Progress logged.");
      renderSection();
      return true;
    }
    if (action === "goal-status") {
      const status = btn.dataset.status;
      const goals = (state.planning.goals || []).map(function (g) {
        return g.id === id ? { ...g, status: status, updatedAt: new Date().toISOString() } : g;
      });
      const next = { ...state.planning, goals: goals };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      renderSection();
      return true;
    }
    if (action === "delete-goal") {
      if (!window.confirm("Delete this writing goal?")) return true;
      const next = { ...state.planning, goals: (state.planning.goals || []).filter(function (g) { return g.id !== id; }) };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      renderSection();
      return true;
    }
    if (action === "notes-tab") {
      state.notesTab = btn.dataset.tab || "notes";
      renderSection();
      return true;
    }
    if (action === "open-note-dialog") {
      state.editingNoteId = "";
      renderSection();
      openP95Dialog("p95-note-dialog");
      return true;
    }
    if (action === "edit-note") {
      state.editingNoteId = id;
      renderSection();
      openP95Dialog("p95-note-dialog");
      return true;
    }
    if (action === "toggle-note-archive") {
      const notes = (state.planning.notes || []).map(function (n) {
        if (n.id !== id) return n;
        return { ...n, status: n.status === "archived" ? "active" : "archived", updatedAt: new Date().toISOString() };
      });
      const next = { ...state.planning, notes: notes };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      renderSection();
      return true;
    }
    if (action === "delete-note") {
      if (!window.confirm("Delete this note?")) return true;
      const next = { ...state.planning, notes: (state.planning.notes || []).filter(function (n) { return n.id !== id; }) };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      renderSection();
      return true;
    }
    if (action === "open-task-dialog") {
      state.editingTaskId = "";
      renderSection();
      openP95Dialog("p95-task-dialog");
      return true;
    }
    if (action === "edit-task") {
      state.editingTaskId = id;
      renderSection();
      openP95Dialog("p95-task-dialog");
      return true;
    }
    if (action === "toggle-task-complete") {
      const tasks = (state.planning.tasks || []).map(function (t) {
        if (t.id !== id) return t;
        return { ...t, status: t.status === "completed" ? "todo" : "completed", updatedAt: new Date().toISOString() };
      });
      const next = { ...state.planning, tasks: tasks };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      renderSection();
      return true;
    }
    if (action === "delete-task") {
      if (!window.confirm("Delete this task?")) return true;
      const next = { ...state.planning, tasks: (state.planning.tasks || []).filter(function (t) { return t.id !== id; }) };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      renderSection();
      return true;
    }
    if (action === "continuity-tab") {
      state.continuityTab = btn.dataset.tab || "facts";
      renderSection();
      return true;
    }
    if (action === "open-fact-dialog") {
      state.editingFactId = "";
      renderSection();
      openP95Dialog("p95-fact-dialog");
      return true;
    }
    if (action === "edit-fact") {
      state.editingFactId = id;
      renderSection();
      openP95Dialog("p95-fact-dialog");
      return true;
    }
    if (action === "delete-fact") {
      if (!window.confirm("Delete this continuity fact?")) return true;
      const next = { ...state.planning, continuityFacts: (state.planning.continuityFacts || []).filter(function (f) { return f.id !== id; }) };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      renderSection();
      return true;
    }
    if (action === "open-issue-dialog") {
      state.editingIssueId = "";
      renderSection();
      openP95Dialog("p95-issue-dialog");
      return true;
    }
    if (action === "edit-issue") {
      state.editingIssueId = id;
      renderSection();
      openP95Dialog("p95-issue-dialog");
      return true;
    }
    if (action === "delete-issue") {
      if (!window.confirm("Delete this continuity issue?")) return true;
      const next = { ...state.planning, continuityIssues: (state.planning.continuityIssues || []).filter(function (i) { return i.id !== id; }) };
      if (!persistPlanning(next)) { showStatus(state.storageError); return true; }
      state.planning = next;
      renderSection();
      return true;
    }
    return false;
  }

  function handlePhase95Input(event) {
    const id = event.target.id;
    if (id === "p95-note-search") { state.noteSearch = event.target.value; renderSection(); return true; }
    if (id === "p95-task-search") { state.taskSearch = event.target.value; renderSection(); return true; }
    if (id === "p95-continuity-search") { state.continuitySearch = event.target.value; renderSection(); return true; }
    return false;
  }

  function handlePhase95Change(event) {
    const id = event.target.id;
    if (id === "p95-goal-filter") { state.goalFilter = event.target.value; renderSection(); return true; }
    if (id === "p95-note-category") { state.noteCategory = event.target.value; renderSection(); return true; }
    if (id === "p95-note-status") { state.noteStatus = event.target.value; renderSection(); return true; }
    if (id === "p95-task-status") { state.taskStatus = event.target.value; renderSection(); return true; }
    if (id === "p95-continuity-category") { state.continuityCategory = event.target.value; renderSection(); return true; }
    if (id === "p95-issue-status-filter") { state.continuityIssueStatus = event.target.value; renderSection(); return true; }
    if (id === "p95-goal-story") {
      const chSelect = root.querySelector("#p95-goal-chapter");
      if (chSelect) chSelect.innerHTML = buildChapterOptions(event.target.value, "");
      return true;
    }
    return false;
  }

  function handlePhase95Submit(event) {
    const id = event.target.id;
    const now = new Date().toISOString();

    if (id === "p95-goal-form") {
      const title = root.querySelector("#p95-goal-title").value.trim();
      const targetAmount = Number(root.querySelector("#p95-goal-target").value);
      if (!title || !Number.isFinite(targetAmount) || targetAmount < 1) {
        showPlanningError("p95-goal-error", "Please enter a valid title and positive target.");
        return true;
      }
      const scope = root.querySelector("#p95-goal-scope").value;
      const storyId = root.querySelector("#p95-goal-story").value;
      const chapterEl = root.querySelector("#p95-goal-chapter");
      const chapterId = chapterEl ? chapterEl.value : "";
      const existing = state.editingGoalId
        ? (state.planning.goals || []).find(function (g) { return g.id === state.editingGoalId; })
        : null;
      const record = {
        ...(existing || {}),
        id: existing ? existing.id : createId("goal"),
        projectId: state.projectId,
        title: title,
        type: root.querySelector("#p95-goal-type").value,
        targetAmount: targetAmount,
        period: root.querySelector("#p95-goal-period").value,
        scope: scope,
        storyId: storyId,
        chapterId: chapterId,
        description: root.querySelector("#p95-goal-desc").value.trim(),
        status: existing ? existing.status : "active",
        startDate: existing ? existing.startDate : localDateKey(new Date()),
        baselineWords: existing ? existing.baselineWords : resolveScopeWordCount(scope, storyId, chapterId),
        manualProgress: existing ? Number(existing.manualProgress || 0) : 0,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      const goals = existing
        ? (state.planning.goals || []).map(function (g) { return g.id === record.id ? record : g; })
        : [record].concat(state.planning.goals || []);
      const next = { ...state.planning, goals: goals };
      if (!persistPlanning(next)) { showPlanningError("p95-goal-error", state.storageError); return true; }
      state.planning = next;
      closeP95Dialog("p95-goal-dialog");
      renderSection();
      showStatus("Goal saved.");
      return true;
    }

    if (id === "p95-note-form") {
      const title = root.querySelector("#p95-note-title").value.trim();
      if (!title) { showPlanningError("p95-note-error", "Please enter a note title."); return true; }
      const existing = state.editingNoteId
        ? (state.planning.notes || []).find(function (n) { return n.id === state.editingNoteId; })
        : null;
      const record = {
        ...(existing || {}),
        id: existing ? existing.id : createId("note"),
        projectId: state.projectId,
        title: title,
        category: root.querySelector("#p95-note-category-input").value,
        storyId: root.querySelector("#p95-note-story").value,
        characterId: root.querySelector("#p95-note-character").value,
        placeId: root.querySelector("#p95-note-place").value,
        content: root.querySelector("#p95-note-content").value.trim(),
        excerpt: root.querySelector("#p95-note-excerpt").value.trim(),
        status: existing ? existing.status : "active",
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      const notes = existing
        ? (state.planning.notes || []).map(function (n) { return n.id === record.id ? record : n; })
        : [record].concat(state.planning.notes || []);
      const next = { ...state.planning, notes: notes };
      if (!persistPlanning(next)) { showPlanningError("p95-note-error", state.storageError); return true; }
      state.planning = next;
      closeP95Dialog("p95-note-dialog");
      renderSection();
      showStatus("Note saved.");
      return true;
    }

    if (id === "p95-task-form") {
      const title = root.querySelector("#p95-task-title").value.trim();
      if (!title) { showPlanningError("p95-task-error", "Please enter a task title."); return true; }
      const existing = state.editingTaskId
        ? (state.planning.tasks || []).find(function (t) { return t.id === state.editingTaskId; })
        : null;
      const record = {
        ...(existing || {}),
        id: existing ? existing.id : createId("task"),
        projectId: state.projectId,
        title: title,
        status: root.querySelector("#p95-task-status-input").value,
        priority: root.querySelector("#p95-task-priority").value,
        dueDate: root.querySelector("#p95-task-due").value,
        storyId: root.querySelector("#p95-task-story").value,
        description: root.querySelector("#p95-task-desc").value.trim(),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      const tasks = existing
        ? (state.planning.tasks || []).map(function (t) { return t.id === record.id ? record : t; })
        : [record].concat(state.planning.tasks || []);
      const next = { ...state.planning, tasks: tasks };
      if (!persistPlanning(next)) { showPlanningError("p95-task-error", state.storageError); return true; }
      state.planning = next;
      closeP95Dialog("p95-task-dialog");
      renderSection();
      showStatus("Task saved.");
      return true;
    }

    if (id === "p95-fact-form") {
      const title = root.querySelector("#p95-fact-title").value.trim();
      if (!title) { showPlanningError("p95-fact-error", "Please enter a fact title."); return true; }
      const existing = state.editingFactId
        ? (state.planning.continuityFacts || []).find(function (f) { return f.id === state.editingFactId; })
        : null;
      const record = {
        ...(existing || {}),
        id: existing ? existing.id : createId("fact"),
        projectId: state.projectId,
        title: title,
        category: root.querySelector("#p95-fact-category").value,
        certainty: root.querySelector("#p95-fact-certainty").value,
        propertyName: root.querySelector("#p95-fact-prop").value.trim(),
        propertyValue: root.querySelector("#p95-fact-val").value.trim(),
        characterId: root.querySelector("#p95-fact-character").value,
        storyId: root.querySelector("#p95-fact-story").value,
        worldEntryId: root.querySelector("#p95-fact-world").value,
        eventId: root.querySelector("#p95-fact-event").value,
        detail: root.querySelector("#p95-fact-detail").value.trim(),
        scope: root.querySelector("#p95-fact-story").value ? "story" : "project",
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      const facts = existing
        ? (state.planning.continuityFacts || []).map(function (f) { return f.id === record.id ? record : f; })
        : [record].concat(state.planning.continuityFacts || []);
      const next = { ...state.planning, continuityFacts: facts };
      if (!persistPlanning(next)) { showPlanningError("p95-fact-error", state.storageError); return true; }
      state.planning = next;
      closeP95Dialog("p95-fact-dialog");
      renderSection();
      showStatus("Continuity fact saved.");
      return true;
    }

    if (id === "p95-issue-form") {
      const title = root.querySelector("#p95-issue-title").value.trim();
      if (!title) { showPlanningError("p95-issue-error", "Please enter an issue title."); return true; }
      const existing = state.editingIssueId
        ? (state.planning.continuityIssues || []).find(function (i) { return i.id === state.editingIssueId; })
        : null;
      const record = {
        ...(existing || {}),
        id: existing ? existing.id : createId("issue"),
        projectId: state.projectId,
        title: title,
        status: root.querySelector("#p95-issue-status").value,
        severity: root.querySelector("#p95-issue-severity").value,
        storyId: root.querySelector("#p95-issue-story").value,
        eventId: root.querySelector("#p95-issue-event").value,
        description: root.querySelector("#p95-issue-desc").value.trim(),
        resolutionNote: root.querySelector("#p95-issue-resolution").value.trim(),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };
      const issues = existing
        ? (state.planning.continuityIssues || []).map(function (i) { return i.id === record.id ? record : i; })
        : [record].concat(state.planning.continuityIssues || []);
      const next = { ...state.planning, continuityIssues: issues };
      if (!persistPlanning(next)) { showPlanningError("p95-issue-error", state.storageError); return true; }
      state.planning = next;
      closeP95Dialog("p95-issue-dialog");
      renderSection();
      showStatus("Continuity issue saved.");
      return true;
    }

    return false;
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
