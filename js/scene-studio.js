(function () {
  "use strict";

  const SCENES_KEY = "FictionTales.cinema-scenes.v1";
  const STORIES_KEY = "FictionTales.stories.v1";
  const CHARACTERS_KEY = "FictionTales.characters.v1";
  const PLACES_KEY = "FictionTales.places.v1";
  const BLOCK_TYPES = {
    narration: "Narration",
    dialogue: "Dialogue",
    thought: "Inner Thought",
    visual: "Visual Change",
    character: "Character Presentation"
  };
  const PRESENTATION_ACTIONS = {
    show: "Show",
    hide: "Hide",
    expression: "Change expression",
    position: "Change position"
  };

  let root = null;
  let state = null;

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function findByDataAttribute(attribute, value) {
    return Array.from(root.querySelectorAll("[" + attribute + "]")).find(function (element) {
      return element.getAttribute(attribute) === value;
    }) || null;
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function handleHashChange() {
    if (!state || !state.dirty || location.hash.startsWith("#project-scene-studio")) return;
    if (!window.confirm("Leave Scene Studio and discard unsaved changes?")) {
      location.hash = state.route || "#project-scene-studio";
      return;
    }
    state.dirty = false;
  }

  function createId(prefix) {
    const uuid = globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    return prefix + "-" + uuid;
  }

  function service() {
    return window.FictionTaleProjectLibrary;
  }

  function activeProject() {
    const library = service();
    if (!library) return null;
    return library.getProjects().find(function (project) {
      return project.id === library.getActiveProjectId();
    }) || null;
  }

  function scopedSceneKey(projectId) {
    return "FictionTales.projects." + projectId + ".cinema-scenes.v1";
  }

  function decodePart(value) {
    try {
      return decodeURIComponent(value || "");
    } catch (error) {
      return "";
    }
  }

  function parseRoute() {
    const parts = location.hash.split("/");
    return {
      storyId: parts[1] === "story" ? decodePart(parts[2]) : "",
      chapterId: parts[3] === "chapter" ? decodePart(parts[4]) : "",
      sceneId: parts[5] === "scene" ? decodePart(parts[6]) : ""
    };
  }

  function routeFor(storyId, chapterId, sceneId) {
    let route = "#project-scene-studio";
    if (storyId) route += "/story/" + encodeURIComponent(storyId);
    if (chapterId) route += "/chapter/" + encodeURIComponent(chapterId);
    if (sceneId) route += "/scene/" + encodeURIComponent(sceneId);
    return route;
  }

  function replaceRoute() {
    const hash = routeFor(
      state.story ? state.story.id : "",
      state.chapter ? state.chapter.id : "",
      state.sceneId
    );
    if (location.hash !== hash) {
      history.replaceState(null, "", location.pathname + location.search + hash);
    }
    state.route = hash;
  }

  function chaptersFor(story) {
    const seen = new Set();
    return (Array.isArray(story.chapterMeta) ? story.chapterMeta : []).flatMap(function (meta, index) {
      if (!meta || typeof meta !== "object" || typeof meta.chapterId !== "string" ||
          !meta.chapterId.trim() || seen.has(meta.chapterId)) return [];
      seen.add(meta.chapterId);
      return [{
        id: meta.chapterId,
        title: typeof meta.title === "string" && meta.title.trim()
          ? meta.title.trim()
          : "Chapter " + (index + 1)
      }];
    });
  }

  function validOrganization(value, projectId, storyId) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    if (value.version !== 3 || !Array.isArray(value.chapters)) return false;
    if (value.projectId && value.projectId !== projectId) return false;
    if (value.storyId && value.storyId !== storyId) return false;
    return true;
  }

  function organizationFor(data, projectId, storyId) {
    const stored = data[storyId];
    if (stored === undefined) {
      return {
        version: 3,
        projectId: projectId,
        storyId: storyId,
        chapters: []
      };
    }
    if (!validOrganization(stored, projectId, storyId)) {
      throw new Error("This story has scene data in an unsupported or mismatched format. It was left unchanged.");
    }
    return clone(stored);
  }

  function showEmpty(title, message, action) {
    root.innerHTML =
      '<div class="scene-studio-empty">' +
      '<p class="story-library-eyebrow">FictionCinema authoring</p>' +
      '<h1 id="scene-studio-title" tabindex="-1">Scene Studio</h1>' +
      '<section class="story-empty" role="status"><h2>' + escapeHtml(title) + '</h2>' +
      '<p>' + escapeHtml(message) + '</p>' + (action || "") + '</section></div>';
  }

  function getCurrentChapterRecord(create) {
    if (!state || !state.chapter || !state.organization) return null;
    let chapterRecord = state.organization.chapters.find(function (item) {
      return item && item.id === state.chapter.id;
    });
    if (!chapterRecord && create) {
      chapterRecord = {
        id: state.chapter.id,
        title: state.chapter.title,
        scenes: []
      };
      state.organization.chapters.push(chapterRecord);
    }
    return chapterRecord || null;
  }

  function orderedRecords(records) {
    return (Array.isArray(records) ? records : []).map(function (item, index) {
      return { item: item, index: index };
    }).sort(function (left, right) {
      const leftOrder = Number.isInteger(left.item && left.item.order) ? left.item.order : left.index + 1;
      const rightOrder = Number.isInteger(right.item && right.item.order) ? right.item.order : right.index + 1;
      return leftOrder - rightOrder || left.index - right.index;
    }).map(function (entry) {
      return entry.item;
    });
  }

  function scenesForCurrentChapter() {
    const record = getCurrentChapterRecord(false);
    return orderedRecords(record && record.scenes);
  }

  function currentScene() {
    return scenesForCurrentChapter().find(function (scene) {
      return scene && scene.id === state.sceneId;
    }) || null;
  }

  function orderedBlocks(scene) {
    return orderedRecords(scene && scene.blocks);
  }

  function currentBlock() {
    const scene = currentScene();
    return orderedBlocks(scene).find(function (block) {
      return block && block.id === state.blockId;
    }) || null;
  }

  function loadWorkspace(project, preferred) {
    const library = service();
    const storiesValue = library.readProject(project.id, STORIES_KEY, []);
    const stories = Array.isArray(storiesValue) ? storiesValue.filter(function (story) {
      return story && typeof story === "object" && typeof story.id === "string" && story.id;
    }) : [];
    if (!stories.length) {
      state = { projectId: project.id, route: location.hash, dirty: false };
      showEmpty(
        "Create a story before arranging scenes",
        "Scene timelines belong to a saved story chapter. Scene Studio will not create or alter prose or story drafts.",
        '<a class="button button-primary" href="#project-stories">Open Stories</a>'
      );
      return;
    }

    const story = stories.find(function (item) { return item.id === preferred.storyId; }) || stories[0];
    const chapters = chaptersFor(story);
    const chapter = chapters.find(function (item) { return item.id === preferred.chapterId; }) || chapters[0] || null;
    const rawData = library.readProject(project.id, SCENES_KEY, {});
    const storage = window.FictionTaleStorage;
    let readOnlyMessage = "";
    let data = rawData;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      readOnlyMessage = "The saved Scene Studio collection is not in the expected story-keyed format. Existing data was not changed.";
      data = {};
    }
    if (storage && storage.isCorrupted && storage.isCorrupted(scopedSceneKey(project.id))) {
      readOnlyMessage = "Scene storage is marked as corrupted. Restore it from a backup before editing.";
    }

    let organization = null;
    try {
      organization = organizationFor(data, project.id, story.id);
    } catch (error) {
      readOnlyMessage = error.message;
      organization = {
        version: 3,
        projectId: project.id,
        storyId: story.id,
        chapters: []
      };
    }

    const sceneRecord = chapter && organization.chapters.find(function (item) {
      return item && item.id === chapter.id;
    });
    const scenes = orderedRecords(sceneRecord && sceneRecord.scenes);
    const selectedScene = scenes.find(function (item) { return item && item.id === preferred.sceneId; }) ||
      scenes[0] || null;
    const charactersValue = library.readProject(project.id, CHARACTERS_KEY, []);
    const placesValue = library.readProject(project.id, PLACES_KEY, []);

    state = {
      projectId: project.id,
      project: project,
      stories: stories,
      story: story,
      chapters: chapters,
      chapter: chapter,
      characters: Array.isArray(charactersValue) ? charactersValue.filter(Boolean) : [],
      places: Array.isArray(placesValue) ? placesValue.filter(Boolean) : [],
      baseData: clone(data),
      organization: clone(organization),
      sceneId: selectedScene ? selectedScene.id : "",
      blockId: "",
      dirty: false,
      saving: false,
      saveErrorMessage: "",
      pendingData: null,
      readOnlyMessage: readOnlyMessage,
      route: location.hash
    };
    replaceRoute();
    renderStudio();
  }

  function characterReferences(scene) {
    const linkedIds = Array.isArray(state.story.characterIds)
      ? state.story.characterIds.filter(function (id) { return typeof id === "string" && id; })
      : [];
    const allowed = linkedIds.length
      ? state.characters.filter(function (character) { return linkedIds.includes(character.id); })
      : state.characters.slice();
    const referenced = new Set();
    orderedBlocks(scene).forEach(function (block) {
      if (typeof block.characterId === "string" && block.characterId) referenced.add(block.characterId);
    });
    const allowedIds = new Set(allowed.map(function (character) { return character.id; }));
    referenced.forEach(function (id) {
      if (allowedIds.has(id)) return;
      const existing = state.characters.find(function (character) { return character.id === id; });
      allowed.push(existing || { id: id, name: "Unavailable character · " + id, unavailable: true });
    });
    return allowed;
  }

  function characterOptions(scene, selectedId, allowEmpty) {
    const options = [];
    if (allowEmpty) options.push('<option value="">No character selected</option>');
    const references = characterReferences(scene);
    if (selectedId && !references.some(function (character) { return character.id === selectedId; })) {
      references.push({ id: selectedId, name: "Unavailable character · " + selectedId, unavailable: true });
    }
    references.forEach(function (character) {
      const id = typeof character.id === "string" ? character.id : "";
      if (!id) return;
      options.push('<option value="' + escapeHtml(id) + '"' +
        (id === selectedId ? " selected" : "") +
        (character.unavailable ? ' data-unavailable="true"' : "") + '>' +
        escapeHtml(character.name || "Unnamed character") +
        (character.unavailable ? " (reference unavailable)" : "") + '</option>');
    });
    return options.join("");
  }

  function placeOptions(selectedId) {
    const options = ['<option value="">No location</option>'];
    const places = state.places.filter(function (place) {
      return place && typeof place.id === "string" && place.id;
    });
    if (selectedId && !places.some(function (place) { return place.id === selectedId; })) {
      options.push('<option value="' + escapeHtml(selectedId) + '" selected>' +
        'Unavailable location · ' + escapeHtml(selectedId) + ' (reference preserved)</option>');
    }
    places.forEach(function (place) {
      options.push('<option value="' + escapeHtml(place.id) + '"' +
        (place.id === selectedId ? " selected" : "") + '>' +
        escapeHtml(place.name || "Unnamed location") + '</option>');
    });
    return options.join("");
  }

  function imageChoices() {
    const choices = new Map();
    state.places.forEach(function (place) {
      if (place && typeof place.image === "string" && place.image.length <= 2048) {
        choices.set(place.image, (place.name || "Location") + " image");
      }
    });
    state.characters.forEach(function (character) {
      if (!character) return;
      ["avatar", "cover", "portrait", "portraitSource", "profilePicture", "image"].forEach(function (key) {
        const source = character[key];
        if (typeof source === "string" && source.length <= 2048 && !choices.has(source)) {
          choices.set(source, (character.name || "Character") + " · " + key);
        }
      });
    });
    return Array.from(choices.entries());
  }

  function imageOptions(selectedSource, character) {
    const sources = [];
    if (character) {
      ["avatar", "cover", "portrait", "portraitSource", "profilePicture", "image"].forEach(function (key) {
        if (typeof character[key] === "string" && character[key].length <= 2048 && character[key]) {
          sources.push([character[key], (character.name || "Character") + " · " + key]);
        }
      });
    } else {
      sources.push.apply(sources, imageChoices());
    }
    const seen = new Set();
    const options = ['<option value="">Use the linked character or location image</option>'];
    sources.forEach(function (entry) {
      if (seen.has(entry[0])) return;
      seen.add(entry[0]);
      options.push('<option value="' + escapeHtml(entry[0]) + '"' +
        (entry[0] === selectedSource ? " selected" : "") + '>' +
        escapeHtml(entry[1]) + '</option>');
    });
    if (selectedSource && !seen.has(selectedSource)) {
      options.push('<option value="' + escapeHtml(selectedSource) + '" selected>' +
        'Current image reference (preserved)</option>');
    }
    return options.join("");
  }

  function sceneTitle(scene) {
    return typeof scene.title === "string" && scene.title.trim()
      ? scene.title.trim()
      : "Untitled scene";
  }

  function blockSummary(block) {
    if (typeof block.text === "string" && block.text.trim()) {
      return block.text.trim().replace(/\s+/g, " ").slice(0, 100);
    }
    if (block.type === "visual") {
      return block.locationId || block.backgroundSource || block.clearLocation || block.clearBackground
        ? "Location or background change"
        : "No visual change selected";
    }
    if (block.type === "character") {
      return [block.action && PRESENTATION_ACTIONS[block.action], block.expression, block.position]
        .filter(Boolean).join(" · ") || "Character presentation";
    }
    return block.id ? "Empty block" : "Unavailable block";
  }

  function renderSceneNavigation(scenes) {
    if (!scenes.length) {
      return '<p class="scene-studio-empty-note">No scenes in this chapter yet. Add one to begin.</p>';
    }
    return '<ol class="scene-studio-scene-list">' + scenes.map(function (scene, index) {
      const id = typeof scene.id === "string" ? scene.id : "";
      const selected = id && id === state.sceneId;
      return '<li class="scene-studio-scene-item' + (selected ? " is-selected" : "") + '">' +
        '<button type="button" class="scene-studio-scene-select" data-scene-select="' +
        escapeHtml(id) + '" aria-pressed="' + String(Boolean(selected)) + '">' +
        '<span class="scene-studio-index">' + String(index + 1).padStart(2, "0") + '</span>' +
        '<span class="scene-studio-scene-name">' + escapeHtml(sceneTitle(scene)) + '</span></button>' +
        '<div class="scene-studio-order-actions">' +
        '<button type="button" class="scene-studio-icon-button" data-scene-move="up" data-scene-id="' +
        escapeHtml(id) + '" aria-label="Move ' + escapeHtml(sceneTitle(scene)) + ' up"' +
        (index === 0 ? " disabled" : "") + '>↑</button>' +
        '<button type="button" class="scene-studio-icon-button" data-scene-move="down" data-scene-id="' +
        escapeHtml(id) + '" aria-label="Move ' + escapeHtml(sceneTitle(scene)) + ' down"' +
        (index === scenes.length - 1 ? " disabled" : "") + '>↓</button></div></li>';
    }).join("") + '</ol>';
  }

  function renderTimeline(scene) {
    if (!scene) {
      return '<div class="scene-studio-empty-note">Select a chapter, then create a scene to build its timeline.</div>';
    }
    const blocks = orderedBlocks(scene);
    const addButtons = Object.keys(BLOCK_TYPES).map(function (type) {
      return '<button class="button button-secondary" type="button" data-add-block="' + type + '">' +
        '+ ' + escapeHtml(BLOCK_TYPES[type]) + '</button>';
    }).join("");
    const list = blocks.length
      ? '<ol class="scene-studio-block-list">' + blocks.map(function (block, index) {
          const label = BLOCK_TYPES[block.type] || ("Unsupported block · " + String(block.type || "unknown"));
          const selected = block.id === state.blockId;
          return '<li class="scene-studio-block-item' + (selected ? " is-selected" : "") +
            (BLOCK_TYPES[block.type] ? "" : " is-unsupported") + '">' +
            '<button type="button" class="scene-studio-block-select" data-block-select="' +
            escapeHtml(block.id || "") + '" aria-pressed="' + String(Boolean(selected)) + '">' +
            '<span class="scene-studio-index">' + String(index + 1).padStart(2, "0") + '</span>' +
            '<span class="scene-studio-block-copy"><strong>' + escapeHtml(label) + '</strong>' +
            '<span class="scene-studio-block-summary" data-block-summary="' +
            escapeHtml(block.id || "") + '">' + escapeHtml(blockSummary(block)) + '</span></span></button>' +
            '<div class="scene-studio-order-actions">' +
            '<button type="button" class="scene-studio-icon-button" data-block-move="up" data-block-id="' +
            escapeHtml(block.id || "") + '" aria-label="Move ' + escapeHtml(label) + ' up"' +
            (index === 0 ? " disabled" : "") + '>↑</button>' +
            '<button type="button" class="scene-studio-icon-button" data-block-move="down" data-block-id="' +
            escapeHtml(block.id || "") + '" aria-label="Move ' + escapeHtml(label) + ' down"' +
            (index === blocks.length - 1 ? " disabled" : "") + '>↓</button></div></li>';
        }).join("") + '</ol>'
      : '<p class="scene-studio-empty-note">This scene has no timeline blocks yet.</p>';
    return '<div class="scene-studio-add-blocks" aria-label="Add a timeline block">' + addButtons + '</div>' + list;
  }

  function textField(label, field, value, options) {
    const config = options || {};
    const required = config.required ? " required" : "";
    const maxLength = Number.isInteger(config.maxLength) ? ' maxlength="' + config.maxLength + '"' : "";
    const description = config.description
      ? '<small>' + escapeHtml(config.description) + '</small>'
      : "";
    if (config.multiline) {
      return '<label class="scene-studio-field"><span>' + escapeHtml(label) + '</span>' +
        '<textarea data-' + config.scope + '-field="' + field + '"' + maxLength + required + '>' +
        escapeHtml(value || "") + '</textarea>' + description + '</label>';
    }
    return '<label class="scene-studio-field"><span>' + escapeHtml(label) + '</span>' +
      '<input type="text" data-' + config.scope + '-field="' + field + '" value="' +
      escapeHtml(value || "") + '"' + maxLength + required + '>' + description + '</label>';
  }

  function selectField(label, field, options, scope) {
    return '<label class="scene-studio-field"><span>' + escapeHtml(label) + '</span>' +
      '<select data-' + scope + '-field="' + field + '">' + options + '</select></label>';
  }

  function checkboxField(label, field, checked, scope) {
    return '<label class="scene-studio-checkbox"><input type="checkbox" data-' +
      scope + '-field="' + field + '"' + (checked ? " checked" : "") + '> ' +
      escapeHtml(label) + '</label>';
  }

  function imageSourceFields(label, source, field, scope, character) {
    const currentOptions = imageOptions(source || "", character);
    const picker = selectField("Choose an existing image", field, currentOptions, scope);
    return '<div class="scene-studio-image-fields"><span class="scene-studio-label">' +
      escapeHtml(label) + '</span>' + picker +
      textField("Or enter an image source", field, source, {
        scope: scope,
        description: "References are saved as image sources, not copied into manuscript text."
      }) + '</div>';
  }

  function blockProperties(scene, block) {
    if (!block) return '<p class="scene-studio-empty-note">Select a timeline block to edit its properties.</p>';
    if (!BLOCK_TYPES[block.type]) {
      return '<p class="scene-studio-warning" role="note">This block type is not supported by the current editor. Its original data is preserved; edit or remove it only if you intend to.</p>';
    }
    if (block.type === "narration") {
      return textField("Narration text", "text", block.text, {
        scope: "block",
        multiline: true,
        maxLength: 20000,
        description: "Plain text only. No manuscript formatting is applied."
      });
    }
    if (block.type === "dialogue") {
      const character = state.characters.find(function (item) { return item.id === block.characterId; }) || null;
      return selectField("Speaker character", "characterId",
        characterOptions(scene, block.characterId || "", true), "block") +
        textField("Dialogue text", "text", block.text, {
          scope: "block",
          multiline: true,
          maxLength: 20000
        }) +
        selectField("Portrait reference", "portraitSource",
          '<option value="">Use the character default portrait</option>' +
          '<option value="__default__"' + (block.portraitSource === "__default__" ? " selected" : "") +
          '>Reset to character default</option>' +
          imageOptions(block.portraitSource || "", character).replace(
            '<option value="">Use the linked character or location image</option>',
            ""
          ), "block") +
        selectField("Character position", "position",
          ["left", "center", "right"].map(function (position) {
            return '<option value="' + position + '"' +
              ((block.position || "center") === position ? " selected" : "") + '>' +
              position.charAt(0).toUpperCase() + position.slice(1) + '</option>';
          }).join(""), "block") +
        textField("Expression reference", "expression", block.expression, {
          scope: "block",
          maxLength: 40,
          description: "Optional label only; no animation is implied."
        });
    }
    if (block.type === "thought") {
      return selectField("Associated character", "characterId",
        characterOptions(scene, block.characterId || "", true), "block") +
        textField("Thought text", "text", block.text, {
          scope: "block",
          multiline: true,
          maxLength: 20000
        });
    }
    if (block.type === "visual") {
      return selectField("Location", "locationId", placeOptions(block.locationId || ""), "block") +
        checkboxField("Clear the current location", "clearLocation", block.clearLocation === true, "block") +
        imageSourceFields("Background image", block.backgroundSource || "", "backgroundSource", "block") +
        checkboxField("Clear the current background", "clearBackground", block.clearBackground === true, "block") +
        selectField("Related character (optional)", "characterId",
          characterOptions(scene, block.characterId || "", true), "block");
    }
    const character = state.characters.find(function (item) { return item.id === block.characterId; }) || null;
    return selectField("Character", "characterId",
      characterOptions(scene, block.characterId || "", true), "block") +
      selectField("Presentation action", "action",
        Object.keys(PRESENTATION_ACTIONS).map(function (action) {
          return '<option value="' + action + '"' +
            ((block.action || "show") === action ? " selected" : "") + '>' +
            escapeHtml(PRESENTATION_ACTIONS[action]) + '</option>';
        }).join(""), "block") +
      selectField("Position", "position",
        ["left", "center", "right"].map(function (position) {
          return '<option value="' + position + '"' +
            ((block.position || "center") === position ? " selected" : "") + '>' +
            position.charAt(0).toUpperCase() + position.slice(1) + '</option>';
        }).join(""), "block") +
      textField("Expression reference", "expression", block.expression, {
        scope: "block",
        maxLength: 40,
        description: "A label for the chosen presentation; no animation is implied."
      }) +
      selectField("Portrait reference", "portraitSource",
        '<option value="">Use the character default portrait</option>' +
        '<option value="__default__"' + (block.portraitSource === "__default__" ? " selected" : "") +
        '>Reset to character default</option>' +
        imageOptions(block.portraitSource || "", character).replace(
          '<option value="">Use the linked character or location image</option>',
          ""
        ), "block");
  }

  function imageSourceIsSafe(source) {
    if (typeof source !== "string" || !source.trim()) return false;
    const value = source.trim();
    if (/^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml);base64,/i.test(value)) return true;
    try {
      const parsed = new URL(value, location.href);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch (error) {
      return false;
    }
  }

  function safeTextNode(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = value || "";
    return element;
  }

  function setImage(image, source, fallback) {
    if (!imageSourceIsSafe(source)) {
      image.hidden = true;
      fallback.hidden = false;
      return;
    }
    image.hidden = false;
    fallback.hidden = true;
    image.onerror = function () {
      image.hidden = true;
      fallback.hidden = false;
    };
    image.src = source;
  }

  function locationById(id) {
    return state.places.find(function (place) { return place && place.id === id; }) || null;
  }

  function characterById(id) {
    return state.characters.find(function (character) { return character && character.id === id; }) || null;
  }

  function defaultPortrait(character) {
    if (!character) return "";
    return [character.avatar, character.cover, character.portrait, character.portraitSource,
      character.profilePicture, character.image].find(function (source) {
        return typeof source === "string" && source;
      }) || "";
  }

  function renderPreview() {
    const preview = root.querySelector("[data-scene-preview]");
    if (!preview) return;
    const scene = currentScene();
    preview.replaceChildren();
    if (!scene) {
      preview.append(safeTextNode("p", "scene-studio-empty-note", "Select or create a scene to preview it."));
      return;
    }

    const heading = document.createElement("header");
    heading.className = "scene-studio-preview-heading";
    heading.append(safeTextNode("p", "scene-studio-preview-kicker",
      state.chapter ? state.chapter.title : "Scene"));
    heading.append(safeTextNode("h3", "", sceneTitle(scene)));
    if (scene.description) {
      heading.append(safeTextNode("p", "scene-studio-preview-description", scene.description));
    }
    const location = locationById(scene.locationId);
    if (scene.locationId) {
      heading.append(safeTextNode("p", "scene-studio-preview-location",
        location ? location.name || "Unnamed location" : "Unavailable location reference · " + scene.locationId));
    }
    preview.append(heading);

    const backgroundSource = scene.backgroundSource || (location && location.image) || "";
    if (backgroundSource) {
      const backdrop = document.createElement("figure");
      backdrop.className = "scene-studio-preview-background";
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      const fallback = safeTextNode("figcaption", "scene-studio-image-fallback", "Background image unavailable; the saved reference is preserved.");
      fallback.hidden = true;
      backdrop.append(image, fallback);
      setImage(image, backgroundSource, fallback);
      preview.append(backdrop);
    }

    const blocks = orderedBlocks(scene);
    if (!blocks.length) {
      preview.append(safeTextNode("p", "scene-studio-empty-note", "Add a readable block to preview this scene."));
      return;
    }
    blocks.forEach(function (block) {
      const item = document.createElement("article");
      item.className = "scene-studio-preview-block scene-studio-preview-" +
        (BLOCK_TYPES[block.type] ? block.type : "unsupported");
      if (block.type === "narration") {
        item.append(safeTextNode("p", "", block.text || "Add narration text to preview it."));
      } else if (block.type === "dialogue") {
        const character = characterById(block.characterId);
        const speaker = character ? character.name : block.characterId
          ? "Unavailable character · " + block.characterId
          : "Unspecified character";
        const line = document.createElement("blockquote");
        line.append(safeTextNode("strong", "scene-studio-preview-speaker", speaker));
        line.append(safeTextNode("p", "", block.text || "Add dialogue text to preview it."));
        const source = block.portraitSource && block.portraitSource !== "__default__"
          ? block.portraitSource
          : defaultPortrait(character);
        const fallback = safeTextNode("span", "scene-studio-preview-avatar", speaker.slice(0, 1));
        const image = document.createElement("img");
        image.alt = "";
        image.loading = "lazy";
        setImage(image, source, fallback);
        item.append(fallback, image, line);
      } else if (block.type === "thought") {
        const character = characterById(block.characterId);
        item.append(safeTextNode("p", "scene-studio-preview-speaker",
          (character && character.name) || (block.characterId
            ? "Unavailable character · " + block.characterId
            : "Unspecified character") + " · Inner thought"));
        item.append(safeTextNode("p", "", block.text || "Add thought text to preview it."));
      } else if (block.type === "visual") {
        item.append(safeTextNode("strong", "", "Visual change"));
        if (block.characterId) {
          const character = characterById(block.characterId);
          item.append(safeTextNode("p", "",
            character ? character.name : "Unavailable character reference · " + block.characterId));
        }
        if (block.clearLocation) {
          item.append(safeTextNode("p", "", "Location cleared"));
        } else if (block.locationId) {
          const visualLocation = locationById(block.locationId);
          item.append(safeTextNode("p", "", visualLocation
            ? "Location · " + (visualLocation.name || "Unnamed location")
            : "Unavailable location reference · " + block.locationId));
        }
        if (block.clearBackground) {
          item.append(safeTextNode("p", "", "Background cleared"));
        } else if (block.backgroundSource) {
          const image = document.createElement("img");
          image.alt = "Visual change background";
          image.loading = "lazy";
          const fallback = safeTextNode("p", "scene-studio-image-fallback", "Background image unavailable; reference preserved.");
          fallback.hidden = true;
          item.append(image, fallback);
          setImage(image, block.backgroundSource, fallback);
        }
      } else if (block.type === "character") {
        const character = characterById(block.characterId);
        const name = character ? character.name : block.characterId
          ? "Unavailable character · " + block.characterId
          : "Unspecified character";
        const action = PRESENTATION_ACTIONS[block.action] || "Presentation update";
        item.append(safeTextNode("strong", "", "Character presentation"));
        item.append(safeTextNode("p", "", [name, action, block.position, block.expression]
          .filter(Boolean).join(" · ")));
        const source = block.portraitSource && block.portraitSource !== "__default__"
          ? block.portraitSource
          : defaultPortrait(character);
        if (source) {
          const fallback = safeTextNode("span", "scene-studio-preview-avatar", name.slice(0, 1));
          const image = document.createElement("img");
          image.alt = "";
          image.loading = "lazy";
          setImage(image, source, fallback);
          item.append(fallback, image);
        }
      } else {
        item.append(safeTextNode("strong", "", "Unsupported block preserved"));
        item.append(safeTextNode("p", "", String(block.type || "Unknown block type")));
      }
      preview.append(item);
    });
  }

  function updateSceneStatus() {
    const status = root && root.querySelector("[data-scene-save-status]");
    if (!status) return;
    if (state.saving) status.textContent = "Saving scene changes…";
    else if (state.saveErrorMessage) status.textContent = state.saveErrorMessage;
    else if (state.dirty) status.textContent = "Unsaved scene changes";
    else status.textContent = "Scene changes saved";
    const saveButton = root.querySelector("[data-scene-save]");
    if (saveButton) saveButton.disabled = !state.dirty || state.saving || Boolean(state.readOnlyMessage);
  }

  function renderStudio() {
    if (!state || !state.story) return;
    const scene = currentScene();
    const scenes = scenesForCurrentChapter();
    const blocks = scene ? orderedBlocks(scene) : [];
    if (scene && !blocks.some(function (block) { return block.id === state.blockId; })) {
      state.blockId = blocks.length && BLOCK_TYPES[blocks[0].type] ? blocks[0].id : "";
    }
    const selectedBlock = currentBlock();
    const editable = !state.readOnlyMessage && Boolean(state.chapter);
    const currentTitle = scene ? sceneTitle(scene) : "No scene selected";
    const sceneRoute = state.story && state.chapter
      ? "#project-stories/" + encodeURIComponent(state.story.id) + "/writing/" +
        encodeURIComponent(state.chapter.id)
      : "#project-stories";
    const storyOptions = state.stories.map(function (story) {
      return '<option value="' + escapeHtml(story.id) + '"' +
        (story.id === state.story.id ? " selected" : "") + '>' +
        escapeHtml(story.title || "Untitled story") + '</option>';
    }).join("");
    const chapterOptions = state.chapters.map(function (chapter) {
      return '<option value="' + escapeHtml(chapter.id) + '"' +
        (state.chapter && chapter.id === state.chapter.id ? " selected" : "") + '>' +
        escapeHtml(chapter.title) + '</option>';
    }).join("");
    const sceneSetup = scene
      ? '<div class="scene-studio-fields">' +
        textField("Scene title", "title", scene.title, {
          scope: "scene",
          required: true,
          maxLength: 100
        }) +
        textField("Short description", "description", scene.description, {
          scope: "scene",
          multiline: true,
          maxLength: 500
        }) +
        selectField("Linked location", "locationId", placeOptions(scene.locationId || ""), "scene") +
        imageSourceFields("Background image", scene.backgroundSource || "", "backgroundSource", "scene") +
        '<p class="scene-studio-help">Character references are selected in the relevant timeline blocks. They remain links to existing project characters.</p>' +
        '</div>'
      : '<p class="scene-studio-empty-note">Create a scene to edit its setup.</p>';
    const chapterContent = !state.chapter
      ? '<p class="scene-studio-warning" role="note">This story has no chapters with stable chapter IDs. Create or repair chapter IDs in Chapter Management before associating scenes.</p>'
      : state.readOnlyMessage
        ? '<p class="scene-studio-warning" role="alert">' + escapeHtml(state.readOnlyMessage) + '</p>'
        : "";

    root.innerHTML =
      '<header class="scene-studio-header">' +
      '<div><p class="story-library-eyebrow">FictionCinema authoring</p>' +
      '<h1 id="scene-studio-title" tabindex="-1">Scene Studio</h1>' +
      '<p>Compose structured scenes independently from manuscript prose.</p></div>' +
      '<div class="scene-studio-header-actions">' +
      '<a class="button button-secondary" href="#fictioncinema/story/' +
      encodeURIComponent(state.story.id) + '">Open FictionCinema</a>' +
      '<a class="button button-secondary" href="' + sceneRoute + '">Open prose chapter</a>' +
      '<button class="button button-primary" type="button" data-scene-save' +
      (!editable || !state.dirty || state.saving ? " disabled" : "") + '>Save scene changes</button>' +
      '</div></header>' +
      '<div class="scene-studio-context">' +
      '<label><span>Story</span><select data-story-select>' + storyOptions + '</select></label>' +
      '<label><span>Chapter</span><select data-chapter-select"' +
      (state.chapters.length ? "" : " disabled") + '>' + chapterOptions + '</select></label>' +
      '<p class="scene-studio-status" data-scene-save-status role="status" aria-live="polite"></p></div>' +
      chapterContent +
      '<div class="scene-studio-layout">' +
      '<nav class="scene-studio-scenes panel" aria-label="Scenes in this chapter">' +
      '<div class="scene-studio-panel-heading"><div><p class="story-library-eyebrow">Scene navigation</p>' +
      '<h2>Scenes</h2></div><button class="button button-secondary" type="button" data-scene-create' +
      (!editable ? " disabled" : "") + '>Add scene</button></div>' +
      renderSceneNavigation(scenes) +
      (scenes.length && scene
        ? '<button class="button button-danger scene-studio-delete-scene" type="button" data-scene-delete' +
          (!editable ? " disabled" : "") + '>Delete selected scene</button>'
        : "") +
      '</nav>' +
      '<main class="scene-studio-timeline panel" aria-label="Scene timeline">' +
      '<div class="scene-studio-panel-heading"><div><p class="story-library-eyebrow">Ordered timeline</p>' +
      '<h2>' + escapeHtml(currentTitle) + '</h2></div>' +
      '<span class="scene-studio-block-count">' + blocks.length + ' block' + (blocks.length === 1 ? "" : "s") + '</span></div>' +
      renderTimeline(scene) +
      '</main>' +
      '<aside class="scene-studio-inspector">' +
      '<section class="panel scene-studio-section" aria-labelledby="scene-studio-setup-title">' +
      '<div class="scene-studio-panel-heading"><div><p class="story-library-eyebrow">Scene setup</p>' +
      '<h2 id="scene-studio-setup-title">Details</h2></div></div>' + sceneSetup + '</section>' +
      '<section class="panel scene-studio-section" aria-labelledby="scene-studio-block-properties-title">' +
      '<div class="scene-studio-panel-heading"><div><p class="story-library-eyebrow">Selected block</p>' +
      '<h2 id="scene-studio-block-properties-title">' +
      escapeHtml(selectedBlock ? BLOCK_TYPES[selectedBlock.type] || "Unsupported block" : "Properties") +
      '</h2></div>' +
      (selectedBlock
        ? '<div class="scene-studio-order-actions">' +
          '<button class="scene-studio-icon-button" type="button" data-block-duplicate="' +
          escapeHtml(selectedBlock.id || "") + '" aria-label="Duplicate selected block"' +
          (!editable ? " disabled" : "") + '>Duplicate</button>' +
          '<button class="scene-studio-icon-button" type="button" data-block-delete="' +
          escapeHtml(selectedBlock.id || "") + '" aria-label="Delete selected block"' +
          (!editable ? " disabled" : "") + '>Delete</button></div>'
        : "") + '</div>' +
      '<div class="scene-studio-fields" data-block-properties>' +
      blockProperties(scene, selectedBlock) + '</div></section>' +
      '<section class="panel scene-studio-section" aria-labelledby="scene-studio-preview-title">' +
      '<div class="scene-studio-panel-heading"><div><p class="story-library-eyebrow">Live scene preview</p>' +
      '<h2 id="scene-studio-preview-title">Reading order</h2></div></div>' +
      '<div class="scene-studio-preview" data-scene-preview aria-label="Scene content preview"></div>' +
      '</section></aside></div>';
    if (!editable) {
      root.querySelectorAll("input, textarea, select, [data-add-block], [data-scene-move], [data-block-move], [data-block-duplicate], [data-block-delete]")
        .forEach(function (control) {
          control.disabled = true;
        });
    }
    updateSceneStatus();
    renderPreview();
  }

  function markDirty() {
    state.dirty = true;
    state.saveErrorMessage = "";
    updateSceneStatus();
  }

  function renumber(records) {
    records.forEach(function (record, index) {
      record.order = index + 1;
    });
  }

  function switchContext(storyId, chapterId) {
    if (state.dirty && !window.confirm("Discard your unsaved Scene Studio changes and switch context?")) {
      return false;
    }
    state.dirty = false;
    const story = state.stories.find(function (item) { return item.id === storyId; }) || state.stories[0];
    const chapters = chaptersFor(story);
    const chapter = chapters.find(function (item) { return item.id === chapterId; }) || chapters[0] || null;
    replaceRoute();
    loadWorkspace(state.project, {
      storyId: story ? story.id : "",
      chapterId: chapter ? chapter.id : "",
      sceneId: ""
    });
    return true;
  }

  function addScene() {
    if (!state.chapter || state.readOnlyMessage) return;
    const chapterRecord = getCurrentChapterRecord(true);
    if (!Array.isArray(chapterRecord.scenes)) chapterRecord.scenes = [];
    const scenes = orderedRecords(chapterRecord.scenes);
    scenes.push({
      id: createId("scene"),
      title: "New scene",
      order: scenes.length + 1,
      locationId: "",
      backgroundSource: "",
      description: "",
      blocks: []
    });
    chapterRecord.scenes = scenes;
    state.sceneId = scenes[scenes.length - 1].id;
    state.blockId = "";
    renumber(scenes);
    markDirty();
    replaceRoute();
    renderStudio();
  }

  function moveScene(sceneId, direction) {
    const chapterRecord = getCurrentChapterRecord(false);
    if (!chapterRecord || !Array.isArray(chapterRecord.scenes)) return;
    const scenes = orderedRecords(chapterRecord.scenes);
    const index = scenes.findIndex(function (scene) { return scene.id === sceneId; });
    const target = direction === "up" ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= scenes.length) return;
    [scenes[index], scenes[target]] = [scenes[target], scenes[index]];
    renumber(scenes);
    chapterRecord.scenes = scenes;
    markDirty();
    renderStudio();
  }

  function deleteScene() {
    const scene = currentScene();
    const chapterRecord = getCurrentChapterRecord(false);
    if (!scene || !chapterRecord || !Array.isArray(chapterRecord.scenes)) return;
    if (!window.confirm('Delete "' + sceneTitle(scene) + '" and its timeline blocks?')) return;
    const scenes = orderedRecords(chapterRecord.scenes).filter(function (item) {
      return item.id !== scene.id;
    });
    renumber(scenes);
    chapterRecord.scenes = scenes;
    state.sceneId = scenes.length ? scenes[0].id : "";
    state.blockId = "";
    markDirty();
    replaceRoute();
    renderStudio();
  }

  function addBlock(type) {
    const scene = currentScene();
    if (!scene || !BLOCK_TYPES[type] || state.readOnlyMessage) return;
    const blocks = orderedBlocks(scene);
    const block = {
      id: createId("block"),
      type: type,
      order: blocks.length + 1,
      text: "",
      characterId: "",
      action: "show",
      expression: "",
      portraitSource: "",
      position: "center",
      locationId: "",
      backgroundSource: "",
      clearLocation: false,
      clearBackground: false
    };
    blocks.push(block);
    scene.blocks = blocks;
    state.blockId = block.id;
    renumber(blocks);
    markDirty();
    renderStudio();
    findByDataAttribute("data-block-select", block.id)?.focus();
  }

  function moveBlock(blockId, direction) {
    const scene = currentScene();
    if (!scene) return;
    const blocks = orderedBlocks(scene);
    const index = blocks.findIndex(function (block) { return block.id === blockId; });
    const target = direction === "up" ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= blocks.length) return;
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    renumber(blocks);
    scene.blocks = blocks;
    markDirty();
    renderStudio();
  }

  function duplicateBlock(blockId) {
    const scene = currentScene();
    if (!scene) return;
    const blocks = orderedBlocks(scene);
    const index = blocks.findIndex(function (block) { return block.id === blockId; });
    if (index < 0) return;
    const copy = clone(blocks[index]);
    copy.id = createId("block");
    blocks.splice(index + 1, 0, copy);
    renumber(blocks);
    scene.blocks = blocks;
    state.blockId = copy.id;
    markDirty();
    renderStudio();
  }

  function deleteBlock(blockId) {
    const scene = currentScene();
    if (!scene) return;
    const blocks = orderedBlocks(scene);
    const index = blocks.findIndex(function (block) { return block.id === blockId; });
    if (index < 0) return;
    const label = BLOCK_TYPES[blocks[index].type] || "Unsupported block";
    if (!window.confirm("Delete this " + label.toLowerCase() + " block?")) return;
    blocks.splice(index, 1);
    renumber(blocks);
    scene.blocks = blocks;
    state.blockId = blocks[index] && BLOCK_TYPES[blocks[index].type]
      ? blocks[index].id
      : blocks[index - 1] && BLOCK_TYPES[blocks[index - 1].type]
        ? blocks[index - 1].id
        : "";
    markDirty();
    renderStudio();
  }

  function setFieldValue(field) {
    return field.type === "checkbox" ? field.checked : field.value;
  }

  function updateField(target) {
    const scene = currentScene();
    if (!scene || state.readOnlyMessage) return false;
    if (target.dataset.sceneField) {
      const key = target.dataset.sceneField;
      scene[key] = setFieldValue(target);
      return true;
    }
    if (target.dataset.blockField) {
      const block = currentBlock();
      if (!block) return false;
      const key = target.dataset.blockField;
      block[key] = setFieldValue(target);
      return true;
    }
    return false;
  }

  function updateTimelineSummary() {
    const block = currentBlock();
    if (!block) return;
    const summary = findByDataAttribute("data-block-summary", block.id);
    if (summary) summary.textContent = blockSummary(block);
    const heading = root.querySelector(".scene-studio-timeline .scene-studio-panel-heading h2");
    if (heading) heading.textContent = sceneTitle(currentScene());
  }

  async function saveChanges() {
    if (!state || !state.dirty || state.saving || state.readOnlyMessage) return;
    const scene = currentScene();
    if (scene && (!scene.title || !scene.title.trim())) {
      root.querySelector('[data-scene-field="title"]')?.focus();
      root.querySelector("[data-scene-save-status]").textContent = "Add a scene title before saving.";
      return;
    }
    const storage = window.FictionTaleStorage;
    const library = service();
    if (!storage || !library || typeof storage.flush !== "function" || typeof storage.verify !== "function") {
      root.querySelector("[data-scene-save-status]").textContent =
        "The storage verification service is unavailable. Changes remain unsaved in this view.";
      return;
    }

    const currentData = library.readProject(state.projectId, SCENES_KEY, {});
    const matchesBaseData = JSON.stringify(currentData) === JSON.stringify(state.baseData);
    const matchesPendingData = state.pendingData &&
      JSON.stringify(currentData) === JSON.stringify(state.pendingData);
    if (!matchesBaseData && !matchesPendingData) {
      root.querySelector("[data-scene-save-status]").textContent =
        "Scene data changed elsewhere. Your edits are still here; reload before saving to avoid overwriting newer changes.";
      return;
    }

    const chapterRecord = getCurrentChapterRecord(false);
    if (chapterRecord) {
      chapterRecord.title = state.chapter.title;
      chapterRecord.id = state.chapter.id;
      chapterRecord.scenes = orderedRecords(chapterRecord.scenes);
      renumber(chapterRecord.scenes);
    }
    state.organization.version = 3;
    state.organization.projectId = state.projectId;
    state.organization.storyId = state.story.id;
    state.organization.chapters = state.organization.chapters.map(function (chapter) {
      if (!chapter || !Array.isArray(chapter.scenes)) return chapter;
      chapter.scenes = orderedRecords(chapter.scenes);
      renumber(chapter.scenes);
      chapter.scenes.forEach(function (savedScene) {
        if (!Array.isArray(savedScene.blocks)) return;
        savedScene.blocks = orderedBlocks(savedScene);
        renumber(savedScene.blocks);
      });
      return chapter;
    });
    const nextData = Object.assign({}, state.baseData, {
      [state.story.id]: state.organization
    });
    const storageKey = scopedSceneKey(state.projectId);
    state.saving = true;
    updateSceneStatus();
    try {
      if (!library.writeProject(state.projectId, SCENES_KEY, nextData)) {
        state.saveErrorMessage =
          "Scene changes could not be saved. Your edits remain in this view; check browser storage and retry.";
        state.saving = false;
        updateSceneStatus();
        return;
      }
      state.pendingData = clone(nextData);
      await storage.flush();
      if (!await storage.verify(storageKey, nextData)) {
        state.saveErrorMessage =
          "Scene changes could not be verified in browser storage. Your edits remain in this view; retry before leaving.";
        state.saving = false;
        updateSceneStatus();
        return;
      }
      state.baseData = clone(nextData);
      state.organization = clone(nextData[state.story.id]);
      state.dirty = false;
      state.saving = false;
      state.saveErrorMessage = "";
      state.pendingData = null;
      const projectUpdated = library.touchProjectUpdated
        ? library.touchProjectUpdated(state.projectId)
        : true;
      renderStudio();
      root.querySelector("[data-scene-save-status]").textContent = projectUpdated
        ? "Scene changes saved and verified."
        : "Scene changes saved and verified; project activity could not be updated.";
    } catch (error) {
      console.error("Could not verify Scene Studio changes.", error);
      state.saving = false;
      state.saveErrorMessage =
        "Scene changes could not be verified. Your edits remain in this view; " +
        (error instanceof Error ? error.message : "check browser storage and retry.");
      updateSceneStatus();
    }
  }

  function discardChanges() {
    if (!state || !state.dirty) return true;
    if (!window.confirm("Discard your unsaved Scene Studio changes?")) return false;
    state.dirty = false;
    return true;
  }

  function handleRootClick(event) {
    const target = event.target.closest("button");
    if (!target || !root.contains(target)) return;
    if (target.matches("[data-scene-save]")) {
      saveChanges();
      return;
    }
    if (target.matches("[data-scene-create]")) {
      addScene();
      return;
    }
    if (target.matches("[data-scene-delete]")) {
      deleteScene();
      return;
    }
    if (target.matches("[data-scene-select]")) {
      state.sceneId = target.dataset.sceneSelect;
      const scene = currentScene();
      const blocks = scene ? orderedBlocks(scene) : [];
      state.blockId = blocks.find(function (block) { return BLOCK_TYPES[block.type]; })?.id || "";
      replaceRoute();
      renderStudio();
      return;
    }
    if (target.matches("[data-scene-move]")) {
      moveScene(target.dataset.sceneId, target.dataset.sceneMove);
      return;
    }
    if (target.matches("[data-add-block]")) {
      addBlock(target.dataset.addBlock);
      return;
    }
    if (target.matches("[data-block-select]")) {
      state.blockId = target.dataset.blockSelect;
      renderStudio();
      findByDataAttribute("data-block-select", state.blockId)?.focus();
      return;
    }
    if (target.matches("[data-block-move]")) {
      moveBlock(target.dataset.blockId, target.dataset.blockMove);
      return;
    }
    if (target.matches("[data-block-duplicate]")) {
      duplicateBlock(target.dataset.blockDuplicate);
      return;
    }
    if (target.matches("[data-block-delete]")) deleteBlock(target.dataset.blockDelete);
  }

  function handleRootInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement)) return;
    if (!updateField(target)) return;
    markDirty();
    updateTimelineSummary();
    renderPreview();
  }

  function handleRootChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement || target instanceof HTMLInputElement)) return;
    if (target.matches("[data-story-select]")) {
      if (target.value !== state.story.id) {
        const nextStory = state.stories.find(function (item) { return item.id === target.value; });
        const firstChapter = nextStory && chaptersFor(nextStory)[0];
        if (switchContext(target.value, firstChapter ? firstChapter.id : "")) return;
        target.value = state.story.id;
      }
      return;
    }
    if (target.matches("[data-chapter-select]")) {
      if (target.value !== (state.chapter ? state.chapter.id : "")) {
        if (switchContext(state.story.id, target.value)) return;
        target.value = state.chapter ? state.chapter.id : "";
      }
      return;
    }
    if (target.dataset.sceneField || target.dataset.blockField) {
      if (target.type === "checkbox" && !target.dataset.sceneField && !target.dataset.blockField) return;
      if (!updateField(target)) return;
      markDirty();
      renderStudio();
    }
  }

  function contextKey(route) {
    return [route.projectId || "", route.storyId || "", route.chapterId || ""].join("|");
  }

  function routeContext() {
    const route = parseRoute();
    return {
      projectId: service() ? service().getActiveProjectId() : "",
      storyId: route.storyId,
      chapterId: route.chapterId
    };
  }

  function handleSceneStudioRender(event) {
    if (!root) return;
    const route = parseRoute();
    const projectId = event.detail && event.detail.projectId || "";
    const nextContext = {
      projectId: projectId,
      storyId: route.storyId,
      chapterId: route.chapterId
    };
    if (state && state.dirty && state.projectId &&
        contextKey({ projectId: state.projectId, storyId: state.story && state.story.id,
          chapterId: state.chapter && state.chapter.id }) !== contextKey(nextContext)) {
      if (!window.confirm("Discard your unsaved Scene Studio changes and leave this story or chapter?")) {
        location.hash = state.route || "#project-scene-studio";
        return;
      }
      state.dirty = false;
    }
    const project = activeProject();
    if (!project || !projectId) {
      state = { projectId: "", route: location.hash, dirty: false };
      showEmpty(
        "Open a project to use Scene Studio",
        "Scene data is stored separately within each project.",
        '<a class="button button-primary" href="#projects">Open Project Library</a>'
      );
      return;
    }
    loadWorkspace(project, route);
  }

  function guardNavigation(event) {
    if (!state || !state.dirty) return;
    const anchor = event.target.closest && event.target.closest("a[href]");
    if (!anchor) return;
    const target = anchor.getAttribute("href");
    if (target && target.startsWith("#project-scene-studio")) return;
    if (!window.confirm("Leave Scene Studio and discard unsaved changes?")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    state.dirty = false;
  }

  function guardProjectChange(event) {
    if (!state || !state.dirty || !event.target.matches("#workspace-project-select")) return;
    if (!window.confirm("Switch projects and discard unsaved Scene Studio changes?")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.target.value = service().getActiveProjectId();
      return;
    }
    state.dirty = false;
  }

  function guardBrowserExit(event) {
    if (!state || !state.dirty) return;
    event.preventDefault();
    event.returnValue = "";
  }

  document.addEventListener("fictiontale-scene-studio-render", handleSceneStudioRender);
  document.addEventListener("click", guardNavigation, true);
  document.addEventListener("change", guardProjectChange, true);
  window.addEventListener("beforeunload", guardBrowserExit);
  window.addEventListener("hashchange", handleHashChange);

  root = document.querySelector("#scene-studio-workspace");
  if (root) {
    root.addEventListener("click", handleRootClick);
    root.addEventListener("input", handleRootInput);
    root.addEventListener("change", handleRootChange);
  }
})();
