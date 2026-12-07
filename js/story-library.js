(function () {
  "use strict";

  const STORIES_KEY = "FictionTales.stories.v1";
  const DELETED_KEY = "FictionTales.recently-deleted.v1";
  let pendingDeleteId = "";
  let viewMode = "grid";
  let lastOpenedStoryId = "";
  let pendingChapterIndex = -1;
  let chapterRenameOpener = null;
  let chapterDeleteOpener = null;
  let chapterRenameChapterId = "";
  let chapterDeleteChapterId = "";
  let writingResizeHandler = null;
  let pendingWritingFocusChapterId = "";
  let pendingWritingFocusRoute = "";
  let pendingWritingFocusTimer = 0;
  let writingEditorState = null;
  let writingPendingRoute = "";

  function clearWritingResizeHandler() {
    if (!writingResizeHandler) return;
    window.removeEventListener("resize", writingResizeHandler);
    writingResizeHandler = null;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function createId() {
    return "story-" + (globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));
  }

  function getProject() {
    const library = window.FictionTaleProjectLibrary;
    if (!library) return null;
    return library.getProjects().find(function (project) {
      return project.id === library.getActiveProjectId();
    }) || library.getProjects()[0] || null;
  }

  function readStories(project) {
    const library = window.FictionTaleProjectLibrary;
    const stories = project && library ? library.readProject(project.id, STORIES_KEY, []) : [];
    return Array.isArray(stories) ? stories.filter(function (story) {
      return story && typeof story === "object";
    }).map(normalizeStory) : [];
  }

  function normalizeStory(story) {
    const status = story.progress || story.status || "drafting";
    const normalized = {
      ...story,
      id: typeof story.id === "string" ? story.id : createId(),
      title: typeof story.title === "string" ? story.title : "Untitled story",
      summary: typeof story.summary === "string"
        ? story.summary
        : typeof story.description === "string" ? story.description : "",
      text: typeof story.text === "string" ? story.text : "",
      status: ["drafting", "outline", "paused", "complete"].includes(status) ? status : "drafting",
      progress: ["drafting", "outline", "paused", "complete"].includes(status) ? status : "drafting",
      chapterMeta: Array.isArray(story.chapterMeta) ? story.chapterMeta : [],
      tags: Array.isArray(story.tags) ? story.tags : [],
      cover: typeof story.cover === "string" ? story.cover : ""
    };
    ensureChapterIdentity(normalized);
    return normalized;
  }

  function writeStories(project, stories) {
    if (!project || !window.FictionTaleProjectLibrary) return false;
    const saved = window.FictionTaleProjectLibrary.writeProject(project.id, STORIES_KEY, stories);
    if (saved && window.FictionTaleProjectLibrary.touchProjectUpdated) {
      window.FictionTaleProjectLibrary.touchProjectUpdated(project.id);
    }
    return saved;
  }

  function readDeleted(project) {
    const library = window.FictionTaleProjectLibrary;
    const deleted = project && library ? library.readProject(project.id, DELETED_KEY, []) : [];
    return Array.isArray(deleted) ? deleted : [];
  }

  function writeDeleted(project, deleted) {
    if (!project || !window.FictionTaleProjectLibrary) return false;
    return window.FictionTaleProjectLibrary.writeProject(project.id, DELETED_KEY, deleted);
  }

  function countWords(text) {
    if (typeof text !== "string") return 0;
    const words = text.trim().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu);
    return words ? words.length : 0;
  }

  function countManuscriptWords(text) {
    const prose = String(text || "")
      .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
      .replace(/<\/?(?:u|s|del)>/gi, " ")
      .replace(/^(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, "")
      .replace(/^\s*(?:(?:\*\s*){3,}|-{3,}|_{3,})\s*$/gm, " ")
      .replace(/(\*\*|__|~~|\*|_)/g, " ");
    return countWords(prose);
  }

  function splitEditorBody(sectionText) {
    const heading = String(sectionText || "").match(/^#{1,2}[ \t]+[^\r\n]*(?:\r?\n|$)/);
    const body = heading ? sectionText.slice(heading[0].length) : String(sectionText || "");
    const leading = body.match(/^(?:\r?\n)+/)?.[0] || "";
    const afterLeading = body.slice(leading.length);
    const trailing = afterLeading.match(/(?:\r?\n)+$/)?.[0] || "";
    return {
      leading: leading,
      text: trailing ? afterLeading.slice(0, -trailing.length) : afterLeading,
      trailing: trailing
    };
  }

  function editorIsDirty(state) {
    return Boolean(state && state.draft !== state.saved);
  }

  function updateEditorStatus() {
    const state = writingEditorState;
    const details = document.querySelector("#story-details");
    if (!state || !details) return;
    const status = details.querySelector("[data-writing-save-status]");
    const wordCount = details.querySelector("[data-writing-word-count]");
    const saveButton = details.querySelector("[data-writing-save]");
    if (status) {
      const labels = {
        saved: "Saved",
        unsaved: "Unsaved changes",
        saving: "Saving…",
        error: "Save failed — your changes are still here"
      };
      status.textContent = labels[state.status] || labels.saved;
      status.dataset.state = state.status;
      status.setAttribute("role", state.status === "error" ? "alert" : "status");
    }
    if (wordCount) wordCount.textContent = countManuscriptWords(state.draft).toLocaleString();
    if (saveButton) saveButton.disabled = state.status === "saving" ||
      state.editable === false || !editorIsDirty(state);
    const undoButton = details.querySelector("[data-writing-undo]");
    const redoButton = details.querySelector("[data-writing-redo]");
    if (undoButton) undoButton.disabled = state.historyIndex <= 0;
    if (redoButton) redoButton.disabled = state.historyIndex >= state.history.length - 1;
  }

  function pushEditorHistory(state) {
    if (!state || !state.textarea) return;
    window.clearTimeout(state.historyTimer);
    const snapshot = {
      value: state.textarea.value,
      start: state.textarea.selectionStart,
      end: state.textarea.selectionEnd,
      direction: state.textarea.selectionDirection
    };
    const current = state.history[state.historyIndex];
    if (current && current.value === snapshot.value) {
      current.start = snapshot.start;
      current.end = snapshot.end;
      current.direction = snapshot.direction;
      return;
    }
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(snapshot);
    if (state.history.length > 80) state.history.shift();
    state.historyIndex = state.history.length - 1;
    updateEditorStatus();
  }

  function restoreEditorHistory(state, direction) {
    if (!state || !state.textarea) return;
    pushEditorHistory(state);
    const nextIndex = state.historyIndex + direction;
    if (nextIndex < 0 || nextIndex >= state.history.length) return;
    state.historyIndex = nextIndex;
    const snapshot = state.history[nextIndex];
    state.textarea.value = snapshot.value;
    state.textarea.setSelectionRange(snapshot.start, snapshot.end, snapshot.direction);
    state.draft = snapshot.value;
    state.status = editorIsDirty(state) ? "unsaved" : "saved";
    const preview = document.querySelector("[data-writing-preview]");
    if (preview) preview.innerHTML = renderManuscript(state.leading + state.draft + state.trailing);
    setEditorSelectionState(state.textarea);
    const error = document.querySelector("[data-writing-save-error]");
    if (error) {
      error.hidden = true;
      error.textContent = "";
    }
    state.errorMessage = "";
    updateEditorStatus();
  }

  function editorReplaceSelection(textarea, replacement, selectInserted) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    textarea.setRangeText(replacement, start, end, selectInserted ? "select" : "end");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function toggleInlineFormatting(textarea, open, close) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = textarea.value.slice(start, end);
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);
    const nestedBoldInsteadOfItalic = open === "*" && before.endsWith("**") && after.startsWith("**");
    const selectionIsWrapped = selected && before.endsWith(open) && after.startsWith(close) &&
      !nestedBoldInsteadOfItalic;
    if (selectionIsWrapped) {
      const wrapperStart = start - open.length;
      const wrapperEnd = end + close.length;
      textarea.setRangeText(selected, wrapperStart, wrapperEnd, "select");
      textarea.setSelectionRange(wrapperStart, wrapperStart + selected.length);
    } else if (selected && selected.startsWith(open) && selected.endsWith(close) &&
        selected.length >= open.length + close.length) {
      const inner = selected.slice(open.length, selected.length - close.length);
      textarea.setRangeText(inner, start, end, "select");
      textarea.setSelectionRange(start, start + inner.length);
    } else if (selected) {
      textarea.setRangeText(open + selected + close, start, end, "select");
      textarea.setSelectionRange(start + open.length, end + open.length);
    } else {
      const insertion = open + close;
      textarea.setRangeText(insertion, start, end, "end");
      textarea.setSelectionRange(start + open.length, start + open.length);
    }
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.focus();
  }

  function selectedLineRange(textarea) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const value = textarea.value;
    const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const nextBreak = value.indexOf("\n", end);
    const lineEnd = nextBreak === -1 ? value.length : nextBreak;
    return { start: lineStart, end: lineEnd, text: value.slice(lineStart, lineEnd) };
  }

  function toggleBlockFormatting(textarea, prefix, headingLevel, setHeading) {
    const range = selectedLineRange(textarea);
    const lines = range.text.split("\n");
    const headingPattern = /^#{3,6}[ \t]+/;
    const listPrefixPattern = /^(?:[-*+][ \t]+|\d+[.)][ \t]+)/;
    const requestedListPattern = prefix === "1. " ? /^\d+[.)][ \t]+/ : /^[-*+][ \t]+/;
    const allPrefixed = !setHeading && lines.every(function (line) {
      if (headingLevel) return headingPattern.test(line);
      if (prefix === "1. ") return requestedListPattern.test(line);
      if (prefix === "- ") return /^[-*+][ \t]+/.test(line);
      return line.startsWith(prefix);
    });
    const prefixLengths = [];
    const transformed = lines.map(function (line, index) {
      let previousPrefix = "";
      let nextPrefix = "";
      if (headingLevel || setHeading) {
        const heading = line.match(headingPattern);
        previousPrefix = heading ? heading[0] : "";
        const content = line.slice(previousPrefix.length);
        nextPrefix = setHeading
          ? (headingLevel > 0 ? "#".repeat(headingLevel) + " " : "")
          : (allPrefixed ? "" : "#".repeat(headingLevel) + " ");
        prefixLengths.push([previousPrefix.length, nextPrefix.length]);
        return nextPrefix + content;
      }
      const currentPrefix = prefix === "1. " || prefix === "- "
        ? (line.match(listPrefixPattern)?.[0] || "")
        : (line.startsWith(prefix) ? prefix : "");
      previousPrefix = currentPrefix;
      const content = line.slice(previousPrefix.length);
      nextPrefix = allPrefixed
        ? ""
        : prefix === "1. " ? (index + 1) + ". " : prefix;
      prefixLengths.push([previousPrefix.length, nextPrefix.length]);
      return nextPrefix + content;
    }).join("\n");
    const originalStart = textarea.selectionStart;
    const originalEnd = textarea.selectionEnd;
    function mapPosition(position) {
      let lineStart = range.start;
      let delta = 0;
      for (let index = 0; index < lines.length; index += 1) {
        const lineEnd = lineStart + lines[index].length;
        const oldPrefix = prefixLengths[index][0];
        const newPrefix = prefixLengths[index][1];
        if (position >= lineStart && position <= lineEnd) {
          const withinLine = position - lineStart;
          if (withinLine <= oldPrefix) return lineStart + delta + newPrefix;
          return position + delta + newPrefix - oldPrefix;
        }
        delta += newPrefix - oldPrefix;
        lineStart = lineEnd + 1;
      }
      return position + delta;
    }
    textarea.setRangeText(transformed, range.start, range.end, "select");
    textarea.setSelectionRange(mapPosition(originalStart), mapPosition(originalEnd));
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.focus();
  }

  function setEditorSelectionState(textarea) {
    const state = writingEditorState;
    if (!state || state.textarea !== textarea) return;
    state.selection = {
      start: textarea.selectionStart,
      end: textarea.selectionEnd,
      direction: textarea.selectionDirection
    };
    const selected = textarea.value.slice(state.selection.start, state.selection.end);
    const details = document.querySelector("#story-details");
    [
      ["bold", "**", "**"],
      ["italic", "*", "*"],
      ["underline", "<u>", "</u>"],
      ["strikethrough", "~~", "~~"]
    ].forEach(function (entry) {
      const button = details.querySelector('[data-writing-format="' + entry[0] + '"]');
      if (button) {
        const before = textarea.value.slice(0, state.selection.start);
        const after = textarea.value.slice(state.selection.end);
        const nestedBoldInsteadOfItalic = entry[0] === "italic" &&
          before.endsWith("**") && after.startsWith("**");
        const selectedWrapped = Boolean(selected && selected.startsWith(entry[1]) &&
          selected.endsWith(entry[2]));
        const surroundingWrapped = Boolean(selected && before.endsWith(entry[1]) &&
          after.startsWith(entry[2]) && !nestedBoldInsteadOfItalic);
        button.setAttribute("aria-pressed", String(selectedWrapped || surroundingWrapped));
      }
    });
    const line = selectedLineRange(textarea).text;
    [
      ["quote", /^>\s?/],
      ["unordered-list", /^[-*+]\s+/],
      ["ordered-list", /^\d+[.)]\s+/]
    ].forEach(function (entry) {
      const button = details.querySelector('[data-writing-format="' + entry[0] + '"]');
      if (button) button.setAttribute("aria-pressed", String(entry[1].test(line)));
    });
    const heading = line.match(/^(#{3,6})[ \t]+/);
    const headingSelect = details.querySelector("[data-writing-heading]");
    if (headingSelect) headingSelect.value = heading ? String(heading[1].length) : "";
  }

  async function persistEditorDraft(state) {
    if (!state || !editorIsDirty(state)) return true;
    if (state.editable === false) {
      state.status = "error";
      state.errorMessage = "This manuscript's chapter headings do not match its saved chapter records.";
      updateEditorStatus();
      return false;
    }
    state.status = "saving";
    updateEditorStatus();
    const project = getProject();
    if (!project || project.id !== state.projectId) {
      state.status = "error";
      updateEditorStatus();
      return false;
    }
    try {
      const stories = readStories(project);
      const story = stories.find(function (entry) { return entry.id === state.storyId; });
      if (!story) throw new Error("The story is no longer available.");
      const views = getChapterViews(story);
      const chapter = views.find(function (view) { return view.chapterId === state.chapterId; });
      if (!chapter || !chapter.extracted) throw new Error("This chapter is no longer available.");
      const heading = String(chapter.sectionText || "").match(/^#{1,2}[ \t]+[^\r\n]*(?:\r?\n|$)/);
      const headingLine = heading ? heading[0] : chapter.headingPrefix + " " + chapter.title + "\n";
      chapter.sectionText = headingLine + state.leading + state.draft + state.trailing;
      story.text = reconstructManuscript(story, views);
      story.updatedAt = new Date().toISOString();
      story.chapterMeta = (Array.isArray(story.chapterMeta) ? story.chapterMeta : []).map(function (meta) {
        return meta && meta.chapterId === state.chapterId
          ? { ...meta, updatedAt: story.updatedAt }
          : meta;
      });
      if (!writeStories(project, stories)) throw new Error("Browser storage rejected the manuscript save.");
      const storage = window.FictionTaleStorage;
      if (storage && typeof storage.flush === "function") await storage.flush();
      const key = "FictionTales.projects." + project.id + ".stories.v1";
      if (storage && typeof storage.verify === "function" &&
          !(await storage.verify(key, stories))) {
        throw new Error("The saved manuscript could not be verified in browser storage.");
      }
      state.saved = state.draft;
      state.status = "saved";
      state.errorMessage = "";
      const errorMessage = document.querySelector("[data-writing-save-error]");
      if (errorMessage) {
        errorMessage.textContent = "";
        errorMessage.hidden = true;
      }
      updateEditorStatus();
      return true;
    } catch (error) {
      console.error("Could not save the manuscript.", error);
      state.status = "error";
      state.errorMessage = error instanceof Error ? error.message : String(error);
      updateEditorStatus();
      const message = document.querySelector("[data-writing-save-error]");
      if (message) {
        message.textContent = state.errorMessage + " Your manuscript changes remain in the editor; retry Save or copy your text before leaving.";
        message.hidden = false;
      }
      return false;
    }
  }

  function openUnsavedChangesDialog(nextRoute) {
    const dialog = document.querySelector("[data-writing-unsaved-dialog]");
    if (!dialog || !writingEditorState || dialog.open) return;
    writingPendingRoute = nextRoute;
    writingEditorState.dialogOpener = document.activeElement;
    dialog.showModal();
    dialog.querySelector("[data-writing-save-and-leave]").focus();
  }

  function formatStatus(status) {
    return {
      drafting: "Drafting",
      outline: "Outlining",
      paused: "Paused",
      complete: "Complete"
    }[status] || "Drafting";
  }

  function dateLabel(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
  }

  function storyCover(project, story) {
    if (story.cover) return story.cover;
    if (project) {
      const cover = window.FictionTaleProjectLibrary.getProjectCover(project);
      if (cover && !cover.endsWith("CreativeStudio-banner.png")) return cover;
    }
    return "";
  }

  function coverMarkup(project, story, className) {
    const cover = storyCover(project, story);
    if (cover) {
      return '<div class="' + className + '"><img src="' + escapeHtml(cover) +
        '" alt="" loading="lazy"><span class="story-cover-vignette"></span></div>';
    }
    return '<div class="' + className + ' story-cover-fallback" aria-hidden="true"><span>f.</span></div>';
  }

  function chapterCount(story) {
    return getChapterViews(story).length;
  }

  function ensureChapterIdentity(story) {
    const extracted = extractChapterSections(story.text || "");
    const originalMetadata = Array.isArray(story.chapterMeta) ? story.chapterMeta : [];
    const sectionCount = extracted.sections.length || originalMetadata.length;
    const migrationPending = story.chapterIdentityMigrationRequired === true;
    let metadata = originalMetadata.map(function (meta, index) {
      const copy = meta && typeof meta === "object" ? { ...meta } : {};
      const existingId = typeof copy.chapterId === "string" && copy.chapterId.trim()
        ? copy.chapterId
        : "";
      return {
        ...copy,
        chapterId: existingId || "legacy-" + story.id + "-position-" + (index + 1),
        position: Number.isInteger(copy.position) ? copy.position : index + 1
      };
    });

    while (metadata.length < sectionCount) {
      const position = metadata.length + 1;
      metadata.push({
        chapterId: "legacy-" + story.id + "-position-" + position,
        title: extracted.sections[position - 1]?.title || "Untitled chapter",
        summary: "",
        status: "drafting",
        position: position
      });
    }

    const titleCounts = new Map();
    metadata.forEach(function (meta) {
      const title = typeof meta.title === "string" ? meta.title : "";
      titleCounts.set(title, (titleCounts.get(title) || 0) + 1);
    });
    const ambiguousDuplicates = Array.from(titleCounts.values()).some(function (count) { return count > 1; });
    const positionMismatch = originalMetadata.length !== sectionCount;
    const needsMigration = migrationPending || originalMetadata.some(function (meta) {
      return !meta || typeof meta.chapterId !== "string" || !meta.chapterId.trim();
    }) || positionMismatch;

    if (needsMigration) {
      if (!Array.isArray(story.chapterIdentityBackup)) {
        story.chapterIdentityBackup = originalMetadata.map(function (meta) {
          return meta && typeof meta === "object" ? { ...meta } : meta;
        });
      }
      story.chapterIdentityStatus = ambiguousDuplicates
        ? "ambiguous-legacy-position-migration"
        : "legacy-position-migration";
      story.chapterIdentityMigrationRequired = true;
    } else {
      story.chapterIdentityMigrationRequired = false;
    }

    story.chapterMeta = metadata;
    return needsMigration;
  }

  function createChapterId() {
    return "chapter-" + (globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2));
  }

  function extractChapterSections(text) {
    if (typeof text !== "string" || !text) return { prefix: text || "", sections: [] };
    const matches = Array.from(text.matchAll(/^(#{1,2})[ \t]+(.+?)\r?$/gm));
    if (!matches.length) return { prefix: text, sections: [] };
    const boundaries = [];
    for (let i = 1; i < matches.length; i += 1) {
      const before = text.slice(0, matches[i].index);
      const separator = before.match(/(?:\r?\n)+$/)?.[0] || "";
      boundaries.push(separator);
    }
    const defaultBoundary = boundaries.find(function (separator) { return separator.length > 0; }) || "\n";
    const sections = matches.map(function (match, index) {
      const start = match.index;
      const end = index + 1 < matches.length ? matches[index + 1].index : text.length;
      let sectionText = text.slice(start, end);
      let separatorBefore = index === 0 ? "" : (boundaries[index - 1] || defaultBoundary);
      if (index + 1 < matches.length) {
        const trailing = sectionText.match(/(?:\r?\n)+$/)?.[0] || "";
        if (trailing) sectionText = sectionText.slice(0, -trailing.length);
      }
      return {
        headingPrefix: match[1],
        title: match[2].trim(),
        sectionText: sectionText,
        separatorBefore: separatorBefore,
        trailingSeparator: index + 1 === matches.length ? "" : "",
        start: start,
        end: end
      };
    });
    return {
      prefix: text.slice(0, matches[0].index),
      defaultBoundary: defaultBoundary,
      sections: sections
    };
  }

  function getChapterViews(story) {
    ensureChapterIdentity(story);
    const extracted = extractChapterSections(story.text || "");
    const metadata = Array.isArray(story.chapterMeta) ? story.chapterMeta : [];
    const views = extracted.sections.map(function (section, index) {
      const metaIndex = index;
      const meta = metadata[metaIndex] || {
        chapterId: "legacy-" + story.id + "-position-" + (index + 1),
        title: section.title,
        summary: "",
        status: "drafting",
        position: index + 1
      };
      return {
        index: index,
        title: section.title,
        sectionText: section.sectionText,
        headingPrefix: section.headingPrefix,
        separatorBefore: section.separatorBefore,
        chapterId: meta.chapterId,
        meta: meta,
        metaIndex: metaIndex,
        extracted: true
      };
    });

    if (views.length) return views;
    if (metadata.length) {
      return metadata.map(function (meta, index) {
        return {
          index: index,
          title: typeof meta.title === "string" ? meta.title : "Untitled chapter",
          sectionText: "",
          headingPrefix: "##",
          meta: meta,
          metaIndex: index,
          extracted: false
        };
      });
    }
    return [];
  }

  function reconstructManuscript(story, views) {
    const extracted = extractChapterSections(story.text || "");
    if (!extracted.sections.length) return story.text || "";
    return serializeChapterSections(extracted.prefix, extracted.defaultBoundary, views);
  }

  function serializeChapterSections(prefix, defaultBoundary, views) {
    let serialized = typeof prefix === "string" ? prefix : "";
    views.forEach(function (view, index) {
      if (index > 0) {
        const boundary = view.separatorBefore || defaultBoundary || "\n";
        serialized += boundary;
      }
      let sectionText = view.sectionText || "";
      if (index > 0) {
        sectionText = sectionText.replace(/^(?:\r?\n)+/, "");
      }
      serialized += sectionText;
    });
    return serialized;
  }

  function updateChapterMetadata(story, views) {
    const metadata = Array.isArray(story.chapterMeta) ? [...story.chapterMeta] : [];
    if (views.length && views.some(function (view) { return view.extracted; })) {
      return views.map(function (view, index) {
        const meta = view.meta && typeof view.meta === "object" ? { ...view.meta } : {};
        return {
          ...meta,
          title: view.title,
          position: index + 1,
          updatedAt: meta.updatedAt || story.updatedAt || new Date().toISOString()
        };
      });
    }
    return views.map(function (view, index) {
      const meta = view.meta && typeof view.meta === "object" ? { ...view.meta } : {};
      return { ...meta, title: view.title, position: index + 1, updatedAt: meta.updatedAt || "" };
    });
  }

  function replaceStory(project, story) {
    const stories = readStories(project);
    const updated = stories.map(function (entry) {
      return entry.id === story.id ? story : entry;
    });
    return writeStories(project, updated);
  }

  function renderChapterManagement(project, story) {
    const details = document.querySelector("#story-details");
    if (!details) return;
    const chapters = getChapterViews(story);
    const deleted = Array.isArray(story.deletedChapters) ? story.deletedChapters : [];
    const rows = chapters.map(function (chapter, index) {
      const meta = chapter.meta || {};
      const words = countWords(chapter.sectionText);
      const summary = meta.summary || "";
      const status = formatStatus(meta.status || "drafting");
      return '<li class="chapter-row" data-chapter-index="' + index + '" data-chapter-id="' + escapeHtml(chapter.chapterId || "") + '">' +
        '<span class="chapter-position">' + String(index + 1).padStart(2, "0") + '</span>' +
        '<div class="chapter-row-main">' +
        '<h3>' + escapeHtml(chapter.title || "Untitled chapter") + '</h3>' +
        (summary ? '<p>' + escapeHtml(summary) + '</p>' : "") +
        '<div class="chapter-row-meta"><span>' + escapeHtml(status) + '</span>' +
        (words ? '<span>' + words.toLocaleString() + ' words</span>' : "") +
        (meta.updatedAt ? '<span>Updated ' + escapeHtml(dateLabel(meta.updatedAt)) + '</span>' : "") +
        '</div></div>' +
        '<div class="chapter-row-actions">' +
        '<button class="chapter-icon-button" type="button" data-chapter-up="' + index + '" data-chapter-id="' + escapeHtml(chapter.chapterId || "") + '" ' +
        (index === 0 ? 'disabled' : '') + ' aria-label="Move chapter up">↑</button>' +
        '<button class="chapter-icon-button" type="button" data-chapter-down="' + index + '" data-chapter-id="' + escapeHtml(chapter.chapterId || "") + '" ' +
        (index === chapters.length - 1 ? 'disabled' : '') + ' aria-label="Move chapter down">↓</button>' +
        '<button class="chapter-icon-button" type="button" data-chapter-rename="' + index + '" data-chapter-id="' + escapeHtml(chapter.chapterId || "") + '" aria-label="Rename chapter">Edit</button>' +
        '<button class="chapter-icon-button" type="button" data-chapter-duplicate="' + index + '" aria-label="Duplicate chapter">Copy</button>' +
        '<button class="chapter-icon-button chapter-delete-button" type="button" data-chapter-delete="' + index + '" data-chapter-id="' + escapeHtml(chapter.chapterId || "") + '" aria-label="Delete chapter">Delete</button>' +
        '<a class="chapter-entry-button" href="' + writingWorkspaceRoute(story.id, chapter.chapterId) + '">Open Writing Workspace</a>' +
        '</div></li>';
    }).join("");

    const deletedRows = deleted.map(function (entry, index) {
      const meta = entry.meta || {};
      return '<li class="chapter-deleted-row">' +
        '<div><strong>' + escapeHtml(meta.title || entry.title || "Untitled chapter") + '</strong>' +
        (entry.deletedAt ? '<small>Deleted ' + escapeHtml(dateLabel(entry.deletedAt)) + '</small>' : "") +
        '</div><button class="button button-secondary" type="button" data-chapter-restore="' + index + '">Restore</button></li>';
    }).join("");

    details.innerHTML =
      '<a class="story-back-link" href="#project-stories/' + encodeURIComponent(story.id) + '">← Back to Story Details</a>' +
      '<header class="chapter-management-header">' +
      '<div><p class="story-featured-label">Chapter Management</p>' +
      '<h1 id="chapter-management-title" tabindex="-1">' + escapeHtml(story.title) + '</h1>' +
      '<p>' + chapters.length + ' chapter' + (chapters.length === 1 ? "" : "s") + '</p></div>' +
      '<button class="button button-primary" id="chapter-create-open" type="button">New chapter</button>' +
      '</header>' +
      (chapters.length
        ? '<ol class="chapter-management-list">' + rows + '</ol>'
        : '<div class="chapter-empty-state"><span aria-hidden="true">§</span><h2>No chapters yet</h2>' +
          '<p>Create the first chapter heading in this manuscript.</p>' +
          '<button class="button button-primary" type="button" data-chapter-create>Create Chapter</button></div>') +
      (deleted.length
        ? '<section class="chapter-deleted-section" aria-labelledby="chapter-deleted-title"><h2 id="chapter-deleted-title">Recently Deleted Chapters</h2>' +
          '<ul>' + deletedRows + '</ul></section>'
        : "");
  }

  let pendingChapterStoryId = "";

  function openChapterCreateDialog() {
    const dialog = document.querySelector("#chapter-create-dialog");
    if (!dialog) return;
    dialog.querySelector("form").reset();
    dialog.querySelector("#chapter-create-status").value = "draft";
    dialog.showModal();
    window.setTimeout(function () {
      dialog.querySelector("#chapter-create-title-input").focus();
    }, 0);
  }

  function createChapter(event) {
    event.preventDefault();
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === selectedStoryId(); });
    if (!project || !story) return;
    const titleInput = document.querySelector("#chapter-create-title-input");
    const summaryInput = document.querySelector("#chapter-create-summary");
    const statusInput = document.querySelector("#chapter-create-status");
    const title = titleInput.value.trim();
    if (!title) {
      titleInput.setCustomValidity("Enter a chapter title.");
      titleInput.reportValidity();
      return;
    }
    titleInput.setCustomValidity("");
    const now = new Date().toISOString();
    const views = getChapterViews(story);
    const meta = {
      chapterId: createChapterId(),
      title: title,
      summary: summaryInput.value.trim(),
      status: statusInput.value,
      position: views.length + 1,
      updatedAt: now
    };
    const newSection = "## " + title + "\n\n";
    const needsSeparator = story.text && !story.text.endsWith("\n");
    story.text = (story.text || "") + (needsSeparator ? "\n\n" : story.text ? "\n" : "") + newSection;
    story.chapterMeta = [...(Array.isArray(story.chapterMeta) ? story.chapterMeta : []), meta];
    story.updatedAt = now;
    if (!replaceStory(project, story)) {
      showStatus("The chapter could not be saved. Check browser storage.");
      return;
    }
    closeDialog(document.querySelector("#chapter-create-dialog"));
    render();
    showStatus('Created "' + title + '".');
  }

  function openChapterRenameDialog(index) {
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === selectedStoryId(); });
    if (!story) return;
    const chapters = getChapterViews(story);
    const chapter = chapters[index];
    if (!chapter) return;
    pendingChapterIndex = index;
    pendingChapterStoryId = story.id;
    chapterRenameOpener = document.activeElement &&
      document.activeElement.matches("[data-chapter-rename]")
      ? document.activeElement
      : null;
    chapterRenameChapterId = chapter.chapterId || "";
    const input = document.querySelector("#chapter-rename-title-input");
    input.value = chapter.title;
    document.querySelector("#chapter-rename-summary").textContent =
      "Rename this chapter without changing its serialized manuscript content.";
    document.querySelector("#chapter-rename-dialog").showModal();
    window.setTimeout(function () { input.focus(); input.select(); }, 0);
  }

  function renameChapter(event) {
    event.preventDefault();
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === pendingChapterStoryId; });
    if (!story || pendingChapterIndex < 0) return;
    const titleInput = document.querySelector("#chapter-rename-title-input");
    const title = titleInput.value.trim();
    if (!title) {
      titleInput.setCustomValidity("Enter a chapter title.");
      titleInput.reportValidity();
      return;
    }
    titleInput.setCustomValidity("");
    const views = getChapterViews(story);
    const chapter = views[pendingChapterIndex];
    if (!chapter) return;
    if (chapter.extracted) {
      chapter.sectionText = chapter.sectionText.replace(
        /^(#{1,6})[ \t]+[^\r\n]*$/m,
        "$1 " + title
      );
      chapter.title = title;
    }
    story.text = reconstructManuscript(story, views);
    story.chapterMeta = updateChapterMetadata(story, views);
    story.updatedAt = new Date().toISOString();
    if (!replaceStory(project, story)) {
      showStatus("The chapter could not be renamed. Check browser storage.");
      return;
    }
    pendingChapterIndex = -1;
    closeDialog(document.querySelector("#chapter-rename-dialog"));
    render();
    showStatus('Renamed chapter to "' + title + '".');
  }

  function moveChapter(index, offset) {
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === selectedStoryId(); });
    if (!story) return;
    const views = getChapterViews(story);
    const nextIndex = index + offset;
    if (nextIndex < 0 || nextIndex >= views.length) return;
    const [moved] = views.splice(index, 1);
    const movedChapterId = moved.chapterId;
    const preferredAction = offset < 0 ? "up" : "down";
    views.splice(nextIndex, 0, moved);
    story.text = reconstructManuscript(story, views);
    story.chapterMeta = updateChapterMetadata(story, views);
    story.updatedAt = new Date().toISOString();
    if (!replaceStory(project, story)) {
      showStatus("The chapter could not be reordered. Check browser storage.");
      return;
    }
    render();
    showStatus("Chapter order updated.");
    window.requestAnimationFrame(function () {
      const movedRow = Array.from(document.querySelectorAll(".chapter-row"))
        .find(function (row) { return row.dataset.chapterId === movedChapterId; });
      if (!movedRow) return;
      let target = movedRow.querySelector('[data-chapter-' + preferredAction + ']:not([disabled])');
      if (!target) {
        target = movedRow.querySelector('[data-chapter-up]:not([disabled])') ||
          movedRow.querySelector('[data-chapter-down]:not([disabled])') ||
          movedRow.querySelector("[data-chapter-rename]");
      }
      if (target) target.focus();
    });
  }

  function duplicateChapter(index) {
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === selectedStoryId(); });
    if (!story) return;
    const views = getChapterViews(story);
    const chapter = views[index];
    if (!chapter) return;
    const copyTitle = chapter.title + " (Copy)";
    const now = new Date().toISOString();
    let copiedSection = "";
    if (chapter.extracted) {
      copiedSection = chapter.sectionText.replace(
        /^(#{1,6})[ \t]+[^\r\n]*$/m,
        "$1 " + copyTitle
      );
      if (!copiedSection.endsWith("\n")) copiedSection += "\n";
    }
    const copiedMeta = {
      ...(chapter.meta && typeof chapter.meta === "object" ? chapter.meta : {}),
      title: copyTitle,
      chapterId: createChapterId(),
      position: index + 2,
      updatedAt: now
    };
    delete copiedMeta.chapterIdBackup;
    if (chapter.extracted) {
      const extracted = extractChapterSections(story.text || "");
      const newSections = [...extracted.sections];
      newSections.splice(index + 1, 0, {
        headingPrefix: chapter.headingPrefix,
        title: copyTitle,
        sectionText: copiedSection.replace(/(?:\r?\n)+$/, ""),
        separatorBefore: chapter.separatorBefore || extracted.defaultBoundary || "\n"
      });
      story.text = serializeChapterSections(extracted.prefix, extracted.defaultBoundary, newSections);
    } else {
      const heading = "## " + copyTitle + "\n\n";
      const needsSeparator = story.text && !story.text.endsWith("\n");
      story.text = (story.text || "") + (needsSeparator ? "\n\n" : story.text ? "\n" : "") + heading;
    }

    const metadata = Array.isArray(story.chapterMeta) ? [...story.chapterMeta] : [];
    const originalMetaIndex = chapter.metaIndex;
    if (originalMetaIndex >= 0) {
      metadata.splice(originalMetaIndex + 1, 0, copiedMeta);
    } else {
      metadata.push(copiedMeta);
    }
    story.chapterMeta = metadata.map(function (meta, metaIndex) {
      return { ...meta, position: metaIndex + 1 };
    });
    story.updatedAt = now;
    if (!replaceStory(project, story)) {
      showStatus("The chapter could not be duplicated. Check browser storage.");
      return;
    }
    render();
    showStatus('Duplicated chapter as "' + copyTitle + '".');
  }

  function openChapterDeleteDialog(index) {
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === selectedStoryId(); });
    if (!story) return;
    const chapter = getChapterViews(story)[index];
    if (!chapter) return;
    pendingChapterIndex = index;
    pendingChapterStoryId = story.id;
    chapterDeleteOpener = document.activeElement &&
      document.activeElement.matches("[data-chapter-delete]")
      ? document.activeElement
      : null;
    chapterDeleteChapterId = chapter.chapterId || "";
    document.querySelector("#chapter-delete-summary").textContent =
      '"' + chapter.title + '" will be moved to Recently Deleted Chapters. Its prose and metadata will be preserved.';
    document.querySelector("#chapter-delete-dialog").showModal();
  }

  function deleteChapter() {
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === pendingChapterStoryId; });
    if (!story || pendingChapterIndex < 0) return;
    const views = getChapterViews(story);
    const chapter = views[pendingChapterIndex];
    if (!chapter) return;
    const now = new Date().toISOString();
    const deleted = Array.isArray(story.deletedChapters) ? [...story.deletedChapters] : [];
    deleted.unshift({
      title: chapter.title,
      meta: { ...(chapter.meta || {}), title: chapter.title, position: pendingChapterIndex + 1 },
      sectionText: chapter.sectionText,
      extracted: chapter.extracted,
      originalPosition: pendingChapterIndex,
      deletedAt: now
    });
    views.splice(pendingChapterIndex, 1);
    story.text = reconstructManuscript(story, views);
    story.chapterMeta = updateChapterMetadata(story, views);
    story.deletedChapters = deleted;
    story.updatedAt = now;
    if (!replaceStory(project, story)) {
      showStatus("The chapter could not be deleted. Check browser storage.");
      return;
    }
    pendingChapterIndex = -1;
    closeDialog(document.querySelector("#chapter-delete-dialog"));
    render();
    showStatus("Chapter moved to Recently Deleted.");
  }

  function restoreDeletedChapter(index) {
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === selectedStoryId(); });
    if (!story) return;
    const deleted = Array.isArray(story.deletedChapters) ? [...story.deletedChapters] : [];
    const entry = deleted[index];
    if (!entry) return;
    const views = getChapterViews(story);
    const position = Math.min(Number.isInteger(entry.originalPosition) ? entry.originalPosition : views.length, views.length);
    if (entry.extracted && entry.sectionText) {
      const extracted = extractChapterSections(story.text || "");
      const sections = [...extracted.sections];
      sections.splice(position, 0, {
        headingPrefix: entry.sectionText.match(/^#{1,6}/)?.[0] || "##",
        title: entry.title || entry.meta?.title || "Untitled chapter",
        sectionText: entry.sectionText
      });
      story.text = extracted.prefix + sections.map(function (section) { return section.sectionText; }).join("");
    } else {
      // Metadata-only legacy chapters have no heading in the manuscript.
      // Restore metadata without modifying the serialized prose.
    }

    const meta = { ...(entry.meta || {}), title: entry.title || entry.meta?.title || "Untitled chapter" };
    const metadata = Array.isArray(story.chapterMeta) ? [...story.chapterMeta] : [];
    metadata.splice(position, 0, meta);
    story.chapterMeta = metadata.map(function (item, metaIndex) {
      return { ...item, position: metaIndex + 1 };
    });
    deleted.splice(index, 1);
    story.deletedChapters = deleted;
    story.updatedAt = new Date().toISOString();
    if (!replaceStory(project, story)) {
      showStatus("The chapter could not be restored. Check browser storage.");
      return;
    }
    render();
    showStatus("Chapter restored.");
  }

  function storyStatus(story) {
    return ["drafting", "outline", "paused", "complete"].includes(story.progress)
      ? story.progress
      : ["drafting", "outline", "paused", "complete"].includes(story.status)
      ? story.status
      : "drafting";
  }

  function isStoriesRoute() {
    return location.hash === "#project-stories" || location.hash.startsWith("#project-stories/");
  }

  function selectedStoryId() {
    if (!location.hash.startsWith("#project-stories/")) return "";
    const remainder = location.hash.slice("#project-stories/".length);
    return decodeURIComponent(remainder.split("/")[0] || "");
  }

  function isChapterManagementRoute() {
    return location.hash.startsWith("#project-stories/" + encodeURIComponent(selectedStoryId()) + "/chapters");
  }

  function isWritingWorkspaceRoute() {
    return location.hash.split("/")[2] === "writing";
  }

  function writingWorkspaceRoute(storyId, chapterId) {
    return "#project-stories/" + encodeURIComponent(storyId) + "/writing/" + encodeURIComponent(chapterId);
  }

  function selectedChapterId() {
    const parts = location.hash.split("/");
    return parts[3] ? decodeURIComponent(parts[3]) : "";
  }

  function safeImageSource(source) {
    const value = String(source || "").trim();
    if (/^data:image\/(?:png|jpe?g|gif|webp|svg\+xml);base64,/i.test(value)) return value;
    if (/^blob:/i.test(value)) return value;
    try {
      const url = new URL(value, location.href);
      return url.origin === location.origin && (url.protocol === "http:" || url.protocol === "https:")
        ? value
        : "";
    } catch (error) {
      return "";
    }
  }

  function renderInlineManuscript(text) {
    const imagePattern = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
    const parts = [];
    let cursor = 0;
    let match;
    while ((match = imagePattern.exec(text)) !== null) {
      parts.push(formatInlineText(text.slice(cursor, match.index)));
      const source = safeImageSource(match[2]);
      if (source) {
        parts.push('<img src="' + escapeHtml(source) + '" alt="' + escapeHtml(match[1]) +
          '" loading="lazy" referrerpolicy="no-referrer">');
      } else {
        parts.push(escapeHtml(match[0]));
      }
      cursor = imagePattern.lastIndex;
    }
    parts.push(formatInlineText(text.slice(cursor)));
    return parts.join("");
  }

  function formatInlineText(text) {
    const allowedTagPattern = /<\/?(?:u|s|del)>/gi;
    const allowedTags = [];
    const marked = String(text).replace(allowedTagPattern, function (tag) {
      const token = "FTALLOWEDTAG" + allowedTags.length + "TOKEN";
      allowedTags.push(tag.toLowerCase().replace(/^<s>/, "<del>").replace(/^<\/s>/, "</del>"));
      return token;
    });
    const escaped = escapeHtml(marked);
    return escaped
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/__(.+?)__/g, "<strong>$1</strong>")
      .replace(/~~(.+?)~~/g, "<del>$1</del>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/(^|[^\\])_(.+?)_(?!\w)/g, "$1<em>$2</em>")
      .replace(/FTALLOWEDTAG(\d+)TOKEN/g, function (token, index) {
        return allowedTags[Number(index)] || token;
      });
  }

  function renderManuscript(text) {
    const lines = String(text || "").split(/\r?\n/);
    const output = [];
    let paragraph = [];
    let quote = [];
    let listType = "";
    let listItems = [];

    function flushParagraph() {
      if (!paragraph.length) return;
      output.push("<p>" + paragraph.map(renderInlineManuscript).join("<br>") + "</p>");
      paragraph = [];
    }

    function flushQuote() {
      if (!quote.length) return;
      output.push("<blockquote><p>" + quote.map(renderInlineManuscript).join("<br>") + "</p></blockquote>");
      quote = [];
    }

    function flushList() {
      if (!listItems.length) return;
      output.push("<" + listType + ">" + listItems.map(function (item) {
        return "<li>" + renderInlineManuscript(item) + "</li>";
      }).join("") + "</" + listType + ">");
      listItems = [];
      listType = "";
    }

    lines.forEach(function (line) {
      const heading = line.match(/^(#{1,6})[ \t]+(.+?)\s*$/);
      const listItem = line.match(/^\s*(?:(-|\*|\+)|(\d+)[.)])\s+(.+)$/);
      const quoteLine = line.match(/^\s*>\s?(.*)$/);
      if (!line.trim()) {
        flushParagraph();
        flushQuote();
        flushList();
        return;
      }
      if (/^\s*(?:(?:\*\s*){3,}|-{3,}|_{3,})\s*$/.test(line)) {
        flushParagraph();
        flushQuote();
        flushList();
        output.push('<hr class="writing-scene-break" aria-label="Scene break">');
        return;
      }
      if (heading) {
        flushParagraph();
        flushQuote();
        flushList();
        const level = heading[1].length;
        output.push("<h" + level + ">" + renderInlineManuscript(heading[2]) + "</h" + level + ">");
        return;
      }
      if (quoteLine) {
        flushParagraph();
        flushList();
        quote.push(quoteLine[1]);
        return;
      }
      if (listItem) {
        flushParagraph();
        flushQuote();
        const nextType = listItem[2] ? "ol" : "ul";
        if (listType && listType !== nextType) flushList();
        listType = nextType;
        listItems.push(listItem[3]);
        return;
      }
      flushQuote();
      flushList();
      paragraph.push(line);
    });

    flushParagraph();
    flushQuote();
    flushList();
    return output.join("");
  }

  function renderWritingWorkspace(project, story) {
    const details = document.querySelector("#story-details");
    if (!details) return;
    document.querySelector("#story-library")?.classList.add("is-writing-workspace-route");
    clearWritingResizeHandler();
    const activeChapterId = details.contains(document.activeElement)
      ? document.activeElement.getAttribute("data-writing-chapter-id")
      : "";
    const pendingChapterFocus = pendingWritingFocusRoute === location.hash
      ? pendingWritingFocusChapterId
      : "";
    const focusedChapterId = pendingChapterFocus || activeChapterId;
    const chapters = getChapterViews(story);
    const selected = chapters.find(function (chapter) {
      return chapter.chapterId === selectedChapterId();
    }) || chapters[0] || null;
    const boundaryMismatch = Boolean(selected &&
      (!selected.extracted || (Array.isArray(story.chapterMeta) &&
      story.chapterMeta.length !== chapters.length)));
    const compactLayout = window.matchMedia("(max-width: 1100px)").matches;
    const mobileLayout = window.matchMedia("(max-width: 768px)").matches;
    let navigationOpen = (Boolean(pendingChapterFocus) && mobileLayout) || !mobileLayout;
    let inspectorOpen = !compactLayout;
    let focusMode = false;
    let restorePanels = { navigation: navigationOpen, inspector: inspectorOpen };
    if (selected) {
      const stateMatches = writingEditorState &&
        writingEditorState.projectId === project.id &&
        writingEditorState.storyId === story.id &&
        writingEditorState.chapterId === selected.chapterId;
      if (!stateMatches) {
        const body = splitEditorBody(selected.sectionText);
        writingEditorState = {
          projectId: project.id,
          storyId: story.id,
          chapterId: selected.chapterId,
          route: location.hash,
          leading: body.leading,
          trailing: body.trailing,
          saved: body.text,
          draft: body.text,
          status: "saved",
          editable: !boundaryMismatch,
          selection: { start: 0, end: 0, direction: "none" },
          history: [],
          historyIndex: -1,
          historyTimer: 0,
          textarea: null
        };
        writingEditorState.history.push({ value: body.text, start: 0, end: 0, direction: "none" });
        writingEditorState.historyIndex = 0;
      }
      writingEditorState.route = location.hash;
    } else {
      writingEditorState = null;
    }
    const storyRoute = "#project-stories/" + encodeURIComponent(story.id);
    const chapterRows = chapters.map(function (chapter, index) {
      const active = selected && selected.chapterId === chapter.chapterId;
      return '<li><a class="writing-chapter-link' + (active ? ' is-active' : '') +
        '" href="' + writingWorkspaceRoute(story.id, chapter.chapterId) + '"' +
        (active ? ' aria-current="page"' : '') + ' data-writing-chapter-id="' +
        escapeHtml(chapter.chapterId) + '"><span>' + String(index + 1).padStart(2, "0") +
        '</span><span>' + escapeHtml(chapter.title || "Untitled chapter") + '</span></a></li>';
    }).join("");
    const metadata = selected && selected.meta ? selected.meta : {};
    if (writingEditorState) writingEditorState.editable = !boundaryMismatch;
    const metadataRows = selected ? [
      ["Position", String(selected.index + 1) + " of " + chapters.length],
      ["Summary", typeof metadata.summary === "string" ? metadata.summary : ""],
      ["Status", typeof metadata.status === "string" && metadata.status ? formatStatus(metadata.status) : ""],
      ["Timeline", typeof metadata.timelinePoint === "string" ? metadata.timelinePoint : ""],
      ["Point of view", typeof metadata.povCharacter === "string" ? metadata.povCharacter : ""],
      ["Place", typeof metadata.place === "string" ? metadata.place : ""],
      ["Updated", dateLabel(metadata.updatedAt)]
    ].filter(function (entry) { return entry[1]; }).map(function (entry) {
      return '<div><dt>' + escapeHtml(entry[0]) + '</dt><dd>' + escapeHtml(entry[1]) + '</dd></div>';
    }).join("") : "";

    details.innerHTML =
      '<section class="writing-workspace" data-nav-open="' + navigationOpen +
      '" data-inspector-open="' + inspectorOpen + '" data-focus-mode="false" aria-label="Writing workspace">' +
      '<header class="writing-toolbar">' +
      '<div class="writing-toolbar-context"><a class="story-back-link" href="' + storyRoute +
      '">← Story Details</a><p class="story-library-eyebrow">The Manuscript Atelier</p>' +
      '<h1>' + escapeHtml(story.title) + '</h1></div>' +
      '<div class="writing-toolbar-actions">' +
      (selected
        ? '<button class="button button-primary writing-save-button" type="button" data-writing-save>Save</button>'
        : '') +
      '<button class="button button-secondary writing-panel-toggle" type="button" data-writing-toggle="navigation" aria-controls="writing-chapter-nav" aria-expanded="' + navigationOpen + '">Chapters</button>' +
      '<button class="button button-secondary writing-panel-toggle" type="button" data-writing-toggle="inspector" aria-controls="writing-inspector" aria-expanded="' + inspectorOpen + '">Context</button>' +
      '<button class="button button-secondary" type="button" data-writing-focus>Focus Mode</button>' +
      '</div></header>' +
      '<div class="writing-workspace-grid">' +
      '<aside class="writing-chapter-nav" id="writing-chapter-nav" aria-label="Chapter navigation">' +
      '<p class="writing-panel-kicker">Story</p><h2>' + escapeHtml(story.title) + '</h2>' +
      '<a class="writing-back-to-management" href="' + storyRoute + '/chapters">Manage chapters</a>' +
      (chapters.length
        ? '<ol class="writing-chapter-list">' + chapterRows + '</ol>'
        : '<p class="writing-panel-empty">No chapters have been added.</p>') +
      '</aside>' +
      '<section class="writing-reading-area" aria-labelledby="writing-chapter-title">' +
      '<div class="writing-reading-topline"><span>Manuscript</span><span>Markdown source</span></div>' +
      (selected
        ? '<div class="writing-page writing-editor-page" data-chapter-id="' + escapeHtml(selected.chapterId) + '">' +
          '<p class="writing-page-position">Chapter ' + String(selected.index + 1).padStart(2, "0") + '</p>' +
          '<h2 id="writing-chapter-title">' + escapeHtml(selected.title || "Untitled chapter") + '</h2>' +
          '<div class="writing-editor-toolbar" role="toolbar" aria-label="Manuscript formatting">' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="bold" aria-label="Bold" aria-pressed="false" aria-keyshortcuts="Control+B Meta+B" title="Bold (Ctrl/⌘+B)"' + (boundaryMismatch ? ' disabled' : '') + '><strong>B</strong></button>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="italic" aria-label="Italic" aria-pressed="false" aria-keyshortcuts="Control+I Meta+I" title="Italic (Ctrl/⌘+I)"' + (boundaryMismatch ? ' disabled' : '') + '><em>I</em></button>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="underline" aria-label="Underline" aria-pressed="false" aria-keyshortcuts="Control+U Meta+U" title="Underline (Ctrl/⌘+U)"' + (boundaryMismatch ? ' disabled' : '') + '><u>U</u></button>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="strikethrough" aria-label="Strikethrough" aria-pressed="false" aria-keyshortcuts="Control+Shift+X Meta+Shift+X" title="Strikethrough (Ctrl/⌘+Shift+X)"' + (boundaryMismatch ? ' disabled' : '') + '>S</button>' +
          '<label class="writing-heading-control">Heading <select data-writing-heading aria-label="Apply an in-chapter heading level"' + (boundaryMismatch ? ' disabled' : '') + '>' +
          '<option value="">Normal text</option><option value="3">Heading 3</option><option value="4">Heading 4</option><option value="5">Heading 5</option><option value="6">Heading 6</option></select></label>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="quote" aria-label="Toggle blockquote" title="Toggle blockquote"' + (boundaryMismatch ? ' disabled' : '') + '>Quote</button>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="unordered-list" aria-label="Toggle bulleted list" title="Toggle bulleted list"' + (boundaryMismatch ? ' disabled' : '') + '>• List</button>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="ordered-list" aria-label="Toggle numbered list" title="Toggle numbered list"' + (boundaryMismatch ? ' disabled' : '') + '>1. List</button>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="scene-break" aria-label="Insert scene break" title="Insert scene break"' + (boundaryMismatch ? ' disabled' : '') + '>Scene break</button>' +
          '<span class="writing-toolbar-separator" aria-hidden="true"></span>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-undo aria-label="Undo" aria-keyshortcuts="Control+Z Meta+Z" title="Undo (Ctrl/⌘+Z)"' + (boundaryMismatch ? ' disabled' : '') + '>Undo</button>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-redo aria-label="Redo" aria-keyshortcuts="Control+Y Meta+Shift+Z" title="Redo (Ctrl+Y / ⌘+Shift+Z)"' + (boundaryMismatch ? ' disabled' : '') + '>Redo</button>' +
          '</div>' +
          (boundaryMismatch
            ? '<p class="writing-editor-error" role="alert">This manuscript’s saved chapter records do not match its supported # and ## chapter boundaries. Editing is disabled to protect chapter content and metadata; make a backup and review the legacy format before continuing.</p>'
            : '') +
          '<p class="writing-editor-help">Formatting is stored in the manuscript’s existing Markdown source. Use headings 3–6 within a chapter; headings 1–2 identify chapters. Chapter titles and metadata are managed separately.</p>' +
          '<textarea class="writing-editor-input" data-writing-editor aria-label="Manuscript text for ' +
          escapeHtml(selected.title || "Untitled chapter") + '" spellcheck="true"' + (boundaryMismatch ? ' readonly' : '') + '>' +
          escapeHtml(writingEditorState.draft) + '</textarea>' +
          '<details class="writing-preview"><summary>Rendered preview</summary><div class="writing-prose" data-writing-preview>' +
          renderManuscript(writingEditorState.leading + writingEditorState.draft + writingEditorState.trailing) +
          '</div></details>' +
          '<p class="writing-editor-error" data-writing-save-error role="alert"' +
          (writingEditorState.errorMessage ? '' : ' hidden') + '>' +
          escapeHtml(writingEditorState.errorMessage || "") + '</p>' +
          '<footer class="writing-status-bar" aria-label="Manuscript status">' +
          '<span>Chapter ' + String(selected.index + 1).padStart(2, "0") + ' · ' + escapeHtml(selected.title || "Untitled chapter") + '</span>' +
          '<span><span data-writing-word-count>' + countManuscriptWords(writingEditorState.draft).toLocaleString() + '</span> words</span>' +
          '<span data-writing-save-status data-state="' + writingEditorState.status + '" role="status">' +
          (writingEditorState.status === "error" ? "Save failed — your changes are still here" :
            editorIsDirty(writingEditorState) ? "Unsaved changes" : "Saved") + '</span></footer>' +
          '</div>'
        : '<div class="writing-page writing-empty-page"><p class="writing-page-position">Manuscript</p>' +
          '<h2 id="writing-chapter-title">A place for your story</h2><div class="writing-prose">' +
          '<div class="writing-reader-empty"><p>Create a chapter in Chapter Management before writing.</p><a class="button button-secondary" href="' +
          storyRoute + '/chapters">Open Chapter Management</a></div></div></div>') +
      '</section>' +
      '<aside class="writing-inspector" id="writing-inspector" aria-label="Chapter context">' +
      '<p class="writing-panel-kicker">Context</p><h2>' + escapeHtml(selected ? selected.title : "Manuscript") + '</h2>' +
      (selected && metadataRows
        ? '<dl class="writing-context-list">' + metadataRows + '</dl>'
        : '<p class="writing-panel-empty">' + (selected ? "No additional chapter notes have been saved." : "Select a chapter to view its saved context.") + '</p>') +
      '</aside></div>' +
      '<dialog class="writing-unsaved-dialog" data-writing-unsaved-dialog aria-labelledby="writing-unsaved-title">' +
      '<h2 id="writing-unsaved-title">Unsaved manuscript changes</h2>' +
      '<p>Save your changes before leaving this chapter?</p>' +
      '<p class="writing-editor-error" data-writing-dialog-error role="alert" hidden></p>' +
      '<div class="writing-unsaved-actions">' +
      '<button class="button button-primary" type="button" data-writing-save-and-leave>Save and continue</button>' +
      '<button class="button button-secondary" type="button" data-writing-discard-and-leave>Discard and continue</button>' +
      '<button class="button button-secondary" type="button" data-writing-stay>Keep editing</button>' +
      '</div></dialog></section>';

    const workspace = details.querySelector(".writing-workspace");
    const navPanel = details.querySelector("#writing-chapter-nav");
    const inspectorPanel = details.querySelector("#writing-inspector");
    const textarea = details.querySelector("[data-writing-editor]");
    if (textarea && writingEditorState) {
      writingEditorState.textarea = textarea;
      textarea.setSelectionRange(
        writingEditorState.selection.start,
        writingEditorState.selection.end,
        writingEditorState.selection.direction
      );
    }
    function updatePanels() {
      workspace.dataset.navOpen = String(navigationOpen);
      workspace.dataset.inspectorOpen = String(inspectorOpen);
      workspace.dataset.focusMode = String(focusMode);
      navPanel.setAttribute("aria-hidden", String(!navigationOpen));
      inspectorPanel.setAttribute("aria-hidden", String(!inspectorOpen));
      navPanel.inert = !navigationOpen;
      inspectorPanel.inert = !inspectorOpen;
      details.querySelector('[data-writing-toggle="navigation"]').setAttribute("aria-expanded", String(navigationOpen));
      details.querySelector('[data-writing-toggle="inspector"]').setAttribute("aria-expanded", String(inspectorOpen));
      details.querySelector("[data-writing-focus]").textContent = focusMode ? "Exit Focus Mode" : "Focus Mode";
    }

    details.querySelectorAll("[data-writing-toggle]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (focusMode) {
          focusMode = false;
          navigationOpen = restorePanels.navigation;
          inspectorOpen = restorePanels.inspector;
        }
        const panel = button.dataset.writingToggle;
        const next = panel === "navigation" ? !navigationOpen : !inspectorOpen;
        if (window.matchMedia("(max-width: 768px)").matches && next) {
          navigationOpen = panel === "navigation";
          inspectorOpen = panel === "inspector";
        } else if (panel === "navigation") {
          navigationOpen = next;
        } else {
          inspectorOpen = next;
        }
        updatePanels();
      });
    });
    details.querySelector("[data-writing-focus]").addEventListener("click", function () {
      if (!focusMode) {
        restorePanels = { navigation: navigationOpen, inspector: inspectorOpen };
        focusMode = true;
        navigationOpen = false;
        inspectorOpen = false;
      } else {
        focusMode = false;
        navigationOpen = restorePanels.navigation;
        inspectorOpen = restorePanels.inspector;
      }
      updatePanels();
    });
    if (textarea && writingEditorState) {
      const state = writingEditorState;
      function rememberSelection() {
        state.selection = {
          start: textarea.selectionStart,
          end: textarea.selectionEnd,
          direction: textarea.selectionDirection
        };
        setEditorSelectionState(textarea);
      }
      function applyInline(open, close) {
        toggleInlineFormatting(textarea, open, close);
        pushEditorHistory(state);
        rememberSelection();
      }
      function applyBlock(prefix, level, setHeading) {
        const selection = document.activeElement === textarea
          ? {
            start: textarea.selectionStart,
            end: textarea.selectionEnd,
            direction: textarea.selectionDirection
          }
          : state.selection || {
            start: textarea.selectionStart,
            end: textarea.selectionEnd
          };
        textarea.setSelectionRange(selection.start, selection.end, selection.direction || "none");
        toggleBlockFormatting(textarea, prefix, level, setHeading);
        pushEditorHistory(state);
        rememberSelection();
      }
      textarea.addEventListener("input", function () {
        state.draft = textarea.value;
        state.status = editorIsDirty(state) ? "unsaved" : "saved";
        state.errorMessage = "";
        const error = details.querySelector("[data-writing-save-error]");
        if (error) {
          error.hidden = true;
          error.textContent = "";
        }
        const preview = details.querySelector("[data-writing-preview]");
        if (preview) preview.innerHTML = renderManuscript(state.leading + state.draft + state.trailing);
        window.clearTimeout(state.historyTimer);
        state.historyTimer = window.setTimeout(function () { pushEditorHistory(state); }, 450);
        updateEditorStatus();
      });
      ["keyup", "mouseup", "select", "focus"].forEach(function (eventName) {
        textarea.addEventListener(eventName, rememberSelection);
      });
      textarea.addEventListener("blur", rememberSelection);
      textarea.addEventListener("keydown", function (event) {
        if (state.editable === false) return;
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
        const key = event.key.toLowerCase();
        if (key === "z" && event.shiftKey) {
          event.preventDefault();
          restoreEditorHistory(state, 1);
        } else if (key === "y" || key === "z") {
          event.preventDefault();
          restoreEditorHistory(state, -1);
        } else if (key === "b") {
          event.preventDefault();
          applyInline("**", "**");
        } else if (key === "i") {
          event.preventDefault();
          applyInline("*", "*");
        } else if (key === "u") {
          event.preventDefault();
          applyInline("<u>", "</u>");
        } else if (key === "x" && event.shiftKey) {
          event.preventDefault();
          applyInline("~~", "~~");
        }
      });
      details.querySelectorAll("[data-writing-format]").forEach(function (button) {
        button.addEventListener("mousedown", function (event) { event.preventDefault(); });
        button.addEventListener("click", function () {
          const format = button.dataset.writingFormat;
          if (format === "bold") applyInline("**", "**");
          else if (format === "italic") applyInline("*", "*");
          else if (format === "underline") applyInline("<u>", "</u>");
          else if (format === "strikethrough") applyInline("~~", "~~");
          else if (format === "quote") applyBlock("> ", 0);
          else if (format === "unordered-list") applyBlock("- ", 0);
          else if (format === "ordered-list") applyBlock("1. ", 0);
          else if (format === "scene-break") {
            const start = textarea.selectionEnd;
            const end = start;
            const before = textarea.value.slice(0, start);
            const after = textarea.value.slice(end);
            const prefix = before && !before.endsWith("\n") ? "\n" : "";
            const suffix = after && !after.startsWith("\n") ? "\n" : "";
            editorReplaceSelection(textarea, prefix + "* * *" + suffix, false);
            pushEditorHistory(state);
            rememberSelection();
          }
        });
      });
      details.querySelector("[data-writing-heading]").addEventListener("mousedown", rememberSelection);
      details.querySelector("[data-writing-heading]").addEventListener("change", function (event) {
        const level = event.target.value ? Number(event.target.value) : 0;
        if (level === 0 || (level >= 3 && level <= 6)) applyBlock("", level, true);
        event.target.value = "";
      });
      details.querySelector("[data-writing-undo]").addEventListener("mousedown", function (event) { event.preventDefault(); });
      details.querySelector("[data-writing-undo]").addEventListener("click", function () {
        restoreEditorHistory(state, -1);
        textarea.focus();
        rememberSelection();
      });
      details.querySelector("[data-writing-redo]").addEventListener("mousedown", function (event) { event.preventDefault(); });
      details.querySelector("[data-writing-redo]").addEventListener("click", function () {
        restoreEditorHistory(state, 1);
        textarea.focus();
        rememberSelection();
      });
      details.querySelector("[data-writing-save]").addEventListener("click", function () {
        persistEditorDraft(state);
      });
      updateEditorStatus();
      setEditorSelectionState(textarea);
    }
    const unsavedDialog = details.querySelector("[data-writing-unsaved-dialog]");
    if (unsavedDialog) {
      const stayButton = unsavedDialog.querySelector("[data-writing-stay]");
      stayButton.addEventListener("click", function () {
        writingPendingRoute = "";
        unsavedDialog.close();
        writingEditorState?.textarea?.focus();
      });
      unsavedDialog.addEventListener("cancel", function (event) {
        event.preventDefault();
        event.stopPropagation();
        writingPendingRoute = "";
        unsavedDialog.close();
        writingEditorState?.textarea?.focus();
      });
      unsavedDialog.addEventListener("keydown", function (event) {
        if (event.key === "Escape") event.stopPropagation();
      });
      unsavedDialog.querySelector("[data-writing-save-and-leave]").addEventListener("click", async function (event) {
        const button = event.currentTarget;
        button.disabled = true;
        unsavedDialog.querySelector("[data-writing-dialog-error]").hidden = true;
        const saved = await persistEditorDraft(writingEditorState);
        button.disabled = false;
        if (!saved) {
          const message = unsavedDialog.querySelector("[data-writing-dialog-error]");
          message.textContent = writingEditorState?.errorMessage || "The save failed. Your changes remain in the editor.";
          message.hidden = false;
          button.focus();
          return;
        }
        unsavedDialog.close();
        const nextRoute = writingPendingRoute;
        writingPendingRoute = "";
        writingEditorState = null;
        if (nextRoute) location.hash = nextRoute;
      });
      unsavedDialog.querySelector("[data-writing-discard-and-leave]").addEventListener("click", function () {
        unsavedDialog.close();
        const nextRoute = writingPendingRoute;
        writingPendingRoute = "";
        writingEditorState = null;
        if (nextRoute) location.hash = nextRoute;
      });
    }
    details.querySelectorAll(".writing-chapter-link").forEach(function (link) {
      link.addEventListener("click", function (event) {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
            link.hash === location.hash) return;
        pendingWritingFocusChapterId = link.dataset.writingChapterId || "";
        pendingWritingFocusRoute = link.hash;
        window.clearTimeout(pendingWritingFocusTimer);
        pendingWritingFocusTimer = window.setTimeout(function () {
          pendingWritingFocusChapterId = "";
          pendingWritingFocusRoute = "";
        }, 1000);
      });
    });
    workspace.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || (!navigationOpen && !inspectorOpen)) return;
      event.preventDefault();
      const restoreNavigationFocus = navPanel.contains(document.activeElement);
      const restoreInspectorFocus = inspectorPanel.contains(document.activeElement);
      navigationOpen = false;
      inspectorOpen = false;
      updatePanels();
      if (restoreNavigationFocus) details.querySelector('[data-writing-toggle="navigation"]').focus();
      else if (restoreInspectorFocus) details.querySelector('[data-writing-toggle="inspector"]').focus();
    });
    updatePanels();
    writingResizeHandler = function () {
      if (focusMode) {
        navigationOpen = false;
        inspectorOpen = false;
      } else {
        const compact = window.matchMedia("(max-width: 1100px)").matches;
        const mobile = window.matchMedia("(max-width: 768px)").matches;
        navigationOpen = !mobile;
        inspectorOpen = !compact;
      }
      updatePanels();
    };
    window.addEventListener("resize", writingResizeHandler);
    if (focusedChapterId) {
      const matchingLink = Array.from(details.querySelectorAll("[data-writing-chapter-id]")).find(function (link) {
        return link.dataset.writingChapterId === focusedChapterId;
      });
      if (matchingLink) matchingLink.focus({ preventScroll: true });
    }
  }

  function showStatus(message) {
    const status = document.querySelector("#workspace-status");
    if (!status) return;
    status.textContent = message;
    status.classList.add("is-visible");
    window.clearTimeout(showStatus.timer);
    showStatus.timer = window.setTimeout(function () {
      status.classList.remove("is-visible");
    }, 3600);
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (window.FictionTaleUI?.closeDialog) {
      window.FictionTaleUI.closeDialog(dialog);
    } else if (dialog.open) {
      dialog.close();
    }
  }

  function dismissChapterDialog(dialog, opener) {
    if (!dialog) return;
    closeDialog(dialog);
    window.setTimeout(function () {
      if (opener && opener.isConnected) {
        opener.focus();
      }
    }, 0);
  }

  function openCreateDialog() {
    const dialog = document.querySelector("#story-create-dialog");
    if (!dialog) return;
    dialog.querySelector("form").reset();
    dialog.querySelector("#story-create-status").value = "drafting";
    dialog.showModal();
    window.setTimeout(function () {
      dialog.querySelector("#story-create-name").focus();
    }, 0);
  }

  function createStory(event) {
    event.preventDefault();
    const project = getProject();
    if (!project) {
      showStatus("Open a project before creating a story.");
      return;
    }
    const titleInput = document.querySelector("#story-create-name");
    const summaryInput = document.querySelector("#story-create-summary");
    const statusInput = document.querySelector("#story-create-status");
    const title = titleInput.value.trim();
    if (!title) {
      titleInput.setCustomValidity("Enter a story title.");
      titleInput.reportValidity();
      return;
    }
    titleInput.setCustomValidity("");

    const now = new Date().toISOString();
    const story = {
      id: createId(),
      title: title,
      summary: summaryInput.value.trim(),
      text: "",
      kind: "story",
      progress: statusInput.value,
      status: statusInput.value,
      chapterMeta: [],
      tags: [],
      wordGoal: 0,
      characterIds: [],
      placeIds: [],
      cover: "",
      createdAt: now,
      updatedAt: now
    };
    const stories = readStories(project);
    stories.push(story);
    if (!writeStories(project, stories)) {
      showStatus("The story could not be saved. Check browser storage.");
      return;
    }
    closeDialog(document.querySelector("#story-create-dialog"));
    location.hash = "#project-stories/" + encodeURIComponent(story.id);
    showStatus('Created "' + story.title + '".');
  }

  function openDeleteDialog(storyId) {
    const project = getProject();
    const story = readStories(project).find(function (entry) { return entry.id === storyId; });
    if (!story) return;
    pendingDeleteId = storyId;
    document.querySelector("#story-delete-summary").textContent =
      '"' + story.title + '" will leave the active library. You can restore it from Recently Deleted.';
    document.querySelector("#story-delete-dialog").showModal();
  }

  function deleteStory() {
    const project = getProject();
    if (!project || !pendingDeleteId) return;
    const stories = readStories(project);
    const story = stories.find(function (entry) { return entry.id === pendingDeleteId; });
    if (!story) return;
    const remaining = stories.filter(function (entry) { return entry.id !== pendingDeleteId; });
    if (!writeStories(project, remaining)) {
      showStatus("The story could not be moved. Check browser storage.");
      return;
    }
    const deleted = readDeleted(project);
    deleted.unshift({ story: story, deletedAt: new Date().toISOString() });
    writeDeleted(project, deleted);
    pendingDeleteId = "";
    closeDialog(document.querySelector("#story-delete-dialog"));
    if (selectedStoryId()) location.hash = "#project-stories";
    render();
    showStatus("Story moved to Recently Deleted.");
  }

  function restoreStory(index) {
    const project = getProject();
    if (!project) return;
    const deleted = readDeleted(project);
    const entry = deleted[index];
    if (!entry) return;
    const story = normalizeStory(entry.story || entry);
    const stories = readStories(project);
    if (!stories.some(function (item) { return item.id === story.id; })) {
      story.updatedAt = new Date().toISOString();
      stories.push(story);
      if (!writeStories(project, stories)) {
        showStatus("The story could not be restored. Check browser storage.");
        return;
      }
    }
    deleted.splice(index, 1);
    writeDeleted(project, deleted);
    render();
    showStatus('Restored "' + story.title + '".');
  }

  function filteredStories(project) {
    const query = (document.querySelector("#story-search")?.value || "").trim().toLowerCase();
    const status = document.querySelector("#story-status-filter")?.value || "";
    const sort = document.querySelector("#story-sort")?.value || "edited";
    const stories = readStories(project).filter(function (story) {
      if (status && storyStatus(story) !== status) return false;
      if (!query) return true;
      return (story.title + " " + story.summary + " " + (story.tags || []).join(" "))
        .toLowerCase().includes(query);
    });

    stories.sort(function (a, b) {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "chapters") return chapterCount(b) - chapterCount(a);
      if (sort === "words") return countWords(b.text) - countWords(a.text);
      return (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || "");
    });
    return stories;
  }

  function renderFeatured(project, stories) {
    const featured = document.querySelector("#story-featured");
    if (!featured) return;
    if (!stories.length) {
      featured.innerHTML =
        '<div class="story-featured-empty">' +
        '<p class="story-featured-label">Featured story</p>' +
        '<h2>No story selected</h2>' +
        '<p>Create a story to establish this project’s featured manuscript.</p>' +
        '<button class="button button-primary" type="button" data-story-create>Create a story</button>' +
        '</div>';
      return;
    }
    const story = stories[0];
    const words = countWords(story.text);
    const chapters = chapterCount(story);
    featured.innerHTML =
      coverMarkup(project, story, "story-featured-cover") +
      '<div class="story-featured-body">' +
      '<p class="story-featured-label">Continue working</p>' +
      '<h2>' + escapeHtml(story.title) + '</h2>' +
      '<p class="story-featured-summary">' + escapeHtml(story.summary || "No description has been added yet.") + '</p>' +
      '<div class="story-featured-meta">' +
      '<span>' + escapeHtml(formatStatus(storyStatus(story))) + '</span>' +
      (chapters ? '<span>' + chapters + ' chapter' + (chapters === 1 ? "" : "s") + '</span>' : "") +
      (words ? '<span>' + words.toLocaleString() + ' words</span>' : "") +
      (story.updatedAt ? '<span>Edited ' + escapeHtml(dateLabel(story.updatedAt)) + '</span>' : "") +
      '</div>' +
      '<a class="button button-primary" href="#project-stories/' + encodeURIComponent(story.id) + '">Continue Writing</a>' +
      '</div>';
  }

  function renderCards(project, stories) {
    const grid = document.querySelector("#story-card-grid");
    const empty = document.querySelector("#story-empty");
    if (!grid || !empty) return;
    grid.className = "story-card-grid" + (viewMode === "list" ? " is-list" : "");
    if (!stories.length) {
      grid.replaceChildren();
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    grid.innerHTML = stories.map(function (story) {
      const words = countWords(story.text);
      const chapters = chapterCount(story);
      return '<article class="story-card">' +
        coverMarkup(project, story, "story-card-cover") +
        '<div class="story-card-body">' +
        '<p class="story-card-status">' + escapeHtml(formatStatus(storyStatus(story))) + '</p>' +
        '<h3><a href="#project-stories/' + encodeURIComponent(story.id) + '">' + escapeHtml(story.title) + '</a></h3>' +
        '<p class="story-card-summary">' + escapeHtml(story.summary || "No description has been added yet.") + '</p>' +
        '<div class="story-card-meta">' +
        '<span>' + chapters + ' chapter' + (chapters === 1 ? "" : "s") + '</span>' +
        (words ? '<span>' + words.toLocaleString() + ' words</span>' : "") +
        '</div>' +
        '<div class="story-card-actions">' +
        '<a class="button button-primary" href="#project-stories/' + encodeURIComponent(story.id) + '">Open Story</a>' +
        '<button class="icon-button story-card-delete" type="button" data-delete-story="' + escapeHtml(story.id) + '" aria-label="Move ' + escapeHtml(story.title) + ' to Recently Deleted">×</button>' +
        '</div>' +
        '</div>' +
        '</article>';
    }).join("");
  }

  function renderDeleted(project) {
    const section = document.querySelector("#story-recently-deleted");
    const list = document.querySelector("#story-deleted-list");
    const count = document.querySelector("#story-deleted-count");
    if (!section || !list || !count) return;
    const deleted = readDeleted(project);
    section.hidden = deleted.length === 0;
    count.textContent = String(deleted.length);
    list.innerHTML = deleted.map(function (entry, index) {
      const story = normalizeStory(entry.story || entry);
      return '<div class="story-deleted-row">' +
        '<div><strong>' + escapeHtml(story.title) + '</strong>' +
        (entry.deletedAt ? '<small>Deleted ' + escapeHtml(dateLabel(entry.deletedAt)) + '</small>' : "") +
        '</div>' +
        '<button class="button button-secondary" type="button" data-restore-story="' + index + '">Restore</button>' +
        '</div>';
    }).join("");
  }

  function renderDetails(project) {
    const details = document.querySelector("#story-details");
    const content = document.querySelector("#story-library-content");
    const library = document.querySelector("#story-library");
    if (!details || !content) return;
    const id = selectedStoryId();
    if (!id) {
      clearWritingResizeHandler();
      library?.classList.remove("is-writing-workspace-route");
      details.hidden = true;
      content.hidden = false;
      return;
    }
    library?.classList.toggle("is-writing-workspace-route", isWritingWorkspaceRoute());
    if (!isWritingWorkspaceRoute()) clearWritingResizeHandler();
    if (isChapterManagementRoute()) {
      details.innerHTML =
        '<div class="chapter-load-state" role="status" aria-live="polite">' +
        '<p>Loading Chapter Management…</p>' +
        '</div>';
    }
    const story = readStories(project).find(function (entry) { return entry.id === id; });
    content.hidden = true;
    details.hidden = false;
    if (!story) {
      details.innerHTML =
        '<a class="story-back-link" href="#project-stories">← Back to Story Library</a>' +
        '<div class="story-details-empty"><h1>Story unavailable</h1><p>It may have been moved to Recently Deleted or removed from this project.</p></div>';
      return;
    }

    if (ensureChapterIdentity(story)) {
      replaceStory(project, story);
      if (story.chapterIdentityStatus === "ambiguous-legacy-position-migration") {
        showStatus("Legacy duplicate chapter titles were preserved using chapter positions. Review chapter metadata before reordering.");
      }
      story.chapterIdentityMigrationRequired = false;
      replaceStory(project, story);
    }

    if (isChapterManagementRoute()) {
      try {
        renderChapterManagement(project, story);
      } catch (error) {
        console.error("Could not render Chapter Management.", error);
        details.innerHTML =
          '<a class="story-back-link" href="#project-stories/' + encodeURIComponent(story.id) + '">← Back to Story Details</a>' +
          '<div class="chapter-error-state" role="alert">' +
          '<h1>Chapter Management unavailable</h1>' +
          '<p>The chapter data could not be loaded safely. Return to Story Details or try again.</p>' +
          '</div>';
      }
      return;
    }

    const chapterViews = getChapterViews(story);
    const chapters = chapterViews.length;
    const words = countWords(story.text);
    const chapterRows = chapterViews.length
      ? chapterViews.slice(0, 6).map(function (chapter, index) {
          const meta = chapter.meta || {};
          return '<li><span>' + String(index + 1).padStart(2, "0") + '</span>' +
            '<div><strong>' + escapeHtml(chapter.title || "Untitled chapter") + '</strong>' +
            '<small>' + escapeHtml(meta.summary || "No chapter summary") + '</small></div>' +
            '<span class="story-chapter-status">' + escapeHtml(formatStatus(meta.status || "drafting")) + '</span></li>';
        }).join("")
      : '<li class="story-chapter-empty"><span>—</span><div><strong>No chapters yet</strong><small>Create your first chapter to begin organizing the manuscript.</small></div></li>';

    details.innerHTML =
      '<a class="story-back-link" href="#project-stories">← Back to Story Library</a>' +
      '<div class="story-details-layout">' +
      '<div class="story-details-main">' +
      coverMarkup(project, story, "story-details-cover") +
      '<p class="story-featured-label">' + escapeHtml(formatStatus(storyStatus(story))) + '</p>' +
      '<h1 id="story-details-title">' + escapeHtml(story.title) + '</h1>' +
      '<p class="story-details-summary">' + escapeHtml(story.summary || "No description has been added yet.") + '</p>' +
      '</div>' +
      '<aside class="story-details-aside">' +
      '<dl class="story-details-meta">' +
      '<div><dt>Chapters</dt><dd>' + chapters + '</dd></div>' +
      '<div><dt>Words</dt><dd>' + words.toLocaleString() + '</dd></div>' +
      '<div><dt>Status</dt><dd>' + escapeHtml(formatStatus(storyStatus(story))) + '</dd></div>' +
      (story.wordGoal ? '<div><dt>Word goal</dt><dd>' + Number(story.wordGoal).toLocaleString() + '</dd></div>' : "") +
      '</dl>' +
      '<a class="button button-primary" href="' + writingWorkspaceRoute(story.id, chapterViews[0]?.chapterId || "") +
      '">Open Writing Workspace</a>' +
      '<p class="story-editor-unavailable">Edit and save manuscript prose in the Writing Workspace.</p>' +
      '</aside>' +
      '</div>' +
      '<section class="story-chapter-section" aria-labelledby="story-chapter-title">' +
      '<div class="story-chapter-heading"><h2 id="story-chapter-title">Chapters</h2><span>' + chapters + ' total</span></div>' +
      '<ol class="story-chapter-list">' + chapterRows + '</ol>' +
      '</section>' +
      '<div class="story-details-actions">' +
      '<a class="button button-primary" href="#project-stories/' + encodeURIComponent(story.id) + '/chapters">Manage Chapters</a>' +
      '<button class="button button-secondary" type="button" data-delete-story="' + escapeHtml(story.id) + '">Move Story to Recently Deleted</button>' +
      '</div>';

    if (lastOpenedStoryId !== story.id) {
      lastOpenedStoryId = story.id;
      const stories = readStories(project);
      const now = new Date().toISOString();
      const updated = stories.map(function (entry) {
        return entry.id === story.id ? { ...entry, updatedAt: now } : entry;
      });
      writeStories(project, updated);
    }
  }

  function render() {
    if (!isStoriesRoute()) {
      clearWritingResizeHandler();
      return;
    }
    const project = getProject();
    const library = document.querySelector("#story-library");
    if (library) library.hidden = false;
    if (!project) {
      const content = document.querySelector("#story-library-content");
      const details = document.querySelector("#story-details");
      if (content) content.hidden = true;
      if (details) details.hidden = true;
      let empty = document.querySelector("#story-no-project");
      if (!empty) {
        empty = document.createElement("div");
        empty.id = "story-no-project";
        empty.className = "story-empty";
        empty.innerHTML =
          '<h3>No active project</h3>' +
          '<p>Open or create a project in the Project Library before managing stories.</p>' +
          '<a class="button button-primary" href="#projects">Open Project Library</a>';
        library.appendChild(empty);
      }
      empty.hidden = false;
      return;
    }
    const noProject = document.querySelector("#story-no-project");
    if (noProject) noProject.hidden = true;
    const content = document.querySelector("#story-library-content");
    const details = document.querySelector("#story-details");
    if (isWritingWorkspaceRoute()) {
      if (content) content.hidden = true;
      if (details) {
        details.hidden = false;
        details.setAttribute("aria-busy", "true");
        details.innerHTML = '<div class="chapter-load-state" role="status"><p>Loading saved manuscript…</p></div>';
      }
      library?.classList.add("is-writing-workspace-route");
      try {
        const story = readStories(project).find(function (entry) { return entry.id === selectedStoryId(); });
        if (!story) {
          if (details) {
            details.removeAttribute("aria-busy");
            details.innerHTML =
              '<a class="story-back-link" href="#project-stories">← Back to Story Library</a>' +
              '<div class="story-details-empty"><h1>Story unavailable</h1><p>The saved story could not be found in this project.</p></div>';
          }
        } else {
          renderWritingWorkspace(project, story);
          details?.removeAttribute("aria-busy");
        }
      } catch (error) {
        console.error("Could not load the saved manuscript.", error);
        if (details) {
          details.removeAttribute("aria-busy");
          details.innerHTML =
            '<a class="story-back-link" href="#project-stories">← Back to Story Library</a>' +
            '<div class="chapter-error-state" role="alert"><h1>Writing Workspace unavailable</h1>' +
            '<p>The saved manuscript could not be loaded safely. Your story data was not changed.</p></div>';
        }
      }
      return;
    }
    library?.classList.remove("is-writing-workspace-route");
    if (content) content.hidden = false;
    const stories = filteredStories(project);
    renderFeatured(project, readStories(project).sort(function (a, b) {
      return (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || "");
    }));
    renderCards(project, stories);
    renderDeleted(project);
    renderDetails(project);
  }

  function bindEvents() {
    document.addEventListener("click", function (event) {
      const state = writingEditorState;
      const anchor = event.target.closest("a[href^='#']");
      if (!state || !editorIsDirty(state) || !anchor || event.defaultPrevented) return;
      const targetRoute = new URL(anchor.getAttribute("href"), location.href).hash;
      if (!targetRoute || targetRoute === location.hash) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (anchor.dataset.writingChapterId) {
        pendingWritingFocusChapterId = anchor.dataset.writingChapterId;
        pendingWritingFocusRoute = targetRoute;
      }
      openUnsavedChangesDialog(targetRoute);
    }, true);

    document.querySelectorAll("#story-create-open, #story-empty-create, [data-story-create]").forEach(function (button) {
      button.addEventListener("click", openCreateDialog);
    });
    document.querySelector("#chapter-create-open")?.addEventListener("click", openChapterCreateDialog);
    document.querySelector("#chapter-create-cancel")?.addEventListener("click", function () {
      closeDialog(document.querySelector("#chapter-create-dialog"));
    });
    document.querySelector("#chapter-create-form")?.addEventListener("submit", createChapter);
    document.querySelector("#chapter-rename-cancel")?.addEventListener("click", function () {
      pendingChapterIndex = -1;
      dismissChapterDialog(document.querySelector("#chapter-rename-dialog"), chapterRenameOpener);
    });
    document.querySelector("#chapter-rename-form")?.addEventListener("submit", renameChapter);
    document.querySelector("#chapter-delete-cancel")?.addEventListener("click", function () {
      pendingChapterIndex = -1;
      dismissChapterDialog(document.querySelector("#chapter-delete-dialog"), chapterDeleteOpener);
    });
    document.querySelector("#chapter-delete-confirm")?.addEventListener("click", deleteChapter);
    [
      ["#chapter-create-dialog", null],
      ["#chapter-rename-dialog", function () { return chapterRenameOpener; }],
      ["#chapter-delete-dialog", function () { return chapterDeleteOpener; }]
    ].forEach(function (entry) {
      const dialog = document.querySelector(entry[0]);
      if (!dialog) return;
      dialog.addEventListener("cancel", function (event) {
        event.preventDefault();
        const opener = typeof entry[1] === "function" ? entry[1]() : null;
        dismissChapterDialog(dialog, opener);
      });
      dialog.addEventListener("keydown", function (event) {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        const opener = typeof entry[1] === "function" ? entry[1]() : null;
        if (dialog.open) dialog.close();
        window.requestAnimationFrame(function () {
          if (opener?.isConnected) opener.focus();
        });
      });
    });
    document.querySelector("#story-create-cancel")?.addEventListener("click", function () {
      closeDialog(document.querySelector("#story-create-dialog"));
    });
    document.querySelector("#story-create-form")?.addEventListener("submit", createStory);
    document.querySelector("#story-delete-cancel")?.addEventListener("click", function () {
      pendingDeleteId = "";
      closeDialog(document.querySelector("#story-delete-dialog"));
    });
    document.querySelector("#story-delete-confirm")?.addEventListener("click", deleteStory);

    ["#story-search", "#story-status-filter", "#story-sort"].forEach(function (selector) {
      document.querySelector(selector)?.addEventListener("input", render);
      document.querySelector(selector)?.addEventListener("change", render);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      const renameDialog = document.querySelector("#chapter-rename-dialog");
      if (renameDialog?.open) {
        event.preventDefault();
        event.stopPropagation();
        renameDialog.close();
        pendingChapterIndex = -1;
        window.requestAnimationFrame(function () {
          if (chapterRenameOpener?.isConnected) chapterRenameOpener.focus();
        });
        return;
      }
      const deleteDialog = document.querySelector("#chapter-delete-dialog");
      if (deleteDialog?.open) {
        event.preventDefault();
        event.stopPropagation();
        deleteDialog.close();
        pendingChapterIndex = -1;
        window.requestAnimationFrame(function () {
          if (chapterDeleteOpener?.isConnected) chapterDeleteOpener.focus();
        });
        return;
      }
      const createDialog = document.querySelector("#chapter-create-dialog");
      if (createDialog?.open) {
        event.preventDefault();
        event.stopPropagation();
        createDialog.close();
      }
    });
    document.querySelectorAll("[data-story-view]").forEach(function (button) {
      button.addEventListener("click", function () {
        viewMode = button.dataset.storyView;
        document.querySelectorAll("[data-story-view]").forEach(function (item) {
          const active = item === button;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-pressed", String(active));
        });
        render();
      });
    });

    document.addEventListener("click", function (event) {
      if (event.target.closest("[data-story-create]")) openCreateDialog();
      if (event.target.closest("[data-chapter-create]")) openChapterCreateDialog();
      if (event.target.closest("#chapter-create-open")) openChapterCreateDialog();
      const chapterRename = event.target.closest("[data-chapter-rename]");
      if (chapterRename) openChapterRenameDialog(Number(chapterRename.dataset.chapterRename));
      const chapterDuplicate = event.target.closest("[data-chapter-duplicate]");
      if (chapterDuplicate) duplicateChapter(Number(chapterDuplicate.dataset.chapterDuplicate));
      const chapterUp = event.target.closest("[data-chapter-up]");
      if (chapterUp) moveChapter(Number(chapterUp.dataset.chapterUp), -1);
      const chapterDown = event.target.closest("[data-chapter-down]");
      if (chapterDown) moveChapter(Number(chapterDown.dataset.chapterDown), 1);
      const chapterDelete = event.target.closest("[data-chapter-delete]");
      if (chapterDelete) openChapterDeleteDialog(Number(chapterDelete.dataset.chapterDelete));
      const chapterRestore = event.target.closest("[data-chapter-restore]");
      if (chapterRestore) restoreDeletedChapter(Number(chapterRestore.dataset.chapterRestore));
      const chapterEntry = event.target.closest("[data-chapter-entry]");
      if (chapterEntry) {
        const story = readStories(getProject()).find(function (entry) {
          return entry.id === selectedStoryId();
        });
        const chapter = story && getChapterViews(story)[Number(chapterEntry.dataset.chapterEntry)];
        if (story && chapter) location.hash = writingWorkspaceRoute(story.id, chapter.chapterId);
      }
      const deleteButton = event.target.closest("[data-delete-story]");
      if (deleteButton) openDeleteDialog(deleteButton.dataset.deleteStory);
      const restoreButton = event.target.closest("[data-restore-story]");
      if (restoreButton) restoreStory(Number(restoreButton.dataset.restoreStory));
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bindEvents();
    render();
    window.addEventListener("fictiontale-storage-error", function (event) {
      const message = event.detail?.message || "A chapter change could not be saved. Existing browser data was left in place.";
      const expectedKey = writingEditorState
        ? "FictionTales.projects." + writingEditorState.projectId + ".stories.v1"
        : "";
      if (writingEditorState && isWritingWorkspaceRoute() &&
          (!event.detail?.key || event.detail.key === expectedKey)) {
        writingEditorState.status = "error";
        writingEditorState.errorMessage = message;
        const error = document.querySelector("[data-writing-save-error]");
        if (error) {
          error.textContent = message + " Your manuscript changes remain in the editor.";
          error.hidden = false;
        }
        updateEditorStatus();
        return;
      }
      showStatus(message);
      render();
    });
    if (window.FictionTaleStorage?.ready) {
      window.FictionTaleStorage.ready.then(function (available) {
        if (!available) {
          showStatus("IndexedDB is unavailable. Local fallback storage is being used when available.");
        }
      }).catch(function () {
        showStatus("Browser storage is unavailable. Chapter changes may not persist.");
      });
    }
  });
  document.addEventListener("selectionchange", function () {
    const state = writingEditorState;
    const textarea = state && state.textarea;
    if (!textarea || document.activeElement !== textarea) return;
    state.selection = {
      start: textarea.selectionStart,
      end: textarea.selectionEnd,
      direction: textarea.selectionDirection
    };
    setEditorSelectionState(textarea);
  });
  window.addEventListener("hashchange", function () {
    const state = writingEditorState;
    if (state && location.hash !== state.route && editorIsDirty(state)) {
      const requestedRoute = location.hash;
      const base = location.href.split("#")[0];
      history.replaceState(null, "", base + state.route);
      openUnsavedChangesDialog(requestedRoute);
      return;
    }
    if (state && location.hash !== state.route) writingEditorState = null;
    render();
  });
  document.addEventListener("fictiontale-workspace-route", render);
})();
