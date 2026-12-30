(function () {
  "use strict";

  const STORIES_KEY = "FictionTales.stories.v1";
  const CHARACTERS_KEY = "FictionTales.characters.v1";
  const PLACES_KEY = "FictionTales.places.v1";
  const DELETED_KEY = "FictionTales.recently-deleted.v1";
  const WRITING_RECOVERY_KEY = "FictionTales.writing-recovery.v1";
  const WRITING_GOALS_KEY = "FictionTales.writing-goals.v1";
  const STORY_VERSIONS_KEY = "FictionTales.story-versions.v1";
  const MAX_STORY_VERSIONS = 10;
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
  let writingToolsSession = null;
  let pendingWritingFind = null;
  let writingToolsRefreshTimer = 0;

  function clearWritingResizeHandler() {
    if (!writingResizeHandler) return;
    window.removeEventListener("resize", writingResizeHandler);
    if (window.visualViewport) {
      window.visualViewport.removeEventListener("resize", writingResizeHandler);
    }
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

  function manuscriptVisibleText(text) {
    return String(text || "")
      .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
      .replace(/<\/?(?:u|s|del)>/gi, "")
      .replace(/^(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+[.)][ \t]+)/gm, "")
      .replace(/^\s*(?:(?:\*\s*){3,}|-{3,}|_{3,})\s*$/gm, "")
      .replace(/(\*\*|__|~~|\*|_)/g, "");
  }

  function countManuscriptCharacters(text) {
    return manuscriptVisibleText(text).length;
  }

  function countManuscriptParagraphs(text) {
    return String(text || "").split(/\r?\n\s*\r?\n+/).reduce(function (count, block) {
      const lines = block.split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean);
      if (!lines.length || lines.every(function (line) {
        return /^(?:(?:\*\s*){3,}|-{3,}|_{3,})$/.test(line);
      })) return count;
      if (lines.every(function (line) { return /^#{1,6}[ \t]+/.test(line); })) return count;
      if (lines.every(function (line) { return /^(?:[-*+]|\d+[.)])[ \t]+/.test(line); })) {
        return count + lines.length;
      }
      if (lines.some(function (line) {
        return /!\[[^\]]*\]\([^)]+\)/.test(line) || manuscriptVisibleText(line).trim();
      })) return count + 1;
      return count;
    }, 0);
  }

  function localDateKey(date) {
    const value = date || new Date();
    return value.getFullYear() + "-" + String(value.getMonth() + 1).padStart(2, "0") +
      "-" + String(value.getDate()).padStart(2, "0");
  }

  function getWritingToolsSession(projectId, storyId) {
    if (!writingToolsSession || writingToolsSession.projectId !== projectId ||
        writingToolsSession.storyId !== storyId) {
      writingToolsSession = {
        projectId: projectId,
        storyId: storyId,
        open: false,
        findQuery: "",
        findScope: "chapter",
        findResults: [],
        findTotal: 0,
        findIndex: -1,
        dailyRefreshPromise: null,
        previewVersionId: ""
      };
    }
    return writingToolsSession;
  }

  function chapterBodyForTools(chapter, storyId, currentState) {
    if (currentState && currentState.storyId === storyId &&
        currentState.chapterId === chapter.chapterId) return currentState.draft;
    return splitEditorBody(chapter.sectionText).text;
  }

  function manuscriptStats(text) {
    const words = countManuscriptWords(text);
    return {
      words: words,
      characters: countManuscriptCharacters(text),
      paragraphs: countManuscriptParagraphs(text),
      readingMinutes: words ? Math.ceil(words / 200) : 0
    };
  }

  function storyStats(story, currentState) {
    const chapters = getChapterViews(story);
    const bodies = chapters.length
      ? chapters.map(function (chapter) {
          return chapterBodyForTools(chapter, story.id, currentState);
        })
      : [story.text || ""];
    const text = bodies.join("\n\n");
    return {
      ...manuscriptStats(text),
      chapters: chapters.length
    };
  }

  function projectWordCount(project, currentState) {
    return readStories(project).reduce(function (total, story) {
      const chapters = getChapterViews(story);
      if (!chapters.length) {
        return total + countManuscriptWords(story.text || "");
      }
      return total + chapters.reduce(function (chapterTotal, chapter) {
        return chapterTotal + countManuscriptWords(
          chapterBodyForTools(chapter, story.id, currentState)
        );
      }, 0);
    }, 0);
  }

  function readWritingGoalRecord(projectId) {
    const library = window.FictionTaleProjectLibrary;
    if (!library || !projectId) return { available: false, value: null };
    const value = library.readProject(projectId, WRITING_GOALS_KEY, null);
    if (value === null) {
      return {
        available: true,
        value: { version: 1, dailyTarget: 0, dailyDate: "", baselineWords: 0 }
      };
    }
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        value.version !== 1 || !Number.isFinite(value.dailyTarget) ||
        !Number.isFinite(value.baselineWords) ||
        typeof value.dailyDate !== "string") {
      return { available: false, value: null };
    }
    return { available: true, value: value };
  }

  async function writeWritingGoalRecord(projectId, value) {
    const library = window.FictionTaleProjectLibrary;
    if (!library || !library.writeProject(projectId, WRITING_GOALS_KEY, value)) {
      throw new Error("Browser storage rejected the writing goal.");
    }
    const storage = window.FictionTaleStorage;
    if (storage && typeof storage.flush === "function") await storage.flush();
    const storageKey = "FictionTales.projects." + projectId + ".writing-goals.v1";
    if (storage && typeof storage.verify === "function" &&
        !(await storage.verify(storageKey, value))) {
      throw new Error("The writing goal could not be verified in browser storage.");
    }
  }

  function readStoryVersions(projectId, storyId, chapterId) {
    const library = window.FictionTaleProjectLibrary;
    if (!library || !projectId) return { available: false, versions: [] };
    const records = library.readProject(projectId, STORY_VERSIONS_KEY, []);
    if (!Array.isArray(records)) return { available: false, versions: [] };
    return {
      available: true,
      versions: records.filter(function (record) {
        return record && record.version === 1 && record.projectId === projectId &&
          record.storyId === storyId && record.chapterId === chapterId &&
          typeof record.versionId === "string" && typeof record.body === "string" &&
          typeof record.createdAt === "string";
      }).sort(function (left, right) {
        return right.createdAt.localeCompare(left.createdAt);
      })
    };
  }

  async function appendStoryVersion(projectId, storyId, chapterId, body, chapterTitle) {
    const library = window.FictionTaleProjectLibrary;
    if (!library) throw new Error("Project storage is unavailable.");
    const existing = library.readProject(projectId, STORY_VERSIONS_KEY, []);
    if (!Array.isArray(existing)) {
      throw new Error("Existing version history could not be read safely.");
    }
    const matching = existing.filter(function (record) {
      return record && record.version === 1 && record.projectId === projectId &&
        record.storyId === storyId && record.chapterId === chapterId &&
        typeof record.versionId === "string" &&
        typeof record.body === "string" && typeof record.createdAt === "string";
    }).sort(function (left, right) {
      return left.createdAt.localeCompare(right.createdAt);
    });
    const keepIds = new Set(matching.slice(-(MAX_STORY_VERSIONS - 1)).map(function (record) {
      return record.versionId;
    }));
    const retained = existing.filter(function (record) {
      const isMatchingVersion = record && record.version === 1 &&
        record.projectId === projectId && record.storyId === storyId &&
        record.chapterId === chapterId && typeof record.versionId === "string" &&
        typeof record.body === "string";
      return !isMatchingVersion || keepIds.has(record.versionId);
    });
    const next = retained.concat({
      version: 1,
      versionId: createId(),
      projectId: projectId,
      storyId: storyId,
      chapterId: chapterId,
      chapterTitle: chapterTitle || "Untitled chapter",
      body: body,
      wordCount: countManuscriptWords(body),
      createdAt: new Date().toISOString()
    });
    if (!library.writeProject(projectId, STORY_VERSIONS_KEY, next)) {
      throw new Error("Browser storage rejected the manuscript version.");
    }
    const storage = window.FictionTaleStorage;
    if (storage && typeof storage.flush === "function") await storage.flush();
    const storageKey = "FictionTales.projects." + projectId + ".story-versions.v1";
    if (storage && typeof storage.verify === "function" &&
        !(await storage.verify(storageKey, next))) {
      throw new Error("The manuscript version could not be verified in browser storage.");
    }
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

  function writingRecoveryId(storyId, chapterId) {
    return JSON.stringify([storyId, chapterId]);
  }

  function readWritingRecovery(projectId, storyId, chapterId) {
    const library = window.FictionTaleProjectLibrary;
    if (!library || !projectId) return null;
    const records = library.readProject(projectId, WRITING_RECOVERY_KEY, {});
    if (!records || typeof records !== "object" || Array.isArray(records)) return null;
    const record = records[writingRecoveryId(storyId, chapterId)];
    return record && record.version === 1 &&
      record.storyId === storyId && record.chapterId === chapterId &&
      typeof record.draft === "string" ? record : null;
  }

  function writeWritingRecoverySnapshot(state) {
    if (!state || !editorIsDirty(state)) return Promise.resolve(true);
    const library = window.FictionTaleProjectLibrary;
    if (!library) return Promise.reject(new Error("Project storage is unavailable."));
    const existing = library.readProject(state.projectId, WRITING_RECOVERY_KEY, {});
    if (!existing || typeof existing !== "object" || Array.isArray(existing)) {
      return Promise.reject(new Error("The writing recovery data could not be read safely."));
    }
    const recoveryId = writingRecoveryId(state.storyId, state.chapterId);
    const record = {
      version: 1,
      projectId: state.projectId,
      storyId: state.storyId,
      chapterId: state.chapterId,
      baseText: state.saved,
      draft: state.draft,
      updatedAt: new Date().toISOString()
    };
    const next = { ...existing, [recoveryId]: record };
    if (!library.writeProject(state.projectId, WRITING_RECOVERY_KEY, next)) {
      return Promise.reject(new Error("Browser storage rejected the recovery copy."));
    }
    const storage = window.FictionTaleStorage;
    const storageKey = "FictionTales.projects." + state.projectId + ".writing-recovery.v1";
    return Promise.resolve(storage && typeof storage.flush === "function"
      ? storage.flush()
      : undefined).then(function () {
      if (storage && typeof storage.verify === "function") {
        return Promise.resolve(storage.verify(storageKey, next)).then(function (verified) {
          if (!verified) throw new Error("The recovery copy could not be verified in browser storage.");
          return true;
        });
      }
      return true;
    }).then(function (verified) {
      state.recoveryStatus = "saved";
      state.recoveryMessage = "";
      const message = document.querySelector("[data-writing-recovery-error]");
      if (message) {
        message.textContent = "";
        message.hidden = true;
      }
      updateEditorStatus();
      return verified;
    });
  }

  function scheduleWritingRecovery(state) {
    if (!state || !editorIsDirty(state)) return;
    window.clearTimeout(state.recoveryTimer);
    state.recoveryStatus = "pending";
    updateEditorStatus();
    state.recoveryTimer = window.setTimeout(function () {
      state.recoveryWrite = Promise.resolve(state.recoveryWrite).catch(function () {}).then(function () {
        return writeWritingRecoverySnapshot(state);
      }).catch(function (error) {
        state.recoveryStatus = "error";
        state.recoveryMessage = error instanceof Error ? error.message : String(error);
        updateEditorStatus();
        const message = document.querySelector("[data-writing-recovery-error]");
        if (message) {
          message.textContent = "The recovery copy could not be saved. Keep this tab open and save your manuscript before leaving. " +
            state.recoveryMessage;
          message.hidden = false;
        }
        return false;
      });
    }, 350);
  }

  async function clearWritingRecovery(state) {
    if (!state) return true;
    window.clearTimeout(state.recoveryTimer);
    if (state.recoveryWrite) await state.recoveryWrite.catch(function () {});
    const library = window.FictionTaleProjectLibrary;
    if (!library) throw new Error("Project storage is unavailable.");
    const records = library.readProject(state.projectId, WRITING_RECOVERY_KEY, {});
    if (!records || typeof records !== "object" || Array.isArray(records)) {
      throw new Error("The writing recovery data could not be read safely.");
    }
    const recoveryId = writingRecoveryId(state.storyId, state.chapterId);
    if (!Object.prototype.hasOwnProperty.call(records, recoveryId)) return true;
    const nextRecords = { ...records };
    delete nextRecords[recoveryId];
    if (!library.writeProject(state.projectId, WRITING_RECOVERY_KEY, nextRecords)) {
      throw new Error("Browser storage rejected the recovery-copy removal.");
    }
    const storage = window.FictionTaleStorage;
    const storageKey = "FictionTales.projects." + state.projectId + ".writing-recovery.v1";
    if (storage && typeof storage.flush === "function") await storage.flush();
    if (storage && typeof storage.verify === "function" &&
        !(await storage.verify(storageKey, nextRecords))) {
      throw new Error("The recovery-copy removal could not be verified.");
    }
    state.recoveryStatus = "";
    state.recoveryMessage = "";
    const message = document.querySelector("[data-writing-recovery-error]");
    if (message) {
      message.textContent = "";
      message.hidden = true;
    }
    return true;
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
        unsaved: state.recoveryStatus === "saved"
          ? "Unsaved changes · recovery copy saved"
          : state.recoveryStatus === "error"
            ? "Unsaved changes · recovery unavailable"
            : "Unsaved changes",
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
    if (!state || !state.surface) return;
    window.clearTimeout(state.historyTimer);
    const snapshot = {
      value: state.draft,
      bookmark: captureEditorBookmark(state.surface)
    };
    const current = state.history[state.historyIndex];
    if (current && current.value === snapshot.value) {
      current.bookmark = snapshot.bookmark;
      return;
    }
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(snapshot);
    if (state.history.length > 80) state.history.shift();
    state.historyIndex = state.history.length - 1;
    updateEditorStatus();
  }

  function restoreEditorHistory(state, direction) {
    if (!state || !state.surface) return;
    pushEditorHistory(state);
    const nextIndex = state.historyIndex + direction;
    if (nextIndex < 0 || nextIndex >= state.history.length) return;
    state.historyIndex = nextIndex;
    const snapshot = state.history[nextIndex];
    state.draft = snapshot.value;
    state.surface.innerHTML = renderManuscript(state.draft);
    restoreEditorBookmark(state, snapshot.bookmark);
    state.surface.focus();
    state.status = editorIsDirty(state) ? "unsaved" : "saved";
    setEditorSelectionState(state.surface);
    const error = document.querySelector("[data-writing-save-error]");
    if (error) {
      error.hidden = true;
      error.textContent = "";
    }
    state.errorMessage = "";
    scheduleWritingToolsRefresh(state);
    scheduleWritingRecovery(state);
    updateEditorStatus();
  }

  function isInsideEditor(surface, node) {
    return Boolean(node && (node === surface || surface.contains(node)));
  }

  function cloneEditorSelection(surface) {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount ||
        !isInsideEditor(surface, selection.anchorNode) ||
        !isInsideEditor(surface, selection.focusNode)) return null;
    return selection.getRangeAt(0).cloneRange();
  }

  function restoreEditorSelection(state, preserveFocus) {
    if (!state || !state.surface) return;
    const selection = window.getSelection();
    const range = state.selectionRange;
    if (!selection || !range ||
        !isInsideEditor(state.surface, range.startContainer) ||
        !isInsideEditor(state.surface, range.endContainer)) return;
    selection.removeAllRanges();
    selection.addRange(range);
    if (!preserveFocus) state.surface.focus();
  }

  function currentEditorRange(state, preserveFocus) {
    if (!state || !state.surface) return null;
    const current = cloneEditorSelection(state.surface);
    if (current) {
      state.selectionRange = current.cloneRange();
      return current;
    }
    restoreEditorSelection(state, preserveFocus);
    return state.selectionRange ? state.selectionRange.cloneRange() : null;
  }

  function editorTextOffset(surface, node, offset) {
    const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
    let total = 0;
    while (walker.nextNode()) {
      const textNode = walker.currentNode;
      if (textNode === node) return total + Math.max(0, offset);
      if (node.nodeType === Node.ELEMENT_NODE && node.contains(textNode)) {
        const precedingChildren = Array.from(node.childNodes).slice(0, offset);
        const localOffset = precedingChildren.reduce(function (length, child) {
          return length + (child.textContent || "").length;
        }, 0);
        return total + localOffset;
      }
      total += (textNode.nodeValue || "").length;
    }
    return total;
  }

  function captureEditorBookmark(surface) {
    const range = cloneEditorSelection(surface);
    if (!range) return { start: 0, end: 0 };
    return {
      start: editorTextOffset(surface, range.startContainer, range.startOffset),
      end: editorTextOffset(surface, range.endContainer, range.endOffset)
    };
  }

  function editorPointAtOffset(surface, targetOffset, bias) {
    const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
    let remaining = Math.max(0, targetOffset);
    let last = null;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      last = node;
      const length = (node.nodeValue || "").length;
      if (remaining < length || (remaining === 0 && targetOffset === 0) ||
          (remaining === length && bias === "backward")) {
        return { node: node, offset: remaining };
      }
      remaining -= length;
    }
    return last
      ? { node: last, offset: (last.nodeValue || "").length }
      : { node: surface, offset: 0 };
  }

  function restoreEditorBookmark(state, bookmark) {
    if (!state || !state.surface) return;
    const selection = window.getSelection();
    if (!selection) return;
    const startOffset = bookmark ? bookmark.start : 0;
    const endOffset = bookmark ? bookmark.end : 0;
    const start = editorPointAtOffset(state.surface, startOffset, "forward");
    const end = editorPointAtOffset(state.surface, endOffset,
      startOffset === endOffset ? "forward" : "backward");
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    selection.removeAllRanges();
    selection.addRange(range);
    state.selectionRange = range.cloneRange();
  }

  function closestEditorElement(node, selector, surface) {
    let element = node && (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement);
    while (element && element !== surface) {
      if (element.matches(selector)) return element;
      element = element.parentElement;
    }
    return null;
  }

  function selectedEditorParagraphs(surface, range) {
    const paragraphs = Array.from(surface.querySelectorAll("p,h1,h2,h3,h4,h5,h6"));
    if (range.collapsed) {
      const current = closestEditorElement(range.startContainer, "p,h1,h2,h3,h4,h5,h6", surface);
      if (current) return [current];
      const child = surface.childNodes[range.startOffset];
      const fallback = child && child.nodeType === Node.ELEMENT_NODE
        ? child.matches("p,h1,h2,h3,h4,h5,h6")
          ? child
          : child.querySelector("p,h1,h2,h3,h4,h5,h6")
        : null;
      return fallback ? [fallback] : paragraphs.slice(0, 1);
    }
    const selectionStart = editorTextOffset(surface, range.startContainer, range.startOffset);
    const selectionEnd = editorTextOffset(surface, range.endContainer, range.endOffset);
    return paragraphs.filter(function (paragraph) {
      const paragraphStart = editorTextOffset(surface, paragraph, 0);
      const paragraphEnd = editorTextOffset(surface, paragraph, paragraph.childNodes.length);
      return selectionStart < paragraphEnd && selectionEnd > paragraphStart;
    });
  }

  function selectedEditorListBlocks(surface, range) {
    const blocks = Array.from(surface.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li"));
    if (range.collapsed) {
      const current = closestEditorElement(range.startContainer, "p,h1,h2,h3,h4,h5,h6,li", surface);
      if (current) return [current];
      return [];
    }
    const selectionStart = editorTextOffset(surface, range.startContainer, range.startOffset);
    const selectionEnd = editorTextOffset(surface, range.endContainer, range.endOffset);
    return blocks.filter(function (block) {
      const blockStart = editorTextOffset(surface, block, 0);
      const blockEnd = editorTextOffset(surface, block, block.childNodes.length);
      return selectionStart < blockEnd && selectionEnd > blockStart;
    }).filter(function (block) {
      return block.tagName === "LI" ||
        !closestEditorElement(block, "li", surface);
    });
  }

  function selectedEditorTextNodes(surface, range) {
    if (range.collapsed) return [];
    const selectionStart = editorTextOffset(surface, range.startContainer, range.startOffset);
    const selectionEnd = editorTextOffset(surface, range.endContainer, range.endOffset);
    const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
    const selected = [];
    let offset = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const nodeEnd = offset + (node.nodeValue || "").length;
      if (selectionStart < nodeEnd && selectionEnd > offset) selected.push(node);
      offset = nodeEnd;
    }
    return selected;
  }

  function pressedState(states) {
    if (!states.length || !states.some(Boolean)) return "false";
    return states.every(Boolean) ? "true" : "mixed";
  }

  function serializeInlineNode(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName.toLowerCase();
    if (tag === "br") return "\n";
    if (tag === "img") {
      const source = safeImageSource(node.getAttribute("src"));
      if (!source) return node.getAttribute("alt") || "";
      const alt = (node.getAttribute("alt") || "").replace(/([\\\]])/g, "\\$1");
      return "![" + alt + "](" + source.replace(/[()]/g, "\\$&") + ")";
    }
    const content = Array.from(node.childNodes).map(serializeInlineNode).join("");
    if (tag === "strong" || tag === "b") return "**" + content + "**";
    if (tag === "em" || tag === "i") return "*" + content + "*";
    if (tag === "u") return "<u>" + content + "</u>";
    if (tag === "del" || tag === "s" || tag === "strike") return "~~" + content + "~~";
    return content;
  }

  function serializeEditorNodes(nodes) {
    const output = [];
    let inline = "";
    function flushInline() {
      if (inline) output.push(inline);
      inline = "";
    }
    Array.from(nodes).forEach(function (node) {
      if (node.nodeType !== Node.ELEMENT_NODE) {
        inline += serializeInlineNode(node);
        return;
      }
      const tag = node.tagName.toLowerCase();
      if (tag === "hr") {
        flushInline();
        output.push("***");
      } else if (tag === "blockquote" || tag === "ul" || tag === "ol" ||
          /^h[1-6]$/.test(tag) || tag === "p" ||
          (tag === "div" && node.querySelector("p,h1,h2,h3,h4,h5,h6,blockquote,ul,ol"))) {
        flushInline();
        output.push(serializeEditorBlock(node));
      } else {
        inline += serializeInlineNode(node);
      }
    });
    flushInline();
    return output.filter(Boolean).join("\n\n");
  }

  function serializeEditorBlock(element) {
    const tag = element.tagName.toLowerCase();
    if (tag === "blockquote") {
      const content = serializeEditorNodes(element.childNodes);
      return content.split("\n").map(function (line) { return line ? "> " + line : ">"; }).join("\n");
    }
    if (tag === "ul" || tag === "ol") {
      const items = Array.from(element.children).filter(function (child) {
        return child.tagName === "LI";
      });
      return items.map(function (item, index) {
        const content = serializeEditorNodes(item.childNodes).replace(/\n\n/g, "\n").trim();
        return (tag === "ol" ? String(index + 1) + ". " : "- ") + content;
      }).join("\n");
    }
    if (tag === "div" && element.querySelector("p,h1,h2,h3,h4,h5,h6,blockquote,ul,ol")) {
      return serializeEditorNodes(element.childNodes);
    }
    const content = Array.from(element.childNodes).map(serializeInlineNode).join("");
    const heading = tag.match(/^h([3-6])$/);
    return heading ? "#".repeat(Number(heading[1])) + " " + content : content;
  }

  function serializeEditorSurface(surface) {
    return serializeEditorNodes(surface.childNodes).replace(/\r\n/g, "\n");
  }

  function buildSafePastedFragment(html, plain) {
    const fragment = document.createDocumentFragment();
    const DROP_SUBTREE = new Set([
      "script", "style", "iframe", "object", "embed", "applet", "svg", "math",
      "form", "input", "button", "select", "textarea", "link", "meta", "base",
      "noscript", "template", "head"
    ]);
    const TAG_MAP = {
      p: "p", div: "p", blockquote: "blockquote", ul: "ul", ol: "ol", li: "li",
      br: "br", hr: "hr",
      strong: "strong", b: "strong",
      em: "em", i: "em",
      u: "u",
      del: "del", s: "del", strike: "del"
    };

    function sanitizeNode(node, parent) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.nodeValue) parent.appendChild(document.createTextNode(node.nodeValue));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const rawTag = node.tagName.toLowerCase();
      if (DROP_SUBTREE.has(rawTag)) return;
      if (rawTag === "img") {
        const src = safeImageSource(node.getAttribute("src") || "");
        const alt = (node.getAttribute("alt") || "").slice(0, 300);
        if (src && !/^blob:/i.test(src)) {
          const img = document.createElement("img");
          img.setAttribute("src", src);
          img.setAttribute("alt", alt);
          img.setAttribute("loading", "lazy");
          img.setAttribute("referrerpolicy", "no-referrer");
          parent.appendChild(img);
        } else if (alt) {
          parent.appendChild(document.createTextNode(alt));
        }
        return;
      }
      const mapped = TAG_MAP[rawTag];
      if (!mapped) {
        Array.from(node.childNodes).forEach(function (child) { sanitizeNode(child, parent); });
        return;
      }
      const el = document.createElement(mapped);
      if (mapped === "hr") {
        el.className = "writing-scene-break";
        el.setAttribute("aria-label", "Scene break");
        parent.appendChild(el);
        return;
      }
      if (mapped === "br") {
        parent.appendChild(el);
        return;
      }
      Array.from(node.childNodes).forEach(function (child) { sanitizeNode(child, el); });
      parent.appendChild(el);
    }

    if (html && typeof DOMParser === "function") {
      try {
        const doc = new DOMParser().parseFromString(html, "text/html");
        Array.from(doc.body.childNodes).forEach(function (child) { sanitizeNode(child, fragment); });
        if (fragment.childNodes.length) return fragment;
      } catch (error) {
        // Fall through to plain-text paste.
      }
    }

    const lines = String(plain || "").replace(/\r\n?/g, "\n").split("\n");
    lines.forEach(function (line, index) {
      if (index > 0) fragment.appendChild(document.createElement("br"));
      if (line) fragment.appendChild(document.createTextNode(line));
    });
    return fragment;
  }

  function applyEditorInput(state) {
    state.draft = serializeEditorSurface(state.surface);
    state.status = editorIsDirty(state) ? "unsaved" : "saved";
    state.errorMessage = "";
    const error = document.querySelector("[data-writing-save-error]");
    if (error) {
      error.hidden = true;
      error.textContent = "";
    }
    scheduleWritingRecovery(state);
    window.clearTimeout(state.historyTimer);
    state.historyTimer = window.setTimeout(function () { pushEditorHistory(state); }, 350);
    setEditorSelectionState(state.surface);
    updateEditorStatus();
    scheduleWritingToolsRefresh(state);
  }

  function rememberEditorSelection(state) {
    if (!state || !state.surface) return;
    const range = cloneEditorSelection(state.surface);
    if (range) state.selectionRange = range;
    setEditorSelectionState(state.surface);
  }

  function runEditorCommand(state, command) {
    if (!currentEditorRange(state)) return;
    state.surface.focus();
    document.execCommand(command, false, null);
    state.surface.dispatchEvent(new Event("input", { bubbles: true }));
    rememberEditorSelection(state);
    pushEditorHistory(state);
  }

  function setEditorHeading(state, level) {
    const headingControl = document.querySelector("[data-writing-heading]");
    const preserveHeadingFocus = document.activeElement === headingControl;
    const range = currentEditorRange(state, true);
    if (!range) return;
    const bookmark = captureEditorBookmark(state.surface);
    const paragraphs = selectedEditorParagraphs(state.surface, range);
    if (!paragraphs.length) return;
    paragraphs.forEach(function (paragraph) {
      const tagName = level ? "h" + level : "p";
      if (paragraph.tagName.toLowerCase() === tagName) return;
      const replacement = document.createElement(tagName);
      while (paragraph.firstChild) replacement.appendChild(paragraph.firstChild);
      paragraph.replaceWith(replacement);
    });
    restoreEditorBookmark(state, bookmark);
    if (preserveHeadingFocus) headingControl.focus({ preventScroll: true });
    state.surface.dispatchEvent(new Event("input", { bubbles: true }));
    rememberEditorSelection(state);
    pushEditorHistory(state);
  }

  function setEditorQuote(state) {
    const range = currentEditorRange(state);
    if (!range) return;
    const bookmark = captureEditorBookmark(state.surface);
    const paragraphs = selectedEditorParagraphs(state.surface, range).filter(function (paragraph) {
      return paragraph.tagName === "P";
    });
    if (!paragraphs.length) return;
    const allQuoted = paragraphs.every(function (paragraph) {
      return Boolean(closestEditorElement(paragraph, "blockquote", state.surface));
    });
    if (allQuoted) {
      const groups = new Map();
      paragraphs.forEach(function (paragraph) {
        const quote = closestEditorElement(paragraph, "blockquote", state.surface);
        if (!groups.has(quote)) groups.set(quote, new Set());
        groups.get(quote).add(paragraph);
      });
      groups.forEach(function (selected, quote) {
        const replacement = document.createDocumentFragment();
        let pendingQuote = null;
        Array.from(quote.childNodes).forEach(function (child) {
          if (selected.has(child)) {
            if (pendingQuote) {
              replacement.appendChild(pendingQuote);
              pendingQuote = null;
            }
            replacement.appendChild(child);
          } else {
            if (!pendingQuote) pendingQuote = document.createElement("blockquote");
            pendingQuote.appendChild(child);
          }
        });
        if (pendingQuote) replacement.appendChild(pendingQuote);
        quote.replaceWith(replacement);
      });
    } else {
      paragraphs.forEach(function (paragraph) {
        if (closestEditorElement(paragraph, "blockquote", state.surface)) return;
        const quote = document.createElement("blockquote");
        paragraph.parentNode.insertBefore(quote, paragraph);
        quote.appendChild(paragraph);
      });
    }
    if (range.collapsed) {
      state.surface.focus();
      placeCaret(state, paragraphs[0]);
    } else {
      restoreEditorBookmark(state, bookmark);
      state.surface.focus();
    }
    state.surface.dispatchEvent(new Event("input", { bubbles: true }));
    rememberEditorSelection(state);
    pushEditorHistory(state);
  }

  function placeCaret(state, element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(!element.textContent);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    state.selectionRange = range.cloneRange();
  }

  // Enter keeps styles you turned off switched off; Enter on an empty quote line leaves the quote.
  function handleEditorEnter(state, event) {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || state.editable === false) return;
    const selection = window.getSelection();
    if (!selection.rangeCount) return;
    const line = closestEditorElement(selection.anchorNode, "p", state.surface);
    const quote = line && closestEditorElement(line, "blockquote", state.surface);
    if (quote && selection.isCollapsed && !line.textContent) {
      event.preventDefault();
      const rest = document.createElement("blockquote");
      while (line.nextSibling) rest.appendChild(line.nextSibling);
      quote.after(line);
      if (rest.textContent) line.after(rest);
      if (!quote.firstChild) quote.remove();
      placeCaret(state, line);
      state.surface.dispatchEvent(new Event("input", { bubbles: true }));
      rememberEditorSelection(state);
      pushEditorHistory(state);
      return;
    }
    const commands = ["bold", "italic", "underline", "strikeThrough"];
    const before = commands.map(function (command) { return document.queryCommandState(command); });
    window.setTimeout(function () {
      commands.forEach(function (command, index) {
        if (document.queryCommandState(command) !== before[index]) document.execCommand(command, false, null);
      });
      rememberEditorSelection(state);
    }, 0);
  }

  function rebuildSelectedList(list, selectedItems, targetType) {
    const selected = new Set(selectedItems);
    const fragment = document.createDocumentFragment();
    let activeList = null;
    let activeType = "";
    function flushList() {
      if (!activeList) return;
      fragment.appendChild(activeList);
      activeList = null;
      activeType = "";
    }
    Array.from(list.children).forEach(function (item) {
      if (item.tagName !== "LI") return;
      const isSelected = selected.has(item);
      const nextType = isSelected && targetType ? targetType : isSelected ? "" : list.tagName.toLowerCase();
      if (!nextType) {
        flushList();
        const paragraph = document.createElement("p");
        while (item.firstChild) paragraph.appendChild(item.firstChild);
        fragment.appendChild(paragraph);
        return;
      }
      if (!activeList || activeType !== nextType) {
        flushList();
        activeType = nextType;
        activeList = document.createElement(nextType);
      }
      activeList.appendChild(item);
    });
    flushList();
    list.replaceWith(fragment);
  }

  function setEditorList(state, listType) {
    const range = currentEditorRange(state);
    if (!range) return;
    const bookmark = captureEditorBookmark(state.surface);
    const blocks = selectedEditorListBlocks(state.surface, range);
    if (!blocks.length) return;
    const listTag = listType.toUpperCase();
    const listItems = blocks.filter(function (block) { return block.tagName === "LI"; });
    const paragraphBlocks = blocks.filter(function (block) { return block.tagName !== "LI"; });
    if (listItems.length === blocks.length) {
      const groups = new Map();
      listItems.forEach(function (item) {
        const list = item.parentElement;
        if (!list || !["UL", "OL"].includes(list.tagName)) return;
        if (!groups.has(list)) groups.set(list, []);
        groups.get(list).push(item);
      });
      groups.forEach(function (items, list) {
        const allSelected = Array.from(list.children).filter(function (child) {
          return child.tagName === "LI";
        }).every(function (child) { return items.includes(child); });
        if (allSelected && list.tagName === listTag) {
          rebuildSelectedList(list, items, null);
        } else if (list.tagName !== listTag) {
          rebuildSelectedList(list, items, listType);
        }
      });
    } else {
      const groups = new Map();
      paragraphBlocks.forEach(function (block) {
        const parent = block.parentElement;
        if (!groups.has(parent)) groups.set(parent, []);
        groups.get(parent).push(block);
      });
      groups.forEach(function (items, parent) {
        items.sort(function (first, second) {
          return Array.prototype.indexOf.call(parent.children, first) -
            Array.prototype.indexOf.call(parent.children, second);
        });
        let group = [];
        function wrapGroup() {
          if (!group.length) return;
          const list = document.createElement(listType);
          parent.insertBefore(list, group[0]);
          group.forEach(function (block) {
            const item = document.createElement("li");
            while (block.firstChild) item.appendChild(block.firstChild);
            list.appendChild(item);
            block.remove();
          });
          group = [];
        }
        items.forEach(function (block) {
          if (block.parentElement !== parent) return;
          if (group.length) {
            const previous = group[group.length - 1];
            const previousIndex = Array.prototype.indexOf.call(parent.children, previous);
            const currentIndex = Array.prototype.indexOf.call(parent.children, block);
            if (currentIndex !== previousIndex + 1) wrapGroup();
          }
          group.push(block);
        });
        wrapGroup();
      });
    }
    restoreEditorBookmark(state, bookmark);
    state.surface.focus();
    state.surface.dispatchEvent(new Event("input", { bubbles: true }));
    rememberEditorSelection(state);
    pushEditorHistory(state);
  }

  function setEditorSelectionState(surface) {
    const state = writingEditorState;
    if (!state || state.surface !== surface) return;
    const range = cloneEditorSelection(surface) || state.selectionRange;
    if (range) state.selectionRange = range.cloneRange();
    const details = document.querySelector("#story-details");
    if (!details) return;
    const collapsed = !range || range.collapsed;
    const inlineTags = {
      bold: "strong,b",
      italic: "em,i",
      underline: "u",
      strikethrough: "del,s,strike"
    };
    Object.keys(inlineTags).forEach(function (format) {
      const button = details.querySelector('[data-writing-format="' + format + '"]');
      if (!button) return;
      let states = [];
      if (range && collapsed) {
        states = [document.queryCommandState(format === "strikethrough" ? "strikeThrough" : format)];
      } else if (range) {
        states = selectedEditorTextNodes(surface, range).map(function (node) {
          return Boolean(closestEditorElement(node, inlineTags[format], surface));
        });
      }
      button.setAttribute("aria-pressed", pressedState(states));
    });
    const paragraphs = range ? selectedEditorParagraphs(surface, range) : [];
    const quoteButton = details.querySelector('[data-writing-format="quote"]');
    if (quoteButton) {
      quoteButton.setAttribute("aria-pressed", pressedState(paragraphs.map(function (paragraph) {
        return Boolean(closestEditorElement(paragraph, "blockquote", surface));
      })));
    }
    const listBlocks = range ? selectedEditorListBlocks(surface, range) : [];
    [["unordered-list", "ul"], ["ordered-list", "ol"]].forEach(function (entry) {
      const button = details.querySelector('[data-writing-format="' + entry[0] + '"]');
      if (button) {
        button.setAttribute("aria-pressed", pressedState(listBlocks.map(function (block) {
          return Boolean(closestEditorElement(block, entry[1], surface));
        })));
      }
    });
    const headingSelect = details.querySelector("[data-writing-heading]");
    if (headingSelect) {
      const levels = paragraphs.map(function (paragraph) {
        return /^H[3-6]$/.test(paragraph.tagName) ? paragraph.tagName.slice(1) : "";
      });
      headingSelect.value = !levels.length
        ? "none"
        : levels.every(function (level) { return level === levels[0]; })
          ? (levels[0] || "normal")
          : "mixed";
    }
  }

  async function persistEditorDraft(state, options) {
    if (!state || !editorIsDirty(state)) return true;
    const settings = options || {};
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
      let versionError = "";
      if (!settings.skipVersionSnapshot) {
        try {
          await appendStoryVersion(project.id, story.id, state.chapterId, state.saved, chapter.title);
        } catch (error) {
          versionError = error instanceof Error ? error.message : String(error);
        }
      }
      if (versionError && settings.requireVersionSnapshot) {
        state.status = "error";
        state.errorMessage = "The current version could not be preserved, so restoration was cancelled. " +
          versionError;
        updateEditorStatus();
        const saveError = document.querySelector("[data-writing-save-error]");
        if (saveError) {
          saveError.textContent = state.errorMessage;
          saveError.hidden = false;
        }
        return false;
      }
      const heading = String(chapter.sectionText || "").match(/^#{1,2}[ \t]+[^\r\n]*(?:\r?\n|$)/);
      const headingLine = heading ? heading[0] : chapter.headingPrefix + " " + chapter.title + "\n";
      const savingDraft = state.draft;
      chapter.sectionText = headingLine + state.leading + savingDraft + state.trailing;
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
      state.saved = savingDraft;
      state.status = "saved";
      state.errorMessage = "";
      const versionMessage = document.querySelector("[data-writing-version-error]");
      if (versionMessage) {
        versionMessage.textContent = versionError
          ? "The manuscript was saved, but its previous version could not be added to history: " + versionError
          : "";
        versionMessage.hidden = !versionError;
      }
      try {
        await clearWritingRecovery(state);
      } catch (recoveryError) {
        state.recoveryStatus = "error";
        state.recoveryMessage = recoveryError instanceof Error
          ? recoveryError.message
          : String(recoveryError);
        state.errorMessage = "The manuscript was saved, but its old recovery copy could not be removed. " +
          state.recoveryMessage;
      }
      const errorMessage = document.querySelector("[data-writing-save-error]");
      if (errorMessage) {
        errorMessage.textContent = state.errorMessage;
        errorMessage.hidden = !state.errorMessage;
      }
      const recoveryError = document.querySelector("[data-writing-recovery-error]");
      if (recoveryError && !state.recoveryMessage) {
        recoveryError.textContent = "";
        recoveryError.hidden = true;
      }
      updateEditorStatus();
      const toolsPanel = document.querySelector("[data-writing-tools-panel]");
      const toolsSession = getWritingToolsSession(project.id, story.id);
      if (toolsPanel) {
        refreshWritingToolStatistics(project, story, state, toolsSession, toolsPanel);
        renderStoryVersionList(toolsPanel, project.id, story.id, chapter);
      }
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
      if (cover && !cover.endsWith("CreativeStudio-banner.svg")) return cover;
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

  function storyCharactersMarkup(project, story) {
    const characters = window.FictionTaleProjectLibrary.readProject(project.id, "FictionTales.characters.v1", []);
    const linked = Array.isArray(story.characterIds) ? story.characterIds : [];
    const rows = (Array.isArray(characters) ? characters : []).filter(function (c) {
      return c && (!c.archivedAt || linked.includes(c.id));
    }).map(function (c) {
      return '<li><label><input type="checkbox" data-story-character="' + escapeHtml(c.id) + '"' +
        (linked.includes(c.id) ? " checked" : "") + '> ' + escapeHtml(c.name || "Unnamed character") + '</label></li>';
    }).join("");
    return '<section class="story-chapter-section" aria-labelledby="story-characters-title">' +
      '<div class="story-chapter-heading"><h2 id="story-characters-title">Characters in this story</h2></div>' +
      (rows ? '<ul class="story-character-links">' + rows + '</ul>'
        : '<p><a href="#project-characters/new">Create a character</a> to link it to this story.</p>') +
      '</section>';
  }

  document.addEventListener("change", function (event) {
    const box = event.target.closest && event.target.closest("[data-story-character]");
    if (!box) return;
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === selectedStoryId(); });
    if (!story) return;
    const ids = new Set(Array.isArray(story.characterIds) ? story.characterIds : []);
    if (box.checked) ids.add(box.dataset.storyCharacter); else ids.delete(box.dataset.storyCharacter);
    story.characterIds = Array.from(ids);
    story.updatedAt = new Date().toISOString();
    if (!replaceStory(project, story)) {
      box.checked = !box.checked;
      showStatus("The character link could not be saved. Check browser storage.");
    }
  });

  function formatChapterStatusLabel(index, title) {
    const label = String(title || "Untitled chapter").trim() || "Untitled chapter";
    if (/^chapter\s+\d+/i.test(label)) return label;
    return "Chapter " + String(index + 1).padStart(2, "0") + " · " + label;
  }

  window.FictionTaleStories = {
    continueRoute: continueWritingRoute,
    saveActiveDraft: async function () {
      const state = writingEditorState;
      if (!state || !editorIsDirty(state)) return { ok: true };
      const saved = await persistEditorDraft(state);
      if (!saved) {
        return {
          ok: false,
          message: state.errorMessage || "The manuscript could not be saved. Please try again before reloading."
        };
      }
      return { ok: true };
    },
    chapters: function (story) {
      return getChapterViews(story).map(function (c) {
        return { chapterId: c.chapterId, title: c.title, updatedAt: c.updatedAt,
          body: splitEditorBody(c.sectionText).text };
      });
    },
    wordCount: function (story) { return storyStats(story).words; }
  };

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
      const words = countManuscriptWords(splitEditorBody(chapter.sectionText).text);
      const summary = meta.summary || "";
      const status = formatStatus(meta.status || "drafting");
      return '<li class="chapter-row" data-drag="chapter" data-drag-id="' + index + '" data-drop="chapter" data-chapter-index="' + index + '" data-chapter-id="' + escapeHtml(chapter.chapterId || "") + '">' +
        '<span class="chapter-position"><button type="button" class="drag-handle" aria-label="Drag to reorder chapter" tabindex="-1">⠿</button>' + String(index + 1).padStart(2, "0") + '</span>' +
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

  function scheduleAutosave(state) {
    window.clearTimeout(state.autosaveTimer);
    state.autosaveTimer = window.setTimeout(async function () {
      // Leave unresolved recovery copies and discarded sessions alone.
      if (state !== writingEditorState || state.recoveryAvailable || state.editable === false) return;
      if (state.autosaving) { scheduleAutosave(state); return; }
      state.autosaving = true;
      // Keep version history useful: at most one snapshot every five minutes.
      const recent = Date.now() - (state.snapshotAt || 0) < 300000;
      if (!recent) state.snapshotAt = Date.now();
      await persistEditorDraft(state, { skipVersionSnapshot: recent });
      state.autosaving = false;
    }, 1500);
  }

  function addSection(storyId) {
    const project = getProject();
    const story = project && readStories(project).find(function (entry) { return entry.id === storyId; });
    if (!story) return;
    const count = getChapterViews(story).length + 1;
    const title = "Untitled chapter " + count;
    const now = new Date().toISOString();
    const meta = { chapterId: createChapterId(), title: title, summary: "", status: "draft", position: count, updatedAt: now };
    const separator = !story.text ? "" : story.text.endsWith("\n") ? "\n" : "\n\n";
    story.text = (story.text || "") + separator + "## " + title + "\n\n";
    story.chapterMeta = (Array.isArray(story.chapterMeta) ? story.chapterMeta : []).concat(meta);
    story.updatedAt = now;
    if (!replaceStory(project, story)) {
      showStatus("The chapter could not be saved. Check browser storage.");
      return;
    }
    location.hash = writingWorkspaceRoute(story.id, meta.chapterId);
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

  document.addEventListener("ft-drop", function (event) {
    const row = event.target.closest('[data-drop="chapter"]');
    if (!row) return;
    const from = Number(event.detail.id);
    const offset = Number(row.dataset.chapterIndex) - from;
    if (offset) moveChapter(from, offset);
  });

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

  function isStoryPreviewRoute() {
    return location.hash.split("/")[2] === "preview";
  }

  function writingWorkspaceRoute(storyId, chapterId) {
    return "#project-stories/" + encodeURIComponent(storyId) + "/writing/" + encodeURIComponent(chapterId);
  }

  function continueWritingRoute(story) {
    const chapterViews = getChapterViews(story);
    if (!chapterViews.length) {
      return "#project-stories/" + encodeURIComponent(story.id);
    }
    let lastEdited = null;
    chapterViews.forEach(function (chapter) {
      const updatedAt = chapter.meta && typeof chapter.meta.updatedAt === "string"
        ? chapter.meta.updatedAt
        : "";
      if (!updatedAt || !chapter.chapterId) return;
      if (!lastEdited || updatedAt > lastEdited.updatedAt) {
        lastEdited = { chapterId: chapter.chapterId, updatedAt: updatedAt };
      }
    });
    const targetChapterId = lastEdited
      ? lastEdited.chapterId
      : (chapterViews[0].chapterId || "");
    if (!targetChapterId) {
      return "#project-stories/" + encodeURIComponent(story.id);
    }
    return writingWorkspaceRoute(story.id, targetChapterId);
  }

  function storyPreviewRoute(storyId, mode, chapterId) {
    const route = "#project-stories/" + encodeURIComponent(storyId) + "/preview/" + mode;
    return mode === "chapter" && chapterId
      ? route + "/" + encodeURIComponent(chapterId)
      : route;
  }

  function selectedPreviewMode() {
    const parts = location.hash.split("/");
    return parts[3] === "chapter" ? "chapter" : "story";
  }

  function selectedPreviewChapterId() {
    const parts = location.hash.split("/");
    return parts[4] ? decodeURIComponent(parts[4]) : "";
  }

  function selectedChapterId() {
    const parts = location.hash.split("/");
    return parts[3] ? decodeURIComponent(parts[3]) : "";
  }

  function safeImageSource(source) {
    if (window.FictionTaleImagePolicy && typeof window.FictionTaleImagePolicy.safeImageSource === "function") {
      return window.FictionTaleImagePolicy.safeImageSource(source, { allowRemote: false, allowDataUrl: true, allowBlob: true });
    }
    const value = String(source || "").trim();
    if (/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(value)) return value;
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
    const raw = String(text);
    let prefix = "FTALLOWEDTAG";
    while (raw.includes(prefix)) prefix += "X";
    const allowedTagPattern = /<\/?(?:u|s|del)>/gi;
    const allowedTags = [];
    const marked = raw.replace(allowedTagPattern, function (tag) {
      const token = prefix + allowedTags.length + "TOKEN";
      allowedTags.push(tag.toLowerCase().replace(/^<s>/, "<del>").replace(/^<\/s>/, "</del>"));
      return token;
    });
    const escaped = escapeHtml(marked);
    const tokenPattern = new RegExp(prefix + "(\\d+)TOKEN", "g");
    return escaped
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/__(.+?)__/g, "<strong>$1</strong>")
      .replace(/~~(.+?)~~/g, "<del>$1</del>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/(^|[^\\])_(.+?)_(?!\w)/g, "$1<em>$2</em>")
      .replace(tokenPattern, function (token, index) {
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

  function collectVisibleEditorText(root) {
    let text = "";
    const segments = [];
    const blockTags = new Set(["blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ol", "p", "ul"]);
    function boundary() {
      if (text && !text.endsWith("\n")) text += "\n";
    }
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.nodeValue) return;
        const start = text.length;
        text += node.nodeValue;
        segments.push({ node: node, start: start, end: text.length });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName.toLowerCase();
      const isBlock = blockTags.has(tag) || tag === "hr";
      if (isBlock) boundary();
      if (tag === "br" || tag === "hr") {
        boundary();
        return;
      }
      Array.from(node.childNodes).forEach(visit);
      if (isBlock) boundary();
    }
    Array.from(root.childNodes).forEach(visit);
    return { text: text, segments: segments };
  }

  function editorRangeForTextOffsets(visible, start, end) {
    const startSegment = visible.segments.find(function (segment) {
      return start >= segment.start && start < segment.end;
    });
    const endOffset = Math.max(start, end - 1);
    const endSegment = visible.segments.find(function (segment) {
      return endOffset >= segment.start && endOffset < segment.end;
    });
    if (!startSegment || !endSegment) return null;
    const range = document.createRange();
    range.setStart(startSegment.node, start - startSegment.start);
    range.setEnd(endSegment.node, end - endSegment.start);
    return range;
  }

  function renderWritingFindResults(panel, session) {
    const list = panel.querySelector("[data-writing-find-results]");
    const status = panel.querySelector("[data-writing-find-status]");
    const count = panel.querySelector("[data-writing-find-count]");
    const previous = panel.querySelector("[data-writing-find-previous]");
    const next = panel.querySelector("[data-writing-find-next]");
    if (!list || !status || !count || !previous || !next) return;
    count.textContent = session.findTotal.toLocaleString();
    previous.disabled = !session.findResults.length;
    next.disabled = !session.findResults.length;
    if (!session.findTotal) {
      status.textContent = session.findQuery ? "No matches found." : "Enter text to search.";
    } else {
      status.textContent = "Match " + (session.findIndex + 1) + " of " +
        session.findResults.length.toLocaleString() + " navigable" +
        (session.findResults.length < session.findTotal
          ? " (" + session.findTotal.toLocaleString() + " found)"
          : "") + ". Select a result to navigate.";
    }
    list.innerHTML = session.findResults.slice(0, 250).map(function (match, index) {
      return '<li><button type="button" class="writing-find-result' +
        (index === session.findIndex ? ' is-active' : '') +
        '" data-writing-find-result="' + index + '">' +
        '<span>Chapter ' + String(match.chapterIndex + 1).padStart(2, "0") + '</span>' +
        '<strong>' + escapeHtml(match.title || "Untitled chapter") + '</strong>' +
        '<small>' + escapeHtml(match.snippet) + '</small></button></li>';
    }).join("");
    const overflow = panel.querySelector("[data-writing-find-overflow]");
    if (overflow) {
      const displayed = Math.min(250, session.findResults.length);
      overflow.hidden = session.findTotal <= displayed;
      overflow.textContent = "Showing the first " + displayed.toLocaleString() +
        " of " + session.findResults.length.toLocaleString() + " navigable results.";
    }
  }

  function searchManuscript(project, story, state, session, panel) {
    const query = session.findQuery.trim();
    session.findResults = [];
    session.findTotal = 0;
    session.findIndex = -1;
    if (!query) {
      renderWritingFindResults(panel, session);
      return;
    }
    const chapters = getChapterViews(story);
    const currentChapterId = state ? state.chapterId : selectedChapterId();
    const scope = session.findScope === "story" ? chapters : chapters.filter(function (chapter) {
      return chapter.chapterId === currentChapterId;
    });
    const expression = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
    const resultLimit = 10000;
    scope.forEach(function (chapter) {
      const body = chapterBodyForTools(chapter, story.id, state);
      const holder = chapter.chapterId === currentChapterId && state && state.surface
        ? state.surface
        : document.createElement("div");
      if (holder !== state?.surface) holder.innerHTML = renderManuscript(body);
      const visible = collectVisibleEditorText(holder);
      let match;
      while ((match = expression.exec(visible.text)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        session.findTotal += 1;
        if (session.findResults.length < resultLimit) {
          const snippetStart = Math.max(0, start - 42);
          const snippetEnd = Math.min(visible.text.length, end + 42);
          session.findResults.push({
            chapterId: chapter.chapterId,
            chapterIndex: chapter.index,
            title: chapter.title,
            start: start,
            end: end,
            snippet: visible.text.slice(snippetStart, snippetEnd).replace(/\n/g, " · ")
          });
        }
        if (!match[0].length) expression.lastIndex += 1;
      }
    });
    session.findIndex = session.findResults.length ? 0 : -1;
    renderWritingFindResults(panel, session);
  }

  function selectWritingFindResult(state, match) {
    if (!state || !state.surface || !match || state.chapterId !== match.chapterId) return false;
    const visible = collectVisibleEditorText(state.surface);
    const range = editorRangeForTextOffsets(visible, match.start, match.end);
    if (!range) return false;
    const selection = window.getSelection();
    if (!selection) return false;
    state.surface.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    rememberEditorSelection(state);
    const parent = range.startContainer.parentElement;
    if (parent) parent.scrollIntoView({ block: "center", behavior: "smooth" });
    return true;
  }

  function activateWritingFindResult(project, story, state, session, panel, index) {
    if (!session.findResults.length) return;
    const boundedIndex = (index + session.findResults.length) % session.findResults.length;
    session.findIndex = boundedIndex;
    const match = session.findResults[boundedIndex];
    renderWritingFindResults(panel, session);
    if (match.chapterId !== state?.chapterId) {
      pendingWritingFind = {
        projectId: project.id,
        storyId: story.id,
        chapterId: match.chapterId,
        resultIndex: boundedIndex
      };
      session.open = true;
      location.hash = writingWorkspaceRoute(story.id, match.chapterId);
      return;
    }
    if (!selectWritingFindResult(state, match)) {
      panel.querySelector("[data-writing-find-status]").textContent =
        "The match was found, but its text could not be selected in the editor.";
    }
  }

  function renderStoryVersionList(panel, projectId, storyId, chapter) {
    const list = panel.querySelector("[data-writing-version-list]");
    const message = panel.querySelector("[data-writing-version-message]");
    if (!list || !message) return;
    if (!chapter) {
      list.replaceChildren();
      message.textContent = "Create or select a chapter to view its saved versions.";
      return;
    }
    const result = readStoryVersions(projectId, storyId, chapter.chapterId);
    if (!result.available) {
      list.replaceChildren();
      message.textContent = "Version history is unavailable because its saved data could not be read safely.";
      return;
    }
    list.innerHTML = result.versions.map(function (version) {
      return '<li><button type="button" class="writing-version-entry" data-writing-version-preview="' +
        escapeHtml(version.versionId) + '">' +
        '<strong>' + escapeHtml(dateLabel(version.createdAt) || "Earlier version") + '</strong>' +
        '<span>' + Number(version.wordCount || 0).toLocaleString() + ' words</span>' +
        '</button></li>';
    }).join("");
    message.textContent = result.versions.length
      ? "Showing up to " + MAX_STORY_VERSIONS + " saved versions for this chapter."
      : "No saved versions yet. The previous saved text is captured when you save a manuscript change.";
  }

  function refreshWritingToolStatistics(project, story, state, session, panel) {
    if (!panel) return;
    const chapter = state
      ? getChapterViews(story).find(function (entry) { return entry.chapterId === state.chapterId; })
      : null;
    const chapterText = state ? state.draft : chapter ? splitEditorBody(chapter.sectionText).text : "";
    const chapterStats = manuscriptStats(chapterText);
    const wholeStoryStats = storyStats(story, state);
    const projectWords = projectWordCount(project, state);
    const values = {
      "chapter-words": chapterStats.words,
      "chapter-characters": chapterStats.characters,
      "chapter-paragraphs": chapterStats.paragraphs,
      "chapter-reading-time": chapterStats.readingMinutes,
      "story-words": wholeStoryStats.words,
      "story-characters": wholeStoryStats.characters,
      "story-paragraphs": wholeStoryStats.paragraphs,
      "story-chapters": wholeStoryStats.chapters,
      "story-reading-time": wholeStoryStats.readingMinutes
    };
    Object.keys(values).forEach(function (key) {
      const element = panel.querySelector('[data-writing-stat="' + key + '"]');
      if (element) element.textContent = Number(values[key]).toLocaleString();
    });
    const goalResult = readWritingGoalRecord(project.id);
    const goalStatus = panel.querySelector("[data-writing-goal-status]");
    const dailyProgress = panel.querySelector("[data-writing-daily-progress]");
    const dailyMeter = panel.querySelector("[data-writing-daily-meter]");
    const dailyTargetInput = panel.querySelector("[data-writing-daily-target]");
    const storyTargetInput = panel.querySelector("[data-writing-story-target]");
    const storyTarget = Number.isFinite(story.wordGoal) && story.wordGoal > 0 ? story.wordGoal : 0;
    if (storyTargetInput && document.activeElement !== storyTargetInput) {
      storyTargetInput.value = storyTarget ? String(storyTarget) : "";
    }
    const storyProgress = panel.querySelector("[data-writing-story-progress]");
    const storyMeter = panel.querySelector("[data-writing-story-meter]");
    if (storyProgress) {
      storyProgress.textContent = storyTarget
        ? wholeStoryStats.words.toLocaleString() + " of " + storyTarget.toLocaleString() +
          " words (" + Math.min(100, Math.round(wholeStoryStats.words / storyTarget * 100)) + "%)"
        : "No story word target set.";
    }
    if (storyMeter) {
      storyMeter.max = storyTarget || 1;
      storyMeter.value = storyTarget ? Math.min(wholeStoryStats.words, storyTarget) : 0;
      storyMeter.setAttribute("aria-label", storyTarget
        ? "Story word goal progress"
        : "No story word goal set");
    }
    if (!goalResult.available) {
      if (goalStatus) goalStatus.textContent = "Daily goal storage is unavailable or uses an unrecognized format.";
      if (dailyTargetInput) dailyTargetInput.disabled = true;
      if (dailyProgress) dailyProgress.textContent = "Progress unavailable.";
      if (dailyMeter) dailyMeter.value = 0;
      return;
    }
    const goal = goalResult.value;
    if (dailyTargetInput && document.activeElement !== dailyTargetInput) {
      dailyTargetInput.value = goal.dailyTarget > 0 ? String(goal.dailyTarget) : "";
    }
    if (goal.dailyTarget <= 0) {
      if (goalStatus) goalStatus.textContent = "Daily goal is optional and currently turned off.";
      if (dailyProgress) dailyProgress.textContent = "No daily target set.";
      if (dailyMeter) {
        dailyMeter.max = 1;
        dailyMeter.value = 0;
      }
      return;
    }
    const today = localDateKey();
    if (goal.dailyDate !== today) {
      if (goalStatus) goalStatus.textContent = "Starting today’s progress baseline…";
      if (dailyProgress) dailyProgress.textContent = "Updating daily baseline.";
      if (dailyMeter) dailyMeter.value = 0;
      if (!session.dailyRefreshPromise) {
        const nextGoal = { ...goal, dailyDate: today, baselineWords: projectWords };
        session.dailyRefreshPromise = writeWritingGoalRecord(project.id, nextGoal)
          .then(function () {
            session.dailyRefreshPromise = null;
            refreshWritingToolStatistics(project, story, state, session, panel);
          })
          .catch(function (error) {
            session.dailyRefreshPromise = null;
            if (goalStatus) goalStatus.textContent =
              "Daily progress could not be updated: " + (error instanceof Error ? error.message : String(error));
          });
      }
      return;
    }
    const dailyWords = Math.max(0, projectWords - goal.baselineWords);
    const dailyPercent = Math.min(100, Math.round(dailyWords / goal.dailyTarget * 100));
    if (goalStatus) goalStatus.textContent = "Progress is net project-wide manuscript growth since the start of today.";
    if (dailyProgress) {
      dailyProgress.textContent = dailyWords.toLocaleString() + " of " +
        goal.dailyTarget.toLocaleString() + " words (" + dailyPercent + "%)";
    }
    if (dailyMeter) {
      dailyMeter.max = goal.dailyTarget;
      dailyMeter.value = Math.min(dailyWords, goal.dailyTarget);
      dailyMeter.setAttribute("aria-label", "Daily word goal progress");
    }
  }

  function scheduleWritingToolsRefresh(state) {
    window.clearTimeout(writingToolsRefreshTimer);
    writingToolsRefreshTimer = window.setTimeout(function () {
      if (!state || writingEditorState !== state) return;
      const project = getProject();
      if (!project || project.id !== state.projectId) return;
      const story = readStories(project).find(function (entry) {
        return entry.id === state.storyId;
      });
      if (!story) return;
      const session = getWritingToolsSession(project.id, story.id);
      const panel = document.querySelector("[data-writing-tools-panel]");
      if (panel) refreshWritingToolStatistics(project, story, state, session, panel);
    }, 180);
  }

  function safeManuscriptFilename(value) {
    const name = String(value || "")
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .replace(/[.]+$/g, "")
      .slice(0, 100) || "manuscript";
    return /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name.split(".")[0])
      ? "manuscript-" + name
      : name;
  }

  function downloadManuscript(text, filename, mimeType) {
    const blob = new Blob([String(text || "")], {
      type: mimeType || "text/markdown;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportImageSource(source) {
    const safeSource = safeImageSource(source);
    if (!safeSource || /^blob:/i.test(safeSource)) return "";
    if (/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(safeSource)) {
      return safeSource;
    }
    try {
      const url = new URL(safeSource, location.href);
      return url.origin === location.origin && (url.protocol === "http:" || url.protocol === "https:")
        ? url.href
        : "";
    } catch (error) {
      return "";
    }
  }

  function renderedManuscriptMarkup(text, includeImages, standalone) {
    const sourceText = String(text || "").replace(
      /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
      function (marker, alt, source) {
        const supported = includeImages
          ? standalone ? exportImageSource(source) : safeImageSource(source)
          : "";
        return supported ? marker : (alt ? "[Image: " + alt + "]" : "[Image]");
      }
    );
    const container = document.createElement("div");
    container.innerHTML = renderManuscript(sourceText);
    container.querySelectorAll("img").forEach(function (image) {
      const alt = image.getAttribute("alt") || "";
      const source = includeImages
        ? standalone ? exportImageSource(image.getAttribute("src")) : safeImageSource(image.getAttribute("src"))
        : "";
      if (!source) {
        image.replaceWith(document.createTextNode(alt ? "[Image: " + alt + "]" : "[Image]"));
        return;
      }
      image.setAttribute("src", source);
    });
    return container.innerHTML;
  }

  function renderedManuscriptText(markup) {
    const container = document.createElement("div");
    container.innerHTML = markup;
    function textFor(node) {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      const tag = node.tagName.toLowerCase();
      if (tag === "img") {
        const alt = node.getAttribute("alt") || "";
        return alt ? "[Image: " + alt + "]" : "[Image]";
      }
      if (tag === "br") return "\n";
      if (tag === "hr") return "\n[Scene break]\n\n";
      const content = Array.from(node.childNodes).map(textFor).join("");
      if (tag === "li") {
        const parent = node.parentElement;
        const siblings = parent ? Array.from(parent.children).filter(function (child) {
          return child.tagName.toLowerCase() === "li";
        }) : [];
        const marker = parent && parent.tagName.toLowerCase() === "ol"
          ? String(siblings.indexOf(node) + 1) + ". "
          : "- ";
        return marker + content.trim() + "\n";
      }
      if (/^h[1-6]$/.test(tag)) return content.trim() + "\n\n";
      if (tag === "p") return content.trim() + "\n\n";
      if (tag === "blockquote") {
        return content.trim().split("\n").map(function (line) {
          return line ? "    " + line : "";
        }).join("\n") + "\n\n";
      }
      if (tag === "ul" || tag === "ol") return content + "\n";
      return content;
    }
    return Array.from(container.childNodes).map(textFor).join("")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function standaloneReadingHtml(story, sections, options, project) {
    const rootStyle = getComputedStyle(document.documentElement);
    const background = rootStyle.getPropertyValue("--color-background").trim() || "#fff";
    const text = rootStyle.getPropertyValue("--color-text").trim() || "#111";
    const muted = rootStyle.getPropertyValue("--color-muted").trim() || text;
    const border = rootStyle.getPropertyValue("--color-border").trim() || "#ccc";
    const accent = rootStyle.getPropertyValue("--color-accent").trim() || text;
    const title = story.title || "Untitled story";
    const author = typeof story.author === "string" ? story.author.trim() : "";
    const cover = options.includeImages && project
      ? exportImageSource(storyCover(project, story))
      : "";
    const introduction = [
      '<header class="book-title">',
      cover ? '<img class="book-cover" src="' + escapeHtml(cover) + '" alt="">' : "",
      '<h1>' + escapeHtml(title) + '</h1>',
      options.includeAuthor && author ? '<p class="book-author">' + escapeHtml(author) + '</p>' : "",
      options.includeDescription && story.summary
        ? '<p class="book-description">' + escapeHtml(story.summary) + '</p>' : "",
      '</header>'
    ].join("");
    const chapters = sections.map(function (section, index) {
      const chapterHeading = options.includeChapterTitles && section.chapterId
        ? '<h2>' + escapeHtml(section.title || "Untitled chapter") + '</h2>'
        : "";
      const source = renderedManuscriptMarkup(section.body, options.includeImages, true);
      return '<article class="book-chapter"' + (index ? ' data-page-break="true"' : "") + '>' +
        chapterHeading + '<div class="book-prose">' + source + '</div></article>';
    }).join("");
    return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta name="author" content="' + escapeHtml(options.includeAuthor ? author : "") + '">' +
      '<meta name="description" content="' + escapeHtml(options.includeDescription ? story.summary || "" : "") + '">' +
      '<title>' + escapeHtml(title) + '</title><style>' +
      'body{margin:0;background:' + background + ';color:' + text + ';font:18px/1.75 Georgia,"Times New Roman",serif}' +
      'main{width:min(44rem,calc(100% - 3rem));margin:3rem auto 6rem}' +
      '.book-title{border-bottom:1px solid ' + border + ';margin-bottom:3rem;padding:1rem 0 2rem;text-align:center}' +
      '.book-title h1,.book-chapter h2{font-family:Georgia,"Times New Roman",serif;font-weight:400;line-height:1.15}' +
      '.book-title h1{font-size:clamp(2.4rem,7vw,4rem);margin:.7rem 0}' +
      '.book-chapter h2{font-size:2rem;margin:0 0 1.8rem}' +
      '.book-author,.book-description{color:' + muted + '}.book-description{max-width:38rem;margin:1.5rem auto 0}' +
      '.book-cover{display:block;max-width:min(100%,22rem);max-height:24rem;object-fit:contain;margin:0 auto 1.5rem}' +
      '.book-chapter{margin:0 0 3rem}.book-prose{overflow-wrap:anywhere}' +
      '.book-prose p{margin:0 0 1.1em}.book-prose blockquote{border-left:2px solid ' + accent +
      ';color:' + muted + ';margin:1.2rem 0;padding-left:1rem}' +
      '.book-prose img{display:block;max-width:100%;height:auto;margin:1.5rem auto}' +
      '.book-prose hr{width:3rem;margin:2rem auto;border:0;border-top:1px solid ' + border + '}' +
      '.book-prose ul,.book-prose ol{padding-left:1.5em}' +
      '@page{margin:.75in}@media print{body{background:#fff;color:#111}.book-chapter[data-page-break="true"]{break-before:page}' +
      '.book-prose img{max-height:9in;break-inside:avoid}h1,h2{break-after:avoid}p,li{orphans:3;widows:3}' +
      'main{width:auto;margin:0}.book-title{padding-top:0}}' +
      '</style></head><body><main>' + introduction + chapters + '</main></body></html>';
  }

  function plainTextExport(story, sections, options) {
    const lines = [story.title || "Untitled story"];
    if (options.includeAuthor && typeof story.author === "string" && story.author.trim()) {
      lines.push("By " + story.author.trim());
    }
    if (options.includeDescription && story.summary) lines.push(story.summary);
    sections.forEach(function (section) {
      if (options.includeChapterTitles && section.chapterId) {
        lines.push("", section.title || "Untitled chapter", "");
      } else {
        lines.push("");
      }
      lines.push(renderedManuscriptText(
        renderedManuscriptMarkup(section.body, options.includeImages, false)
      ));
    });
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  }

  function markdownExport(story, sections, options) {
    function safeMarkdownText(value) {
      const tags = [];
      return String(value || "").replace(/<\/?(?:u|s|del)>/gi, function (tag) {
        const token = "FTEXPORTTAG" + tags.length + "TOKEN";
        tags.push(tag.toLowerCase());
        return token;
      }).replace(/</g, "&lt;")
        .replace(/FTEXPORTTAG(\d+)TOKEN/g, function (token, index) {
          return tags[Number(index)] || token;
        });
    }
    const lines = ["# " + safeMarkdownText(story.title || "Untitled story")];
    if (options.includeAuthor && typeof story.author === "string" && story.author.trim()) {
      lines.push("", "By " + safeMarkdownText(story.author.trim()));
    }
    if (options.includeDescription && story.summary) lines.push("", safeMarkdownText(story.summary));
    sections.forEach(function (section) {
      if (options.includeChapterTitles && section.chapterId) {
        lines.push("", "## " + safeMarkdownText(section.title || "Untitled chapter"), "");
      } else {
        lines.push("", "");
      }
      const body = section.body || "";
      const imageHandledBody = options.includeImages
        ? body
        : body.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, function (match, alt) {
            return alt ? "[Image: " + alt + "]" : "[Image]";
          });
      lines.push(safeMarkdownText(imageHandledBody));
    });
    return lines.join("\n").replace(/\n{4,}/g, "\n\n\n").trim() + "\n";
  }

  function printReadingHtml(html, title) {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return false;
    let printRequested = false;
    function requestPrint() {
      if (printRequested || printWindow.closed) return;
      printRequested = true;
      printWindow.focus();
      printWindow.print();
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.document.title = title;
    printWindow.addEventListener("load", requestPrint, { once: true });
    window.setTimeout(requestPrint, 500);
    return true;
  }

  function renderWritingToolsMarkup(project, story, chapter, session) {
    const goal = readWritingGoalRecord(project.id);
    const dailyTarget = goal.available && goal.value.dailyTarget > 0
      ? String(goal.value.dailyTarget)
      : "";
    const storyTarget = Number.isFinite(story.wordGoal) && story.wordGoal > 0
      ? String(story.wordGoal)
      : "";
    const exportChapters = getChapterViews(story).filter(function (entry) {
      return entry.extracted;
    });
    const exportChapterOptions = exportChapters.map(function (entry, index) {
      return '<option value="' + escapeHtml(entry.chapterId) + '"' +
        (chapter && entry.chapterId === chapter.chapterId ? " selected" : "") + '>' +
        String(index + 1).padStart(2, "0") + " · " +
        escapeHtml(entry.title || "Untitled chapter") + '</option>';
    }).join("");
    const hasAuthor = typeof story.author === "string" && story.author.trim();
    return '<section class="writing-tools-panel" id="writing-tools-panel" data-writing-tools-panel aria-label="Writing workspace tools"' +
      (session.open ? "" : " hidden") + '>' +
      '<details class="writing-tools-section" open><summary>Manuscript statistics</summary>' +
      '<div class="writing-tools-content">' +
      '<div class="writing-stats-columns">' +
      '<section aria-labelledby="writing-chapter-stats-title"><h3 id="writing-chapter-stats-title">Current chapter</h3>' +
      '<dl class="writing-stats-list">' +
      '<div><dt>Words</dt><dd data-writing-stat="chapter-words">0</dd></div>' +
      '<div><dt>Characters (with spaces)</dt><dd data-writing-stat="chapter-characters">0</dd></div>' +
      '<div><dt>Paragraphs</dt><dd data-writing-stat="chapter-paragraphs">0</dd></div>' +
      '<div><dt>Reading time</dt><dd><span data-writing-stat="chapter-reading-time">0</span> min</dd></div>' +
      '</dl></section>' +
      '<section aria-labelledby="writing-story-stats-title"><h3 id="writing-story-stats-title">Whole story</h3>' +
      '<dl class="writing-stats-list">' +
      '<div><dt>Words</dt><dd data-writing-stat="story-words">0</dd></div>' +
      '<div><dt>Characters (with spaces)</dt><dd data-writing-stat="story-characters">0</dd></div>' +
      '<div><dt>Paragraphs</dt><dd data-writing-stat="story-paragraphs">0</dd></div>' +
      '<div><dt>Chapters</dt><dd data-writing-stat="story-chapters">0</dd></div>' +
      '<div><dt>Reading time</dt><dd><span data-writing-stat="story-reading-time">0</span> min</dd></div>' +
      '</dl></section></div>' +
      '<p class="writing-tools-note">Counts use manuscript text, exclude chapter boundary headings and formatting markers, and estimate reading at 200 words per minute.</p>' +
      '</div></details>' +
      '<details class="writing-tools-section"' + (session.findQuery ? " open" : "") + '><summary>Find in manuscript</summary>' +
      '<div class="writing-tools-content">' +
      '<form class="writing-find-form" data-writing-find-form>' +
      '<label>Search text<input type="search" data-writing-find-query value="' + escapeHtml(session.findQuery) +
      '" autocomplete="off"></label>' +
      '<label>Search scope<select data-writing-find-scope>' +
      '<option value="chapter"' + (session.findScope === "chapter" ? " selected" : "") + '>Current chapter</option>' +
      '<option value="story"' + (session.findScope === "story" ? " selected" : "") + '>Entire story</option>' +
      '</select></label>' +
      '<button class="button button-secondary" type="submit">Find</button></form>' +
      '<p class="writing-tools-note">Read-only search uses the rendered manuscript. Replace is unavailable because replacements across serialized formatting markers cannot yet be guaranteed safe.</p>' +
      '<p class="writing-find-summary" aria-live="polite"><strong data-writing-find-count>0</strong> matches · <span data-writing-find-status role="status">Enter text to search.</span></p>' +
      '<div class="writing-find-navigation"><button class="button button-secondary" type="button" data-writing-find-previous disabled>Previous match</button>' +
      '<button class="button button-secondary" type="button" data-writing-find-next disabled>Next match</button></div>' +
      '<ol class="writing-find-results" data-writing-find-results></ol>' +
      '<p class="writing-tools-note" data-writing-find-overflow hidden></p>' +
      '</div></details>' +
      '<details class="writing-tools-section"><summary>Writing goals</summary>' +
      '<div class="writing-tools-content">' +
      '<form class="writing-goal-form" data-writing-story-goal-form>' +
      '<label>Story word target<input type="number" min="0" max="100000000" step="1" data-writing-story-target value="' +
      escapeHtml(storyTarget) + '" inputmode="numeric"></label>' +
      '<button class="button button-secondary" type="submit">Save story target</button></form>' +
      '<p class="writing-goal-progress" data-writing-story-progress>No story word target set.</p>' +
      '<progress data-writing-story-meter max="1" value="0" aria-label="Story word goal progress"></progress>' +
      '<form class="writing-goal-form" data-writing-daily-goal-form>' +
      '<label>Daily word target<input type="number" min="0" max="1000000" step="1" data-writing-daily-target value="' +
      escapeHtml(dailyTarget) + '" inputmode="numeric"' + (goal.available ? "" : " disabled") + '></label>' +
      '<button class="button button-secondary" type="submit"' + (goal.available ? "" : " disabled") +
      '>Save daily target</button></form>' +
      '<p class="writing-goal-progress" data-writing-daily-progress>No daily target set.</p>' +
      '<progress data-writing-daily-meter max="1" value="0" aria-label="Daily word goal progress"></progress>' +
      '<p class="writing-tools-note" data-writing-goal-status role="status">' +
      (goal.available ? "Goals are optional. A daily target tracks net project-wide manuscript growth." :
        "Daily goal storage is unavailable or uses an unrecognized format.") + '</p>' +
      '<p class="writing-tools-error" data-writing-goal-error role="alert" hidden></p>' +
      '</div></details>' +
      '<details class="writing-tools-section"><summary>Version history</summary>' +
      '<div class="writing-tools-content">' +
      '<p class="writing-tools-note">Saved manuscript versions are associated with this stable chapter ID. Unsaved drafts remain in recovery storage.</p>' +
      '<ol class="writing-version-list" data-writing-version-list></ol>' +
      '<p class="writing-tools-note" data-writing-version-message></p>' +
      '<p class="writing-tools-error" data-writing-version-error role="alert" hidden></p>' +
      '</div></details>' +
      '<details class="writing-tools-section"><summary>Export manuscript</summary>' +
      '<form class="writing-tools-content writing-export-form" data-writing-export-form>' +
      '<label>Export scope<select data-writing-export-scope>' +
      '<option value="story">Entire story</option>' +
      '<option value="selected"' + (chapter && chapter.extracted ? " selected" : "") +
      '>Selected chapters</option>' +
      '</select></label>' +
      '<label>Chapters<select data-writing-export-chapters multiple size="' +
      Math.min(Math.max(exportChapters.length, 2), 5) + '" aria-describedby="writing-export-chapters-help"' +
      (exportChapters.length ? "" : " disabled") + '>' + exportChapterOptions + '</select></label>' +
      '<p class="writing-tools-note" id="writing-export-chapters-help">Use Ctrl or Command to select more than one chapter.</p>' +
      '<label>Format<select data-writing-export-format><option value="txt">Plain text (.txt)</option>' +
      '<option value="md">Markdown (.md)</option><option value="html">Standalone HTML (.html)</option>' +
      '<option value="pdf">Print / Save as PDF</option></select></label>' +
      '<fieldset><legend>Include in export</legend>' +
      '<label><input type="checkbox" data-export-description checked> Story description</label>' +
      '<label><input type="checkbox" data-export-chapter-titles checked> Chapter titles</label>' +
      (hasAuthor
        ? '<label><input type="checkbox" data-export-author checked> Author information</label>'
        : '<p class="writing-tools-note">No author information is available for this story.</p>') +
      '<label><input type="checkbox" data-export-images checked> Supported images</label>' +
      '</fieldset>' +
      '<button class="button button-secondary" type="submit"' + (!story.text ? " disabled" : "") +
      '>Export saved manuscript</button>' +
      '<a class="button button-secondary writing-preview-launch" href="' +
      storyPreviewRoute(story.id, "story") + '">Preview full story</a>' +
      '<p class="writing-tools-note">Exports and previews use saved manuscript content only. Image references that cannot be safely resolved are represented by their alt text.</p>' +
      '<p class="writing-tools-error" data-writing-export-error role="alert" hidden></p>' +
      '</form></details></section>' +
      '<dialog class="writing-version-dialog" data-writing-version-dialog aria-labelledby="writing-version-dialog-title">' +
      '<h2 id="writing-version-dialog-title">Previous manuscript version</h2>' +
      '<p data-writing-version-meta></p>' +
      '<div class="writing-version-preview writing-prose" data-writing-version-preview></div>' +
      '<p class="writing-tools-error" data-writing-version-dialog-error role="alert" hidden></p>' +
      '<div class="writing-version-dialog-actions">' +
      '<button class="button button-primary" type="button" data-writing-version-restore>Restore this version</button>' +
      '<button class="button button-secondary" type="button" data-writing-version-close>Close preview</button>' +
      '</div></dialog>';
  }

  function bindWritingTools(project, story, chapter, state, session, details) {
    const panel = details.querySelector("[data-writing-tools-panel]");
    const toggle = details.querySelector("[data-writing-tools-toggle]");
    if (!panel || !toggle) return;
    toggle.addEventListener("click", function () {
      session.open = !session.open;
      panel.hidden = !session.open;
      toggle.setAttribute("aria-expanded", String(session.open));
      if (session.open) refreshWritingToolStatistics(project, story, state, session, panel);
    });

    refreshWritingToolStatistics(project, story, state, session, panel);
    renderStoryVersionList(panel, project.id, story.id, chapter);
    renderWritingFindResults(panel, session);

    const findForm = panel.querySelector("[data-writing-find-form]");
    findForm.addEventListener("submit", function (event) {
      event.preventDefault();
      session.findQuery = panel.querySelector("[data-writing-find-query]").value;
      session.findScope = panel.querySelector("[data-writing-find-scope]").value;
      searchManuscript(project, story, state, session, panel);
    });
    panel.querySelector("[data-writing-find-query]").addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        findForm.requestSubmit();
      }
    });
    panel.querySelector("[data-writing-find-previous]").addEventListener("click", function () {
      activateWritingFindResult(project, story, state, session, panel, session.findIndex - 1);
    });
    panel.querySelector("[data-writing-find-next]").addEventListener("click", function () {
      activateWritingFindResult(project, story, state, session, panel, session.findIndex + 1);
    });
    panel.querySelector("[data-writing-find-results]").addEventListener("click", function (event) {
      const button = event.target.closest("[data-writing-find-result]");
      if (button) {
        activateWritingFindResult(
          project, story, state, session, panel, Number(button.dataset.writingFindResult)
        );
      }
    });

    panel.querySelector("[data-writing-story-goal-form]").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const input = form.querySelector("[data-writing-story-target]");
      const error = panel.querySelector("[data-writing-goal-error]");
      const rawValue = input.value.trim();
      const target = rawValue ? Number(rawValue) : 0;
      if (!Number.isSafeInteger(target) || target < 0 || target > 100000000) {
        error.textContent = "Enter a whole-number story target between 0 and 100,000,000.";
        error.hidden = false;
        input.focus();
        return;
      }
      error.hidden = true;
      const saveButton = form.querySelector("button[type=submit]");
      saveButton.disabled = true;
      try {
        const stories = readStories(project);
        const targetStory = stories.find(function (entry) { return entry.id === story.id; });
        if (!targetStory) throw new Error("The story is no longer available.");
        targetStory.wordGoal = target;
        if (!writeStories(project, stories)) throw new Error("Browser storage rejected the story target.");
        const storage = window.FictionTaleStorage;
        if (storage && typeof storage.flush === "function") await storage.flush();
        const key = "FictionTales.projects." + project.id + ".stories.v1";
        if (storage && typeof storage.verify === "function" &&
            !(await storage.verify(key, stories))) {
          throw new Error("The story target could not be verified in browser storage.");
        }
        story.wordGoal = target;
        refreshWritingToolStatistics(project, story, state, session, panel);
        showStatus(target ? "Story word target saved." : "Story word target turned off.");
      } catch (saveError) {
        error.textContent = "The story target was not confirmed as saved. " +
          (saveError instanceof Error ? saveError.message : String(saveError));
        error.hidden = false;
      } finally {
        saveButton.disabled = false;
      }
    });

    panel.querySelector("[data-writing-daily-goal-form]").addEventListener("submit", async function (event) {
      event.preventDefault();
      const form = event.currentTarget;
      const input = form.querySelector("[data-writing-daily-target]");
      const error = panel.querySelector("[data-writing-goal-error]");
      const rawValue = input.value.trim();
      const target = rawValue ? Number(rawValue) : 0;
      if (!Number.isSafeInteger(target) || target < 0 || target > 1000000) {
        error.textContent = "Enter a whole-number daily target between 0 and 1,000,000.";
        error.hidden = false;
        input.focus();
        return;
      }
      const current = readWritingGoalRecord(project.id);
      if (!current.available) {
        error.textContent = "The existing daily goal data could not be read safely.";
        error.hidden = false;
        return;
      }
      error.hidden = true;
      const saveButton = form.querySelector("button[type=submit]");
      saveButton.disabled = true;
      try {
        const today = localDateKey();
        const shouldSetBaseline = target > 0 &&
          (current.value.dailyTarget <= 0 || current.value.dailyDate !== today);
        const nextGoal = {
          ...current.value,
          version: 1,
          dailyTarget: target,
          dailyDate: target ? today : "",
          baselineWords: target
            ? shouldSetBaseline ? projectWordCount(project, state) : current.value.baselineWords
            : 0
        };
        await writeWritingGoalRecord(project.id, nextGoal);
        refreshWritingToolStatistics(project, story, state, session, panel);
        showStatus(target ? "Daily word target saved." : "Daily word target turned off.");
      } catch (saveError) {
        error.textContent = "The daily target was not confirmed as saved. " +
          (saveError instanceof Error ? saveError.message : String(saveError));
        error.hidden = false;
      } finally {
        saveButton.disabled = false;
      }
    });

    const exportForm = panel.querySelector("[data-writing-export-form]");
    const exportScope = exportForm.querySelector("[data-writing-export-scope]");
    const exportChapterSelect = exportForm.querySelector("[data-writing-export-chapters]");
    const exportError = exportForm.querySelector("[data-writing-export-error]");
    exportScope.addEventListener("change", function () {
      exportChapterSelect.disabled = exportScope.value !== "selected" ||
        !exportChapterSelect.options.length;
    });
    exportForm.addEventListener("submit", function (event) {
      event.preventDefault();
      exportError.hidden = true;
      const storedStory = readStories(project).find(function (entry) { return entry.id === story.id; });
      if (!storedStory || !storedStory.text.trim()) {
        exportError.textContent = "The saved story is unavailable or has no manuscript content to export.";
        exportError.hidden = false;
        return;
      }

      const chapters = getChapterViews(storedStory).filter(function (entry) {
        return entry.extracted;
      });
      let sections;
      if (exportScope.value === "selected") {
        const selectedIds = new Set(Array.from(exportChapterSelect.selectedOptions).map(function (option) {
          return option.value;
        }));
        sections = chapters.filter(function (entry) {
          return selectedIds.has(entry.chapterId);
        });
        if (!sections.length) {
          exportError.textContent = "Select at least one saved chapter to export.";
          exportError.hidden = false;
          exportChapterSelect.focus();
          return;
        }
      } else if (chapters.length) {
        sections = chapters;
      } else {
        sections = [{
          chapterId: "",
          title: "",
          body: storedStory.text
        }];
      }
      sections = sections.map(function (entry) {
        return {
          chapterId: entry.chapterId || "",
          title: entry.title || "",
          position: Number.isInteger(entry.index) ? entry.index + 1 : 0,
          body: entry.chapterId ? splitEditorBody(entry.sectionText).text : entry.body
        };
      });

      const options = {
        includeDescription: exportForm.querySelector("[data-export-description]").checked,
        includeChapterTitles: exportForm.querySelector("[data-export-chapter-titles]").checked,
        includeAuthor: Boolean(exportForm.querySelector("[data-export-author]") &&
          exportForm.querySelector("[data-export-author]").checked),
        includeImages: exportForm.querySelector("[data-export-images]").checked
      };
      const format = exportForm.querySelector("[data-writing-export-format]").value;
      const chapterPart = sections.length === 1 && sections[0].chapterId
        ? "-chapter-" + String(sections[0].position).padStart(2, "0") + "-" +
          safeManuscriptFilename(sections[0].title)
        : sections.length < chapters.length && sections.length
          ? "-selected-chapters"
          : "";
      const baseFilename = safeManuscriptFilename(storedStory.title) + chapterPart;
      const html = standaloneReadingHtml(storedStory, sections, options, project);
      if (format === "pdf") {
        if (!printReadingHtml(html, storedStory.title || "FictionTale manuscript")) {
          exportError.textContent = "The print window was blocked. Allow pop-ups for FictionTale, then try again.";
          exportError.hidden = false;
          return;
        }
        showStatus("Print preview opened. Choose Save as PDF in the browser's print dialog.");
      } else if (format === "html") {
        downloadManuscript(html, baseFilename + ".html", "text/html;charset=utf-8");
        showStatus("Standalone HTML manuscript exported.");
      } else if (format === "txt") {
        downloadManuscript(
          plainTextExport(storedStory, sections, options),
          baseFilename + ".txt",
          "text/plain;charset=utf-8"
        );
        showStatus("Plain-text manuscript exported.");
      } else {
        downloadManuscript(
          markdownExport(storedStory, sections, options),
          baseFilename + ".md",
          "text/markdown;charset=utf-8"
        );
        showStatus("Markdown manuscript exported.");
      }
    });

    const versionDialog = details.querySelector("[data-writing-version-dialog]");
    panel.querySelector("[data-writing-version-list]").addEventListener("click", function (event) {
      const button = event.target.closest("[data-writing-version-preview]");
      if (!button || !chapter) return;
      const versions = readStoryVersions(project.id, story.id, chapter.chapterId);
      const version = versions.versions.find(function (entry) {
        return entry.versionId === button.dataset.writingVersionPreview;
      });
      if (!versions.available || !version) {
        panel.querySelector("[data-writing-version-message]").textContent =
          "That saved version is no longer available.";
        return;
      }
      session.previewVersionId = version.versionId;
      versionDialog.querySelector("[data-writing-version-meta]").textContent =
        (dateLabel(version.createdAt) || "Earlier version") + " · " +
        Number(version.wordCount || 0).toLocaleString() + " words · " +
        (version.chapterTitle || chapter.title);
      versionDialog.querySelector("[data-writing-version-preview]").innerHTML =
        renderManuscript(version.body);
      const restoreButton = versionDialog.querySelector("[data-writing-version-restore]");
      restoreButton.disabled = Boolean(state && editorIsDirty(state));
      const restoreError = versionDialog.querySelector("[data-writing-version-dialog-error]");
      restoreError.textContent = state && editorIsDirty(state)
        ? "Save or discard the current unsaved edits before restoring a saved version."
        : "";
      restoreError.hidden = !restoreError.textContent;
      versionDialog.showModal();
    });
    versionDialog.querySelector("[data-writing-version-close]").addEventListener("click", function () {
      versionDialog.close();
    });
    versionDialog.addEventListener("cancel", function (event) {
      event.preventDefault();
      versionDialog.close();
    });
    versionDialog.querySelector("[data-writing-version-restore]").addEventListener("click", async function (event) {
      const restoreButton = event.currentTarget;
      const restoreError = versionDialog.querySelector("[data-writing-version-dialog-error]");
      if (!state || editorIsDirty(state)) {
        restoreError.textContent = "Save or discard the current unsaved edits before restoring a saved version.";
        restoreError.hidden = false;
        restoreButton.disabled = true;
        return;
      }
      const version = readStoryVersions(project.id, story.id, state.chapterId).versions.find(function (entry) {
        return entry.versionId === session.previewVersionId;
      });
      if (!version) {
        restoreError.textContent = "This saved version is no longer available.";
        restoreError.hidden = false;
        return;
      }
      if (version.body === state.saved) {
        versionDialog.close();
        showStatus("This version already matches the saved chapter.");
        return;
      }
      restoreButton.disabled = true;
      restoreError.hidden = true;
      try {
        const currentChapter = getChapterViews(readStories(project).find(function (entry) {
          return entry.id === story.id;
        }) || story).find(function (entry) { return entry.chapterId === state.chapterId; });
        await appendStoryVersion(project.id, story.id, state.chapterId, state.saved,
          currentChapter ? currentChapter.title : chapter.title);
        state.draft = version.body;
        state.surface.innerHTML = renderManuscript(state.draft);
        state.selectionRange = null;
        state.status = "unsaved";
        state.errorMessage = "";
        state.history = [
          { value: state.saved, bookmark: { start: 0, end: 0 } },
          { value: state.draft, bookmark: { start: 0, end: 0 } }
        ];
        state.historyIndex = state.history.length - 1;
        scheduleWritingRecovery(state);
        updateEditorStatus();
        const saved = await persistEditorDraft(state, { skipVersionSnapshot: true });
        if (!saved) {
          versionDialog.close();
          showStatus("The restored version remains an unsaved editor draft; the previous saved manuscript is unchanged.");
          return;
        }
        versionDialog.close();
        showStatus("The selected chapter version was restored. The replaced version is available in history.");
        renderStoryVersionList(panel, project.id, story.id, chapter);
      } catch (restoreFailure) {
        restoreError.textContent = "The version was not restored. " +
          (restoreFailure instanceof Error ? restoreFailure.message : String(restoreFailure));
        restoreError.hidden = false;
        restoreButton.disabled = false;
        showStatus("The version was not restored; the saved manuscript is unchanged.");
      }
    });

    if (pendingWritingFind && pendingWritingFind.projectId === project.id &&
        pendingWritingFind.storyId === story.id && state &&
        pendingWritingFind.chapterId === state.chapterId) {
      const pending = pendingWritingFind;
      pendingWritingFind = null;
      window.requestAnimationFrame(function () {
        const match = session.findResults[pending.resultIndex];
        if (!match || !selectWritingFindResult(state, match)) {
          const status = panel.querySelector("[data-writing-find-status]");
          if (status) status.textContent = "The match was found, but its text could not be selected in the editor.";
        }
      });
    }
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
    const toolsSession = getWritingToolsSession(project.id, story.id);
    const boundaryMismatch = Boolean(selected &&
      (!selected.extracted || (Array.isArray(story.chapterMeta) &&
      story.chapterMeta.length !== chapters.length)));
    const compactLayout = window.matchMedia("(max-width: 1100px)").matches;
    const tabletLayout = window.matchMedia("(max-width: 900px)").matches;
    let navigationOpen = !tabletLayout;
    let inspectorOpen = false;
    let focusMode = false;
    let restorePanels = { navigation: navigationOpen, inspector: inspectorOpen };
    if (selected) {
      const stateMatches = writingEditorState &&
        writingEditorState.projectId === project.id &&
        writingEditorState.storyId === story.id &&
        writingEditorState.chapterId === selected.chapterId;
      if (!stateMatches) {
        const body = splitEditorBody(selected.sectionText);
        const recovery = readWritingRecovery(project.id, story.id, selected.chapterId);
        const availableRecovery = recovery && recovery.draft !== body.text ? recovery : null;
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
          selectionRange: null,
          recoveryAvailable: availableRecovery,
          recoveryStatus: "",
          recoveryMessage: "",
          recoveryTimer: 0,
          recoveryWrite: null,
          history: [],
          historyIndex: -1,
          historyTimer: 0,
          surface: null
        };
        writingEditorState.history.push({ value: body.text, bookmark: { start: 0, end: 0 } });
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
        '</span><span>' + escapeHtml(chapter.title || "Untitled chapter") + '<small>' +
        countManuscriptWords(splitEditorBody(chapter.sectionText).text).toLocaleString() + ' words</small></span></a></li>';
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
      (selected
        ? '<a class="button button-secondary" href="' +
          storyPreviewRoute(story.id, "chapter", selected.chapterId) + '">Preview chapter</a>'
        : '<a class="button button-secondary" href="' + storyPreviewRoute(story.id, "story") +
          '">Preview story</a>') +
      '<button class="button button-secondary writing-panel-toggle" type="button" data-writing-toggle="navigation" aria-controls="writing-chapter-nav" aria-expanded="' + navigationOpen + '">Chapters</button>' +
      '<details class="writing-more"><summary class="button button-secondary">More</summary><div class="writing-more-menu">' +
      '<label>Font<select data-writing-view="font"><option value="serif">Serif</option><option value="sans">Sans</option><option value="mono">Typewriter</option></select></label>' +
      '<label>Text size<select data-writing-view="size"><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>' +
      '<button class="button button-secondary writing-panel-toggle" type="button" data-writing-toggle="inspector" aria-controls="writing-inspector" aria-expanded="' + inspectorOpen + '">Context</button>' +
      '<button class="button button-secondary" type="button" data-writing-tools-toggle aria-controls="writing-tools-panel" aria-expanded="' + toolsSession.open + '">Writing tools</button>' +
      '<button class="button button-secondary" type="button" data-writing-focus>Focus Mode</button>' +
      '</div></details></div></header>' +
      renderWritingToolsMarkup(project, story, selected, toolsSession) +
      '<div class="writing-workspace-grid">' +
      '<aside class="writing-chapter-nav" id="writing-chapter-nav" aria-label="Chapter navigation">' +
      '<div class="writing-chapter-nav-head"><h2>Chapters</h2>' +
      '<button class="writing-drawer-close" type="button" data-writing-nav-close aria-label="Close chapters drawer">×</button></div>' +
      '<button class="button button-primary writing-add-section" type="button" data-writing-add' +
      (boundaryMismatch ? ' disabled' : '') + '>+ New chapter</button>' +
      '<a class="writing-back-to-management" href="' + storyRoute + '/chapters">Manage chapters</a>' +
      (chapters.length
        ? '<ol class="writing-chapter-list">' + chapterRows + '</ol>'
        : '<p class="writing-panel-empty">No chapters have been added.</p>') +
      '</aside>' +
      '<section class="writing-reading-area" aria-labelledby="writing-chapter-title">' +
      (selected
        ? '<div class="writing-page writing-editor-page" data-chapter-id="' + escapeHtml(selected.chapterId) + '">' +
          '<p class="writing-page-position">Chapter ' + String(selected.index + 1).padStart(2, "0") + '</p>' +
          '<h2 id="writing-chapter-title">' + escapeHtml(selected.title || "Untitled chapter") + '</h2>' +
          '<button class="writing-rename" type="button" data-writing-rename>Rename chapter</button>' +
          '<div class="writing-editor-toolbar" role="toolbar" aria-label="Manuscript formatting">' +
        '<div class="writing-format-scroll">' +
        '<div class="writing-format-group" role="group" aria-label="Text emphasis"><span class="writing-format-group-label">Text emphasis</span>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="bold" aria-label="Bold" aria-pressed="false" aria-keyshortcuts="Control+B Meta+B" title="Bold (Ctrl/⌘+B)"' + (boundaryMismatch ? ' disabled' : '') + '><strong>B</strong></button>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-format="italic" aria-label="Italic" aria-pressed="false" aria-keyshortcuts="Control+I Meta+I" title="Italic (Ctrl/⌘+I)"' + (boundaryMismatch ? ' disabled' : '') + '><em>I</em></button>' +
        [["underline", "U", "Underline"], ["strikethrough", "S̶", "Strikethrough"], ["unordered-list", "• List", "Bulleted list"],
          ["ordered-list", "1. List", "Numbered list"], ["quote", "Quote", "Block quote"]].map(function (tool) {
          return '<button class="button button-secondary writing-format-button" type="button" data-writing-format="' + tool[0] +
            '" aria-label="' + tool[2] + '" title="' + tool[2] + '" aria-pressed="false"' + (boundaryMismatch ? ' disabled' : '') + '>' + tool[1] + '</button>';
        }).join("") +
        '<button class="button button-secondary writing-format-button" type="button" data-writing-format="scene-break" aria-label="Insert scene break" title="Insert scene break"' + (boundaryMismatch ? ' disabled' : '') + '>Scene break</button></div>' +
        '</div>' +
        '<div class="writing-format-group writing-format-history" role="group" aria-label="Editing history"><span class="writing-format-group-label">History</span>' +
          '<button class="button button-secondary writing-format-button" type="button" data-writing-undo aria-label="Undo" aria-keyshortcuts="Control+Z Meta+Z" title="Undo (Ctrl/⌘+Z)"' + (boundaryMismatch ? ' disabled' : '') + '>Undo</button>' +
        '<button class="button button-secondary writing-format-button" type="button" data-writing-redo aria-label="Redo" aria-keyshortcuts="Control+Y Meta+Shift+Z" title="Redo (Ctrl+Y / ⌘+Shift+Z)"' + (boundaryMismatch ? ' disabled' : '') + '>Redo</button></div>' +
        '</div>' +
          (boundaryMismatch
            ? '<p class="writing-editor-error" role="alert">This manuscript’s saved chapter records do not match its supported # and ## chapter boundaries. Editing is disabled to protect chapter content and metadata; make a backup and review the legacy format before continuing.</p>'
            : '') +
          '<p class="writing-editor-help">Select text to make it bold or italic.</p>' +
          (writingEditorState.recoveryAvailable
            ? '<div class="writing-recovery-prompt" role="region" aria-label="Unsaved writing recovery">' +
              '<p>An unsaved version of this chapter is available from ' +
              escapeHtml(dateLabel(writingEditorState.recoveryAvailable.updatedAt) || "an earlier session") +
              '. Your saved manuscript has not been changed.</p>' +
              '<div><button class="button button-primary" type="button" data-writing-recovery-restore>Restore unsaved version</button>' +
              '<button class="button button-secondary" type="button" data-writing-recovery-discard>Discard recovery copy</button></div></div>'
            : '') +
          '<div class="writing-prose writing-editor-input writing-editor-surface" data-writing-editor ' +
          'contenteditable="' + (!boundaryMismatch) + '" role="textbox" aria-multiline="true" spellcheck="true" ' +
          'aria-label="Manuscript text for ' + escapeHtml(selected.title || "Untitled chapter") + '"' +
          (boundaryMismatch ? ' aria-readonly="true"' : '') + '>' +
          renderManuscript(writingEditorState.draft) + '</div>' +
          '<p class="writing-editor-error" data-writing-save-error role="alert"' +
          (writingEditorState.errorMessage ? '' : ' hidden') + '>' +
          escapeHtml(writingEditorState.errorMessage || "") + '</p>' +
          '<p class="writing-editor-error" data-writing-recovery-error role="alert"' +
          (writingEditorState.recoveryMessage ? '' : ' hidden') + '>' +
          escapeHtml(writingEditorState.recoveryMessage || "") + '</p>' +
          '<footer class="writing-status-bar" aria-label="Manuscript status">' +
          '<span>' + escapeHtml(formatChapterStatusLabel(selected.index, selected.title)) + '</span>' +
          '<span><span data-writing-word-count>' + countManuscriptWords(writingEditorState.draft).toLocaleString() + '</span> words</span>' +
          '<span data-writing-save-status data-state="' + writingEditorState.status + '" role="status">' +
          (writingEditorState.status === "error" ? "Save failed — your changes are still here" :
            editorIsDirty(writingEditorState)
              ? writingEditorState.recoveryStatus === "saved"
                ? "Unsaved changes · recovery copy saved"
                : "Unsaved changes"
              : "Saved") + '</span></footer>' +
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
    const surface = details.querySelector("[data-writing-editor]");
    if (surface && writingEditorState) {
      writingEditorState.surface = surface;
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

    let view = { font: "serif", size: "medium" };
    try { view = Object.assign(view, JSON.parse(localStorage.getItem("FictionTales.writing-view"))); } catch (error) {}
    details.querySelectorAll("[data-writing-view]").forEach(function (select) {
      const name = select.dataset.writingView;
      select.value = view[name];
      workspace.dataset[name] = view[name];
      select.addEventListener("change", function () {
        view[name] = workspace.dataset[name] = select.value;
        try { localStorage.setItem("FictionTales.writing-view", JSON.stringify(view)); } catch (error) {}
      });
    });
    const addButton = details.querySelector("[data-writing-add]");
    addButton.addEventListener("click", async function () {
      addButton.disabled = true;
      if (writingEditorState && !(await persistEditorDraft(writingEditorState))) {
        addButton.disabled = false;
        return;
      }
      addSection(story.id);
    });
    const renameButton = details.querySelector("[data-writing-rename]");
    if (renameButton) {
      renameButton.disabled = boundaryMismatch;
      renameButton.addEventListener("click", function () { openChapterRenameDialog(selected.index); });
    }
    const navCloseButton = details.querySelector("[data-writing-nav-close]");
    if (navCloseButton) {
      navCloseButton.addEventListener("click", function () {
        navigationOpen = false;
        updatePanels();
        details.querySelector('[data-writing-toggle="navigation"]')?.focus();
      });
    }
    navPanel.querySelectorAll(".writing-chapter-link").forEach(function (link) {
      link.addEventListener("click", function () {
        if (window.matchMedia("(max-width: 900px)").matches) {
          navigationOpen = false;
          pendingWritingFocusChapterId = "";
          pendingWritingFocusRoute = "";
          updatePanels();
        }
      });
    });
    details.querySelectorAll("[data-writing-toggle]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (focusMode) {
          focusMode = false;
          navigationOpen = restorePanels.navigation;
          inspectorOpen = restorePanels.inspector;
        }
        const panel = button.dataset.writingToggle;
        const next = panel === "navigation" ? !navigationOpen : !inspectorOpen;
        if (window.matchMedia("(max-width: 1100px)").matches && next) {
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
    if (surface && writingEditorState) {
      const state = writingEditorState;
      // Start every line as a paragraph so Enter and block styles are saved correctly.
      document.execCommand("defaultParagraphSeparator", false, "p");
      if (!surface.textContent.trim() && !surface.querySelector("p,h3,h4,ul,ol,blockquote,hr")) {
        surface.innerHTML = "<p><br></p>";
      }
      function rememberSelection() {
        rememberEditorSelection(state);
      }
      surface.addEventListener("input", function () {
        applyEditorInput(state);
        scheduleAutosave(state);
      });
      surface.addEventListener("paste", function (event) {
        if (state.editable === false) return;
        const clipboard = event.clipboardData || window.clipboardData;
        if (!clipboard) return;
        event.preventDefault();
        const html = clipboard.getData ? clipboard.getData("text/html") : "";
        const plain = clipboard.getData ? clipboard.getData("text/plain") : "";
        const fragment = buildSafePastedFragment(html, plain);
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) {
          surface.appendChild(fragment);
        } else {
          const range = selection.getRangeAt(0);
          if (!surface.contains(range.commonAncestorContainer)) {
            surface.appendChild(fragment);
          } else {
            range.deleteContents();
            const lastNode = fragment.lastChild;
            range.insertNode(fragment);
            if (lastNode) {
              range.setStartAfter(lastNode);
              range.collapse(true);
              selection.removeAllRanges();
              selection.addRange(range);
            }
          }
        }
        surface.dispatchEvent(new Event("input", { bubbles: true }));
        rememberEditorSelection(state);
        pushEditorHistory(state);
      });
      ["keyup", "mouseup", "click", "focus"].forEach(function (eventName) {
        surface.addEventListener(eventName, rememberSelection);
      });
      // Headings are no longer offered; show any older ones as normal text.
      surface.querySelectorAll("h3,h4,h5,h6").forEach(function (heading) {
        const line = document.createElement("p");
        while (heading.firstChild) line.appendChild(heading.firstChild);
        heading.replaceWith(line);
      });
      surface.addEventListener("keydown", function (event) { handleEditorEnter(state, event); });
      surface.addEventListener("keydown", function (event) {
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
          runEditorCommand(state, "bold");
        } else if (key === "i") {
          event.preventDefault();
          runEditorCommand(state, "italic");
        } else if (key === "u") {
          event.preventDefault();
          runEditorCommand(state, "underline");
        } else if (key === "x" && event.shiftKey) {
          event.preventDefault();
          runEditorCommand(state, "strikeThrough");
        }
      });
      details.querySelectorAll("[data-writing-format]").forEach(function (button) {
        button.addEventListener("mousedown", function (event) { event.preventDefault(); });
        button.addEventListener("click", function () {
          const format = button.dataset.writingFormat;
          if (format === "bold") runEditorCommand(state, "bold");
          else if (format === "italic") runEditorCommand(state, "italic");
          else if (format === "underline") runEditorCommand(state, "underline");
          else if (format === "strikethrough") runEditorCommand(state, "strikeThrough");
          else if (format === "quote") setEditorQuote(state);
          else if (format === "unordered-list") setEditorList(state, "ul");
          else if (format === "ordered-list") setEditorList(state, "ol");
          else if (format === "scene-break") {
            runEditorCommand(state, "insertHorizontalRule");
            const breaks = surface.querySelectorAll("hr:not(.writing-scene-break)");
            if (breaks.length) breaks[breaks.length - 1].classList.add("writing-scene-break");
            surface.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
      });
      details.querySelector("[data-writing-undo]").addEventListener("mousedown", function (event) { event.preventDefault(); });
      details.querySelector("[data-writing-undo]").addEventListener("click", function () {
        restoreEditorHistory(state, -1);
        surface.focus();
        rememberSelection();
      });
      details.querySelector("[data-writing-redo]").addEventListener("mousedown", function (event) { event.preventDefault(); });
      details.querySelector("[data-writing-redo]").addEventListener("click", function () {
        restoreEditorHistory(state, 1);
        surface.focus();
        rememberSelection();
      });
      details.querySelector("[data-writing-save]").addEventListener("click", function () {
        persistEditorDraft(state);
      });
      const restoreButton = details.querySelector("[data-writing-recovery-restore]");
      if (restoreButton) {
        restoreButton.addEventListener("click", function () {
          if (!state.recoveryAvailable) return;
          state.draft = state.recoveryAvailable.draft;
          state.status = editorIsDirty(state) ? "unsaved" : "saved";
          state.recoveryStatus = "saved";
          state.surface.innerHTML = renderManuscript(state.draft);
          state.selectionRange = null;
          state.history = [
            { value: state.saved, bookmark: { start: 0, end: 0 } },
            { value: state.draft, bookmark: { start: 0, end: 0 } }
          ];
          state.historyIndex = state.history.length - 1;
          state.recoveryAvailable = null;
          details.querySelector(".writing-recovery-prompt")?.remove();
          scheduleWritingRecovery(state);
          updateEditorStatus();
          surface.focus();
          pushEditorHistory(state);
        });
      }
      const discardRecoveryButton = details.querySelector("[data-writing-recovery-discard]");
      if (discardRecoveryButton) {
        discardRecoveryButton.addEventListener("click", async function () {
          discardRecoveryButton.disabled = true;
          try {
            await clearWritingRecovery(state);
            state.recoveryAvailable = null;
            details.querySelector(".writing-recovery-prompt")?.remove();
            showStatus("Recovery copy discarded; the saved manuscript was unchanged.");
          } catch (error) {
            state.recoveryStatus = "error";
            state.recoveryMessage = error instanceof Error ? error.message : String(error);
            const message = details.querySelector("[data-writing-recovery-error]");
            message.textContent = "The recovery copy could not be discarded. " + state.recoveryMessage;
            message.hidden = false;
          } finally {
            discardRecoveryButton.disabled = false;
            updateEditorStatus();
          }
        });
      }
      updateEditorStatus();
      setEditorSelectionState(surface);
    }
    bindWritingTools(project, story, selected, writingEditorState, toolsSession, details);
    const unsavedDialog = details.querySelector("[data-writing-unsaved-dialog]");
    if (unsavedDialog) {
      const stayButton = unsavedDialog.querySelector("[data-writing-stay]");
      stayButton.addEventListener("click", function () {
        writingPendingRoute = "";
        unsavedDialog.close();
        writingEditorState?.surface?.focus();
      });
      unsavedDialog.addEventListener("cancel", function (event) {
        event.preventDefault();
        event.stopPropagation();
        writingPendingRoute = "";
        unsavedDialog.close();
        writingEditorState?.surface?.focus();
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
      unsavedDialog.querySelector("[data-writing-discard-and-leave]").addEventListener("click", async function (event) {
        const button = event.currentTarget;
        const state = writingEditorState;
        button.disabled = true;
        const message = unsavedDialog.querySelector("[data-writing-dialog-error]");
        message.hidden = true;
        try {
          await clearWritingRecovery(state);
        } catch (error) {
          message.textContent = "The recovery copy could not be discarded. Your manuscript remains open. " +
            (error instanceof Error ? error.message : String(error));
          message.hidden = false;
          button.disabled = false;
          button.focus();
          return;
        }
        button.disabled = false;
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
      const compact = window.matchMedia("(max-width: 1100px)").matches;
      const tablet = window.matchMedia("(max-width: 900px)").matches;
      if (focusMode) {
        restorePanels = { navigation: !tablet, inspector: !compact };
        navigationOpen = false;
        inspectorOpen = false;
      } else {
        navigationOpen = !tablet;
        inspectorOpen = !compact;
      }
      updatePanels();
    };
    window.addEventListener("resize", writingResizeHandler);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", writingResizeHandler);
    }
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
    const appSettings = window.FictionTaleSettings?.getAppSettings?.();
    const defaultStatus = appSettings && (appSettings.defaultStoryStatus === "outline" || appSettings.defaultStoryStatus === "drafting")
      ? appSettings.defaultStoryStatus
      : "drafting";
    dialog.querySelector("#story-create-status").value = defaultStatus;
    dialog.showModal();
    window.setTimeout(function () {
      dialog.querySelector("#story-create-name").focus();
    }, 0);
  }

  const BACKUP_FIELDS = ["title", "summary", "text", "kind", "author", "progress", "status", "wordGoal", "cover", "createdAt", "updatedAt"];

  async function exportStory(storyId, type) {
    const project = getProject();
    const story = readStories(project).find(function (entry) { return entry.id === storyId; });
    if (!story) return;
    const name = safeManuscriptFilename(story.title);
    if (type === "backup") {
      const data = { tags: story.tags, chapterMeta: story.chapterMeta };
      BACKUP_FIELDS.forEach(function (key) { data[key] = story[key]; });
      downloadManuscript(JSON.stringify({ format: "fictiontale-story", version: 1, story: data }, null, 2),
        name + ".story.json", "application/json");
      showStatus("Story backup exported. Character and world links are not included.");
      return;
    }
    const chapters = getChapterViews(story).filter(function (entry) { return entry.extracted; });
    const sections = chapters.length ? chapters.map(function (entry) {
      return { chapterId: entry.chapterId || "", title: entry.title || "", position: entry.index + 1,
        body: splitEditorBody(entry.sectionText).text };
    }) : [{ chapterId: "", title: "", position: 0, body: story.text }];
    const options = { includeDescription: true, includeChapterTitles: true, includeAuthor: true, includeImages: true };
    try {
      if (type === "md") {
        downloadManuscript(markdownExport(story, sections, options), name + ".md");
      } else {
        const html = standaloneReadingHtml(story, sections, options, project);
        if (type === "pdf") {
          showStatus(printReadingHtml(html, story.title)
            ? "Choose Save as PDF in the print dialog."
            : "The print window was blocked. Allow pop-ups, then try again.");
          return;
        }
        const blob = await window.FictionTaleStoryExport[type](html, story.id);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = name + "." + type;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
      }
      showStatus(type.toUpperCase() + " exported.");
    } catch (error) {
      console.error(error);
      showStatus("Export failed. Try another format.");
    }
  }

  function openExportDialog(storyId) {
    const dialog = document.createElement("dialog");
    dialog.className = "app-dialog story-create-dialog";
    dialog.innerHTML = '<form method="dialog" class="story-create-dialog__content"><h2 class="dialog-title">Export story</h2>' +
      [["pdf", "PDF"], ["docx", "Word (.docx)"], ["epub", "EPUB e-book"], ["md", "Markdown"]].map(function (item) {
        return '<button class="button button-secondary" value="' + item[0] + '">' + item[1] + '</button>';
      }).join("") + '<button class="button button-primary" value="">Cancel</button></form>';
    dialog.addEventListener("close", function () {
      if (dialog.returnValue) exportStory(storyId, dialog.returnValue);
      dialog.remove();
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  function filterExistingLinks(ids, records) {
    if (!Array.isArray(ids) || !Array.isArray(records)) return [];
    const existing = new Set();
    records.forEach(function (record) {
      if (record && typeof record.id === "string" && record.id) {
        existing.add(record.id);
      }
    });
    const seen = new Set();
    return ids.filter(function (id) {
      if (typeof id !== "string" || !existing.has(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  const REMOTE_IMAGE_NOTICE = " Note: This file includes remote image URLs that may reveal your IP address to external hosts when loaded.";

  function storyHasRemoteImages(story) {
    if (!story) return false;
    if (typeof story.cover === "string" && /^https?:\/\//i.test(story.cover.trim())) return true;
    return typeof story.text === "string" && /!\[[^\]]*\]\(\s*https?:\/\//i.test(story.text);
  }

  async function importStory(file) {
    const project = getProject();
    if (!project || !file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("the file is larger than 10 MB.");
      const data = JSON.parse(await file.text(), function (key, value) {
        return key === "__proto__" || key === "constructor" || key === "prototype" ? undefined : value;
      });
      const source = data && data.format === "fictiontale-story" && data.version === 1 && data.story;
      if (!source || typeof source.title !== "string" || typeof source.text !== "string") {
        throw new Error("this is not a FictionTale story backup.");
      }
      const story = {};
      BACKUP_FIELDS.forEach(function (key) {
        if (typeof source[key] === "string") story[key] = source[key];
      });
      story.wordGoal = Number(source.wordGoal) > 0 ? Math.round(Number(source.wordGoal)) : 0;
      story.cover = safeImageSource(story.cover || "");
      story.tags = Array.isArray(source.tags) ? source.tags.filter(function (tag) { return typeof tag === "string"; }) : [];
      story.chapterMeta = (Array.isArray(source.chapterMeta) ? source.chapterMeta : []).map(function (meta) {
        return Object.fromEntries(Object.entries(meta || {}).filter(function (pair) {
          return pair[1] === null || typeof pair[1] !== "object";
        }));
      });
      story.id = createId();
      const library = window.FictionTaleProjectLibrary;
      const characters = library ? library.readProject(project.id, CHARACTERS_KEY, []) : [];
      const places = library ? library.readProject(project.id, PLACES_KEY, []) : [];
      story.characterIds = filterExistingLinks(source.characterIds, characters);
      story.placeIds = filterExistingLinks(source.placeIds, places);
      const stories = readStories(project);
      if (stories.some(function (entry) { return entry.title === story.title; })) story.title += " (imported)";
      stories.push(normalizeStory(story));
      if (!writeStories(project, stories)) throw new Error("browser storage could not save it.");
      render();
      showStatus('Imported "' + story.title + '".' + (storyHasRemoteImages(story) ? REMOTE_IMAGE_NOTICE : ""));
    } catch (error) {
      showStatus("Import failed: " + (error instanceof SyntaxError ? "the file is not valid JSON." : error.message));
    }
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

    const appSettings = window.FictionTaleSettings?.getAppSettings?.();
    const defaultGoal = appSettings && Number.isFinite(Number(appSettings.defaultStoryWordGoal)) && Number(appSettings.defaultStoryWordGoal) > 0
      ? Math.round(Number(appSettings.defaultStoryWordGoal))
      : 0;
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
      wordGoal: defaultGoal,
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
    const words = storyStats(story).words;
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
      '<a class="button button-primary" href="' + continueWritingRoute(story) + '">Continue Writing</a>' +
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
      const words = storyStats(story).words;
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
        '<button class="button button-quiet" type="button" data-export-story="' + escapeHtml(story.id) + '" data-export-type="choose">Export</button>' +
        '<button class="button button-quiet" type="button" data-export-story="' + escapeHtml(story.id) + '" data-export-type="backup">Backup</button>' +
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
      library?.classList.remove("is-story-details-route");
      details.hidden = true;
      content.hidden = false;
      return;
    }
    library?.classList.toggle("is-writing-workspace-route", isWritingWorkspaceRoute());
    library?.classList.toggle(
      "is-story-details-route",
      !isChapterManagementRoute() && !isWritingWorkspaceRoute() && !isStoryPreviewRoute()
    );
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
    const words = storyStats(story).words;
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
      storyCharactersMarkup(project, story) +
      '<div class="story-details-actions">' +
      '<a class="button button-primary" href="#project-stories/' + encodeURIComponent(story.id) + '/chapters">Manage Chapters</a>' +
      '<a class="button button-secondary" href="' + storyPreviewRoute(story.id, "story") + '">Preview full story</a>' +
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

  function renderStoryPreview(project, story) {
    const details = document.querySelector("#story-details");
    if (!details) return;
    clearWritingResizeHandler();
    const storedChapterViews = getChapterViews(story);
    const chapters = storedChapterViews.filter(function (chapter) {
      return chapter.extracted;
    });
    const mode = selectedPreviewMode();
    const requestedChapterId = selectedPreviewChapterId();
    const selected = mode === "chapter"
      ? chapters.find(function (chapter) { return chapter.chapterId === requestedChapterId; })
      : null;
    const cover = safeImageSource(storyCover(project, story));
    const author = typeof story.author === "string" ? story.author.trim() : "";
    const title = story.title || "Untitled story";
    const storyRoute = "#project-stories/" + encodeURIComponent(story.id);
    const firstChapter = chapters[0] || null;
    const contentChapters = chapters.length
      ? mode === "chapter" ? (selected ? [selected] : []) : chapters
      : mode === "chapter" ? [] : [{
          chapterId: "",
          title: "",
          sectionText: story.text || ""
        }];
    const prologue = mode === "story"
      ? chapters.length
        ? extractChapterSections(story.text || "").prefix.trim()
        : story.text.trim()
      : "";
    const chapterContent = contentChapters.map(function (chapter, index) {
      const body = splitEditorBody(chapter.sectionText).text;
      const anchor = "story-preview-section-" + String(chapter.index == null ? index : chapter.index + 1);
      return '<article class="story-preview-chapter" id="' + anchor + '"' +
        (mode === "chapter" ? ' aria-labelledby="story-preview-chapter-title"' : "") + '>' +
        (chapter.chapterId
          ? '<h2' + (mode === "chapter" ? ' id="story-preview-chapter-title"' : "") + '>' +
            escapeHtml(chapter.title || "Untitled chapter") + '</h2>'
          : "") +
        (body.trim()
          ? '<div class="writing-prose story-preview-prose">' +
            renderedManuscriptMarkup(body, true, false) + '</div>'
          : '<p class="story-preview-empty">No saved manuscript text is available for this chapter.</p>') +
        '</article>';
    }).join("");
    const chapterNavigation = chapters.length
      ? '<nav class="story-preview-chapter-nav" aria-label="Chapter navigation"><h2>Chapters</h2><ol>' +
        chapters.map(function (chapter, index) {
          const active = selected && selected.chapterId === chapter.chapterId;
          return '<li>' + (mode === "story"
            ? '<button type="button" data-preview-jump="story-preview-section-' +
              String(index + 1) + '">'
            : '<a href="' + storyPreviewRoute(story.id, "chapter", chapter.chapterId) + '"' +
              (active ? ' aria-current="page"' : "") + '>') +
            String(index + 1).padStart(2, "0") + " · " +
            escapeHtml(chapter.title || "Untitled chapter") +
            (mode === "story" ? '</button></li>' : '</a></li>');
        }).join("") + '</ol></nav>'
      : "";
    const previous = selected && chapters[selected.index - 1];
    const next = selected && chapters[selected.index + 1];
    const validSelection = mode !== "chapter" || Boolean(selected);
    const unsupportedBoundaries = storedChapterViews.length > 0 && !chapters.length && story.text.trim();

    details.innerHTML =
      '<section class="story-preview" data-story-preview aria-labelledby="story-preview-title">' +
      '<header class="story-preview-toolbar" data-preview-toolbar>' +
      '<a class="story-back-link" href="' + storyRoute + '">← Exit Preview</a>' +
      '<div class="story-preview-actions">' +
      '<a class="button button-secondary" href="' + storyPreviewRoute(story.id, "story") + '"' +
      (mode === "story" ? ' aria-current="page"' : "") + '>Full story</a>' +
      (selected
        ? '<a class="button button-secondary" href="' +
          storyPreviewRoute(story.id, "chapter", selected.chapterId) + '" aria-current="page">This chapter</a>'
        : firstChapter
          ? '<a class="button button-secondary" href="' +
            storyPreviewRoute(story.id, "chapter", firstChapter.chapterId) + '">First chapter</a>'
          : "") +
      '<button class="button button-secondary" type="button" data-preview-reading-mode aria-pressed="false">Reading Mode</button>' +
      '<a class="button button-primary" href="' +
        writingWorkspaceRoute(story.id, selected ? selected.chapterId : firstChapter ? firstChapter.chapterId : "") +
        '">Continue writing</a>' +
      '</div></header>' +
      '<div class="story-preview-layout">' +
      chapterNavigation +
      '<article class="story-preview-book">' +
      '<header class="story-preview-title-page">' +
      (cover ? '<img class="story-preview-cover" src="' + escapeHtml(cover) + '" alt="' +
        escapeHtml(title + " cover") + '" loading="lazy" referrerpolicy="no-referrer">' : "") +
      '<p class="story-library-eyebrow">' + (mode === "chapter" ? "Chapter preview" : "Story preview") + '</p>' +
      '<h1 id="story-preview-title" tabindex="-1">' + escapeHtml(title) + '</h1>' +
      (author ? '<p class="story-preview-author">By ' + escapeHtml(author) + '</p>' : "") +
      (story.summary ? '<p class="story-preview-description">' + escapeHtml(story.summary) + '</p>' : "") +
      '</header>' +
      (!validSelection
        ? '<section class="story-preview-empty" role="status"><h2>Chapter unavailable</h2>' +
          '<p>This chapter ID has no matching supported manuscript boundary. Chapter text is not assigned by title alone; review the saved manuscript or return to the full story.</p>' +
          '<a class="button button-secondary" href="' + storyPreviewRoute(story.id, "story") + '">Preview full story</a></section>'
        : (unsupportedBoundaries
          ? '<p class="story-preview-warning" role="note">Chapter metadata is present, but the manuscript does not contain supported chapter boundaries. The saved text below is shown as unassigned content rather than being matched by title.</p>'
          : "") + (prologue
          ? '<section class="story-preview-prologue" aria-label="' +
            (chapters.length ? "Story opening" : "Unassigned manuscript content") + '">' +
            '<div class="writing-prose story-preview-prose">' +
            renderedManuscriptMarkup(prologue, true, false) + '</div></section>'
          : "") + chapterContent) +
      (mode === "chapter" && selected
        ? '<nav class="story-preview-pager" aria-label="Adjacent chapters">' +
          (previous
            ? '<a class="button button-secondary" rel="prev" href="' +
              storyPreviewRoute(story.id, "chapter", previous.chapterId) + '">← ' +
              escapeHtml(previous.title || "Previous chapter") + '</a>'
            : '<span></span>') +
          (next
            ? '<a class="button button-secondary" rel="next" href="' +
              storyPreviewRoute(story.id, "chapter", next.chapterId) + '">' +
              escapeHtml(next.title || "Next chapter") + ' →</a>'
            : "") + '</nav>'
        : "") +
      (!contentChapters.length && !prologue && validSelection
        ? '<p class="story-preview-empty" role="status">No saved manuscript text is available to preview.</p>'
        : "") +
      '</article></div>' +
      '<footer class="story-preview-exit"><a class="button button-secondary" href="' + storyRoute +
      '">Exit preview</a></footer></section>';
    document.querySelector("#story-library")?.classList.add("is-story-preview-route");
    const preview = details.querySelector("[data-story-preview]");
    const readingModeButton = details.querySelector("[data-preview-reading-mode]");
    readingModeButton.addEventListener("click", function () {
      const active = preview.classList.toggle("is-reading-mode");
      readingModeButton.setAttribute("aria-pressed", String(active));
      readingModeButton.textContent = active ? "Exit Reading Mode" : "Reading Mode";
    });
    details.querySelectorAll("[data-preview-jump]").forEach(function (button) {
      button.addEventListener("click", function () {
        const target = document.getElementById(button.dataset.previewJump);
        if (!target) return;
        target.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          block: "start"
        });
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      });
    });
  }

  function render() {
    if (!isStoriesRoute()) {
      clearWritingResizeHandler();
      const library = document.querySelector("#story-library");
      library?.classList.remove("is-story-preview-route");
      library?.classList.remove("is-story-details-route");
      return;
    }
    const project = getProject();
    const library = document.querySelector("#story-library");
    if (!isStoryPreviewRoute()) library?.classList.remove("is-story-preview-route");
    if (library) library.hidden = false;
    if (!project) {
      library?.classList.remove("is-story-details-route");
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
      library?.classList.remove("is-story-details-route");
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
    if (isStoryPreviewRoute()) {
      if (content) content.hidden = true;
      if (details) {
        details.hidden = false;
        details.setAttribute("aria-busy", "true");
      }
      library?.classList.remove("is-writing-workspace-route");
      library?.classList.remove("is-story-details-route");
      library?.classList.add("is-story-preview-route");
      writingEditorState = null;
      try {
        const story = readStories(project).find(function (entry) {
          return entry.id === selectedStoryId();
        });
        if (story) {
          renderStoryPreview(project, story);
        } else if (details) {
          details.innerHTML =
            '<a class="story-back-link" href="#project-stories">← Back to Story Library</a>' +
            '<div class="story-details-empty"><h1>Story unavailable</h1>' +
            '<p>The saved story could not be found in this project.</p></div>';
        }
        details?.removeAttribute("aria-busy");
      } catch (error) {
        console.error("Could not render the saved story preview.", error);
        if (details) {
          details.removeAttribute("aria-busy");
          details.innerHTML =
            '<a class="story-back-link" href="#project-stories">← Back to Story Library</a>' +
            '<div class="chapter-error-state" role="alert"><h1>Story preview unavailable</h1>' +
            '<p>The saved manuscript could not be rendered safely. Your story data was not changed.</p></div>';
        }
      }
      return;
    }
    library?.classList.remove("is-story-preview-route");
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

    document.addEventListener("click", function (event) {
      const button = event.target.closest("[data-export-story]");
      if (button) {
        if (button.dataset.exportType === "choose") openExportDialog(button.dataset.exportStory);
        else exportStory(button.dataset.exportStory, button.dataset.exportType);
      }
      if (event.target.closest("#story-import-open")) document.querySelector("#story-import-file").click();
    });
    document.querySelector("#story-import-file")?.addEventListener("change", function (event) {
      importStory(event.target.files[0]);
      event.target.value = "";
    });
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
      const expectedStoryKey = writingEditorState
        ? "FictionTales.projects." + writingEditorState.projectId + ".stories.v1"
        : "";
      const expectedRecoveryKey = writingEditorState
        ? "FictionTales.projects." + writingEditorState.projectId + ".writing-recovery.v1"
        : "";
      if (writingEditorState && isWritingWorkspaceRoute() &&
          (!event.detail?.key || event.detail.key === expectedStoryKey)) {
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
      if (writingEditorState && isWritingWorkspaceRoute() &&
          event.detail?.key === expectedRecoveryKey) {
        writingEditorState.recoveryStatus = "error";
        writingEditorState.recoveryMessage = message;
        const error = document.querySelector("[data-writing-recovery-error]");
        if (error) {
          error.textContent = "The recovery copy could not be saved. Keep this tab open and save your manuscript before leaving. " + message;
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
    if (!state || !state.surface) return;
    const range = cloneEditorSelection(state.surface);
    if (!range) return;
    state.selectionRange = range;
    setEditorSelectionState(state.surface);
  });
  window.addEventListener("beforeunload", function (event) {
    const state = writingEditorState;
    if (!state || !editorIsDirty(state)) return;
    state.recoveryWrite = writeWritingRecoverySnapshot(state).catch(function (error) {
      state.recoveryStatus = "error";
      state.recoveryMessage = error instanceof Error ? error.message : String(error);
      return false;
    });
    event.preventDefault();
    event.returnValue = "Your manuscript has unsaved changes.";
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
