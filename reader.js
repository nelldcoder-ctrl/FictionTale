(() => {
  const dialog = document.querySelector('#cinema-reader-dialog');
  const scenes = document.querySelector('#cinema-reader-scenes');
  const title = document.querySelector('#cinema-reader-title');
  const context = document.querySelector('#cinema-reader-context');
  const previousButton = document.querySelector('#cinema-reader-previous');
  const nextButton = document.querySelector('#cinema-reader-next');
  const chapterSelect = document.querySelector('#cinema-reader-chapter-select');
  const position = document.querySelector('#cinema-reader-position');
  const storyText = window.FictionTaleStoryText;
  const readerExperience = window.FictionCinemaReaderExperience;
  let session = null;
  if (!readerExperience) {
    console.error('FictionCinema reader preferences and history did not finish loading.');
    return;
  }

  function appendInline(parent, text) {
    storyText.tokenizeInline(text).forEach((token) => {
      let node = document.createTextNode(token.text);
      if (token.strikethrough) {
        const element = document.createElement('s');
        element.append(node);
        node = element;
      }
      if (token.underline) {
        const element = document.createElement('u');
        element.append(node);
        node = element;
      }
      if (token.italic) {
        const element = document.createElement('em');
        element.append(node);
        node = element;
      }
      if (token.bold) {
        const element = document.createElement('strong');
        element.append(node);
        node = element;
      }
      if (token.size !== 'normal' || token.color !== 'default') {
        const formatted = document.createElement('span');
        if (token.size !== 'normal') formatted.dataset.ftSize = token.size;
        if (token.color !== 'default') formatted.dataset.ftColor = token.color;
        formatted.append(node);
        node = formatted;
      }
      parent.append(node);
    });
  }

  function appendLines(parent, lines) {
    lines.forEach((line, index) => {
      if (index) parent.append(document.createElement('br'));
      appendInline(parent, line);
    });
  }

  function addImageFallback(figure, alt) {
    const fallback = document.createElement('figcaption');
    fallback.className = 'cinema-reader-image-fallback';
    fallback.textContent = alt || 'Illustration unavailable';
    figure.replaceChildren(fallback);
  }

  function appendStoryImage(container, image) {
    const figure = document.createElement('figure');
    figure.className = 'cinema-reader-inline-image';
    if (!storyText.validImageSource(image.source)) {
      addImageFallback(figure, image.alt);
      container.append(figure);
      return;
    }
    const element = document.createElement('img');
    element.alt = image.alt;
    element.loading = 'lazy';
    element.decoding = 'async';
    element.addEventListener('error', () => addImageFallback(figure, image.alt), { once: true });
    element.src = image.source;
    figure.append(element);
    if (image.alt) {
      const caption = document.createElement('figcaption');
      caption.textContent = image.alt;
      figure.append(caption);
    }
    container.append(figure);
  }

  function appendNarration(container, lines, quoted = false) {
    if (!lines.length) return;
    const block = document.createElement(quoted ? 'blockquote' : 'p');
    block.className = quoted ? 'cinema-reader-narration cinema-reader-quotation' : 'cinema-reader-narration';
    appendLines(block, lines);
    container.append(block);
  }

  function findSpeaker(line, charactersByName) {
    const match = line.match(/^\s*(?:\*\*)?([^:]+?)(?:\*\*)?:[ \t]*(.*)$/);
    if (!match) return null;
    const character = charactersByName.get(match[1].trim().toLocaleLowerCase());
    return character ? { character, text: match[2] } : null;
  }

  function appendPortrait(dialogue, character) {
    const portrait = document.createElement('div');
    portrait.className = 'cinema-reader-portrait';
    portrait.setAttribute('aria-hidden', 'true');
    const fallback = document.createElement('span');
    fallback.className = 'cinema-reader-portrait-placeholder';
    fallback.textContent = (character.name || '?').trim().slice(0, 1).toLocaleUpperCase() || '?';
    const hasAvatar = Boolean(character.avatar && storyText.validImageSource(character.avatar));
    const source = hasAvatar ? character.avatar : character.cover || '';
    if (storyText.validImageSource(source)) {
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      storyText.applyImageCrop(image, hasAvatar ? character.avatarCrop : character.coverCrop);
      image.addEventListener('error', () => {
        image.remove();
        portrait.append(fallback);
      }, { once: true });
      image.src = source;
      portrait.append(image);
    } else {
      portrait.append(fallback);
    }
    dialogue.append(portrait);
  }

  function appendDialogue(container, character, text) {
    const dialogue = document.createElement('article');
    dialogue.className = 'cinema-reader-dialogue';
    const copy = document.createElement('div');
    copy.className = 'cinema-reader-dialogue-copy';
    const speaker = document.createElement('h4');
    speaker.className = 'cinema-reader-speaker';
    speaker.textContent = character.name;
    const line = document.createElement('p');
    line.className = 'cinema-reader-dialogue-line';
    appendInline(line, text);
    copy.append(speaker, line);
    dialogue.append(copy);
    appendPortrait(dialogue, character);
    container.append(dialogue);
  }

  function renderParagraphLines(container, lines, charactersByName) {
    let narration = [];
    const flushNarration = () => {
      appendNarration(container, narration);
      narration = [];
    };
    lines.forEach((line) => {
      const speaker = findSpeaker(line, charactersByName);
      if (speaker) {
        flushNarration();
        appendDialogue(container, speaker.character, speaker.text);
      } else {
        narration.push(line);
      }
    });
    flushNarration();
  }

  function renderContent(container, text, characters) {
    const charactersByName = new Map();
    characters.forEach((character) => {
      const key = character.name.trim().toLocaleLowerCase();
      if (key && !charactersByName.has(key)) charactersByName.set(key, character);
    });
    const lines = text.split('\n');
    let paragraph = [];
    let quote = [];
    let list = null;
    const flushParagraph = () => {
      renderParagraphLines(container, paragraph, charactersByName);
      paragraph = [];
    };
    const flushQuote = () => {
      appendNarration(container, quote, true);
      quote = [];
    };
    const flushAll = () => {
      flushParagraph();
      flushQuote();
      list = null;
    };
    lines.forEach((line) => {
      if (!line.trim()) {
        flushAll();
        return;
      }
      const image = storyText.parseImageLine(line);
      if (image) {
        flushAll();
        appendStoryImage(container, image);
        return;
      }
      const heading = line.match(/^#{3}[ \t]+(.+)$/);
      if (heading) {
        flushAll();
        const element = document.createElement('h4');
        element.className = 'cinema-reader-subheading';
        appendInline(element, heading[1]);
        container.append(element);
        return;
      }
      if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
        flushAll();
        const divider = document.createElement('hr');
        divider.className = 'cinema-reader-scene-break';
        container.append(divider);
        return;
      }
      const quoted = line.match(/^>[ \t]?(.*)$/);
      if (quoted) {
        flushParagraph();
        list = null;
        quote.push(quoted[1]);
        return;
      }
      const bullet = line.match(/^[-*][ \t]+(.+)$/);
      if (bullet) {
        flushParagraph();
        flushQuote();
        if (!list) {
          list = document.createElement('ul');
          list.className = 'cinema-reader-list';
          container.append(list);
        }
        const item = document.createElement('li');
        appendInline(item, bullet[1]);
        list.append(item);
        return;
      }
      flushQuote();
      list = null;
      paragraph.push(line);
    });
    flushAll();
  }

  function chapterLocation(story, chapter, index, places) {
    const normalize = (value) => value.trim().toLocaleLowerCase()
      .replace(/^chapter[ \t]+\d+[ \t]*[:—–-]?[ \t]*/i, '')
      .replace(/^\d+[ \t]*[:—–-][ \t]*/, '');
    const chapterKey = normalize(chapter.title);
    const chapterPlaces = Array.isArray(story.chapterPlaces) ? story.chapterPlaces : [];
    const mapped = chapterPlaces.find((item) => {
      const key = typeof item?.chapter === 'string' ? normalize(item.chapter) : '';
      return key && key === chapterKey;
    }) || chapterPlaces.find((item) => (
      typeof item?.chapter === 'string'
      && (new RegExp(`^chapter[ \t]+${index + 1}(?:\\b|[ \t]*[:—–-])`, 'i').test(item.chapter)
        || item.chapter.trim() === String(index + 1))
    ));
    if (mapped) return places.find((place) => place.id === mapped.placeId) || null;
    return Array.isArray(story.placeIds) && story.placeIds.length === 1
      ? places.find((place) => place.id === story.placeIds[0]) || null
      : null;
  }

  function buildChapters(story, characters, places) {
    const parsedChapters = storyText.parseChapters(story.text);
    const sourceChapters = parsedChapters.length
      ? parsedChapters
      : [{ title: '', start: 0, end: story.text.length, headingLength: 0 }];
    return sourceChapters.map((chapter, index) => {
      const body = document.createElement('div');
      body.className = 'cinema-reader-copy';
      const contentStart = chapter.start + chapter.headingLength;
      renderContent(body, story.text.slice(contentStart, chapter.end).trim(), characters);
      const metadata = (Array.isArray(story.chapterMeta) ? story.chapterMeta : []).find((item) => (
        typeof item.title === 'string'
        && item.title.trim().toLocaleLowerCase() === chapter.title.trim().toLocaleLowerCase()
      ));
      return {
        title: chapter.title,
        entries: Array.from(body.children),
        location: chapterLocation(story, chapter, index, places),
        summary: typeof metadata?.summary === 'string' ? metadata.summary : '',
      };
    });
  }

  function appendScene(chapter, index, totalScenes, content) {
    const scene = document.createElement('section');
    scene.className = 'cinema-reader-scene';
    const location = chapter.location;
    if (location?.image && storyText.validImageSource(location.image)) {
      const background = document.createElement('img');
      background.className = 'cinema-reader-background';
      background.alt = '';
      background.setAttribute('aria-hidden', 'true');
      background.loading = 'eager';
      background.decoding = 'async';
      background.addEventListener('error', () => background.remove(), { once: true });
      background.src = location.image;
      scene.append(background);
    }

    const top = document.createElement('div');
    top.className = 'cinema-reader-scene-heading';
    const label = document.createElement('p');
    label.className = 'cinema-reader-scene-index';
    label.textContent = `CHAPTER ${String(index + 1).padStart(2, '0')} · ${index + 1} OF ${totalScenes}`;
    top.append(label);
    if (chapter.title) {
      const heading = document.createElement('h3');
      heading.textContent = chapter.title;
      top.append(heading);
    }
    if (location) {
      const place = document.createElement('p');
      place.className = 'cinema-reader-location';
      place.textContent = [location.name, location.kind && location.kind !== 'other' ? location.kind : '']
        .filter(Boolean).join(' · ');
      top.append(place);
      if (typeof location.description === 'string' && location.description.trim()) {
        const description = document.createElement('p');
        description.className = 'cinema-reader-location-description';
        description.textContent = location.description;
        top.append(description);
      }
    }
    scene.append(top);

    const body = document.createElement('div');
    body.className = 'cinema-reader-scene-body cinema-reader-copy';
    body.append(content);
    scene.append(body);
    return scene;
  }

  function getCurrentScene(chapter) {
    if (session.currentScene && session.currentSceneIndex === session.chapterIndex) return session.currentScene;
    session.currentScene = appendScene(
      chapter,
      session.chapterIndex,
      session.chapters.length,
      document.createElement('div'),
    );
    session.currentSceneIndex = session.chapterIndex;
    return session.currentScene;
  }

  function renderCompletion() {
    const chapter = session.chapters[session.chapterIndex];
    const hasNextChapter = session.chapterIndex < session.chapters.length - 1;
    const scene = getCurrentScene(chapter);
    const completion = document.createElement('section');
    completion.className = 'cinema-reader-completion';
    const heading = document.createElement('h3');
    heading.textContent = hasNextChapter ? 'Chapter complete' : 'Story complete';
    const message = document.createElement('p');
    message.textContent = hasNextChapter
      ? 'You have reached the end of this chapter.'
      : 'You have reached the end of the available story.';
    completion.append(heading, message);
    if (chapter.summary) {
      const summary = document.createElement('p');
      summary.className = 'cinema-reader-completion-summary';
      summary.textContent = chapter.summary;
      completion.append(summary);
    }

    const actions = document.createElement('div');
    actions.className = 'cinema-reader-completion-actions';
    const chapterAction = document.createElement('button');
    chapterAction.type = 'button';
    chapterAction.className = 'cinema-reader-completion-action';
    chapterAction.textContent = hasNextChapter ? 'Continue to next chapter' : 'Choose a chapter';
    chapterAction.addEventListener('click', () => {
      if (hasNextChapter) navigateNext();
      else chapterSelect.focus();
    });
    const libraryAction = document.createElement('button');
    libraryAction.type = 'button';
    libraryAction.className = 'cinema-reader-completion-action cinema-reader-completion-secondary';
    libraryAction.textContent = 'Return to Story Library';
    libraryAction.addEventListener('click', () => dialog.close());
    actions.append(chapterAction, libraryAction);
    completion.append(actions);
    scene.querySelector('.cinema-reader-scene-body').replaceChildren(completion);
    if (scene.parentElement !== scenes) scenes.replaceChildren(scene);
  }

  function renderCurrentPosition() {
    const chapter = session.chapters[session.chapterIndex];
    const entryCount = chapter.entries.length;
    chapterSelect.value = String(session.chapterIndex);
    if (session.chapterComplete) {
      position.textContent = `Chapter ${session.chapterIndex + 1} of ${session.chapters.length} · Complete`;
      renderCompletion();
    } else {
      const content = entryCount ? chapter.entries[session.entryIndex] : null;
      position.textContent = entryCount
        ? `Chapter ${session.chapterIndex + 1} of ${session.chapters.length} · Entry ${session.entryIndex + 1} of ${entryCount}`
        : `Chapter ${session.chapterIndex + 1} of ${session.chapters.length} · No content`;
      const scene = getCurrentScene(chapter);
      const sceneBody = scene.querySelector('.cinema-reader-scene-body');
      if (!content) {
        const empty = document.createElement('p');
        empty.className = 'cinema-reader-empty-entry';
        empty.textContent = 'There is no readable content in this chapter.';
        sceneBody.replaceChildren(empty);
      } else {
        sceneBody.replaceChildren(content);
      }
      if (scene.parentElement !== scenes) scenes.replaceChildren(scene);
    }

    previousButton.disabled = !session.chapterComplete
      && session.chapterIndex === 0
      && session.entryIndex === 0;
    if (session.chapterComplete) {
      nextButton.textContent = session.chapterIndex < session.chapters.length - 1 ? 'Next chapter' : 'Story complete';
      nextButton.disabled = session.chapterIndex >= session.chapters.length - 1;
    } else {
      nextButton.textContent = session.entryIndex < entryCount - 1 ? 'Next' : 'Complete chapter';
      nextButton.disabled = false;
    }
    nextButton.setAttribute('aria-label', nextButton.textContent);
    scenes.scrollTop = 0;
  }

  function getEntryText(element) {
    if (!element) return '';
    const textElement = element.matches('.cinema-reader-dialogue')
      ? element.querySelector('.cinema-reader-dialogue-line')
      : element;
    return (textElement?.innerText || textElement?.textContent || '').trim();
  }

  function entryRequiresDecision(element) {
    return Boolean(element && (
      element.matches('[data-reader-choice]')
      || element.querySelector('[data-reader-choice], button, input, select, textarea')
    ));
  }

  function getCurrentReaderEntry() {
    if (!session || session.chapterComplete) return null;
    return session.chapters[session.chapterIndex]?.entries[session.entryIndex] || null;
  }

  function recordCurrentEntry() {
    const currentEntry = getCurrentReaderEntry();
    const chapter = session?.chapters[session.chapterIndex];
    if (!currentEntry || !chapter) return;
    const dialogue = currentEntry.matches('.cinema-reader-dialogue');
    const speaker = dialogue ? currentEntry.querySelector('.cinema-reader-speaker')?.textContent.trim() || '' : '';
    readerExperience.recordDisplayedEntry({
      positionKey: `${session.chapterIndex}:${session.entryIndex}`,
      type: dialogue ? 'dialogue' : 'narration',
      speaker,
      chapterTitle: chapter.title,
      text: getEntryText(currentEntry),
    });
  }

  function getAutoAdvanceState() {
    if (!session || session.chapterComplete) return null;
    const chapter = session.chapters[session.chapterIndex];
    const currentEntry = chapter?.entries[session.entryIndex] || null;
    if (!currentEntry) return { atChapterEnd: true, text: '' };
    const nextEntry = chapter.entries[session.entryIndex + 1] || null;
    return {
      text: getEntryText(currentEntry),
      requiresDecision: entryRequiresDecision(currentEntry),
      atChapterEnd: session.entryIndex >= chapter.entries.length - 1,
      nextRequiresDecision: entryRequiresDecision(nextEntry),
    };
  }

  function savePosition() {
    if (typeof session.saveProgress === 'function') {
      session.saveProgress({
        chapterIndex: session.chapterIndex,
        entryIndex: session.entryIndex,
        chapterComplete: session.chapterComplete,
      });
    }
  }

  function updatePosition() {
    renderCurrentPosition();
    savePosition();
    recordCurrentEntry();
  }

  function navigateNext({ automatic = false } = {}) {
    if (!session) return;
    if (!automatic) readerExperience.onManualNavigation();
    if (session.chapterComplete) {
      if (session.chapterIndex >= session.chapters.length - 1) return;
      session.chapterIndex += 1;
      session.entryIndex = 0;
      session.chapterComplete = false;
    } else if (session.entryIndex < session.chapters[session.chapterIndex].entries.length - 1) {
      session.entryIndex += 1;
    } else {
      session.chapterComplete = true;
    }
    updatePosition();
  }

  function navigatePrevious() {
    if (!session) return;
    readerExperience.onManualNavigation();
    if (session.chapterComplete) {
      session.chapterComplete = false;
      session.entryIndex = Math.max(0, session.chapters[session.chapterIndex].entries.length - 1);
    } else if (session.entryIndex > 0) {
      session.entryIndex -= 1;
    } else if (session.chapterIndex > 0) {
      session.chapterIndex -= 1;
      session.entryIndex = Math.max(0, session.chapters[session.chapterIndex].entries.length - 1);
      session.chapterComplete = false;
    } else {
      return;
    }
    updatePosition();
  }

  function open({ entry, characters = [], places = [], progress = null, saveProgress = null }) {
    if (!entry?.story || typeof entry.story.text !== 'string') {
      console.error('FictionCinema could not open a story with invalid content.');
      return;
    }
    const story = entry.story;
    const normalizedText = story.text.replace(/\r\n?/g, '\n');
    const normalizedStory = { ...story, text: normalizedText };
    const storyChapterMeta = Array.isArray(story.chapterMeta) ? story.chapterMeta : [];
    const storyCharacterIds = Array.isArray(story.characterIds) ? story.characterIds : [];
    const storyPlaceIds = Array.isArray(story.placeIds) ? story.placeIds : [];
    const storyChapterPlaces = Array.isArray(story.chapterPlaces) ? story.chapterPlaces : [];
    const linkedCharacterIds = new Set([
      ...storyCharacterIds,
      ...storyChapterMeta.map((chapter) => chapter?.povCharacterId).filter(Boolean),
    ]);
    const linkedPlaceIds = new Set([
      ...storyPlaceIds,
      ...storyChapterPlaces.map((chapter) => chapter?.placeId).filter(Boolean),
    ]);
    const linkedCharacters = characters.filter((character) => linkedCharacterIds.has(character.id));
    const linkedPlaces = places.filter((place) => linkedPlaceIds.has(place.id));
    const contextParts = [
      story.setting,
      linkedPlaces.length > 1 ? `Locations · ${linkedPlaces.map((place) => place.name).join(' · ')}` : '',
    ].filter(Boolean);
    title.textContent = story.title || 'Untitled story';
    context.textContent = contextParts.join('  ·  ');
    context.classList.toggle('hidden', !contextParts.length);
    readerExperience.openStory(`${entry.projectId || ''}:${story.id}`);

    const chapters = buildChapters(normalizedStory, linkedCharacters, linkedPlaces);
    chapterSelect.replaceChildren();
    chapters.forEach((chapter, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = chapter.title || (chapters.length === 1 ? 'Story · Main text' : `Chapter ${index + 1}`);
      chapterSelect.append(option);
    });
    const chapterIndex = progress?.chapterIndex;
    const restoredChapterIndex = Number.isInteger(chapterIndex)
      ? Math.min(chapters.length - 1, Math.max(0, chapterIndex))
      : 0;
    const chapter = chapters[restoredChapterIndex];
    const entryIndex = progress?.entryIndex;
    const restoredEntryIndex = chapter.entries.length
      ? Number.isInteger(entryIndex)
        ? Math.min(chapter.entries.length - 1, Math.max(0, entryIndex))
        : 0
      : 0;
    const savedPositionIsCurrent = chapterIndex === restoredChapterIndex
      && entryIndex === restoredEntryIndex;
    session = {
      chapters,
      chapterIndex: restoredChapterIndex,
      entryIndex: restoredEntryIndex,
      chapterComplete: progress?.chapterComplete === true
        && savedPositionIsCurrent
        && chapter.entries.length > 0
        && restoredEntryIndex === chapter.entries.length - 1,
      saveProgress,
      currentScene: null,
      currentSceneIndex: -1,
    };
    chapterSelect.value = String(session.chapterIndex);
    renderCurrentPosition();
    dialog.showModal();
    savePosition();
    recordCurrentEntry();
    requestAnimationFrame(() => scenes.focus({ preventScroll: true }));
  }

  readerExperience.connect({
    advance: () => navigateNext({ automatic: true }),
    getAutoAdvanceState,
  });
  previousButton.addEventListener('click', navigatePrevious);
  nextButton.addEventListener('click', navigateNext);
  chapterSelect.addEventListener('change', () => {
    if (!session) return;
    readerExperience.onManualNavigation();
    session.chapterIndex = Number(chapterSelect.value);
    session.entryIndex = 0;
    session.chapterComplete = false;
    updatePosition();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.target !== scenes) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    const target = event.target;
    if (target instanceof HTMLElement && (
      target.isContentEditable
      || target.closest('button, select, input, textarea, a, [role="combobox"]')
    )) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      navigateNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      navigatePrevious();
    }
  });
  document.querySelector('#cinema-reader-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    session = null;
    scenes.replaceChildren();
    chapterSelect.replaceChildren();
    title.textContent = '';
    context.textContent = '';
    context.classList.add('hidden');
    position.textContent = '';
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  window.FictionCinemaReader = Object.freeze({ open });
})();
