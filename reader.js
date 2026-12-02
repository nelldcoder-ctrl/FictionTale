(() => {
  const READER_TRANSITION_MS = 180;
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
  const getReaderMotionDelay = (milliseconds) => (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
      || document.documentElement.classList.contains('accessibility-reduced-motion')
      ? 0
      : milliseconds
  );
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

  function appendDialogue(container, character, text, { portrait = true } = {}) {
    const dialogue = document.createElement('article');
    dialogue.className = `cinema-reader-dialogue${portrait ? '' : ' cinema-reader-dialogue-no-portrait'}`;
    dialogue.dataset.characterId = character.id || '';
    const copy = document.createElement('div');
    copy.className = 'cinema-reader-dialogue-copy';
    const speaker = document.createElement('h4');
    speaker.className = 'cinema-reader-speaker';
    speaker.textContent = character.name;
    const line = document.createElement('p');
    line.className = 'cinema-reader-dialogue-line';
    appendLines(line, text.split('\n'));
    copy.append(speaker, line);
    dialogue.append(copy);
    if (portrait) appendPortrait(dialogue, character);
    container.append(dialogue);
  }

  function appendStructuredText(container, text) {
    text.trim().split(/\n[ \t]*\n+/).filter((paragraph) => paragraph.trim()).forEach((paragraph) => {
      const line = document.createElement('p');
      line.className = 'cinema-reader-structured-paragraph';
      appendLines(line, paragraph.split('\n'));
      container.append(line);
    });
  }

  function isUsableBlock(block) {
    if (block.type === 'visual') {
      return Boolean(block.locationId || block.clearLocation || block.backgroundSource || block.clearBackground);
    }
    if (block.type === 'character') {
      if (!block.characterId) return false;
      if (['show', 'hide'].includes(block.action)) return true;
      if (block.action === 'expression') return Boolean(block.expression || block.portraitSource);
      if (block.action === 'position') return ['left', 'center', 'right'].includes(block.position);
      return false;
    }
    return typeof block.text === 'string' && Boolean(block.text.trim());
  }

  function characterDefaultPortrait(character) {
    if (character?.avatar && storyText.validImageSource(character.avatar)) return character.avatar;
    if (character?.cover && storyText.validImageSource(character.cover)) return character.cover;
    return '';
  }

  function getCharacterState(characterId, charactersById, characterStates) {
    if (!characterId) return null;
    if (!characterStates.has(characterId)) {
      characterStates.set(characterId, {
        id: characterId,
        character: charactersById.get(characterId) || null,
        visible: false,
        position: 'center',
        expression: '',
        portraitSource: '',
      });
    }
    return characterStates.get(characterId);
  }

  function applyCharacterAppearance(state, block) {
    if (block.portraitSource === '__default__') {
      state.portraitSource = '';
      state.expression = '';
    } else if (block.portraitSource && storyText.validImageSource(block.portraitSource)) {
      state.portraitSource = block.portraitSource;
      state.expression = block.expression || '';
    } else if (block.expression) {
      state.expression = block.expression;
    }
  }

  function createCharacterPresentationChange(block, charactersById, characterStates) {
    const state = getCharacterState(block.characterId, charactersById, characterStates);
    if (!state) return null;
    if (block.action === 'show') {
      state.visible = true;
      if (['left', 'center', 'right'].includes(block.position)) state.position = block.position;
      applyCharacterAppearance(state, block);
    } else if (block.action === 'hide') {
      state.visible = false;
    } else if (block.action === 'expression') {
      applyCharacterAppearance(state, block);
    } else if (block.action === 'position') {
      if (['left', 'center', 'right'].includes(block.position)) state.position = block.position;
    }

    const name = state.character?.name || 'Unavailable character';
    const details = {
      show: `${name} appears`,
      hide: `${name} leaves`,
      expression: `${name} changes expression${block.expression ? ` · ${block.expression}` : ''}`,
      position: `${name} moves to ${block.position}`,
    };
    const change = document.createElement('article');
    change.className = 'cinema-reader-character-change';
    const heading = document.createElement('h4');
    heading.textContent = 'Character presentation';
    const detail = document.createElement('p');
    detail.textContent = details[block.action] || `${name} presentation updated`;
    change.append(heading, detail);
    return change;
  }

  function createStructuredBlock(block, charactersById, location, characterStates) {
    if (block.type === 'narration') {
      const narration = document.createElement('article');
      narration.className = 'cinema-reader-narration cinema-reader-structured-narration';
      appendStructuredText(narration, block.text);
      return narration;
    }
    if (block.type === 'dialogue') {
      const character = charactersById.get(block.characterId) || {
        name: block.characterId ? 'Unavailable character' : 'Unspecified character',
      };
      const state = getCharacterState(block.characterId, charactersById, characterStates);
      if (state) {
        state.visible = true;
        if (['left', 'center', 'right'].includes(block.position)) state.position = block.position;
        applyCharacterAppearance(state, block);
      }
      return createStructuredDialogue(character, block.text);
    }
    if (block.type === 'character') {
      return createCharacterPresentationChange(block, charactersById, characterStates);
    }
    if (block.type === 'thought') {
      const character = charactersById.get(block.characterId);
      const thought = document.createElement('article');
      thought.className = 'cinema-reader-thought';
      const speaker = document.createElement('h4');
      speaker.className = 'cinema-reader-thought-speaker';
      speaker.textContent = `${character?.name || (block.characterId ? 'Unavailable character' : 'Unspecified character')} · Inner thought`;
      const text = document.createElement('div');
      text.className = 'cinema-reader-thought-text';
      appendStructuredText(text, block.text);
      thought.append(speaker, text);
      return thought;
    }
    const change = document.createElement('article');
    change.className = 'cinema-reader-visual-change';
    const heading = document.createElement('h4');
    heading.textContent = 'Visual change';
    const detail = document.createElement('p');
    const parts = [];
    if (block.locationId || block.clearLocation) {
      parts.push(location ? `Location · ${location.name}` : 'Location cleared or unavailable');
    }
    if (block.backgroundSource) parts.push('Background updated');
    else if (block.clearBackground) parts.push('Background cleared');
    else if (block.locationId || block.clearLocation) {
      parts.push(location?.image && storyText.validImageSource(location.image)
        ? 'Location background applied' : 'Background cleared or unavailable');
    }
    detail.textContent = parts.join(' · ') || 'No visual change selected.';
    change.append(heading, detail);
    return change;
  }

  function createStructuredDialogue(character, text) {
    const holder = document.createElement('div');
    appendDialogue(holder, character, text, { portrait: false });
    return holder.firstElementChild;
  }

  function buildStructuredEntries(scenes, defaultLocation, characters, places, legacyEntries) {
    const entries = [];
    const entryContexts = [];
    const charactersById = new Map(characters.map((character) => [character.id, character]));
    let legacyFallbackUsed = false;
    scenes.forEach((scene) => {
      const characterStates = new Map();
      let location = scene.locationId
        ? places.find((place) => place.id === scene.locationId) || null
        : defaultLocation;
      let background = scene.backgroundSource && storyText.validImageSource(scene.backgroundSource)
        ? scene.backgroundSource
        : location?.image && storyText.validImageSource(location.image) ? location.image : '';
      const blocks = (Array.isArray(scene.blocks) ? scene.blocks : [])
        .filter((block) => block && ['narration', 'dialogue', 'thought', 'visual', 'character'].includes(block.type) && isUsableBlock(block))
        .slice()
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
      if (!blocks.some((block) => block.type !== 'character') && !legacyFallbackUsed && legacyEntries.length) {
        legacyFallbackUsed = true;
        legacyEntries.forEach((entry) => {
          entries.push(entry);
          entryContexts.push({
            sceneTitle: scene.title,
            sceneDescription: scene.description,
            location,
            background,
            characters: [],
          });
        });
      }
      blocks.forEach((block) => {
        if (block.type === 'visual') {
          const locationChanged = Boolean(block.locationId || block.clearLocation);
          if (block.clearLocation) location = null;
          else if (block.locationId) location = places.find((place) => place.id === block.locationId) || null;
          if (block.clearBackground) background = '';
          else if (block.backgroundSource && storyText.validImageSource(block.backgroundSource)) {
            background = block.backgroundSource;
          } else if (locationChanged) {
            background = location?.image && storyText.validImageSource(location.image) ? location.image : '';
          }
        }
        const entry = createStructuredBlock(block, charactersById, location, characterStates);
        if (!entry) return;
        entries.push(entry);
        entryContexts.push({
          sceneTitle: scene.title,
          sceneDescription: scene.description,
          location,
          background,
          characters: [...characterStates.values()]
            .filter((state) => state.visible)
            .map((state) => ({ ...state })),
        });
      });
    });
    return { entries, entryContexts };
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

  function normalizeChapterKey(title) {
    return String(title || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  }

  function matchChapterRecords(chapters, records, getTitle, normalizeTitle = normalizeChapterKey) {
    const matches = Array(chapters.length).fill(null);
    const usedRecords = new Set();
    const chaptersById = new Map(chapters
      .map((chapter, index) => [chapter.id, index])
      .filter(([id]) => typeof id === 'string' && id));
    records.forEach((record, recordIndex) => {
      if (typeof record?.chapterId !== 'string') return;
      const chapterIndex = chaptersById.get(record.chapterId);
      if (chapterIndex === undefined || matches[chapterIndex]) return;
      matches[chapterIndex] = record;
      usedRecords.add(recordIndex);
    });
    const chaptersByTitle = new Map();
    chapters.forEach((chapter, chapterIndex) => {
      if (matches[chapterIndex]) return;
      const key = normalizeTitle(chapter.title);
      if (!key) return;
      if (!chaptersByTitle.has(key)) chaptersByTitle.set(key, []);
      chaptersByTitle.get(key).push(chapterIndex);
    });
    const recordsByTitle = new Map();
    records.forEach((record, recordIndex) => {
      if (usedRecords.has(recordIndex)) return;
      const key = normalizeTitle(getTitle(record));
      if (!key) return;
      if (!recordsByTitle.has(key)) recordsByTitle.set(key, []);
      recordsByTitle.get(key).push(recordIndex);
    });
    chaptersByTitle.forEach((chapterIndexes, key) => {
      const recordIndexes = recordsByTitle.get(key) || [];
      if (chapterIndexes.length !== recordIndexes.length) return;
      chapterIndexes.forEach((chapterIndex, occurrence) => {
        const recordIndex = recordIndexes[occurrence];
        matches[chapterIndex] = records[recordIndex];
        usedRecords.add(recordIndex);
      });
    });
    const unmatchedChapters = chapters
      .map((chapter, index) => matches[index] ? -1 : index)
      .filter((index) => index >= 0);
    const unmatchedRecords = records
      .map((record, index) => usedRecords.has(index) ? -1 : index)
      .filter((index) => index >= 0);
    if (chapters.length === records.length && unmatchedChapters.length === 1 && unmatchedRecords.length === 1) {
      const unmatchedChapter = unmatchedChapters[0];
      const titleKey = normalizeTitle(chapters[unmatchedChapter].title);
      if ((chaptersByTitle.get(titleKey) || []).length === 1) {
        matches[unmatchedChapter] = records[unmatchedRecords[0]];
      }
    }
    return matches;
  }

  function normalizeChapterLocationKey(title) {
    return normalizeChapterKey(title)
      .replace(/^chapter[ \t]+\d+[ \t]*[:—–·-]?[ \t]*/i, '')
      .replace(/^\d+[ \t]*[:—–·-][ \t]*/, '');
  }

  function chapterLocation(story, places, mapped) {
    if (mapped) return places.find((place) => place.id === mapped.placeId) || null;
    return Array.isArray(story.placeIds) && story.placeIds.length === 1
      ? places.find((place) => place.id === story.placeIds[0]) || null
      : null;
  }

  function buildChapters(story, characters, places, sceneOrganization) {
    const parsedChapters = storyText.parseChapters(story.text);
    const sourceChapters = parsedChapters.length
      ? parsedChapters
      : [{ title: '', start: 0, end: story.text.length, headingLength: 0 }];
    const presentationChapters = Array.isArray(sceneOrganization?.chapters) ? sceneOrganization.chapters : [];
    const chapterMetadata = matchChapterRecords(
      sourceChapters,
      Array.isArray(story.chapterMeta) ? story.chapterMeta : [],
      (item) => item.title,
    );
    const storedChapterPlaces = Array.isArray(story.chapterPlaces) ? story.chapterPlaces : [];
    const exactChapterPlaces = matchChapterRecords(
      sourceChapters,
      storedChapterPlaces,
      (item) => item.chapter,
    );
    const usedChapterPlaces = new Set(exactChapterPlaces.filter(Boolean));
    const unmatchedChapterPlaces = storedChapterPlaces.filter((item) => !usedChapterPlaces.has(item));
    const unmatchedChapters = sourceChapters.filter((_, index) => !exactChapterPlaces[index]);
    const relaxedChapterPlaces = matchChapterRecords(
      unmatchedChapters,
      unmatchedChapterPlaces,
      (item) => item.chapter,
      normalizeChapterLocationKey,
    );
    const chapterPlaces = exactChapterPlaces.map((item, index) => {
      if (item) return item;
      const unmatchedIndex = unmatchedChapters.indexOf(sourceChapters[index]);
      return unmatchedIndex >= 0 ? relaxedChapterPlaces[unmatchedIndex] : null;
    });
    const presentationMatches = matchChapterRecords(
      sourceChapters,
      presentationChapters,
      (item) => item.title,
    );
    return sourceChapters.map((chapter, index) => {
      const body = document.createElement('div');
      body.className = 'cinema-reader-copy';
      const contentStart = chapter.start + chapter.headingLength;
      renderContent(body, story.text.slice(contentStart, chapter.end).trim(), characters);
      const metadata = chapterMetadata[index];
      const presentation = presentationMatches[index];
      const presentationScenes = (Array.isArray(presentation?.scenes) ? presentation.scenes : [])
        .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string' && item.title.trim())
        .slice()
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
      const location = chapterLocation(story, places, chapterPlaces[index]);
      const structured = presentationScenes.some((scene) => (
        Array.isArray(scene.blocks) && scene.blocks.some((block) => (
          block && ['narration', 'dialogue', 'thought', 'visual'].includes(block.type) && isUsableBlock(block)
        ))
      ));
      const organizedScenes = presentationScenes
        .map((item) => {
          const location = places.find((place) => place.id === item.locationId) || null;
          const background = typeof item.backgroundSource === 'string' && storyText.validImageSource(item.backgroundSource)
            ? item.backgroundSource
            : location?.image && storyText.validImageSource(location.image) ? location.image : '';
          return {
            title: item.title.trim(),
            description: typeof item.description === 'string' ? item.description.trim() : '',
            location,
            background,
          };
        });
      const structuredContent = structured
        ? buildStructuredEntries(presentationScenes, location, characters, places, Array.from(body.children))
        : null;
      return {
        title: chapter.title,
        entries: structured ? structuredContent.entries : Array.from(body.children),
        entryContexts: structured ? structuredContent.entryContexts : [],
        structured,
        location,
        summary: typeof metadata?.summary === 'string' ? metadata.summary : '',
        organizedScenes: structured ? [] : organizedScenes,
      };
    });
  }

  function appendOrganizedScenes(container, organizedScenes) {
    if (!organizedScenes?.length) return;
    const list = document.createElement('div');
    list.className = 'cinema-reader-organized-scenes';
    organizedScenes.forEach((item, index) => {
      const card = document.createElement('article');
      card.className = 'cinema-reader-organized-scene';
      if (item.background) {
        const image = document.createElement('img');
        image.className = 'cinema-reader-organized-scene-image';
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        image.addEventListener('error', () => image.remove(), { once: true });
        image.src = item.background;
        card.append(image);
      } else card.classList.add('is-no-image');
      const detail = document.createElement('div');
      detail.className = 'cinema-reader-organized-scene-detail';
      const number = document.createElement('p');
      number.className = 'cinema-reader-scene-index';
      number.textContent = `SCENE ${String(index + 1).padStart(2, '0')}`;
      const heading = document.createElement('h4');
      heading.textContent = item.title;
      detail.append(number, heading);
      if (item.location) {
        const location = document.createElement('p');
        location.className = 'cinema-reader-organized-scene-location';
        location.textContent = item.location.name;
        detail.append(location);
        if (typeof item.location.description === 'string' && item.location.description.trim()) {
          const locationDescription = document.createElement('p');
          locationDescription.className = 'cinema-reader-organized-scene-location-description';
          locationDescription.textContent = item.location.description;
          detail.append(locationDescription);
        }
      }
      if (item.description) {
        const description = document.createElement('p');
        description.className = 'cinema-reader-organized-scene-description';
        description.textContent = item.description;
        detail.append(description);
      }
      card.append(detail);
      list.append(card);
    });
    container.append(list);
  }

  function appendScene(chapter, index, totalScenes, content) {
    const scene = document.createElement('section');
    scene.className = 'cinema-reader-scene';
    const location = chapter.location;
    if (!chapter.structured && location?.image && storyText.validImageSource(location.image)) {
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
    if (location && !chapter.structured) {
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
    if (chapter.structured) {
      const presentation = document.createElement('div');
      presentation.className = 'cinema-reader-structured-presentation';
      const sceneTitle = document.createElement('h4');
      sceneTitle.className = 'cinema-reader-structured-scene-title';
      const place = document.createElement('p');
      place.className = 'cinema-reader-location hidden';
      const placeDescription = document.createElement('p');
      placeDescription.className = 'cinema-reader-location-description hidden';
      const description = document.createElement('p');
      description.className = 'cinema-reader-structured-scene-description hidden';
      presentation.append(sceneTitle, place, placeDescription, description);
      top.append(presentation);
    }
    scene.append(top);
    if (!chapter.structured) appendOrganizedScenes(scene, chapter.organizedScenes);

    const body = document.createElement('div');
    body.className = 'cinema-reader-scene-body cinema-reader-copy';
    if (chapter.structured) {
      const stage = document.createElement('div');
      stage.className = 'cinema-reader-character-stage';
      stage.hidden = true;
      stage.setAttribute('aria-label', 'Characters in this scene');
      ['left', 'center', 'right'].forEach((position) => {
        const slot = document.createElement('div');
        slot.className = 'cinema-reader-character-slot';
        slot.dataset.position = position;
        stage.append(slot);
      });
      body.append(stage);
    }
    body.append(content);
    scene.append(body);
    return scene;
  }

  function applyEntryPresentation(scene, chapter, entryIndex) {
    if (!chapter.structured) return;
    const presentation = chapter.entryContexts[entryIndex];
    if (!presentation) return;
    const title = scene.querySelector('.cinema-reader-structured-scene-title');
    const location = scene.querySelector('.cinema-reader-structured-presentation .cinema-reader-location');
    const locationDescription = scene.querySelector('.cinema-reader-structured-presentation .cinema-reader-location-description');
    const description = scene.querySelector('.cinema-reader-structured-scene-description');
    updateCharacterStage(scene.querySelector('.cinema-reader-character-stage'), presentation.characters || []);
    title.textContent = presentation.sceneTitle || '';
    const place = presentation.location;
    location.textContent = place
      ? [place.name, place.kind && place.kind !== 'other' ? place.kind : ''].filter(Boolean).join(' · ')
      : '';
    location.classList.toggle('hidden', !place);
    locationDescription.textContent = place?.description || '';
    locationDescription.classList.toggle('hidden', !place?.description);
    description.textContent = presentation.sceneDescription || '';
    description.classList.toggle('hidden', !presentation.sceneDescription);

    const source = presentation.background && storyText.validImageSource(presentation.background)
      ? presentation.background : '';
    const backgrounds = [...scene.querySelectorAll('.cinema-reader-background')];
    if (!source) {
      scene.dataset.backgroundSource = '';
      backgrounds.forEach(fadeOutReaderBackground);
      return;
    }
    const currentBackground = backgrounds.find((background) => background.dataset.source === source);
    if (currentBackground) {
      scene.dataset.backgroundSource = source;
      currentBackground.classList.remove('is-entering', 'is-leaving');
      backgrounds.filter((background) => background !== currentBackground).forEach(fadeOutReaderBackground);
      return;
    }

    scene.dataset.backgroundSource = source;
    const background = document.createElement('img');
    background.className = 'cinema-reader-background';
    background.dataset.source = source;
    background.classList.add('is-entering');
    background.alt = '';
    background.setAttribute('aria-hidden', 'true');
    background.loading = 'eager';
    background.decoding = 'async';
    let revealed = false;
    const revealBackground = () => {
      if (revealed) return;
      revealed = true;
      if (scene.dataset.backgroundSource !== source) {
        background.remove();
        return;
      }
      requestAnimationFrame(() => {
        background.classList.remove('is-entering');
        backgrounds.forEach(fadeOutReaderBackground);
      });
    };
    background.addEventListener('load', revealBackground, { once: true });
    background.addEventListener('error', () => background.remove(), { once: true });
    background.src = source;
    scene.prepend(background);
    if (background.complete && background.naturalWidth) revealBackground();
  }

  function fadeOutReaderBackground(background) {
    if (background.classList.contains('is-leaving')) return;
    background.classList.add('is-leaving');
    let cleanupTimer = 0;
    const removeBackground = () => {
      window.clearTimeout(cleanupTimer);
      if (background.classList.contains('is-leaving')) background.remove();
    };
    background.addEventListener('transitionend', (event) => {
      if (event.propertyName === 'opacity') removeBackground();
    }, { once: true });
    cleanupTimer = window.setTimeout(
      removeBackground,
      getReaderMotionDelay(READER_TRANSITION_MS + 40),
    );
  }

  function createStageCharacter(actor) {
    const figure = document.createElement('figure');
    figure.className = 'cinema-reader-stage-character is-entering';
    figure.dataset.characterId = actor.id;
    const placeholder = document.createElement('span');
    placeholder.className = 'cinema-reader-stage-placeholder';
    placeholder.textContent = (actor.character?.name || '?').trim().slice(0, 1).toLocaleUpperCase() || '?';
    const caption = document.createElement('figcaption');
    const name = document.createElement('strong');
    name.className = 'cinema-reader-stage-name';
    const expression = document.createElement('span');
    expression.className = 'cinema-reader-stage-expression';
    caption.append(name, expression);
    figure.append(placeholder, caption);
    return figure;
  }

  function updateStageCharacter(figure, actor) {
    const character = actor.character;
    const name = character?.name || 'Unavailable character';
    const defaultSource = characterDefaultPortrait(character);
    const source = actor.portraitSource && actor.portraitSource !== '__default__'
      && storyText.validImageSource(actor.portraitSource)
      ? actor.portraitSource : defaultSource;
    let image = figure.querySelector('img');
    const placeholder = figure.querySelector('.cinema-reader-stage-placeholder');
    const nameLabel = figure.querySelector('.cinema-reader-stage-name');
    const expressionLabel = figure.querySelector('.cinema-reader-stage-expression');
    figure.dataset.position = ['left', 'center', 'right'].includes(actor.position) ? actor.position : 'center';
    nameLabel.textContent = name;
    expressionLabel.textContent = actor.expression || '';
    expressionLabel.hidden = !actor.expression;
    placeholder.textContent = name.trim().slice(0, 1).toLocaleUpperCase() || '?';

    if (figure.dataset.failedAppearanceSource === source) {
      if (image?.dataset.fallbackActive === 'true') {
        placeholder.hidden = true;
        expressionLabel.hidden = true;
        return;
      }
      image?.remove();
      placeholder.hidden = false;
      expressionLabel.hidden = true;
      return;
    }
    if (!source) {
      image?.remove();
      placeholder.hidden = false;
      expressionLabel.hidden = true;
      return;
    }
    if (image?.dataset.imageSource === source) {
      if (image.dataset.fallbackActive === 'true') expressionLabel.hidden = true;
      return;
    }
    if (!image) {
      image = document.createElement('img');
      image.alt = '';
      image.loading = 'eager';
      image.decoding = 'async';
      figure.insertBefore(image, placeholder);
    }
    figure.dataset.failedAppearanceSource = '';
    image.dataset.imageSource = source;
    image.dataset.fallbackActive = '';
    image.onerror = () => {
      if (defaultSource && source !== defaultSource) {
        figure.dataset.failedAppearanceSource = source;
        image.dataset.fallbackActive = 'true';
        expressionLabel.hidden = true;
        image.onerror = () => {
          if (image.dataset.imageSource !== source) return;
          figure.dataset.failedAppearanceSource = source;
          image.remove();
          placeholder.hidden = false;
          expressionLabel.hidden = true;
        };
        image.src = defaultSource;
        return;
      }
      figure.dataset.failedAppearanceSource = source;
      image.remove();
      placeholder.hidden = false;
      expressionLabel.hidden = true;
    };
    image.src = source;
    placeholder.hidden = true;
  }

  function updateCharacterStage(stage, actors) {
    if (!stage) return;
    const existing = new Map(
      [...stage.querySelectorAll('.cinema-reader-stage-character')]
        .map((figure) => [figure.dataset.characterId, figure]),
    );
    const visibleIds = new Set();
    actors.forEach((actor) => {
      if (!actor.id) return;
      visibleIds.add(actor.id);
      let figure = existing.get(actor.id);
      if (!figure) figure = createStageCharacter(actor);
      figure.classList.remove('is-leaving');
      stage.hidden = false;
      updateStageCharacter(figure, actor);
      const position = ['left', 'center', 'right'].includes(actor.position) ? actor.position : 'center';
      const slot = stage.querySelector(`.cinema-reader-character-slot[data-position="${position}"]`);
      slot.append(figure);
      if (figure.classList.contains('is-entering')) {
        setTimeout(() => figure.classList.remove('is-entering'), getReaderMotionDelay(READER_TRANSITION_MS));
      }
    });
    existing.forEach((figure, id) => {
      if (visibleIds.has(id) || figure.classList.contains('is-leaving')) return;
      figure.classList.add('is-leaving');
      setTimeout(() => {
        if (figure.classList.contains('is-leaving')) {
          figure.remove();
          if (!stage.querySelector('.cinema-reader-stage-character:not(.is-leaving)')) stage.hidden = true;
        }
      }, getReaderMotionDelay(READER_TRANSITION_MS));
    });
    if (!actors.length && !existing.size) stage.hidden = true;
  }

  function updateActiveSpeaker(scene, entry) {
    const activeCharacterId = entry?.matches('.cinema-reader-dialogue')
      ? entry.dataset.characterId : '';
    scene.querySelectorAll('.cinema-reader-stage-character').forEach((figure) => {
      const isSpeaking = Boolean(activeCharacterId && figure.dataset.characterId === activeCharacterId);
      figure.classList.toggle('is-speaking', isSpeaking);
      figure.classList.toggle('is-listening', Boolean(activeCharacterId && !isSpeaking));
    });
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
    applyEntryPresentation(scene, chapter, Math.max(0, chapter.entries.length - 1));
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
    replaceSceneBodyContent(scene, completion);
    updateActiveSpeaker(scene, null);
    if (scene.parentElement !== scenes) scenes.replaceChildren(scene);
  }

  function replaceSceneBodyContent(scene, content) {
    const body = scene.querySelector('.cinema-reader-scene-body');
    const stage = body.querySelector('.cinema-reader-character-stage');
    body.replaceChildren(...(stage ? [stage, content] : [content]));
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
      applyEntryPresentation(scene, chapter, session.entryIndex);
      if (!content) {
        const empty = document.createElement('p');
        empty.className = 'cinema-reader-empty-entry';
        empty.textContent = 'There is no readable content in this chapter.';
        replaceSceneBodyContent(scene, empty);
      } else {
        replaceSceneBodyContent(scene, content);
      }
      updateActiveSpeaker(scene, content);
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
    if (!currentEntry || !chapter || session.preview || currentEntry.matches('.cinema-reader-character-change')) return;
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

  function open({
    entry,
    characters = [],
    places = [],
    sceneOrganization = null,
    progress = null,
    saveProgress = null,
    preview = false,
  }) {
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
    const presentationScenes = (Array.isArray(sceneOrganization?.chapters) ? sceneOrganization.chapters : [])
      .flatMap((chapter) => Array.isArray(chapter?.scenes) ? chapter.scenes : []);
    const linkedCharacterIds = new Set([
      ...storyCharacterIds,
      ...storyChapterMeta.map((chapter) => chapter?.povCharacterId).filter(Boolean),
      ...presentationScenes.flatMap((scene) => (Array.isArray(scene.blocks) ? scene.blocks : [])
        .filter((block) => ['dialogue', 'thought', 'character'].includes(block?.type))
        .map((block) => block.characterId).filter(Boolean)),
    ]);
    const linkedPlaceIds = new Set([
      ...storyPlaceIds,
      ...storyChapterPlaces.map((chapter) => chapter?.placeId).filter(Boolean),
      ...presentationScenes.flatMap((scene) => [
        scene.locationId,
        ...(Array.isArray(scene.blocks) ? scene.blocks : [])
          .filter((block) => block?.type === 'visual').map((block) => block.locationId),
      ]).filter(Boolean),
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
    if (!preview) readerExperience.openStory(`${entry.projectId || ''}:${story.id}`);

    const chapters = buildChapters(normalizedStory, linkedCharacters, linkedPlaces, sceneOrganization);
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
      preview,
      currentScene: null,
      currentSceneIndex: -1,
    };
    chapterSelect.value = String(session.chapterIndex);
    renderCurrentPosition();
    dialog.showModal();
    window.FictionTaleSyncModalScrollLock();
    savePosition();
    recordCurrentEntry();
    requestAnimationFrame(() => scenes.focus({ preventScroll: true }));
  }

  function previewScene({ storyId, storyTitle, chapterTitle, scene, characters = [], places = [] } = {}) {
    if (!scene || typeof scene.id !== 'string' || typeof chapterTitle !== 'string' || !chapterTitle.trim()) {
      console.error('FictionCinema could not preview an invalid scene.');
      return;
    }
    open({
      entry: {
        projectId: '',
        story: {
          id: `preview-${storyId || 'story'}`,
          title: storyTitle || 'Scene preview',
          text: `# ${chapterTitle.trim()}`,
        },
      },
      characters,
      places,
      sceneOrganization: {
        version: 3,
        chapters: [{ id: 'preview-chapter', title: chapterTitle.trim(), scenes: [scene] }],
      },
      preview: true,
    });
  }

  function renderScenePreview(container, {
    chapterTitle = '',
    defaultLocation = null,
    scene,
    characters = [],
    places = [],
  } = {}) {
    if (!(container instanceof HTMLElement)) {
      console.error('FictionCinema could not render a scene preview without a valid container.');
      return;
    }
    container.replaceChildren();
    if (!scene || typeof scene.id !== 'string') {
      container.textContent = 'Select or add a scene to preview it here.';
      return;
    }

    const location = scene.locationId
      ? places.find((place) => place.id === scene.locationId) || null
      : defaultLocation;
    const { entries, entryContexts } = buildStructuredEntries([scene], location, characters, places, []);
    const background = scene.backgroundSource && storyText.validImageSource(scene.backgroundSource)
      ? scene.backgroundSource
      : location?.image && storyText.validImageSource(location.image) ? location.image : '';
    const previewChapter = {
      title: chapterTitle || '',
      entries,
      entryContexts: entryContexts.length ? entryContexts : [{
        sceneTitle: scene.title || '',
        sceneDescription: scene.description || '',
        location,
        background,
        characters: [],
      }],
      structured: true,
      location,
    };
    const preview = appendScene(previewChapter, 0, 1, document.createElement('div'));
    const body = preview.querySelector('.cinema-reader-scene-body');
    if (entries.length) {
      entries.forEach((entry) => body.append(entry));
    } else {
      const empty = document.createElement('p');
      empty.className = 'cinema-reader-empty-entry';
      empty.textContent = 'Add a readable block to preview this scene.';
      body.append(empty);
    }
    applyEntryPresentation(preview, previewChapter, Math.max(0, entries.length - 1));
    updateActiveSpeaker(preview, entries.at(-1));
    container.append(preview);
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

  window.FictionCinemaReader = Object.freeze({ open, previewScene, renderScenePreview });
})();
