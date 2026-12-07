(function () {
  "use strict";

  const STORIES_KEY = "FictionTales.stories.v1";
  const SCENES_KEY = "FictionTales.cinema-scenes.v1";
  const CHARACTERS_KEY = "FictionTales.characters.v1";
  const PLACES_KEY = "FictionTales.places.v1";
  const CINEMA_LIBRARY_KEY = "FictionTales.cinema-library.v1";
  const PROGRESS_KEY = "FictionTales.cinema-progress.v1";
  const READER_SETTINGS_KEY = "FictionTales.cinema-settings.v1";
  const DEFAULT_READER_SETTINGS = {
    font: "default",
    lineSpacing: "1.7",
    narrationSize: "normal",
    dialogueSize: "normal",
    dialogueOpacity: "92",
    contentWidth: "comfortable",
    minimumDuration: 5000
  };
  const BLOCK_LABELS = {
    narration: "Narration",
    dialogue: "Dialogue",
    thought: "Inner Thought",
    visual: "Visual Change",
    character: "Character Presentation"
  };
  const PRESENTATION_ACTIONS = {
    show: "appears",
    hide: "leaves",
    expression: "changes expression",
    position: "changes position"
  };

  let root = null;
  let state = null;
  let advanceTimer = 0;
  let libraryQuery = "";

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function library() {
    return window.FictionTaleProjectLibrary;
  }

  function activeProject() {
    const service = library();
    if (!service) return null;
    return service.getProjects().find(function (project) {
      return project.id === service.getActiveProjectId();
    }) || null;
  }

  function scopedKey(projectId) {
    return "FictionTales.projects." + projectId + ".cinema-progress.v1";
  }

  function readCinemaLibrary(project) {
    const storage = window.FictionTaleStorage;
    const storageKey = "FictionTales.projects." + project.id + ".cinema-library.v1";
    if (storage) {
      if (typeof storage.hasUnavailableIndexedData === "function" &&
          storage.hasUnavailableIndexedData()) {
        return { settings: null, error: "FictionCinema data could not be read from browser storage. Restore browser storage or a project backup, then retry." };
      }
      if (typeof storage.isCorrupted === "function" && storage.isCorrupted(storageKey)) {
        return { settings: null, error: "FictionCinema publishing data is corrupted. Restore or clear the corrupted storage entry before retrying." };
      }
    }
    const raw = library().readProject(project.id, CINEMA_LIBRARY_KEY, {});
    if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
        (raw.publishedStoryIds !== undefined && !Array.isArray(raw.publishedStoryIds))) {
      return { settings: null, error: "FictionCinema publishing data is unavailable or invalid; existing data was not changed." };
    }
    return {
      settings: Object.assign({}, raw, {
        publishedStoryIds: [...new Set((raw.publishedStoryIds || [])
          .filter(function (id) { return typeof id === "string" && id.trim(); })
          .map(function (id) { return id.trim(); }))]
      }),
      error: ""
    };
  }

  function storyHasReadableScenes(story, collection) {
    const chapterIds = new Set((Array.isArray(story.chapterMeta) ? story.chapterMeta : [])
      .map(function (chapter) { return chapter && chapter.chapterId; })
      .filter(function (chapterId) { return typeof chapterId === "string" && chapterId.trim(); }));
    const organization = collection && collection[story.id];
    if (!chapterIds.size || !organization || organization.version !== 3 ||
        !Array.isArray(organization.chapters)) return false;
    return organization.chapters.some(function (chapter) {
      return chapter && chapterIds.has(chapter.id) && Array.isArray(chapter.scenes) &&
        chapter.scenes.some(function (scene) {
          return scene && typeof scene.id === "string" && scene.id.trim();
        });
    });
  }

  function isReaderEligible(story, librarySettings, scenes) {
    return Boolean(story && librarySettings &&
      librarySettings.publishedStoryIds.includes(story.id) &&
      story.isDraft !== true && story.status !== "draft" && story.progress !== "draft" &&
      typeof story.title === "string" && story.title.trim() &&
      storyHasReadableScenes(story, scenes));
  }

  function normalizeReaderSettings(value) {
    const settings = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const allowed = {
      font: ["default", "serif", "sans"],
      lineSpacing: ["1.4", "1.6", "1.7", "1.75", "2"],
      narrationSize: ["small", "normal", "large"],
      dialogueSize: ["small", "normal", "large"],
      dialogueOpacity: ["85", "92", "100"],
      contentWidth: ["narrow", "comfortable", "wide"],
      minimumDuration: [3000, 5000, 8000]
    };
    const normalized = {};
    Object.keys(DEFAULT_READER_SETTINGS).forEach(function (key) {
      const current = settings[key];
      normalized[key] = allowed[key].includes(current)
        ? current
        : DEFAULT_READER_SETTINGS[key];
    });
    return normalized;
  }

  function readReaderSettings() {
    const storage = window.FictionTaleStorage;
    if (!storage || typeof storage.read !== "function") {
      return { value: normalizeReaderSettings(null), writable: false, error: "Reader preferences are unavailable; defaults are in use." };
    }
    if (storage.isCorrupted && storage.isCorrupted(READER_SETTINGS_KEY)) {
      return { value: normalizeReaderSettings(null), writable: false, error: "Reader preferences are marked as corrupted; defaults are in use and saved data was left unchanged." };
    }
    const value = storage.read(READER_SETTINGS_KEY, null);
    if (value !== null && (typeof value !== "object" || Array.isArray(value))) {
      return { value: normalizeReaderSettings(null), writable: false, error: "Reader preferences have an unsupported format; defaults are in use and saved data was left unchanged." };
    }
    return { value: normalizeReaderSettings(value), writable: true, error: "" };
  }

  function applyReaderSettings() {
    const reader = root && root.querySelector(".cinema-reader");
    if (!reader || !state) return;
    reader.dataset.font = state.settings.font;
    reader.dataset.lineSpacing = state.settings.lineSpacing;
    reader.dataset.narrationSize = state.settings.narrationSize;
    reader.dataset.dialogueSize = state.settings.dialogueSize;
    reader.dataset.dialogueOpacity = state.settings.dialogueOpacity;
    reader.dataset.contentWidth = state.settings.contentWidth;
  }

  async function persistReaderSettings(settings, allowRepair) {
    const readerState = state;
    if (!readerState || (!readerState.settingsWritable && !allowRepair)) return false;
    const storage = window.FictionTaleStorage;
    if (!storage || typeof storage.flush !== "function" || typeof storage.verify !== "function") {
      readerState.settingsError = "Reader preferences could not be saved because browser storage is unavailable.";
      if (state === readerState) updateSettingsStatus();
      return false;
    }
    const generation = (readerState.settingsWriteGeneration || 0) + 1;
    readerState.settingsWriteGeneration = generation;
    const next = normalizeReaderSettings(settings);
    readerState.settings = next;
    applyReaderSettings();
    readerState.settingsError = "Saving reader preferences…";
    if (state === readerState) updateSettingsStatus();
    if (!storage.write(READER_SETTINGS_KEY, next, allowRepair ? { replaceCorrupted: true } : undefined)) {
      readerState.settingsError = "Reader preferences could not be saved. Check browser storage and try again.";
      if (state === readerState) updateSettingsStatus();
      return false;
    }
    try {
      await storage.flush();
      if (state !== readerState || readerState.settingsWriteGeneration !== generation) return false;
      if (!await storage.verify(READER_SETTINGS_KEY, next)) {
        throw new Error("The preference change could not be verified.");
      }
      readerState.settingsWritable = true;
      readerState.settingsError = "Reader preferences saved on this device.";
      updateSettingsStatus();
      return true;
    } catch (error) {
      console.error("Could not save FictionCinema reader preferences.", error);
      if (state === readerState && readerState.settingsWriteGeneration === generation) {
        readerState.settingsError = "Reader preferences could not be verified. Existing story and scene content is unchanged.";
        updateSettingsStatus();
      }
      return false;
    }
  }

  function updateSettingsStatus() {
    const status = root && root.querySelector("[data-cinema-settings-status]");
    if (status && state) status.textContent = state.settingsError || "";
  }

  function routeStoryId() {
    const parts = location.hash.split("/");
    if (parts[1] !== "story") return "";
    try {
      return decodeURIComponent(parts[2] || "");
    } catch (error) {
      return "";
    }
  }

  function cinemaStoryRoute(storyId) {
    return "#fictioncinema/story/" + encodeURIComponent(storyId);
  }

  function orderedRecords(records) {
    return (Array.isArray(records) ? records : []).map(function (item, index) {
      return { item: item, index: index };
    }).sort(function (left, right) {
      const leftOrder = Number.isInteger(left.item && left.item.order)
        ? left.item.order
        : left.index + 1;
      const rightOrder = Number.isInteger(right.item && right.item.order)
        ? right.item.order
        : right.index + 1;
      return leftOrder - rightOrder || left.index - right.index;
    }).map(function (entry) {
      return entry.item;
    });
  }

  function safeImageSource(source) {
    const value = typeof source === "string" ? source.trim() : "";
    if (/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(value)) return value;
    try {
      const url = new URL(value, location.href);
      return url.protocol === "https:" ||
        (url.protocol === "http:" && url.origin === location.origin) ? value : "";
    } catch (error) {
      return "";
    }
  }

  function imageMarkup(source, alt) {
    const safeSource = safeImageSource(source);
    if (!safeSource) return "";
    return '<figure class="cinema-image">' +
      '<img data-cinema-image src="' + escapeHtml(safeSource) + '" alt="' +
      escapeHtml(alt || "") + '" loading="lazy">' +
      '<figcaption hidden>Image unavailable; the saved reference is unchanged.</figcaption></figure>';
  }

  function displayName(record, fallback) {
    return record && typeof record.name === "string" && record.name.trim()
      ? record.name.trim()
      : fallback;
  }

  function characterFor(id) {
    return state.characters.find(function (character) {
      return character && character.id === id;
    }) || null;
  }

  function placeFor(id) {
    return state.places.find(function (place) {
      return place && place.id === id;
    }) || null;
  }

  function defaultPortrait(character) {
    if (!character) return "";
    return [character.avatar, character.portrait, character.portraitSource,
      character.profilePicture, character.image].find(function (source) {
        return safeImageSource(source);
      }) || "";
  }

  function itemKey(kind, chapterId, sceneId, blockId, index) {
    return JSON.stringify([chapterId, sceneId, kind, blockId || "missing-id-" + index]);
  }

  function buildItems(project, story, organization) {
    const warnings = [];
    const items = [];
    const chapters = [];
    const sceneStarts = [];
    const metadata = Array.isArray(story.chapterMeta) ? story.chapterMeta : [];
    const seenChapterIds = new Set();
    const seenItemKeys = new Set();
    let stableIds = true;

    metadata.forEach(function (meta, chapterIndex) {
      if (!meta || typeof meta.chapterId !== "string" || !meta.chapterId.trim()) {
        stableIds = false;
        warnings.push("A chapter has no stable ID, so reading progress cannot be saved safely for it.");
        return;
      }
      if (seenChapterIds.has(meta.chapterId)) {
        stableIds = false;
        warnings.push("Duplicate chapter IDs prevent reliable progress tracking.");
        return;
      }
      seenChapterIds.add(meta.chapterId);
      const chapterId = meta.chapterId;
      const chapterTitle = typeof meta.title === "string" && meta.title.trim()
        ? meta.title.trim()
        : "Chapter " + (chapterIndex + 1);
      const chapterRecord = organization.chapters.find(function (entry) {
        return entry && entry.id === chapterId;
      });
      const chapterItems = [];

      orderedRecords(chapterRecord && chapterRecord.scenes).forEach(function (scene, sceneIndex) {
        if (!scene || typeof scene !== "object") return;
        const sceneId = typeof scene.id === "string" && scene.id
          ? scene.id
          : "missing-scene-id-" + sceneIndex;
        if (!scene.id) {
          stableIds = false;
          warnings.push("A scene has no stable ID, so reading progress cannot be saved safely for it.");
        }
        const sceneKey = itemKey("scene", chapterId, sceneId, "", sceneIndex);
        const sceneItem = {
          key: sceneKey,
          kind: "scene",
          chapterId: chapterId,
          chapterTitle: chapterTitle,
          sceneId: sceneId,
          scene: scene
        };
        sceneStarts.push({
          chapterId: chapterId,
          sceneId: sceneId,
          title: typeof scene.title === "string" && scene.title.trim()
            ? scene.title.trim()
            : "Untitled scene",
          index: items.length + chapterItems.length
        });
        chapterItems.push(sceneItem);
        orderedRecords(scene.blocks).forEach(function (block, blockIndex) {
          if (!block || typeof block !== "object") return;
          const blockId = typeof block.id === "string" && block.id
            ? block.id
            : "missing-block-id-" + blockIndex;
          if (!block.id) {
            stableIds = false;
            warnings.push("A timeline block has no stable ID, so reading progress cannot be saved safely for it.");
          }
          chapterItems.push({
            key: itemKey("block", chapterId, sceneId, blockId, blockIndex),
            kind: "block",
            chapterId: chapterId,
            chapterTitle: chapterTitle,
            sceneId: sceneId,
            scene: scene,
            block: block
          });
        });
      });

      chapterItems.forEach(function (item) {
        if (seenItemKeys.has(item.key)) {
          stableIds = false;
          warnings.push("Duplicate scene or block IDs prevent reliable progress tracking.");
        }
        seenItemKeys.add(item.key);
        items.push(item);
      });
      chapters.push({
        id: chapterId,
        title: chapterTitle,
        firstItemKey: chapterItems.length ? chapterItems[0].key : "",
        firstIndex: chapterItems.length ? items.length - chapterItems.length : -1,
        lastIndex: chapterItems.length ? items.length - 1 : -1
      });
    });

    if (!metadata.length) {
      warnings.push("This story has no chapters with stable chapter IDs.");
    }
    return {
      chapters: chapters,
      items: items,
      sceneStarts: sceneStarts,
      stableIds: stableIds,
      warnings: warnings
    };
  }

  function emptyProgress(projectId) {
    return { version: 1, projectId: projectId, stories: {} };
  }

  function validProgressData(value, projectId) {
    return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
      value.version === 1 && value.projectId === projectId &&
      value.stories && typeof value.stories === "object" && !Array.isArray(value.stories));
  }

  function readSceneOrganization(project, story) {
    const service = library();
    const collection = service.readProject(project.id, SCENES_KEY, {});
    if (!collection || typeof collection !== "object" || Array.isArray(collection)) {
      return { organization: null, error: "Scene data is not in the expected format; it was not changed." };
    }
    const organization = collection[story.id];
    if (organization === undefined) {
      return {
        organization: { version: 3, projectId: project.id, storyId: story.id, chapters: [] },
        error: ""
      };
    }
    if (!organization || typeof organization !== "object" || Array.isArray(organization) ||
        organization.version !== 3 || !Array.isArray(organization.chapters) ||
        (organization.projectId && organization.projectId !== project.id) ||
        (organization.storyId && organization.storyId !== story.id)) {
      return { organization: null, error: "This story uses an unsupported or mismatched scene format; its data was not changed." };
    }
    return { organization: organization, error: "" };
  }

  function countScenes(story, collection) {
    const organization = collection && collection[story.id];
    if (!organization || !Array.isArray(organization.chapters)) return 0;
    const chapterIds = new Set((Array.isArray(story.chapterMeta) ? story.chapterMeta : [])
      .map(function (chapter) { return chapter && chapter.chapterId; })
      .filter(function (chapterId) { return typeof chapterId === "string" && chapterId.trim(); }));
    return organization.chapters.reduce(function (total, chapter) {
      if (!chapter || !chapterIds.has(chapter.id) || !Array.isArray(chapter.scenes)) return total;
      return total + chapter.scenes.filter(function (scene) {
        return scene && typeof scene.id === "string" && scene.id.trim();
      }).length;
    }, 0);
  }

  function storyCoverSource(project, story) {
    if (story.cover) return story.cover;
    const cover = library().getProjectCover && library().getProjectCover(project);
    return cover && !cover.endsWith("CreativeStudio-banner.png") ? cover : "";
  }

  function storyProgress(project, story, items) {
    const data = library().readProject(project.id, PROGRESS_KEY, null);
    if (!validProgressData(data, project.id)) return null;
    const record = data.stories[story.id];
    if (!record || !Array.isArray(record.completedKeys)) return null;
    const completed = record.completedKeys.filter(function (key) {
      return items.some(function (item) { return item.key === key; });
    }).length;
    const hasCurrentItem = items.some(function (item) { return item.key === record.currentKey; });
    return hasCurrentItem || completed
      ? { completed: completed, total: items.length, hasCurrentItem: hasCurrentItem }
      : null;
  }

  function readingStatusLabel(progress) {
    if (!progress) return "Not started";
    if (progress.completed >= progress.total && progress.total > 0) return "Completed";
    return "In progress";
  }

  function renderLibrary(project) {
    const storiesValue = project
      ? library().readProject(project.id, STORIES_KEY, [])
      : [];
    const stories = Array.isArray(storiesValue) ? storiesValue.filter(function (story) {
      return story && typeof story.id === "string" && story.id;
    }) : [];
    const scenes = project ? library().readProject(project.id, SCENES_KEY, {}) : {};
    const cinemaLibrary = project ? readCinemaLibrary(project) : { settings: null, error: "" };

    if (!project) {
      root.innerHTML =
        '<section class="cinema-library"><p class="story-library-eyebrow">A story world, on screen</p>' +
        '<h1 id="fictioncinema-title" tabindex="-1">FictionCinema</h1>' +
        '<p>Open a project to read its structured scenes.</p>' +
        '<a class="button button-primary" href="#projects">Open Project Library</a></section>';
      return;
    }

    const eligibleStories = cinemaLibrary.settings
      ? stories.filter(function (story) {
          return isReaderEligible(story, cinemaLibrary.settings, scenes);
        })
      : [];
    const publishedIds = new Set(cinemaLibrary.settings
      ? cinemaLibrary.settings.publishedStoryIds
      : []);
    const privateCount = stories.filter(function (story) {
      return !publishedIds.has(story.id) ||
        story.isDraft === true || story.status === "draft" || story.progress === "draft";
    }).length;
    const noSceneCount = stories.filter(function (story) {
      return publishedIds.has(story.id) &&
        !storyHasReadableScenes(story, scenes);
    }).length;
    const query = libraryQuery.trim().toLocaleLowerCase();
    const cards = eligibleStories.filter(function (story) {
      const tags = Array.isArray(story.tags) ? story.tags : [];
      return !query || [story.title, story.summary, story.author, ...tags]
        .join(" ").toLocaleLowerCase().includes(query);
    }).map(function (story) {
      const sceneCount = countScenes(story, scenes);
      const organization = scenes[story.id];
      const built = buildItems(project, story, organization);
      const progress = storyProgress(project, story, built.items);
      const cover = storyCoverSource(project, story);
      const coverMarkup = cover
        ? imageMarkup(cover, story.title || "Story cover")
        : '<div class="cinema-cover-fallback" aria-hidden="true"><span>f.</span></div>';
      return '<article class="cinema-library-card">' +
        coverMarkup +
        '<div class="cinema-library-card-copy"><p class="story-library-eyebrow">Reader-Ready</p>' +
        '<h2>' + escapeHtml(story.title || "Untitled story") + '</h2>' +
        (story.summary ? '<p>' + escapeHtml(story.summary) + '</p>' : "") +
        (story.author ? '<p class="cinema-library-author">By ' + escapeHtml(story.author) + '</p>' : "") +
        '<p class="cinema-library-meta">' + sceneCount + ' scene' + (sceneCount === 1 ? "" : "s") +
        ' · ' + (Array.isArray(story.chapterMeta) ? story.chapterMeta.length : 0) +
        ' chapter' + (Array.isArray(story.chapterMeta) && story.chapterMeta.length === 1 ? "" : "s") +
        '</p>' +
        '<p class="cinema-library-status">' + escapeHtml(readingStatusLabel(progress)) + '</p>' +
        (progress
          ? '<p class="cinema-library-progress">' + progress.completed + ' of ' +
            progress.total + ' entries read</p>'
          : '<p class="cinema-library-progress">Not started</p>') + '</div>' +
        '<a class="button button-primary" href="' + cinemaStoryRoute(story.id) + '">' +
        (progress && (progress.hasCurrentItem || progress.completed > 0) ? "Continue reading" : "Read story") + '</a>' +
        '</article>';
    }).join("");

    root.innerHTML =
      '<section class="cinema-library" aria-labelledby="fictioncinema-title">' +
      '<nav class="cinema-library-toolbar" aria-label="FictionCinema navigation">' +
      '<a class="cinema-library-brand" href="#landing-page" aria-label="FictionTale home">FictionTale</a>' +
      '<a class="button button-secondary" href="#projects">Creative Studio</a>' +
      '</nav>' +
      '<p class="story-library-eyebrow">A story world, on screen</p>' +
      '<h1 id="fictioncinema-title" tabindex="-1">FictionCinema</h1>' +
      '<p class="cinema-library-intro">A quiet place for Reader-Ready stories. Private drafts stay in Creative Studio until you choose to publish them.</p>' +
      '<label class="cinema-search" for="cinema-story-search"><span>Find a story</span>' +
      '<input id="cinema-story-search" type="search" value="' + escapeHtml(libraryQuery) +
      '" placeholder="Search Reader-Ready stories" autocomplete="off"></label>' +
      (cinemaLibrary.error
        ? '<section class="cinema-library-storage-error" role="alert">' +
          '<h2>FictionCinema could not read saved data</h2>' +
          '<p>' + escapeHtml(cinemaLibrary.error) + '</p>' +
          '<button class="button button-secondary" type="button" data-cinema-action="retry-library">Retry storage read</button>' +
          '<a class="button button-secondary" href="#project-settings">Open project recovery settings</a>' +
          '</section>'
        : cards
        ? '<div class="cinema-library-grid">' + cards + '</div>'
        : '<section class="story-empty" role="status"><h2>' +
          (eligibleStories.length && query ? "No stories match your search" : "The stories are gathering") +
          '</h2><p>' +
          (eligibleStories.length && query
            ? "Try another title, description, author, or tag."
            : noSceneCount
              ? noSceneCount + " published story " + (noSceneCount === 1 ? "has" : "have") +
                " no readable scenes yet. Create scenes in Scene Studio, then return here."
              : privateCount
                ? "No published Reader-Ready stories are available. Unfinished drafts remain private; mark a saved story as Reader-Ready in Story Details after adding a chapter and Scene Studio scene."
                : "Stories you explicitly mark Reader-Ready in Story Details appear here. Unfinished drafts remain private.") +
          '</p>' +
          (!eligibleStories.length
            ? '<a class="button button-secondary" href="#project-stories">Choose a story in Creative Studio</a>'
            : "") + '</section>') +
      '</section>';
  }

  function sceneImageSource(scene) {
    const place = placeFor(scene.locationId);
    return scene.backgroundSource || (place && place.image) || "";
  }

  function renderSceneItem(item) {
    const scene = item.scene;
    const place = placeFor(scene.locationId);
    const locationText = scene.locationId
      ? place
        ? displayName(place, "Unnamed location")
        : "Unavailable location reference · " + scene.locationId
      : "";
    const description = typeof scene.description === "string" ? scene.description : "";
    return '<header class="cinema-scene-heading">' +
      '<p class="cinema-kicker">' + escapeHtml(item.chapterTitle) + '</p>' +
      '<h2 class="cinema-current-title" tabindex="-1">' + escapeHtml(scene.title || "Untitled scene") + '</h2>' +
      (description ? '<p>' + escapeHtml(description) + '</p>' : "") +
      (locationText ? '<p class="cinema-location">' + escapeHtml(locationText) + '</p>' : "") +
      imageMarkup(sceneImageSource(scene), scene.title || "Scene background") +
      '<p class="cinema-scene-prompt">Scene setup</p></header>';
  }

  function characterLabel(id) {
    if (!id) return "Unspecified character";
    const character = characterFor(id);
    return character
      ? displayName(character, "Unnamed character")
      : "Unavailable character · " + id;
  }

  function renderBlockItem(item) {
    const block = item.block;
    const typeLabel = BLOCK_LABELS[block.type] || "Unsupported timeline block";
    const character = characterFor(block.characterId);
    const characterName = characterLabel(block.characterId);
    const text = typeof block.text === "string" ? block.text : "";
    let content = "";

    if (block.type === "narration") {
      content = '<p class="cinema-block-text">' + escapeHtml(text || "No narration text.") + '</p>';
    } else if (block.type === "dialogue") {
      const portrait = block.portraitSource && block.portraitSource !== "__default__"
        ? block.portraitSource
        : defaultPortrait(character);
      const image = imageMarkup(portrait, characterName);
      content = '<p class="cinema-speaker">' + escapeHtml(characterName) + '</p>' +
        image + '<blockquote class="cinema-block-text">' +
        escapeHtml(text || "No dialogue text.") + '</blockquote>' +
        (block.expression ? '<p class="cinema-expression">' + escapeHtml(block.expression) + '</p>' : "");
    } else if (block.type === "thought") {
      content = '<p class="cinema-speaker">' + escapeHtml(characterName) + ' · Inner thought</p>' +
        '<blockquote class="cinema-block-text">' + escapeHtml(text || "No thought text.") + '</blockquote>';
    } else if (block.type === "visual") {
      const place = placeFor(block.locationId);
      const details = [];
      if (block.characterId) details.push(characterName);
      if (block.clearLocation) details.push("Location cleared");
      else if (block.locationId) details.push(place
        ? "Location · " + displayName(place, "Unnamed location")
        : "Unavailable location reference · " + block.locationId);
      if (block.clearBackground) details.push("Background cleared");
      if (text) details.push(text);
      content = '<p class="cinema-block-text">' +
        escapeHtml(details.join(" · ") || "Visual change") + '</p>' +
        imageMarkup(block.backgroundSource, "Scene visual change");
    } else if (block.type === "character") {
      const action = PRESENTATION_ACTIONS[block.action] || "changes presentation";
      const details = [characterName, action, block.position, block.expression].filter(Boolean).join(" · ");
      content = '<p class="cinema-block-text">' + escapeHtml(details) + '</p>' +
        imageMarkup(block.portraitSource && block.portraitSource !== "__default__"
          ? block.portraitSource
          : defaultPortrait(character), characterName);
    } else {
      content = '<p class="cinema-unsupported-note">This block type is not interpreted by FictionCinema. Its saved text is shown without executing markup.</p>' +
        (text ? '<p class="cinema-block-text">' + escapeHtml(text) + '</p>' : "");
    }

    return '<article class="cinema-block cinema-block-' +
      (BLOCK_LABELS[block.type] ? escapeHtml(block.type) : "unsupported") + '">' +
      '<h2 class="cinema-current-title" tabindex="-1">' + escapeHtml(typeLabel) + '</h2>' +
      content + '</article>';
  }

  function renderCurrentUnit(item) {
    return item.kind === "scene" ? renderSceneItem(item) : renderBlockItem(item);
  }

  function currentIndex() {
    if (!state.items.length) return -1;
    const index = state.items.findIndex(function (item) {
      return item.key === state.record.currentKey;
    });
    if (index >= 0) return index;
    if (state.record.chapterId) {
      if (state.record.blockId) {
        const blockIndex = state.items.findIndex(function (item) {
          return item.chapterId === state.record.chapterId &&
            (!state.record.sceneId || item.sceneId === state.record.sceneId) &&
            item.block && item.block.id === state.record.blockId;
        });
        if (blockIndex >= 0) return blockIndex;
      }
      const chapterIndex = state.items.findIndex(function (item) {
        return item.chapterId === state.record.chapterId &&
          (!state.record.sceneId || item.sceneId === state.record.sceneId);
      });
      if (chapterIndex >= 0) return chapterIndex;
      const chapterStart = state.items.findIndex(function (item) {
        return item.chapterId === state.record.chapterId;
      });
      if (chapterStart >= 0) return chapterStart;
    }
    if (state.record.sceneId) {
      const sceneIndex = state.items.findIndex(function (item) {
        return item.sceneId === state.record.sceneId;
      });
      if (sceneIndex >= 0) return sceneIndex;
    }
    const unreadIndex = state.items.findIndex(function (item) {
      return !state.record.completedKeys.includes(item.key);
    });
    return unreadIndex >= 0 ? unreadIndex : state.items.length - 1;
  }

  function renderChapterNavigation() {
    const activeItem = state.items[currentIndex()];
    const options = state.chapters.map(function (chapter) {
      const active = activeItem && activeItem.chapterId === chapter.id;
      return '<option value="' + escapeHtml(chapter.id) + '"' +
        (active ? " selected" : "") + '>' + escapeHtml(chapter.title) + '</option>';
    }).join("");
    const links = state.chapters.map(function (chapter) {
      const active = activeItem && activeItem.chapterId === chapter.id;
      const metadata = (Array.isArray(state.story.chapterMeta) ? state.story.chapterMeta : [])
        .find(function (entry) { return entry && entry.chapterId === chapter.id; });
      return '<li><button type="button" data-cinema-chapter="' +
        escapeHtml(chapter.id) + '"' + (chapter.firstIndex < 0 || state.saving ? " disabled" : "") +
        (active ? ' aria-current="location"' : "") + '>' +
        '<span>' + escapeHtml(chapter.title) + '</span>' +
        (metadata && metadata.summary ? '<small>' + escapeHtml(metadata.summary) + '</small>' : "") +
        '</button></li>';
    }).join("");
    return links
      ? '<nav class="cinema-chapter-nav" aria-label="Story chapters"><h2>Chapters</h2>' +
        '<label class="cinema-chapter-select">Jump to chapter' +
        '<select data-cinema-chapter-select' + (state.saving ? " disabled" : "") + '>' +
        (options || '<option value="">No chapters available</option>') + '</select></label>' +
        '<ol>' +
        links + '</ol></nav>'
      : "";
  }

  function adjacentSceneStart(direction) {
    if (!state || !state.sceneStarts.length) return -1;
    const item = state.items[currentIndex()];
    const position = state.sceneStarts.findIndex(function (scene) {
      return item && scene.chapterId === item.chapterId && scene.sceneId === item.sceneId;
    });
    if (position < 0) return -1;
    const adjacent = position + direction;
    if (adjacent < 0 || adjacent >= state.sceneStarts.length) return -1;
    return state.sceneStarts[adjacent].chapterId === item.chapterId
      ? state.sceneStarts[adjacent].index
      : -1;
  }

  function adjacentChapterStart(direction) {
    if (!state || !state.chapters.length) return -1;
    const item = state.items[currentIndex()];
    const position = state.chapters.findIndex(function (chapter) {
      return item && chapter.id === item.chapterId;
    });
    if (position < 0) return -1;
    let adjacent = position + direction;
    while (adjacent >= 0 && adjacent < state.chapters.length) {
      if (state.chapters[adjacent].firstIndex >= 0) return state.chapters[adjacent].firstIndex;
      adjacent += direction;
    }
    return -1;
  }

  function renderStoryNavigation() {
    const scenePosition = state.items[currentIndex()];
    const chapterPosition = scenePosition
      ? state.chapters.findIndex(function (chapter) { return chapter.id === scenePosition.chapterId; })
      : -1;
    const previousScene = adjacentSceneStart(-1);
    const nextScene = adjacentSceneStart(1);
    const previousChapter = adjacentChapterStart(-1);
    const nextChapter = adjacentChapterStart(1);
    return '<nav class="cinema-story-navigation" aria-label="Scene and chapter navigation">' +
      '<button class="button button-secondary" type="button" data-cinema-action="previous-scene"' +
      (previousScene < 0 || state.saving ? " disabled" : "") + '>Previous scene</button>' +
      '<button class="button button-secondary" type="button" data-cinema-action="next-scene"' +
      (nextScene < 0 || state.saving ? " disabled" : "") + '>Next scene</button>' +
      '<button class="button button-secondary" type="button" data-cinema-action="previous-chapter"' +
      (previousChapter < 0 || state.saving || chapterPosition < 0 ? " disabled" : "") +
      '>Previous chapter</button>' +
      '<button class="button button-secondary" type="button" data-cinema-action="next-chapter"' +
      (nextChapter < 0 || state.saving || chapterPosition < 0 ? " disabled" : "") +
      '>Next chapter</button></nav>';
  }

  function recordDisplayedItem(item) {
    if (!item || state.lastDisplayedItemKey === item.key) return;
    state.lastDisplayedItemKey = item.key;
    if (!item.block || !["narration", "dialogue"].includes(item.block.type)) return;
    const text = typeof item.block.text === "string" ? item.block.text.trim() : "";
    if (!text) return;
    const speaker = item.block.type === "dialogue"
      ? characterLabel(item.block.characterId)
      : "Narration";
    state.history.push({
      key: item.key,
      chapterTitle: item.chapterTitle,
      sceneTitle: item.scene.title || "Untitled scene",
      speaker: speaker,
      text: text,
      type: item.block.type
    });
    if (state.history.length > 500) state.history.shift();
  }

  function renderReaderPanel() {
    if (!state.panel) return "";
    if (state.panel === "history") {
      const entries = state.history.map(function (entry, index) {
        return '<li class="cinema-history-entry"><p class="cinema-history-speaker">' +
          escapeHtml(entry.speaker) + '</p><blockquote>' + escapeHtml(entry.text) +
          '</blockquote><p class="cinema-history-context">' +
          escapeHtml(entry.chapterTitle + " · " + entry.sceneTitle) +
          '</p><span class="cinema-history-index">' + (index + 1) + '</span></li>';
      }).join("");
      return '<div class="cinema-panel-backdrop" data-cinema-panel-backdrop>' +
        '<section class="cinema-panel cinema-history-panel" role="dialog" aria-modal="true" ' +
        'aria-labelledby="cinema-history-title" tabindex="-1">' +
        '<header class="cinema-panel-header"><div><p class="story-library-eyebrow">FICTIONCINEMA · THIS SESSION</p>' +
        '<h2 id="cinema-history-title">Dialogue history</h2></div>' +
        '<button class="button button-secondary" type="button" data-cinema-action="close-panel">Close history</button></header>' +
        '<p class="cinema-panel-intro">Narration and dialogue shown during this reading session.</p>' +
        (entries
          ? '<ol class="cinema-history-list" aria-label="Displayed story entries">' + entries + '</ol>'
          : '<p class="cinema-history-empty" role="status">Displayed narration and dialogue will appear here.</p>') +
        '</section></div>';
    }

    const settingsDisabled = state.settingsWritable ? "" : " disabled";
    return '<div class="cinema-panel-backdrop" data-cinema-panel-backdrop>' +
      '<section class="cinema-panel cinema-settings-panel" role="dialog" aria-modal="true" ' +
      'aria-labelledby="cinema-settings-title" tabindex="-1">' +
      '<header class="cinema-panel-header"><div><p class="story-library-eyebrow">FICTIONCINEMA · READER PREFERENCES</p>' +
      '<h2 id="cinema-settings-title">Reader settings</h2></div>' +
      '<button class="button button-secondary" type="button" data-cinema-action="close-panel">Close settings</button></header>' +
      '<fieldset class="cinema-settings-fields"' + settingsDisabled + '>' +
      '<legend class="visually-hidden">Appearance and timing preferences</legend>' +
      '<label>Font family<select data-cinema-setting="font">' +
      '<option value="default"' + (state.settings.font === "default" ? " selected" : "") + '>FictionTale default</option>' +
      '<option value="serif"' + (state.settings.font === "serif" ? " selected" : "") + '>Serif</option>' +
      '<option value="sans"' + (state.settings.font === "sans" ? " selected" : "") + '>Sans serif</option></select></label>' +
      '<label>Line spacing<select data-cinema-setting="lineSpacing">' +
      [["1.4", "Compact"], ["1.6", "Comfortable"], ["1.7", "FictionTale default"], ["1.75", "Relaxed"], ["2", "Double"]]
        .map(function (option) {
          return '<option value="' + option[0] + '"' +
            (state.settings.lineSpacing === option[0] ? " selected" : "") + '>' + option[1] + '</option>';
        }).join("") + '</select></label>' +
      '<label>Narration text size<select data-cinema-setting="narrationSize">' +
      ["small", "normal", "large"].map(function (size) {
        return '<option value="' + size + '"' +
          (state.settings.narrationSize === size ? " selected" : "") + '>' +
          size.charAt(0).toUpperCase() + size.slice(1) + '</option>';
      }).join("") + '</select></label>' +
      '<label>Dialogue text size<select data-cinema-setting="dialogueSize">' +
      ["small", "normal", "large"].map(function (size) {
        return '<option value="' + size + '"' +
          (state.settings.dialogueSize === size ? " selected" : "") + '>' +
          size.charAt(0).toUpperCase() + size.slice(1) + '</option>';
      }).join("") + '</select></label>' +
      '<label>Dialogue box opacity<select data-cinema-setting="dialogueOpacity">' +
      [["85", "More transparent"], ["92", "Default"], ["100", "More opaque"]]
        .map(function (option) {
          return '<option value="' + option[0] + '"' +
            (state.settings.dialogueOpacity === option[0] ? " selected" : "") + '>' + option[1] + '</option>';
        }).join("") + '</select></label>' +
      '<label>Reading width<select data-cinema-setting="contentWidth">' +
      [["narrow", "Narrow"], ["comfortable", "Comfortable"], ["wide", "Wide"]]
        .map(function (option) {
          return '<option value="' + option[0] + '"' +
            (state.settings.contentWidth === option[0] ? " selected" : "") + '>' + option[1] + '</option>';
        }).join("") + '</select></label>' +
      '<label>Minimum display duration<select data-cinema-setting="minimumDuration">' +
      [[3000, "3 seconds"], [5000, "5 seconds"], [8000, "8 seconds"]]
        .map(function (option) {
          return '<option value="' + option[0] + '"' +
            (state.settings.minimumDuration === option[0] ? " selected" : "") + '>' + option[1] + '</option>';
        }).join("") + '</select></label>' +
      '</fieldset>' +
      '<div class="cinema-settings-fields cinema-settings-session">' +
      '<label class="cinema-settings-auto"><input type="checkbox" data-cinema-setting-auto' +
      (state.autoAdvance ? " checked" : "") + '> Enable Auto-Advance for this session</label>' +
      '</div>' +
      '<p class="cinema-settings-note">Appearance preferences are saved on this device. Auto-Advance is session-only and stops at chapter boundaries. Story content and reading progress are unchanged.</p>' +
      (state.settingsWritable ? "" :
        '<p class="cinema-settings-note" role="note">Saved preferences are unavailable. Reset to defaults to replace the invalid saved settings.</p>') +
      '<p class="cinema-settings-status" data-cinema-settings-status role="status" aria-live="polite">' +
      escapeHtml(state.settingsError || "") + '</p>' +
      '<button class="button button-secondary" type="button" data-cinema-action="reset-settings">Reset to defaults</button>' +
      '</section></div>';
  }

  function renderReader() {
    if (!root || !state) return;
    const current = currentIndex();
    const item = current >= 0 ? state.items[current] : null;
    const completed = state.record.completedKeys.filter(function (key) {
      return state.items.some(function (entry) { return entry.key === key; });
    }).length;
    const isRead = item && state.record.completedKeys.includes(item.key);
    const canAdvance = Boolean(item && state.items[current + 1] &&
      state.items[current + 1].chapterId === item.chapterId);
    const cover = safeImageSource(storyCoverSource(state.project, state.story));
    const warnings = state.warnings.map(function (message) {
      return '<p class="cinema-warning" role="note">' + escapeHtml(message) + '</p>';
    }).join("");
    const saveWarning = state.error
      ? '<p class="cinema-warning" role="alert">' + escapeHtml(state.error) + '</p>'
      : state.storageWarning
        ? '<p class="cinema-warning" role="alert">' + escapeHtml(state.storageWarning) + '</p>'
        : "";
    const unavailable = state.sceneError
      ? '<section class="story-empty" role="alert"><h2>Scenes unavailable</h2><p>' +
        escapeHtml(state.sceneError) + '</p></section>'
      : !state.items.length
        ? '<section class="story-empty" role="status"><h2>No Scene Studio scenes yet</h2>' +
          '<p>This reader displays structured scene content only; it will not substitute or alter manuscript prose.</p>' +
          '<a class="button button-secondary" href="#project-stories/' +
          encodeURIComponent(state.story.id) + '">Return to story details</a></section>'
        : "";
    const readButton = !item
      ? ""
      : !isRead
        ? '<button class="button button-primary" type="button" data-cinema-action="mark-read"' +
          (state.saving ? " disabled" : "") + '>Mark this item as read</button>'
        : canAdvance
          ? '<button class="button button-primary" type="button" data-cinema-action="continue"' +
            (state.saving ? " disabled" : "") + '>Continue</button>'
          : completed === state.items.length
            ? '<span class="cinema-complete-label">Story complete</span>'
            : '<span class="cinema-complete-label">Chapter complete</span>';
    const autoStatus = state.autoStatus
      ? '<p class="cinema-auto-status" role="status" aria-live="polite">' +
        escapeHtml(state.autoStatus) + '</p>'
      : "";
    const currentLabel = item && item.kind === "scene"
      ? "Scene setup"
      : item && item.block
        ? BLOCK_LABELS[item.block.type] || "Unsupported block"
        : "";
    const synopsis = typeof state.story.summary === "string" ? state.story.summary : "";
    const author = typeof state.story.author === "string" ? state.story.author.trim() : "";

    root.innerHTML =
      '<section class="cinema-reader" aria-labelledby="fictioncinema-title">' +
      '<header class="cinema-reader-toolbar">' +
      '<a class="button button-secondary" href="#fictioncinema">FictionCinema library</a>' +
      '<a class="button button-secondary" href="#project-stories/' +
      encodeURIComponent(state.story.id) + '">Exit to story details</a>' +
      '<div class="cinema-reader-tools">' +
      '<button class="button button-secondary" type="button" data-cinema-action="auto-toggle" ' +
      'aria-pressed="' + String(state.autoAdvance) + '">' +
      'Auto-Advance: ' + (state.autoAdvance ? "On" : "Off") + '</button>' +
      '<button class="button button-secondary" type="button" data-cinema-action="history-open">Dialogue history (' +
      state.history.length + ')</button>' +
      '<button class="button button-secondary" type="button" data-cinema-action="settings-open">Reader settings</button>' +
      '</div></header>' +
      '<header class="cinema-story-heading">' +
      (cover ? imageMarkup(cover, state.story.title || "Story cover") : "") +
      '<p class="story-library-eyebrow">FictionCinema reading</p>' +
      '<h1 id="fictioncinema-title" tabindex="-1">' + escapeHtml(state.story.title || "Untitled story") + '</h1>' +
      (author ? '<p class="cinema-author">By ' + escapeHtml(author) + '</p>' : "") +
      (synopsis ? '<p class="cinema-synopsis">' + escapeHtml(synopsis) + '</p>' : "") +
      '</header>' + saveWarning + warnings +
      (state.sceneError ? unavailable : "") +
      (!state.sceneError && !state.items.length ? unavailable : "") +
      (item
        ? '<div class="cinema-reading-layout">' +
          renderChapterNavigation() +
          '<main class="cinema-reading-main" aria-label="Current story content">' +
          '<p class="cinema-current-chapter">' + escapeHtml(item.chapterTitle) + '</p>' +
          '<div class="cinema-progress-row"><span>Reading progress</span><span>' +
          completed + ' of ' + state.items.length + ' items read</span></div>' +
          '<progress class="cinema-progress" max="' + state.items.length + '" value="' +
          completed + '" aria-label="Reading progress"></progress>' +
          '<article class="cinema-current-unit" aria-label="' + escapeHtml(currentLabel) +
          '" data-cinema-current-item>' + renderCurrentUnit(item) + '</article>' +
          renderStoryNavigation() +
          '<div class="cinema-controls">' +
          '<button class="button button-secondary" type="button" data-cinema-action="previous"' +
          (current <= 0 || state.saving ? " disabled" : "") + '>Previous item</button>' +
          (readButton || "") +
          '</div>' + autoStatus +
          '</main></div>'
        : "") +
      (state.progressWritable ? "" :
        '<p class="cinema-warning" role="note">Reading progress cannot be saved for this content. You can still read this session; your source data is untouched.</p>') +
      '<p class="cinema-readonly-note">Reading is read-only. Story manuscripts and Scene Studio source data are never edited here.</p>' +
      renderReaderPanel() +
      '</section>';

    root.querySelectorAll("img[data-cinema-image]").forEach(function (image) {
      image.addEventListener("error", function () {
        image.hidden = true;
        if (image.nextElementSibling) image.nextElementSibling.hidden = false;
      }, { once: true });
    });
    applyReaderSettings();
  }

  function updateRecord(stateToUpdate, changes) {
    return Object.assign({}, stateToUpdate.record, changes, {
      updatedAt: new Date().toISOString()
    });
  }

  async function persistRecord(candidate) {
    const readerState = state;
    if (!readerState || readerState.saving) return false;
    if (!readerState.progressWritable) {
      readerState.record = candidate;
      readerState.error = "Reading progress cannot be saved safely for this content. You can continue reading in this session.";
      if (state === readerState) renderReader();
      return true;
    }
    const service = library();
    const storage = window.FictionTaleStorage;
    if (!service || !storage || typeof storage.flush !== "function" ||
        typeof storage.verify !== "function") {
      state.error = "Reading progress storage is unavailable. Your story and scene data remain unchanged.";
      renderReader();
      return false;
    }

    const currentData = service.readProject(readerState.project.id, PROGRESS_KEY, null);
    const matchesBase = JSON.stringify(currentData) === JSON.stringify(readerState.baseProgressData);
    const matchesPending = readerState.pendingProgressData &&
      JSON.stringify(currentData) === JSON.stringify(readerState.pendingProgressData);
    if (!matchesBase && !matchesPending) {
      readerState.error = "Reading progress changed in another tab. Reload this reader before saving progress.";
      if (state === readerState) renderReader();
      return false;
    }

    const nextData = readerState.baseProgressData
      ? clone(readerState.baseProgressData)
      : emptyProgress(readerState.project.id);
    nextData.stories[readerState.story.id] = candidate;
    readerState.saving = true;
    readerState.error = "";
    if (state === readerState) renderReader();
    try {
      if (!service.writeProject(readerState.project.id, PROGRESS_KEY, nextData)) {
        throw new Error("The browser could not save the reading position.");
      }
      readerState.pendingProgressData = clone(nextData);
      await storage.flush();
      if (!await storage.verify(scopedKey(readerState.project.id), nextData)) {
        throw new Error("The saved reading position could not be verified.");
      }
      readerState.baseProgressData = clone(nextData);
      readerState.pendingProgressData = null;
      readerState.record = clone(candidate);
      readerState.saving = false;
      readerState.error = "";
      if (state === readerState) renderReader();
      return true;
    } catch (error) {
      console.error("Could not save FictionCinema reading progress.", error);
      readerState.saving = false;
      readerState.error = "Reading progress was not verified. Your story and scene data are unchanged. " +
        (error instanceof Error ? error.message : "Check browser storage and retry.");
      if (state === readerState) renderReader();
      return false;
    }
  }

  function cancelAutoAdvance() {
    window.clearTimeout(advanceTimer);
    advanceTimer = 0;
    if (state) state.autoPending = false;
  }

  function pauseDisplayClock() {
    if (!state || !state.displayStartedAt) return;
    state.displayElapsedMs += Date.now() - state.displayStartedAt;
    state.displayStartedAt = 0;
  }

  function resumeDisplayClock() {
    if (state && !state.panel && !document.hidden && !state.displayStartedAt) {
      state.displayStartedAt = Date.now();
    }
  }

  function resetDisplayClock() {
    if (!state) return;
    state.displayElapsedMs = 0;
    state.displayStartedAt = 0;
    resumeDisplayClock();
  }

  function displayedDuration() {
    if (!state) return 0;
    return state.displayElapsedMs +
      (state.displayStartedAt ? Date.now() - state.displayStartedAt : 0);
  }

  function focusCurrentItem() {
    const heading = root && root.querySelector(".cinema-current-title");
    if (heading) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start"
      });
    }
  }

  async function moveToIndex(index, options) {
    if (!state || index < 0 || index >= state.items.length || state.saving) return;
    const readerState = state;
    const manual = !options || options.manual !== false;
    if (manual && readerState.autoAdvance) {
      readerState.autoAdvance = false;
      readerState.autoStatus = "Auto-Advance stopped because you navigated manually.";
    }
    cancelAutoAdvance();
    const item = readerState.items[index];
    const candidate = updateRecord(readerState, {
      currentKey: item.key,
      chapterId: item.chapterId,
      sceneId: item.sceneId,
      blockId: item.block && item.block.id ? item.block.id : ""
    });
    const saved = await persistRecord(candidate);
    if (state !== readerState) return;
    if (saved) {
      resetDisplayClock();
      recordDisplayedItem(item);
      renderReader();
      focusCurrentItem();
    }
  }

  function scheduleAutoAdvance() {
    cancelAutoAdvance();
    if (!state || !state.autoAdvance || state.saving || state.panel || document.hidden) return;
    const readerState = state;
    const index = currentIndex();
    const item = readerState.items[index];
    const next = readerState.items[index + 1];
    if (!item || !state.record.completedKeys.includes(item.key)) {
      readerState.autoStatus = "Auto-Advance is on. Mark this item read before it can continue.";
      renderReader();
      return;
    }
    if (!next || next.chapterId !== item.chapterId) {
      readerState.autoAdvance = false;
      readerState.autoStatus = "Auto-Advance stopped at the end of this chapter.";
      renderReader();
      return;
    }
    const remaining = Math.max(0,
      Number(readerState.settings.minimumDuration) - displayedDuration());
    readerState.autoPending = true;
    readerState.autoStatus = remaining
      ? "Marked read. Waiting for the minimum display duration before continuing."
      : "Marked read. Continuing to the next item.";
    renderReader();
    advanceTimer = window.setTimeout(function () {
      advanceTimer = 0;
      if (state !== readerState || !readerState.autoAdvance || readerState.panel || document.hidden) return;
      const currentItem = readerState.items[currentIndex()];
      const followingItem = readerState.items[currentIndex() + 1];
      if (!currentItem || currentItem.key !== item.key ||
          !readerState.record.completedKeys.includes(currentItem.key) ||
          !followingItem || followingItem.chapterId !== currentItem.chapterId) return;
      if (displayedDuration() < Number(readerState.settings.minimumDuration)) {
        scheduleAutoAdvance();
        return;
      }
      readerState.autoStatus = "";
      moveToIndex(currentIndex() + 1, { manual: false });
    }, remaining);
  }

  async function markCurrentRead() {
    if (!state || state.saving) return;
    const readerState = state;
    const item = state.items[currentIndex()];
    if (!item) return;
    if (readerState.record.completedKeys.includes(item.key)) {
      const next = currentIndex() + 1;
      if (next < readerState.items.length && readerState.items[next].chapterId === item.chapterId) {
        await moveToIndex(next);
      }
      return;
    }
    const completedKeys = readerState.record.completedKeys.concat(item.key);
    const saved = await persistRecord(updateRecord(readerState, { completedKeys: completedKeys }));
    if (!saved || state !== readerState) return;
    if (readerState.autoAdvance) {
      scheduleAutoAdvance();
    } else {
      const button = root.querySelector('[data-cinema-action="continue"]');
      if (button) button.focus();
    }
  }

  function toggleAutoAdvance(enabled) {
    if (!state || state.saving) return;
    cancelAutoAdvance();
    state.autoAdvance = Boolean(enabled);
    state.autoStatus = enabled
      ? "Auto-Advance is on. Each item must be marked read and shown for its minimum duration."
      : "Auto-Advance is off.";
    renderReader();
    if (enabled) scheduleAutoAdvance();
  }

  async function jumpToChapter(chapterId) {
    if (!state || state.saving) return;
    const chapter = state.chapters.find(function (entry) { return entry.id === chapterId; });
    if (chapter && chapter.firstIndex >= 0) await moveToIndex(chapter.firstIndex);
  }

  async function jumpToScene(direction) {
    const index = adjacentSceneStart(direction);
    if (index >= 0) await moveToIndex(index);
  }

  async function jumpToChapterDirection(direction) {
    const index = adjacentChapterStart(direction);
    if (index >= 0) await moveToIndex(index);
  }

  function openReaderPanel(panel) {
    if (!state || !["history", "settings"].includes(panel)) return;
    cancelAutoAdvance();
    pauseDisplayClock();
    state.panel = panel;
    if (state.autoAdvance) {
      state.autoStatus = "Auto-Advance is paused while this panel is open.";
    }
    renderReader();
    const closeButton = root.querySelector('[data-cinema-action="close-panel"]');
    if (closeButton) closeButton.focus();
  }

  function closeReaderPanel() {
    if (!state || !state.panel) return;
    const panel = state.panel;
    state.panel = "";
    resumeDisplayClock();
    renderReader();
    const opener = root.querySelector('[data-cinema-action="' +
      (panel === "history" ? "history-open" : "settings-open") + '"]');
    if (opener) opener.focus();
    if (state.autoAdvance && state.record.completedKeys.includes(state.items[currentIndex()]?.key)) {
      scheduleAutoAdvance();
    }
  }

  function changeReaderSetting(name, value) {
    if (!state || !Object.prototype.hasOwnProperty.call(DEFAULT_READER_SETTINGS, name)) return;
    const next = Object.assign({}, state.settings, { [name]: value });
    persistReaderSettings(next);
  }

  function resetReaderSettings() {
    if (!state) return;
    cancelAutoAdvance();
    state.autoAdvance = false;
    state.autoStatus = "Auto-Advance is off.";
    persistReaderSettings(DEFAULT_READER_SETTINGS, true);
    if (!root || !state) return;
    renderReader();
    root.querySelectorAll("[data-cinema-setting]").forEach(function (control) {
      control.value = String(state.settings[control.dataset.cinemaSetting]);
    });
    const autoControl = root.querySelector("[data-cinema-setting-auto]");
    if (autoControl) autoControl.checked = false;
    applyReaderSettings();
  }

  function handlePanelBackdrop(event) {
    if (event.target === event.currentTarget) closeReaderPanel();
  }

  function loadStory(project, story, characters, places) {
    cancelAutoAdvance();
    const readerSettings = readReaderSettings();
    const sceneData = readSceneOrganization(project, story);
    if (sceneData.error) {
      state = {
        project: project,
        story: story,
        items: [],
        chapters: [],
        sceneStarts: [],
        warnings: [],
        sceneError: sceneData.error,
        record: { currentKey: "", chapterId: "", sceneId: "", blockId: "", completedKeys: [] },
        characters: Array.isArray(characters) ? characters.filter(Boolean) : [],
        places: Array.isArray(places) ? places.filter(Boolean) : [],
        progressWritable: false,
        storageWarning: "",
        error: "",
        saving: false,
        settings: readerSettings.value,
        settingsWritable: readerSettings.writable,
        settingsError: readerSettings.error,
        settingsWriteGeneration: 0,
        autoAdvance: false,
        autoStatus: "",
        history: [],
        lastDisplayedItemKey: "",
        panel: "",
        displayElapsedMs: 0,
        displayStartedAt: 0
      };
      renderReader();
      return;
    }
    const built = buildItems(project, story, sceneData.organization);
    const storage = window.FictionTaleStorage;
    const rawProgress = library().readProject(project.id, PROGRESS_KEY, null);
    let progressWritable = Boolean(storage && typeof storage.flush === "function" &&
      typeof storage.verify === "function" && library().writeProject);
    let storageWarning = "";
    let baseProgressData = null;
    if (rawProgress == null) {
      baseProgressData = null;
    } else if (validProgressData(rawProgress, project.id)) {
      baseProgressData = clone(rawProgress);
    } else {
      progressWritable = false;
      storageWarning = "Reading progress is in an unsupported format. It was left unchanged.";
    }
    const storageKey = scopedKey(project.id);
    if (storage && storage.isCorrupted && storage.isCorrupted(storageKey)) {
      progressWritable = false;
      storageWarning = "Reading progress storage is marked as corrupted. The reader is read-only until it is restored.";
    }
    if (!built.stableIds) {
      progressWritable = false;
    }

    const storedRecord = baseProgressData && baseProgressData.stories[story.id];
    const record = storedRecord && typeof storedRecord === "object" &&
      Array.isArray(storedRecord.completedKeys)
      ? {
          currentKey: typeof storedRecord.currentKey === "string" ? storedRecord.currentKey : "",
          chapterId: typeof storedRecord.chapterId === "string" ? storedRecord.chapterId : "",
          sceneId: typeof storedRecord.sceneId === "string" ? storedRecord.sceneId : "",
          blockId: typeof storedRecord.blockId === "string" ? storedRecord.blockId : "",
          completedKeys: storedRecord.completedKeys.filter(function (key) {
            return typeof key === "string";
          }),
          updatedAt: storedRecord.updatedAt || ""
        }
      : { currentKey: "", chapterId: "", sceneId: "", blockId: "", completedKeys: [] };

    state = {
      project: project,
      story: story,
      items: built.items,
      chapters: built.chapters,
      sceneStarts: built.sceneStarts,
      warnings: built.warnings,
      sceneError: "",
      record: record,
      characters: Array.isArray(characters) ? characters.filter(Boolean) : [],
      places: Array.isArray(places) ? places.filter(Boolean) : [],
      baseProgressData: baseProgressData,
      pendingProgressData: null,
      progressWritable: progressWritable,
      storageWarning: storageWarning,
      error: "",
      saving: false,
      settings: readerSettings.value,
      settingsWritable: readerSettings.writable,
      settingsError: readerSettings.error,
      settingsWriteGeneration: 0,
      autoAdvance: false,
      autoStatus: "",
      autoPending: false,
      history: [],
      lastDisplayedItemKey: "",
      panel: "",
      displayElapsedMs: 0,
      displayStartedAt: 0
    };
    const selected = currentIndex();
    if (selected >= 0) {
      const selectedItem = state.items[selected];
      state.record.currentKey = selectedItem.key;
      state.record.chapterId = selectedItem.chapterId;
      state.record.sceneId = selectedItem.sceneId;
      state.record.blockId = selectedItem.block && selectedItem.block.id
        ? selectedItem.block.id
        : "";
      resumeDisplayClock();
      recordDisplayedItem(selectedItem);
    }
    renderReader();
  }

  function renderCinema(event) {
    if (!root) return;
    const project = activeProject();
    const projectId = event && event.detail ? event.detail.projectId : "";
    if (!project || !projectId) {
      state = null;
      cancelAutoAdvance();
      renderLibrary(null);
      return;
    }
    const requestedStoryId = routeStoryId();
    if (!requestedStoryId) {
      state = null;
      cancelAutoAdvance();
      renderLibrary(project);
      return;
    }
    const storiesValue = library().readProject(project.id, STORIES_KEY, []);
    const stories = Array.isArray(storiesValue) ? storiesValue : [];
    const story = stories.find(function (entry) {
      return entry && entry.id === requestedStoryId;
    });
    const scenes = library().readProject(project.id, SCENES_KEY, {});
    const cinemaLibrary = readCinemaLibrary(project);
    if (!story || !cinemaLibrary.settings ||
        !isReaderEligible(story, cinemaLibrary.settings, scenes)) {
      state = null;
      cancelAutoAdvance();
      root.innerHTML =
        '<section class="cinema-library"><a class="button button-secondary" href="#fictioncinema">FictionCinema library</a>' +
        '<h1 id="fictioncinema-title" tabindex="-1">Story unavailable</h1>' +
        '<p>' + (cinemaLibrary.error
          ? escapeHtml(cinemaLibrary.error)
          : "This story is private, not Reader-Ready, or no longer has available Scene Studio content.") +
        '</p></section>';
      return;
    }
    const characters = library().readProject(project.id, CHARACTERS_KEY, []);
    const places = library().readProject(project.id, PLACES_KEY, []);
    loadStory(project, story, characters, places);
  }

  function handleReaderClick(event) {
    if (!root) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const backdrop = target.closest("[data-cinema-panel-backdrop]");
    if (backdrop && root.contains(backdrop) && target === backdrop) {
      handlePanelBackdrop({ target: target, currentTarget: backdrop });
      return;
    }
    const button = target.closest("[data-cinema-action], [data-cinema-chapter]");
    if (!button || !root.contains(button)) return;
    if (button.matches("[data-cinema-chapter]")) {
      jumpToChapter(button.dataset.cinemaChapter);
      return;
    }
    if (!state) return;
    switch (button.dataset.cinemaAction) {
      case "mark-read":
      case "continue":
        markCurrentRead();
        break;
      case "previous":
        moveToIndex(currentIndex() - 1);
        break;
      case "previous-scene":
        jumpToScene(-1);
        break;
      case "next-scene":
        jumpToScene(1);
        break;
      case "previous-chapter":
        jumpToChapterDirection(-1);
        break;
      case "next-chapter":
        jumpToChapterDirection(1);
        break;
      case "auto-toggle":
        toggleAutoAdvance(!state.autoAdvance);
        break;
      case "history-open":
        openReaderPanel("history");
        break;
      case "settings-open":
        openReaderPanel("settings");
        break;
      case "close-panel":
        closeReaderPanel();
        break;
      case "reset-settings":
        resetReaderSettings();
        break;
      case "retry-library":
        renderLibrary(activeProject());
        break;
    }
  }

  function handleReaderChange(event) {
    const target = event.target;
    if (!target || !target.matches) return;
    if (target.matches("[data-cinema-chapter-select]")) {
      jumpToChapter(target.value);
      return;
    }
    if (target.matches("[data-cinema-setting-auto]")) {
      toggleAutoAdvance(target.checked);
      return;
    }
    if (target.matches("[data-cinema-setting]")) {
      const name = target.dataset.cinemaSetting;
      const value = name === "minimumDuration" ? Number(target.value) : target.value;
      changeReaderSetting(name, value);
    }
  }

  function handleReaderInput(event) {
    const target = event.target;
    if (!target || target.id !== "cinema-story-search") return;
    libraryQuery = target.value;
    const selectionStart = target.selectionStart;
    const selectionEnd = target.selectionEnd;
    renderLibrary(activeProject());
    const search = root.querySelector("#cinema-story-search");
    if (search) {
      search.focus();
      search.setSelectionRange(selectionStart, selectionEnd);
    }
  }

  function handleReaderKeydown(event) {
    if (event.key === "Escape" && state && state.panel) {
      event.preventDefault();
      closeReaderPanel();
      return;
    }
    if (state && state.panel && event.key === "Tab") {
      const panel = root.querySelector(".cinema-panel");
      const focusable = panel && Array.from(panel.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ));
      if (!focusable || !focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    if (!state || state.panel || !location.hash.startsWith("#fictioncinema/story/") ||
        event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest("input, textarea, select, button, a, [contenteditable='true']")) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveToIndex(currentIndex() - 1);
    } else if (event.key === "ArrowRight") {
      const item = state.items[currentIndex()];
      if (item && state.record.completedKeys.includes(item.key) &&
          currentIndex() < state.items.length - 1) {
        event.preventDefault();
        moveToIndex(currentIndex() + 1);
      }
    }
  }

  function handleVisibilityChange() {
    if (!state) return;
    if (document.hidden) {
      pauseDisplayClock();
      cancelAutoAdvance();
    } else {
      resumeDisplayClock();
      const item = state.items[currentIndex()];
      if (state.autoAdvance && item && state.record.completedKeys.includes(item.key)) {
        scheduleAutoAdvance();
      }
    }
  }

  document.addEventListener("fictiontale-fictioncinema-render", renderCinema);
  document.addEventListener("click", handleReaderClick);
  document.addEventListener("change", handleReaderChange);
  document.addEventListener("input", handleReaderInput);
  document.addEventListener("keydown", handleReaderKeydown);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  root = document.querySelector("#fictioncinema-workspace");
})();
