(() => {
  const PREFERENCES_KEY = 'FictionTales.cinema-reader-preferences.v1';
  const HISTORY_LIMIT = 200;
  const HISTORY_TEXT_LIMIT = 5000;
  const VALID_DELAYS = [3000, 5000, 8000];
  const readerDialog = document.querySelector('#cinema-reader-dialog');
  const menu = document.querySelector('#cinema-reader-menu');
  const historyDialog = document.querySelector('#cinema-reader-history-dialog');
  const historyButton = document.querySelector('#cinema-reader-history-open');
  const historyList = document.querySelector('#cinema-reader-history-list');
  const historyEmpty = document.querySelector('#cinema-reader-history-empty');
  const settingsDialog = document.querySelector('#cinema-reader-settings-dialog');
  const settingsButton = document.querySelector('#cinema-reader-settings-open');
  const settingsStatus = document.querySelector('#cinema-reader-settings-status');
  const fontFamilySelect = document.querySelector('#cinema-reader-font-family');
  const lineSpacingSelect = document.querySelector('#cinema-reader-line-spacing');
  const textSizeSelect = document.querySelector('#cinema-reader-text-size');
  const panelAppearanceSelect = document.querySelector('#cinema-reader-panel-appearance');
  const autoAdvanceToggle = document.querySelector('#cinema-reader-auto-toggle');
  const autoAdvanceDelay = document.querySelector('#cinema-reader-auto-delay');
  const autoAdvanceStatus = document.querySelector('#cinema-reader-auto-status');
  const autoAdvanceIndicator = document.querySelector('#cinema-reader-auto-indicator');
  const storyBodyFontSelect = document.querySelector('#story-body-font');
  fontFamilySelect.replaceChildren(
    new Option('FictionCinema default', 'default'),
    ...Array.from(storyBodyFontSelect.options, (option) => new Option(option.textContent, option.value)),
  );
  const allowedFontFamilies = new Set(Array.from(fontFamilySelect.options, (option) => option.value));
  const allowedLineSpacings = new Set(Array.from(lineSpacingSelect.options, (option) => option.value));
  const allowedTextSizes = new Set(['small', 'normal', 'large']);
  const allowedPanelAppearances = new Set(['default', 'translucent', 'opaque']);

  let preferences = {
    fontFamily: 'default',
    lineSpacing: 'default',
    textSize: 'normal',
    panelAppearance: 'default',
    autoAdvanceDelayMs: 5000,
  };
  let storyKey = '';
  let storyIsOpen = false;
  let historyEntries = [];
  let historyEntryKeys = new Set();
  let autoAdvanceActive = false;
  let autoAdvanceTimer = 0;
  let autoAdvanceGeneration = 0;
  let advanceToNext = null;
  let getAutoAdvanceState = null;

  function normalizePreferences(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...preferences };
    return {
      fontFamily: allowedFontFamilies.has(value.fontFamily) ? value.fontFamily : 'default',
      lineSpacing: allowedLineSpacings.has(value.lineSpacing) ? value.lineSpacing : 'default',
      textSize: allowedTextSizes.has(value.textSize) ? value.textSize : 'normal',
      panelAppearance: allowedPanelAppearances.has(value.panelAppearance) ? value.panelAppearance : 'default',
      autoAdvanceDelayMs: VALID_DELAYS.includes(value.autoAdvanceDelayMs) ? value.autoAdvanceDelayMs : 5000,
    };
  }

  function applyFontPreference() {
    if (preferences.fontFamily === 'default') {
      readerDialog.removeAttribute('data-reader-font-family');
      readerDialog.style.removeProperty('--cinema-reader-font-family');
      return;
    }
    const fontPreferences = window.FictionTaleFontPreferences;
    if (!fontPreferences) return;
    readerDialog.dataset.readerFontFamily = preferences.fontFamily;
    readerDialog.style.setProperty('--cinema-reader-font-family', fontPreferences.getFamily(preferences.fontFamily));
    fontPreferences.load(preferences.fontFamily);
  }

  function applyPreferences() {
    fontFamilySelect.value = preferences.fontFamily;
    lineSpacingSelect.value = preferences.lineSpacing;
    readerDialog.dataset.readerTextSize = preferences.textSize;
    readerDialog.dataset.readerPanelAppearance = preferences.panelAppearance;
    applyFontPreference();
    if (preferences.lineSpacing === 'default') {
      readerDialog.removeAttribute('data-reader-line-spacing');
      readerDialog.style.removeProperty('--cinema-reader-line-height');
    } else {
      readerDialog.dataset.readerLineSpacing = preferences.lineSpacing;
      readerDialog.style.setProperty('--cinema-reader-line-height', preferences.lineSpacing);
    }
    textSizeSelect.value = preferences.textSize;
    panelAppearanceSelect.value = preferences.panelAppearance;
    autoAdvanceDelay.value = String(preferences.autoAdvanceDelayMs);
    setAutoAdvanceIndicator();
  }

  function loadPreferences() {
    preferences = normalizePreferences(window.FictionTaleStorage.read(PREFERENCES_KEY, {}));
    applyPreferences();
  }

  const preferencesReady = window.FictionTaleStorage.ready.then(loadPreferences);

  function savePreferences() {
    const saved = window.FictionTaleStorage.write(PREFERENCES_KEY, preferences);
    return saved;
  }

  function showPreferenceSaveResult(statusElement) {
    statusElement.textContent = savePreferences()
      ? 'Saved on this device.'
      : 'Reader settings could not be saved. Check your browser storage and try again.';
  }

  function clearAutoAdvanceTimer() {
    autoAdvanceGeneration += 1;
    if (autoAdvanceTimer) window.clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = 0;
  }

  function setAutoAdvanceIndicator() {
    autoAdvanceToggle.checked = autoAdvanceActive;
    autoAdvanceIndicator.textContent = autoAdvanceActive ? 'Auto on' : 'Auto off';
    autoAdvanceIndicator.classList.toggle('is-active', autoAdvanceActive);
  }

  function stopAutoAdvance(message) {
    const wasActive = autoAdvanceActive;
    autoAdvanceActive = false;
    clearAutoAdvanceTimer();
    setAutoAdvanceIndicator();
    if (message) autoAdvanceStatus.textContent = message;
    else if (wasActive) autoAdvanceStatus.textContent = 'Auto-Advance is off.';
  }

  function isReaderMenuOpen() {
    return menu.open || historyDialog.open || settingsDialog.open;
  }

  function canScheduleAutoAdvance() {
    return autoAdvanceActive && storyIsOpen && readerDialog.open && !isReaderMenuOpen();
  }

  function readingDelay(text) {
    const wordCount = (text || '').trim().match(/\S+/g)?.length || 0;
    return Math.max(preferences.autoAdvanceDelayMs, wordCount * 300);
  }

  function scheduleAutoAdvance() {
    clearAutoAdvanceTimer();
    if (!autoAdvanceActive || !storyIsOpen || !readerDialog.open) return;
    if (isReaderMenuOpen()) {
      autoAdvanceStatus.textContent = 'Auto-Advance is paused while a reader menu is open.';
      return;
    }

    const current = getAutoAdvanceState?.();
    if (!current) return;
    if (current.requiresDecision) {
      stopAutoAdvance('Auto-Advance stopped at a reader choice.');
      return;
    }
    if (current.atChapterEnd) {
      stopAutoAdvance('Auto-Advance stopped before chapter completion.');
      return;
    }
    if (current.nextRequiresDecision) {
      stopAutoAdvance('Auto-Advance stopped before a reader choice.');
      return;
    }

    const delay = readingDelay(current.text);
    const generation = autoAdvanceGeneration;
    autoAdvanceStatus.textContent = `Auto-Advance is on. Next entry in about ${Math.ceil(delay / 1000)} seconds.`;
    autoAdvanceTimer = window.setTimeout(() => {
      if (generation !== autoAdvanceGeneration || !canScheduleAutoAdvance()) return;
      autoAdvanceTimer = 0;
      const latest = getAutoAdvanceState?.();
      if (!latest || latest.requiresDecision || latest.atChapterEnd || latest.nextRequiresDecision) {
        scheduleAutoAdvance();
        return;
      }
      advanceToNext?.();
    }, delay);
  }

  function renderHistory() {
    historyList.replaceChildren();
    historyEmpty.hidden = historyEntries.length > 0;
    historyEntries.forEach((entry) => {
      const item = document.createElement('li');
      item.className = `cinema-reader-history-entry is-${entry.type}`;
      const meta = document.createElement('p');
      meta.className = 'cinema-reader-history-meta';
      const label = entry.type === 'dialogue' ? entry.speaker || 'Dialogue' : 'Narration';
      meta.textContent = entry.chapterTitle ? `${label} · ${entry.chapterTitle}` : label;
      const text = document.createElement('p');
      text.className = 'cinema-reader-history-text';
      text.textContent = entry.text;
      item.append(meta, text);
      historyList.append(item);
    });
  }

  function openStory(nextStoryKey) {
    stopAutoAdvance('Auto-Advance is off.');
    storyKey = String(nextStoryKey || '');
    storyIsOpen = true;
    historyEntries = [];
    historyEntryKeys = new Set();
    renderHistory();
    autoAdvanceStatus.textContent = 'Auto-Advance is off.';
    setAutoAdvanceIndicator();
  }

  function recordDisplayedEntry(entry) {
    if (!storyKey || !entry || !entry.positionKey || !entry.text?.trim()) return;
    const key = `${storyKey}:${entry.positionKey}`;
    if (!historyEntryKeys.has(key)) {
      historyEntryKeys.add(key);
      historyEntries.push({
        positionKey: entry.positionKey,
        type: entry.type === 'dialogue' ? 'dialogue' : 'narration',
        speaker: typeof entry.speaker === 'string' ? entry.speaker : '',
        chapterTitle: typeof entry.chapterTitle === 'string' ? entry.chapterTitle : '',
        text: entry.text.slice(0, HISTORY_TEXT_LIMIT),
      });
      while (historyEntries.length > HISTORY_LIMIT) {
        const removed = historyEntries.shift();
        historyEntryKeys.delete(`${storyKey}:${removed.positionKey}`);
      }
      if (historyDialog.open) renderHistory();
    }
    scheduleAutoAdvance();
  }

  function closeStory() {
    storyIsOpen = false;
    stopAutoAdvance('Auto-Advance is off.');
    storyKey = '';
    historyEntries = [];
    historyEntryKeys = new Set();
    renderHistory();
  }

  function onManualNavigation() {
    if (autoAdvanceActive) stopAutoAdvance('Auto-Advance stopped after manual navigation.');
    else clearAutoAdvanceTimer();
  }

  function connect(handlers) {
    advanceToNext = handlers.advance;
    getAutoAdvanceState = handlers.getAutoAdvanceState;
  }

  function openHistory() {
    menu.open = false;
    clearAutoAdvanceTimer();
    renderHistory();
    historyDialog.showModal();
    historyList.scrollTop = historyList.scrollHeight;
  }

  function openSettings() {
    menu.open = false;
    clearAutoAdvanceTimer();
    preferencesReady.then(() => {
      clearAutoAdvanceTimer();
      settingsStatus.textContent = '';
      applyPreferences();
      autoAdvanceStatus.textContent = autoAdvanceActive
        ? 'Auto-Advance will resume after Settings is closed.'
        : 'Auto-Advance is off.';
      settingsDialog.showModal();
    });
  }

  function closeReaderOverlay() {
    if (readerDialog.open) {
      window.requestAnimationFrame(() => {
        if (readerDialog.open && !historyDialog.open && !settingsDialog.open) {
          menu.querySelector('summary').focus({ preventScroll: true });
        }
      });
    }
    scheduleAutoAdvance();
  }

  function closeReaderOverlayOnEscape(event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    event.currentTarget.close();
  }

  function updateAutoAdvance() {
    autoAdvanceActive = autoAdvanceToggle.checked;
    setAutoAdvanceIndicator();
    if (autoAdvanceActive) {
      scheduleAutoAdvance();
      autoAdvanceStatus.textContent = 'Auto-Advance will start after Settings is closed.';
    } else {
      stopAutoAdvance('Auto-Advance is off.');
    }
  }

  function resetReaderSettings() {
    autoAdvanceActive = false;
    stopAutoAdvance('Auto-Advance is off.');
    preferences = {
      fontFamily: 'default',
      lineSpacing: 'default',
      textSize: 'normal',
      panelAppearance: 'default',
      autoAdvanceDelayMs: 5000,
    };
    applyPreferences();
    settingsStatus.textContent = savePreferences()
      ? 'Reader settings restored to defaults.'
      : 'Reader settings could not be saved. Check your browser storage and try again.';
  }

  function updateReaderPreference() {
    preferences.fontFamily = fontFamilySelect.value;
    preferences.lineSpacing = lineSpacingSelect.value;
    preferences.textSize = textSizeSelect.value;
    preferences.panelAppearance = panelAppearanceSelect.value;
    applyPreferences();
    showPreferenceSaveResult(settingsStatus);
  }

  function updateAutoAdvanceDelay() {
    const selectedDelay = Number(autoAdvanceDelay.value);
    if (VALID_DELAYS.includes(selectedDelay)) preferences.autoAdvanceDelayMs = selectedDelay;
    scheduleAutoAdvance();
    showPreferenceSaveResult(settingsStatus);
  }

  historyButton.addEventListener('click', openHistory);
  settingsButton.addEventListener('click', openSettings);
  document.querySelector('#cinema-reader-history-close').addEventListener('click', () => historyDialog.close());
  document.querySelector('#cinema-reader-settings-close').addEventListener('click', () => settingsDialog.close());
  historyDialog.addEventListener('keydown', closeReaderOverlayOnEscape);
  settingsDialog.addEventListener('keydown', closeReaderOverlayOnEscape);
  historyDialog.addEventListener('close', closeReaderOverlay);
  settingsDialog.addEventListener('close', closeReaderOverlay);
  readerDialog.addEventListener('close', closeStory);
  menu.addEventListener('toggle', () => {
    if (menu.open) {
      clearAutoAdvanceTimer();
      if (autoAdvanceActive) autoAdvanceStatus.textContent = 'Auto-Advance is paused while a reader menu is open.';
    } else {
      scheduleAutoAdvance();
    }
  });
  menu.querySelector('summary').addEventListener('click', () => {
    if (!menu.open) clearAutoAdvanceTimer();
  });
  autoAdvanceToggle.addEventListener('change', updateAutoAdvance);
  autoAdvanceDelay.addEventListener('change', updateAutoAdvanceDelay);
  document.querySelector('#cinema-reader-settings-reset').addEventListener('click', resetReaderSettings);
  fontFamilySelect.addEventListener('change', updateReaderPreference);
  lineSpacingSelect.addEventListener('change', updateReaderPreference);
  textSizeSelect.addEventListener('change', updateReaderPreference);
  panelAppearanceSelect.addEventListener('change', updateReaderPreference);
  window.addEventListener('fictiontale-font-preferences-ready', applyFontPreference);

  window.FictionCinemaReaderExperience = Object.freeze({
    connect,
    openStory,
    recordDisplayedEntry,
    closeStory,
    onManualNavigation,
    getPresentationSettings: () => ({ ...preferences }),
  });
})();
