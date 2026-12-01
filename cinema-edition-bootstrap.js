(() => {
  const data = window.FictionCinemaEditionData;
  const preferenceKey = 'FictionTales.cinema-reader-preferences.v1';
  const storagePrefix = `FictionCinemaEdition.${data?.story?.id || 'story'}.`;
  const imageSizes = new Set(['small', 'normal', 'medium', 'large', 'heading']);
  const imageColors = new Set(['default', 'blue', 'green', 'amber', 'rose', 'violet']);
  const storyFonts = {
    playfair: "'Playfair Display', Georgia, serif",
    'dm-sans': "'DM Sans', sans-serif",
    'roboto-slab': "'Roboto Slab', Georgia, serif",
    lora: "'Lora', Georgia, serif",
    merriweather: "'Merriweather', Georgia, serif",
    cormorant: "'Cormorant Garamond', Georgia, serif",
    'libre-baskerville': "'Libre Baskerville', Georgia, serif",
    lato: "'Lato', sans-serif",
    'nunito-sans': "'Nunito Sans', sans-serif",
    caveat: "'Caveat', cursive",
    'roboto-mono': "'Roboto Mono', monospace",
    georgia: 'Georgia, serif',
    courier: "'Courier New', monospace",
  };

  function tokenizeInline(text) {
    const tokens = [];
    const pattern = /<span data-ft-format="1" data-ft-(size|color)="([a-z]+)">|<\/span>|<(strong|b|em|i|u|s|del)>|<\/(strong|b|em|i|u|s|del)>|\*\*\*|\*\*|\*/gi;
    const htmlStyles = {
      bold: false, italic: false, underline: false, strikethrough: false, size: 'normal', color: 'default',
    };
    const markdownStyles = { bold: false, italic: false };
    const stack = [];
    let offset = 0;
    const append = (value) => {
      if (!value) return;
      const token = {
        text: value,
        bold: htmlStyles.bold || markdownStyles.bold,
        italic: htmlStyles.italic || markdownStyles.italic,
        underline: htmlStyles.underline,
        strikethrough: htmlStyles.strikethrough,
        size: htmlStyles.size,
        color: htmlStyles.color,
      };
      const previous = tokens[tokens.length - 1];
      if (previous && ['bold', 'italic', 'underline', 'strikethrough', 'size', 'color']
        .every((key) => previous[key] === token[key])) previous.text += value;
      else tokens.push(token);
    };
    const hasClosingMarker = (marker, start) => {
      let closing = text.indexOf(marker, start);
      while (closing >= 0) {
        if (marker.length > 1) {
          if (closing > start) return true;
        } else if (text[closing - 1] !== '*' && text[closing + 1] !== '*'
          && /\S/.test(text[closing - 1] || '')) return true;
        closing = text.indexOf(marker, closing + marker.length);
      }
      return false;
    };
    for (const match of text.matchAll(pattern)) {
      const index = match.index;
      const marker = match[0];
      if (text[index - 1] === '\\') {
        append(text.slice(offset, index - 1));
        append(marker);
        offset = index + marker.length;
        continue;
      }
      if (marker === '*' && !markdownStyles.italic
        && (!/\S/.test(text[index + 1] || '') || /[\w]/.test(text[index - 1] || '')
          || !hasClosingMarker('*', index + 1))) continue;
      if (marker === '***' && !(markdownStyles.bold && markdownStyles.italic)
        && !hasClosingMarker('***', index + 3)) continue;
      if (marker === '**' && !markdownStyles.bold && !hasClosingMarker('**', index + 2)) continue;
      append(text.slice(offset, index));
      const openStyle = marker.match(/^<span data-ft-format="1" data-ft-(size|color)="([a-z]+)">$/i);
      const openTag = marker.match(/^<(strong|b|em|i|u|s|del)>$/i);
      const closeTag = marker.match(/^<\/(strong|b|em|i|u|s|del)>$/i);
      if (openStyle) {
        const [, kind, value] = openStyle;
        const allowed = kind.toLowerCase() === 'size' ? imageSizes.has(value) : imageColors.has(value);
        if (allowed && text.indexOf('</span>', index + marker.length) >= 0) {
          stack.push({ tag: 'span', state: { ...htmlStyles } });
          htmlStyles[kind.toLowerCase()] = value;
        } else append(marker);
      } else if (marker === '</span>') {
        const entry = stack[stack.length - 1];
        if (entry?.tag === 'span') {
          Object.assign(htmlStyles, entry.state);
          stack.pop();
        } else append(marker);
      } else if (openTag) {
        const tag = openTag[1].toLowerCase();
        const property = ['strong', 'b'].includes(tag) ? 'bold'
          : ['em', 'i'].includes(tag) ? 'italic' : tag === 'u' ? 'underline' : 'strikethrough';
        if (text.toLowerCase().indexOf(`</${tag}>`, index + marker.length) >= 0) {
          stack.push({ tag, state: { ...htmlStyles } });
          htmlStyles[property] = true;
        } else append(marker);
      } else if (closeTag) {
        const tag = closeTag[1].toLowerCase();
        const stackIndex = stack.map((entry) => entry.tag).lastIndexOf(tag);
        if (stackIndex >= 0) {
          Object.assign(htmlStyles, stack[stackIndex].state);
          stack.splice(stackIndex);
        } else append(marker);
      } else if (marker === '***') {
        markdownStyles.bold = !markdownStyles.bold;
        markdownStyles.italic = !markdownStyles.italic;
      } else if (marker === '**') markdownStyles.bold = !markdownStyles.bold;
      else markdownStyles.italic = !markdownStyles.italic;
      offset = index + marker.length;
    }
    append(text.slice(offset));
    return tokens;
  }

  function parseChapters(text) {
    const chapters = [];
    let offset = 0;
    text.split('\n').forEach((line) => {
      const plainLine = /^#{1,2}[ \t]+/.test(line) || /chapter/i.test(line)
        ? tokenizeInline(line).map((token) => token.text).join('') : line;
      if (/^(?:#{1,2}[ \t]+\S.*|Chapter[ \t]+\d+\b.*)$/i.test(plainLine)) {
        chapters.push({
          title: plainLine.replace(/^#{1,2}[ \t]+/, '').trim(),
          start: offset,
          headingLength: line.length,
        });
      }
      offset += line.length + 1;
    });
    chapters.forEach((chapter, index) => {
      chapter.end = index + 1 < chapters.length ? chapters[index + 1].start : text.length;
    });
    return chapters;
  }

  function validImageSource(value) {
    if (typeof value !== 'string') return false;
    const source = value.trim();
    return source.startsWith('data:image/')
      || /^https?:\/\//i.test(source)
      || /^(?:assets|fonts)\/[A-Za-z0-9._-]+$/.test(source);
  }

  function applyImageCrop(image, value) {
    const parts = typeof value === 'string' ? value.split(',') : [];
    const zoom = typeof value === 'object' && value ? Number(value.zoom) : Number(parts[0]);
    const x = typeof value === 'object' && value ? Number(value.x) : Number(parts[1]);
    const y = typeof value === 'object' && value ? Number(value.y) : Number(parts[2]);
    const safeZoom = Number.isFinite(zoom) ? Math.min(3, Math.max(1, zoom)) : 1;
    const maxPan = (safeZoom - 1) * 50;
    image.style.setProperty('--image-zoom', safeZoom);
    image.style.setProperty('--image-x', `${Number.isFinite(x) ? Math.min(maxPan, Math.max(-maxPan, x)) : 0}%`);
    image.style.setProperty('--image-y', `${Number.isFinite(y) ? Math.min(maxPan, Math.max(-maxPan, y)) : 0}%`);
  }

  window.FictionTaleStoryText = Object.freeze({
    parseChapters,
    parseImageLine: (line) => {
      const match = line.match(/^!\[([^\]]*)\]\((.+)\)$/);
      return match ? { alt: match[1].trim(), source: match[2].trim() } : null;
    },
    tokenizeInline,
    applyImageCrop,
    validImageSource,
  });
  window.FictionTaleStorage = Object.freeze({
    ready: Promise.resolve(),
    read(key, fallback) {
      try {
        const value = window.localStorage.getItem(`${storagePrefix}${key}`);
        if (value !== null) return JSON.parse(value);
      } catch {
        return key === preferenceKey ? data?.readerSettings ?? fallback : fallback;
      }
      return key === preferenceKey ? data?.readerSettings ?? fallback : fallback;
    },
    write(key, value) {
      try {
        window.localStorage.setItem(`${storagePrefix}${key}`, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
  });
  window.FictionTaleFontPreferences = Object.freeze({
    getFamily: (fontKey) => storyFonts[fontKey] || storyFonts['dm-sans'],
    load: () => {},
  });
  window.FictionTaleSyncModalScrollLock = () => {
    document.body.style.overflow = document.querySelector('dialog[open]') ? 'hidden' : '';
  };

  const bodyFontSelect = document.createElement('select');
  bodyFontSelect.id = 'story-body-font';
  bodyFontSelect.hidden = true;
  Object.entries(storyFonts).forEach(([value, family]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = family;
    bodyFontSelect.append(option);
  });
  document.body.append(bodyFontSelect);

  window.addEventListener('load', () => {
    const status = document.querySelector('#cinema-edition-status');
    if (!data || !window.FictionCinemaReader?.open) {
      if (status) status.textContent = 'This FictionCinema edition could not be opened. Check the package files and try again.';
      return;
    }
    const progressKey = `FictionTales.cinema-edition-progress.${data.story.id}`;
    const savedProgress = window.FictionTaleStorage.read(progressKey, null);
    if (status) status.hidden = true;
    window.FictionCinemaReader.open({
      entry: { projectId: 'edition', story: data.story },
      characters: data.characters,
      places: data.places,
      sceneOrganization: data.sceneOrganization,
      progress: savedProgress,
      saveProgress: (position) => window.FictionTaleStorage.write(progressKey, {
        chapterIndex: position.chapterIndex,
        entryIndex: position.entryIndex,
        chapterComplete: position.chapterComplete === true,
        updatedAt: new Date().toISOString(),
      }),
    });
  });
})();
