(function attachFictionTaleDomain(global) {
  const DEFAULT_CHAPTER_PATTERN = /^(?:#{1,2}[ \t]+\S.*|Chapter[ \t]+\d+\b.*)$/i;
  const DEFAULT_MAX_IMAGE_DATA_URL_LENGTH = Math.ceil((5 * 1024 * 1024 * 4) / 3) + 1000;
  const PROJECT_BACKUP_IMAGE_FIELDS = new Set([
    'image', 'avatar', 'cover', 'gallery', 'backgroundsource', 'portraitsource', 'project-cover.v1',
  ]);

  function countWords(text) {
    const trimmed = (text || '').trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  function parseStoryChapters(text, options = {}) {
    const chapterPattern = options.chapterPattern || DEFAULT_CHAPTER_PATTERN;
    const plainText = options.plainText || ((line) => line);
    const count = options.countWords || countWords;
    const chapters = [];
    let offset = 0;
    text.split('\n').forEach((line) => {
      const heading = /^#{1,2}[ \t]+/.test(line) || /chapter/i.test(line)
        ? plainText(line) : line;
      if (chapterPattern.test(heading)) {
        chapters.push({
          title: heading.replace(/^#{1,2}[ \t]+/, '').trim(),
          start: offset,
          headingLength: line.length,
        });
      }
      offset += line.length + 1;
    });
    chapters.forEach((chapter, index) => {
      chapter.end = index + 1 < chapters.length ? chapters[index + 1].start : text.length;
      chapter.words = count(text.slice(chapter.start + chapter.headingLength, chapter.end));
    });
    return chapters;
  }

  function validWebUrl(value) {
    if (typeof value !== 'string') return false;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function validImageSource(value) {
    return typeof value === 'string'
      && (value.trim().startsWith('data:image/') || validWebUrl(value.trim()));
  }

  function parseStoryImageLine(line) {
    const match = line.match(/^!\[([^\]]*)\]\((.+)\)$/);
    return match ? { alt: match[1].trim(), source: match[2].trim() } : null;
  }

  function normalizeCinemaSceneOrganization(
    value,
    projectId = '',
    storyId = '',
    maxImageDataUrlLength = DEFAULT_MAX_IMAGE_DATA_URL_LENGTH,
    isValidImageSource = validImageSource,
  ) {
    const record = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const chapterIds = new Set();
    const sceneIds = new Set();
    const blockIds = new Set();
    const chapters = (Array.isArray(record.chapters) ? record.chapters : []).slice(0, 200).flatMap((chapter) => {
      if (!chapter || typeof chapter !== 'object' || Array.isArray(chapter)) return [];
      const id = typeof chapter.id === 'string' && /^[\w-]{1,100}$/.test(chapter.id) ? chapter.id : '';
      const title = typeof chapter.title === 'string' ? chapter.title.trim().slice(0, 100) : '';
      if (!id || !title || chapterIds.has(id)) return [];
      chapterIds.add(id);
      const scenes = (Array.isArray(chapter.scenes) ? chapter.scenes : []).slice(0, 100).flatMap((scene, index) => {
        if (!scene || typeof scene !== 'object' || Array.isArray(scene)) return [];
        const sceneId = typeof scene.id === 'string' && /^[\w-]{1,100}$/.test(scene.id) ? scene.id : '';
        const sceneTitle = typeof scene.title === 'string' ? scene.title.trim().replace(/\s+/g, ' ').slice(0, 100) : '';
        const order = Number.isInteger(scene.order) && scene.order > 0 ? scene.order : index + 1;
        const backgroundSource = typeof scene.backgroundSource === 'string'
          && scene.backgroundSource.length <= maxImageDataUrlLength
          && (!scene.backgroundSource || isValidImageSource(scene.backgroundSource))
          ? scene.backgroundSource : '';
        if (!sceneId || !sceneTitle || sceneIds.has(sceneId)) return [];
        sceneIds.add(sceneId);
        const blocks = (Array.isArray(scene.blocks) ? scene.blocks : []).slice(0, 200).flatMap((block, blockIndex) => {
          if (!block || typeof block !== 'object' || Array.isArray(block)) return [];
          const blockId = typeof block.id === 'string' && /^[\w-]{1,100}$/.test(block.id) ? block.id : '';
          const type = ['narration', 'dialogue', 'thought', 'visual', 'character'].includes(block.type) ? block.type : '';
          const blockOrder = Number.isInteger(block.order) && block.order > 0 ? block.order : blockIndex + 1;
          if (!blockId || !type || blockIds.has(blockId)) return [];
          blockIds.add(blockId);
          const source = typeof block.backgroundSource === 'string'
            && block.backgroundSource.length <= maxImageDataUrlLength
            && (!block.backgroundSource || isValidImageSource(block.backgroundSource))
            ? block.backgroundSource : '';
          const portraitSource = typeof block.portraitSource === 'string'
            && block.portraitSource.length <= maxImageDataUrlLength
            && (block.portraitSource === '__default__' || !block.portraitSource || isValidImageSource(block.portraitSource))
            ? block.portraitSource : '';
          return [{
            id: blockId,
            type,
            order: blockOrder,
            text: typeof block.text === 'string' ? block.text.slice(0, 20000) : '',
            characterId: typeof block.characterId === 'string' ? block.characterId.slice(0, 100) : '',
            action: ['show', 'hide', 'expression', 'position'].includes(block.action) ? block.action : 'show',
            expression: typeof block.expression === 'string' ? block.expression.trim().slice(0, 40) : '',
            portraitSource,
            position: ['left', 'center', 'right'].includes(block.position) ? block.position : '',
            locationId: typeof block.locationId === 'string' ? block.locationId.slice(0, 100) : '',
            backgroundSource: source,
            clearLocation: block.clearLocation === true,
            clearBackground: block.clearBackground === true,
          }];
        }).sort((a, b) => a.order - b.order).map((block, index) => ({ ...block, order: index + 1 }));
        return [{
          id: sceneId,
          title: sceneTitle,
          order,
          locationId: typeof scene.locationId === 'string' ? scene.locationId.slice(0, 100) : '',
          backgroundSource,
          description: typeof scene.description === 'string' ? scene.description.trim().slice(0, 500) : '',
          blocks,
        }];
      }).sort((a, b) => a.order - b.order).map((scene, index) => ({ ...scene, order: index + 1 }));
      return [{ id, title, scenes }];
    });
    return {
      version: 3,
      projectId: typeof record.projectId === 'string' ? record.projectId : projectId,
      storyId: typeof record.storyId === 'string' ? record.storyId : storyId,
      chapters,
    };
  }

  function normalizeCinemaChapterTitle(title) {
    return String(title || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  }

  function matchCinemaChapterRecords(
    chapters,
    records,
    getTitle = (record) => record.title,
    normalizeTitle = normalizeCinemaChapterTitle,
  ) {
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
        usedRecords.add(unmatchedRecords[0]);
      }
    }

    return {
      matches,
      unmatchedChapters: chapters.filter((_, index) => !matches[index]),
      unmatchedRecords: records.filter((_, index) => !usedRecords.has(index)),
    };
  }

  function collectProjectBackupImages(data, isValidImageSource = validImageSource, parseImageLine = parseStoryImageLine) {
    const images = new Map();
    const add = (source, label) => {
      if (typeof source !== 'string' || !source.trim() || source === '__default__') return;
      const key = source.trim();
      const current = images.get(key);
      if (current) current.labels.add(label);
      else images.set(key, { source: key, labels: new Set([label]) });
    };
    const visit = (value, key, path) => {
      if (typeof value === 'string') {
        if (key.toLowerCase() === 'gallery') {
          value.split(/\r?\n/).forEach((source, index) => {
            if (isValidImageSource(source.trim())) add(source, `${path}[${index + 1}]`);
          });
        } else if (PROJECT_BACKUP_IMAGE_FIELDS.has(key.toLowerCase())) add(value, path);
        if (key.toLowerCase() === 'text') {
          value.split(/\r?\n/).forEach((line) => {
            const image = parseImageLine(line);
            if (image) add(image.source, `${path}${image.alt ? ` (${image.alt})` : ''}`);
          });
        }
        return;
      }
      if (PROJECT_BACKUP_IMAGE_FIELDS.has(key.toLowerCase()) && value !== null && value !== undefined) {
        throw new Error(`The project contains invalid image data at ${path}.`);
      }
      if (Array.isArray(value)) {
        value.forEach((entry, index) => visit(entry, key, `${path}[${index}]`));
        return;
      }
      if (!value || typeof value !== 'object') return;
      Object.entries(value).forEach(([childKey, child]) => (
        visit(child, childKey, `${path}.${childKey}`)
      ));
    };
    Object.entries(data).forEach(([key, value]) => {
      if (key === 'project-cover.v1') add(value, 'Project cover');
      else visit(value, key, key);
    });
    return [...images.values()];
  }

  function rewriteProjectBackupImages(value, assetSources, key = '') {
    if (typeof value === 'string') {
      if (key.toLowerCase() === 'gallery') {
        return value.split(/(\r?\n)/).map((line) => (
          assetSources.get(line.trim()) || line
        )).join('');
      }
      if (PROJECT_BACKUP_IMAGE_FIELDS.has(key.toLowerCase())) {
        return assetSources.get(value.trim()) || value;
      }
      if (key.toLowerCase() === 'text') {
        return value.split(/(\r?\n)/).map((line) => {
          const match = line.match(/^(!\[[^\]]*\]\()(.+)(\))$/);
          if (!match) return line;
          const image = parseStoryImageLine(line);
          const source = image && assetSources.get(image.source);
          return source ? `${match[1]}${source}${match[3]}` : line;
        }).join('');
      }
      return value;
    }
    if (Array.isArray(value)) return value.map((entry) => rewriteProjectBackupImages(entry, assetSources, key));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([childKey, child]) => (
      [childKey, rewriteProjectBackupImages(child, assetSources, childKey)]
    )));
  }

  function validateProjectSceneBackup(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('The project file contains invalid FictionCinema scene timeline data.');
    }
    Object.entries(value).forEach(([storyId, organization]) => {
      if (!storyId || !organization || typeof organization !== 'object' || Array.isArray(organization)) {
        throw new Error('The project file contains an invalid FictionCinema story timeline.');
      }
      if (organization.version === 3 && !Array.isArray(organization.chapters)) {
        throw new Error('The project file contains invalid FictionCinema chapter ordering.');
      }
      if (organization.chapters !== undefined && !Array.isArray(organization.chapters)) {
        throw new Error('The project file contains invalid FictionCinema chapter ordering.');
      }
      const chapterIds = new Set();
      const sceneIds = new Set();
      const blockIds = new Set();
      (organization.chapters || []).forEach((chapter) => {
        if (!chapter || typeof chapter !== 'object' || Array.isArray(chapter)
          || (chapter.scenes !== undefined && !Array.isArray(chapter.scenes))) {
          throw new Error('The project file contains an invalid FictionCinema chapter.');
        }
        if (organization.version === 3
          && (typeof chapter.id !== 'string' || !chapter.id.trim()
            || typeof chapter.title !== 'string' || !chapter.title.trim()
            || chapterIds.has(chapter.id))) {
          throw new Error('The project file contains invalid FictionCinema chapter details or ordering.');
        }
        if (chapter.id) chapterIds.add(chapter.id);
        if (organization.version === 3 && !Array.isArray(chapter.scenes)) {
          throw new Error('The project file contains invalid FictionCinema scene ordering.');
        }
        (chapter.scenes || []).forEach((scene) => {
          if (!scene || typeof scene !== 'object' || Array.isArray(scene)
            || (scene.blocks !== undefined && !Array.isArray(scene.blocks))) {
            throw new Error('The project file contains an invalid FictionCinema scene.');
          }
          if (organization.version === 3
            && (typeof scene.id !== 'string' || !scene.id.trim()
              || typeof scene.title !== 'string' || !scene.title.trim()
              || sceneIds.has(scene.id)
              || (scene.order !== undefined && (!Number.isInteger(scene.order) || scene.order < 1)))) {
            throw new Error('The project file contains invalid FictionCinema scene details or ordering.');
          }
          if (scene.id) sceneIds.add(scene.id);
          if (organization.version === 3 && !Array.isArray(scene.blocks)) {
            throw new Error('The project file contains invalid FictionCinema block ordering.');
          }
          (scene.blocks || []).forEach((block) => {
            if (!block || typeof block !== 'object' || Array.isArray(block)) {
              throw new Error('The project file contains an invalid FictionCinema scene block.');
            }
            if (organization.version === 3
              && (typeof block.id !== 'string' || !block.id.trim()
                || !['narration', 'dialogue', 'thought', 'visual', 'character'].includes(block.type)
                || blockIds.has(block.id)
                || (block.order !== undefined && (!Number.isInteger(block.order) || block.order < 1))
                || (block.characterId !== undefined && typeof block.characterId !== 'string')
                || (block.locationId !== undefined && typeof block.locationId !== 'string'))) {
              throw new Error('The project file contains invalid FictionCinema block details or ordering.');
            }
            if (block.id) blockIds.add(block.id);
          });
        });
      });
    });
  }

  function zipBytes(files) {
    const encoder = new TextEncoder();
    const crcTable = Array.from({ length: 256 }, (_, value) => {
      let crc = value;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
      return crc >>> 0;
    });
    const crc32 = (bytes) => {
      let crc = 0xffffffff;
      bytes.forEach((byte) => { crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8); });
      return (crc ^ 0xffffffff) >>> 0;
    };
    const write16 = (view, offset, value) => view.setUint16(offset, value, true);
    const write32 = (view, offset, value) => view.setUint32(offset, value >>> 0, true);
    const localParts = [];
    const directoryParts = [];
    let offset = 0;
    files.forEach(({ name, content }) => {
      const nameBytes = encoder.encode(name);
      const data = typeof content === 'string' ? encoder.encode(content) : content;
      const crc = crc32(data);
      const local = new Uint8Array(30 + nameBytes.length);
      const localView = new DataView(local.buffer);
      write32(localView, 0, 0x04034b50);
      write16(localView, 4, 20);
      write16(localView, 6, 0x0800);
      write16(localView, 8, 0);
      write16(localView, 12, 0x21);
      write32(localView, 14, crc);
      write32(localView, 18, data.length);
      write32(localView, 22, data.length);
      write16(localView, 26, nameBytes.length);
      local.set(nameBytes, 30);
      localParts.push(local, data);
      const central = new Uint8Array(46 + nameBytes.length);
      const centralView = new DataView(central.buffer);
      write32(centralView, 0, 0x02014b50);
      write16(centralView, 4, 20);
      write16(centralView, 6, 20);
      write16(centralView, 8, 0x0800);
      write16(centralView, 10, 0);
      write16(centralView, 14, 0x21);
      write32(centralView, 16, crc);
      write32(centralView, 20, data.length);
      write32(centralView, 24, data.length);
      write16(centralView, 28, nameBytes.length);
      write32(centralView, 42, offset);
      central.set(nameBytes, 46);
      directoryParts.push(central);
      offset += local.length + data.length;
    });
    const directoryLength = directoryParts.reduce((total, part) => total + part.length, 0);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    write32(endView, 0, 0x06054b50);
    write16(endView, 8, files.length);
    write16(endView, 10, files.length);
    write32(endView, 12, directoryLength);
    write32(endView, 16, offset);
    const all = [...localParts, ...directoryParts, end];
    const result = new Uint8Array(all.reduce((total, part) => total + part.length, 0));
    let cursor = 0;
    all.forEach((part) => { result.set(part, cursor); cursor += part.length; });
    return result;
  }

  const api = Object.freeze({
    collectProjectBackupImages,
    countWords,
    matchCinemaChapterRecords,
    normalizeCinemaChapterTitle,
    normalizeCinemaSceneOrganization,
    parseStoryChapters,
    parseStoryImageLine,
    rewriteProjectBackupImages,
    validImageSource,
    validWebUrl,
    validateProjectSceneBackup,
    zipBytes,
  });
  global.FictionTaleDomain = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
