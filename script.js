const FictionTaleDomain = window.FictionTaleDomain;
if (!FictionTaleDomain) throw new Error('FictionTale domain helpers did not load.');

const STORAGE_PREFIX = 'FictionTales.';
const LEGACY_STORAGE_PREFIX = 'fable.';

const PROJECTS_STORAGE_KEY = 'FictionTales.projects.v1';
const ACTIVE_PROJECT_STORAGE_KEY = 'FictionTales.active-project.v1';
const PROJECT_COVER_STORAGE_KEY = 'FictionTales.project-cover.v1';
const PROJECT_EXTENSIONS_KEY = 'FictionTales.project-extensions.v1';
const CINEMA_LIBRARY_STORAGE_KEY = 'FictionTales.cinema-library.v1';
const CINEMA_SCENES_KEY = 'FictionTales.cinema-scenes.v1';
const PROJECT_DATA_STORAGE_KEYS = new Set([
  'FictionTales.characters.v1',
  'FictionTales.draft.v1',
  'FictionTales.stories.v1',
  'FictionTales.story-drafts.v1',
  'FictionTales.book-series.v1',
  'FictionTales.dialogue-drafts.v1',
  'FictionTales.recently-deleted.v1',
  'FictionTales.writing-goals.v1',
  'FictionTales.story-versions.v1',
  'FictionTales.character-versions.v1',
  'FictionTales.cast-groups.v1',
  CINEMA_SCENES_KEY,
  'FictionTales.places.v1',
  'FictionTales.place-draft.v1',
  'FictionTales.world-entries.v1',
  'FictionTales.planning.v1',
  'FictionTales.lore.v1',
  CINEMA_LIBRARY_STORAGE_KEY,
  PROJECT_COVER_STORAGE_KEY,
  PROJECT_EXTENSIONS_KEY,
]);
const projectStorage = window.FictionTaleStorage;
const readUnscopedStorage = projectStorage.read.bind(projectStorage);
const writeUnscopedStorage = projectStorage.write.bind(projectStorage);
const removeUnscopedStorage = projectStorage.remove.bind(projectStorage);
const isUnscopedStorageCorrupted = projectStorage.isCorrupted.bind(projectStorage);
const restoreUnscopedCorruptedStorage = projectStorage.restoreCorrupted.bind(projectStorage);
const clearUnscopedCorruptedStorage = projectStorage.clearCorrupted.bind(projectStorage);
let projects = [];
let activeProjectId = '';
let activeEntryView = '';
let selectedCinemaStoryKey = '';
let projectInitializationError = '';
let projectTouchTimer = 0;
let projectNavigationPending = false;
let featureModuleLoadPromise = null;
let cinemaReaderLoadPromise = null;
const initializedWorkspaceSections = new Set();
let pendingProjectDeleteId = '';
let pendingProjectDeleteFocus = null;
const pendingStorageKeys = new Set();
const storageProblemKeys = new Set();
const storageProblemMessages = new Map();
const corruptedStorageKeys = new Set();
let storageSaveState = 'saved';
let browserStorageRatio = null;
let storageAvailabilityError = '';
let localStorageUnavailable = false;
let storageMeasurementError = '';
let storagePersistenceRequestAttempted = false;
let storagePersistenceGranted = false;
let hasSuccessfulStorageWrite = false;
let persistenceStatusRequestGeneration = 0;
const BACKUP_LAST_KEY = 'FictionTales.backup.last.v1';
const BACKUP_HISTORY_KEY = 'FictionTales.backup.history.v1';
let backupHistoryRecords = null;
let accessibilityPreviewActive = false;

function shouldReduceMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    || document.documentElement.classList.contains('accessibility-reduced-motion');
}

function getMotionScrollBehavior() {
  return shouldReduceMotion() ? 'auto' : 'smooth';
}

function getMotionDelay(milliseconds) {
  return shouldReduceMotion() ? 0 : milliseconds;
}

function projectStorageKey(projectId, key) {
  const canonicalKey = key.startsWith(LEGACY_STORAGE_PREFIX)
    ? `${STORAGE_PREFIX}${key.slice(LEGACY_STORAGE_PREFIX.length)}`
    : key;
  if (!projectId || !PROJECT_DATA_STORAGE_KEYS.has(canonicalKey)) return key;
  return `FictionTales.projects.${projectId}.${canonicalKey.slice(STORAGE_PREFIX.length)}`;
}

function normalizeProjectFileDataKey(suffix) {
  if (typeof suffix !== 'string' || !suffix) return '';
  let key = suffix;
  const scopedPrefixes = [`${STORAGE_PREFIX}projects.`, `${LEGACY_STORAGE_PREFIX}projects.`];
  const scopedPrefix = scopedPrefixes.find((prefix) => key.startsWith(prefix));
  if (scopedPrefix) {
    const scopedKey = key.slice(scopedPrefix.length).match(/^[\w-]{1,100}\.(.+)$/);
    if (!scopedKey) return '';
    key = scopedKey[1];
  }
  if (key.startsWith(LEGACY_STORAGE_PREFIX)) {
    return `${STORAGE_PREFIX}${key.slice(LEGACY_STORAGE_PREFIX.length)}`;
  }
  return key.startsWith(STORAGE_PREFIX) ? key : `${STORAGE_PREFIX}${key}`;
}

function normalizeCinemaLibrarySettings(value) {
  const publishedStoryIds = [...new Set((Array.isArray(value?.publishedStoryIds) ? value.publishedStoryIds : [])
    .filter((id) => typeof id === 'string' && id.trim())
    .map((id) => id.trim().slice(0, 100)))].slice(0, 500);
  const validStatuses = new Set(['not-started', 'in-progress', 'completed']);
  const readingStatuses = Object.fromEntries(
    Object.entries(value?.readingStatuses && typeof value.readingStatuses === 'object' && !Array.isArray(value.readingStatuses)
      ? value.readingStatuses
      : {})
      .filter(([id, status]) => id.trim() && validStatuses.has(status))
      .slice(0, 500),
  );
  const publishingUpdatedAt = Object.fromEntries(
    Object.entries(value?.publishingUpdatedAt
      && typeof value.publishingUpdatedAt === 'object'
      && !Array.isArray(value.publishingUpdatedAt)
      ? value.publishingUpdatedAt
      : {})
      .filter(([id, timestamp]) => id.trim() && typeof timestamp === 'string' && Number.isFinite(Date.parse(timestamp)))
      .slice(0, 500),
  );
  const readingProgress = Object.fromEntries(
    Object.entries(value?.readingProgress && typeof value.readingProgress === 'object' && !Array.isArray(value.readingProgress)
      ? value.readingProgress
      : {})
      .filter(([id, progress]) => id.trim() && progress && typeof progress === 'object' && !Array.isArray(progress))
      .slice(0, 500)
      .map(([id, progress]) => {
        const chapterIndex = progress.chapterIndex;
        const entryIndex = progress.entryIndex;
        const updatedAt = typeof progress.updatedAt === 'string' && Number.isFinite(Date.parse(progress.updatedAt))
          ? progress.updatedAt
          : '';
        return [id, {
          chapterIndex: Number.isInteger(chapterIndex) ? Math.min(10000, Math.max(0, chapterIndex)) : 0,
          entryIndex: Number.isInteger(entryIndex) ? Math.min(10000, Math.max(0, entryIndex)) : 0,
          chapterComplete: progress.chapterComplete === true
            && Number.isInteger(chapterIndex)
            && chapterIndex >= 0
            && Number.isInteger(entryIndex)
            && entryIndex >= 0,
          updatedAt,
        }];
      }),
  );
  return { publishedStoryIds, readingStatuses, publishingUpdatedAt, readingProgress };
}

function readCinemaLibrarySettings(projectId) {
  return normalizeCinemaLibrarySettings(readUnscopedStorage(
    projectStorageKey(projectId, CINEMA_LIBRARY_STORAGE_KEY),
    {},
  ));
}

function writeCinemaLibrarySettings(projectId, settings) {
  const normalized = normalizeCinemaLibrarySettings(settings);
  const saved = projectId === activeProjectId
    ? writeStorage(CINEMA_LIBRARY_STORAGE_KEY, normalized)
    : writeUnscopedStorage(projectStorageKey(projectId, CINEMA_LIBRARY_STORAGE_KEY), normalized);
  if (!saved) {
    showToast('FictionCinema settings could not be saved. Check your browser storage and try again.');
    return false;
  }
  return true;
}

function getPublishedCinemaStories() {
  return projects.filter((project) => !project.archivedAt).flatMap((project) => {
    const settings = readCinemaLibrarySettings(project.id);
    if (!settings.publishedStoryIds.length) return [];
    const rawStories = readUnscopedStorage(projectStorageKey(project.id, STORIES_STORAGE_KEY), []);
    const rawById = new Map((Array.isArray(rawStories) ? rawStories : [])
      .filter((story) => story && typeof story.id === 'string')
      .map((story) => [story.id, story]));
    return normalizeStories([...rawById.values()])
      .filter((story) => settings.publishedStoryIds.includes(story.id)
        && !rawById.get(story.id)?.isDraft
        && rawById.get(story.id)?.status !== 'draft'
        && story.title.trim()
        && story.text.trim())
      .map((story) => ({
        projectId: project.id,
        projectName: project.name,
        story,
        status: settings.readingStatuses[story.id] || 'not-started',
        publishingUpdatedAt: settings.publishingUpdatedAt[story.id] || '',
        readingProgress: settings.readingProgress[story.id] || null,
      }));
  });
}

function normalizeProjects(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set();
  return value.slice(0, 500).flatMap((record) => {
    if (!record || typeof record !== 'object') return [];
    const id = typeof record.id === 'string' && /^[\w-]{1,100}$/.test(record.id) ? record.id : '';
    const name = typeof record.name === 'string' ? record.name.trim().slice(0, 80) : '';
    if (!id || !name || ids.has(id)) return [];
    ids.add(id);
    return [{
      id,
      name,
      description: typeof record.description === 'string' ? record.description.trim().slice(0, 300) : '',
      genre: typeof record.genre === 'string' ? record.genre.trim().slice(0, 60) : '',
      tags: [...new Set((Array.isArray(record.tags) ? record.tags : [])
        .filter((tag) => typeof tag === 'string')
        .map((tag) => tag.trim().slice(0, 24))
        .filter(Boolean))].slice(0, 12),
      createdAt: typeof record.createdAt === 'string' ? record.createdAt.slice(0, 40) : '',
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt.slice(0, 40) : '',
      lastOpenedAt: typeof record.lastOpenedAt === 'string' ? record.lastOpenedAt.slice(0, 40) : '',
      archivedAt: typeof record.archivedAt === 'string' ? record.archivedAt.slice(0, 40) : '',
    }];
  });
}

function hasUnscopedProjectData() {
  return [...PROJECT_DATA_STORAGE_KEYS].some((key) => readUnscopedStorage(key, undefined) !== undefined
    || readUnscopedStorage(`${LEGACY_STORAGE_PREFIX}${key.slice(STORAGE_PREFIX.length)}`, undefined) !== undefined);
}

function initializeProjectStorage() {
  const storedProjectList = readUnscopedStorage(PROJECTS_STORAGE_KEY, undefined);
  let savedProjects = normalizeProjects(storedProjectList ?? []);
  let savedActiveProjectId = readUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY, '');
  if (storedProjectList === undefined && !savedProjects.length && hasUnscopedProjectData()) {
    const now = new Date().toISOString();
    const firstProject = {
      id: 'my-first-project',
      name: 'My First Project',
      description: 'Your existing FictionTale work, brought together.',
      tags: [],
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
      archivedAt: '',
    };
    for (const key of PROJECT_DATA_STORAGE_KEYS) {
      const value = readUnscopedStorage(key, undefined)
        ?? readUnscopedStorage(`${LEGACY_STORAGE_PREFIX}${key.slice(STORAGE_PREFIX.length)}`, undefined);
      if (value !== undefined && !writeUnscopedStorage(projectStorageKey(firstProject.id, key), value)) {
        throw new Error(`Could not move existing data for "${key}" into the first project.`);
      }
    }
    if (!writeUnscopedStorage(PROJECTS_STORAGE_KEY, [firstProject])
      || !writeUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY, firstProject.id)) {
      throw new Error('Could not save your project library. Your existing writing data was left in place.');
    }
    savedProjects = [firstProject];
    savedActiveProjectId = firstProject.id;
  }
  if (!savedProjects.some((project) => project.id === savedActiveProjectId)) savedActiveProjectId = '';
  return { savedProjects, savedActiveProjectId };
}

function scheduleProjectTouch() {
  if (!activeProjectId) return;
  window.clearTimeout(projectTouchTimer);
  projectTouchTimer = window.setTimeout(() => {
    const now = new Date().toISOString();
    const nextProjects = projects.map((project) => project.id === activeProjectId
      ? { ...project, updatedAt: now }
      : project);
    if (writeUnscopedStorage(PROJECTS_STORAGE_KEY, nextProjects)) {
      projects = nextProjects;
      renderProjectOverview();
    }
    else showToast('Your project changes were saved, but its last-updated date could not be refreshed.');
  }, 900);
}

try {
  const initializedProjects = initializeProjectStorage();
  projects = initializedProjects.savedProjects;
  activeProjectId = initializedProjects.savedActiveProjectId;
} catch (error) {
  projectInitializationError = error instanceof Error ? error.message : String(error);
  console.error('FictionTale could not initialize the project library.', error);
}

projectStorage.read = (key, fallback) => readUnscopedStorage(projectStorageKey(activeProjectId, key), fallback);
projectStorage.write = (key, value, options) => {
  const scopedKey = projectStorageKey(activeProjectId, key);
  const saved = writeUnscopedStorage(scopedKey, value, options);
  if (saved && scopedKey !== key) scheduleProjectTouch();
  return saved;
};
projectStorage.remove = (key) => {
  const scopedKey = projectStorageKey(activeProjectId, key);
  const removed = removeUnscopedStorage(scopedKey);
  if (removed && scopedKey !== key) scheduleProjectTouch();
  return removed;
};
projectStorage.isCorrupted = (key) => isUnscopedStorageCorrupted(projectStorageKey(activeProjectId, key));
projectStorage.restoreCorrupted = (key) => restoreUnscopedCorruptedStorage(projectStorageKey(activeProjectId, key));
projectStorage.clearCorrupted = (key) => clearUnscopedCorruptedStorage(projectStorageKey(activeProjectId, key));

if (location.hash.slice(1) === 'studio'
  && (!activeProjectId || !projects.some((project) => project.id === activeProjectId && !project.archivedAt))) {
  document.body.classList.remove('workspace-active');
  document.body.classList.add('project-library-active');
  window.history.replaceState(null, '', '#projects');
}

const STORAGE_KEY = 'FictionTales.characters.v1';
const DRAFT_KEY = 'FictionTales.draft.v1';
const STORIES_STORAGE_KEY = 'FictionTales.stories.v1';
const STORY_DRAFTS_KEY = 'FictionTales.story-drafts.v1';
const SERIES_STORAGE_KEY = 'FictionTales.book-series.v1';
const DIALOGUE_DRAFTS_KEY = 'FictionTales.dialogue-drafts.v1';
const RECENTLY_DELETED_KEY = 'FictionTales.recently-deleted.v1';
const CAST_GROUPS_KEY = 'FictionTales.cast-groups.v1';
const WRITING_GOALS_KEY = 'FictionTales.writing-goals.v1';
const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_BACKUP_FILE_BYTES = 100 * 1024 * 1024;
const MAX_PROJECT_FILE_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_DATA_URL_LENGTH = Math.ceil(MAX_IMAGE_UPLOAD_BYTES * 4 / 3) + 1000;
const MAX_GALLERY_VALUE_LENGTH = 20_000_000;
const STORY_CHARACTER_LIMIT = 200_000;
const FOLDER_DB_NAME = 'fable.character-data';
const FOLDER_STORE = 'settings';
const FOLDER_HANDLE_KEY = 'directory-handle';
const DEFAULT_STORY_BACKGROUND = '#fbfdff';
const WRITING_PREFERENCES_DEFAULTS = {
  defaultKind: 'story',
  chapterFormat: 'markdown-h2',
  wordCount: 'words-characters',
  readingAppearance: DEFAULT_STORY_BACKGROUND,
};
let writingPreferences = { ...WRITING_PREFERENCES_DEFAULTS };
const form = document.querySelector('#character-form');
const characterGrid = document.querySelector('#character-grid');
const emptyState = document.querySelector('#empty-state');
const toast = document.querySelector('#toast');
const characterDialog = document.querySelector('#character-dialog');
const compareDialog = document.querySelector('#compare-dialog');
const aboutDialog = document.querySelector('#about-dialog');
const changelogDialog = document.querySelector('#changelog-dialog');
const deleteDialog = document.querySelector('#delete-dialog');
const castGroupDeleteDialog = document.querySelector('#cast-group-delete-dialog');
const projectDeleteDialog = document.querySelector('#project-delete-dialog');
const imageCropDialog = document.querySelector('#image-crop-dialog');
let printSectionState = null;
const storedCharacters = readStorage(STORAGE_KEY, []);
let characters = Array.isArray(storedCharacters)
  ? storedCharacters.filter((character) => character && typeof character === 'object' && typeof character.name === 'string')
  : [];
function normalizeCastGroups(value) {
  if (!Array.isArray(value)) return [];
  const characterIds = new Set(characters.map((character) => character.id).filter((id) => typeof id === 'string' && id));
  const groupIds = new Set();
  const groupNames = new Set();
  const assignedCharacterIds = new Set();
  return value.slice(0, 100).flatMap((record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return [];
    const id = typeof record.id === 'string' && /^[\w-]{1,100}$/.test(record.id) ? record.id : '';
    const name = typeof record.name === 'string' ? record.name.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    const normalizedName = name.toLocaleLowerCase();
    if (!id || !name || groupIds.has(id) || groupNames.has(normalizedName)) return [];
    groupIds.add(id);
    groupNames.add(normalizedName);
    const members = [];
    (Array.isArray(record.characterIds) ? record.characterIds : []).forEach((characterId) => {
      if (members.length >= 2000 || typeof characterId !== 'string'
        || !characterIds.has(characterId) || assignedCharacterIds.has(characterId)) return;
      assignedCharacterIds.add(characterId);
      members.push(characterId);
    });
    return [{ id, name, characterIds: members, collapsed: Boolean(record.collapsed) }];
  });
}
function defaultCastGroups() {
  return ['Main Characters', 'Side Characters', 'Background Characters'].map((name) => ({
    id: `cast-${createId()}`,
    name,
    characterIds: [],
    collapsed: false,
  }));
}
function validateCastGroupRecords(value, characterRecords) {
  if (!Array.isArray(value) || value.length > 100) return false;
  const characterIds = new Set((Array.isArray(characterRecords) ? characterRecords : [])
    .map((character) => character?.id).filter((id) => typeof id === 'string' && id));
  const groupIds = new Set();
  const groupNames = new Set();
  const assignedCharacterIds = new Set();
  return value.every((group) => {
    if (!group || typeof group !== 'object' || Array.isArray(group)
      || typeof group.id !== 'string' || !/^[\w-]{1,100}$/.test(group.id)
      || typeof group.name !== 'string' || !group.name.trim() || group.name.trim().length > 60
      || !Array.isArray(group.characterIds) || group.characterIds.length > 2000
      || (group.collapsed !== undefined && typeof group.collapsed !== 'boolean')) return false;
    const normalizedName = group.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
    if (groupIds.has(group.id) || groupNames.has(normalizedName)) return false;
    groupIds.add(group.id);
    groupNames.add(normalizedName);
    return group.characterIds.every((characterId) => {
      if (typeof characterId !== 'string' || !characterIds.has(characterId)
        || assignedCharacterIds.has(characterId)) return false;
      assignedCharacterIds.add(characterId);
      return true;
    });
  });
}
const storedCastGroups = readStorage(CAST_GROUPS_KEY, null);
let castGroups = Array.isArray(storedCastGroups) ? normalizeCastGroups(storedCastGroups) : defaultCastGroups();
let pendingCastGroupDeleteId = '';
let pendingCastGroupDeleteFocus = null;
let ungroupedCastGroupCollapsed = false;
let activeId = '';
let toastTimer;
let profileReturnFocus = null;
let profileCloseTimer = null;
let profileAfterClose = null;
let aboutCloseTimer = null;
let aboutReturnFocus = null;
let changelogCloseTimer = null;
let changelogReturnFocus = null;

// Add new releases at the top, using the same fields: version, date, changes, fixes, knownIssues.
let pendingDeleteId = '';
let pendingDeleteKind = '';
let activeProfile = null;
let profileGalleryRendered = false;
let profileDraftPreview = false;
let draftSaveWarningShown = false;
let characterFormHasChanges = false;
let imageCropState = {
  avatar: { zoom: 1, x: 0, y: 0 },
  cover: { zoom: 1, x: 0, y: 0 },
};
let pendingImageCrop = null;
let imageCropRequestId = 0;
const imageCandidateDirtyBefore = { avatar: null, cover: null };
let dataDirectory = null;
let folderWritePending = Promise.resolve();
let folderBackupTimer = 0;
const STORY_FONTS = {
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
const STORY_INLINE_SIZES = {
  small: { css: '0.85em', docx: 20 },
  normal: { css: '1em', docx: 24 },
  medium: { css: '1.15em', docx: 28 },
  large: { css: '1.35em', docx: 36 },
  heading: { css: '1.6em', docx: 40 },
};
const STORY_INLINE_COLORS = {
  blue: { light: '#1d4ed8', dark: '#93c5fd', export: '1D4ED8' },
  green: { light: '#047857', dark: '#6ee7b7', export: '047857' },
  amber: { light: '#b45309', dark: '#fcd34d', export: 'B45309' },
  rose: { light: '#be123c', dark: '#fda4af', export: 'BE123C' },
  violet: { light: '#6d28d9', dark: '#c4b5fd', export: '6D28D9' },
};
const STORY_FONT_GOOGLE_FAMILIES = {
  'roboto-slab': 'Roboto+Slab:wght@400;500;600;700',
  lora: 'Lora:wght@400;500;600;700',
  merriweather: 'Merriweather:wght@400;700',
  cormorant: 'Cormorant+Garamond:wght@400;500;600;700',
  'libre-baskerville': 'Libre+Baskerville:wght@400;700',
  lato: 'Lato:wght@400;700',
  'nunito-sans': 'Nunito+Sans:wght@400;600;700',
  caveat: 'Caveat:wght@400;500;600;700',
  'roboto-mono': 'Roboto+Mono:wght@400;500;700',
};
const loadedStoryFonts = new Set();
let editorPreferences = {
  defaultFont: 'dm-sans',
  fontSize: '19',
  lineSpacing: '1.75',
  editorWidth: '100%',
};

function loadStoryFont(fontKey) {
  const family = STORY_FONT_GOOGLE_FAMILIES[fontKey];
  if (!family || loadedStoryFonts.has(fontKey)) return;
  loadedStoryFonts.add(fontKey);
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.referrerPolicy = 'no-referrer';
  stylesheet.href = `https://fonts.googleapis.com/css2?family=${family}&display=swap`;
  stylesheet.addEventListener('error', () => {
    loadedStoryFonts.delete(fontKey);
    console.warn(`Could not load the optional ${fontKey} story font; using its system fallback.`);
  }, { once: true });
  document.head.append(stylesheet);
}
window.FictionTaleFontPreferences = Object.freeze({
  getFamily: (fontKey) => STORY_FONTS[fontKey] || STORY_FONTS['dm-sans'],
  load: loadStoryFont,
});
window.dispatchEvent(new Event('fictiontale-font-preferences-ready'));
const STORY_KINDS = { story: 'Story', scene: 'Scene', world: 'World note', lore: 'Lore entry' };
const STORY_PROGRESS = { idea: 'Idea', drafting: 'Drafting', finished: 'Finished' };
const STORY_STARTERS = {
  scene: 'Where are we?\n\nWho is here, and what do they want right now?\n\nWhat goes wrong, or changes?\n\n',
  world: 'What is this place, power, or custom called?\n\nWhat makes it different from the ordinary world?\n\nWho benefits from it, and who pays for it?\n\nHow does it show up in everyday life?\n\n',
  outline: 'Opening — how does the story begin?\n\nThe spark — what disturbs the status quo?\n\nRising trouble — what gets harder?\n\nTurning point — what changes everything?\n\nAftermath — how do things end up?\n\n',
};
const STORY_TEMPLATES = {
  fantasy: {
    description: 'Build a magical world around a choice, a cost, and a quest that changes its hero.',
    characters: ['Hero: What do they want, and what are they afraid to lose?', 'Ally: What can they offer that the hero cannot?', 'Rival or antagonist: What do they believe is worth the cost?', 'Mentor or guide: Which rule of the world do they know?'],
    structure: ['Introduce the hero, the world, and the first sign of change.', 'Send the hero into the wider world; test their allies and the rules of magic.', 'Make the hero face the cost of their choices and decide what to protect.'],
    chapters: ['The ordinary world', 'A strange sign', 'The call to act', 'Crossing the threshold', 'An unlikely ally', 'Trials and revelations', 'The cost of power', 'The final choice', 'A changed world'],
  },
  mystery: {
    description: 'Plant a compelling question, fair clues, and believable suspects before the truth comes to light.',
    characters: ['Investigator: Why can’t they let this case go?', 'Victim or missing person: What important truth did they leave behind?', 'Suspects: What does each one want to hide?', 'Witness or ally: What do they know, and what might they misunderstand?'],
    structure: ['Present the crime or puzzle and establish the stakes.', 'Follow evidence, test alibis, and let each discovery change the theory.', 'Reveal how the clues fit together and show the consequences of the truth.'],
    chapters: ['The impossible question', 'The scene and its clues', 'First accounts', 'A suspect emerges', 'The misleading trail', 'A detail out of place', 'The case turns', 'The truth revealed', 'After the answer'],
  },
  adventure: {
    description: 'Set a clear destination, then make every obstacle demand a new skill or a difficult decision.',
    characters: ['Protagonist: What makes them the right person—and the wrong person—for this journey?', 'Companion: What do they need from the journey?', 'Guide or rival: How do their goals complicate the route?', 'Opponent: What stands between the group and their destination?'],
    structure: ['Set the goal, the ticking clock, and the reason to leave.', 'Escalate the journey with obstacles, discoveries, and shifting loyalties.', 'Reach the destination and resolve what the journey has changed.'],
    chapters: ['The goal is named', 'A narrow escape', 'The road ahead', 'An unexpected companion', 'The route is lost', 'A costly discovery', 'The last obstacle', 'The destination', 'The journey’s price'],
  },
  romance: {
    description: 'Bring two people together through attraction, vulnerability, and the choices that make trust possible.',
    characters: ['Lead one: What do they want, and what makes closeness difficult?', 'Lead two: What do they need that differs from what they expect?', 'Friend or confidant: What honest advice will be hard to hear?', 'Source of pressure: What keeps the leads from choosing freely?'],
    structure: ['Bring the leads together and establish the spark and the obstacle.', 'Build trust through shared moments; let a fear or misunderstanding test it.', 'Make the leads choose what they are willing to risk for a future together.'],
    chapters: ['The first impression', 'A reason to meet again', 'An unexpected connection', 'A moment of honesty', 'The obstacle grows', 'A step closer', 'The rupture', 'A choice made freely', 'A hopeful beginning'],
  },
  'science-fiction': {
    description: 'Explore how a scientific or technological change reshapes ordinary lives and forces a hard choice.',
    characters: ['Protagonist: What do they stand to gain or lose from the new technology?', 'Collaborator: What do they understand that the protagonist does not?', 'Authority or opponent: What future are they trying to secure?', 'Affected person: Who bears the cost of the new world?'],
    structure: ['Show the speculative idea through a human-scale problem.', 'Reveal its wider consequences as the protagonist investigates or acts.', 'Resolve the central dilemma and show what the new future asks of people.'],
    chapters: ['A changed ordinary day', 'The system fails', 'A hidden consequence', 'The investigation begins', 'A new rule is uncovered', 'The cost becomes personal', 'The point of no return', 'A future chosen', 'What remains'],
  },
  'general-fiction': {
    description: 'Shape a character-driven story around a desire, a pressure, and a meaningful change.',
    characters: ['Protagonist: What do they want right now?', 'Important person: What do they need from the protagonist?', 'Complication: Who or what challenges the protagonist’s assumptions?', 'Support: Who sees the protagonist clearly?'],
    structure: ['Establish the everyday life and introduce a change that cannot be ignored.', 'Put relationships and choices under pressure; let the protagonist adapt.', 'Bring the central choice to a head and show what is different afterward.'],
    chapters: ['Before things shift', 'The change arrives', 'A first response', 'A relationship tested', 'An unexpected truth', 'The difficult choice', 'A turning point', 'What is said or done', 'A new ordinary'],
  },
};

function parseStoryList(value, max, itemMax) {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return [...new Set(list.map((item) => String(item).trim().slice(0, itemMax)).filter(Boolean))].slice(0, max);
}

function normalizeStoryNotes(value) {
  let list = value;
  if (typeof list === 'string') {
    try { list = JSON.parse(list || '[]'); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 100).filter((item) => item && typeof item === 'object')
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id.slice(0, 100) : createId(),
      text: typeof item.text === 'string' ? item.text.trim().slice(0, 300) : '',
      quote: typeof item.quote === 'string' ? item.quote.trim().slice(0, 240) : '',
      chapter: typeof item.chapter === 'string' ? item.chapter.trim().slice(0, 100) : '',
      createdAt: typeof item.createdAt === 'string' ? item.createdAt.slice(0, 40) : '',
    })).filter((item) => item.text);
}

function normalizeStoryTodos(value) {
  let list = value;
  if (typeof list === 'string') {
    try { list = JSON.parse(list || '[]'); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 100).filter((item) => item && typeof item === 'object')
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id.slice(0, 100) : createId(),
      text: typeof item.text === 'string' ? item.text.trim().slice(0, 160) : '',
      done: item.done === true,
    })).filter((item) => item.text);
}

function normalizeStoryChapterMeta(value) {
  let list = value;
  if (typeof list === 'string') {
    try { list = JSON.parse(list || '[]'); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 200).filter((item) => item && typeof item === 'object')
    .map((item) => ({
      title: typeof item.title === 'string' ? item.title.trim().slice(0, 100) : '',
      summary: typeof item.summary === 'string' ? item.summary.trim().slice(0, 500) : '',
      status: ['draft', 'revising', 'completed'].includes(item.status) ? item.status : 'draft',
      povCharacterId: typeof item.povCharacterId === 'string' ? item.povCharacterId.slice(0, 100) : '',
      timelinePoint: typeof item.timelinePoint === 'string' ? item.timelinePoint.trim().slice(0, 60) : '',
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt.slice(0, 40) : '',
    })).filter((item) => item.title);
}

function normalizeStoryMeta(record = {}) {
  let chapterPlaceSource = record.chapterPlaces;
  if (typeof chapterPlaceSource === 'string') {
    try { chapterPlaceSource = JSON.parse(chapterPlaceSource || '[]'); } catch { chapterPlaceSource = []; }
  }
  const chapterPlaces = Array.isArray(chapterPlaceSource) ? chapterPlaceSource.slice(0, 100)
    .filter((item) => item && typeof item.chapter === 'string' && typeof item.placeId === 'string')
    .map((item) => ({ chapter: item.chapter.trim().slice(0, 100), placeId: item.placeId.trim().slice(0, 100) }))
    .filter((item) => item.chapter && item.placeId) : [];
  const wordGoal = Number(record.wordGoal);
  const seriesOrder = Number(record.seriesOrder);
  return {
    kind: STORY_KINDS[record.kind] ? record.kind : 'story',
    progress: STORY_PROGRESS[record.progress] ? record.progress : 'drafting',
    wordGoal: Number.isFinite(wordGoal) && wordGoal >= 100
      ? Math.min(1_000_000, Math.round(wordGoal / 100) * 100) : 50_000,
    seriesId: typeof record.seriesId === 'string' ? record.seriesId.slice(0, 100) : '',
    seriesOrder: Number.isFinite(seriesOrder) && seriesOrder >= 1
      ? Math.min(1000, Math.round(seriesOrder)) : 1,
    summary: typeof record.summary === 'string' ? record.summary.trim().slice(0, 240) : '',
    setting: typeof record.setting === 'string' ? record.setting.trim().slice(0, 160) : '',
    tags: parseStoryList(record.tags, 12, 24),
    characterIds: parseStoryList(record.characterIds, 40, 100),
    placeIds: parseStoryList(record.placeIds, 60, 100),
    chapterPlaces,
    chapterMeta: normalizeStoryChapterMeta(record.chapterMeta),
    notes: normalizeStoryNotes(record.notes),
    todos: normalizeStoryTodos(record.todos),
  };
}

function normalizeCinemaSceneOrganization(value, projectId = '', storyId = '') {
  return FictionTaleDomain.normalizeCinemaSceneOrganization(
    value,
    projectId,
    storyId,
    MAX_IMAGE_DATA_URL_LENGTH,
    validImageSource,
  );
}

function storyMetaEqual(a, b) {
  const sorted = (list) => JSON.stringify([...(list || [])].sort());
  return a.kind === b.kind && a.progress === b.progress && a.wordGoal === b.wordGoal
    && a.seriesId === b.seriesId && a.seriesOrder === b.seriesOrder && a.summary === b.summary
    && a.setting === b.setting && sorted(a.tags) === sorted(b.tags)
    && sorted(a.characterIds) === sorted(b.characterIds)
    && sorted(a.placeIds) === sorted(b.placeIds)
    && JSON.stringify(a.chapterPlaces) === JSON.stringify(b.chapterPlaces)
    && JSON.stringify(a.chapterMeta) === JSON.stringify(b.chapterMeta)
    && JSON.stringify(a.notes) === JSON.stringify(b.notes)
    && JSON.stringify(a.todos) === JSON.stringify(b.todos);
}

function storyCharacterNames(story) {
  return (story?.characterIds || [])
    .map((id) => characters.find((character) => character.id === id)?.name)
    .filter(Boolean);
}

function storyPlaceNames(story) {
  return (story?.placeIds || [])
    .map((id) => places.find((place) => place.id === id)?.name)
    .filter(Boolean);
}

const STORY_VERSIONS_KEY = 'FictionTales.story-versions.v1';
const MAX_STORY_VERSIONS = 10;
const CHAPTER_PATTERN = /^(?:#{1,2}[ \t]+\S.*|Chapter[ \t]+\d+\b.*)$/i;
let lastParsedStoryText = null;
let lastParsedStoryChapters = [];
let lastStoryGoalText = null;
let lastStoryGoalWordCount = 0;

function normalizeStoryVersions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result = {};
  Object.entries(value).forEach(([id, list]) => {
    if (!id || !Array.isArray(list)) return;
    const versions = list
      .filter((item) => item && typeof item === 'object' && typeof item.text === 'string')
      .map((item) => ({
        at: typeof item.at === 'string' ? item.at : '',
        title: typeof item.title === 'string' ? item.title.slice(0, 100) : '',
        text: item.text,
        label: typeof item.label === 'string' ? item.label.slice(0, 40) : '',
      }))
      .slice(0, MAX_STORY_VERSIONS);
    if (versions.length) result[id] = versions;
  });
  return result;
}

function countWords(text) {
  return FictionTaleDomain.countWords(text);
}

function countStoryGoalWords(text = '') {
  if (text === lastStoryGoalText) return lastStoryGoalWordCount;
  const words = countWords(text.split('\n').filter((line) => (
    !CHAPTER_PATTERN.test(line)
    && !(/chapter/i.test(line) && CHAPTER_PATTERN.test(storyPlainInlineText(line)))
  )).join('\n'));
  lastStoryGoalText = text;
  lastStoryGoalWordCount = words;
  return words;
}

function parseStoryChapters(text) {
  if (text === lastParsedStoryText) {
    return lastParsedStoryChapters.map((chapter) => ({ ...chapter }));
  }
  const chapters = FictionTaleDomain.parseStoryChapters(text, {
    chapterPattern: CHAPTER_PATTERN,
    plainText: storyPlainInlineText,
    countWords,
  });
  lastParsedStoryText = text;
  lastParsedStoryChapters = chapters;
  return chapters.map((chapter) => ({ ...chapter }));
}

function appendInlineMarkdown(parent, text) {
  storyInlineTokens(text).forEach((token) => {
    const mentions = findCharacterMentions(token.text);
    let offset = 0;
    mentions.forEach((mention) => {
      if (mention.start > offset) appendStoryInlineNode(parent, token.text.slice(offset, mention.start), token);
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'story-character-mention';
      link.dataset.characterId = mention.character.id;
      link.textContent = mention.text;
      appendStoryInlineNode(parent, link, token);
      offset = mention.end;
    });
    if (offset < token.text.length) appendStoryInlineNode(parent, token.text.slice(offset), token);
  });
}

function appendStoryInlineNode(parent, content, token) {
  if (content === '') return;
  let node = content instanceof Node ? content : document.createTextNode(content);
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
    const element = document.createElement('span');
    if (token.size !== 'normal') element.dataset.ftSize = token.size;
    if (token.color !== 'default') element.dataset.ftColor = token.color;
    element.append(node);
    node = element;
  }
  parent.append(node);
}

function findCharacterMentions(text) {
  const matches = [];
  const orderedCharacters = [...characters].sort((a, b) => b.name.length - a.name.length);
  orderedCharacters.forEach((character) => {
    const expression = new RegExp(`@${character.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'gi');
    let match;
    while ((match = expression.exec(text))) {
      if (match.index > 0 && /[\w@]/.test(text[match.index - 1])) continue;
      if (matches.some((item) => item.start < match.index + match[0].length && match.index < item.end)) continue;
      matches.push({ start: match.index, end: match.index + match[0].length, text: match[0], character });
    }
  });
  return matches.sort((a, b) => a.start - b.start);
}

function renderStoryMarkdown(container, rawText, includeChapterNavigation = true) {
  container.replaceChildren();
  const lines = (rawText || '').replace(/\r\n/g, '\n').split('\n');
  const chapterHeadings = [];
  let paragraph = [];
  let quote = [];
  let list = null;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const element = document.createElement('p');
    paragraph.forEach((line, index) => {
      if (index) element.append(document.createElement('br'));
      appendInlineMarkdown(element, line);
    });
    container.append(element);
    paragraph = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    const element = document.createElement('blockquote');
    quote.forEach((line, index) => {
      if (index) element.append(document.createElement('br'));
      appendInlineMarkdown(element, line);
    });
    container.append(element);
    quote = [];
  };
  const flushList = () => { list = null; };
  const flushAll = () => { flushParagraph(); flushQuote(); flushList(); };
  lines.forEach((line) => {
    const markdownHeading = line.match(/^(#{1,3})[ \t]+(\S.*)$/);
    const plainChapterLine = /chapter/i.test(line) ? storyPlainInlineText(line) : line;
    const plainChapterHeading = plainChapterLine.match(/^(Chapter[ \t]+\d+\b.*)$/i);
    const heading = markdownHeading
      ? { level: markdownHeading[1].length, text: markdownHeading[2] }
      : plainChapterHeading ? { level: 2, text: line } : null;
    if (!line.trim()) { flushAll(); return; }
    if (heading) {
      flushAll();
      const element = document.createElement(heading.level === 3 ? 'h3' : 'h2');
      appendInlineMarkdown(element, heading.text.trim());
      container.append(element);
      if (heading.level < 3) {
        chapterHeadings.push({ title: storyPlainInlineText(heading.text.trim()), element });
      }
      return;
    }
    const image = parseStoryImageLine(line);
    if (image) {
      flushAll();
      if (!validImageSource(image.source)) {
        const element = document.createElement('p');
        element.textContent = line;
        container.append(element);
        return;
      }
      const figure = document.createElement('figure');
      figure.className = 'story-inline-image';
      figure.dataset.storyImageSource = image.source;
      figure.dataset.storyImageAlt = image.alt;
      const imageElement = document.createElement('img');
      imageElement.src = image.source;
      imageElement.alt = image.alt;
      figure.append(imageElement);
      if (image.alt) {
        const caption = document.createElement('figcaption');
        caption.textContent = image.alt;
        figure.append(caption);
      }
      container.append(figure);
      return;
    }
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      flushAll();
      const rule = document.createElement('hr');
      rule.className = 'story-scene-break';
      container.append(rule);
      return;
    }
    const quoted = line.match(/^>[ \t]?(.*)$/);
    if (quoted) { flushParagraph(); flushList(); quote.push(quoted[1]); return; }
    const bullet = line.match(/^[-*][ \t]+(\S.*)$/);
    if (bullet) {
      flushParagraph(); flushQuote();
      if (!list) { list = document.createElement('ul'); container.append(list); }
      const item = document.createElement('li');
      appendInlineMarkdown(item, bullet[1]);
      list.append(item);
      return;
    }
    flushQuote(); flushList();
    paragraph.push(line);
  });
  flushAll();
  if (includeChapterNavigation && chapterHeadings.length >= 2) {
    const nav = document.createElement('nav');
    nav.className = 'story-toc';
    nav.setAttribute('aria-label', 'Chapters');
    const heading = document.createElement('p');
    heading.className = 'story-toc-title';
    heading.textContent = 'Chapters';
    const ol = document.createElement('ol');
    chapterHeadings.forEach(({ title, element }) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = title;
      button.addEventListener('click', () => {
        element.scrollIntoView({ behavior: getMotionScrollBehavior(), block: 'start' });
      });
      li.append(button);
      ol.append(li);
    });
    nav.append(heading, ol);
    container.prepend(nav);
  }
  return chapterHeadings;
}

function parseStoryImageLine(line) {
  return FictionTaleDomain.parseStoryImageLine(line);
}

const storedStories = readStorage(STORIES_STORAGE_KEY, null);
let savedStories = normalizeStories(storedStories);
const storyDrafts = normalizeStoryDrafts(readStorage(STORY_DRAFTS_KEY, {}));
function normalizeDialogueDrafts(value) {
  const entries = Array.isArray(value) ? value.map((draft) => [draft?.id, draft])
    : value && typeof value === 'object' ? Object.entries(value) : [];
  return Object.fromEntries(entries.flatMap(([key, draft]) => {
    if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return [];
    const id = typeof draft.id === 'string' && draft.id.trim() ? draft.id.trim().slice(0, 100)
      : typeof key === 'string' && key ? key.slice(0, 100) : createId();
    return [[id, {
      id,
      title: String(draft.title || '').slice(0, 100),
      participantIds: [...new Set((Array.isArray(draft.participantIds) ? draft.participantIds : [])
        .filter((participantId) => typeof participantId === 'string' && participantId)
        .map((participantId) => participantId.slice(0, 100)))].slice(0, 30),
      context: String(draft.context || '').slice(0, 700),
      text: String(draft.text || '').slice(0, 15000),
      storyId: typeof draft.storyId === 'string' ? draft.storyId.slice(0, 100) : '',
      updatedAt: typeof draft.updatedAt === 'string' ? draft.updatedAt.slice(0, 40) : '',
    }]];
  }));
}
const dialogueDrafts = normalizeDialogueDrafts(readStorage(DIALOGUE_DRAFTS_KEY, {}));
const storyVersions = normalizeStoryVersions(readStorage(STORY_VERSIONS_KEY, {}));
const writingGoals = normalizeWritingGoals(readStorage(WRITING_GOALS_KEY, {}));
let lastStoryWordCount = 0;
let storyEditorOverLimit = false;

const CHARACTER_VERSIONS_KEY = 'FictionTales.character-versions.v1';
const CHARACTER_SNAPSHOT_FIELDS = [
  'name', 'role', 'pronouns', 'age', 'species', 'description', 'traits', 'story', 'relations', 'links',
  'worlds', 'stats', 'groups', 'goal', 'fear', 'secret', 'flaw', 'voice', 'voiceSamples', 'appearance',
  'questionnaire', 'bonds', 'timeline', 'arcStart', 'arcTurningPoint', 'arcEnd', 'snapshots', 'customSections',
];
const CHARACTER_QUESTIONNAIRE = [
  'What do you want people to notice about you?',
  'What do you hope they never notice?',
  'What do you want most right now?',
  'What would you refuse to do, even for what you want?',
  'What do you envy in other people?',
  'What small thing reliably makes your day better?',
  'What kind of person do you trust quickly?',
  'What kind of person do you distrust on sight?',
  'When did you last change your mind about something important?',
  'What do you do when you are frightened?',
  'What do you do when you are angry?',
  'What do you do when you are embarrassed?',
  'What is something you are proud of but rarely mention?',
  'What do you misunderstand about yourself?',
  'What do you misunderstand about someone you love?',
  'What would make you leave home and not look back?',
  'What promise would be hardest for you to keep?',
  'What is your most unreasonable opinion?',
  'What do you sound like when you are trying to impress someone?',
  'What truth would change your life if you finally accepted it?',
];
const CHARACTER_PROMPTS = {
  goal: ['What does {name} want more than anything, and what would they give up to get it?', 'What is {name} working toward that nobody else knows about?', 'If {name} could change one thing about their life tomorrow, what would it be?'],
  fear: ['What is {name} most afraid of, and when did that fear begin?', 'What situation makes {name} go quiet or run?', 'What would {name} never admit scares them?'],
  secret: ['What is {name} hiding, and who would be hurt if it came out?', 'What did {name} do once that they have never told anyone?', 'Who does {name} pretend not to know?'],
  flaw: ['What habit keeps getting {name} into trouble?', 'Where does {name}’s greatest strength turn into a weakness?', 'What does {name} refuse to learn, no matter how many times life teaches it?'],
  story: ['Describe the moment that made {name} who they are today.', 'Where did {name} grow up, and what did they leave behind?', 'Who raised {name}, and what did that person get wrong?'],
  voice: ['What is something {name} says all the time, without noticing?', 'How does {name} sound when they are lying?', 'What would {name} say to a stranger in the first ten seconds?'],
  appearance: ['What is the first thing people notice about {name}, and what do they miss?', 'What does {name} always wear or carry, and why?', 'What scar, mark, or habit hints at {name}’s past?'],
  description: ['How would {name}’s best friend describe them in one sentence?', 'What impression does {name} give on first meeting, and how is it wrong?'],
};

function parseCharacterQuestionnaire(value) {
  let entries = value;
  if (typeof entries === 'string') {
    try {
      entries = JSON.parse(entries || '[]');
    } catch {
      return [];
    }
  }
  if (!Array.isArray(entries)) return [];
  const seen = new Set();
  return entries.filter((entry) => entry && typeof entry === 'object')
    .map((entry) => ({
      question: String(entry.question || '').trim().slice(0, 180),
      answer: String(entry.answer || '').trim().slice(0, 600),
    }))
    .filter((entry) => {
      if (!entry.question || !entry.answer || seen.has(entry.question)) return false;
      seen.add(entry.question);
      return true;
    }).slice(0, CHARACTER_QUESTIONNAIRE.length);
}

function serializeCharacterQuestionnaire(value) {
  const entries = parseCharacterQuestionnaire(value);
  return entries.length ? JSON.stringify(entries) : '';
}

function renderCharacterQuestionnaireEditor() {
  const entries = parseCharacterQuestionnaire(document.querySelector('#questionnaire').value);
  const questionSelect = document.querySelector('#questionnaire-question');
  const answered = new Set(entries.map((entry) => entry.question));
  questionSelect.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = answered.size === CHARACTER_QUESTIONNAIRE.length ? 'All 20 questions answered' : 'Choose a question…';
  questionSelect.append(placeholder);
  CHARACTER_QUESTIONNAIRE.filter((question) => !answered.has(question)).forEach((question) => {
    const option = document.createElement('option');
    option.value = question;
    option.textContent = question;
    questionSelect.append(option);
  });
  questionSelect.disabled = answered.size >= CHARACTER_QUESTIONNAIRE.length;
  document.querySelector('#questionnaire-count').textContent = entries.length ? `${entries.length} answered` : 'None answered';
  const list = document.querySelector('#questionnaire-list');
  list.replaceChildren();
  entries.forEach((entry, index) => {
    const row = document.createElement('li');
    const content = document.createElement('div');
    const question = document.createElement('strong');
    question.textContent = entry.question;
    const answer = document.createElement('p');
    answer.textContent = entry.answer;
    content.append(question, answer);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-quiet';
    remove.setAttribute('aria-label', `Remove answer ${index + 1}`);
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      entries.splice(index, 1);
      document.querySelector('#questionnaire').value = serializeCharacterQuestionnaire(entries);
      renderCharacterQuestionnaireEditor();
      characterFormHasChanges = true;
      updatePreview();
      saveDraft();
    });
    row.append(content, remove);
    list.append(row);
  });
}

function addCharacterQuestionnaireAnswer() {
  const question = document.querySelector('#questionnaire-question').value;
  const answerField = document.querySelector('#questionnaire-answer');
  const answer = answerField.value.trim();
  if (!question) {
    showToast('Choose a question first.');
    document.querySelector('#questionnaire-question').focus();
    return;
  }
  if (!answer) {
    showToast('Add an answer before keeping it.');
    answerField.focus();
    return;
  }
  const entries = parseCharacterQuestionnaire(document.querySelector('#questionnaire').value);
  if (entries.length >= CHARACTER_QUESTIONNAIRE.length) {
    showToast('The questionnaire has 20 prompts.');
    return;
  }
  entries.push({ question, answer });
  document.querySelector('#questionnaire').value = serializeCharacterQuestionnaire(entries);
  answerField.value = '';
  renderCharacterQuestionnaireEditor();
  characterFormHasChanges = true;
  updatePreview();
  saveDraft();
}

function normalizeCharacterVersions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result = {};
  Object.entries(value).forEach(([id, list]) => {
    if (!id || !Array.isArray(list)) return;
    const versions = list.filter((item) => item && typeof item === 'object' && item.data && typeof item.data === 'object')
      .map((item) => {
        const data = {};
        CHARACTER_SNAPSHOT_FIELDS.forEach((key) => {
          const raw = item.data[key];
          data[key] = Array.isArray(raw)
            ? raw.map((entry) => String(entry).slice(0, 60)).slice(0, 30)
            : String(raw ?? '').slice(0, key === 'bonds' ? 500000 : key === 'snapshots' ? 50000 : 30000);
        });
        return {
          at: typeof item.at === 'string' ? item.at : '',
          label: typeof item.label === 'string' ? item.label.slice(0, 40) : '',
          data,
        };
      }).slice(0, 10);
    if (versions.length) result[id] = versions;
  });
  return result;
}

const characterVersions = normalizeCharacterVersions(readStorage(CHARACTER_VERSIONS_KEY, {}));

const PLACES_STORAGE_KEY = 'FictionTales.places.v1';
const PLACE_DRAFT_KEY = 'FictionTales.place-draft.v1';
const WORLD_ENTRIES_STORAGE_KEY = 'FictionTales.world-entries.v1';
const WORLD_ENTRY_CATEGORIES = {
  faction: 'Faction or organization',
  artifact: 'Item or artifact',
  system: 'Magic or technology system',
  species: 'Species',
  language: 'Language',
  religion: 'Religion or belief system',
  glossary: 'Glossary term',
  other: 'Other',
};
const PLACE_KINDS = {
  region: 'Region or realm', city: 'City or town', building: 'Building',
  landmark: 'Landmark', wild: 'Wilderness', other: 'Other',
};
const CUSTOM_SUGGESTIONS = ['Weapons', 'Home town', 'Hobbies', 'Favorites', 'Quotes', 'Theme song'];

function normalizePlace(record) {
  if (!record || typeof record !== 'object') return null;
  const text = (value, limit) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');
  const name = text(record.name, 80);
  if (!name) return null;
  const image = text(record.image, MAX_IMAGE_DATA_URL_LENGTH);
  return {
    id: text(record.id, 100) || createId(),
    name,
    kind: PLACE_KINDS[record.kind] ? record.kind : 'other',
    partOf: text(record.partOf, 80),
    summary: text(record.summary, 240),
    description: text(record.description, 8000),
    lore: text(record.lore, 30000),
    atmosphere: text(record.atmosphere, 400),
    notes: text(record.notes, 4000),
    tags: parseStoryList(record.tags, 12, 24),
    characterIds: parseStoryList(record.characterIds, 60, 100),
    image: image.length <= MAX_IMAGE_DATA_URL_LENGTH && validImageSource(image) ? image : '',
    updatedAt: text(record.updatedAt, 40),
  };
}

const places = (Array.isArray(readStorage(PLACES_STORAGE_KEY, [])) ? readStorage(PLACES_STORAGE_KEY, []) : [])
  .map(normalizePlace).filter(Boolean);
function normalizeBookSeries(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 500).filter((series) => series && typeof series === 'object')
    .map((series) => {
      const name = typeof series.name === 'string' ? series.name.trim().slice(0, 100) : '';
      if (!name) return null;
      const events = Array.isArray(series.events) ? series.events.slice(0, 500)
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          id: typeof item.id === 'string' && item.id ? item.id.slice(0, 100) : createId(),
          title: typeof item.title === 'string' ? item.title.trim().slice(0, 120) : '',
          bookId: typeof item.bookId === 'string' ? item.bookId.slice(0, 100) : '',
          chapter: typeof item.chapter === 'string' ? item.chapter.trim().slice(0, 100) : '',
          description: typeof item.description === 'string' ? item.description.trim().slice(0, 500) : '',
        })).filter((item) => item.title) : [];
      return {
        id: typeof series.id === 'string' && series.id ? series.id.slice(0, 100) : createId(),
        name,
        summary: typeof series.summary === 'string' ? series.summary.trim().slice(0, 500) : '',
        characterIds: parseStoryList(series.characterIds, 100, 100),
        placeIds: parseStoryList(series.placeIds, 100, 100),
        events,
        updatedAt: typeof series.updatedAt === 'string' ? series.updatedAt.slice(0, 40) : '',
      };
    }).filter(Boolean);
}
let bookSeries = normalizeBookSeries(readStorage(SERIES_STORAGE_KEY, []));
function normalizeWorldEntry(record) {
  if (!record || typeof record !== 'object') return null;
  const text = (value, limit) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');
  const name = text(record.name, 100);
  if (!name) return null;
  return {
    id: text(record.id, 100) || createId(),
    name,
    category: WORLD_ENTRY_CATEGORIES[record.category] ? record.category : 'other',
    summary: text(record.summary, 240),
    description: text(record.description, 8000),
    details: text(record.details, 12000),
    tags: parseStoryList(record.tags, 12, 24),
    updatedAt: text(record.updatedAt, 40),
  };
}
const worldEntries = (Array.isArray(readStorage(WORLD_ENTRIES_STORAGE_KEY, [])) ? readStorage(WORLD_ENTRIES_STORAGE_KEY, []) : [])
  .map(normalizeWorldEntry).filter(Boolean);
const RECENTLY_DELETED_KINDS = new Set([
  'character', 'story', 'place', 'world-entry', 'book-series', 'dialogue-draft',
]);
function normalizeRecentlyDeleted(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 1000).filter((entry) => entry && typeof entry === 'object'
    && RECENTLY_DELETED_KINDS.has(entry.kind) && entry.record && typeof entry.record === 'object')
    .map((entry) => {
      const record = entry.kind === 'character' ? normalizeCharacter(entry.record)
        : entry.kind === 'story' ? normalizeImportedStory(entry.record, entry.record.isDraft === true)
          : entry.kind === 'place' ? normalizePlace(entry.record)
            : entry.kind === 'world-entry' ? normalizeWorldEntry(entry.record)
              : entry.kind === 'book-series' ? normalizeBookSeries([entry.record])[0]
                : Object.values(normalizeDialogueDrafts([entry.record]))[0];
      if (!record) return null;
      return {
        id: typeof entry.id === 'string' && entry.id ? entry.id.slice(0, 100) : createId(),
        kind: entry.kind,
        deletedAt: typeof entry.deletedAt === 'string' ? entry.deletedAt.slice(0, 40) : '',
        record,
        related: entry.related && typeof entry.related === 'object' && !Array.isArray(entry.related) ? entry.related : {},
      };
    }).filter(Boolean);
}
let recentlyDeleted = normalizeRecentlyDeleted(readStorage(RECENTLY_DELETED_KEY, []));
window.FictionTalesData = {
  get characters() { return characters; },
  get savedStories() { return savedStories; },
  get allStories() { return [...savedStories, ...Object.values(storyDrafts).filter((draft) => !savedStories.some((story) => story.id === draft.id))]; },
  get places() { return places; },
  get bookSeries() { return bookSeries; },
  get worldEntries() { return worldEntries; },
  get recentlyDeleted() { return recentlyDeleted; },
  parseBonds,
  parseCharacterSnapshots,
  recordCharacterRelationshipEvent,
  parseTimeline,
  writeStorage,
  showToast,
  scheduleFolderBackup,
};
const storedPlaceDrafts = readStorage(PLACE_DRAFT_KEY, {});
const placeDrafts = {};
const storedPlaceDraftRecords = Array.isArray(storedPlaceDrafts) ? storedPlaceDrafts
  : storedPlaceDrafts && typeof storedPlaceDrafts === 'object' && typeof storedPlaceDrafts.id === 'string'
    ? [storedPlaceDrafts] : Object.values(storedPlaceDrafts || {});
storedPlaceDraftRecords.forEach((draft) => {
  if (!draft || typeof draft !== 'object') return;
  const normalized = normalizePlace({ ...draft, name: draft.name || 'Untitled place' });
  if (normalized) placeDrafts[normalized.id] = { ...normalized, name: typeof draft.name === 'string' ? draft.name : '' };
});
let activePlaceId = '';
let placeHasChanges = false;
let placeDraftTimer = 0;
let placeDraftPending = false;
let placeReturnFocus = null;
let placeCloseTimer = null;
let activeWorldEntryId = '';
let worldEntryHasChanges = false;
let worldEntryReturnFocus = null;
let activeStoryId = '';
let storyEditorMode = 'writing';
let storyEditingMode = 'prose';
let storyToResumeAfterCharacterCreate = '';
let activeStoryChapterIndex = -1;
let activeStorySceneId = '';
let activeStoryContentBlockId = '';
let cinemaSceneOrganization = normalizeCinemaSceneOrganization({});
let editingSeriesEvents = [];
let storyReturnFocus = null;
let previewStoryId = '';
let previewFromEditor = false;
let storyReaderFontSize = 19;
if (!Array.isArray(storedStories)) {
  const migratedStories = migrateLegacyLore(readStorage('FictionTales.lore.v1', null));
  if (migratedStories.length) {
    savedStories = migratedStories;
    writeStorage(STORIES_STORAGE_KEY, savedStories);
  }
}

const modalDialogs = [
  characterDialog,
  aboutDialog,
  changelogDialog,
  document.querySelector('#place-dialog'),
  document.querySelector('#world-entry-dialog'),
  document.querySelector('#entity-preview-dialog'),
  compareDialog,
  deleteDialog,
  projectDeleteDialog,
  imageCropDialog,
  document.querySelector('#story-dialog'),
  document.querySelector('#cinema-reader-dialog'),
];
let lockedScrollY = null;
let bodyScrollStyles = null;

function syncModalScrollLock() {
  const isModalOpen = modalDialogs.some((dialog) => dialog.open);
  if (isModalOpen && lockedScrollY === null) {
    lockedScrollY = window.scrollY;
    bodyScrollStyles = {
      position: document.body.style.position,
      top: document.body.style.top,
      left: document.body.style.left,
      right: document.body.style.right,
      width: document.body.style.width,
    };
    document.body.style.position = 'fixed';
    document.body.style.top = `-${lockedScrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
  }
  document.documentElement.classList.toggle('modal-open', isModalOpen);
  document.body.classList.toggle('modal-open', isModalOpen);
  syncToastLayer();
  if (!isModalOpen && lockedScrollY !== null) {
    const scrollY = lockedScrollY;
    const scrollBehavior = document.documentElement.style.scrollBehavior;
    Object.entries(bodyScrollStyles).forEach(([property, value]) => {
      document.body.style[property] = value;
    });
    lockedScrollY = null;
    bodyScrollStyles = null;
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, scrollY);
    document.documentElement.style.scrollBehavior = scrollBehavior;
  }
}

window.FictionTaleSyncModalScrollLock = syncModalScrollLock;

function hasWorkInProgress() {
  const characterDraft = readStorage(DRAFT_KEY, null);
  const hasCharacterDraft = characterDraft && typeof characterDraft === 'object'
    && Object.values(characterDraft).some((value) => (typeof value === 'string' && value.trim()) || (Array.isArray(value) && value.length));
  const storyDialog = document.querySelector('#story-dialog');
  const hasOpenStoryDraft = storyDialog.open && activeStoryId && storyDrafts[activeStoryId]
    && (storyDrafts[activeStoryId].title || storyDrafts[activeStoryId].text.trim() || storyDrafts[activeStoryId].image);
  const worldEntryDialog = document.querySelector('#world-entry-dialog');
  const hasOpenWorldEntryChanges = worldEntryDialog.open && worldEntryHasChanges;
  return Boolean(hasCharacterDraft || characterFormHasChanges || hasOpenStoryDraft || hasOpenWorldEntryChanges);
}

window.addEventListener('pagehide', () => {
  flushPendingDrafts();
  flushPlaceDraft();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushPendingDrafts();
    flushPlaceDraft();
  }
});

window.addEventListener('beforeunload', (event) => {
  flushPendingDrafts();
  flushPlaceDraft();
  if (projectNavigationPending) return;
  if (!hasWorkInProgress()) return;
  event.preventDefault();
  event.returnValue = 'You have work in progress. Reloading may discard your latest changes.';
});

modalDialogs.forEach((dialog) => dialog.addEventListener('close', syncModalScrollLock));

function normalizeImageCrop(value) {
  const parts = typeof value === 'string' ? value.split(',') : [];
  const zoom = typeof value === 'object' && value ? Number(value.zoom) : Number(parts[0]);
  const x = typeof value === 'object' && value ? Number(value.x) : Number(parts[1]);
  const y = typeof value === 'object' && value ? Number(value.y) : Number(parts[2]);
  const safeZoom = Number.isFinite(zoom) ? Math.min(3, Math.max(1, zoom)) : 1;
  const maxPan = (safeZoom - 1) * 50;
  return {
    zoom: safeZoom,
    x: Number.isFinite(x) ? Math.min(maxPan, Math.max(-maxPan, x)) : 0,
    y: Number.isFinite(y) ? Math.min(maxPan, Math.max(-maxPan, y)) : 0,
  };
}

function serializeImageCrop(crop) {
  return [crop.zoom, crop.x, crop.y].map((value) => Number(value.toFixed(2))).join(',');
}

function applyImageCrop(image, cropValue) {
  const crop = normalizeImageCrop(cropValue);
  image.style.setProperty('--image-zoom', crop.zoom);
  image.style.setProperty('--image-x', `${crop.x}%`);
  image.style.setProperty('--image-y', `${crop.y}%`);
}

function readStorage(key, fallback) {
  try {
    const value = window.FictionTaleStorage.read(key, undefined)
      ?? (key.startsWith(STORAGE_PREFIX)
        ? window.FictionTaleStorage.read(`${LEGACY_STORAGE_PREFIX}${key.slice(STORAGE_PREFIX.length)}`, undefined)
        : undefined);
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function parseTimeline(value) {
  let source = value;
  if (typeof source === 'string') {
    try {
      const parsed = JSON.parse(source);
      if (Array.isArray(parsed)) source = parsed;
    } catch {
      // Older characters store timeline events as one "when|text" line per moment.
    }
  }
  const normalizeEvent = (event) => {
    if (typeof event === 'string') {
      const index = event.indexOf('|');
      return {
        when: (index < 0 ? '' : event.slice(0, index)).trim().slice(0, 24),
        text: (index < 0 ? event : event.slice(index + 1)).trim().slice(0, 200),
        knowledge: '',
      };
    }
    if (!event || typeof event !== 'object') return null;
    return {
      when: String(event.when ?? '').trim().slice(0, 24),
      text: String(event.text ?? '').trim().slice(0, 200),
      knowledge: String(event.knowledge ?? '').trim().slice(0, 400),
    };
  };
  const entries = Array.isArray(source) ? source : String(source || '').split(/\r?\n/);
  return entries.map(normalizeEvent).filter((event) => event?.text).slice(0, 40);
}

function serializeTimeline(list) {
  const events = list.map((event) => ({
    when: String(event.when || '').replace(/[\r\n|]+/g, ' ').trim().slice(0, 24),
    text: String(event.text || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200),
    knowledge: String(event.knowledge || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 400),
  })).filter((event) => event.text).slice(0, 40);
  return events.length ? JSON.stringify(events) : '';
}

function parseCharacterSnapshots(value) {
  let list = value;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list || '[]');
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 40).filter((snapshot) => snapshot && typeof snapshot === 'object').map((snapshot) => ({
    when: String(snapshot.when ?? '').trim().slice(0, 60),
    appearance: String(snapshot.appearance ?? '').trim().slice(0, 300),
    knowledge: String(snapshot.knowledge ?? '').trim().slice(0, 400),
    trust: String(snapshot.trust ?? '').trim().slice(0, 300),
    location: String(snapshot.location ?? '').trim().slice(0, 120),
    age: String(snapshot.age ?? '').trim().slice(0, 24),
    availability: ['present', 'absent', 'dead'].includes(snapshot.availability) ? snapshot.availability : '',
  })).filter((snapshot) => snapshot.when || snapshot.appearance || snapshot.knowledge || snapshot.trust || snapshot.location || snapshot.age || snapshot.availability);
}

function serializeCharacterSnapshots(list) {
  const snapshots = parseCharacterSnapshots(list);
  return snapshots.length ? JSON.stringify(snapshots) : '';
}

function setCharacterSnapshots(list, focusIndex = -1) {
  document.querySelector('#snapshots').value = serializeCharacterSnapshots(list);
  characterFormHasChanges = true;
  renderCharacterSnapshotsEditor(focusIndex);
  updatePreview();
  saveDraft();
}

function renderCharacterSnapshotsEditor(focusIndex = -1) {
  const snapshots = parseCharacterSnapshots(document.querySelector('#snapshots').value);
  const list = document.querySelector('#snapshot-list');
  list.replaceChildren();
  snapshots.forEach((snapshot, index) => {
    const row = document.createElement('li');
    const summary = document.createElement('span');
    summary.textContent = [
      snapshot.when,
      snapshot.appearance && `Appearance: ${snapshot.appearance}`,
      snapshot.knowledge && `Knows: ${snapshot.knowledge}`,
      snapshot.trust && `Trusts: ${snapshot.trust}`,
      snapshot.location && `At: ${snapshot.location}`,
      snapshot.age && `Age: ${snapshot.age}`,
      snapshot.availability && `Availability: ${snapshot.availability}`,
    ].filter(Boolean).join(' · ');
    summary.title = summary.textContent;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove snapshot ${snapshot.when || index + 1}`);
    remove.addEventListener('click', () => setCharacterSnapshots(snapshots.filter((_, position) => position !== index)));
    row.append(summary, remove);
    list.append(row);
  });
  if (focusIndex >= 0) document.querySelector('#snapshot-when').focus();
}

function setTimeline(list) {
  document.querySelector('#timeline').value = serializeTimeline(list);
  characterFormHasChanges = true;
  renderTimelineEditor();
  updatePreview();
  saveDraft();
}

function renderTimelineEditor() {
  const events = parseTimeline(document.querySelector('#timeline').value);
  const list = document.querySelector('#timeline-list');
  list.replaceChildren();
  events.forEach((event, index) => {
    const row = document.createElement('li');
    const when = document.createElement('strong');
    when.textContent = event.when || '—';
    const text = document.createElement('span');
    text.textContent = event.text;
    text.title = event.text;
    const knowledge = document.createElement('span');
    knowledge.className = 'timeline-event-knowledge';
    if (event.knowledge) knowledge.textContent = `Knows: ${event.knowledge}`;
    const makeButton = (label, aria, handler, disabled = false) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.disabled = disabled;
      button.setAttribute('aria-label', aria);
      button.addEventListener('click', handler);
      return button;
    };
    const move = (direction) => {
      const next = [...events];
      [next[index], next[index + direction]] = [next[index + direction], next[index]];
      setTimeline(next);
    };
    row.append(
      when, text,
      ...(event.knowledge ? [knowledge] : []),
      makeButton('↑', `Move “${event.text}” earlier`, () => move(-1), index === 0),
      makeButton('↓', `Move “${event.text}” later`, () => move(1), index === events.length - 1),
      makeButton('×', `Remove “${event.text}”`, () => setTimeline(events.filter((_, position) => position !== index))),
    );
    list.append(row);
  });
}

function addTimelineEvent() {
  const whenInput = document.querySelector('#timeline-when');
  const textInput = document.querySelector('#timeline-text');
  const knowledgeInput = document.querySelector('#timeline-knowledge');
  if (!textInput.value.trim()) {
    showToast('Describe what happened first.');
    textInput.focus();
    return;
  }
  const events = parseTimeline(document.querySelector('#timeline').value);
  if (events.length >= 40) {
    showToast('A timeline can hold up to 40 moments.');
    return;
  }
  events.push({ when: whenInput.value.trim(), text: textInput.value.trim(), knowledge: knowledgeInput.value.trim() });
  whenInput.value = '';
  textInput.value = '';
  knowledgeInput.value = '';
  setTimeline(events);
  whenInput.focus();
}

function renderProfileTimeline(profile) {
  const list = document.querySelector('#profile-timeline');
  list.replaceChildren();
  const events = parseTimeline(profile.timeline);
  if (!events.length) {
    setProfileSectionVisible(list, false);
    return;
  }
  setProfileSectionVisible(list, true);
  events.forEach((event) => {
    const item = document.createElement('li');
    const when = document.createElement('span');
    when.className = 'profile-timeline-when';
    when.textContent = event.when || '·';
    const text = document.createElement('p');
    text.textContent = event.text;
    item.append(when, text);
    if (event.knowledge) {
      const knowledge = document.createElement('p');
      knowledge.className = 'profile-timeline-knowledge';
      knowledge.textContent = `Knows: ${event.knowledge}`;
      item.append(knowledge);
    }
    list.append(item);
  });
}

function renderProfileArc(profile) {
  const container = document.querySelector('#profile-arc');
  container.replaceChildren();
  const list = document.createElement('dl');
  list.className = 'profile-depth';
  [
    ['Starting belief', profile.arcStart],
    ['Turning point', profile.arcTurningPoint],
    ['Learned truth', profile.arcEnd],
  ].filter(([, value]) => value).forEach(([label, value]) => {
    const item = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    item.append(term, detail);
    list.append(item);
  });
  if (list.childElementCount) {
    container.append(list);
  }
  setProfileSectionVisible(container, Boolean(list.childElementCount));
}

function renderProfileSnapshots(profile) {
  const list = document.querySelector('#profile-snapshots');
  list.replaceChildren();
  const snapshots = parseCharacterSnapshots(profile.snapshots);
  if (!snapshots.length) {
    setProfileSectionVisible(list, false);
    return;
  }
  setProfileSectionVisible(list, true);
  snapshots.forEach((snapshot) => {
    const item = document.createElement('li');
    const when = document.createElement('span');
    when.className = 'profile-timeline-when';
    when.textContent = snapshot.when || 'Snapshot';
    item.append(when);
    [
      ['Appearance', snapshot.appearance],
      ['Knows', snapshot.knowledge],
      ['Trusts', snapshot.trust],
      ['At', snapshot.location],
      ['Age', snapshot.age],
      ['Availability', snapshot.availability],
    ].filter(([, value]) => value).forEach(([label, value]) => {
      const detail = document.createElement('p');
      detail.textContent = `${label}: ${value}`;
      item.append(detail);
    });
    list.append(item);
  });
}

function characterSnapshot(profile) {
  const snapshot = {};
  CHARACTER_SNAPSHOT_FIELDS.forEach((key) => {
    const value = profile[key];
    snapshot[key] = Array.isArray(value) ? [...value] : (value ?? '');
  });
  return snapshot;
}

function recordCharacterVersion(profile, label = '') {
  if (!profile?.id) return;
  const snapshot = characterSnapshot(profile);
  const list = characterVersions[profile.id] || [];
  if (list[0] && JSON.stringify(list[0].data) === JSON.stringify(snapshot)) return;
  const entry = { at: profile.updatedAt || new Date().toISOString(), label, data: snapshot };
  characterVersions[profile.id] = [entry, ...list].slice(0, 10);
  if (!writeStorage(CHARACTER_VERSIONS_KEY, characterVersions)) {
    characterVersions[profile.id] = characterVersions[profile.id].slice(0, 3);
    if (!writeStorage(CHARACTER_VERSIONS_KEY, characterVersions)) {
      characterVersions[profile.id] = list;
      showToast('Saved, but version history is full. Older snapshots were kept as they were.');
    }
  }
}

function renderCharacterHistory() {
  const versions = (activeId && characterVersions[activeId]) || [];
  const list = document.querySelector('#character-history-list');
  list.replaceChildren();
  document.querySelector('#character-history-count').textContent = versions.length ? `${versions.length} saved` : 'None yet';
  versions.forEach((version, index) => {
    const row = document.createElement('li');
    const info = document.createElement('span');
    info.className = 'story-history-info';
    const when = document.createElement('strong');
    when.textContent = version.at
      ? new Date(version.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      : 'Earlier version';
    const detail = document.createElement('span');
    detail.textContent = [version.data.name, version.label || (index === 0 ? 'Latest save' : '')].filter(Boolean).join(' · ');
    info.append(when, detail);
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'button button-quiet story-history-restore';
    restore.textContent = 'Restore';
    restore.addEventListener('click', () => restoreCharacterVersion(index));
    row.append(info, restore);
    list.append(row);
  });
}

function restoreCharacterVersion(index) {
  const version = ((activeId && characterVersions[activeId]) || [])[index];
  if (!version) return;
  const current = currentProfile();
  if (JSON.stringify(characterSnapshot(current)) === JSON.stringify(version.data)) {
    showToast('The form already has that version.');
    return;
  }
  recordCharacterVersion({ ...current, id: activeId }, 'Before restore');
  const fieldIds = { arcStart: 'arc-start', arcTurningPoint: 'arc-turning-point', arcEnd: 'arc-end' };
  fieldIds.voiceSamples = 'voice-samples';
  Object.entries(version.data).forEach(([key, value]) => {
    const field = document.getElementById(fieldIds[key] || key);
    if (field) field.value = Array.isArray(value) ? traitsValue(value) : value;
  });
  setCharacterDisclosure(currentProfile());
  characterFormHasChanges = true;
  renderTimelineEditor();
  renderCharacterSnapshotsEditor();
  renderCharacterQuestionnaireEditor();
  renderRelationEditors();
  updatePreview();
  saveDraft();
  showToast('Version restored in the form. Save to keep it. Portraits and images were not changed.');
}

let currentCharacterPrompt = null;
function nextCharacterPrompt() {
  const profile = currentProfile();
  const fields = Object.keys(CHARACTER_PROMPTS);
  const empty = fields.filter((key) => !profile[key]);
  const pool = empty.length ? empty : fields;
  const field = pool[Math.floor(Math.random() * pool.length)];
  const questions = CHARACTER_PROMPTS[field].filter((question) => question !== currentCharacterPrompt?.template);
  const template = questions[Math.floor(Math.random() * questions.length)] || CHARACTER_PROMPTS[field][0];
  currentCharacterPrompt = { field, template, text: template.replaceAll('{name}', profile.name || 'your character') };
  document.querySelector('#prompt-text').textContent = currentCharacterPrompt.text;
  document.querySelector('#prompt-card').classList.remove('hidden');
  document.querySelector('#prompt-spark').textContent = '✦ Another nudge';
}

function useCharacterPrompt() {
  if (!currentCharacterPrompt) return;
  const field = document.getElementById(currentCharacterPrompt.field);
  const section = field.closest('details');
  if (section) section.open = true;
  field.placeholder = currentCharacterPrompt.text;
  field.scrollIntoView({ behavior: getMotionScrollBehavior(), block: 'center' });
  field.focus({ preventScroll: true });
}

function parseCustomSections(value, keepEmpty = false) {
  let list;
  try { list = JSON.parse(value || '[]'); } catch { list = []; }
  if (!Array.isArray(list)) return [];
  const cleaned = list.filter((item) => item && typeof item === 'object').map((item) => ({
    title: String(item.title ?? '').slice(0, 40),
    text: String(item.text ?? '').slice(0, 2000),
  }));
  const result = keepEmpty ? cleaned : cleaned
    .map((item) => ({ title: item.title.trim(), text: item.text.trim() })).filter((item) => item.title || item.text);
  return result.slice(0, 12);
}

function serializeCustomSections(list) {
  return list.length ? JSON.stringify(list) : '';
}

function setCustomSections(list, focusIndex = -1) {
  document.querySelector('#customSections').value = serializeCustomSections(list);
  characterFormHasChanges = true;
  renderCustomEditor(focusIndex);
  updatePreview();
  saveDraft();
}

function renderCustomEditor(focusIndex = -1) {
  const hidden = document.querySelector('#customSections');
  const list = parseCustomSections(hidden.value, true);
  const box = document.querySelector('#custom-list');
  box.replaceChildren();
  document.querySelector('#custom-count').textContent = list.length
    ? `${list.length} section${list.length === 1 ? '' : 's'}` : 'None yet';
  document.querySelector('#custom-add').disabled = list.length >= 12;
  const suggestions = document.querySelector('#custom-suggestions');
  if (!suggestions.querySelector('button')) {
    CUSTOM_SUGGESTIONS.forEach((title) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = title;
      chip.addEventListener('click', () => {
        const current = parseCustomSections(hidden.value, true);
        if (current.length >= 12) { showToast('You can add up to 12 custom sections.'); return; }
        if (current.some((item) => item.title.trim().toLowerCase() === title.toLowerCase())) {
          showToast(`You already have a “${title}” section.`);
          return;
        }
        setCustomSections([...current, { title, text: '' }], current.length);
      });
      suggestions.append(chip);
    });
  }
  const readRows = () => [...box.querySelectorAll('.custom-row')].map((row) => ({
    title: row.querySelector('.custom-title').value.slice(0, 40),
    text: row.querySelector('.custom-text').value.slice(0, 2000),
  }));
  list.forEach((section, index) => {
    const row = document.createElement('div');
    row.className = 'custom-row';
    const head = document.createElement('div');
    head.className = 'custom-row-head';
    const title = document.createElement('input');
    title.className = 'custom-title';
    title.type = 'text';
    title.maxLength = 40;
    title.placeholder = 'Section title, e.g. Weapons';
    title.setAttribute('aria-label', `Title of custom section ${index + 1}`);
    title.value = section.title;
    const makeButton = (label, aria, handler, disabled = false) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.disabled = disabled;
      button.setAttribute('aria-label', aria);
      button.addEventListener('click', handler);
      return button;
    };
    const move = (direction) => {
      const next = readRows();
      [next[index], next[index + direction]] = [next[index + direction], next[index]];
      setCustomSections(next);
    };
    head.append(
      title,
      makeButton('↑', 'Move section up', () => move(-1), index === 0),
      makeButton('↓', 'Move section down', () => move(1), index === list.length - 1),
      makeButton('×', 'Remove section', () => setCustomSections(readRows().filter((_, position) => position !== index))),
    );
    const text = document.createElement('textarea');
    text.className = 'custom-text';
    text.maxLength = 2000;
    text.rows = 3;
    text.placeholder = 'Write anything you like…';
    text.setAttribute('aria-label', `Content of custom section ${index + 1}`);
    text.value = section.text;
    [title, text].forEach((field) => field.addEventListener('input', () => {
      hidden.value = serializeCustomSections(readRows());
    }));
    row.append(head, text);
    box.append(row);
  });
  if (focusIndex >= 0) box.querySelectorAll('.custom-title')[focusIndex]?.focus();
}

function addBlankCustomSection() {
  const current = parseCustomSections(document.querySelector('#customSections').value, true);
  if (current.length >= 12) { showToast('You can add up to 12 custom sections.'); return; }
  setCustomSections([...current, { title: '', text: '' }], current.length);
}

function renderProfileCustom(profile) {
  const box = document.querySelector('#profile-custom-sections');
  box.replaceChildren();
  parseCustomSections(profile.customSections).forEach((section) => {
    const details = document.createElement('details');
    details.className = 'profile-section';
    const summary = document.createElement('summary');
    summary.append(section.title || 'Untitled section');
    const icon = document.createElement('span');
    icon.className = 'profile-section-icon';
    icon.textContent = '⌄';
    summary.append(' ', icon);
    const body = document.createElement('div');
    body.className = 'profile-section-content';
    if (section.text) {
      const paragraph = document.createElement('p');
      paragraph.className = 'profile-custom-text';
      paragraph.textContent = section.text;
      body.append(paragraph);
    }
    details.append(summary, body);
    box.append(details);
  });
}

function renderProfilePlaces(profile) {
  const box = document.querySelector('#profile-places');
  box.replaceChildren();
  const linked = places.filter((place) => place.characterIds.includes(profile.id));
  if (!linked.length) {
    setProfileSectionVisible(box, false);
    return;
  }
  setProfileSectionVisible(box, true);
  linked.forEach((place) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'profile-story-link';
    const name = document.createElement('strong');
    name.textContent = place.name;
    const detail = document.createElement('span');
    detail.textContent = PLACE_KINDS[place.kind] || 'Place';
    button.append(name, detail);
    button.addEventListener('click', () => {
      requestProfileClose(() => openPlaceEditor(place.id, document.querySelector('#new-place')));
    });
    box.append(button);
  });
}

/* ---------- Places ---------- */
function placeCharacterNames(place) {
  return (place.characterIds || [])
    .map((id) => characters.find((character) => character.id === id)?.name).filter(Boolean);
}

function placeLinkedStories(place) {
  return savedStories.filter((story) => (story.placeIds || []).includes(place.id));
}

let entityPreview = null;
let entityPreviewReturnFocus = null;

function openEntityPreview(kind, record, returnFocus = document.activeElement, fromEditor = false) {
  if (!record) return;
  const isPlace = kind === 'place';
  entityPreview = { kind, id: record.id, fromEditor };
  entityPreviewReturnFocus = returnFocus;
  const setText = (selector, text) => { document.querySelector(selector).textContent = text; };
  setText('#entity-preview-label', isPlace ? 'PLACE PREVIEW' : 'WORLD ENTRY PREVIEW');
  setText('#entity-preview-kind', (isPlace ? PLACE_KINDS[record.kind] : WORLD_ENTRY_CATEGORIES[record.category]) || '');
  setText('#entity-preview-title', record.name);
  const summary = document.querySelector('#entity-preview-summary');
  summary.textContent = record.summary || '';
  summary.classList.toggle('hidden', !record.summary);
  const cover = document.querySelector('#entity-preview-cover');
  cover.classList.add('hidden');
  if (isPlace && record.image && validImageSource(record.image)) {
    cover.classList.remove('hidden');
    setImageSource(cover, record.image, () => cover.classList.add('hidden'));
  }
  const facts = [];
  if (isPlace) {
    if (record.partOf) facts.push(['Part of', record.partOf]);
  }
  document.querySelector('#entity-preview-meta').replaceChildren(...facts.map(([label, value]) => {
    const row = document.createElement('p');
    row.className = 'entity-preview-fact';
    const name = document.createElement('span');
    name.className = 'entity-preview-fact-label';
    name.textContent = label;
    row.append(name, ` ${value}`);
    return row;
  }));
  const related = document.querySelector('#entity-preview-related');
  related.replaceChildren();
  if (isPlace) {
    const groups = [
      ['Characters at this place', (record.characterIds || [])
        .map((id) => characters.find((character) => character.id === id))
        .filter(Boolean)
        .map((character) => ({ id: character.id, name: character.name, kind: 'character' }))],
      ['Stories featuring this place', placeLinkedStories(record)
        .map((story) => ({ id: story.id, name: story.title || 'Untitled story', kind: 'story' }))],
    ];
    groups.forEach(([headingText, items]) => {
      if (!items.length) return;
      const section = document.createElement('section');
      section.className = 'entity-preview-related-section';
      const heading = document.createElement('h2');
      heading.textContent = headingText;
      const list = document.createElement('ul');
      items.forEach((item) => {
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.className = 'entity-preview-related-link';
        button.type = 'button';
        button.dataset.relatedKind = item.kind;
        button.dataset.relatedId = item.id;
        button.textContent = item.name;
        row.append(button);
        list.append(row);
      });
      section.append(heading, list);
      related.append(section);
    });
  }
  related.classList.toggle('hidden', !related.children.length);
  const sections = isPlace
    ? [['Description', record.description], ['Lore & story', record.lore], ['Atmosphere', record.atmosphere], ['Notes', record.notes]]
    : [['Description', record.description], ['Details', record.details]];
  const body = document.querySelector('#entity-preview-body');
  body.replaceChildren(...sections.filter(([, text]) => text).map(([heading, text]) => {
    const section = document.createElement('section');
    section.className = 'entity-preview-section';
    const title = document.createElement('h2');
    title.textContent = heading;
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    section.append(title, paragraph);
    return section;
  }));
  if (!body.children.length) {
    const empty = document.createElement('p');
    empty.className = 'entity-preview-empty';
    empty.textContent = 'Nothing written yet. Edit this entry to add a description.';
    body.append(empty);
  }
  const tags = document.querySelector('#entity-preview-tags');
  tags.replaceChildren(...(record.tags || []).map((tag) => {
    const chip = document.createElement('span');
    chip.className = 'story-chip';
    chip.textContent = `#${tag}`;
    return chip;
  }));
  tags.classList.toggle('hidden', !(record.tags || []).length);
  setText('#entity-preview-edit', fromEditor ? 'Back to editing' : (isPlace ? 'Edit this place' : 'Edit this entry'));
  const dialog = document.querySelector('#entity-preview-dialog');
  if (!dialog.open) dialog.showModal();
  syncModalScrollLock();
  dialog.querySelector('.profile-scroll').scrollTop = 0;
  document.querySelector('#entity-preview-edit').focus();
}

function closeEntityPreview() {
  const dialog = document.querySelector('#entity-preview-dialog');
  if (dialog.open) dialog.close();
}

function renderNavigationContentCounts() {
  const storyCount = new Set([...savedStories, ...Object.values(storyDrafts)]
    .map((story) => story.id)
    .filter(Boolean)).size;
  const dialogueCount = Object.keys(dialogueDrafts).length;
  const seriesCount = bookSeries.length;
  const placeCount = places.length;
  const worldEntryCount = worldEntries.length;
  const counts = {
    'writing-sidebar-count': storyCount + dialogueCount + seriesCount,
    'story-sidebar-count': storyCount,
    'dialogue-sidebar-count': dialogueCount,
    'series-sidebar-count': seriesCount,
    'sidebar-count': characters.length,
    'cast-sidebar-count': characters.length,
    'cast-groups-sidebar-count': castGroups.length,
    'worldbuilding-sidebar-count': placeCount + worldEntryCount,
    'place-sidebar-count': placeCount,
    'world-entry-sidebar-count': worldEntryCount,
  };
  Object.entries(counts).forEach(([id, count]) => {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = String(count);
      element.classList.toggle('hidden', count === 0);
    }
  });
}

function renderPlaces() {
  const library = document.querySelector('#place-library');
  library.replaceChildren();
  const query = document.querySelector('#place-search').value.trim().toLowerCase();
  const kindFilter = document.querySelector('#place-filter-kind').value;
  const sortMode = document.querySelector('#place-sort').value;
  const items = places.filter((place) => {
    if (kindFilter && place.kind !== kindFilter) return false;
    if (!query) return true;
    return [place.name, place.summary, place.description, place.lore, place.partOf, PLACE_KINDS[place.kind],
      ...place.tags, ...placeCharacterNames(place), ...placeLinkedStories(place).map((story) => story.title || 'Untitled story')]
      .join(' ').toLowerCase().includes(query);
  });
  items.sort((a, b) => {
    if (sortMode === 'name') return a.name.localeCompare(b.name);
    const order = (a.updatedAt || '').localeCompare(b.updatedAt || '');
    return sortMode === 'oldest' ? order : -order;
  });
  items.forEach((place) => {
    const item = document.createElement('div');
    item.className = 'story-card-item place-card-item';
    item.setAttribute('role', 'listitem');
    const card = document.createElement('button');
    card.className = 'story-card place-card';
    card.type = 'button';
    card.setAttribute('aria-label', `Edit place: ${place.name}`);
    const header = document.createElement('span');
    header.className = 'story-card-header';
    const label = document.createElement('span');
    label.className = 'story-card-label';
    label.textContent = (PLACE_KINDS[place.kind] || 'Place').toUpperCase();
    const date = document.createElement('span');
    date.className = 'story-card-date';
    date.textContent = place.updatedAt
      ? new Date(place.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    header.append(label, date);
    const title = document.createElement('strong');
    title.textContent = place.name;
    const excerpt = document.createElement('span');
    excerpt.className = 'story-card-excerpt';
    excerpt.textContent = place.summary || place.description || place.lore || 'No description yet. Open this place to add one.';
    if (place.image && validImageSource(place.image)) {
      const cover = document.createElement('img');
      cover.className = 'story-card-cover';
      cover.alt = '';
      cover.loading = 'lazy';
      cover.decoding = 'async';
      setImageSource(cover, place.image, () => cover.classList.add('hidden'));
      card.append(cover);
    }
    card.append(header, title, excerpt);
    if (place.partOf) {
      const part = document.createElement('span');
      part.className = 'place-card-part';
      part.textContent = `◈ Part of ${place.partOf}`;
      card.append(part);
    }
    if (place.tags.length) {
      const chips = document.createElement('span');
      chips.className = 'story-card-chips';
      place.tags.slice(0, 3).forEach((tag) => {
        const chip = document.createElement('span');
        chip.className = 'story-chip';
        chip.textContent = `#${tag}`;
        chips.append(chip);
      });
      card.append(chips);
    }
    const names = placeCharacterNames(place);
    if (names.length) {
      const cast = document.createElement('span');
      cast.className = 'story-card-cast';
      cast.textContent = `✦ ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`;
      card.append(cast);
    }
    const linkedStories = placeLinkedStories(place);
    if (linkedStories.length) {
      const storyLinks = document.createElement('span');
      storyLinks.className = 'story-card-cast';
      storyLinks.textContent = `✎ ${linkedStories.slice(0, 2).map((story) => story.title || 'Untitled story').join(', ')}${linkedStories.length > 2 ? ` +${linkedStories.length - 2}` : ''}`;
      card.append(storyLinks);
    }
    card.addEventListener('click', () => openPlaceEditor(place.id, card));
    const actions = document.createElement('div');
    actions.className = 'story-card-actions';
    const openPlace = document.createElement('a');
    openPlace.className = 'story-card-action';
    openPlace.href = '#place-dialog';
    openPlace.textContent = 'Open place →';
    openPlace.addEventListener('click', (event) => {
      event.preventDefault();
      openPlaceEditor(place.id, openPlace);
    });
    const preview = document.createElement('a');
    preview.className = 'story-card-action';
    preview.href = '#entity-preview-dialog';
    preview.textContent = 'Full preview ↗';
    preview.setAttribute('aria-label', `Open full preview: ${place.name}`);
    preview.addEventListener('click', (event) => {
      event.preventDefault();
      openEntityPreview('place', place, preview);
    });
    const remove = document.createElement('button');
    remove.className = 'story-card-action place-delete-action';
    remove.type = 'button';
    remove.textContent = 'Delete';
    remove.setAttribute('aria-label', `Delete place: ${place.name}`);
    remove.addEventListener('click', () => requestDeleteItem(place.id, 'place', place, remove));
    actions.append(openPlace, preview, remove);
    item.append(card, actions);
    library.append(item);
  });
  library.classList.remove('is-horizontal');
  library.classList.toggle('hidden', items.length === 0);
  document.querySelector('#place-result-count').textContent = places.length
    ? `${items.length} of ${places.length} ${places.length === 1 ? 'place' : 'places'}`
    : '';
  const filtersActive = Boolean(query || kindFilter || sortMode !== 'newest');
  document.querySelector('#place-filter-reset').classList.toggle('hidden', !filtersActive);
  renderNavigationContentCounts();
  document.querySelector('#place-count').textContent = `(${places.length})`;
  document.querySelector('#place-empty').classList.toggle('hidden', places.length > 0);
  document.querySelector('#place-filter-bar').classList.toggle('hidden', places.length === 0);
  document.querySelector('#place-no-results').classList.toggle('hidden', !(places.length > 0 && items.length === 0));
  if (document.querySelector('#settings-dialog')?.open) renderBackupInformation();
}

function renderWorldEntries() {
  const library = document.querySelector('#world-entry-library');
  library.replaceChildren();
  const query = document.querySelector('#world-entry-search').value.trim().toLowerCase();
  const category = document.querySelector('#world-entry-filter-category').value;
  const sortMode = document.querySelector('#world-entry-sort').value;
  const items = worldEntries.filter((entry) => {
    if (category && entry.category !== category) return false;
    return !query || [entry.name, entry.summary, entry.description, entry.details, WORLD_ENTRY_CATEGORIES[entry.category], ...entry.tags]
      .join(' ').toLowerCase().includes(query);
  });
  items.sort((a, b) => sortMode === 'name'
    ? a.name.localeCompare(b.name)
    : sortMode === 'category'
      ? WORLD_ENTRY_CATEGORIES[a.category].localeCompare(WORLD_ENTRY_CATEGORIES[b.category]) || a.name.localeCompare(b.name)
      : (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  items.forEach((entry) => {
    const item = document.createElement('div');
    item.className = 'story-card-item world-entry-card-item';
    item.setAttribute('role', 'listitem');
    const card = document.createElement('button');
    card.className = 'story-card world-entry-card';
    card.type = 'button';
    card.setAttribute('aria-label', `View world entry details: ${entry.name}`);
    const header = document.createElement('span');
    header.className = 'story-card-header';
    const label = document.createElement('span');
    label.className = 'story-card-label';
    label.textContent = WORLD_ENTRY_CATEGORIES[entry.category].toUpperCase();
    header.append(label);
    const title = document.createElement('strong');
    title.textContent = entry.name;
    const excerpt = document.createElement('span');
    excerpt.className = 'story-card-excerpt';
    excerpt.textContent = entry.summary || entry.description || entry.details || 'No summary yet. Open the details to add one.';
    card.append(header, title, excerpt);
    if (entry.tags.length) {
      const chips = document.createElement('span');
      chips.className = 'story-card-chips';
      entry.tags.slice(0, 3).forEach((tag) => {
        const chip = document.createElement('span');
        chip.className = 'story-chip';
        chip.textContent = `#${tag}`;
        chips.append(chip);
      });
      card.append(chips);
    }
    card.addEventListener('click', () => openEntityPreview('world', entry, card));
    const actions = document.createElement('div');
    actions.className = 'story-card-actions';
    const openEntry = document.createElement('a');
    openEntry.className = 'story-card-action';
    openEntry.href = '#world-entry-dialog';
    openEntry.textContent = 'Edit entry →';
    openEntry.addEventListener('click', (event) => {
      event.preventDefault();
      openWorldEntryEditor(entry.id, openEntry);
    });
    const remove = document.createElement('button');
    remove.className = 'story-card-action world-entry-delete-action';
    remove.type = 'button';
    remove.textContent = 'Delete';
    remove.setAttribute('aria-label', `Delete world entry: ${entry.name}`);
    remove.addEventListener('click', () => {
      requestDeleteItem(entry.id, 'world-entry', entry, remove);
    });
    actions.append(openEntry, remove);
    item.append(card, actions);
    library.append(item);
  });
  library.classList.remove('is-horizontal');
  library.classList.toggle('hidden', items.length === 0);
  document.querySelector('#world-entry-result-count').textContent = worldEntries.length
    ? `${items.length} of ${worldEntries.length} ${worldEntries.length === 1 ? 'entry' : 'entries'}`
    : '';
  const filtersActive = Boolean(query || category || sortMode !== 'newest');
  document.querySelector('#world-entry-filter-reset').classList.toggle('hidden', !filtersActive);
  renderNavigationContentCounts();
  document.querySelector('#world-entry-count').textContent = `(${worldEntries.length})`;
  document.querySelector('#world-entry-empty').classList.toggle('hidden', worldEntries.length > 0);
  document.querySelector('#world-entry-filter-bar').classList.toggle('hidden', worldEntries.length === 0);
  document.querySelector('#world-entry-no-results').classList.toggle('hidden', !(worldEntries.length > 0 && items.length === 0));
  if (document.querySelector('#settings-dialog')?.open) renderBackupInformation();
}

function openWorldEntryEditor(id = '', returnFocus = document.activeElement) {
  const entry = worldEntries.find((item) => item.id === id);
  activeWorldEntryId = entry?.id || '';
  worldEntryHasChanges = false;
  worldEntryReturnFocus = returnFocus;
  document.querySelector('#world-entry-title').innerHTML = entry
    ? 'Edit your <em>world entry.</em>' : 'A new <em>world entry.</em>';
  document.querySelector('#world-entry-name').value = entry?.name || '';
  document.querySelector('#world-entry-breadcrumb-current').textContent = entry?.name || 'New entry';
  document.querySelector('#world-entry-category').value = entry?.category || 'faction';
  document.querySelector('#world-entry-summary').value = entry?.summary || '';
  document.querySelector('#world-entry-description').value = entry?.description || '';
  document.querySelector('#world-entry-details').value = entry?.details || '';
  document.querySelector('#world-entry-tags').value = (entry?.tags || []).join(', ');
  document.querySelector('#world-entry-depth-details').open = Boolean(entry?.details);
  document.querySelector('#world-entry-advanced-details').open = Boolean(entry?.tags?.length);
  document.querySelector('#world-entry-delete').classList.toggle('hidden', !entry);
  const dialog = document.querySelector('#world-entry-dialog');
  if (!dialog.open) dialog.showModal();
  syncModalScrollLock();
  dialog.querySelector('.profile-scroll').scrollTop = 0;
  document.querySelector('#world-entry-name').focus();
}

function closeWorldEntryEditor() {
  const dialog = document.querySelector('#world-entry-dialog');
  if (dialog.open) dialog.close();
}

function requestWorldEntryClose() {
  const dialog = document.querySelector('#world-entry-dialog');
  if (!dialog.open) return;
  if (!worldEntryHasChanges) {
    closeWorldEntryEditor();
    return;
  }
  pendingDeleteId = 'world-entry-editor';
  pendingDeleteKind = 'discard-world-entry';
  pendingDeleteFocus = null;
  document.querySelector('#delete-dialog-title').textContent = 'Close without saving?';
  document.querySelector('#delete-dialog-message').textContent =
    'Your world-entry changes are not saved. Discarding closes the editor without changing the last saved entry.';
  document.querySelector('#cancel-delete').textContent = 'Keep editing';
  document.querySelector('#confirm-delete').textContent = 'Discard changes';
  deleteDialog.showModal();
  syncModalScrollLock();
  document.querySelector('#cancel-delete').focus();
}

function saveWorldEntry(event) {
  event.preventDefault();
  const record = normalizeWorldEntry({
    id: activeWorldEntryId || createId(),
    name: document.querySelector('#world-entry-name').value,
    category: document.querySelector('#world-entry-category').value,
    summary: document.querySelector('#world-entry-summary').value,
    description: document.querySelector('#world-entry-description').value,
    details: document.querySelector('#world-entry-details').value,
    tags: document.querySelector('#world-entry-tags').value,
    updatedAt: new Date().toISOString(),
  });
  if (!record) {
    showToast('Add a name before saving this world entry.');
    document.querySelector('#world-entry-name').focus();
    return;
  }
  const nextEntries = [...worldEntries];
  const index = nextEntries.findIndex((entry) => entry.id === record.id);
  if (index >= 0) nextEntries[index] = record;
  else nextEntries.unshift(record);
  if (!writeStorage(WORLD_ENTRIES_STORAGE_KEY, nextEntries)) {
    showToast('World entry could not be saved. Your browser storage may be full.');
    return;
  }
  worldEntries.splice(0, worldEntries.length, ...nextEntries);
  worldEntryHasChanges = false;
  scheduleFolderBackup();
  renderWorldEntries();
  closeWorldEntryEditor();
  showToast(index >= 0 ? 'World entry updated.' : 'World entry saved.');
}

function renderPlaceCharacterPicker(selectedIds = []) {
  const picker = document.querySelector('#place-characters');
  picker.replaceChildren();
  if (!characters.length) {
    const hint = document.createElement('p');
    hint.className = 'story-picker-empty';
    hint.textContent = 'No characters yet. Create one in Characters and they will appear here.';
    picker.append(hint);
    return;
  }
  characters.forEach((character) => {
    const chip = document.createElement('label');
    chip.className = 'story-character-chip';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = character.id;
    input.checked = selectedIds.includes(character.id);
    const name = document.createElement('span');
    name.textContent = character.name;
    chip.append(input, name);
    picker.append(chip);
  });
}

function renderStoryPlacePicker(selectedIds = []) {
  const picker = document.querySelector('#story-places');
  picker.replaceChildren();
  if (!places.length) {
    const hint = document.createElement('p');
    hint.className = 'story-picker-empty';
    hint.textContent = 'Create a place here and it will be linked to this story.';
    picker.append(hint);
  } else {
    places.forEach((place) => {
      const chip = document.createElement('label');
      chip.className = 'story-character-chip';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = place.id;
      input.checked = selectedIds.includes(place.id);
      const name = document.createElement('span');
      name.textContent = place.name;
      chip.append(input, name);
      picker.append(chip);
    });
  }
  const create = document.createElement('button');
  create.className = 'button button-outline story-picker-create';
  create.type = 'button';
  create.dataset.storyPlaceCreate = 'true';
  create.textContent = places.length ? '＋ Create and link a place' : '＋ Create a place';
  create.addEventListener('click', () => openPlaceEditor('', create));
  picker.append(create);
}

function syncPlaceImageChip() {
  const field = document.querySelector('#place-image-url');
  syncImageChip(document.querySelector('#place-image-chip'), field.closest('.story-image-control'), field.value.trim(), true);
}

function readPlaceForm() {
  const value = (id) => document.querySelector(id).value;
  return {
    name: value('#place-name'), kind: value('#place-kind'), partOf: value('#place-part-of'),
    summary: value('#place-summary'), description: value('#place-description'),
    lore: value('#place-lore'),
    atmosphere: value('#place-atmosphere'), notes: value('#place-notes'), tags: value('#place-tags'),
    image: value('#place-image-url').trim(),
    characterIds: [...document.querySelectorAll('#place-characters input:checked')].map((input) => input.value),
  };
}

function openPlaceEditor(id = '', returnFocus = document.activeElement) {
  const place = places.find((item) => item.id === id);
  const recoveredDraft = (id && placeDrafts[id]) || (!id ? Object.values(placeDrafts)[0] : null);
  const current = recoveredDraft || place;
  activePlaceId = place?.id || current?.id || createId();
  placeReturnFocus = returnFocus;
  const set = (selector, value) => { document.querySelector(selector).value = value; };
  set('#place-name', current?.name || '');
  set('#place-kind', current?.kind || 'city');
  set('#place-part-of', current?.partOf || '');
  set('#place-summary', current?.summary || '');
  set('#place-description', current?.description || '');
  set('#place-lore', current?.lore || '');
  set('#place-atmosphere', current?.atmosphere || '');
  set('#place-notes', current?.notes || '');
  set('#place-tags', (current?.tags || []).join(', '));
  set('#place-image-url', current?.image || '');
  document.querySelector('#place-depth-details').open = Boolean(current?.lore || current?.atmosphere || current?.notes);
  document.querySelector('#place-advanced-details').open = Boolean(current?.partOf || current?.tags?.length
    || current?.image || current?.characterIds?.length);
  renderPlaceCharacterPicker(current?.characterIds || []);
  syncPlaceImageChip();
  document.querySelector('#place-description-count').textContent = String((current?.description || '').length);
  document.querySelector('#place-lore-count').textContent = `${String(current?.lore || '').trim() ? countWords(current.lore) : 0} words`;
  document.querySelector('#place-delete').classList.toggle('hidden', !place);
  document.querySelector('#place-title').textContent = current?.name || (recoveredDraft ? 'Continue your place.' : 'A new place.');
  document.querySelector('#place-breadcrumb-current').textContent = current?.name || (recoveredDraft ? 'Draft place' : 'New place');
  if (!current?.name) {
    document.querySelector('#place-title').replaceChildren('A new ', Object.assign(document.createElement('em'), { textContent: 'place.' }));
  }
  placeHasChanges = Boolean(recoveredDraft || (current && !place));
  const dialog = document.querySelector('#place-dialog');
  dialog.classList.remove('is-closing');
  if (!dialog.open) dialog.showModal();
  syncModalScrollLock();
  dialog.querySelector('.profile-scroll').scrollTop = 0;
  document.querySelector('#place-name').focus();
}

function closePlaceNow() {
  const dialog = document.querySelector('#place-dialog');
  if (!dialog.open || dialog.classList.contains('is-closing')) return;
  dialog.classList.add('is-closing');
  const delay = getMotionDelay(180);
  placeCloseTimer = window.setTimeout(() => {
    dialog.close();
    placeCloseTimer = null;
  }, delay);
}

function requestPlaceClose() {
  const dialog = document.querySelector('#place-dialog');
  if (!dialog.open) return;
  if (!placeHasChanges) {
    closePlaceNow();
    return;
  }
  pendingDeleteId = 'place-editor';
  pendingDeleteKind = 'discard-place';
  pendingDeleteFocus = null;
  document.querySelector('#delete-dialog-title').textContent = 'Close without saving?';
  document.querySelector('#delete-dialog-message').textContent = 'Your changes are autosaved as a draft on this device. Discarding will remove that draft and keep the last saved place.';
  document.querySelector('#cancel-delete').textContent = 'Keep editing';
  document.querySelector('#confirm-delete').textContent = 'Discard changes';
  deleteDialog.showModal();
  syncModalScrollLock();
  document.querySelector('#cancel-delete').focus();
}

function savePlaceFromForm() {
  const form = readPlaceForm();
  if (!form.name.trim()) {
    showToast('Give this place a name first.');
    document.querySelector('#place-name').focus();
    return false;
  }
  const record = normalizePlace({ ...form, id: activePlaceId || createId(), updatedAt: new Date().toISOString() });
  const next = places.some((place) => place.id === record.id)
    ? places.map((place) => (place.id === record.id ? record : place)) : [record, ...places];
  if (!writeStorage(PLACES_STORAGE_KEY, next)) {
    showToast('Could not save this place. Your browser storage may be full. Try a smaller image.');
    return false;
  }
  places.splice(0, places.length, ...next);
  window.clearTimeout(placeDraftTimer);
  placeDraftPending = false;
  const removedDraft = placeDrafts[record.id];
  let draftCleared = true;
  if (removedDraft) {
    delete placeDrafts[record.id];
    draftCleared = writeStorage(PLACE_DRAFT_KEY, placeDrafts);
  }
  if (!draftCleared) {
    placeDrafts[record.id] = removedDraft;
  }
  activePlaceId = record.id;
  placeHasChanges = false;
  persistCharacterLibrary();
  renderPlaces();
  renderStories();
  const storyDialog = document.querySelector('#story-dialog');
  const fromStoryPicker = placeReturnFocus instanceof HTMLElement
    && placeReturnFocus.dataset.storyPlaceCreate === 'true'
    && storyDialog.open
    && !document.querySelector('#story-form').classList.contains('hidden');
  if (fromStoryPicker) {
    const selectedIds = [...document.querySelectorAll('#story-places input:checked')].map((input) => input.value);
    renderStoryPlacePicker([...selectedIds, record.id]);
    renderStoryPeekList();
    handleStoryEditorInput();
    flushStoryDraft();
    placeReturnFocus = [...document.querySelectorAll('#story-places input')].find((input) => input.value === record.id) || null;
  }
  showToast(draftCleared ? 'Place saved.' : 'Place saved, but its autosaved draft could not be cleared.');
  return true;
}

function handlePlaceImageUpload(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('Choose an image file.');
    input.value = '';
    return;
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    showToast('Choose an image smaller than 5 MB.');
    input.value = '';
    return;
  }
  resizeStoryImage(file).then((dataUrl) => {
    document.querySelector('#place-image-url').value = dataUrl;
    syncPlaceImageChip();
    placeHasChanges = true;
    savePlaceDraft();
  }).catch(() => showToast('Could not read that image. Try another file or paste an image link.'))
    .finally(() => { input.value = ''; });
}

function currentPlaceDraft() {
  return normalizePlace({
    ...readPlaceForm(),
    name: document.querySelector('#place-name').value.trim() || 'Untitled place',
    id: activePlaceId || createId(),
    updatedAt: new Date().toISOString(),
  });
}

function savePlaceDraft() {
  placeDraftPending = true;
  window.clearTimeout(placeDraftTimer);
  placeDraftTimer = window.setTimeout(flushPlaceDraft, 500);
}

function flushPlaceDraft() {
  if (!placeDraftPending || !document.querySelector('#place-dialog').open) return;
  placeDraftPending = false;
  placeDraftTimer = 0;
  const draft = currentPlaceDraft();
  if (!draft) return;
  if (!document.querySelector('#place-name').value.trim()
    && !draft.description && !draft.lore && !draft.notes && !draft.summary && !draft.image) return;
  draft.name = document.querySelector('#place-name').value.trim();
  const previous = placeDrafts[draft.id];
  placeDrafts[draft.id] = draft;
  if (!writeStorage(PLACE_DRAFT_KEY, placeDrafts)) {
    if (previous) placeDrafts[draft.id] = previous;
    else delete placeDrafts[draft.id];
    showToast('Could not autosave this place. Save it before closing.');
    return;
  }
  scheduleFolderBackup();
}

function renderRelationEditors() {
  renderBondsEditor();
  renderTimelineEditor();
  renderCustomEditor();
  renderCharacterHistory();
}

const BOND_TYPES = ['ally', 'rival', 'family', 'secret-crush', 'betrayed', 'other'];
const BOND_STATUSES = ['strangers', 'acquaintances', 'friends', 'rivals', 'active', 'complicated', 'strained', 'broken', 'reconciled'];
const BOND_TYPE_LABELS = {
  ally: 'Friend', rival: 'Rival', family: 'Family', 'secret-crush': 'Romantic connection', betrayed: 'Trust changed', other: 'Other',
};
const BOND_STATUS_LABELS = {
  strangers: 'Strangers', acquaintances: 'Acquaintances', friends: 'Friends', rivals: 'Rivals',
  active: 'Ongoing', complicated: 'Complicated', strained: 'Distant', broken: 'No contact', reconciled: 'Reconnected',
};

function bondDetailParts(bond) {
  return [
    bond.type && BOND_TYPE_LABELS[bond.type],
    bond.status && BOND_STATUS_LABELS[bond.status],
    bond.label,
    bond.history,
    ...bond.statusHistory.map((entry) => `${entry.when || 'Undated'}: ${BOND_STATUS_LABELS[entry.status]}${entry.note ? ` — ${entry.note}` : ''}`),
  ].filter(Boolean);
}

function parseBonds(value) {
  let source = value;
  if (typeof source === 'string') {
    try {
      const parsed = JSON.parse(source);
      if (Array.isArray(parsed)) source = parsed;
    } catch {
      // Older connections use one "id|label" line per character.
    }
  }
  const normalize = (bond) => {
    if (typeof bond === 'string') {
      const index = bond.indexOf('|');
      return {
        id: (index < 0 ? bond : bond.slice(0, index)).trim().slice(0, 100),
        label: (index < 0 ? '' : bond.slice(index + 1)).trim().slice(0, 40),
        type: 'other',
        status: 'active',
        history: '',
        statusHistory: [],
      };
    }
    if (!bond || typeof bond !== 'object') return null;
    const statusHistory = Array.isArray(bond.statusHistory) ? bond.statusHistory.slice(0, 40).map((entry) => ({
      when: String(entry?.when ?? '').trim().slice(0, 60),
      status: BOND_STATUSES.includes(entry?.status) ? entry.status : 'active',
      note: String(entry?.note ?? '').trim().slice(0, 300),
    })).filter((entry) => entry.when || entry.note) : [];
    return {
      id: String(bond.id ?? '').trim().slice(0, 100),
      label: String(bond.label ?? '').trim().slice(0, 40),
      type: bond.type === '' ? '' : BOND_TYPES.includes(bond.type) ? bond.type : 'other',
      status: statusHistory.length ? statusHistory[statusHistory.length - 1].status
        : bond.status === '' ? '' : BOND_STATUSES.includes(bond.status) ? bond.status : 'active',
      history: String(bond.history ?? '').trim().slice(0, 500),
      statusHistory,
    };
  };
  const bonds = Array.isArray(source) ? source.map(normalize) : String(source || '').split(/\r?\n/).map(normalize);
  return bonds.filter((bond, position, list) => bond?.id && list.findIndex((item) => item?.id === bond.id) === position).slice(0, 30);
}

function serializeBonds(list) {
  const bonds = parseBonds(list).map((bond) => ({
    id: bond.id,
    label: bond.label.replace(/[\r\n|]+/g, ' ').slice(0, 40),
    type: bond.type,
    status: bond.status,
    history: bond.history.replace(/[\r\n]+/g, ' ').slice(0, 500),
    statusHistory: bond.statusHistory.map((entry) => ({
      when: entry.when.replace(/[\r\n]+/g, ' ').slice(0, 60),
      status: entry.status,
      note: entry.note.replace(/[\r\n]+/g, ' ').slice(0, 300),
    })),
  }));
  return bonds.length ? JSON.stringify(bonds) : '';
}

function recordCharacterRelationshipEvent(sourceId, targetId, event) {
  const when = typeof event?.when === 'string' ? event.when.trim().slice(0, 60) : '';
  const status = event?.status;
  const note = typeof event?.note === 'string' ? event.note.trim().slice(0, 300) : '';
  const sourceIndex = characters.findIndex((character) => character.id === sourceId);
  if (!when || !BOND_STATUSES.includes(status) || sourceId === targetId || sourceIndex < 0
    || !characters.some((character) => character.id === targetId)) {
    showToast('Choose a valid connection, timeline point, and relationship status.');
    return false;
  }
  const source = characters[sourceIndex];
  const bonds = parseBonds(source.bonds);
  const bondIndex = bonds.findIndex((bond) => bond.id === targetId);
  if (bondIndex < 0) {
    showToast('That connection no longer exists. Refresh the relationship history and try again.');
    return false;
  }
  if (bonds[bondIndex].statusHistory.length >= 40) {
    showToast('A connection can have up to 40 status changes.');
    return false;
  }
  const updatedBonds = bonds.map((bond, index) => index === bondIndex ? {
    ...bond,
    status,
    statusHistory: [...bond.statusHistory, { when, status, note }],
  } : bond);
  const nextCharacters = [...characters];
  const updatedCharacter = {
    ...source,
    bonds: serializeBonds(updatedBonds),
    updatedAt: new Date().toISOString(),
  };
  nextCharacters[sourceIndex] = updatedCharacter;
  if (!writeStorage(STORAGE_KEY, nextCharacters)) {
    showToast('Could not save this relationship change. Your browser storage may be full.');
    return false;
  }
  characters.splice(0, characters.length, ...nextCharacters);
  if (activeId === sourceId) {
    document.querySelector('#bonds').value = updatedCharacter.bonds;
    characterFormHasChanges = true;
    renderRelationEditors();
    updatePreview();
    saveDraft();
  }
  renderCharacters();
  scheduleFolderBackup();
  window.dispatchEvent(new CustomEvent('FictionTales:relationship-updated'));
  showToast('Relationship change recorded.');
  return true;
}

function characterBonds(character) {
  return parseBonds(character?.bonds).filter((bond) => bond.id !== character.id && characters.some((item) => item.id === bond.id));
}

function setBonds(list) {
  document.querySelector('#bonds').value = serializeBonds(list);
  characterFormHasChanges = true;
  renderRelationEditors();
  updatePreview();
  saveDraft();
}

function renderBondsEditor() {
  const select = document.querySelector('#bond-character');
  const addButton = document.querySelector('#bond-add');
  const list = document.querySelector('#bond-list');
  const bonds = parseBonds(document.querySelector('#bonds').value).filter((bond) => characters.some((item) => item.id === bond.id));
  const others = characters.filter((item) => item.id !== activeId);
  const available = others.filter((item) => !bonds.some((bond) => bond.id === item.id));
  select.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = available.length ? 'Choose a character…'
    : others.length ? 'Everyone is already connected' : 'Save another character to connect them';
  select.append(placeholder);
  available.forEach((item) => {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.name;
    select.append(option);
  });
  select.disabled = !available.length;
  addButton.disabled = !available.length;
  list.replaceChildren();
  bonds.forEach((bond) => {
    const target = characters.find((item) => item.id === bond.id);
    const row = document.createElement('li');
    row.className = `bond-editor-row${bond.type ? ` bond-type-${bond.type}` : ''}${bond.status ? ` bond-status-${bond.status}` : ''}`;
    const name = document.createElement('strong');
    name.textContent = target.name;
    const label = document.createElement('span');
    label.className = 'bond-editor-summary';
    label.textContent = bondDetailParts(bond).join(' · ');
    const detailEditor = document.createElement('details');
    detailEditor.className = 'bond-detail-editor';
    const detailSummary = document.createElement('summary');
    detailSummary.textContent = 'Edit connection details';
    const detailFields = document.createElement('div');
    detailFields.className = 'bond-detail-fields';
    const type = document.createElement('select');
    type.setAttribute('aria-label', `Optional connection type with ${target.name}`);
    const optionalType = document.createElement('option');
    optionalType.value = '';
    optionalType.textContent = 'Type not set (optional)';
    type.append(optionalType);
    BOND_TYPES.forEach((value) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = BOND_TYPE_LABELS[value];
      type.append(option);
    });
    type.value = bond.type;
    const detailInput = document.createElement('input');
    detailInput.type = 'text';
    detailInput.maxLength = 40;
    detailInput.value = bond.label;
    detailInput.placeholder = 'Optional connection detail';
    detailInput.setAttribute('aria-label', `Connection detail with ${target.name}`);
    const historyNote = document.createElement('textarea');
    historyNote.maxLength = 500;
    historyNote.value = bond.history;
    historyNote.rows = 2;
    historyNote.placeholder = 'Optional shared history';
    historyNote.setAttribute('aria-label', `Optional shared history with ${target.name}`);
    const saveDetails = document.createElement('button');
    saveDetails.type = 'button';
    saveDetails.className = 'button button-quiet bond-details-save';
    saveDetails.textContent = 'Save details';
    saveDetails.addEventListener('click', () => setBonds(bonds.map((item) => item.id === bond.id ? {
      ...item,
      type: type.value,
      label: detailInput.value.trim(),
      history: historyNote.value.trim(),
    } : item)));
    detailFields.append(type, detailInput, historyNote, saveDetails);
    detailEditor.append(detailSummary, detailFields);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove connection to ${target.name}`);
    remove.addEventListener('click', () => setBonds(bonds.filter((item) => item.id !== bond.id)));
    const historyWhen = document.createElement('input');
    historyWhen.type = 'text';
    historyWhen.maxLength = 60;
    historyWhen.placeholder = 'When? e.g. Chapter 5';
    historyWhen.setAttribute('aria-label', `Timeline point for ${target.name} relationship status`);
    const status = document.createElement('select');
    status.setAttribute('aria-label', `New status for relationship with ${target.name}`);
    BOND_STATUSES.forEach((value) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = BOND_STATUS_LABELS[value];
      status.append(option);
    });
    status.value = bond.status;
    const note = document.createElement('input');
    note.type = 'text';
    note.maxLength = 300;
    note.placeholder = 'What changed? (optional)';
    note.setAttribute('aria-label', `Status change note for ${target.name}`);
    const addStatus = document.createElement('button');
    addStatus.type = 'button';
    addStatus.className = 'button button-quiet bond-status-add';
    addStatus.textContent = 'Record change';
    addStatus.addEventListener('click', () => {
      if (!historyWhen.value.trim()) {
        showToast('Add a timeline point for this relationship change.');
        historyWhen.focus();
        return;
      }
      if (bond.statusHistory.length >= 40) {
        showToast('A connection can have up to 40 status changes.');
        return;
      }
      setBonds(bonds.map((item) => item.id === bond.id ? {
        ...item,
        status: status.value,
        statusHistory: [...item.statusHistory, {
          when: historyWhen.value.trim(),
          status: status.value,
          note: note.value.trim(),
        }],
      } : item));
    });
    const statusEditor = document.createElement('div');
    statusEditor.className = 'bond-status-editor';
    statusEditor.append(historyWhen, status, note, addStatus);
    row.append(name);
    if (label.textContent) row.append(label);
    row.append(detailEditor, statusEditor, remove);
    list.append(row);
  });
}

function addBondFromEditor() {
  const select = document.querySelector('#bond-character');
  const labelInput = document.querySelector('#bond-label');
  const historyInput = document.querySelector('#bond-history-note');
  if (!select.value) {
    showToast('Choose a character to connect first.');
    select.focus();
    return;
  }
  const bonds = parseBonds(document.querySelector('#bonds').value);
  bonds.push({
    id: select.value,
    label: labelInput.value.trim(),
    type: document.querySelector('#bond-type').value,
    status: document.querySelector('#bond-status').value,
    history: historyInput.value.trim(),
    statusHistory: [],
  });
  labelInput.value = '';
  historyInput.value = '';
  setBonds(bonds);
}

function renderProfileDepth(profile) {
  const box = document.querySelector('#profile-depth');
  box.replaceChildren();
  [['Goal', profile.goal], ['Fear', profile.fear], ['Secret', profile.secret], ['Flaw', profile.flaw],
    ['Voice', profile.voice], ['Appearance', profile.appearance]].filter(([, value]) => value).forEach(([label, value]) => {
    const wrap = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    wrap.append(term, detail);
    box.append(wrap);
  });
  setProfileSectionVisible(box, Boolean(box.childElementCount));
}

function renderProfilePersonality(profile) {
  const questionnaire = document.querySelector('#profile-questionnaire');
  questionnaire.replaceChildren();
  parseCharacterQuestionnaire(profile.questionnaire).forEach(({ question, answer }) => {
    const item = document.createElement('div');
    item.className = 'profile-question-answer';
    const prompt = document.createElement('strong');
    prompt.textContent = question;
    const response = document.createElement('p');
    response.textContent = answer;
    item.append(prompt, response);
    questionnaire.append(item);
  });
  const voice = document.querySelector('#profile-voice');
  voice.replaceChildren();
  const lines = String(profile.voiceSamples || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 20);
  if (profile.voice) {
    const catchphrase = document.createElement('p');
    catchphrase.className = 'profile-voice-catchphrase';
    catchphrase.textContent = `Voice note: ${profile.voice}`;
    voice.append(catchphrase);
  }
  lines.forEach((line) => {
    const sample = document.createElement('blockquote');
    sample.textContent = line;
    voice.append(sample);
  });
  setProfileSectionVisible(questionnaire, Boolean(questionnaire.childElementCount || voice.childElementCount));
}

let compareReturnFocus = null;

function renderCharacterComparison() {
  const idA = document.querySelector('#compare-character-a').value;
  const idB = document.querySelector('#compare-character-b').value;
  const first = characters.find((character) => character.id === idA);
  const second = characters.find((character) => character.id === idB);
  const container = document.querySelector('#character-comparison');
  container.replaceChildren();
  if (!first || !second) {
    const hint = document.createElement('p');
    hint.className = 'profile-empty';
    hint.textContent = 'Choose two different characters to compare their profiles.';
    container.append(hint);
    return;
  }
  if (first.id === second.id) {
    const hint = document.createElement('p');
    hint.className = 'profile-empty';
    hint.textContent = 'Choose two different characters to compare their profiles.';
    container.append(hint);
    return;
  }
  const grid = document.createElement('div');
  grid.className = 'compare-grid';
  const heading = document.createElement('div');
  heading.className = 'compare-grid-heading';
  const label = document.createElement('span');
  label.textContent = 'PROFILE DETAIL';
  const nameA = document.createElement('strong');
  nameA.textContent = first.name;
  const nameB = document.createElement('strong');
  nameB.textContent = second.name;
  heading.append(label, nameA, nameB);
  grid.append(heading);
  const rows = [
    ['Role', first.role, second.role],
    ['Description', first.description, second.description],
    ['Traits', (first.traits || []).join(', '), (second.traits || []).join(', ')],
    ['Goal', first.goal, second.goal],
    ['Fear', first.fear, second.fear],
    ['Flaw', first.flaw, second.flaw],
    ['Secret', first.secret, second.secret],
    ['Starting belief', first.arcStart, second.arcStart],
    ['Turning point', first.arcTurningPoint, second.arcTurningPoint],
    ['Learned truth', first.arcEnd, second.arcEnd],
    ['Voice note', first.voice, second.voice],
    ['Dialogue samples', first.voiceSamples, second.voiceSamples],
    ['Questionnaire answers', parseCharacterQuestionnaire(first.questionnaire).map((entry) => `${entry.question}\n${entry.answer}`).join('\n\n'),
      parseCharacterQuestionnaire(second.questionnaire).map((entry) => `${entry.question}\n${entry.answer}`).join('\n\n')],
  ];
  rows.forEach(([title, valueA, valueB]) => {
    const row = document.createElement('div');
    row.className = 'compare-grid-row';
    const term = document.createElement('strong');
    term.textContent = title;
    const cellA = document.createElement('p');
    cellA.textContent = valueA || '—';
    const cellB = document.createElement('p');
    cellB.textContent = valueB || '—';
    row.append(term, cellA, cellB);
    grid.append(row);
  });
  container.append(grid);
}

function openCharacterComparison(returnFocus = document.activeElement) {
  if (characters.length < 2) {
    showToast('Create at least two characters to compare their profiles.');
    return;
  }
  compareReturnFocus = returnFocus;
  const selects = [document.querySelector('#compare-character-a'), document.querySelector('#compare-character-b')];
  selects.forEach((select, selectIndex) => {
    select.replaceChildren(...characters.map((character) => new Option(character.name, character.id)));
    select.value = characters[Math.min(selectIndex, characters.length - 1)].id;
  });
  renderCharacterComparison();
  compareDialog.showModal();
  syncModalScrollLock();
  document.querySelector('#compare-character-a').focus();
}

function renderProfileConnections(profile) {
  const box = document.querySelector('#profile-connections');
  box.replaceChildren();
  const rows = characterBonds(profile).map((bond) => ({
    other: characters.find((item) => item.id === bond.id), bond,
  }));
  characters.forEach((other) => {
    if (other.id === profile.id || rows.some((row) => row.other.id === other.id)) return;
    const back = characterBonds(other).find((bond) => bond.id === profile.id);
    if (back) rows.push({ other, bond: back, addedOn: other.name });
  });
  if (!rows.length) {
    setProfileSectionVisible(box, false);
    return;
  }
  setProfileSectionVisible(box, true);
  rows.forEach(({ other, bond, addedOn }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'profile-story-link';
    const name = document.createElement('strong');
    name.textContent = other.name;
    const label = document.createElement('span');
    label.textContent = [
      ...bondDetailParts(bond),
      addedOn && `Added on ${addedOn}’s profile`,
    ].filter(Boolean).join(' · ');
    button.append(name);
    if (label.textContent) button.append(label);
    button.addEventListener('click', () => {
      requestProfileClose(() => openCharacterProfile(other, document.querySelector('#character-grid')));
    });
    box.append(button);
  });
}

function syncCharacterActions(editing) {
  document.querySelector('#delete-character').classList.toggle('hidden', !editing);
  document.querySelector('#duplicate-character').classList.toggle('hidden', !editing);
}

function setCharacterDisclosure(profile = {}) {
  const hasContext = Boolean(profile.pronouns || profile.age || profile.species
    || profile.groups?.length || profile.tags?.length);
  const hasDepth = Boolean(profile.goal || profile.fear || profile.secret || profile.flaw
    || profile.voice || profile.voiceSamples || profile.description || profile.traits?.length
    || parseCharacterQuestionnaire(profile.questionnaire).length
    || profile.arcStart || profile.arcTurningPoint || profile.arcEnd);
  const hasSnapshots = parseCharacterSnapshots(profile.snapshots).length > 0;
  const hasAppearance = Boolean(profile.avatar || profile.cover || profile.appearance
    || (profile.accent && profile.accent !== '#4385e8'));
  const hasExtras = Boolean(profile.gallery || profile.relations || profile.links || profile.worlds || profile.stats
    || characterBonds(profile).length || parseTimeline(profile.timeline).length);
  const hasCustomSections = parseCustomSections(profile.customSections).length > 0;
  const hasHistory = Boolean(profile.id && characterVersions[profile.id]?.length);
  document.querySelector('#character-essentials').open = true;
  document.querySelector('#character-depth').open = hasDepth;
  document.querySelector('#character-background').open = Boolean(profile.story);
  document.querySelector('#character-advanced').open = hasSnapshots || hasAppearance || hasExtras || hasCustomSections || hasHistory;
  document.querySelector('#character-context-details').open = hasContext;
  document.querySelector('#depth-details').open = Boolean(profile.goal || profile.fear || profile.secret
    || profile.flaw || profile.voice || profile.voiceSamples);
  document.querySelector('#questionnaire-details').open = parseCharacterQuestionnaire(profile.questionnaire).length > 0;
  document.querySelector('#character-arc-details').open = Boolean(profile.arcStart || profile.arcTurningPoint || profile.arcEnd);
  document.querySelector('#appearance-details').open = hasAppearance;
  document.querySelector('#character-snapshots-details').open = hasSnapshots;
  document.querySelector('#profile-extras').open = hasExtras;
  document.querySelector('#custom-details').open = hasCustomSections;
  document.querySelector('#character-history-panel').open = hasHistory;
}

function duplicateCharacter() {
  const profile = currentProfile();
  if (!profile.name) return;
  activeId = '';
  document.querySelector('#character-id').value = '';
  document.querySelector('#name').value = `${profile.name} (copy)`.slice(0, 48);
  document.querySelector('#save-label').textContent = 'Save character';
  syncCharacterActions(false);
  characterFormHasChanges = true;
  document.querySelector('#autosave-status').textContent = 'Copy ready — save to add it';
  renderRelationEditors();
  updatePreview();
  saveDraft();
  showToast('Copy ready. Rename it and save to add it to your cast.');
  document.querySelector('#name').focus();
  document.querySelector('#name').select();
}

function requestNewCharacter(returnFocus = document.activeElement) {
  if (!characterFormHasChanges) {
    resetForm();
    return;
  }
  pendingDeleteId = 'new-character';
  pendingDeleteKind = 'discard-character';
  pendingDeleteFocus = returnFocus;
  document.querySelector('#delete-dialog-title').textContent = 'Start a new character?';
  document.querySelector('#delete-dialog-message').textContent = 'You have unsaved changes. Starting a new character will discard them.';
  document.querySelector('#cancel-delete').textContent = 'Keep editing';
  document.querySelector('#confirm-delete').textContent = 'Discard & start new';
  deleteDialog.showModal();
  syncModalScrollLock();
  document.querySelector('#cancel-delete').focus();
}

function currentProfile() {
  return {
    id: document.querySelector('#character-id').value || activeId || '',
    name: document.querySelector('#name').value.trim(),
    role: document.querySelector('#role').value.trim(),
    pronouns: document.querySelector('#pronouns').value.trim(),
    age: document.querySelector('#age').value.trim(),
    species: document.querySelector('#species').value.trim(),
    description: document.querySelector('#description').value.trim(),
    traits: document.querySelector('#traits').value.split(',').map((trait) => trait.trim()).filter(Boolean),
    avatar: document.querySelector('#avatar').value.trim(),
    cover: document.querySelector('#cover').value.trim(),
    avatarCrop: serializeImageCrop(imageCropState.avatar),
    coverCrop: serializeImageCrop(imageCropState.cover),
    accent: document.querySelector('#accent').value,
    story: document.querySelector('#story').value.trim(),
    gallery: document.querySelector('#gallery').value.trim(),
    relations: document.querySelector('#relations').value.trim(),
    links: document.querySelector('#links').value.trim(),
    worlds: document.querySelector('#worlds').value.trim(),
    stats: document.querySelector('#stats').value.trim(),
    groups: document.querySelector('#groups').value.split(',').map((group) => group.trim()).filter(Boolean).slice(0, 10),
    tags: document.querySelector('#character-tags').value.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 20),
    goal: document.querySelector('#goal').value.trim(),
    fear: document.querySelector('#fear').value.trim(),
    secret: document.querySelector('#secret').value.trim(),
    flaw: document.querySelector('#flaw').value.trim(),
    voice: document.querySelector('#voice').value.trim(),
    voiceSamples: document.querySelector('#voice-samples').value.trim().slice(0, 1600),
    appearance: document.querySelector('#appearance').value.trim(),
    questionnaire: serializeCharacterQuestionnaire(document.querySelector('#questionnaire').value),
    bonds: document.querySelector('#bonds').value.trim(),
    timeline: document.querySelector('#timeline').value.trim(),
    arcStart: document.querySelector('#arc-start').value.trim(),
    arcTurningPoint: document.querySelector('#arc-turning-point').value.trim(),
    arcEnd: document.querySelector('#arc-end').value.trim(),
    snapshots: document.querySelector('#snapshots').value.trim(),
    customSections: document.querySelector('#customSections').value.trim(),
  };
}

function createId() {
  return globalThis.crypto?.randomUUID?.() || `character-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function normalizeStoryBackground(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value
    : DEFAULT_STORY_BACKGROUND;
}

function storyTextPalette(backgroundColor) {
  const channels = backgroundColor.slice(1).match(/.{2}/g).map((channel) => parseInt(channel, 16) / 255);
  const luminance = channels.reduce((sum, channel, index) => {
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + linear * [0.2126, 0.7152, 0.0722][index];
  }, 0);
  const darkContrast = (luminance + 0.05) / 0.05;
  const lightContrast = 1.05 / (luminance + 0.05);
  const foreground = darkContrast >= lightContrast ? '#000000' : '#ffffff';
  return {
    heading: foreground,
    body: foreground,
    muted: foreground,
    action: foreground,
    actionText: foreground === '#000000' ? '#ffffff' : '#000000',
  };
}

function normalizeStories(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((story) => story && typeof story === 'object' && typeof story.id === 'string')
    .map((story) => ({
      id: story.id,
      title: typeof story.title === 'string' ? story.title : '',
      text: typeof story.text === 'string' ? story.text : '',
      titleFont: STORY_FONTS[story.titleFont] ? story.titleFont : 'playfair',
      bodyFont: STORY_FONTS[story.bodyFont] ? story.bodyFont : 'dm-sans',
      backgroundColor: normalizeStoryBackground(story.backgroundColor),
      image: typeof story.image === 'string' ? story.image : '',
      updatedAt: typeof story.updatedAt === 'string' ? story.updatedAt : '',
      ...normalizeStoryMeta(story),
    }));
}

function normalizeStoryDrafts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value)
    .filter(([id, story]) => id && story && typeof story === 'object')
    .map(([id, story]) => [id, {
      id,
      title: typeof story.title === 'string' ? story.title : '',
      text: typeof story.text === 'string' ? story.text : '',
      titleFont: STORY_FONTS[story.titleFont] ? story.titleFont : 'playfair',
      bodyFont: STORY_FONTS[story.bodyFont] ? story.bodyFont : 'dm-sans',
      backgroundColor: normalizeStoryBackground(story.backgroundColor),
      image: typeof story.image === 'string' ? story.image : '',
      updatedAt: typeof story.updatedAt === 'string' ? story.updatedAt : '',
      ...normalizeStoryMeta(story),
    }]));
}

function migrateLegacyLore(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const sections = [];
  if (typeof value.setting === 'string' && value.setting.trim()) sections.push(`Setting\n${value.setting.trim()}`);
  if (typeof value.premise === 'string' && value.premise.trim()) sections.push(`Story idea\n${value.premise.trim()}`);
  if (typeof value.conflict === 'string' && value.conflict.trim()) sections.push(`Main problem\n${value.conflict.trim()}`);
  if (Array.isArray(value.plotPoints) && value.plotPoints.length) {
    sections.push(`Story events\n${value.plotPoints.map((point) => [point.title, point.description].filter(Boolean).join('\n')).filter(Boolean).join('\n\n')}`);
  }
  if (!sections.length && typeof value.name !== 'string') return [];
  return [{
    id: createId(),
    title: typeof value.name === 'string' && value.name.trim() ? value.name.trim() : 'My story',
    text: sections.join('\n\n'),
    titleFont: 'playfair',
    bodyFont: 'dm-sans',
    backgroundColor: DEFAULT_STORY_BACKGROUND,
    image: '',
    updatedAt: new Date().toISOString(),
    ...normalizeStoryMeta({}),
  }];
}

function currentStoryDraft() {
  return {
    id: activeStoryId,
    title: document.querySelector('#story-title').value.trim(),
    text: document.querySelector('#story-text').value,
    titleFont: STORY_FONTS[document.querySelector('#story-title-font').value] ? document.querySelector('#story-title-font').value : 'playfair',
    bodyFont: STORY_FONTS[document.querySelector('#story-body-font').value] ? document.querySelector('#story-body-font').value : 'dm-sans',
    backgroundColor: normalizeStoryBackground(document.querySelector('#story-background').value),
    image: document.querySelector('#story-image-url').value.trim(),
    ...normalizeStoryMeta({
      kind: document.querySelector('#story-kind').value,
      progress: document.querySelector('#story-progress').value,
      seriesId: document.querySelector('#story-series').value,
      seriesOrder: document.querySelector('#story-series-order').value,
      wordGoal: document.querySelector('#story-word-goal').value,
      summary: document.querySelector('#story-summary').value,
      setting: document.querySelector('#story-setting').value,
      tags: document.querySelector('#story-tags').value,
      characterIds: [...document.querySelectorAll('#story-characters input:checked')].map((input) => input.value),
      placeIds: [...document.querySelectorAll('#story-places input:checked')].map((input) => input.value),
      chapterPlaces: document.querySelector('#story-chapter-places').value,
      chapterMeta: document.querySelector('#story-chapter-meta-data').value,
      notes: document.querySelector('#story-notes-data').value,
      todos: document.querySelector('#story-todos-data').value,
    }),
    updatedAt: new Date().toISOString(),
  };
}

function updateStoryPreview(story) {
  const hasContent = Boolean(story && (story.title || story.text || story.image));
  loadStoryFont(story?.titleFont);
  loadStoryFont(story?.bodyFont);
  const titleFont = STORY_FONTS[story?.titleFont] || STORY_FONTS.playfair;
  const bodyFont = STORY_FONTS[story?.bodyFont] || STORY_FONTS['dm-sans'];
  const backgroundColor = normalizeStoryBackground(story?.backgroundColor);
  const usesThemeDefault = backgroundColor.toLowerCase() === DEFAULT_STORY_BACKGROUND;
  const textPalette = storyTextPalette(backgroundColor);
  const inlineColorVariant = usesThemeDefault
    ? document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
    : textPalette.body === '#ffffff' ? 'dark' : 'light';
  const imageSource = story?.image?.trim() || '';
  document.querySelector('#story-preview-open').disabled = !hasContent;
  document.querySelector('#story-editor-preview').disabled = !hasContent;
  const readingTitle = document.querySelector('#story-reading-title');
  const readingText = document.querySelector('#story-reading-text');
  const readingCoverWrap = document.querySelector('#story-reading-cover-wrap');
  const readingCover = document.querySelector('#story-reading-cover');
  readingTitle.textContent = story?.title || 'Your story title';
  const renderedChapterHeadings = renderStoryMarkdown(readingText, story?.text || '', false);
  renderStoryPreviewChapters(story, renderedChapterHeadings);
  renderStoryPreviewAssociations(story);
  const readingSummary = document.querySelector('#story-reading-summary');
  const readingMeta = document.querySelector('#story-reading-meta');
  const castNames = storyCharacterNames(story);
  const series = bookSeries.find((item) => item.id === story?.seriesId);
  const metaParts = story ? [
    STORY_KINDS[story.kind], STORY_PROGRESS[story.progress],
    story.setting && `Set in ${story.setting}`,
    series && `${series.name} · Book ${story.seriesOrder}`,
    castNames.length && `Featuring ${castNames.join(', ')}`,
    story.tags?.length && story.tags.map((tag) => `#${tag}`).join(' '),
  ].filter(Boolean) : [];
  readingSummary.textContent = story?.summary || '';
  readingSummary.classList.toggle('hidden', !story?.summary);
  readingMeta.textContent = metaParts.join('  ·  ');
  readingMeta.classList.toggle('hidden', !metaParts.length);
  readingTitle.style.fontFamily = titleFont;
  readingText.style.fontFamily = bodyFont;
  readingText.style.setProperty('--story-reader-font-size', `${storyReaderFontSize}px`);
  [document.querySelector('#story-reading-view'), document.querySelector('#story-form')].forEach((element) => {
    element.style.setProperty('--story-background', usesThemeDefault ? 'var(--sheet)' : backgroundColor);
    element.style.setProperty('--story-heading-color', usesThemeDefault ? 'var(--sheet-text)' : textPalette.heading);
    element.style.setProperty('--story-body-color', usesThemeDefault ? 'var(--sheet-text)' : textPalette.body);
    element.style.setProperty('--story-muted-color', usesThemeDefault ? 'var(--muted)' : textPalette.muted);
    element.style.setProperty('--story-action-color', usesThemeDefault ? 'var(--accent)' : textPalette.action);
    element.style.setProperty('--story-action-text', usesThemeDefault ? 'var(--btn-text)' : textPalette.actionText);
    Object.entries(STORY_INLINE_COLORS).forEach(([name, colors]) => {
      if (usesThemeDefault) element.style.removeProperty(`--story-inline-${name}`);
      else element.style.setProperty(`--story-inline-${name}`, colors[inlineColorVariant]);
    });
  });
  document.querySelector('#story-title-font').style.fontFamily = titleFont;
  document.querySelector('#story-body-font').style.fontFamily = bodyFont;
  document.querySelector('#story-editor-title').style.fontFamily = titleFont;
  document.querySelector('#story-title').style.fontFamily = titleFont;
  document.querySelector('#story-text').style.fontFamily = bodyFont;
  document.querySelector('#story-rich-text').style.fontFamily = bodyFont;
  document.querySelector('#story-reading-view').classList.toggle('has-cover', Boolean(imageSource && validImageSource(imageSource)));
  if (imageSource && validImageSource(imageSource)) {
    readingCover.alt = story?.title ? `${story.title} cover` : 'Story cover';
    readingCoverWrap.classList.remove('hidden');
    setImageSource(readingCover, imageSource, () => readingCoverWrap.classList.add('hidden'));
  } else {
    setImageSource(readingCover, '');
    readingCoverWrap.classList.add('hidden');
  }
  updateStoryReaderFontSize();
  updateStoryReaderProgress();
}

function renderStoryPreviewChapters(story, renderedHeadings) {
  const navigation = document.querySelector('#story-preview-chapters');
  navigation.replaceChildren();
  const chapters = parseStoryChapters(story?.text || '');
  navigation.classList.toggle('hidden', chapters.length === 0);
  if (!chapters.length) return;

  const heading = document.createElement('h2');
  heading.textContent = 'Chapters';
  const list = document.createElement('ol');
  chapters.forEach((chapter) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = chapter.title;
    const normalizedTitle = storyPlainInlineText(chapter.title).toLowerCase();
    const target = renderedHeadings.find((candidate) => (
      storyPlainInlineText(candidate.title).toLowerCase() === normalizedTitle
    ));
    if (target) {
      button.addEventListener('click', () => {
        target.element.scrollIntoView({ behavior: getMotionScrollBehavior(), block: 'start' });
      });
    } else button.disabled = true;
    item.append(button);
    list.append(item);
  });
  navigation.append(heading, list);
}

function renderStoryPreviewAssociations(story) {
  const section = document.querySelector('#story-preview-associations');
  section.replaceChildren();
  if (!story) {
    section.classList.add('hidden');
    return;
  }

  const addGroup = (label, records, imageForRecord, detailForRecord) => {
    if (!records.length) return false;
    const group = document.createElement('div');
    group.className = 'story-preview-association-group';
    const heading = document.createElement('h2');
    heading.textContent = label;
    const list = document.createElement('ul');
    records.forEach((record) => {
      const item = document.createElement('li');
      item.className = 'story-preview-resource';
      const imageSource = imageForRecord(record);
      if (imageSource && validImageSource(imageSource)) {
        const image = document.createElement('img');
        image.alt = '';
        setImageSource(image, imageSource, () => image.classList.add('hidden'));
        item.append(image);
      }
      const copy = document.createElement('span');
      const name = document.createElement('strong');
      name.textContent = record.name;
      copy.append(name);
      const detail = detailForRecord(record);
      if (detail) {
        const description = document.createElement('small');
        description.textContent = detail;
        copy.append(description);
      }
      item.append(copy);
      list.append(item);
    });
    group.append(heading, list);
    section.append(group);
    return true;
  };

  const linkedCharacters = (story.characterIds || [])
    .map((id) => characters.find((character) => character.id === id))
    .filter(Boolean);
  const linkedPlaceIds = [...new Set([
    ...(story.placeIds || []),
    ...(story.chapterPlaces || []).map((item) => item.placeId),
  ])];
  const linkedPlaces = linkedPlaceIds
    .map((id) => places.find((place) => place.id === id))
    .filter(Boolean);

  addGroup('Characters', linkedCharacters, (character) => character.avatar || character.cover,
    (character) => [character.role, character.description].filter(Boolean).join(' · '));
  addGroup('Locations', linkedPlaces, (place) => place.image,
    (place) => [PLACE_KINDS[place.kind], place.summary].filter(Boolean).join(' · '));

  const chapterLocations = (story.chapterPlaces || []).flatMap((entry) => {
    const place = places.find((item) => item.id === entry.placeId);
    return place && entry.chapter ? [{ chapter: entry.chapter, place }] : [];
  });
  if (chapterLocations.length) {
    const group = document.createElement('div');
    group.className = 'story-preview-association-group';
    const heading = document.createElement('h2');
    heading.textContent = 'Chapter locations';
    const list = document.createElement('ul');
    chapterLocations.forEach(({ chapter, place }) => {
      const item = document.createElement('li');
      item.textContent = `${chapter} · ${place.name}`;
      list.append(item);
    });
    group.append(heading, list);
    section.append(group);
  }
  section.classList.toggle('hidden', !section.childElementCount);
}

function setStoryDialogMode(mode) {
  const isEditor = mode === 'edit';
  const isReading = mode === 'reading';
  const dialog = document.querySelector('#story-dialog');
  document.querySelector('#story-form').classList.toggle('hidden', !isEditor);
  document.querySelector('#story-reading-view').classList.toggle('hidden', isEditor);
  document.querySelector('.story-topbar-title').classList.toggle('hidden', !isEditor);
  document.querySelector('#story-editor-preview').classList.toggle('hidden', !isEditor);
  document.querySelector('#story-preview-toolbar').classList.toggle('hidden', isReading);
  document.querySelector('#story-reader-toolbar').classList.toggle('hidden', !isReading);
  document.querySelector('#story-back-to-draft').classList.toggle('hidden', mode !== 'preview' || !previewFromEditor);
  document.querySelector('#story-mode-toggle').classList.toggle('hidden', !isEditor);
  document.querySelector('#story-save-status').classList.toggle('hidden', !isEditor);
  if (isEditor) setStoryEditorMode(storyEditorMode);
  else dialog.classList.remove('is-writing-mode', 'is-planning-mode');
  dialog.classList.toggle('is-reading-mode', isReading);
  dialog.setAttribute('aria-labelledby', isEditor ? 'story-editor-title' : 'story-reading-title');
}

function setStoryEditorMode(mode) {
  storyEditorMode = mode === 'planning' ? 'planning' : 'writing';
  const writing = storyEditorMode === 'writing';
  const dialog = document.querySelector('#story-dialog');
  dialog.classList.toggle('is-writing-mode', writing);
  dialog.classList.toggle('is-planning-mode', !writing);
  document.querySelector('#story-writing-mode').setAttribute('aria-pressed', String(writing));
  document.querySelector('#story-planning-mode').setAttribute('aria-pressed', String(!writing));
  document.querySelector('#story-writing-mode').classList.toggle('is-active', writing);
  document.querySelector('#story-planning-mode').classList.toggle('is-active', !writing);
}

function setStoryEditingMode(mode, persist = true) {
  const nextMode = mode === 'scene' ? 'scene' : 'prose';
  const dialog = document.querySelector('#story-dialog');
  const modeChanged = nextMode !== storyEditingMode;
  if (modeChanged && dialog.open && storyEditingMode === 'prose' && !flushStoryDraft()) {
    showToast('Your prose draft could not be saved. Stay in Prose Editor and check browser storage before switching.');
    return false;
  }
  if (modeChanged && dialog.open) flushStoryEditorContinuity();

  storyEditingMode = nextMode;
  const isProse = nextMode === 'prose';
  dialog.classList.toggle('is-prose-editor-mode', isProse);
  dialog.classList.toggle('is-scene-studio-mode', !isProse);
  document.querySelector('#story-prose-mode').setAttribute('aria-pressed', String(isProse));
  document.querySelector('#story-scene-studio-mode').setAttribute('aria-pressed', String(!isProse));
  document.querySelector('#story-prose-mode').classList.toggle('is-active', isProse);
  document.querySelector('#story-scene-studio-mode').classList.toggle('is-active', !isProse);
  document.querySelector('#story-editor-mode-current').textContent =
    `Active mode: ${isProse ? 'Prose Editor' : 'Scene Studio'}`;

  if (!isProse && dialog.open) {
    renderStorySceneManager(parseStoryChapters(document.querySelector('#story-text').value));
    ensureCinemaReader().then(() => renderLiveStoryScenePreview()).catch((error) => {
      console.error('FictionCinema could not load the scene preview.', error);
      showToast('FictionCinema preview could not be loaded.');
    });
  }

  if (persist) {
    const preferences = readStorage(UI_PREFS_KEY, {}) || {};
    preferences.storyEditingMode = nextMode;
    if (!writeStorage(UI_PREFS_KEY, preferences)) {
      showToast('The editing-mode preference could not be saved. Your content remains unchanged.');
    }
  }
  return true;
}

function updateStoryReaderFontSize() {
  document.querySelector('#story-reading-text').style.setProperty('--story-reader-font-size', `${storyReaderFontSize}px`);
  document.querySelector('#story-reader-font-size').textContent = `${storyReaderFontSize} px`;
  document.querySelector('#story-reader-font-down').disabled = storyReaderFontSize <= 16;
  document.querySelector('#story-reader-font-up').disabled = storyReaderFontSize >= 32;
  updateStoryReaderProgress();
}

function updateStoryReaderProgress() {
  const readingView = document.querySelector('#story-reading-view');
  const maxScroll = readingView.scrollHeight - readingView.clientHeight;
  const hasText = Boolean(document.querySelector('#story-reading-text').textContent.trim());
  const progress = maxScroll <= 0 ? (hasText ? 100 : 0) : Math.round((readingView.scrollTop / maxScroll) * 100);
  const progressBar = document.querySelector('#story-reader-progress');
  progressBar.setAttribute('aria-valuenow', String(progress));
  document.querySelector('#story-reader-progress-fill').style.width = `${progress}%`;
  document.querySelector('#story-reader-progress-label').textContent = `${progress}% read`;
}

function openStoryReadingMode() {
  const readingView = document.querySelector('#story-reading-view');
  readingView.scrollTop = 0;
  setStoryDialogMode('reading');
  requestAnimationFrame(() => {
    updateStoryReaderProgress();
    document.querySelector('#story-reader-preview').focus();
  });
}

function openStoryPreview() {
  const dialog = document.querySelector('#story-dialog');
  const editorIsOpen = dialog.open && !document.querySelector('#story-form').classList.contains('hidden');
  let editorDraft = null;
  if (editorIsOpen) {
    handleStoryEditorInput();
    flushStoryEditorViews();
    flushStoryEditorContinuity();
    flushStoryDraft();
    editorDraft = currentStoryDraft();
    previewStoryId = activeStoryId;
  }
  previewFromEditor = editorIsOpen;
  const story = editorIsOpen
    ? editorDraft
    : Object.values(storyDrafts).find((item) => item.id === previewStoryId)
      || savedStories.find((item) => item.id === previewStoryId);
  if (!story) {
    showToast('Write a story first to open its preview.');
    return;
  }
  activeStoryId = story.id;
  updateStoryPreview(story);
  setStoryDialogMode('preview');
  document.querySelector('#story-save-status').textContent = storyDrafts[story.id] ? 'Draft preview' : 'Saved story';
  if (!dialog.open) {
    storyReturnFocus = document.activeElement;
    dialog.showModal();
    syncModalScrollLock();
  }
  document.querySelector('#story-reading-mode-open').focus();
  updateBackToTopVisibility();
}

let storyEditorSavedRange = null;
let storyAutoFormatTypingBoundary = null;
let storyEditorQuoteBreakPlaceholder = null;

function renderStoryEditorContent(text) {
  storyEditorQuoteBreakPlaceholder = null;
  const editor = document.querySelector('#story-rich-text');
  renderStoryMarkdown(editor, text || '');
  editor.querySelector('.story-toc')?.remove();
  editor.querySelectorAll('.story-character-mention').forEach((mention) => {
    const textNode = document.createTextNode(mention.textContent || '');
    mention.replaceWith(textNode);
  });
}

let convertingStoryMarkdown = false;
function convertStoryMarkdownAtCaret() {
  if (convertingStoryMarkdown) return;
  const editor = document.querySelector('#story-rich-text');
  const selection = getSelection();
  if (!selection?.rangeCount || !selection.isCollapsed || selection.anchorNode?.nodeType !== Node.TEXT_NODE
    || !editor.contains(selection.anchorNode)) return;
  const node = selection.anchorNode;
  const caret = selection.anchorOffset;
  const before = node.nodeValue.slice(0, caret);
  const marker = ['***', '**', '*', '~~'].find((candidate) => before.endsWith(candidate));
  if (!marker) return;
  const closingStart = before.length - marker.length;
  const start = before.lastIndexOf(marker, closingStart - 1);
  if (start < 0) return;
  const content = before.slice(start + marker.length, closingStart);
  const previous = before[start - 1] || '';
  const next = node.nodeValue[caret] || '';
  const delimiterCharacter = marker[0];
  if (!content.trim() || /[\r\n]/.test(content) || /[\w@]/.test(previous) || /[\w]/.test(next)
    || previous === '\\'
    || before[start + marker.length] === delimiterCharacter
    || before[start - 1] === delimiterCharacter
    || node.nodeValue[caret - marker.length - 1] === delimiterCharacter
    || node.nodeValue[caret] === delimiterCharacter) return;
  let html = escapeStoryEditorText(content);
  if (marker === '***') html = `<strong><em>${html}</em></strong>`;
  else if (marker === '**') html = `<strong>${html}</strong>`;
  else if (marker === '*') html = `<em>${html}</em>`;
  else html = `<s>${html}</s>`;
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, caret);
  selection.removeAllRanges();
  selection.addRange(range);
  convertingStoryMarkdown = true;
  let converted = false;
  try {
    converted = document.execCommand('insertHTML', false, html);
  } finally {
    convertingStoryMarkdown = false;
  }
  if (!converted) return;
  const expectedTag = marker === '***' ? ['strong', 'b', 'em', 'i']
    : marker === '**' ? ['strong', 'b'] : marker === '*' ? ['em', 'i'] : ['s', 'strike', 'del'];
  let inserted = null;
  let ancestor = selection.anchorNode?.nodeType === Node.ELEMENT_NODE
    ? selection.anchorNode : selection.anchorNode?.parentElement;
  while (ancestor && ancestor !== editor) {
    if (expectedTag.includes(ancestor.tagName.toLowerCase()) && ancestor.textContent === content) {
      inserted = ancestor;
    }
    ancestor = ancestor.parentElement;
  }
  if (inserted) {
    const caretRange = document.createRange();
    caretRange.setStartAfter(inserted);
    caretRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(caretRange);
    storyAutoFormatTypingBoundary = { node: selection.anchorNode, offset: selection.anchorOffset };
  }
}

function escapeStoryEditorText(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function encodeStoryEditorSourceText(text) {
  return text.replace(/<span data-ft-format="1" data-ft-(?:size|color)="[a-z]+">|<\/span>|<\/?(?:strong|b|em|i|u|s|del)>|\*\*\*|\*\*|\*|~~/gi, '\\$&');
}

function serializeStoryEditorInline(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node === storyEditorQuoteBreakPlaceholder && node.nodeValue.endsWith('\n')
      ? node.nodeValue.slice(0, -1) : node.nodeValue || '';
    return encodeStoryEditorSourceText(text);
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const content = [...node.childNodes].map(serializeStoryEditorInline).join('');
  const tag = node.tagName.toLowerCase();
  if (tag === 'br') return node === storyEditorQuoteBreakPlaceholder ? '' : '\n';
  if (tag === 'strong' || tag === 'b') return `<strong>${content}</strong>`;
  if (tag === 'em' || tag === 'i') return `<em>${content}</em>`;
  if (tag === 'u') return `<u>${content}</u>`;
  if (['s', 'strike', 'del'].includes(tag)) return `<s>${content}</s>`;
  if (tag === 'span') {
    let result = content;
    const size = node.dataset.ftSize;
    const color = node.dataset.ftColor;
    if (size && Object.prototype.hasOwnProperty.call(STORY_INLINE_SIZES, size)) {
      result = `<span data-ft-format="1" data-ft-size="${size}">${result}</span>`;
    }
    if (color && (color === 'default' || Object.prototype.hasOwnProperty.call(STORY_INLINE_COLORS, color))) {
      result = `<span data-ft-format="1" data-ft-color="${color}">${result}</span>`;
    }
    return result;
  }
  if (tag === 'img') {
    const figure = node.closest('figure');
    const source = figure?.dataset.storyImageSource || node.getAttribute('src') || '';
    const alt = figure?.dataset.storyImageAlt || node.getAttribute('alt') || '';
    return `![${alt}](${source})`;
  }
  return content;
}

function serializeStoryEditorBlock(node) {
  const tag = node.nodeType === Node.ELEMENT_NODE ? node.tagName.toLowerCase() : '';
  if (tag === 'hr') return '---';
  if (tag === 'figure') {
    const image = node.querySelector('img');
    return image ? serializeStoryEditorInline(image) : '';
  }
  if (tag === 'blockquote') {
    const content = [...node.childNodes].map(serializeStoryEditorInline).join('');
    return content.split('\n').map((line) => `> ${line}`).join('\n');
  }
  if (/^h[1-6]$/.test(tag)) {
    const level = tag === 'h1' ? 1 : tag === 'h3' ? 3 : 2;
    return `${'#'.repeat(level)} ${[...node.childNodes].map(serializeStoryEditorInline).join('')}`;
  }
  if (tag === 'ul' || tag === 'ol') {
    return [...node.children].map((item) => `- ${[...item.childNodes].map(serializeStoryEditorInline).join('')}`).join('\n');
  }
  if (tag === 'p' || tag === 'div') {
    const content = [...node.childNodes].map(serializeStoryEditorInline).join('');
    return content === '\n' ? '' : content;
  }
  return serializeStoryEditorInline(node);
}

function serializeStoryEditor() {
  const editor = document.querySelector('#story-rich-text');
  return [...editor.childNodes].map(serializeStoryEditorBlock).filter(Boolean).join('\n\n');
}

function saveStoryEditorSelection() {
  const editor = document.querySelector('#story-rich-text');
  const selection = getSelection();
  if (selection?.rangeCount && editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
    storyEditorSavedRange = selection.getRangeAt(0).cloneRange();
  }
}

function restoreStoryEditorSelection() {
  const editor = document.querySelector('#story-rich-text');
  editor.focus();
  if (storyEditorSavedRange && editor.contains(storyEditorSavedRange.startContainer)
    && editor.contains(storyEditorSavedRange.endContainer)) {
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(storyEditorSavedRange);
  }
}

function executeStoryEditorCommand(command, value) {
  const editor = document.querySelector('#story-rich-text');
  let inputObserved = false;
  const observeInput = () => { inputObserved = true; };
  editor.addEventListener('input', observeInput, { once: true });
  let executed = false;
  try {
    executed = document.execCommand(command, false, value);
  } catch {
    executed = false;
  }
  editor.removeEventListener('input', observeInput);
  return { executed, inputObserved };
}

function storyEditorSelectionText() {
  const editor = document.querySelector('#story-rich-text');
  if (storyEditorSavedRange && editor.contains(storyEditorSavedRange.startContainer)
    && editor.contains(storyEditorSavedRange.endContainer)) return storyEditorSavedRange.toString();
  const selection = getSelection();
  return selection?.rangeCount ? selection.toString() : '';
}

function storyEditorFormattedSelection(range, excludedStyle) {
  const editor = document.querySelector('#story-rich-text');
  let content = range.cloneContents();
  let ancestor = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
  while (ancestor && ancestor !== editor) {
    const tag = ancestor.tagName.toLowerCase();
    const inline = ['strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del'].includes(tag)
      || (tag === 'span' && (ancestor.dataset.ftSize || ancestor.dataset.ftColor));
    const excluded = tag === 'span' && ancestor.hasAttribute(`data-ft-${excludedStyle}`);
    if (inline && !excluded) {
      const wrapper = ancestor.cloneNode(false);
      wrapper.append(content);
      content = document.createDocumentFragment();
      content.append(wrapper);
    }
    ancestor = ancestor.parentElement;
  }
  return content;
}

function storyEditorSelectionFragment(range) {
  const fragment = range.cloneContents();
  let ancestor = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
  while (ancestor && ancestor.id !== 'story-rich-text') {
    const tag = ancestor.tagName.toLowerCase();
    const inline = ['strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'blockquote'].includes(tag)
      || (tag === 'span' && (ancestor.dataset.ftSize || ancestor.dataset.ftColor));
    if (inline) {
      const wrapper = ancestor.cloneNode(false);
      wrapper.append(fragment.cloneNode(true));
      fragment.replaceChildren(wrapper);
    }
    ancestor = ancestor.parentElement;
  }
  return fragment;
}

function storyEditorFormatForNode(node, format) {
  let element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  while (element && element.id !== 'story-rich-text') {
    const tag = element.tagName.toLowerCase();
    if (format === 'bold' && ['strong', 'b'].includes(tag)) return true;
    if (format === 'italic' && ['em', 'i'].includes(tag)) return true;
    if (format === 'underline' && tag === 'u') return true;
    if (format === 'strikethrough' && ['s', 'strike', 'del'].includes(tag)) return true;
    if (format === 'quote' && tag === 'blockquote') return true;
    if ((format === 'size' || format === 'color') && element.tagName === 'SPAN') {
      const value = format === 'size' ? element.dataset.ftSize : element.dataset.ftColor;
      if (value) return value;
    }
    element = element.parentElement;
  }
  return format === 'size' ? 'normal' : format === 'color' ? 'default' : false;
}

function storyEditorRangeState(range, format) {
  if (range.collapsed) {
    const state = storyEditorFormatForNode(range.startContainer, format);
    if (state !== false || !['bold', 'italic', 'underline', 'strikethrough'].includes(format)) return state;
    try {
      const command = format === 'strikethrough' ? 'strikeThrough' : format;
      return document.queryCommandState(command);
    } catch {
      return state;
    }
  }
  const fragment = storyEditorSelectionFragment(range);
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const values = [];
  let node;
  while ((node = walker.nextNode())) {
    if (!node.nodeValue.trim()) continue;
    values.push(storyEditorFormatForNode(node, format));
  }
  if (!values.length) return format === 'size' ? 'normal' : format === 'color' ? 'default' : false;
  return values.every((value) => value === values[0]) ? values[0] : null;
}

function storyEditorQuoteRootsForRange(range) {
  const editor = document.querySelector('#story-rich-text');
  const quotes = new Set();
  const collect = (node) => {
    let element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    let quote = null;
    while (element && element !== editor) {
      if (element.tagName === 'BLOCKQUOTE') quote = element;
      element = element.parentElement;
    }
    if (quote) quotes.add(quote);
  };
  collect(range.startContainer);
  collect(range.endContainer);
  if (!range.collapsed) {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (range.intersectsNode(node)) collect(node);
    }
  }
  return [...quotes];
}

function toggleStoryEditorQuote() {
  const editor = document.querySelector('#story-rich-text');
  const selection = getSelection();
  const range = selection?.rangeCount && editor.contains(selection.anchorNode)
    ? selection.getRangeAt(0) : null;
  if (!range || !editor.contains(range.endContainer)) return false;
  const quotes = storyEditorQuoteRootsForRange(range);
  if (storyEditorRangeState(range, 'quote') === true) {
    const outdentLimit = Math.max(1, quotes.reduce(
      (total, quote) => total + 1 + quote.querySelectorAll('blockquote').length,
      0,
    ));
    let inputObserved = false;
    for (let attempt = 0; attempt < outdentLimit; attempt += 1) {
      const activeSelection = getSelection();
      const activeRange = activeSelection?.rangeCount && editor.contains(activeSelection.anchorNode)
        ? activeSelection.getRangeAt(0) : null;
      if (!activeRange || !storyEditorQuoteRootsForRange(activeRange).length) break;
      const result = executeStoryEditorCommand('outdent');
      inputObserved = inputObserved || result.inputObserved;
      if (!result.executed && !result.inputObserved) break;
    }
    const activeSelection = getSelection();
    const activeRange = activeSelection?.rangeCount && editor.contains(activeSelection.anchorNode)
      ? activeSelection.getRangeAt(0) : null;
    if (activeRange && storyEditorQuoteRootsForRange(activeRange).length) {
      console.error('Could not remove quotation formatting from the story selection.');
      showToast('Could not remove quotation formatting. Try selecting the quoted lines again.');
    }
    return inputObserved;
  }
  quotes.forEach((quote) => {
    [...quote.querySelectorAll('blockquote')].reverse().forEach((nested) => {
      nested.replaceWith(...nested.childNodes);
    });
    quote.replaceWith(...quote.childNodes);
  });
  const result = executeStoryEditorCommand('formatBlock', 'blockquote');
  if (!result.executed && !result.inputObserved) {
    console.error('Could not apply quotation formatting to the story selection.');
    showToast('Could not apply quotation formatting. Try selecting the lines again.');
  }
  return result.inputObserved;
}

function trackStoryEditorQuoteBreakPlaceholder(range, quote) {
  storyEditorQuoteBreakPlaceholder = null;
  const textAfterCaret = document.createRange();
  textAfterCaret.setStart(range.startContainer, range.startOffset);
  textAfterCaret.setEnd(quote, quote.childNodes.length);
  const trailingText = textAfterCaret.toString();
  const trailingNewlines = quote.textContent.match(/\n+$/)?.[0].length || 0;
  if (/^\n+$/.test(trailingText) && trailingNewlines >= 2) {
    const walker = document.createTreeWalker(quote, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      if (textNode.nodeValue.endsWith('\n')) storyEditorQuoteBreakPlaceholder = textNode;
    }
    if (storyEditorQuoteBreakPlaceholder) return;
  }
  const container = range.startContainer;
  const trailing = [];
  if (container.nodeType === Node.TEXT_NODE) {
    if (range.startOffset !== container.nodeValue.length) return;
  } else {
    trailing.push(...[...container.childNodes].slice(range.startOffset));
  }
  let node = container;
  while (node !== quote) {
    const parent = node.parentNode;
    if (!parent) return;
    const siblings = [...parent.childNodes];
    trailing.push(...siblings.slice(siblings.indexOf(node) + 1));
    node = parent;
  }
  const isBreak = (candidate) => candidate?.nodeType === Node.ELEMENT_NODE && candidate.tagName === 'BR';
  if (trailing.length < 1 || !trailing.every(isBreak)) return;
  const previousBreak = container.nodeType === Node.ELEMENT_NODE
    ? container.childNodes[range.startOffset - 1] : null;
  if (trailing.length === 1 && !isBreak(previousBreak)) return;
  storyEditorQuoteBreakPlaceholder = trailing[trailing.length - 1];
  if (trailing.length > 1 && !isBreak(previousBreak)) {
    const caret = document.createRange();
    caret.setStartBefore(storyEditorQuoteBreakPlaceholder);
    caret.collapse(true);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(caret);
  }
}

function insertStoryEditorQuoteLineBreak() {
  const editor = document.querySelector('#story-rich-text');
  const selection = getSelection();
  const range = selection?.rangeCount && editor.contains(selection.anchorNode)
    ? selection.getRangeAt(0) : null;
  if (!range || !editor.contains(range.endContainer)) return false;
  const quotes = storyEditorQuoteRootsForRange(range);
  const quote = quotes.length === 1 ? quotes[0] : null;
  if (!quote || !quote.contains(range.startContainer) || !quote.contains(range.endContainer)) return false;
  const result = executeStoryEditorCommand('insertLineBreak');
  if (!result.executed && !result.inputObserved) {
    console.error('Could not insert a line break in the story quotation.');
    showToast('Could not add a line break in the quotation. Try again.');
    return true;
  }
  const updatedSelection = getSelection();
  const updatedRange = updatedSelection?.rangeCount ? updatedSelection.getRangeAt(0) : null;
  if (updatedRange) trackStoryEditorQuoteBreakPlaceholder(updatedRange, quote);
  handleStoryEditorInput({ target: editor });
  saveStoryEditorSelection();
  updateStoryFormatToolbar();
  return true;
}

function updateStoryFormatToolbar() {
  const editor = document.querySelector('#story-rich-text');
  const toolbar = document.querySelector('#story-format-bar');
  const activeSelection = getSelection();
  const range = activeSelection?.rangeCount && editor.contains(activeSelection.anchorNode)
    && editor.contains(activeSelection.focusNode)
    ? activeSelection.getRangeAt(0) : storyEditorSavedRange;
  const states = {};
  ['bold', 'italic', 'underline', 'strikethrough', 'quote'].forEach((format) => {
    states[format] = range && editor.contains(range.startContainer) && editor.contains(range.endContainer)
      ? storyEditorRangeState(range, format) : false;
    const button = toolbar.querySelector(`[data-format="${format}"]`);
    button?.setAttribute('aria-pressed', String(states[format] === true));
  });
  ['size', 'color'].forEach((format) => {
    const value = range && editor.contains(range.startContainer) && editor.contains(range.endContainer)
      ? storyEditorRangeState(range, format) : null;
    const select = document.querySelector(format === 'size' ? '#story-text-size' : '#story-text-color');
    const supported = [...select.options].some((option) => option.value === value);
    select.value = supported ? value : '';
  });
}

function applyStoryTextAppearance(kind, value) {
  const editor = document.querySelector('#story-rich-text');
  restoreStoryEditorSelection();
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) {
    showToast(`Select text to change its ${kind === 'size' ? 'size' : 'color'}.`);
    return;
  }
  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
  const attribute = kind === 'size' ? 'ftSize' : 'ftColor';
  const existing = container?.closest(`span[data-ft-${kind}]`);
  if (existing?.dataset[attribute] === value && existing.contains(range.startContainer) && existing.contains(range.endContainer)) return;
  const pendingId = createId();
  const selector = `span[data-ft-${kind}]`;
  const fragment = storyEditorFormattedSelection(range, kind);
  const styleSpans = [...fragment.querySelectorAll(selector)];
  const topLevelStyleSpans = styleSpans.filter((span) => (
    !styleSpans.some((other) => other !== span && other.contains(span))
  ));
  topLevelStyleSpans.forEach((span) => {
    span.dataset[attribute] = value;
    span.dataset.ftPendingFormat = pendingId;
    span.querySelectorAll(selector).forEach((nested) => {
      delete nested.dataset[attribute];
      if (!nested.dataset.ftSize && !nested.dataset.ftColor && nested.attributes.length === 0) {
        nested.replaceWith(...nested.childNodes);
      }
    });
  });
  const textWalker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  let textNode;
  while ((textNode = textWalker.nextNode())) textNodes.push(textNode);
  textNodes.forEach((textNode) => {
    let ancestor = textNode.parentElement;
    while (ancestor && ancestor !== fragment && !ancestor.matches(selector)) {
      ancestor = ancestor.parentElement;
    }
    if (ancestor) return;
    const wrapper = document.createElement('span');
    wrapper.dataset[attribute] = value;
    wrapper.dataset.ftPendingFormat = pendingId;
    textNode.replaceWith(wrapper);
    wrapper.append(textNode);
  });
  const content = document.createElement('div');
  content.append(fragment);
  const html = content.innerHTML;
  const command = executeStoryEditorCommand('insertHTML', html);
  let inserted = [...editor.querySelectorAll('span[data-ft-pending-format]')]
    .filter((span) => span.dataset.ftPendingFormat === pendingId);
  if (!command.executed) {
    range.deleteContents();
    range.insertNode(document.createRange().createContextualFragment(html));
    inserted = [...editor.querySelectorAll('span[data-ft-pending-format]')]
      .filter((span) => span.dataset.ftPendingFormat === pendingId);
  }
  if (!inserted.length) {
    console.error(`Could not apply the selected story ${kind} formatting.`);
    showToast(`Could not apply text ${kind}. Try selecting the text again.`);
    return;
  }
  inserted.forEach((span) => span.removeAttribute('data-ft-pending-format'));
  selection.removeAllRanges();
  const nextRange = document.createRange();
  nextRange.setStart(inserted[0], 0);
  const last = inserted[inserted.length - 1];
  nextRange.setEnd(last, last.childNodes.length);
  selection.addRange(nextRange);
  storyEditorSavedRange = nextRange.cloneRange();
  if (!command.inputObserved) handleStoryEditorInput({ target: editor });
}

function applyStoryFormat(kind) {
  const editor = document.querySelector('#story-rich-text');
  restoreStoryEditorSelection();
  let inputObserved = false;
  if (kind === 'undo' || kind === 'redo') {
    inputObserved = executeStoryEditorCommand(kind).inputObserved;
  } else if (kind === 'bold' || kind === 'italic' || kind === 'underline' || kind === 'strikethrough') {
    inputObserved = executeStoryEditorCommand(kind === 'strikethrough' ? 'strikeThrough' : kind).inputObserved;
  } else if (kind === 'quote') {
    inputObserved = toggleStoryEditorQuote();
  } else if (kind === 'break') {
    inputObserved = executeStoryEditorCommand('insertHTML', '<hr><p><br></p>').inputObserved;
  } else if (kind === 'chapter') {
    const number = parseStoryChapters(document.querySelector('#story-text').value).length + 1;
    inputObserved = executeStoryEditorCommand('insertHTML', `<h2>Chapter ${number}</h2><p><br></p>`).inputObserved;
  }
  if (!inputObserved) handleStoryEditorInput({ target: editor });
  saveStoryEditorSelection();
}

function jumpToStoryPosition(position, length) {
  const editor = document.querySelector('#story-rich-text');
  const chapters = parseStoryChapters(document.querySelector('#story-text').value);
  const index = chapters.findIndex((chapter) => position >= chapter.start && position <= chapter.end);
  const heading = [...editor.querySelectorAll('h1, h2, h3')].filter((node) => CHAPTER_PATTERN.test(node.textContent || ''))[index];
  if (!heading) {
    editor.focus();
    return;
  }
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(heading);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  heading.scrollIntoView({ block: 'center' });
  storyEditorSavedRange = range.cloneRange();
}

function moveStoryChapter(index, targetIndex) {
  const textarea = document.querySelector('#story-text');
  const text = textarea.value;
  const chapters = parseStoryChapters(text);
  if (!chapters[index] || !chapters[targetIndex] || index === targetIndex) return;
  const preamble = text.slice(0, chapters[0].start).trim();
  const segments = chapters.map((chapter) => text.slice(chapter.start, chapter.end).trim());
  const [moved] = segments.splice(index, 1);
  segments.splice(targetIndex, 0, moved);
  const next = `${[preamble, ...segments].filter(Boolean).join('\n\n')}\n`;
  if (activeStoryChapterIndex === index) activeStoryChapterIndex = targetIndex;
  else if (index < activeStoryChapterIndex && targetIndex >= activeStoryChapterIndex) activeStoryChapterIndex -= 1;
  else if (index > activeStoryChapterIndex && targetIndex <= activeStoryChapterIndex) activeStoryChapterIndex += 1;
  textarea.value = next;
  renderStoryEditorContent(next);
  activeStoryChapterIndex = targetIndex;
  updateStoryChapterMetadata(targetIndex, {});
  const selected = parseStoryChapters(textarea.value)[activeStoryChapterIndex];
  if (selected) jumpToStoryPosition(selected.start, selected.headingLength);
  handleStoryEditorInput({ target: document.querySelector('#story-rich-text') });
}

function storyChapterMetadata(chapters) {
  const stored = normalizeStoryChapterMeta(document.querySelector('#story-chapter-meta-data').value);
  const used = new Set();
  const metadata = chapters.map((chapter, index) => {
    const title = chapter.title.toLowerCase();
    let storedIndex = stored.findIndex((item, candidateIndex) => !used.has(candidateIndex) && item.title.toLowerCase() === title);
    if (storedIndex < 0 && stored.length === chapters.length && stored[index] && !used.has(index)) storedIndex = index;
    if (storedIndex >= 0) used.add(storedIndex);
    return {
      ...(storedIndex >= 0 ? stored[storedIndex] : {}),
      title: chapter.title,
      summary: storedIndex >= 0 ? stored[storedIndex].summary : '',
      status: storedIndex >= 0 ? stored[storedIndex].status : 'draft',
      povCharacterId: storedIndex >= 0 ? stored[storedIndex].povCharacterId : '',
      timelinePoint: storedIndex >= 0 ? stored[storedIndex].timelinePoint : '',
      updatedAt: storedIndex >= 0 ? stored[storedIndex].updatedAt : '',
    };
  });
  document.querySelector('#story-chapter-meta-data').value = JSON.stringify(metadata);
  return metadata;
}

function updateStoryChapterMetadata(index, changes, parsedChapters = null) {
  const chapters = parsedChapters || parseStoryChapters(document.querySelector('#story-text').value);
  if (!chapters[index]) return;
  const metadata = storyChapterMetadata(chapters);
  metadata[index] = {
    ...metadata[index],
    ...changes,
    title: chapters[index].title,
    updatedAt: new Date().toISOString(),
  };
  document.querySelector('#story-chapter-meta-data').value = JSON.stringify(metadata);
}

function formatChapterLastEdited(value) {
  if (!value) return 'Last edited time not recorded yet';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Last edited time not recorded yet' : `Last edited ${date.toLocaleString()}`;
}

function renderStoryChapterDetails(chapters, metadata, placeMap) {
  const details = document.querySelector('#story-chapter-details');
  const summary = document.querySelector('#story-chapter-summary');
  if (!chapters.length) {
    activeStoryChapterIndex = -1;
    details.classList.add('hidden');
    return;
  }
  activeStoryChapterIndex = Math.min(Math.max(activeStoryChapterIndex, 0), chapters.length - 1);
  const index = activeStoryChapterIndex;
  const chapter = chapters[index];
  const chapterMeta = metadata[index];
  const selectedTitle = document.querySelector('#story-chapter-selected-title');
  selectedTitle.textContent = `Chapter ${index + 1} · ${chapter.title}`;
  if (document.activeElement !== summary) summary.value = chapterMeta.summary;
  const timelinePoint = document.querySelector('#story-chapter-timeline-point');
  if (document.activeElement !== timelinePoint) timelinePoint.value = chapterMeta.timelinePoint;
  const status = document.querySelector('#story-chapter-status');
  if (document.activeElement !== status) status.value = chapterMeta.status;

  const pov = document.querySelector('#story-chapter-pov');
  if (document.activeElement !== pov) {
    const selectedPov = chapterMeta.povCharacterId;
    pov.replaceChildren(new Option('No POV character', ''));
    characters.forEach((character) => pov.add(new Option(character.name, character.id)));
    pov.value = characters.some((character) => character.id === selectedPov) ? selectedPov : '';
  }
  const location = document.querySelector('#story-chapter-location');
  if (document.activeElement !== location) {
    const selectedPlaceId = placeMap.find((item) => item.chapter.toLowerCase() === chapter.title.toLowerCase())?.placeId || '';
    location.replaceChildren(new Option('No location', ''));
    places.forEach((place) => location.add(new Option(place.name, place.id)));
    location.value = selectedPlaceId;
  }
  const lastEdited = chapterMeta.updatedAt
    || storyDrafts[activeStoryId]?.updatedAt
    || savedStories.find((story) => story.id === activeStoryId)?.updatedAt
    || '';
  document.querySelector('#story-chapter-last-edited').textContent = formatChapterLastEdited(lastEdited);
  const previousTitle = document.querySelector('#story-previous-summary-title');
  const previousText = document.querySelector('#story-previous-summary-text');
  if (index > 0) {
    previousTitle.textContent = `Chapter ${index} · ${chapters[index - 1].title}`;
    previousText.textContent = metadata[index - 1].summary || 'No summary saved for the previous chapter yet.';
  } else {
    previousTitle.textContent = 'Previous chapter';
    previousText.textContent = 'This is the first chapter.';
  }
  details.classList.remove('hidden');
}

function renderStoryChapters(parsedChapters = null, textValue = null, metadataValue = null, options = {}) {
  const text = textValue === null ? document.querySelector('#story-text').value : textValue;
  const chapters = parsedChapters || parseStoryChapters(text);
  const list = document.querySelector('#story-chapter-list');
  const chapterSelect = document.querySelector('#story-editing-chapter');
  const placeMap = parseStoryChapterPlaces(document.querySelector('#story-chapter-places').value);
  activeStoryChapterIndex = chapters.length ? Math.min(Math.max(activeStoryChapterIndex, 0), chapters.length - 1) : -1;
  const chapterSelectSignature = JSON.stringify(chapters.map((chapter) => chapter.title));
  if (chapterSelect.dataset.chapterSignature !== chapterSelectSignature
    || chapterSelect.options.length !== Math.max(1, chapters.length)) {
    chapterSelect.replaceChildren(...(chapters.length
      ? chapters.map((chapter, index) => new Option(chapter.title, String(index)))
      : [new Option('No chapters in manuscript', '')]));
    chapterSelect.dataset.chapterSignature = chapterSelectSignature;
  }
  chapterSelect.disabled = chapters.length === 0;
  chapterSelect.value = chapters.length ? String(activeStoryChapterIndex) : '';
  const metadata = metadataValue || storyChapterMetadata(chapters);
  renderStoryNoteChapterOptions(chapters);
  const totalWords = Number.isFinite(options.totalWords) ? options.totalWords : countWords(text);
  const averageWords = chapters.length ? Math.round(chapters.reduce((sum, chapter) => sum + chapter.words, 0) / chapters.length) : 0;
  document.querySelector('#story-pacing-summary').textContent = chapters.length
    ? `${chapters.length} chapters · ${totalWords.toLocaleString()} words · ${Math.max(1, Math.ceil(totalWords / 220))} min read · ${averageWords.toLocaleString()} words per chapter on average`
    : `${totalWords.toLocaleString()} words · ${totalWords ? `${Math.max(1, Math.ceil(totalWords / 220))} min read` : 'No reading time yet'}`;
  document.querySelector('#story-chapter-count').textContent = chapters.length
    ? `${chapters.length} chapter${chapters.length === 1 ? '' : 's'}` : 'None yet';
  document.querySelector('#story-chapter-hint').classList.toggle('hidden', chapters.length > 0);
  const signature = JSON.stringify(chapters.map((chapter) => chapter.title));
  const rebuildList = list.dataset.chapterSignature !== signature || list.children.length !== chapters.length;
  if (rebuildList) {
    list.replaceChildren();
    list.dataset.chapterSignature = signature;
    chapters.forEach((chapter, index) => {
      const row = document.createElement('li');
      row.draggable = true;
      row.dataset.chapterIndex = String(index);
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'story-chapter-jump';
      const number = document.createElement('span');
      number.className = 'story-chapter-number';
      const name = document.createElement('strong');
      const meta = document.createElement('span');
      jump.append(number, name, meta);
      jump.addEventListener('click', () => {
        const currentText = document.querySelector('#story-text').value;
        const currentChapters = parseStoryChapters(currentText);
        const currentChapter = currentChapters[index];
        if (!currentChapter) return;
        activeStoryChapterIndex = index;
        updateStoryCounter(currentText, currentChapters);
        renderStoryChapters(currentChapters, currentText, null, { renderContinuity: false });
        jumpToStoryPosition(currentChapter.start, currentChapter.headingLength);
      });
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'story-chapter-move';
      up.textContent = '↑';
      up.addEventListener('click', () => moveStoryChapter(index, index - 1));
      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'story-chapter-move';
      down.textContent = '↓';
      down.addEventListener('click', () => moveStoryChapter(index, index + 1));
      row.addEventListener('dragstart', (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(index));
        row.classList.add('is-dragging');
      });
      row.addEventListener('dragend', () => row.classList.remove('is-dragging'));
      row.addEventListener('dragover', (event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      });
      row.addEventListener('dragenter', (event) => {
        event.preventDefault();
        row.classList.add('is-drop-target');
      });
      row.addEventListener('dragleave', (event) => {
        if (!row.contains(event.relatedTarget)) row.classList.remove('is-drop-target');
      });
      row.addEventListener('drop', (event) => {
        event.preventDefault();
        row.classList.remove('is-drop-target');
        const sourceIndex = Number(event.dataTransfer.getData('text/plain'));
        moveStoryChapter(sourceIndex, index);
      });
      row.append(jump, up, down);
      list.append(row);
    });
  }
  chapters.forEach((chapter, index) => {
    const row = list.children[index];
    const jump = row.querySelector('.story-chapter-jump');
    const [number, name, meta] = jump.children;
    const status = metadata[index].status;
    number.textContent = String(index + 1).padStart(2, '0');
    name.textContent = chapter.title;
    meta.textContent = `${chapter.words.toLocaleString()} words · ${status[0].toUpperCase()}${status.slice(1)}`;
    jump.setAttribute('aria-current', index === activeStoryChapterIndex ? 'true' : 'false');
    const [up, down] = row.querySelectorAll('.story-chapter-move');
    up.disabled = index === 0;
    up.setAttribute('aria-label', `Move ${chapter.title} up`);
    down.disabled = index === chapters.length - 1;
    down.setAttribute('aria-label', `Move ${chapter.title} down`);
  });
  if (chapters.length) document.querySelector('#story-chapters-panel').open = true;
  renderStoryChapterDetails(chapters, metadata, placeMap);
  if (options.renderContinuity !== false) renderStoryContinuity(chapters, placeMap);
  if (storyEditingMode === 'scene') renderStorySceneManager(chapters);
}

function syncCinemaSceneChapterRecords(chapters) {
  const existing = cinemaSceneOrganization.chapters;
  const used = new Set();
  const current = chapters.map((chapter, index) => {
    let recordIndex = existing.findIndex((item, candidateIndex) => (
      !used.has(candidateIndex) && item.title.toLocaleLowerCase() === chapter.title.toLocaleLowerCase()
    ));
    if (recordIndex < 0 && existing.length === chapters.length && existing[index] && !used.has(index)) {
      recordIndex = index;
    }
    if (recordIndex >= 0) used.add(recordIndex);
    const record = recordIndex >= 0 ? existing[recordIndex] : { id: createId(), scenes: [] };
    return { ...record, title: chapter.title };
  });
  const archived = existing.filter((item, index) => !used.has(index));
  cinemaSceneOrganization = normalizeCinemaSceneOrganization({
    ...cinemaSceneOrganization,
    projectId: activeProjectId,
    storyId: activeStoryId,
    chapters: [...current, ...archived],
  }, activeProjectId, activeStoryId);
}

function currentCinemaSceneChapter() {
  return cinemaSceneOrganization.chapters.find((item) => (
    item.title.toLocaleLowerCase() === parseStoryChapters(document.querySelector('#story-text').value)
      [activeStoryChapterIndex]?.title.toLocaleLowerCase()
  )) || null;
}

function selectedCinemaScene() {
  return currentCinemaSceneChapter()?.scenes.find((scene) => scene.id === activeStorySceneId) || null;
}

function persistCinemaSceneOrganization() {
  const organizations = readStorage(CINEMA_SCENES_KEY, {});
  const next = organizations && typeof organizations === 'object' && !Array.isArray(organizations)
    ? { ...organizations } : {};
  const normalized = normalizeCinemaSceneOrganization(cinemaSceneOrganization, activeProjectId, activeStoryId);
  normalized.projectId = activeProjectId;
  normalized.storyId = activeStoryId;
  next[activeStoryId] = normalized;
  if (!writeStorage(CINEMA_SCENES_KEY, next)) {
    document.querySelector('#story-scene-save-status').textContent = 'Scene changes could not be saved.';
    showToast('Could not save scene presentation data. Your browser storage may be full.');
    return false;
  }
  cinemaSceneOrganization = normalized;
  document.querySelector('#story-scene-save-status').textContent = 'Scene changes saved separately from chapter text.';
  scheduleFolderBackup();
  return true;
}

function loadCinemaSceneOrganization(storyId) {
  const organizations = readStorage(CINEMA_SCENES_KEY, {});
  const record = organizations && typeof organizations === 'object' && !Array.isArray(organizations)
    ? organizations[storyId] : null;
  const normalized = normalizeCinemaSceneOrganization(record, activeProjectId, storyId);
  cinemaSceneOrganization = normalized.projectId && normalized.projectId !== activeProjectId
    ? normalizeCinemaSceneOrganization({}, activeProjectId, storyId)
    : normalized;
  activeStorySceneId = '';
}

function storySceneImageChoices() {
  const choices = new Map();
  const add = (label, source) => {
    const image = typeof source === 'string' ? source.trim() : '';
    if (image && image.length <= MAX_IMAGE_DATA_URL_LENGTH && validImageSource(image) && !choices.has(image)) {
      choices.set(image, label);
    }
  };
  places.forEach((place) => add(`Location · ${place.name}`, place.image));
  characters.forEach((character) => {
    add(`Character · ${character.name} · portrait`, character.avatar);
    add(`Character · ${character.name} · cover`, character.cover);
  });
  add('Story cover', document.querySelector('#story-image-url').value);
  const saved = savedStories.find((story) => story.id === activeStoryId);
  add('Story cover', saved?.image);
  return [...choices.entries()];
}

function storyCharacterAppearanceChoices(characterId) {
  const character = characters.find((item) => item.id === characterId);
  if (!character) return [];
  const defaultSource = character.avatar && validImageSource(character.avatar)
    ? character.avatar
    : character.cover && validImageSource(character.cover) ? character.cover : '';
  const choices = [];
  const seen = new Set(defaultSource ? [defaultSource] : []);
  const add = (label, source) => {
    const image = typeof source === 'string' ? source.trim() : '';
    if (!image || image.length > MAX_IMAGE_DATA_URL_LENGTH || !validImageSource(image) || seen.has(image)) return;
    seen.add(image);
    choices.push([image, label]);
  };
  add('Profile cover', character.cover);
  (character.gallery || '').split(/\r?\n/).forEach((source, index) => {
    add(`Gallery image ${index + 1}`, source);
  });
  return choices;
}

function selectedStoryContentBlock(scene = selectedCinemaScene()) {
  return scene?.blocks.find((block) => block.id === activeStoryContentBlockId) || null;
}

function renderLiveStoryScenePreview(scene = selectedCinemaScene()) {
  const preview = document.querySelector('#story-scene-live-preview');
  if (!preview) return;
  if (!scene) {
    preview.textContent = 'Select or add a scene to preview it here.';
    return;
  }
  if (!window.FictionCinemaReader?.renderScenePreview) {
    const storyDialog = document.querySelector('#story-dialog');
    if (!storyDialog.open || storyEditingMode !== 'scene') {
      preview.textContent = 'Select or add a scene to preview it here.';
      return;
    }
    preview.textContent = 'Loading FictionCinema preview…';
    ensureCinemaReader().then(() => renderLiveStoryScenePreview(scene)).catch((error) => {
      console.error('FictionCinema could not load the scene preview.', error);
      preview.textContent = 'Live preview could not be loaded. Try again after checking your connection.';
      showToast('FictionCinema preview could not be loaded.');
    });
    return;
  }
  const chapterTitle = currentCinemaSceneChapter()?.title || '';
  const chapterPlaceId = parseStoryChapterPlaces(document.querySelector('#story-chapter-places').value)
    .find((entry) => entry.chapter.toLocaleLowerCase() === chapterTitle.toLocaleLowerCase())?.placeId;
  window.FictionCinemaReader.renderScenePreview(preview, {
    scene,
    chapterTitle,
    defaultLocation: places.find((place) => place.id === chapterPlaceId) || null,
    characters,
    places,
  });
}

function renderStoryContentBlocks(scene) {
  const list = document.querySelector('#story-scene-block-list');
  const editor = document.querySelector('#story-scene-block-editor');
  const blocks = scene?.blocks || [];
  list.replaceChildren();
  document.querySelector('#story-scene-timeline-empty').classList.toggle('hidden', Boolean(blocks.length));
  document.querySelector('#story-scene-block-count').textContent =
    `${blocks.length} block${blocks.length === 1 ? '' : 's'}`;
  document.querySelectorAll('[data-story-block-add]').forEach((button) => {
    button.disabled = !scene || blocks.length >= 200;
  });
  if (!blocks.some((block) => block.id === activeStoryContentBlockId)) {
    activeStoryContentBlockId = blocks[0]?.id || '';
  }
  blocks.forEach((block, index) => {
    const row = document.createElement('li');
    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'story-scene-block-select';
    select.dataset.blockType = block.type;
    select.setAttribute('aria-current', block.id === activeStoryContentBlockId ? 'true' : 'false');
    const typeLabel = ({
      narration: 'Narration',
      dialogue: 'Dialogue',
      thought: 'Inner thought',
      visual: 'Visual change',
      character: 'Character presentation',
    })[block.type] || 'Scene block';
    const characterName = characters.find((character) => character.id === block.characterId)?.name
      || (block.characterId ? 'Unavailable character' : '');
    const detail = block.type === 'visual'
      ? [block.locationId ? places.find((place) => place.id === block.locationId)?.name : '',
        block.backgroundSource || block.clearBackground ? 'Background' : ''].filter(Boolean).join(' · ')
      : block.type === 'character'
        ? [characterName, block.action].filter(Boolean).join(' · ')
        : block.type === 'dialogue' || block.type === 'thought'
          ? [characterName, block.text].filter(Boolean).join(' · ')
          : block.text;
    const summary = typeof detail === 'string' ? detail.replace(/\s+/g, ' ').trim().slice(0, 64) : '';
    select.textContent = `${index + 1}. ${typeLabel}${summary ? ` · ${summary}` : ''}`;
    select.setAttribute('aria-label', `Select block ${index + 1}: ${typeLabel}${summary ? `, ${summary}` : ''}`);
    select.addEventListener('click', () => {
      activeStoryContentBlockId = block.id;
      renderStoryContentBlocks(scene);
      renderLiveStoryScenePreview(scene);
    });
    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'story-scene-block-move';
    up.textContent = '↑';
    up.disabled = index === 0;
    up.setAttribute('aria-label', `Move block ${index + 1} up`);
    up.addEventListener('click', () => moveStoryContentBlock(index, -1));
    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'story-scene-block-move';
    down.textContent = '↓';
    down.disabled = index === blocks.length - 1;
    down.setAttribute('aria-label', `Move block ${index + 1} down`);
    down.addEventListener('click', () => moveStoryContentBlock(index, 1));
    row.append(select, up, down);
    list.append(row);
  });

  const block = selectedStoryContentBlock(scene);
  editor.classList.toggle('hidden', !block);
  document.querySelector('#story-scene-properties-empty').classList.toggle('hidden', Boolean(block));
  if (!block) return;
  const typeSelect = document.querySelector('#story-scene-block-type');
  typeSelect.value = block.type;
  const characterField = document.querySelector('#story-scene-block-character-field');
  const characterActionField = document.querySelector('#story-scene-block-character-action-field');
  const appearanceField = document.querySelector('#story-scene-block-appearance-field');
  const expressionField = document.querySelector('#story-scene-block-expression-field');
  const positionField = document.querySelector('#story-scene-block-position-field');
  const textField = document.querySelector('#story-scene-block-text-field');
  const locationField = document.querySelector('#story-scene-block-location-field');
  const backgroundField = document.querySelector('#story-scene-block-background-field');
  document.querySelector('#story-scene-block-text-group').classList.toggle('hidden', !['narration', 'dialogue', 'thought'].includes(block.type));
  document.querySelector('#story-scene-block-character-group').classList.toggle('hidden', !['dialogue', 'thought', 'character'].includes(block.type));
  document.querySelector('#story-scene-block-visual-group').classList.toggle('hidden', block.type !== 'visual');
  const needsCharacter = ['dialogue', 'thought', 'character'].includes(block.type);
  const isVisual = block.type === 'visual';
  const actionSelect = document.querySelector('#story-scene-block-character-action');
  actionSelect.value = block.action || 'show';
  const showsAppearance = block.type === 'dialogue'
    || (block.type === 'character' && ['show', 'expression'].includes(actionSelect.value));
  const showsPosition = block.type === 'dialogue'
    || (block.type === 'character' && ['show', 'position'].includes(actionSelect.value));
  characterActionField.classList.toggle('hidden', block.type !== 'character');
  appearanceField.classList.toggle('hidden', !showsAppearance);
  positionField.classList.toggle('hidden', !showsPosition);
  characterField.classList.toggle('hidden', !needsCharacter);
  textField.classList.toggle('hidden', isVisual || block.type === 'character');
  locationField.classList.toggle('hidden', !isVisual);
  backgroundField.classList.toggle('hidden', !isVisual);
  document.querySelector('#story-scene-block-text-label').textContent = ({
    narration: 'Narration text',
    dialogue: 'Dialogue text',
    thought: 'Thought text',
  })[block.type] || 'Text';
  const textInput = document.querySelector('#story-scene-block-text');
  if (document.activeElement !== textInput) textInput.value = block.text;

  const characterSelect = document.querySelector('#story-scene-block-character');
  characterSelect.replaceChildren(new Option('Select a character', ''));
  characters.forEach((character) => characterSelect.add(new Option(character.name, character.id)));
  if (block.characterId && !characters.some((character) => character.id === block.characterId)) {
    characterSelect.add(new Option('Unavailable character (reference preserved)', block.characterId));
  }
  characterSelect.value = block.characterId;

  const appearanceSelect = document.querySelector('#story-scene-block-appearance');
  appearanceSelect.replaceChildren(
    new Option(block.type === 'dialogue' ? 'Keep current appearance' : 'Use current appearance', ''),
    new Option('Default portrait', '__default__'),
  );
  const appearanceChoices = storyCharacterAppearanceChoices(block.characterId);
  appearanceChoices.forEach(([source, label]) => appearanceSelect.add(new Option(label, source)));
  if (block.portraitSource && block.portraitSource !== '__default__'
    && ![...appearanceSelect.options].some((option) => option.value === block.portraitSource)) {
    appearanceSelect.add(new Option('Saved image (no longer in profile)', block.portraitSource));
  }
  appearanceSelect.value = block.portraitSource;
  const hasAlternateAppearance = Boolean(block.portraitSource && block.portraitSource !== '__default__');
  expressionField.classList.toggle('hidden', !showsAppearance || !hasAlternateAppearance);
  const expressionInput = document.querySelector('#story-scene-block-expression');
  if (document.activeElement !== expressionInput) expressionInput.value = block.expression || '';
  document.querySelector('#story-scene-block-position').value = block.position || '';

  const locationSelect = document.querySelector('#story-scene-block-location');
  locationSelect.replaceChildren(
    new Option('Keep current location', ''),
    new Option('Clear location', '__clear__'),
  );
  places.forEach((place) => locationSelect.add(new Option(place.name, place.id)));
  if (block.locationId && !places.some((place) => place.id === block.locationId)) {
    locationSelect.add(new Option('Unavailable location (reference preserved)', block.locationId));
  }
  locationSelect.value = block.clearLocation ? '__clear__' : block.locationId;

  const backgroundSelect = document.querySelector('#story-scene-block-background');
  backgroundSelect.replaceChildren(
    new Option('Keep current background', ''),
    new Option('Clear background', '__clear__'),
  );
  storySceneImageChoices().forEach(([source, label]) => backgroundSelect.add(new Option(label, source)));
  if (block.backgroundSource && ![...backgroundSelect.options].some((option) => option.value === block.backgroundSource)) {
    backgroundSelect.add(new Option('Unavailable image reference (preserved)', block.backgroundSource));
  }
  backgroundSelect.value = block.clearBackground ? '__clear__' : block.backgroundSource;
}

function normalizeStoryContentBlockOrder(scene) {
  scene.blocks = scene.blocks.map((block, index) => ({ ...block, order: index + 1 }));
}

function moveStoryContentBlock(index, direction) {
  const scene = selectedCinemaScene();
  const target = index + direction;
  if (!scene || target < 0 || target >= scene.blocks.length) return;
  [scene.blocks[index], scene.blocks[target]] = [scene.blocks[target], scene.blocks[index]];
  normalizeStoryContentBlockOrder(scene);
  persistCinemaSceneOrganization();
  renderStorySceneManager();
}

function addStoryContentBlock(type) {
  const scene = selectedCinemaScene();
  if (!scene || scene.blocks.length >= 200 || !['narration', 'dialogue', 'thought', 'visual', 'character'].includes(type)) return;
  const block = {
    id: createId(),
    type,
    order: scene.blocks.length + 1,
    text: '',
    characterId: '',
    action: 'show',
    expression: '',
    portraitSource: '',
    position: '',
    locationId: '',
    backgroundSource: '',
    clearLocation: false,
    clearBackground: false,
  };
  scene.blocks.push(block);
  activeStoryContentBlockId = block.id;
  persistCinemaSceneOrganization();
  renderStorySceneManager();
  if (type === 'character') document.querySelector('#story-scene-block-character').focus();
  else if (type !== 'visual') document.querySelector('#story-scene-block-text').focus();
}

function updateSelectedStoryContentBlock(changes) {
  const block = selectedStoryContentBlock();
  if (!block) return;
  Object.assign(block, changes);
  persistCinemaSceneOrganization();
  renderLiveStoryScenePreview();
}

function previewStoryScene() {
  const scene = selectedCinemaScene();
  const chapter = currentCinemaSceneChapter();
  if (!scene || !chapter) return;
  if (!window.FictionCinemaReader?.previewScene) {
    ensureCinemaReader().then(() => previewStoryScene()).catch((error) => {
      console.error('FictionCinema could not load the scene preview.', error);
      showToast('Scene preview could not be loaded. Try again after checking your connection.');
    });
    return;
  }
  window.FictionCinemaReader.previewScene({
    storyId: activeStoryId,
    storyTitle: document.querySelector('#story-title').value.trim() || 'Untitled story',
    chapterTitle: chapter.title,
    scene,
    characters,
    places,
  });
}

function renderStorySceneManager(chapters = parseStoryChapters(document.querySelector('#story-text').value)) {
  const list = document.querySelector('#story-scene-list');
  syncCinemaSceneChapterRecords(chapters);
  const chapter = currentCinemaSceneChapter();
  const selectedScene = chapter?.scenes.find((item) => item.id === activeStorySceneId)
    || chapter?.scenes[0] || null;
  if (selectedScene) {
    activeStorySceneId = selectedScene.id;
    if (!selectedScene.blocks.some((block) => block.id === activeStoryContentBlockId)) {
      activeStoryContentBlockId = selectedScene.blocks[0]?.id || '';
    }
  } else {
    activeStoryContentBlockId = '';
  }
  const addButton = document.querySelector('#story-scene-add');
  const details = document.querySelector('#story-scene-details');
  const chapterSelect = document.querySelector('#story-scene-chapter');
  const locationSelect = document.querySelector('#story-scene-location');
  const backgroundSelect = document.querySelector('#story-scene-background');
  const titleInput = document.querySelector('#story-scene-title');
  const descriptionInput = document.querySelector('#story-scene-description');
  list.replaceChildren();
  document.querySelector('#story-scene-count').textContent = chapter
    ? `${chapter.scenes.length} scene${chapter.scenes.length === 1 ? '' : 's'}`
    : 'No chapter';
  document.querySelector('#story-scene-empty').classList.toggle('hidden', Boolean(chapter?.scenes.length));
  addButton.disabled = !chapters.length;
  chapterSelect.replaceChildren(...chapters.map((item, index) => new Option(`Chapter ${index + 1} · ${item.title}`, item.title)));
  if (chapter && !chapters.some((item) => item.title === chapter.title)) chapterSelect.add(new Option(chapter.title, chapter.title));
  chapterSelect.value = chapters[activeStoryChapterIndex]?.title || '';
  if (chapter) {
    chapter.scenes.forEach((item, index) => {
      const row = document.createElement('li');
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'story-scene-select';
      select.dataset.sceneId = item.id;
      select.setAttribute('aria-current', item.id === activeStorySceneId ? 'true' : 'false');
      select.textContent = `Scene ${String(index + 1).padStart(2, '0')} · ${item.title}`;
      select.addEventListener('click', () => {
        activeStorySceneId = item.id;
        renderStorySceneManager(chapters);
      });
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'story-scene-move';
      up.textContent = '↑';
      up.disabled = index === 0;
      up.setAttribute('aria-label', `Move ${item.title} up`);
      up.addEventListener('click', () => moveStoryScene(index, -1));
      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'story-scene-move';
      down.textContent = '↓';
      down.disabled = index === chapter.scenes.length - 1;
      down.setAttribute('aria-label', `Move ${item.title} down`);
      down.addEventListener('click', () => moveStoryScene(index, 1));
      row.append(select, up, down);
      list.append(row);
    });
  }
  details.classList.toggle('hidden', !selectedScene);
  chapterSelect.disabled = !selectedScene;
  if (!selectedScene) {
    activeStoryContentBlockId = '';
    renderStoryContentBlocks(null);
    renderLiveStoryScenePreview(null);
    return;
  }
  if (document.activeElement !== titleInput) titleInput.value = selectedScene.title;
  if (document.activeElement !== descriptionInput) descriptionInput.value = selectedScene.description;
  chapterSelect.value = chapter?.title || '';
  locationSelect.replaceChildren(new Option('No location', ''));
  places.forEach((place) => locationSelect.add(new Option(place.name, place.id)));
  if (selectedScene.locationId && !places.some((place) => place.id === selectedScene.locationId)) {
    locationSelect.add(new Option('Missing location (select to clear)', selectedScene.locationId));
  }
  locationSelect.value = selectedScene.locationId;
  backgroundSelect.replaceChildren(new Option('Use selected location image', ''));
  storySceneImageChoices().forEach(([source, label]) => backgroundSelect.add(new Option(label, source)));
  if (selectedScene.backgroundSource && ![...backgroundSelect.options].some((option) => option.value === selectedScene.backgroundSource)) {
    backgroundSelect.add(new Option('Saved image reference', selectedScene.backgroundSource));
  }
  backgroundSelect.value = selectedScene.backgroundSource;
  const location = places.find((item) => item.id === selectedScene.locationId);
  const locationInfo = document.querySelector('#story-scene-location-info');
  locationInfo.textContent = location
    ? `${location.name}${location.description ? ` · ${location.description}` : ''}${location.image ? ' · Location image available' : ' · No location image'}`
    : selectedScene.locationId ? 'The linked location is no longer available.' : 'No location assigned.';
  renderStoryContentBlocks(selectedScene);
  renderLiveStoryScenePreview(selectedScene);
}

function normalizeCinemaSceneOrder(chapter) {
  chapter.scenes = chapter.scenes.map((scene, index) => ({ ...scene, order: index + 1 }));
}

function moveStoryScene(index, direction) {
  const chapter = currentCinemaSceneChapter();
  const target = index + direction;
  if (!chapter || target < 0 || target >= chapter.scenes.length) return;
  [chapter.scenes[index], chapter.scenes[target]] = [chapter.scenes[target], chapter.scenes[index]];
  normalizeCinemaSceneOrder(chapter);
  persistCinemaSceneOrganization();
  renderStorySceneManager();
}

function addStoryScene() {
  const chapters = parseStoryChapters(document.querySelector('#story-text').value);
  const chapter = currentCinemaSceneChapter();
  if (!chapters.length || !chapter) return;
  const scene = {
    id: createId(),
    title: `Scene ${String(chapter.scenes.length + 1).padStart(2, '0')}`,
    order: chapter.scenes.length + 1,
    locationId: '',
    backgroundSource: '',
    description: '',
    blocks: [],
  };
  chapter.scenes.push(scene);
  activeStorySceneId = scene.id;
  persistCinemaSceneOrganization();
  renderStorySceneManager(chapters);
  document.querySelector('#story-scene-title').focus();
  document.querySelector('#story-scene-title').select();
}

function updateSelectedStoryScene(changes) {
  const scene = selectedCinemaScene();
  if (!scene) return;
  Object.assign(scene, changes);
  if (!persistCinemaSceneOrganization()) return;
  if (changes.title !== undefined) {
    const button = [...document.querySelectorAll('#story-scene-list [data-scene-id]')]
      .find((item) => item.dataset.sceneId === scene.id);
    if (button) button.textContent = `Scene ${String(scene.order).padStart(2, '0')} · ${scene.title}`;
  }
  renderLiveStoryScenePreview(scene);
}

function reassignStoryScene(title) {
  const currentChapter = currentCinemaSceneChapter();
  const targetChapter = cinemaSceneOrganization.chapters.find((item) => item.title === title);
  const scene = selectedCinemaScene();
  if (!currentChapter || !targetChapter || !scene || currentChapter === targetChapter) return;
  currentChapter.scenes = currentChapter.scenes.filter((item) => item.id !== scene.id);
  normalizeCinemaSceneOrder(currentChapter);
  scene.order = targetChapter.scenes.length + 1;
  targetChapter.scenes.push(scene);
  activeStoryChapterIndex = parseStoryChapters(document.querySelector('#story-text').value)
    .findIndex((item) => item.title === targetChapter.title);
  persistCinemaSceneOrganization();
  renderStoryChapters(null, null, null, { renderContinuity: false });
}

function parseStoryChapterPlaces(value) {
  let list = value;
  if (typeof list === 'string') {
    try { list = JSON.parse(list || '[]'); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, 100).filter((item) => item && typeof item.chapter === 'string' && typeof item.placeId === 'string')
    .map((item) => ({ chapter: item.chapter.trim().slice(0, 100), placeId: item.placeId.trim().slice(0, 100) }))
    .filter((item) => item.chapter && item.placeId && places.some((place) => place.id === item.placeId));
}

function storySnapshotsForChapters(character, chapters) {
  return parseCharacterSnapshots(character.snapshots).map((snapshot, sourceIndex) => ({
    ...snapshot,
    sourceIndex,
    chapterIndex: chapters.findIndex((chapter) => {
      const when = snapshot.when.trim().toLowerCase();
      const title = chapter.title.trim().toLowerCase();
      return when === title || when.startsWith(`${title} ·`) || when.startsWith(`${title} -`) || when.startsWith(`${title}:`);
    }),
  })).filter((snapshot) => snapshot.chapterIndex >= 0)
    .sort((a, b) => a.chapterIndex - b.chapterIndex || a.sourceIndex - b.sourceIndex);
}

function snapshotForStoryChapter(snapshots, chapterIndex) {
  const latest = (key) => snapshots.filter((snapshot) => snapshot.chapterIndex <= chapterIndex && snapshot[key]).at(-1)?.[key] || '';
  return { location: latest('location'), availability: latest('availability') };
}

function parseStoryTimelinePoint(value) {
  const point = value.trim();
  const date = point.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (date) {
    const parsedDate = new Date(`${point}T00:00:00Z`);
    if (!Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === point) {
      return Number(date[1]) + (Number(date[2]) - 1) / 12 + (Number(date[3]) - 1) / 365;
    }
    return null;
  }
  const year = point.match(/^(?:year\s+)?(\d{1,6})\s*(BCE?|CE|AD)?$/i);
  if (!year) return null;
  const numericYear = Number(year[1]);
  return /^(?:bc|bce)$/i.test(year[2] || '') ? -numericYear : numericYear;
}

function parseContinuityAge(value) {
  const age = value.match(/^\s*(\d{1,3})(?:\s*(?:years?|yo|y\/o)(?:\s*old)?)?\s*$/i);
  return age ? Number(age[1]) : null;
}

function normalizeContinuityLocation(value) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/^(?:the|a|an)\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function continuityNameDistance(left, right, limit) {
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    let minimum = row;
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      current[column] = Math.min(current[column - 1] + 1, previous[column] + 1, previous[column - 1] + cost);
      minimum = Math.min(minimum, current[column]);
    }
    if (minimum > limit) return limit + 1;
    previous = current;
  }
  return previous[right.length];
}

function similarStoryPlaceName(location) {
  const normalized = normalizeContinuityLocation(location);
  if (normalized.length < 6) return null;
  const limit = normalized.length >= 10 ? 2 : 1;
  let best = null;
  let bestDistance = limit + 1;
  let tied = false;
  places.forEach((place) => {
    const candidate = normalizeContinuityLocation(place.name);
    if (!candidate || candidate === normalized) return;
    const distance = continuityNameDistance(normalized, candidate, limit);
    if (distance < bestDistance) {
      best = place;
      bestDistance = distance;
      tied = false;
    } else if (distance === bestDistance) tied = true;
  });
  return bestDistance <= limit && !tied ? best : null;
}

function renderStoryContinuity(chapters, placeMap) {
  const checker = document.querySelector('#story-continuity-checker');
  const summary = document.querySelector('#story-continuity-summary');
  checker.replaceChildren();
  const metadata = storyChapterMetadata(chapters);
  const snapshots = new Map(characters.map((character) => [character.id, storySnapshotsForChapters(character, chapters)]));
  const timelinePoints = metadata.map((chapter) => parseStoryTimelinePoint(chapter.timelinePoint));
  const linkedCharacterIds = new Set([...document.querySelectorAll('#story-characters input:checked')].map((input) => input.value));
  const warnings = [];
  const warningKeys = new Set();
  const storyReferenceIds = new Set();
  const addWarning = (key, message) => {
    if (warningKeys.has(key)) return;
    warningKeys.add(key);
    warnings.push(message);
  };
  let previousDatedChapter = null;
  chapters.forEach((chapter, index) => {
    const content = document.querySelector('#story-text').value.slice(chapter.start + chapter.headingLength, chapter.end);
    const mentions = findCharacterMentions(content);
    const mentionedIds = new Set(mentions.map(({ character }) => character.id));
    const references = new Map(mentions.map(({ character }) => [character.id, character]));
    const povCharacter = characters.find((character) => character.id === metadata[index].povCharacterId);
    if (povCharacter) references.set(povCharacter.id, povCharacter);
    const placeId = placeMap.find((item) => item.chapter.toLowerCase() === chapter.title.toLowerCase())?.placeId;
    const scenePlace = places.find((place) => place.id === placeId);
    const timelinePoint = timelinePoints[index];
    if (timelinePoint !== null) {
      if (previousDatedChapter && timelinePoint < previousDatedChapter.point) {
        addWarning(`timeline:${index}`, `“${chapter.title}” is dated ${metadata[index].timelinePoint}, before the previous dated chapter “${previousDatedChapter.title}” (${previousDatedChapter.label}).`);
      }
      previousDatedChapter = { point: timelinePoint, title: chapter.title, label: metadata[index].timelinePoint };
    }
    references.forEach((character) => {
      storyReferenceIds.add(character.id);
      const state = snapshotForStoryChapter(snapshots.get(character.id) || [], index);
      if (!linkedCharacterIds.has(character.id)) {
        const referenceKind = mentionedIds.has(character.id) ? '@mentioned' : 'set as the POV character';
        addWarning(`${index}:${character.id}:unlinked`, `${character.name} is ${referenceKind} in “${chapter.title}” but is not linked in this story’s cast.`);
      }
      if (state.availability === 'dead') {
        addWarning(`${index}:${character.id}:dead`, `${character.name} is used in “${chapter.title}” but their latest snapshot marks them dead.`);
      } else if (state.availability === 'absent') {
        addWarning(`${index}:${character.id}:absent`, `${character.name} is used in “${chapter.title}” but their latest snapshot marks them absent.`);
      }
      if (scenePlace && state.location && normalizeContinuityLocation(state.location) !== normalizeContinuityLocation(scenePlace.name)) {
        addWarning(`${index}:${character.id}:place:${state.location.toLowerCase()}`, `${character.name} is in “${chapter.title}” at ${scenePlace.name}, but their latest snapshot places them at ${state.location}.`);
      }
    });
  });
  characters.forEach((character) => {
    if (!storyReferenceIds.has(character.id)) return;
    const characterSnapshots = snapshots.get(character.id) || [];
    const ageByChapter = new Map();
    characterSnapshots.forEach((snapshot) => {
      const age = parseContinuityAge(snapshot.age);
      if (age !== null) ageByChapter.set(snapshot.chapterIndex, { age, title: chapters[snapshot.chapterIndex].title });
      if (snapshot.location) {
        const suggestedPlace = similarStoryPlaceName(snapshot.location);
        if (suggestedPlace) {
          addWarning(`${character.id}:${snapshot.chapterIndex}:place-name:${snapshot.location.toLowerCase()}`,
            `${character.name}’s snapshot calls a location “${snapshot.location}”, close to the project place “${suggestedPlace.name}”. Check for a place-name variation.`);
        }
      }
    });
    const agePoints = [...ageByChapter.entries()].sort(([a], [b]) => a - b);
    agePoints.forEach(([chapterIndex, point], index) => {
      if (!index) return;
      const [previousChapterIndex, previous] = agePoints[index - 1];
      const ageChange = point.age - previous.age;
      if (ageChange < 0) {
        addWarning(`${character.id}:${previousChapterIndex}:${chapterIndex}:age-order`,
          `${character.name}’s snapshot age goes from ${previous.age} in “${previous.title}” to ${point.age} in “${point.title}”.`);
        return;
      }
      const previousTime = timelinePoints[previousChapterIndex];
      const currentTime = timelinePoints[chapterIndex];
      if (previousTime === null || currentTime === null || currentTime < previousTime) return;
      const elapsedYears = currentTime - previousTime;
      const minimumChange = Math.max(0, Math.floor(elapsedYears) - 1);
      const maximumChange = Math.floor(elapsedYears) + 1;
      if (ageChange < minimumChange || ageChange > maximumChange) {
        addWarning(`${character.id}:${previousChapterIndex}:${chapterIndex}:age-time`,
          `${character.name}’s age changes from ${previous.age} to ${point.age} across ${previous.title} (${metadata[previousChapterIndex].timelinePoint}) and ${point.title} (${metadata[chapterIndex].timelinePoint}). Check the timeline or snapshots.`);
      }
    });
  });
  if (!chapters.length) {
    checker.textContent = 'Add chapter headings (## Chapter name) to assign scene places and run continuity checks.';
    summary.classList.add('hidden');
    return;
  }
  if (!warnings.length) {
    checker.textContent = 'No possible continuity conflicts found. Add in-world time and character snapshots with age, location, or availability for more useful checks.';
    summary.classList.add('hidden');
    return;
  }
  const heading = document.createElement('strong');
  heading.textContent = `${warnings.length} continuity warning${warnings.length === 1 ? '' : 's'}`;
  const list = document.createElement('ul');
  warnings.forEach((warning) => {
    const item = document.createElement('li');
    item.textContent = warning;
    list.append(item);
  });
  checker.append(heading, list);
  summary.textContent = `${warnings.length} continuity warning${warnings.length === 1 ? '' : 's'} — review the Chapters panel.`;
  summary.classList.remove('hidden');
}

function recordStoryVersion(story, label = '') {
  const list = storyVersions[story.id] || [];
  const latest = list[0];
  if (latest && latest.title === story.title && latest.text === story.text) return;
  if (story.id === activeStoryId) storyCompareSelection = [];
  const entry = { at: story.updatedAt || new Date().toISOString(), title: story.title, text: story.text, label };
  storyVersions[story.id] = [entry, ...list].slice(0, MAX_STORY_VERSIONS);
  if (!writeStorage(STORY_VERSIONS_KEY, storyVersions)) {
    storyVersions[story.id] = storyVersions[story.id].slice(0, 3);
    if (!writeStorage(STORY_VERSIONS_KEY, storyVersions)) {
      storyVersions[story.id] = list;
      showToast('Saved, but version history is full. Older snapshots were kept as they were.');
    }
  }
}

function renderStoryHistory() {
  const versions = storyVersions[activeStoryId] || [];
  const list = document.querySelector('#story-history-list');
  const comparison = document.querySelector('#story-history-comparison');
  list.replaceChildren();
  document.querySelector('#story-history-count').textContent = versions.length
    ? `${versions.length} saved` : 'None yet';
  versions.forEach((version, index) => {
    const row = document.createElement('li');
    const info = document.createElement('span');
    info.className = 'story-history-info';
    const when = document.createElement('strong');
    const date = new Date(version.at);
    when.textContent = version.at && !Number.isNaN(date.getTime()) ? date.toLocaleString() : 'Earlier version';
    const detail = document.createElement('span');
    detail.textContent = [
      `${countWords(version.text).toLocaleString()} words`,
      version.label || (index === 0 ? 'Latest save' : ''),
    ].filter(Boolean).join(' · ');
    info.append(when, detail);
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'button button-quiet story-history-restore';
    restore.textContent = 'Restore';
    restore.addEventListener('click', () => restoreStoryVersion(index));
    const compare = document.createElement('button');
    compare.type = 'button';
    compare.className = 'button button-quiet story-history-compare';
    const selected = storyCompareSelection.includes(index);
    compare.textContent = selected ? 'Selected' : 'Compare';
    compare.setAttribute('aria-pressed', String(selected));
    compare.addEventListener('click', () => {
      if (storyCompareSelection.includes(index)) {
        storyCompareSelection = storyCompareSelection.filter((item) => item !== index);
      } else {
        if (storyCompareSelection.length === 2) storyCompareSelection.shift();
        storyCompareSelection.push(index);
      }
      renderStoryHistory();
    });
    row.append(info, compare, restore);
    list.append(row);
  });
  comparison.replaceChildren();
  comparison.classList.toggle('hidden', storyCompareSelection.length === 0);
  comparison.classList.toggle('is-pair', storyCompareSelection.length === 2);
  if (storyCompareSelection.length === 1) {
    comparison.textContent = 'Select one more version to compare.';
  } else if (storyCompareSelection.length === 2) {
    const selectedVersions = storyCompareSelection.map((index) => versions[index]).filter(Boolean);
    if (selectedVersions.length === 2) {
      selectedVersions.forEach((version) => {
        const panel = document.createElement('article');
        panel.className = 'story-history-compare-version';
        const heading = document.createElement('h4');
        const date = new Date(version.at);
        heading.textContent = `${version.title || 'Untitled story'} · ${version.at && !Number.isNaN(date.getTime()) ? date.toLocaleString() : 'Earlier version'}`;
        const body = document.createElement('pre');
        body.textContent = version.text;
        panel.append(heading, body);
        comparison.append(panel);
      });
    }
  }
}

function updateStorySaveStatus(state) {
  const status = document.querySelector('#story-save-status');
  const labels = {
    unsaved: 'Unsaved changes',
    saving: 'Saving changes…',
    saved: storyDrafts[activeStoryId] ? 'Draft autosaved' : 'Story saved',
  };
  status.dataset.saveState = state;
  status.textContent = labels[state] || labels.unsaved;
}

function restoreStoryVersion(index) {
  const version = (storyVersions[activeStoryId] || [])[index];
  if (!version) return;
  const current = currentStoryDraft();
  if (current.title === version.title && current.text === version.text) {
    showToast('The editor already has that version.');
    return;
  }
  if (savedStories.some((story) => story.id === activeStoryId) && (current.text.trim() || current.title)) {
    recordStoryVersion(current, 'Before restore');
  }
  document.querySelector('#story-title').value = version.title;
  document.querySelector('#story-text').value = version.text;
  renderStoryEditorContent(version.text);
  handleStoryEditorInput({ target: document.querySelector('#story-rich-text') });
  renderStoryHistory();
  showToast('Version restored in the editor. Save to keep it, or Discard changes to go back.');
}

function updateStoryCounter(text = '', chapters = parseStoryChapters(text)) {
  const chapter = chapters[activeStoryChapterIndex];
  const chapterCount = chapter ? chapter.words : chapters.length ? 0 : countWords(text);
  const totalCount = chapters.length ? countStoryGoalWords(text) : countWords(text);
  const counter = document.querySelector('#story-word-count');
  const chapterLabel = chapter ? chapter.title : 'Current chapter';
  document.querySelector('#story-chapter-word-count').textContent =
    `${chapterLabel}: ${chapterCount.toLocaleString()} word${chapterCount === 1 ? '' : 's'}`;
  document.querySelector('#story-total-word-count').textContent =
    `Story total: ${totalCount.toLocaleString()} word${totalCount === 1 ? '' : 's'}`;
  const extras = [];
  if (writingPreferences.wordCount === 'words-characters' || writingPreferences.wordCount === 'all') {
    extras.push(`${text.length.toLocaleString()} / ${STORY_CHARACTER_LIMIT.toLocaleString()} characters`);
  }
  if (writingPreferences.wordCount === 'words-reading-time' || writingPreferences.wordCount === 'all') {
    const minutes = totalCount ? Math.max(1, Math.ceil(totalCount / 220)) : 0;
    extras.push(`${minutes} min read`);
  }
  document.querySelector('#story-word-count-extras').textContent = extras.join(' · ');
  counter.classList.toggle('is-near-limit', text.length >= Math.floor(STORY_CHARACTER_LIMIT * .9));
  const hasText = Boolean(text.trim());
  document.querySelectorAll('#story-starters [data-starter]').forEach((button) => {
    button.disabled = hasText;
  });
  return totalCount;
}

function renderStoryNoteChapterOptions(chapters) {
  const select = document.querySelector('#story-note-chapter');
  const signature = JSON.stringify(chapters.map((chapter) => chapter.title));
  if (select.dataset.chapterSignature === signature) return;
  const previous = select.value;
  select.replaceChildren(new Option('Use cursor chapter', ''), new Option('No chapter', '__general__'));
  chapters.forEach((chapter) => select.add(new Option(chapter.title, chapter.title)));
  select.dataset.chapterSignature = signature;
  if (previous === '__general__' || chapters.some((chapter) => chapter.title === previous)) select.value = previous;
}

function syncStoryChapterFromCaret() {
  const editor = document.querySelector('#story-rich-text');
  const selection = getSelection();
  if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) return;
  const chapterIndex = [...editor.querySelectorAll('h1, h2, h3')]
    .filter((heading) => CHAPTER_PATTERN.test(heading.textContent || ''))
    .filter((heading) => heading.contains(selection.anchorNode) || heading === selection.anchorNode
      || Boolean(heading.compareDocumentPosition(selection.anchorNode) & Node.DOCUMENT_POSITION_FOLLOWING)).length - 1;
  if (chapterIndex < 0 || chapterIndex === activeStoryChapterIndex) return;
  activeStoryChapterIndex = chapterIndex;
  const text = document.querySelector('#story-text').value;
  const chapters = parseStoryChapters(text);
  updateStoryCounter(text, chapters);
  renderStoryChapters(chapters, text, null, { renderContinuity: false });
}

function normalizeWritingGoals(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const rawTarget = Number(source.target);
  const days = source.days && typeof source.days === 'object' && !Array.isArray(source.days) ? source.days : {};
  const normalizedDays = {};
  Object.entries(days).slice(-400).forEach(([date, count]) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Number(count)) && Number(count) > 0) {
      normalizedDays[date] = Math.min(1_000_000, Math.floor(Number(count)));
    }
  });
  return {
    target: Number.isFinite(rawTarget) ? Math.min(20000, Math.max(50, Math.round(rawTarget))) : 500,
    days: normalizedDays,
  };
}

function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function writingStreak() {
  const today = new Date();
  const todayKey = localDateKey(today);
  const targetDate = writingGoals.days[todayKey] >= writingGoals.target ? 0
    : writingGoals.days[localDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))] >= writingGoals.target ? 1 : -1;
  if (targetDate < 0) return 0;
  let streak = 0;
  for (let offset = targetDate; offset < 400; offset += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    if ((writingGoals.days[localDateKey(date)] || 0) < writingGoals.target) break;
    streak += 1;
  }
  return streak;
}

function renderWritingGoal() {
  const todayWords = writingGoals.days[localDateKey()] || 0;
  const target = writingGoals.target;
  const progress = Math.min(100, Math.round((todayWords / target) * 100));
  const bar = document.querySelector('#story-goal-progress');
  document.querySelector('#story-writing-goal-label').textContent = todayWords >= target ? 'Daily writing goal complete!' : 'Today’s writing goal';
  document.querySelector('#story-writing-streak').textContent = `${writingStreak()} day streak`;
  document.querySelector('#story-writing-goal-count').textContent = `${todayWords.toLocaleString()} / ${target.toLocaleString()} words today`;
  document.querySelector('#story-daily-target').value = String(target);
  document.querySelector('#settings-writing-goal').value = String(target);
  document.querySelector('#story-goal-progress-fill').style.width = `${progress}%`;
  bar.setAttribute('aria-valuemax', String(target));
  bar.setAttribute('aria-valuenow', String(Math.min(todayWords, target)));
}

function recordStoryWords(words) {
  if (words === 0) return;
  const today = localDateKey();
  const previous = writingGoals.days[today] || 0;
  const updated = Math.min(1_000_000, Math.max(0, previous + words));
  if (updated) writingGoals.days[today] = updated;
  else delete writingGoals.days[today];
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 400);
  const cutoffKey = localDateKey(cutoff);
  Object.keys(writingGoals.days).forEach((date) => {
    if (date < cutoffKey) delete writingGoals.days[date];
  });
  if (!writeStorage(WRITING_GOALS_KEY, writingGoals)) {
    if (previous) writingGoals.days[today] = previous;
    else delete writingGoals.days[today];
    showToast('Writing progress could not be saved. Your browser storage may be full.');
    renderWritingGoal();
    return;
  }
  scheduleFolderBackup();
  renderWritingGoal();
}

function setWritingGoalTarget(value) {
  if (!Number.isFinite(value) || value < 50 || value > 20000) {
    showToast('Choose a daily target from 50 to 20,000 words.');
    renderWritingGoal();
    return;
  }
  const previousTarget = writingGoals.target;
  writingGoals.target = Math.round(value / 50) * 50;
  if (!writeStorage(WRITING_GOALS_KEY, writingGoals)) {
    writingGoals.target = previousTarget;
    showToast('Your writing target could not be saved. Your browser storage may be full.');
    renderWritingGoal();
    return;
  }
  scheduleFolderBackup();
  renderWritingGoal();
}

function renderStoryNotesAndTodos(story = {}) {
  const notes = normalizeStoryNotes(story.notes);
  const todos = normalizeStoryTodos(story.todos);
  document.querySelector('#story-notes-data').value = JSON.stringify(notes);
  document.querySelector('#story-todos-data').value = JSON.stringify(todos);
  const notesList = document.querySelector('#story-notes-list');
  notesList.replaceChildren();
  notes.forEach((note) => {
    const item = document.createElement('li');
    const content = document.createElement('div');
    content.className = 'story-note-content';
    const text = document.createElement('span');
    text.textContent = note.text;
    content.append(text);
    if (note.quote) {
      const quote = document.createElement('blockquote');
      quote.textContent = note.quote;
      content.append(quote);
    }
    if (note.chapter) {
      const chapter = document.createElement('button');
      chapter.type = 'button';
      chapter.className = 'story-note-chapter';
      chapter.textContent = note.chapter;
      chapter.addEventListener('click', () => {
        const textarea = document.querySelector('#story-text');
        const chapters = parseStoryChapters(textarea.value);
        const chapterIndex = chapters.findIndex((entry) => entry.title === note.chapter);
        if (chapterIndex < 0) {
          showToast('That chapter heading no longer exists.');
          return;
        }
        activeStoryChapterIndex = chapterIndex;
        renderStoryChapters(chapters, textarea.value, null, { renderContinuity: false });
        updateStoryCounter(textarea.value, chapters);
        const target = chapters[chapterIndex];
        jumpToStoryPosition(target.start, target.headingLength);
      });
      content.append(chapter);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove note: ${note.text}`);
    remove.addEventListener('click', () => {
      document.querySelector('#story-notes-data').value = JSON.stringify(notes.filter((entry) => entry.id !== note.id));
      renderStoryNotesAndTodos({ notes: document.querySelector('#story-notes-data').value, todos: document.querySelector('#story-todos-data').value });
      handleStoryEditorInput();
    });
    item.append(content, remove);
    notesList.append(item);
  });

  const todoList = document.querySelector('#story-todos-list');
  todoList.replaceChildren();
  todos.forEach((todo) => {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = todo.done;
    const text = document.createElement('span');
    text.textContent = todo.text;
    label.append(checkbox, text);
    checkbox.addEventListener('change', () => {
      const updated = todos.map((entry) => entry.id === todo.id ? { ...entry, done: checkbox.checked } : entry);
      document.querySelector('#story-todos-data').value = JSON.stringify(updated);
      renderStoryNotesAndTodos({ notes: document.querySelector('#story-notes-data').value, todos: updated });
      handleStoryEditorInput();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove task: ${todo.text}`);
    remove.addEventListener('click', () => {
      const updated = todos.filter((entry) => entry.id !== todo.id);
      document.querySelector('#story-todos-data').value = JSON.stringify(updated);
      renderStoryNotesAndTodos({ notes: document.querySelector('#story-notes-data').value, todos: updated });
      handleStoryEditorInput();
    });
    item.append(label, remove);
    todoList.append(item);
  });
  const remaining = todos.filter((todo) => !todo.done).length;
  document.querySelector('#story-todo-count').textContent = `${remaining} task${remaining === 1 ? '' : 's'} left`;
}

function openCharacterEditorFromStory() {
  storyToResumeAfterCharacterCreate = activeStoryId;
  handleStoryEditorInput();
  document.querySelector('#story-dialog').close();
  window.setTimeout(() => {
    const characters = document.querySelector('#characters');
    setActiveNavigation('characters');
    characters.scrollIntoView({ behavior: getMotionScrollBehavior() });
    document.querySelector('#character-new-button').click();
  }, 0);
}

function renderStoryCharacterPicker(selectedIds = []) {
  const picker = document.querySelector('#story-characters');
  picker.replaceChildren();
  if (!characters.length) {
    const hint = document.createElement('p');
    hint.className = 'story-picker-empty';
    hint.textContent = 'Create a character, then return here to connect them to this story.';
    const create = document.createElement('button');
    create.className = 'button button-outline story-picker-create';
    create.type = 'button';
    create.textContent = '＋ Create a character';
    create.addEventListener('click', openCharacterEditorFromStory);
    picker.append(hint, create);
    return;
  }
  characters.forEach((character) => {
    const chip = document.createElement('label');
    chip.className = 'story-character-chip';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = character.id;
    input.checked = selectedIds.includes(character.id);
    const name = document.createElement('span');
    name.textContent = character.name;
    chip.append(input, name);
    picker.append(chip);
  });
}

function insertStoryStarter(key) {
  const textarea = document.querySelector('#story-text');
  if (!STORY_STARTERS[key] || textarea.value.trim()) return;
  textarea.value = STORY_STARTERS[key];
  renderStoryEditorContent(textarea.value);
  handleStoryEditorInput({ target: document.querySelector('#story-rich-text') });
  document.querySelector('#story-rich-text').focus();
}

function renderStoryTemplatePreview(templateId) {
  const template = STORY_TEMPLATES[templateId];
  const preview = document.querySelector('#story-template-preview');
  const applyButton = document.querySelector('#story-template-apply');
  applyButton.disabled = !template;
  applyButton.textContent = template ? `Apply ${document.querySelector('#story-template-select').selectedOptions[0].textContent} template` : 'Apply template';
  preview.classList.toggle('hidden', !template);
  if (!template) return;
  document.querySelector('#story-template-description').textContent = template.description;
  [
    ['#story-template-characters', template.characters],
    ['#story-template-structure', template.structure],
    ['#story-template-chapters', template.chapters],
  ].forEach(([selector, items]) => {
    const list = document.querySelector(selector);
    list.replaceChildren(...items.map((item) => {
      const entry = document.createElement('li');
      entry.textContent = item;
      return entry;
    }));
  });
}

function applyStoryTemplate() {
  const select = document.querySelector('#story-template-select');
  const template = STORY_TEMPLATES[select.value];
  if (!template) {
    showToast('Choose a story template first.');
    select.focus();
    return;
  }
  const textarea = document.querySelector('#story-text');
  if (textarea.value.trim() && !window.confirm('Replace the current story text with this template outline? Your title and story details will stay as they are.')) return;
  const headingPrefix = writingPreferences.chapterFormat === 'markdown-h1' ? '# '
    : writingPreferences.chapterFormat === 'plain' ? '' : '## ';
  textarea.value = template.chapters.map((chapter, index) => `${headingPrefix}Chapter ${index + 1} · ${chapter}`).join('\n\n');
  renderStoryEditorContent(textarea.value);
  handleStoryEditorInput({ target: document.querySelector('#story-rich-text') });
  document.querySelector('#story-chapters-panel').open = true;
  document.querySelector('#story-rich-text').focus();
  showToast(`${select.selectedOptions[0].textContent} outline added. Add your title and start writing.`);
}

let discardArmTimer = 0;
function disarmStoryDiscard() {
  window.clearTimeout(discardArmTimer);
  const button = document.querySelector('#story-discard');
  button.classList.remove('is-armed');
  const saved = savedStories.some((story) => story.id === activeStoryId);
  button.textContent = saved ? 'Discard changes' : 'Discard draft';
}

function discardStoryChanges() {
  const id = activeStoryId;
  const button = document.querySelector('#story-discard');
  const dialog = document.querySelector('#story-dialog');
  const saved = savedStories.some((story) => story.id === id);
  const current = currentStoryDraft();
  const hasDraft = Boolean(storyDrafts[id]);
  const hasContent = hasDraft || current.title || current.text.trim() || current.image;
  if (saved && !hasDraft) {
    showToast('No unsaved changes to discard.');
    return;
  }
  if (!saved && !hasContent) {
    dialog.close();
    return;
  }
  if (!button.classList.contains('is-armed')) {
    button.classList.add('is-armed');
    button.textContent = 'Click again to confirm';
    discardArmTimer = window.setTimeout(disarmStoryDiscard, 3500);
    return;
  }
  cancelStoryDraftSave();
  const nextDrafts = { ...storyDrafts };
  delete nextDrafts[id];
  if (!writeStorage(STORY_DRAFTS_KEY, nextDrafts)) {
    showToast('Could not discard this draft. Your browser storage may be unavailable.');
    return;
  }
  delete storyDrafts[id];
  if (saved) {
    openStoryEditor(id, storyReturnFocus);
    showToast('Changes discarded. Showing your last saved version.');
  } else {
    dialog.close();
    showToast('Draft discarded.');
  }
}

var storyViewTimer = 0;
var storyContinuityTimer = 0;
const STORY_EDITOR_VIEW_DELAY = 300;
const STORY_CONTINUITY_DELAY = 700;
const storyChaptersNeedingTimestamp = new Set();
let storyMentionMatches = [];
let storyMentionActiveIndex = 0;
let storyMentionDismissed = false;
let storyPeekKind = 'character';
let storyCompareSelection = [];

function storyMentionCaretRect(editor) {
  const selection = getSelection();
  if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0).cloneRange();
  range.collapse(true);
  let rect = range.getBoundingClientRect();
  if (rect.height > 0) return rect;
  const node = selection.anchorNode;
  if (node.nodeType === Node.TEXT_NODE && selection.anchorOffset > 0) {
    range.setStart(node, selection.anchorOffset - 1);
    range.setEnd(node, selection.anchorOffset);
  } else if (node.nodeType === Node.ELEMENT_NODE && selection.anchorOffset > 0) {
    range.selectNodeContents(node.childNodes[selection.anchorOffset - 1]);
  } else {
    return node.parentElement?.getBoundingClientRect() || editor.getBoundingClientRect();
  }
  rect = range.getBoundingClientRect();
  return rect.height > 0 ? {
    left: rect.right,
    right: rect.right,
    top: rect.top,
    bottom: rect.bottom,
    height: rect.height,
  } : editor.getBoundingClientRect();
}

function positionStoryMentionSuggestions() {
  const editor = document.querySelector('#story-rich-text');
  const suggestions = document.querySelector('#story-mention-suggestions');
  if (suggestions.classList.contains('hidden')) return;
  const composer = editor.closest('.story-compose-main');
  const caret = storyMentionCaretRect(editor);
  if (!composer || !caret) return;
  const visualViewport = window.visualViewport;
  const viewportLeft = visualViewport?.offsetLeft || 0;
  const viewportTop = visualViewport?.offsetTop || 0;
  const viewportWidth = visualViewport?.width || document.documentElement.clientWidth;
  const viewportHeight = visualViewport?.height || window.innerHeight;
  const margin = 8;
  const gap = 6;
  const composerRect = composer.getBoundingClientRect();
  const contentLeft = composerRect.left + composer.clientLeft;
  const contentTop = composerRect.top + composer.clientTop;
  const leftLimit = Math.max(contentLeft + margin, viewportLeft + margin);
  const rightLimit = Math.min(
    contentLeft + composer.clientWidth - margin,
    viewportLeft + viewportWidth - margin,
  );
  const rightSpace = Math.max(0, rightLimit - caret.left);
  const leftSpace = Math.max(0, caret.left - leftLimit - gap);
  const placeRight = rightSpace >= Math.min(250, rightLimit - leftLimit) || rightSpace >= leftSpace;
  const width = Math.max(0, Math.min(250, placeRight ? rightSpace : leftSpace));
  suggestions.style.width = `${width}px`;
  suggestions.style.maxHeight = `${Math.min(190, viewportHeight * 0.35)}px`;
  const naturalHeight = suggestions.getBoundingClientRect().height;
  const below = Math.max(0, viewportTop + viewportHeight - margin - caret.bottom - gap);
  const above = Math.max(0, caret.top - gap - viewportTop - margin);
  const placeAbove = below < Math.min(naturalHeight, 100) && above > below;
  const availableHeight = placeAbove ? above : below;
  suggestions.style.maxHeight = `${Math.max(32, Math.min(190, viewportHeight * 0.35, availableHeight))}px`;
  const box = suggestions.getBoundingClientRect();
  const desiredLeft = placeRight ? caret.left : caret.left - box.width - gap;
  const left = Math.max(leftLimit, Math.min(desiredLeft, rightLimit - box.width));
  const top = placeAbove ? caret.top - gap - box.height : caret.bottom + gap;
  const clampedTop = Math.max(
    viewportTop + margin,
    Math.min(top, viewportTop + viewportHeight - box.height - margin),
  );
  suggestions.style.left = `${left - contentLeft + composer.scrollLeft}px`;
  suggestions.style.top = `${clampedTop - contentTop + composer.scrollTop}px`;
}

window.addEventListener('resize', positionStoryMentionSuggestions, { passive: true });
document.addEventListener('scroll', positionStoryMentionSuggestions, true);
window.visualViewport?.addEventListener('resize', positionStoryMentionSuggestions, { passive: true });
window.visualViewport?.addEventListener('scroll', positionStoryMentionSuggestions, { passive: true });

function storyMentionTextBeforeCaret(editor, selection) {
  if (selection.anchorNode?.nodeType !== Node.TEXT_NODE) return '';
  let block = selection.anchorNode.parentElement;
  while (block && block !== editor && !/^(P|H1|H2|H3|LI|BLOCKQUOTE)$/.test(block.tagName)) {
    block = block.parentElement;
  }
  if (!block || block === editor) {
    block = selection.anchorNode;
  }
  if (block.nodeType === Node.TEXT_NODE) {
    const end = selection.anchorOffset;
    return block.nodeValue.slice(Math.max(0, end - 62), end);
  }
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      return node.nodeType === Node.TEXT_NODE || node.tagName === 'BR'
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  let beforeCaret = '';
  let node;
  while ((node = walker.nextNode())) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      beforeCaret = `${beforeCaret}\n`.slice(-62);
      continue;
    }
    const end = node === selection.anchorNode ? selection.anchorOffset : node.nodeValue.length;
    const start = Math.max(0, end - 62);
    beforeCaret = `${beforeCaret}${node.nodeValue.slice(start, end)}`.slice(-62);
    if (node === selection.anchorNode) return beforeCaret;
  }
  return '';
}

function renderStoryMentionSuggestions() {
  const editor = document.querySelector('#story-rich-text');
  const suggestions = document.querySelector('#story-mention-suggestions');
  if (storyMentionDismissed) {
    storyMentionMatches = [];
    suggestions.classList.add('hidden');
    return;
  }
  const selection = getSelection();
  if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) {
    suggestions.classList.add('hidden');
    return;
  }
  const beforeCaret = storyMentionTextBeforeCaret(editor, selection);
  const mentionStart = beforeCaret.lastIndexOf('@');
  if (mentionStart < 0 || (mentionStart > 0 && /[\w@]/.test(beforeCaret[mentionStart - 1]))) {
    storyMentionMatches = [];
    suggestions.classList.add('hidden');
    return;
  }
  const query = beforeCaret.slice(mentionStart + 1);
  if (/[\r\n]/.test(query) || query.length > 60) {
    storyMentionMatches = [];
    suggestions.classList.add('hidden');
    return;
  }
  const normalizedQuery = query.trim().toLowerCase();
  const matches = characters
    .filter((character) => !normalizedQuery || character.name.toLowerCase().includes(normalizedQuery))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(normalizedQuery)) - Number(a.name.toLowerCase().startsWith(normalizedQuery))
      || a.name.localeCompare(b.name))
    .slice(0, 7);
  const sameMatches = matches.length === storyMentionMatches.length
    && matches.every((character, index) => (
      character.id === storyMentionMatches[index].id && character.name === storyMentionMatches[index].name
    ));
  storyMentionMatches = matches;
  storyMentionActiveIndex = 0;
  if (!storyMentionMatches.length) {
    suggestions.classList.add('hidden');
    return;
  }
  if (!sameMatches) {
    suggestions.replaceChildren();
    storyMentionMatches.forEach((character, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'story-mention-option';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(index === storyMentionActiveIndex));
      option.textContent = character.name;
      option.addEventListener('mousedown', (event) => event.preventDefault());
      option.addEventListener('click', () => insertStoryMention(character));
      suggestions.append(option);
    });
  } else {
    [...suggestions.querySelectorAll('.story-mention-option')].forEach((option, index) => {
      option.setAttribute('aria-selected', String(index === storyMentionActiveIndex));
    });
  }
  suggestions.classList.remove('hidden');
  positionStoryMentionSuggestions();
}

function insertStoryMention(character) {
  const editor = document.querySelector('#story-rich-text');
  restoreStoryEditorSelection();
  const selection = getSelection();
  if (!selection?.rangeCount) return;
  const caretRange = selection.getRangeAt(0);
  const beforeRange = caretRange.cloneRange();
  beforeRange.selectNodeContents(editor);
  beforeRange.setEnd(caretRange.startContainer, caretRange.startOffset);
  const beforeCaret = beforeRange.toString();
  const mentionStart = beforeCaret.lastIndexOf('@');
  if (mentionStart < 0) return;
  const query = beforeCaret.slice(mentionStart);
  const range = caretRange.cloneRange();
  if (range.startContainer.nodeType !== Node.TEXT_NODE
    || range.startOffset < query.length) return;
  range.setStart(range.startContainer, range.startOffset - query.length);
  range.deleteContents();
  const inserted = document.createTextNode(`@${character.name} `);
  range.insertNode(inserted);
  range.setStartAfter(inserted);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  storyMentionDismissed = true;
  handleStoryEditorInput({ target: editor });
}

function renderStoryPeekList() {
  const list = document.querySelector('#story-peek-list');
  const items = storyPeekKind === 'character' ? characters : storyPeekKind === 'place' ? places : worldEntries;
  list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'story-picker-empty';
    empty.textContent = storyPeekKind === 'character' ? 'No characters to preview yet.'
      : storyPeekKind === 'place' ? 'No places to preview yet.' : 'No world entries to preview yet.';
    list.append(empty);
    return;
  }
  items.forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'story-peek-item';
    button.textContent = item.name || 'Untitled';
    button.addEventListener('click', () => renderStoryPeekDetail(storyPeekKind, item.id));
    list.append(button);
  });
}

function renderStoryPeekDetail(kind, id) {
  const detail = document.querySelector('#story-peek-detail');
  const item = (kind === 'character' ? characters : kind === 'place' ? places : worldEntries).find((entry) => entry.id === id);
  detail.replaceChildren();
  if (!item) {
    detail.textContent = 'This item is no longer available.';
    return;
  }
  const heading = document.createElement('strong');
  heading.textContent = item.name || 'Untitled';
  detail.append(heading);
  const values = kind === 'character'
    ? [item.role, item.age && `Age: ${item.age}`, item.species && `Species: ${item.species}`, item.description, item.goal && `Goal: ${item.goal}`, item.secret && `Secret: ${item.secret}`]
    : kind === 'place'
      ? [PLACE_KINDS[item.kind] || item.kind, item.summary, item.description, item.atmosphere && `Atmosphere: ${item.atmosphere}`]
      : [WORLD_ENTRY_CATEGORIES[item.category] || 'World entry', item.summary, item.description, item.details, item.tags.length && `Tags: ${item.tags.join(', ')}`];
  values.filter(Boolean).forEach((value) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = value;
    detail.append(paragraph);
  });
  if (kind === 'character') {
    const snapshots = parseCharacterSnapshots(item.snapshots);
    const latest = snapshots.at(-1);
    if (latest) {
      const state = document.createElement('p');
      state.textContent = [latest.when, latest.location && `At: ${latest.location}`, latest.availability && `Availability: ${latest.availability}`,
        latest.knowledge && `Knows: ${latest.knowledge}`, latest.trust && `Trusts: ${latest.trust}`].filter(Boolean).join(' · ');
      detail.append(state);
    }
  }
}

function showStoryPeek(kind, id) {
  const dialog = document.querySelector('#story-dialog');
  const editorVisible = dialog.open && !document.querySelector('#story-form').classList.contains('hidden');
  if (!editorVisible) {
    if (dialog.open && previewFromEditor) {
      previewFromEditor = false;
      setStoryDialogMode('edit');
    } else if (!dialog.open) {
      openStoryEditor(previewStoryId);
    } else {
      openStoryEditor(activeStoryId);
    }
  }
  const content = document.querySelector('#story-peek-content');
  const toggle = document.querySelector('#story-peek-toggle');
  content.classList.remove('hidden');
  document.querySelector('#story-peek-panel').classList.add('is-expanded');
  toggle.textContent = 'Close';
  toggle.setAttribute('aria-expanded', 'true');
  storyPeekKind = kind;
  document.querySelectorAll('[data-peek-kind]').forEach((button) => {
    button.classList.toggle('active', button.dataset.peekKind === kind);
  });
  renderStoryPeekList();
  renderStoryPeekDetail(kind, id);
}

function renderStoryEditorViews() {
  storyViewTimer = 0;
  const text = document.querySelector('#story-text').value;
  const chapters = parseStoryChapters(text);
  activeStoryChapterIndex = chapters.length
    ? Math.min(Math.max(activeStoryChapterIndex, 0), chapters.length - 1)
    : -1;
  let metadata = null;
  if (storyChaptersNeedingTimestamp.size) {
    metadata = storyChapterMetadata(chapters);
    storyChaptersNeedingTimestamp.forEach((index) => {
      if (!chapters[index]) return;
      metadata[index] = {
        ...metadata[index],
        title: chapters[index].title,
        updatedAt: new Date().toISOString(),
      };
    });
    storyChaptersNeedingTimestamp.clear();
    document.querySelector('#story-chapter-meta-data').value = JSON.stringify(metadata);
  }
  const words = updateStoryCounter(text, chapters);
  if (words !== lastStoryWordCount) recordStoryWords(words - lastStoryWordCount);
  lastStoryWordCount = words;
  renderStoryChapters(chapters, text, metadata, { renderContinuity: false, totalWords: words });
}

function flushStoryEditorViews() {
  if (!storyViewTimer) return;
  window.clearTimeout(storyViewTimer);
  renderStoryEditorViews();
}

function renderStoryEditorContinuity() {
  storyContinuityTimer = 0;
  const dialog = document.querySelector('#story-dialog');
  if (!dialog.open || document.querySelector('#story-form').classList.contains('hidden')) return;
  const text = document.querySelector('#story-text').value;
  const chapters = parseStoryChapters(text);
  renderStoryContinuity(chapters, parseStoryChapterPlaces(document.querySelector('#story-chapter-places').value));
}

function flushStoryEditorContinuity() {
  if (!storyContinuityTimer) return;
  window.clearTimeout(storyContinuityTimer);
  renderStoryEditorContinuity();
}

function scheduleStoryEditorViews() {
  window.clearTimeout(storyViewTimer);
  storyViewTimer = window.setTimeout(renderStoryEditorViews, STORY_EDITOR_VIEW_DELAY);
}

function scheduleStoryEditorContinuity() {
  window.clearTimeout(storyContinuityTimer);
  storyContinuityTimer = window.setTimeout(renderStoryEditorContinuity, STORY_CONTINUITY_DELAY);
}

function handleStoryEditorInput(event) {
  if (convertingStoryMarkdown && event?.target?.id === 'story-rich-text') return;
  const storyTextInput = document.querySelector('#story-text');
  if (event?.target?.id === 'story-rich-text') storyTextInput.value = serializeStoryEditor();
  const storyText = storyTextInput.value;
  const overLimit = storyText.length > STORY_CHARACTER_LIMIT;
  storyTextInput.setCustomValidity('');
  if (overLimit && !storyEditorOverLimit) {
    showToast(`This story exceeds the ${STORY_CHARACTER_LIMIT.toLocaleString()}-character limit. The extra text was not removed.`);
  }
  storyEditorOverLimit = overLimit;
  if (event?.target?.id === 'story-rich-text') {
    storyMentionDismissed = false;
    const editor = event.target;
    const selection = getSelection();
    const headings = [...editor.querySelectorAll('h1, h2, h3')].filter((heading) => CHAPTER_PATTERN.test(heading.textContent || ''));
    let chapterIndex = -1;
    if (selection?.rangeCount && editor.contains(selection.anchorNode)) {
      chapterIndex = headings.filter((heading) => {
        const relation = heading.compareDocumentPosition(selection.anchorNode);
        return heading.contains(selection.anchorNode) || heading === selection.anchorNode
          || Boolean(relation & Node.DOCUMENT_POSITION_FOLLOWING);
      }).length - 1;
    }
    if (chapterIndex >= 0 && chapterIndex < headings.length) {
      activeStoryChapterIndex = chapterIndex;
      storyChaptersNeedingTimestamp.add(chapterIndex);
    }
  }
  if (!event || event.target?.id === 'story-rich-text') renderStoryMentionSuggestions();
  const targetId = event?.target?.id || '';
  if (!event || targetId === 'story-rich-text' || targetId === 'story-text' || targetId.startsWith('story-chapter-')) {
    scheduleStoryEditorViews();
  }
  if (!event || targetId === 'story-rich-text' || targetId === 'story-text'
    || ['story-chapter-timeline-point', 'story-chapter-status', 'story-chapter-pov', 'story-chapter-location'].includes(targetId)
    || event.target?.closest('#story-characters, #story-places')) {
    scheduleStoryEditorContinuity();
  }
  if (!overLimit) saveStoryDraft();
}

function handleStoryImageUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > MAX_IMAGE_UPLOAD_BYTES) {
    showToast('Choose a valid image that is 5 MB or smaller. You can also paste an image link.');
    event.target.value = '';
    return;
  }
  const input = event.target;
  resizeStoryImage(file).then((dataUrl) => {
    document.querySelector('#story-image-url').value = dataUrl;
    syncStoryImageChip();
    handleStoryEditorInput();
  }).catch(() => showToast('Could not read that image. Try another file or paste an image link.'))
    .finally(() => { input.value = ''; });
}

function imageHasTransparency(image) {
  const probe = document.createElement('canvas');
  probe.width = 48;
  probe.height = 48;
  const context = probe.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, 48, 48);
  const pixels = context.getImageData(0, 0, 48, 48).data;
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] < 250) return true;
  }
  return false;
}

function resizeStoryImage(file, maxSide = 1400, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.addEventListener('load', () => {
      URL.revokeObjectURL(url);
      if (!image.naturalWidth || !image.naturalHeight) { reject(new Error('Unreadable image')); return; }
      let keepAlpha = false;
      try { keepAlpha = /^image\/(png|webp|gif)$/.test(file.type) && imageHasTransparency(image); } catch { keepAlpha = false; }
      const limit = keepAlpha ? Math.min(maxSide, 1000) : maxSide;
      const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!keepAlpha) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality));
    });
    image.addEventListener('error', () => { URL.revokeObjectURL(url); reject(new Error('Unreadable image')); });
    image.src = url;
  });
}

function currentDialogueDraft() {
  return {
    id: document.querySelector('#dialogue-draft-id').value || createId(),
    title: document.querySelector('#dialogue-title').value.trim().slice(0, 100),
    participantIds: [...document.querySelectorAll('#dialogue-character-list input:checked')].map((input) => input.value),
    context: document.querySelector('#dialogue-context').value.trim().slice(0, 700),
    text: document.querySelector('#dialogue-text').value.slice(0, 15000),
    storyId: document.querySelector('#dialogue-story').value,
    updatedAt: new Date().toISOString(),
  };
}

function dialogueStories() {
  const stories = new Map(savedStories.map((story) => [story.id, story]));
  Object.values(storyDrafts).forEach((draft) => stories.set(draft.id, { ...draft, isDraft: true }));
  return [...stories.values()].sort((first, second) => (first.title || '').localeCompare(second.title || ''));
}

function dialoguePassage(draft) {
  return [
    `**${draft.title}**`,
    draft.context ? `> **Emotional context:** ${draft.context.replace(/\r?\n/g, ' ')}` : '',
    draft.text.trim(),
  ].filter(Boolean).join('\n\n');
}

function renderDialogueCharacters(selectedIds = []) {
  const list = document.querySelector('#dialogue-character-list');
  list.replaceChildren();
  if (!characters.length) {
    const empty = document.createElement('p');
    empty.className = 'dialogue-empty-hint';
    empty.textContent = 'Add characters in Characters to include them here.';
    list.append(empty);
    renderDialogueSpeakerChoices();
    return;
  }
  characters.forEach((character) => {
    const label = document.createElement('label');
    label.className = 'dialogue-character-option';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = character.id;
    checkbox.checked = selectedIds.includes(character.id);
    const name = document.createElement('span');
    name.textContent = character.name;
    label.append(checkbox, name);
    list.append(label);
  });
  renderDialogueSpeakerChoices();
}

function renderDialogueSpeakerChoices() {
  const select = document.querySelector('#dialogue-speaker-select');
  const insertButton = document.querySelector('#dialogue-insert-speaker');
  const help = document.querySelector('#dialogue-speaker-help');
  const selectedIds = new Set([...document.querySelectorAll('#dialogue-character-list input:checked')].map((input) => input.value));
  select.replaceChildren(new Option('Choose a character', ''));
  characters.filter((character) => selectedIds.has(character.id)).forEach((character) => {
    select.add(new Option(character.name, character.id));
  });
  select.disabled = selectedIds.size === 0;
  select.value = '';
  insertButton.disabled = true;
  help.textContent = selectedIds.size
    ? 'Choose a participant to insert “Name:” at the cursor. Keep each speaker turn on its own line.'
    : 'Select participating characters above to use the speaker helper.';
}

function insertDialogueSpeaker() {
  const character = characters.find((item) => item.id === document.querySelector('#dialogue-speaker-select').value);
  if (!character) return;
  const textarea = document.querySelector('#dialogue-text');
  const value = textarea.value;
  const insertAt = textarea.selectionEnd;
  const insertion = `${character.name}: `;
  if (value.length + insertion.length > textarea.maxLength) {
    showToast(`Dialogue is at its ${textarea.maxLength.toLocaleString()}-character limit.`);
    return;
  }
  textarea.setRangeText(insertion, insertAt, insertAt, 'end');
  textarea.focus();
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('#dialogue-speaker-select').value = '';
  document.querySelector('#dialogue-insert-speaker').disabled = true;
}

function renderDialogueStories(selectedId = '') {
  const select = document.querySelector('#dialogue-story');
  const stories = dialogueStories();
  select.replaceChildren(new Option('Choose a story', ''));
  stories.forEach((story) => {
    const option = new Option(`${story.title || 'Untitled story'}${story.isDraft ? ' · Draft' : ''}`, story.id);
    select.add(option);
  });
  select.value = stories.some((story) => story.id === selectedId) ? selectedId : '';
  document.querySelector('#dialogue-create-story').classList.toggle('hidden', stories.length > 0);
}

function renderDialogueDraftList() {
  const list = document.querySelector('#dialogue-draft-list');
  const empty = document.querySelector('#dialogue-drafts-empty');
  const noResults = document.querySelector('#dialogue-drafts-no-results');
  const search = document.querySelector('#dialogue-draft-search');
  const currentId = document.querySelector('#dialogue-draft-id').value;
  const entries = Object.values(dialogueDrafts).sort((first, second) => (second.updatedAt || '').localeCompare(first.updatedAt || ''));
  const storiesById = new Map(dialogueStories().map((story) => [story.id, story]));
  const query = search.value.trim().toLowerCase();
  const matchingEntries = entries.filter((draft) => {
    if (!query) return true;
    const participants = (Array.isArray(draft.participantIds) ? draft.participantIds : [])
      .map((id) => characters.find((character) => character.id === id)?.name || '');
    const story = storiesById.get(draft.storyId);
    return [
      draft.title, draft.context, draft.text, story?.title || '', ...participants,
    ].join(' ').toLowerCase().includes(query);
  });
  list.replaceChildren();
  matchingEntries.forEach((draft) => {
    const item = document.createElement('article');
    item.className = 'dialogue-draft-item';
    item.classList.toggle('is-current', currentId === draft.id);
    item.setAttribute('role', 'listitem');
    const info = document.createElement('div');
    info.className = 'dialogue-draft-info';
    const title = document.createElement('strong');
    title.textContent = draft.title || 'Untitled conversation';
    const preview = document.createElement('span');
    preview.textContent = draft.text.trim() || draft.context || 'No dialogue yet.';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'dialogue-draft-open';
    open.dataset.loadDialogue = draft.id;
    open.setAttribute('aria-current', String(currentId === draft.id));
    open.setAttribute('aria-label', `${currentId === draft.id ? 'Currently editing' : 'Edit conversation'}: ${draft.title || 'Untitled conversation'}`);
    open.disabled = currentId === draft.id;
    open.append(title, preview);
    const editHint = document.createElement('span');
    editHint.className = 'dialogue-draft-edit-hint';
    editHint.textContent = currentId === draft.id ? 'Currently editing' : 'Edit conversation →';
    open.append(editHint);
    info.append(open);
    const meta = document.createElement('div');
    meta.className = 'dialogue-draft-meta';
    const participantNames = (Array.isArray(draft.participantIds) ? draft.participantIds : [])
      .map((id) => characters.find((character) => character.id === id)?.name || '')
      .filter(Boolean);
    const attribution = document.createElement('span');
    attribution.className = 'dialogue-draft-attribution';
    attribution.textContent = participantNames.length ? `With ${participantNames.join(', ')}` : 'No characters selected';
    meta.append(attribution);
    if (draft.storyId) {
      const story = storiesById.get(draft.storyId);
      const storyLink = document.createElement('span');
      storyLink.className = 'dialogue-draft-story';
      storyLink.textContent = story
        ? `Story: ${story.title || 'Untitled story'}${story.isDraft ? ' · Draft' : ''}`
        : 'Story link unavailable';
      meta.append(storyLink);
    }
    if (draft.updatedAt) {
      const updated = document.createElement('time');
      updated.className = 'dialogue-draft-date';
      updated.dateTime = draft.updatedAt;
      updated.textContent = new Date(draft.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      meta.append(updated);
    }
    info.append(meta);
    const actions = document.createElement('div');
    actions.className = 'dialogue-draft-actions';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-quiet dialogue-draft-remove';
    remove.dataset.deleteDialogue = draft.id;
    remove.setAttribute('aria-label', `Delete ${draft.title || 'untitled conversation'}`);
    remove.textContent = '×';
    actions.append(remove);
    item.append(info, actions);
    list.append(item);
  });
  document.querySelector('#dialogue-draft-count').textContent = String(entries.length);
  renderNavigationContentCounts();
  empty.classList.toggle('hidden', entries.length > 0);
  search.classList.toggle('hidden', entries.length === 0);
  list.classList.toggle('hidden', matchingEntries.length === 0);
  noResults.classList.toggle('hidden', entries.length === 0 || matchingEntries.length > 0);
}

function updateDialogueSaveButton() {
  const draft = currentDialogueDraft();
  const story = storyDrafts[draft.storyId] || savedStories.find((item) => item.id === draft.storyId);
  const passage = dialoguePassage(draft);
  const alreadyAdded = Boolean(story && passage.trim() && story.text.includes(passage));
  const button = document.querySelector('#dialogue-add-to-story');
  button.disabled = !story || !draft.title || !draft.text.trim() || alreadyAdded;
  button.textContent = alreadyAdded ? 'Already in story' : 'Add conversation';
}

function saveDialogueDraft(showSuccess = false) {
  const draft = currentDialogueDraft();
  if (!draft.title && !draft.context && !draft.text.trim() && !draft.participantIds.length) return true;
  const existing = dialogueDrafts[draft.id];
  if (existing && existing.title === draft.title && existing.context === draft.context
    && existing.text === draft.text && existing.storyId === draft.storyId
    && existing.participantIds.length === draft.participantIds.length
    && existing.participantIds.every((id, index) => id === draft.participantIds[index])) {
    document.querySelector('#dialogue-draft-id').value = draft.id;
    document.querySelector('#dialogue-save-status').textContent = 'Draft saved on this device';
    updateDialogueSaveButton();
    if (showSuccess) showToast('Conversation draft saved.');
    return true;
  }
  draft.updatedAt = new Date().toISOString();
  const nextDrafts = { ...dialogueDrafts, [draft.id]: draft };
  if (!writeStorage(DIALOGUE_DRAFTS_KEY, nextDrafts)) {
    document.querySelector('#dialogue-save-status').textContent = 'Draft not saved';
    showToast('Could not save this conversation. Your browser storage may be full.');
    return false;
  }
  Object.keys(dialogueDrafts).forEach((id) => delete dialogueDrafts[id]);
  Object.assign(dialogueDrafts, nextDrafts);
  document.querySelector('#dialogue-draft-id').value = draft.id;
  document.querySelector('#dialogue-save-status').textContent = 'Draft saved on this device';
  renderDialogueDraftList();
  updateDialogueSaveButton();
  scheduleFolderBackup();
  if (showSuccess) showToast('Conversation draft saved.');
  return true;
}

function scheduleDialogueDraftSave() {
  document.querySelector('#dialogue-save-status').textContent = 'Saving…';
  window.clearTimeout(dialogueDraftTimer);
  dialogueDraftTimer = window.setTimeout(() => saveDialogueDraft(), 450);
  updateDialogueSaveButton();
}

function flushDialogueDraft() {
  window.clearTimeout(dialogueDraftTimer);
  dialogueDraftTimer = 0;
  return saveDialogueDraft();
}

function startNewDialogue(saveCurrent = true) {
  if (saveCurrent && !flushDialogueDraft()) return;
  document.querySelector('#dialogue-draft-id').value = '';
  document.querySelector('#dialogue-title').value = '';
  document.querySelector('#dialogue-context').value = '';
  document.querySelector('#dialogue-text').value = '';
  renderDialogueCharacters();
  renderDialogueStories();
  document.querySelector('#dialogue-save-status').textContent = 'A new conversation is ready.';
  renderDialogueDraftList();
  updateDialogueSaveButton();
  document.querySelector('#dialogue-title').focus();
}

function loadDialogueDraft(id) {
  if (!flushDialogueDraft()) return;
  const draft = dialogueDrafts[id];
  if (!draft) {
    showToast('This conversation draft is no longer available.');
    renderDialogueDraftList();
    return;
  }
  document.querySelector('#dialogue-draft-id').value = draft.id;
  document.querySelector('#dialogue-title').value = draft.title;
  document.querySelector('#dialogue-context').value = draft.context;
  document.querySelector('#dialogue-text').value = draft.text;
  renderDialogueCharacters(draft.participantIds);
  renderDialogueStories(draft.storyId);
  document.querySelector('#dialogue-save-status').textContent = 'Draft opened';
  renderDialogueDraftList();
  updateDialogueSaveButton();
  document.querySelector('#dialogue-title').focus();
}

function deleteDialogueDraft(id) {
  const draft = dialogueDrafts[id];
  if (!draft) return;
  requestDeleteItem(id, 'dialogue-draft', draft, document.querySelector('#dialogue-title'));
}

function saveDialogueToStory() {
  const draft = currentDialogueDraft();
  if (!draft.title) {
    showToast('Add a title to this conversation first.');
    document.querySelector('#dialogue-title').focus();
    return;
  }
  if (!draft.text.trim()) {
    showToast('Write some dialogue before adding it to a story.');
    document.querySelector('#dialogue-text').focus();
    return;
  }
  const storyId = document.querySelector('#dialogue-story').value;
  const story = storyDrafts[storyId] || savedStories.find((item) => item.id === storyId);
  if (!story) {
    showToast('Choose a story to add this conversation to.');
    document.querySelector('#dialogue-story').focus();
    return;
  }
  document.querySelector('#dialogue-draft-id').value = draft.id;
  if (!saveDialogueDraft()) return;
  const passage = dialoguePassage(draft);
  if (story.text.includes(passage)) {
    document.querySelector('#dialogue-save-status').textContent = 'This dialogue is already in that story.';
    updateDialogueSaveButton();
    return;
  }
  const separator = story.text.trim() ? '\n\n---\n\n' : '';
  const text = `${story.text.trimEnd()}${separator}${passage}`;
  if (text.length > STORY_CHARACTER_LIMIT) {
    showToast(`This story is at its ${STORY_CHARACTER_LIMIT.toLocaleString()}-character limit. Shorten it before adding the conversation.`);
    return;
  }
  const participantIds = new Set(characters.map((character) => character.id));
  const updatedStory = {
    ...story,
    text,
    characterIds: [...new Set([...(story.characterIds || []), ...draft.participantIds.filter((id) => participantIds.has(id))])],
    updatedAt: new Date().toISOString(),
  };
  const nextDialogueDrafts = {
    ...dialogueDrafts,
    [draft.id]: { ...draft, storyId, updatedAt: new Date().toISOString() },
  };
  const updates = [[DIALOGUE_DRAFTS_KEY, nextDialogueDrafts]];
  const storyIsDraft = Boolean(storyDrafts[storyId]);
  let nextStories = savedStories;
  let nextStoryDrafts = storyDrafts;
  if (storyIsDraft) {
    nextStoryDrafts = { ...storyDrafts, [storyId]: updatedStory };
    updates.push([STORY_DRAFTS_KEY, nextStoryDrafts]);
  } else {
    nextStories = savedStories.map((item) => item.id === storyId ? updatedStory : item);
    updates.push([STORIES_STORAGE_KEY, nextStories]);
  }
  if (!commitStorageUpdates(updates)) {
    showToast('Could not add this conversation to the story. Your browser storage may be full.');
    return;
  }
  if (storyIsDraft) {
    Object.keys(storyDrafts).forEach((id) => delete storyDrafts[id]);
    Object.assign(storyDrafts, nextStoryDrafts);
  } else {
    recordStoryVersion(story, 'Before Dialogue Workshop');
    savedStories.splice(0, savedStories.length, ...nextStories);
    recordStoryVersion(updatedStory, 'Dialogue Workshop');
  }
  Object.keys(dialogueDrafts).forEach((id) => delete dialogueDrafts[id]);
  Object.assign(dialogueDrafts, nextDialogueDrafts);
  recordStoryWords(countStoryGoalWords(passage));
  renderDialogueDraftList();
  renderDialogueStories(storyId);
  updateDialogueSaveButton();
  document.querySelector('#dialogue-save-status').textContent = `Added to ${story.title || 'your story'}`;
  renderStories();
  renderCharacters();
  renderPlaces();
  window.FictionTalesPlanning?.reloadFromStorage();
  persistCharacterLibrary();
  scheduleFolderBackup();
  showToast(`Conversation added to ${story.title || 'your story'}.`);
}

var dialogueDraftTimer = 0;

function renderStories() {
  const library = document.querySelector('#story-library');
  library.replaceChildren();
  const cinemaSettings = readCinemaLibrarySettings(activeProjectId);
  const publishedStoryIds = new Set(cinemaSettings.publishedStoryIds);
  const savedById = new Map(savedStories.map((story) => [story.id, story]));
  const all = [...savedStories];
  Object.values(storyDrafts).forEach((draft) => {
    const saved = savedById.get(draft.id);
    const item = { ...draft, isDraft: true };
    if (saved) all[all.findIndex((story) => story.id === draft.id)] = item;
    else all.unshift(item);
  });
  const query = document.querySelector('#story-search').value.trim().toLowerCase();
  const kindFilter = document.querySelector('#story-filter-kind').value;
  const progressFilter = document.querySelector('#story-filter-progress').value;
  const sortMode = document.querySelector('#story-sort').value;
  const items = all.filter((story) => {
    if (kindFilter && story.kind !== kindFilter) return false;
    if (progressFilter && story.progress !== progressFilter) return false;
    if (!query) return true;
    return [
      story.title, story.text, story.summary, story.setting, STORY_KINDS[story.kind],
      ...(story.tags || []), ...storyCharacterNames(story), ...storyPlaceNames(story),
    ].join(' ').toLowerCase().includes(query);
  });
  items.sort((a, b) => {
    if (sortMode === 'title') return (a.title || 'Untitled story').localeCompare(b.title || 'Untitled story');
    const order = (a.updatedAt || '').localeCompare(b.updatedAt || '');
    return sortMode === 'oldest' ? order : -order;
  });
  items.forEach((story) => {
    const item = document.createElement('div');
    item.className = 'story-card-item';
    item.setAttribute('role', 'listitem');
    const card = document.createElement('button');
    card.className = 'story-card';
    card.type = 'button';
    card.dataset.storyId = story.id;
    card.setAttribute('aria-label', `${story.isDraft ? 'Continue draft' : 'Edit story'}: ${story.title || 'Untitled story'}`);
    const header = document.createElement('span');
    header.className = 'story-card-header';
    const label = document.createElement('span');
    label.className = 'story-card-label';
    label.textContent = story.isDraft ? `DRAFT · ${(STORY_KINDS[story.kind] || 'Story').toUpperCase()}` : (STORY_KINDS[story.kind] || 'Story').toUpperCase();
    const date = document.createElement('time');
    date.className = 'story-card-date';
    if (story.updatedAt) {
      date.dateTime = story.updatedAt;
      date.textContent = new Date(story.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      date.setAttribute('aria-label', `Updated ${date.textContent}`);
    }
    header.append(label, date);
    const title = document.createElement('strong');
    title.textContent = story.title || 'Untitled story';
    title.style.fontFamily = STORY_FONTS[story.titleFont] || STORY_FONTS.playfair;
    const excerpt = document.createElement('span');
    excerpt.className = 'story-card-excerpt';
    excerpt.textContent = story.summary || story.text.trim() || 'Nothing written yet. Open this story to keep going.';
    const chips = document.createElement('span');
    chips.className = 'story-card-chips';
    const progressChip = document.createElement('span');
    progressChip.className = `story-chip story-chip-${story.progress}`;
    progressChip.textContent = STORY_PROGRESS[story.progress] || 'Drafting';
    chips.append(progressChip);
    const chapterTotal = parseStoryChapters(story.text || '').length;
    if (chapterTotal) {
      const chapterChip = document.createElement('span');
      chapterChip.className = 'story-chip';
      chapterChip.textContent = `${chapterTotal} chapter${chapterTotal === 1 ? '' : 's'}`;
      chips.append(chapterChip);
    }
    if (story.seriesId) {
      const series = bookSeries.find((item) => item.id === story.seriesId);
      if (series) {
        const seriesChip = document.createElement('span');
        seriesChip.className = 'story-chip';
        seriesChip.textContent = `${series.name} · Book ${story.seriesOrder}`;
        chips.append(seriesChip);
      }
    }
    (story.tags || []).slice(0, 3).forEach((tag) => {
      const chip = document.createElement('span');
      chip.className = 'story-chip';
      chip.textContent = `#${tag}`;
      chips.append(chip);
    });
    const castNames = storyCharacterNames(story);
    const cast = document.createElement('span');
    cast.className = 'story-card-cast';
    cast.textContent = castNames.length
      ? `✦ ${castNames.slice(0, 2).join(', ')}${castNames.length > 2 ? ` +${castNames.length - 2}` : ''}`
      : '';
    if (story.image && validImageSource(story.image)) {
      const cover = document.createElement('img');
      cover.className = 'story-card-cover';
      cover.alt = '';
      cover.loading = 'lazy';
      cover.decoding = 'async';
      setImageSource(cover, story.image, () => cover.classList.add('hidden'));
      card.append(cover);
    }
    card.append(header, title, excerpt, chips);
    if (castNames.length) card.append(cast);
    const placeNames = storyPlaceNames(story);
    if (placeNames.length) {
      const settings = document.createElement('span');
      settings.className = 'story-card-cast';
      settings.textContent = `◈ ${placeNames.slice(0, 2).join(', ')}${placeNames.length > 2 ? ` +${placeNames.length - 2}` : ''}`;
      card.append(settings);
    }
    const openHint = document.createElement('span');
    openHint.className = 'story-card-open-hint';
    openHint.textContent = story.isDraft ? 'Continue draft →' : 'Open editor →';
    card.append(openHint);
    card.addEventListener('click', () => {
      previewStoryId = story.id;
      updateStoryPreview(story);
      openStoryEditor(story.id, card);
    });
    const actions = document.createElement('div');
    actions.className = 'story-card-actions';
    const preview = document.createElement('a');
    preview.className = 'story-card-action';
    preview.href = '#story-dialog';
    preview.textContent = 'Preview for FictionCinema ↗';
    preview.setAttribute('aria-label', `Preview for FictionCinema: ${story.title || 'Untitled story'}`);
    preview.addEventListener('click', (event) => {
      event.preventDefault();
      previewStoryId = story.id;
      updateStoryPreview(story);
      openStoryPreview();
    });
    const canPublish = !story.isDraft && Boolean(story.title.trim() && story.text.trim());
    const isPublished = publishedStoryIds.has(story.id);
    const publish = document.createElement('button');
    publish.className = 'story-card-action cinema-publish-toggle';
    publish.type = 'button';
    publish.setAttribute('aria-pressed', String(isPublished));
    publish.disabled = !isPublished && !canPublish;
    publish.textContent = isPublished
      ? 'Unpublish'
      : canPublish ? 'Publish to FictionCinema' : 'Save story before publishing';
    publish.title = isPublished
      ? 'Remove this story from FictionCinema without deleting its content or reading progress.'
      : 'Make this saved story available in FictionCinema on this device.';
    publish.addEventListener('click', (event) => {
      event.stopPropagation();
      const settings = readCinemaLibrarySettings(activeProjectId);
      const wasPublished = settings.publishedStoryIds.includes(story.id);
      if (wasPublished) {
        settings.publishedStoryIds = settings.publishedStoryIds.filter((id) => id !== story.id);
      } else if (canPublish && !settings.publishedStoryIds.includes(story.id)) {
        settings.publishedStoryIds.push(story.id);
      } else return;
      settings.publishingUpdatedAt[story.id] = new Date().toISOString();
      if (!writeCinemaLibrarySettings(activeProjectId, settings)) return;
      renderStories();
      if (document.body.classList.contains('fictioncinema-active')) renderCinemaLibrary();
      showToast(wasPublished
        ? 'Story unpublished. Its content and reading progress are unchanged.'
        : 'Story published to FictionCinema on this device.');
    });
    const publicationStatus = document.createElement('span');
    publicationStatus.className = `story-publication-status${isPublished ? ' is-published' : ''}`;
    publicationStatus.textContent = isPublished
      ? story.isDraft ? 'Published · saved version' : 'Published'
      : 'Draft / Unpublished';
    const publishingUpdatedAt = cinemaSettings.publishingUpdatedAt[story.id];
    if (publishingUpdatedAt) {
      const update = document.createElement('span');
      update.className = 'story-publication-updated';
      update.textContent = `Last publishing update: ${new Date(publishingUpdatedAt).toLocaleDateString()}`;
      publicationStatus.append(update);
    }
    const remove = document.createElement('button');
    remove.className = 'card-delete-button story-delete-button';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Delete ${story.isDraft ? 'draft' : 'story'}: ${story.title || 'Untitled story'}`);
    remove.title = `Delete ${story.isDraft ? 'draft' : 'story'}`;
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      requestDeleteItem(story.id, 'story', story, remove);
    });
    actions.append(publicationStatus, preview, publish);
    item.append(card, actions, remove);
    library.append(item);
  });
  library.classList.remove('is-horizontal');
  library.removeAttribute('tabindex');
  renderNavigationContentCounts();
  document.querySelector('#lore-count').textContent = `(${all.length})`;
  document.querySelector('#story-empty').classList.toggle('hidden', all.length > 0);
  document.querySelector('#story-filter-bar').classList.toggle('hidden', all.length === 0);
  document.querySelector('#story-no-results').classList.toggle('hidden', !(all.length > 0 && items.length === 0));
  if (document.querySelector('#settings-dialog')?.open) renderBackupInformation();
  library.classList.toggle('hidden', items.length === 0);
  const previewStory = all.find((story) => story.id === previewStoryId) || items[0] || all[0];
  if (previewStory) {
    previewStoryId = previewStory.id;
    updateStoryPreview(previewStory);
  } else {
    previewStoryId = '';
    updateStoryPreview(null);
  }
  if (initializedWorkspaceSections.has('book-series')) renderSeriesLibrary();
  if (initializedWorkspaceSections.has('project-dashboard')) renderProjectDashboard();
  if (document.body.classList.contains('fictioncinema-active')) renderCinemaLibrary();
}

const CINEMA_READING_STATUS_LABELS = {
  'not-started': 'Not Started',
  'in-progress': 'In Progress',
  completed: 'Completed',
};

function cinemaStoryKey(projectId, storyId) {
  return JSON.stringify([projectId, storyId]);
}

function cinemaStoryDescription(story) {
  const firstTextLine = story.text.split(/\r?\n/)
    .find((line) => line.trim() && !/^\s{0,3}#{1,6}\s/.test(line));
  const source = story.summary || firstTextLine || '';
  const compact = source.replace(/\s+/g, ' ').trim();
  return compact.length > 220 ? `${compact.slice(0, 217).trimEnd()}…` : compact;
}

function cinemaStoryChapterInfo(story) {
  const chapters = parseStoryChapters(story.text);
  return {
    chapters,
    label: chapters.length
      ? `${chapters.length} chapter${chapters.length === 1 ? '' : 's'}`
      : 'Single story',
  };
}

function createCinemaCover(story, className) {
  const cover = document.createElement('div');
  cover.className = className;
  if (story.image && validImageSource(story.image)) {
    const image = document.createElement('img');
    image.alt = '';
    setImageSource(image, story.image, () => {
      image.remove();
      cover.classList.add('cinema-cover-no-image');
    });
    cover.append(image);
  } else cover.classList.add('cinema-cover-no-image');
  return cover;
}

function cinemaReadActionLabel(entry) {
  if (entry.readingProgress && entry.status !== 'completed') return 'Continue Reading';
  if (entry.status === 'in-progress') return 'Continue Reading';
  if (entry.status === 'completed') return 'Read Again';
  return 'Start Reading';
}

function createCinemaReadButton(entry) {
  const button = document.createElement('button');
  button.className = 'cinema-read-action';
  button.type = 'button';
  button.textContent = cinemaReadActionLabel(entry);
  button.dataset.cinemaRead = 'true';
  button.dataset.projectId = entry.projectId;
  button.dataset.storyId = entry.story.id;
  return button;
}

function createCinemaExportButton(entry) {
  const button = document.createElement('button');
  button.className = 'cinema-export-action';
  button.type = 'button';
  button.textContent = 'Export Web Edition';
  button.dataset.cinemaExport = 'true';
  button.dataset.projectId = entry.projectId;
  button.dataset.storyId = entry.story.id;
  return button;
}

function createCinemaStoryCard(entry, selected, statusIndex) {
  const { projectId, story, status } = entry;
  const chapterInfo = cinemaStoryChapterInfo(story);
  const card = document.createElement('article');
  card.className = `cinema-story-card${selected ? ' is-selected' : ''}`;
  card.setAttribute('role', 'listitem');
  const selectStory = document.createElement('button');
  selectStory.className = 'cinema-story-select';
  selectStory.type = 'button';
  selectStory.setAttribute('aria-pressed', String(selected));
  selectStory.setAttribute('aria-label', `Select ${story.title}`);
  selectStory.dataset.cinemaSelect = 'true';
  selectStory.dataset.projectId = projectId;
  selectStory.dataset.storyId = story.id;
  selectStory.append(createCinemaCover(story, 'cinema-story-cover'));
  const details = document.createElement('span');
  details.className = 'cinema-story-card-copy';
  const category = document.createElement('span');
  category.className = 'cinema-story-category';
  category.textContent = `${STORY_KINDS[story.kind] || 'Story'} · ${chapterInfo.label}`;
  const title = document.createElement('strong');
  title.textContent = story.title;
  const summary = document.createElement('span');
  summary.className = 'cinema-story-description';
  summary.textContent = cinemaStoryDescription(story);
  const projectName = document.createElement('span');
  projectName.className = 'cinema-story-project';
  projectName.textContent = projectNameForCinemaEntry(entry);
  details.append(category, title, summary, projectName);
  selectStory.append(details);

  const actions = document.createElement('div');
  actions.className = 'cinema-story-actions';
  const statusLabel = document.createElement('label');
  statusLabel.className = 'cinema-status-control';
  statusLabel.htmlFor = `cinema-reading-status-${statusIndex}`;
  const statusCopy = document.createElement('span');
  statusCopy.textContent = 'Reading status';
  const statusSelect = document.createElement('select');
  statusSelect.id = statusLabel.htmlFor;
  statusSelect.className = 'cinema-status-select';
  statusSelect.dataset.cinemaStatus = 'true';
  statusSelect.dataset.projectId = projectId;
  statusSelect.dataset.storyId = story.id;
  Object.entries(CINEMA_READING_STATUS_LABELS).forEach(([value, label]) => {
    const option = new Option(label, value, false, value === status);
    statusSelect.add(option);
  });
  statusLabel.append(statusCopy, statusSelect);
  actions.append(statusLabel, createCinemaReadButton(entry), createCinemaExportButton(entry));
  card.append(selectStory, actions);
  return card;
}

function projectNameForCinemaEntry(entry) {
  return `From ${entry.projectName}`;
}

function createCinemaFeaturedStory(entry) {
  const { story, status } = entry;
  const chapterInfo = cinemaStoryChapterInfo(story);
  const featured = document.querySelector('#cinema-featured');
  featured.replaceChildren();
  const cover = createCinemaCover(story, 'cinema-featured-cover');
  const copy = document.createElement('div');
  copy.className = 'cinema-featured-copy';
  const kicker = document.createElement('p');
  kicker.className = 'cinema-eyebrow';
  kicker.textContent = 'FEATURED STORY';
  const category = document.createElement('p');
  category.className = 'cinema-story-category';
  category.textContent = `${STORY_KINDS[story.kind] || 'Story'} · ${chapterInfo.label}`;
  const title = document.createElement('h3');
  title.textContent = story.title;
  const description = document.createElement('p');
  description.className = 'cinema-featured-description';
  description.textContent = cinemaStoryDescription(story);
  const source = document.createElement('p');
  source.className = 'cinema-featured-project';
  source.textContent = projectNameForCinemaEntry(entry);
  const chapterList = document.createElement('ul');
  chapterList.className = 'cinema-featured-chapters';
  const chapterNames = chapterInfo.chapters.length
    ? chapterInfo.chapters.slice(0, 3).map((chapter) => chapter.title)
    : ['Story text available'];
  chapterNames.forEach((name) => {
    const item = document.createElement('li');
    item.textContent = name;
    chapterList.append(item);
  });
  const meta = document.createElement('div');
  meta.className = 'cinema-featured-meta';
  const statusText = document.createElement('span');
  statusText.className = 'cinema-featured-status';
  statusText.textContent = `Reading status · ${CINEMA_READING_STATUS_LABELS[status] || 'Not Started'}`;
  meta.append(statusText, createCinemaReadButton(entry), createCinemaExportButton(entry));
  copy.append(kicker, category, title, description, source, chapterList, meta);
  featured.append(cover, copy);
  featured.classList.remove('hidden');
}

function renderCinemaLibrary() {
  const settingsError = window.FictionTaleStorage.hasUnavailableIndexedData();
  const entries = getPublishedCinemaStories();
  const query = document.querySelector('#cinema-library-search').value.trim().toLowerCase();
  const matchingEntries = entries.filter(({ story, projectName }) => (
    !query || `${story.title} ${story.summary} ${STORY_KINDS[story.kind]} ${projectName}`
      .toLowerCase().includes(query)
  ));
  const lastOpenedEntry = matchingEntries.reduce((latest, entry) => {
    const updatedAt = entry.readingProgress?.updatedAt || '';
    return updatedAt && (!latest || Date.parse(updatedAt) > Date.parse(latest.readingProgress.updatedAt))
      ? entry
      : latest;
  }, null);
  const selectedEntry = matchingEntries.find((entry) => (
    cinemaStoryKey(entry.projectId, entry.story.id) === selectedCinemaStoryKey
  )) || lastOpenedEntry || matchingEntries[0];
  if (selectedEntry) selectedCinemaStoryKey = cinemaStoryKey(selectedEntry.projectId, selectedEntry.story.id);
  else selectedCinemaStoryKey = '';

  const search = document.querySelector('.cinema-search');
  const featured = document.querySelector('#cinema-featured');
  const grid = document.querySelector('#cinema-story-grid');
  const empty = document.querySelector('#cinema-library-empty');
  const noResults = document.querySelector('#cinema-library-no-results');
  const error = document.querySelector('#cinema-library-error');
  error.classList.toggle('hidden', !settingsError);
  search.classList.toggle('hidden', entries.length === 0);
  empty.classList.toggle('hidden', entries.length > 0 || settingsError);
  noResults.classList.toggle('hidden', entries.length === 0 || matchingEntries.length > 0);
  grid.replaceChildren();
  if (selectedEntry) createCinemaFeaturedStory(selectedEntry);
  else {
    featured.replaceChildren();
    featured.classList.add('hidden');
  }
  matchingEntries.forEach((entry, index) => {
    const selected = selectedEntry
      && cinemaStoryKey(entry.projectId, entry.story.id) === selectedCinemaStoryKey;
    grid.append(createCinemaStoryCard(entry, selected, index));
  });
}

function selectCinemaStory(projectId, storyId) {
  selectedCinemaStoryKey = cinemaStoryKey(projectId, storyId);
  renderCinemaLibrary();
  const selected = [...document.querySelectorAll('[data-cinema-select]')].find((button) => (
    button.dataset.projectId === projectId && button.dataset.storyId === storyId
  ));
  selected?.focus({ preventScroll: true });
}

function getCinemaStoryReaderResources(projectId, story) {
  const sceneOrganizations = readUnscopedStorage(projectStorageKey(projectId, CINEMA_SCENES_KEY), {});
  const sceneOrganization = normalizeCinemaSceneOrganization(
    sceneOrganizations && typeof sceneOrganizations === 'object' && !Array.isArray(sceneOrganizations)
      ? sceneOrganizations[story.id] : null,
    projectId,
    story.id,
  );
  const characterIds = new Set([
    ...(story.characterIds || []),
    ...(story.chapterMeta || []).map((chapter) => chapter.povCharacterId).filter(Boolean),
    ...sceneOrganization.chapters.flatMap((chapter) => chapter.scenes.flatMap((scene) => (
      scene.blocks.filter((block) => ['dialogue', 'thought', 'character'].includes(block.type))
        .map((block) => block.characterId).filter(Boolean)
    ))),
  ]);
  const placeIds = new Set([
    ...(story.placeIds || []),
    ...(story.chapterPlaces || []).map((chapter) => chapter.placeId),
    ...sceneOrganization.chapters.flatMap((chapter) => chapter.scenes.flatMap((scene) => [
      scene.locationId,
      ...scene.blocks.filter((block) => block.type === 'visual').map((block) => block.locationId),
    ])),
  ]);
  const rawCharacters = readUnscopedStorage(projectStorageKey(projectId, STORAGE_KEY), []);
  const rawPlaces = readUnscopedStorage(projectStorageKey(projectId, PLACES_STORAGE_KEY), []);
  return {
    sceneOrganization,
    characters: (Array.isArray(rawCharacters) ? rawCharacters : [])
      .filter((character) => character && characterIds.has(character.id))
      .map(normalizeCharacter)
      .filter(Boolean),
    places: (Array.isArray(rawPlaces) ? rawPlaces : [])
      .filter((place) => place && placeIds.has(place.id))
      .map(normalizePlace)
      .filter(Boolean),
  };
}

window.FictionTaleStoryText = Object.freeze({
  parseChapters: parseStoryChapters,
  parseImageLine: parseStoryImageLine,
  tokenizeInline: storyInlineTokens,
  applyImageCrop,
  validImageSource,
});

function ensureCinemaReader() {
  if (window.FictionCinemaReader?.open && window.FictionCinemaReaderExperience) return Promise.resolve();
  if (!cinemaReaderLoadPromise) {
    if (typeof window.FictionTaleLoadCinemaReader !== 'function') {
      return Promise.reject(new Error('The FictionCinema reader loader is unavailable.'));
    }
    cinemaReaderLoadPromise = window.FictionTaleLoadCinemaReader().then(() => {
      if (!window.FictionCinemaReader?.open || !window.FictionCinemaReaderExperience) {
        throw new Error('The FictionCinema reader did not initialize.');
      }
    }).catch((error) => {
      cinemaReaderLoadPromise = null;
      throw error;
    });
  }
  return cinemaReaderLoadPromise;
}

async function openCinemaStoryReader(projectId, storyId) {
  let entry = getPublishedCinemaStories().find((item) => item.projectId === projectId && item.story.id === storyId);
  if (!entry) {
    showToast('This story is no longer available in FictionCinema.');
    renderCinemaLibrary();
    return;
  }
  try {
    await ensureCinemaReader();
  } catch (error) {
    console.error('FictionCinema reader could not be loaded.', error);
    showToast('The reader could not be loaded. Try again after checking your connection.');
    return;
  }
  entry = getPublishedCinemaStories().find((item) => item.projectId === projectId && item.story.id === storyId);
  if (!entry) {
    showToast('This story is no longer available in FictionCinema.');
    renderCinemaLibrary();
    return;
  }
  selectedCinemaStoryKey = cinemaStoryKey(projectId, storyId);
  const settings = readCinemaLibrarySettings(projectId);
  const savedProgress = settings.readingProgress[storyId] || null;
  const progress = entry.status === 'completed' ? null : savedProgress;
  window.FictionCinemaReader.open({
    entry,
    progress,
    saveProgress: (position) => {
      const currentSettings = readCinemaLibrarySettings(projectId);
      currentSettings.readingProgress[storyId] = {
        chapterIndex: position.chapterIndex,
        entryIndex: position.entryIndex,
        chapterComplete: position.chapterComplete === true,
        updatedAt: new Date().toISOString(),
      };
      return writeCinemaLibrarySettings(projectId, currentSettings);
    },
    ...getCinemaStoryReaderResources(projectId, entry.story),
  });
}

function replaceCinemaEditionImageSource(source, assetPaths) {
  if (typeof source !== 'string' || source === '__default__') return source || '';
  return assetPaths.get(source) || source;
}

function rewriteCinemaEditionStoryText(text, assetPaths) {
  return String(text || '').replace(/\r\n?/g, '\n').split('\n').map((line) => {
    const image = parseStoryImageLine(line);
    if (!image) return line;
    const source = replaceCinemaEditionImageSource(image.source, assetPaths);
    return `![${image.alt}](${source})`;
  }).join('\n');
}

function normalizeCinemaChapterTitle(title) {
  return FictionTaleDomain.normalizeCinemaChapterTitle(title);
}

function matchCinemaChapterRecords(chapters, records, getTitle = (record) => record.title, normalizeTitle = normalizeCinemaChapterTitle) {
  return FictionTaleDomain.matchCinemaChapterRecords(chapters, records, getTitle, normalizeTitle);
}

async function fetchCinemaEditionSource(path, responseType = 'text') {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Could not include ${path} (HTTP ${response.status}).`);
  return responseType === 'bytes'
    ? new Uint8Array(await response.arrayBuffer())
    : response.text();
}

function cinemaEditionRequestFailure(error, source) {
  if (navigator.onLine === false) return `network access is unavailable while offline (${source})`;
  if (error instanceof TypeError) {
    return `network or CORS access failed for ${source}; the browser does not expose which`;
  }
  return `${error instanceof Error ? error.message : 'request failed'} (${source})`;
}

async function prepareCinemaEditionFont(fontKey) {
  const googleFamily = STORY_FONT_GOOGLE_FAMILIES[fontKey];
  if (!googleFamily) return { css: '', files: [] };
  const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(googleFamily)}&display=swap`;
  let cssResponse;
  try {
    cssResponse = await fetch(cssUrl, {
      mode: 'cors',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
  } catch (error) {
    throw new Error(`Google Fonts CSS could not be retrieved: ${cinemaEditionRequestFailure(error, 'fonts.googleapis.com')}.`);
  }
  if (!cssResponse.ok) throw new Error(`Google Fonts returned HTTP ${cssResponse.status}.`);
  const cssType = cssResponse.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (cssType && cssType !== 'text/css') {
    throw new Error(`Google Fonts returned an unsupported stylesheet type (${cssType}).`);
  }
  let css = await cssResponse.text();
  const urls = [...css.matchAll(/url\((['"]?)([^)'"]+)\1\)/gi)].map((match) => match[2]);
  if (!urls.length) throw new Error('The selected font did not provide any portable font files.');
  const files = [];
  const paths = new Map();
  for (const remotePath of urls) {
    let remoteUrl;
    try {
      remoteUrl = new URL(remotePath);
    } catch {
      throw new Error('Google Fonts returned an unsupported font-file URL.');
    }
    if (remoteUrl.protocol !== 'https:' || remoteUrl.origin !== 'https://fonts.gstatic.com') {
      throw new Error(`Google Fonts returned a font file from an unapproved host (${remoteUrl.origin}).`);
    }
    if (!paths.has(remotePath)) {
      let response;
      try {
        response = await fetch(remotePath, {
          mode: 'cors',
          credentials: 'omit',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
        });
      } catch (error) {
        throw new Error(`Google Fonts file could not be retrieved: ${cinemaEditionRequestFailure(error, remoteUrl.origin)}.`);
      }
      if (!response.ok) throw new Error(`A selected font file could not be retrieved (HTTP ${response.status}).`);
      const extension = remoteUrl.pathname.match(/\.(woff2?|otf|ttf)$/i)?.[1].toLowerCase();
      if (!extension) throw new Error('Google Fonts returned an unsupported font-file format.');
      const mimeType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (mimeType && !mimeType.includes('font') && mimeType !== 'application/octet-stream') {
        throw new Error(`Google Fonts returned an unsupported font-file type (${mimeType}).`);
      }
      const content = new Uint8Array(await response.arrayBuffer());
      if (!content.length) throw new Error('Google Fonts returned an empty font file.');
      const localPath = `fonts/reader-font-${files.length + 1}.${extension}`;
      files.push({ name: localPath, content });
      paths.set(remotePath, localPath);
    }
    css = css.replaceAll(remotePath, paths.get(remotePath));
  }
  return { css, files };
}

function cinemaEditionReaderMarkup() {
  const reader = document.querySelector('#cinema-reader-dialog').cloneNode(true);
  reader.removeAttribute('open');
  reader.querySelectorAll('dialog[open]').forEach((dialog) => dialog.removeAttribute('open'));
  const scenes = reader.querySelector('#cinema-reader-scenes');
  if (scenes) scenes.replaceChildren();
  const history = reader.querySelector('#cinema-reader-history-list');
  if (history) history.replaceChildren();
  const title = reader.querySelector('#cinema-reader-title');
  if (title) title.textContent = '';
  const context = reader.querySelector('#cinema-reader-context');
  if (context) context.textContent = '';
  return reader.outerHTML;
}

async function exportCinemaWebEdition(projectId, storyId) {
  const entry = getPublishedCinemaStories().find((item) => (
    item.projectId === projectId && item.story.id === storyId
  ));
  if (!entry) {
    showToast('This published story is no longer available to export.');
    return;
  }

  showToast('Preparing the FictionCinema Web Edition…');
  try {
    const story = entry.story;
    const resources = getCinemaStoryReaderResources(projectId, story);
    const parsedChapters = parseStoryChapters(story.text);
    const organizationMatches = matchCinemaChapterRecords(parsedChapters, resources.sceneOrganization.chapters);
    const metadataMatches = matchCinemaChapterRecords(parsedChapters, story.chapterMeta || []);
    const locationTitle = (title) => String(title || '').trim()
      .replace(/^chapter[ \t]+\d+[ \t]*[:—–·-]?[ \t]*/i, '')
      .replace(/^\d+[ \t]*[:—–·-][ \t]*/, '');
    const exactLocationMatches = matchCinemaChapterRecords(parsedChapters, story.chapterPlaces || [], (record) => record.chapter);
    const relaxedLocationMatches = matchCinemaChapterRecords(
      exactLocationMatches.unmatchedChapters,
      exactLocationMatches.unmatchedRecords,
      (record) => record.chapter,
      locationTitle,
    );
    const locationMatches = {
      matches: exactLocationMatches.matches.map((record, index) => {
        if (record) return record;
        const unmatchedIndex = exactLocationMatches.unmatchedChapters.indexOf(parsedChapters[index]);
        return unmatchedIndex >= 0 ? relaxedLocationMatches.matches[unmatchedIndex] : null;
      }),
      unmatchedRecords: relaxedLocationMatches.unmatchedRecords,
    };
    const chapterWarnings = [];
    if (organizationMatches.unmatchedRecords.length) {
      const retained = organizationMatches.unmatchedRecords.map((record) => record.title || 'Untitled chapter').join(', ');
      chapterWarnings.push(
        `Some legacy scene organizations could not be matched unambiguously and were retained as unmatched data: ${retained}. Their scenes were not assigned to a chapter.`,
      );
    }
    const sceneOrganization = {
      version: 3,
      storyId: story.id,
      chapters: parsedChapters.flatMap((chapter, index) => {
        const organization = organizationMatches.matches[index];
        return organization ? [{ ...organization, title: chapter.title, projectId: '' }] : [];
      }),
      unmatchedChapters: organizationMatches.unmatchedRecords.map((chapter) => ({ ...chapter, projectId: '' })),
    };
    const chapterMeta = [
      ...metadataMatches.matches.flatMap((item, index) => item ? [{
        ...item,
        title: parsedChapters[index].title,
        summary: item.summary || '',
        povCharacterId: item.povCharacterId || '',
      }] : []),
      ...metadataMatches.unmatchedRecords,
    ];
    const chapterPlaces = [
      ...locationMatches.matches.flatMap((item, index) => item ? [{
        ...item,
        chapter: parsedChapters[index].title,
      }] : []),
      ...locationMatches.unmatchedRecords,
    ];

    const sources = new Map();
    const addSource = (source, label) => {
      if (typeof source !== 'string' || !source.trim() || source === '__default__'
        || !validImageSource(source)) return;
      const current = sources.get(source);
      if (current) current.labels.add(label);
      else sources.set(source, { labels: new Set([label]), assetSource: source.trim() });
    };
    addSource(story.image, `${story.title || 'Story'} cover`);
    String(story.text || '').split(/\r?\n/).forEach((line) => {
      const image = parseStoryImageLine(line);
      if (image) addSource(image.source, image.alt || 'Inline story image');
    });
    resources.characters.forEach((character) => {
      addSource(character.avatar, `${character.name} portrait`);
      addSource(character.cover, `${character.name} cover appearance`);
    });
    resources.places.forEach((place) => addSource(place.image, `${place.name} background`));
    sceneOrganization.chapters.forEach((chapter) => chapter.scenes.forEach((scene) => {
      addSource(scene.backgroundSource, `${scene.title} background`);
      scene.blocks.forEach((block) => {
        addSource(block.backgroundSource, `${scene.title} visual-change background`);
        addSource(block.portraitSource, `${scene.title} character appearance`);
      });
    }));

    const assetPaths = new Map();
    const zipFiles = [];
    const assetManifest = [];
    const warnings = [...chapterWarnings];
    let failedAssetCount = 0;
    let totalAssetBytes = 0;
    let assetIndex = 0;
    for (const [source, record] of sources) {
      assetIndex += 1;
      const id = `cinema-image-${String(assetIndex).padStart(4, '0')}`;
      const alt = [...record.labels].join(', ');
      try {
        const document = await loadStoryDocumentAssets({
          images: [{ id, source: record.assetSource, alt, caption: '' }],
        });
        const asset = document.images[0];
        const path = `assets/${id}.${asset.extension}`;
        assetPaths.set(source, path);
        zipFiles.push({ name: path, content: asset.bytes });
        totalAssetBytes += asset.bytes.length;
        assetManifest.push({
          path,
          type: asset.mimeType,
          bytes: asset.bytes.length,
          label: alt,
          packaged: true,
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'asset could not be prepared';
        const sourceHost = source.startsWith('data:image/')
          ? 'embedded data image'
          : (() => {
            try {
              return new URL(source).origin;
            } catch {
              return 'unrecognized image source';
            }
          })();
        const warning = `${alt}: not packaged from ${sourceHost}. ${reason} The original image reference is retained; no substitute image will be used. It may require a network connection and may be unavailable offline.`;
        failedAssetCount += 1;
        warnings.push(warning);
        assetManifest.push({
          label: alt,
          source: sourceHost,
          packaged: false,
          warning,
        });
      }
      if (totalAssetBytes > MAX_BACKUP_FILE_BYTES) {
        throw new Error('The edition exceeds the 100 MB export limit. Reduce the size or number of referenced images and try again.');
      }
    }

    const rewrite = (source) => replaceCinemaEditionImageSource(source, assetPaths);
    const serializedStory = {
      id: story.id,
      title: story.title || 'Untitled story',
      text: rewriteCinemaEditionStoryText(story.text, assetPaths),
      image: rewrite(story.image),
      summary: story.summary || '',
      setting: story.setting || '',
      kind: story.kind || 'story',
      progress: story.progress || 'finished',
      characterIds: Array.isArray(story.characterIds) ? story.characterIds : [],
      placeIds: Array.isArray(story.placeIds) ? story.placeIds : [],
      chapterMeta,
      chapterPlaces,
    };
    const serializedCharacters = resources.characters.map((character) => ({
      id: character.id,
      name: character.name,
      avatar: rewrite(character.avatar),
      cover: rewrite(character.cover),
      avatarCrop: character.avatarCrop,
      coverCrop: character.coverCrop,
    }));
    const serializedPlaces = resources.places.map((place) => ({
      id: place.id,
      name: place.name,
      kind: place.kind,
      description: place.description,
      image: rewrite(place.image),
    }));
    const serializedOrganization = {
      ...sceneOrganization,
      chapters: sceneOrganization.chapters.map((chapter) => ({
        ...chapter,
        scenes: chapter.scenes.map((scene) => ({
          ...scene,
          backgroundSource: rewrite(scene.backgroundSource),
          blocks: scene.blocks.map((block) => ({
            ...block,
            backgroundSource: rewrite(block.backgroundSource),
            portraitSource: rewrite(block.portraitSource),
          })),
        })),
      })),
    };

    const readerSettings = window.FictionCinemaReaderExperience?.getPresentationSettings
      ? window.FictionCinemaReaderExperience.getPresentationSettings()
      : { fontFamily: 'default', lineSpacing: 'default', textSize: 'normal', panelAppearance: 'default', autoAdvanceDelayMs: 5000 };
    const selectedReaderFont = readerSettings.fontFamily;
    let readerFonts = { css: '', files: [] };
    let fontFallback = false;
    try {
      readerFonts = await prepareCinemaEditionFont(readerSettings.fontFamily);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'the font could not be prepared';
      warnings.push(`Reader font "${selectedReaderFont}" was not packaged, so the edition will use its FictionCinema default font instead. ${reason}`);
      readerSettings.fontFamily = 'default';
      fontFallback = true;
    }

    const [readerCss, readerJs, readerExperienceJs, bootstrapJs] = await Promise.all([
      fetchCinemaEditionSource('./styles.css'),
      fetchCinemaEditionSource('./reader.js'),
      fetchCinemaEditionSource('./reader-experience.js'),
      fetchCinemaEditionSource('./cinema-edition-bootstrap.js'),
    ]);
    const localFontPaths = [
      'fonts/eb-garamond-400-italic.woff2',
      'fonts/eb-garamond-400-normal.woff2',
      'fonts/eb-garamond-500-italic.woff2',
      'fonts/eb-garamond-500-normal.woff2',
      'fonts/eb-garamond-600-normal.woff2',
      'fonts/karla-400-normal.woff2',
      'fonts/karla-600-normal.woff2',
    ];
    const localFonts = await Promise.all(localFontPaths.map(async (path) => ({
      name: path,
      content: await fetchCinemaEditionSource(`./${path}`, 'bytes'),
    })));
    const payload = {
      story: serializedStory,
      characters: serializedCharacters,
      places: serializedPlaces,
      sceneOrganization: serializedOrganization,
      readerSettings,
    };
    const json = JSON.stringify(payload).replace(/[<\u2028\u2029]/g, (character) => (
      `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
    ));
    const manifest = {
      format: 'FictionCinema-Web-Edition',
      version: 1,
      exportedAt: new Date().toISOString(),
      story: {
        id: story.id,
        title: serializedStory.title,
        summary: serializedStory.summary,
        setting: serializedStory.setting,
        kind: serializedStory.kind,
        chapters: parsedChapters.map((chapter) => chapter.title),
      },
      presentationSettings: readerSettings,
      assets: assetManifest,
      warnings,
    };
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Standalone FictionCinema Web Edition">
  <title>FictionCinema · Web Edition</title>
  <link rel="stylesheet" href="reader.css">
  <link rel="stylesheet" href="reader-fonts.css">
</head>
<body>
  <p id="cinema-edition-status" role="status" style="margin:2rem auto;max-width:42rem;padding:1rem;text-align:center;color:#fff;background:#0c1523">Loading FictionCinema edition…</p>
  ${cinemaEditionReaderMarkup()}
  <script src="story-data.js"></script>
  <script src="cinema-edition-bootstrap.js"></script>
  <script src="reader-experience.js"></script>
  <script src="reader.js"></script>
</body>
</html>`;
    zipFiles.push(
      { name: 'index.html', content: html },
      { name: 'manifest.json', content: JSON.stringify(manifest, null, 2) },
      { name: 'story-data.js', content: `window.FictionCinemaEditionData=${json};` },
      { name: 'reader.css', content: readerCss },
      { name: 'reader-fonts.css', content: readerFonts.css },
      { name: 'cinema-edition-bootstrap.js', content: bootstrapJs },
      { name: 'reader-experience.js', content: readerExperienceJs },
      { name: 'reader.js', content: readerJs },
      ...localFonts,
      ...readerFonts.files,
    );
    if (zipFiles.length > 0xffff) throw new Error('This edition has too many files for the built-in ZIP writer.');
    const totalBytes = zipFiles.reduce((total, file) => (
      total + (typeof file.content === 'string' ? new TextEncoder().encode(file.content).length : file.content.length)
    ), 0);
    if (totalBytes > MAX_BACKUP_FILE_BYTES) {
      throw new Error('The edition exceeds the 100 MB export limit. Reduce the size or number of referenced images and try again.');
    }

    downloadFile(
      `${safeFilename(story.title || 'FictionCinema')}-web-edition.zip`,
      zipBytes(zipFiles),
      'application/zip',
    );
    showToast(warnings.length
      ? `Web Edition exported with warnings: ${[
        chapterWarnings.length ? `${chapterWarnings.length} chapter mapping warning${chapterWarnings.length === 1 ? '' : 's'}` : '',
        failedAssetCount ? `${failedAssetCount} image${failedAssetCount === 1 ? '' : 's'} not packaged` : '',
        fontFallback ? 'selected font fallback' : '',
      ].filter(Boolean).join(' and ')}. See the included manifest for details.`
      : `FictionCinema Web Edition exported for “${serializedStory.title}”.`);
  } catch (error) {
    console.error('Could not export the FictionCinema Web Edition.', error);
    showToast(error instanceof Error ? error.message : 'Could not create the FictionCinema Web Edition.');
  }
}

document.querySelector('#cinema-library-search').addEventListener('input', renderCinemaLibrary);
document.querySelector('#cinema-story-grid').addEventListener('click', async (event) => {
  const select = event.target.closest('[data-cinema-select]');
  if (select) {
    selectCinemaStory(select.dataset.projectId, select.dataset.storyId);
    return;
  }
  const action = event.target.closest('[data-cinema-read]');
  if (action) openCinemaStoryReader(action.dataset.projectId, action.dataset.storyId);
  const exportAction = event.target.closest('[data-cinema-export]');
  if (exportAction) await exportCinemaWebEdition(exportAction.dataset.projectId, exportAction.dataset.storyId);
});
document.querySelector('#cinema-story-grid').addEventListener('change', (event) => {
  const statusSelect = event.target.closest('[data-cinema-status]');
  if (!statusSelect) return;
  const { projectId, storyId } = statusSelect.dataset;
  const settings = readCinemaLibrarySettings(projectId);
  settings.readingStatuses[storyId] = statusSelect.value;
  if (!writeCinemaLibrarySettings(projectId, settings)) {
    statusSelect.value = getPublishedCinemaStories()
      .find((entry) => entry.projectId === projectId && entry.story.id === storyId)?.status || 'not-started';
    return;
  }
  renderCinemaLibrary();
  [...document.querySelectorAll('[data-cinema-status]')]
    .find((control) => control.dataset.projectId === projectId && control.dataset.storyId === storyId)
    ?.focus();
});
document.querySelector('#cinema-featured').addEventListener('click', (event) => {
  const action = event.target.closest('[data-cinema-read]');
  if (action) openCinemaStoryReader(action.dataset.projectId, action.dataset.storyId);
  const exportAction = event.target.closest('[data-cinema-export]');
  if (exportAction) exportCinemaWebEdition(exportAction.dataset.projectId, exportAction.dataset.storyId);
});
document.querySelector('#cinema-reader-dialog').addEventListener('close', renderCinemaLibrary);

function getProjectDashboardStories() {
  const all = [...savedStories];
  Object.values(storyDrafts).forEach((draft) => {
    const savedIndex = all.findIndex((story) => story.id === draft.id);
    if (savedIndex >= 0) all[savedIndex] = { ...draft, isDraft: true };
    else all.unshift({ ...draft, isDraft: true });
  });
  return all.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

function renderProjectOverview() {
  const project = projects.find((entry) => entry.id === activeProjectId);
  if (!project) return;
  const stats = projectStats(project.id);
  const stories = getProjectDashboardStories();
  const totalWords = stories.reduce((total, story) => total + countStoryGoalWords(story.text || ''), 0);
  const totalGoal = stories.reduce((total, story) => total + normalizeStoryMeta(story).wordGoal, 0);
  const percent = totalGoal ? Math.min(100, Math.round((totalWords / totalGoal) * 100)) : 0;
  const date = project.updatedAt ? new Date(project.updatedAt) : null;
  const modified = date && Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'Not modified yet';

  document.querySelector('#project-overview-name').textContent = project.name;
  document.querySelector('#project-overview-description').textContent = project.description || 'Add a description to capture what this project is about.';
  document.querySelector('#project-overview-genre').textContent = project.genre || 'Genre not set';
  document.querySelector('#project-overview-stories').textContent = String(stats.stories);
  document.querySelector('#project-overview-characters').textContent = String(stats.characters);
  document.querySelector('#project-overview-modified').textContent = modified;
  document.querySelector('#project-overview-progress-label').textContent = totalGoal
    ? `${totalWords.toLocaleString()} of ${totalGoal.toLocaleString()} words`
    : 'Create a story to track overall progress';
  document.querySelector('#project-overview-progress-percent').textContent = `${percent}%`;
  const progress = document.querySelector('#project-overview-progress');
  progress.setAttribute('aria-valuemax', String(Math.max(totalGoal, 1)));
  progress.setAttribute('aria-valuenow', String(Math.min(totalWords, totalGoal)));
  progress.setAttribute('aria-valuetext', totalGoal
    ? `${totalWords.toLocaleString()} of ${totalGoal.toLocaleString()} words, ${percent}%`
    : 'No story word goals set');
  document.querySelector('#project-overview-progress-fill').style.width = `${percent}%`;

  const tags = document.querySelector('#project-overview-tags');
  tags.replaceChildren(...project.tags.map((value) => {
    const tag = document.createElement('span');
    tag.textContent = value;
    return tag;
  }));
  const cover = document.querySelector('#project-overview-cover-image');
  const coverEmpty = document.querySelector('#project-overview-cover-empty');
  const hasCover = Boolean(stats.coverImage && validImageSource(stats.coverImage));
  cover.classList.toggle('hidden', !hasCover);
  coverEmpty.classList.toggle('hidden', hasCover);
  if (hasCover) setImageSource(cover, stats.coverImage, () => {
    cover.classList.add('hidden');
    coverEmpty.classList.remove('hidden');
  });
}

function openProjectOverviewForm() {
  const project = projects.find((entry) => entry.id === activeProjectId);
  if (!project) return;
  document.querySelector('#project-overview-name-input').value = project.name;
  document.querySelector('#project-overview-description-input').value = project.description;
  document.querySelector('#project-overview-genre-input').value = project.genre;
  document.querySelector('#project-overview-tags-input').value = project.tags.join(', ');
  document.querySelector('#project-overview-cover-input').value = projectStats(project.id).coverImage;
  document.querySelector('#project-overview-form').classList.remove('hidden');
  document.querySelector('#project-overview-edit').classList.add('hidden');
  document.querySelector('#project-overview-name-input').focus();
}

function previewProjectOverviewCover() {
  const image = document.querySelector('#project-overview-cover-image');
  const empty = document.querySelector('#project-overview-cover-empty');
  const requestedSource = document.querySelector('#project-overview-cover-input').value.trim();
  const requestedIsValid = requestedSource.length <= MAX_IMAGE_DATA_URL_LENGTH && validImageSource(requestedSource);
  const source = requestedIsValid
    ? requestedSource
    : requestedSource ? projectStorage.read(PROJECT_COVER_STORAGE_KEY, '') : '';
  const visible = Boolean(source && validImageSource(source));
  image.classList.toggle('hidden', !visible);
  empty.classList.toggle('hidden', visible);
  if (visible) setImageSource(image, source, () => {
    image.classList.add('hidden');
    empty.classList.remove('hidden');
    showToast('Could not load the project cover. Use an image URL or upload another image.');
  });
}

function renderProjectWorkflow(story) {
  const list = document.querySelector('#project-workflow-list');
  const metadata = normalizeStoryMeta(story);
  const chapters = parseStoryChapters(story.text || '');
  const linkedCharacters = metadata.characterIds.filter((id) => characters.some((character) => character.id === id));
  const linkedPlaces = [...new Set([
    ...metadata.placeIds,
    ...metadata.chapterPlaces.map((entry) => entry.placeId),
  ])].filter((id) => places.some((place) => place.id === id));
  const datedChapters = metadata.chapterMeta.filter((chapter) => chapter.timelinePoint).length;
  const storyEvents = window.FictionTalesPlanning?.getData().events.filter((event) => event.storyId === story.id) || [];
  const hasTitle = Boolean(story.title?.trim());
  const hasText = Boolean(story.text?.trim());
  const steps = [
    {
      id: 'draft',
      title: 'Write the story',
      detail: hasTitle && hasText ? `${countStoryGoalWords(story.text).toLocaleString()} words in this draft` : 'Give the story a title and start writing',
      status: hasTitle && hasText ? 'In progress' : 'Start here',
      complete: hasTitle && hasText,
      action: hasTitle ? 'Continue writing' : 'Add a title',
    },
    {
      id: 'characters',
      title: 'Connect characters',
      detail: linkedCharacters.length ? `${linkedCharacters.length} character${linkedCharacters.length === 1 ? '' : 's'} linked` : 'Link the cast who appear in this story',
      status: linkedCharacters.length ? 'Connected' : 'Not connected',
      complete: linkedCharacters.length > 0,
      action: 'Connect characters',
    },
    {
      id: 'places',
      title: 'Connect places',
      detail: linkedPlaces.length ? `${linkedPlaces.length} place${linkedPlaces.length === 1 ? '' : 's'} linked` : 'Link story settings or chapter locations',
      status: linkedPlaces.length ? 'Connected' : 'Not connected',
      complete: linkedPlaces.length > 0,
      action: 'Connect places',
    },
    {
      id: 'chapters',
      title: 'Organize chapters',
      detail: chapters.length ? `${chapters.length} chapter${chapters.length === 1 ? '' : 's'} organized` : 'Add chapter headings to shape the manuscript',
      status: chapters.length ? 'Organized' : 'No chapters yet',
      complete: chapters.length > 0,
      action: chapters.length ? 'Review chapters' : 'Add chapters',
    },
    {
      id: 'events',
      title: 'Track timeline events',
      detail: `${storyEvents.length} linked event${storyEvents.length === 1 ? '' : 's'} · ${datedChapters} dated chapter${datedChapters === 1 ? '' : 's'}`,
      status: storyEvents.length || datedChapters ? 'Timeline started' : story.isDraft ? 'Save story to link events' : 'No events yet',
      complete: storyEvents.length > 0 || datedChapters > 0,
      action: story.isDraft ? 'Save story first' : 'Add a timeline event',
    },
    {
      id: 'continuity',
      title: 'Check continuity',
      detail: chapters.length ? 'Review cast, locations, availability, ages, and chronology' : 'Add chapters before reviewing continuity',
      status: chapters.length ? 'Ready to review' : 'Waiting for chapters',
      action: 'Review continuity',
    },
    {
      id: 'reading',
      title: 'Read the manuscript',
      detail: hasText ? 'Open the distraction-free reader at any time' : 'Write a little first to open Reading Mode',
      status: hasText ? (story.progress === 'finished' ? 'Ready · marked finished' : 'Ready when you are') : 'Waiting for a draft',
      action: hasText ? 'Open Reading Mode' : 'Start writing',
    },
  ];
  const nextStep = steps.find((step) => !step.complete);
  list.replaceChildren(...steps.map((step, index) => {
    const item = document.createElement('li');
    item.className = `project-workflow-step${step.complete ? ' is-complete' : ''}${step === nextStep ? ' is-next' : ''}`;
    const button = document.createElement('button');
    button.className = 'project-workflow-action';
    button.type = 'button';
    button.dataset.storyWorkflowStep = step.id;
    button.setAttribute('aria-label', `${step.title}. ${step.status}. ${step.action}.`);
    const number = document.createElement('span');
    number.className = 'project-workflow-number';
    number.textContent = step.complete ? '✓' : String(index + 1).padStart(2, '0');
    const copy = document.createElement('span');
    copy.className = 'project-workflow-copy';
    const title = document.createElement('strong');
    title.textContent = step.title;
    const detail = document.createElement('small');
    detail.textContent = step.detail;
    copy.append(title, detail);
    const status = document.createElement('span');
    status.className = 'project-workflow-status';
    status.textContent = step.status;
    const action = document.createElement('span');
    action.className = 'project-workflow-link';
    action.textContent = `${step.action} →`;
    button.append(number, copy, status, action);
    item.append(button);
    return item;
  }));
}

function renderProjectDashboard() {
  const selector = document.querySelector('#project-dashboard-story');
  if (!selector) return;
  renderProjectOverview();
  const projects = getProjectDashboardStories();
  const previousId = selector.value;
  selector.replaceChildren(new Option('Choose a story', ''));
  projects.forEach((story) => {
    const option = new Option(
      `${story.title || 'Untitled story'}${story.isDraft ? ' · Draft' : ''}`,
      story.id,
    );
    selector.add(option);
  });
  const selectedProject = projects.find((story) => story.id === previousId) || projects[0];
  selector.value = selectedProject?.id || '';
  const empty = document.querySelector('#project-dashboard-empty');
  const content = document.querySelector('#project-dashboard-content');
  const openButton = document.querySelector('#project-dashboard-open-story');
  empty.classList.toggle('hidden', projects.length > 0);
  content.classList.toggle('hidden', !selectedProject);
  openButton.disabled = !selectedProject;
  if (!selectedProject) return;
  renderProjectWorkflow(selectedProject);

  const goal = normalizeStoryMeta(selectedProject).wordGoal;
  const words = countStoryGoalWords(selectedProject.text || '');
  const chapters = parseStoryChapters(selectedProject.text || '').length;
  const linkedCharacters = new Set((selectedProject.characterIds || [])
    .filter((id) => characters.some((character) => character.id === id)));
  const percent = Math.min(100, Math.round((words / goal) * 100));
  const edited = selectedProject.updatedAt ? new Date(selectedProject.updatedAt) : null;
  const editedLabel = edited && Number.isFinite(edited.getTime())
    ? edited.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'Not edited yet';
  const pendingTasks = normalizeStoryTodos(selectedProject.todos).filter((task) => !task.done);

  document.querySelector('#project-dashboard-words').textContent = words.toLocaleString();
  document.querySelector('#project-dashboard-chapters').textContent = chapters.toLocaleString();
  document.querySelector('#project-dashboard-characters').textContent = linkedCharacters.size.toLocaleString();
  document.querySelector('#project-dashboard-edited').textContent = editedLabel;
  document.querySelector('#project-dashboard-stage').textContent = STORY_PROGRESS[selectedProject.progress] || 'Drafting';
  document.querySelector('#project-dashboard-word-goal').value = String(goal);
  document.querySelector('#project-dashboard-progress-label').textContent = `${words.toLocaleString()} of ${goal.toLocaleString()} words`;
  document.querySelector('#project-dashboard-progress-percent').textContent = `${percent}%`;
  const progress = document.querySelector('#project-dashboard-progress');
  progress.setAttribute('aria-valuemax', String(goal));
  progress.setAttribute('aria-valuenow', String(Math.min(words, goal)));
  progress.setAttribute('aria-valuetext', `${words.toLocaleString()} of ${goal.toLocaleString()} words, ${percent}%`);
  document.querySelector('#project-dashboard-progress-fill').style.width = `${percent}%`;

  const taskList = document.querySelector('#project-dashboard-tasks');
  taskList.replaceChildren();
  pendingTasks.forEach((task) => {
    const item = document.createElement('li');
    const text = document.createElement('span');
    text.textContent = task.text;
    const openTask = document.createElement('button');
    openTask.className = 'project-task-open';
    openTask.type = 'button';
    openTask.dataset.projectStoryId = selectedProject.id;
    openTask.textContent = 'Open story';
    openTask.setAttribute('aria-label', `Open ${selectedProject.title || 'untitled story'} to work on: ${task.text}`);
    item.append(text, openTask);
    taskList.append(item);
  });
  document.querySelector('#project-dashboard-task-count').textContent = String(pendingTasks.length);
  document.querySelector('#project-dashboard-tasks-empty').classList.toggle('hidden', pendingTasks.length > 0);
}

function openStoryWorkflowStep(story, step, returnFocus) {
  if (step === 'events' && !story.isDraft) {
    document.querySelector('[data-planning-tab="timeline"]').click();
    const planning = document.querySelector('#planning');
    setActiveNavigation('planning');
    planning.scrollIntoView({ behavior: getMotionScrollBehavior() });
    const storySelect = document.querySelector('#world-event-story');
    if ([...storySelect.options].some((option) => option.value === story.id)) storySelect.value = story.id;
    document.querySelector('#world-event-form details').open = true;
    document.querySelector('#world-event-form [name="date"]').focus({ preventScroll: true });
    return;
  }

  openStoryEditor(story.id, returnFocus);
  if (step === 'reading' && story.text?.trim()) {
    openStoryPreview();
    openStoryReadingMode();
    return;
  }

  const editorForm = document.querySelector('#story-form');
  const details = document.querySelector('#story-details');
  const chapterTools = document.querySelector('#story-chapters-panel');
  let target;
  if (step === 'draft') {
    target = story.title ? document.querySelector('#story-text') : document.querySelector('#story-title');
  } else if (step === 'characters' || step === 'places') {
    details.open = true;
    target = document.querySelector(`#story-${step} input`)
      || document.querySelector(`#story-${step} .story-picker-create`)
      || document.querySelector(`#story-${step}`);
  } else if (step === 'chapters') {
    target = parseStoryChapters(story.text || '').length
      ? document.querySelector('#story-chapter-list .story-chapter-jump')
      : document.querySelector('#story-text');
  } else if (step === 'events') {
    target = story.title
      ? document.querySelector('#story-form button[type="submit"]')
      : document.querySelector('#story-title');
  } else if (step === 'continuity') {
    chapterTools.open = true;
    target = chapterTools.querySelector('summary');
  } else if (step === 'reading') {
    target = editorForm.querySelector('#story-text');
  }
  if (target) {
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: getMotionScrollBehavior(), block: 'center' });
      target.focus?.({ preventScroll: true });
    });
  }
}

function getSeriesBooks(seriesId) {
  return getProjectDashboardStories().filter((story) => story.seriesId === seriesId)
    .sort((a, b) => a.seriesOrder - b.seriesOrder || (a.title || '').localeCompare(b.title || ''));
}

function getNextSeriesBookOrder(seriesId, excludeStoryId = '') {
  const books = getSeriesBooks(seriesId).filter((story) => story.id !== excludeStoryId);
  return Math.max(0, ...books.map((book) => book.seriesOrder)) + 1;
}

function getAvailableSeriesBookOrder(seriesId) {
  const usedOrders = new Set(getSeriesBooks(seriesId).map((book) => book.seriesOrder));
  for (let order = 1; order <= 1000; order += 1) {
    if (!usedOrders.has(order)) return order;
  }
  return null;
}

function updateSeriesBookDetails(changes, successMessage) {
  if (storyDraftPending && !flushStoryDraft()) return false;
  const nextStories = [...savedStories];
  const nextDrafts = { ...storyDrafts };
  const now = new Date().toISOString();
  let changedSaved = false;
  let changedDrafts = false;

  changes.forEach((change) => {
    const draft = nextDrafts[change.id];
    const source = draft || nextStories.find((story) => story.id === change.id);
    if (!source) return;
    const updated = {
      ...source,
      seriesId: change.seriesId,
      seriesOrder: change.seriesOrder,
      updatedAt: now,
    };
    if (draft) {
      nextDrafts[change.id] = updated;
      changedDrafts = true;
    } else {
      const index = nextStories.findIndex((story) => story.id === change.id);
      nextStories[index] = updated;
      changedSaved = true;
    }
  });

  if (!changedSaved && !changedDrafts) {
    showToast('This story is no longer available.');
    renderSeriesLibrary();
    return false;
  }
  const updates = [];
  if (changedSaved) updates.push([STORIES_STORAGE_KEY, nextStories]);
  if (changedDrafts) updates.push([STORY_DRAFTS_KEY, nextDrafts]);
  if (!commitStorageUpdates(updates)) {
    showToast('Could not update this series. Your browser storage may be full.');
    return false;
  }
  if (changedSaved) savedStories.splice(0, savedStories.length, ...nextStories);
  if (changedDrafts) {
    Object.keys(storyDrafts).forEach((id) => delete storyDrafts[id]);
    Object.assign(storyDrafts, nextDrafts);
  }
  scheduleFolderBackup();
  renderStories();
  renderProjectDashboard();
  renderSeriesLibrary();
  showToast(successMessage);
  return true;
}

function renderSharedSeriesPicker(container, records, selectedIds, kind) {
  container.replaceChildren();
  if (!records.length) {
    const empty = document.createElement('span');
    empty.className = 'series-empty-note';
    empty.textContent = kind === 'character' ? 'Create a character first to link one here.' : 'Create a place first to link one here.';
    container.append(empty);
    return;
  }
  records.forEach((record) => {
    const label = document.createElement('label');
    label.className = 'series-shared-option';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = record.id;
    checkbox.checked = selectedIds.includes(record.id);
    const name = document.createElement('span');
    name.textContent = record.name;
    label.append(checkbox, name);
    container.append(label);
  });
}

function updateStorySeriesPicker(selectedId = document.querySelector('#story-series')?.value || '') {
  const select = document.querySelector('#story-series');
  if (!select) return;
  select.replaceChildren(new Option('Not in a series', ''));
  bookSeries.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach((series) => {
    select.add(new Option(series.name, series.id));
  });
  select.value = bookSeries.some((series) => series.id === selectedId) ? selectedId : '';
  document.querySelector('#story-series-order').disabled = !select.value;
}

function renderSeriesLibrary() {
  const list = document.querySelector('#series-library');
  if (!list) return;
  list.replaceChildren();
  const selector = document.querySelector('#series-record-select');
  if (selector) {
    const selectedId = selector.value;
    selector.replaceChildren(new Option('Choose a series', ''));
    bookSeries.slice().sort((a, b) => a.name.localeCompare(b.name))
      .forEach((series) => selector.add(new Option(series.name, series.id)));
    selector.value = bookSeries.some((series) => series.id === selectedId) ? selectedId : '';
    document.querySelector('#series-edit-selected').disabled = !selector.value;
  }
  document.querySelector('#series-empty').classList.toggle('hidden', bookSeries.length > 0);
  renderNavigationContentCounts();
  updateStorySeriesPicker();
  if (!document.querySelector('#series-editor').classList.contains('hidden')) renderSeriesEventEditor();
  bookSeries.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach((series) => {
    const card = document.createElement('article');
    card.className = 'series-card';
    const header = document.createElement('div');
    header.className = 'series-card-heading';
    const copy = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = series.name;
    const summary = document.createElement('p');
    summary.textContent = series.summary || 'No series description yet.';
    copy.append(title, summary);
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'button button-outline';
    edit.dataset.editSeries = series.id;
    edit.textContent = 'Edit series';
    header.append(copy, edit);
    card.append(header);

    const books = getSeriesBooks(series.id);
    const bookHeading = document.createElement('h4');
    bookHeading.textContent = `Books (${books.length})`;
    card.append(bookHeading);
    if (books.length) {
      const bookList = document.createElement('ol');
      bookList.className = 'series-book-list';
      books.forEach((book, index) => {
        const row = document.createElement('li');
        row.className = 'series-book-row';
        const open = document.createElement('button');
        open.type = 'button';
        open.dataset.openSeriesBook = book.id;
        open.textContent = `${book.isDraft ? 'Draft · ' : ''}Book ${book.seriesOrder}: ${book.title || 'Untitled story'}`;
        const actions = document.createElement('div');
        actions.className = 'series-book-actions';
        [
          { action: 'move-up', label: `Move ${book.title || 'Untitled story'} earlier in ${series.name}`, text: 'Earlier', disabled: index === 0 },
          { action: 'move-down', label: `Move ${book.title || 'Untitled story'} later in ${series.name}`, text: 'Later', disabled: index === books.length - 1 },
        ].forEach(({ action, label, text, disabled }) => {
          const move = document.createElement('button');
          move.type = 'button';
          move.dataset.seriesBookAction = action;
          move.dataset.seriesId = series.id;
          move.dataset.storyId = book.id;
          move.setAttribute('aria-label', label);
          move.textContent = text;
          move.disabled = disabled;
          actions.append(move);
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'series-book-remove';
        remove.dataset.seriesBookAction = 'remove';
        remove.dataset.seriesId = series.id;
        remove.dataset.storyId = book.id;
        remove.setAttribute('aria-label', `Remove ${book.title || 'Untitled story'} from ${series.name}`);
        remove.textContent = 'Remove from series';
        actions.append(remove);
        row.append(open, actions);
        bookList.append(row);
      });
      card.append(bookList);
    } else {
      const empty = document.createElement('p');
      empty.className = 'series-empty-note';
      empty.textContent = 'No stories are linked yet. Add an ungrouped story below, or choose this series in a story’s details.';
      card.append(empty);
    }

    const allStories = getProjectDashboardStories();
    const availableStories = allStories
      .filter((story) => !story.seriesId)
      .sort((a, b) => (a.title || 'Untitled story').localeCompare(b.title || 'Untitled story'));
    const membership = document.createElement('div');
    membership.className = 'series-membership-tools';
    if (availableStories.length) {
      const label = document.createElement('label');
      label.textContent = 'Add an ungrouped story';
      const picker = document.createElement('select');
      picker.dataset.seriesStoryPicker = series.id;
      picker.setAttribute('aria-label', `Choose an ungrouped story to add to ${series.name}`);
      picker.add(new Option('Choose a story', ''));
      availableStories.forEach((story) => {
        picker.add(new Option(`${story.isDraft ? 'Draft · ' : ''}${story.title || 'Untitled story'}`, story.id));
      });
      label.append(picker);
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'button button-outline';
      add.dataset.seriesAddStory = series.id;
      add.textContent = 'Add to series';
      add.disabled = !getAvailableSeriesBookOrder(series.id) || !picker.value;
      const note = document.createElement('p');
      note.className = 'series-empty-note';
      note.textContent = 'To move a story from another series, change its Series field in story details.';
      membership.append(label, add, note);
    } else {
      const note = document.createElement('p');
      note.className = 'series-empty-note';
      note.textContent = allStories.length
        ? 'No ungrouped stories are available. To move one from another series, change its Series field in story details.'
        : 'Create a story first, then add it to this series here or from its story details.';
      membership.append(note);
    }
    card.append(membership);

    const links = document.createElement('p');
    links.className = 'series-card-links';
    const sharedCharacters = series.characterIds.map((id) => characters.find((item) => item.id === id)?.name).filter(Boolean);
    const sharedPlaces = series.placeIds.map((id) => places.find((item) => item.id === id)?.name).filter(Boolean);
    links.textContent = [
      sharedCharacters.length ? `Characters: ${sharedCharacters.join(', ')}` : 'No shared characters',
      sharedPlaces.length ? `Places: ${sharedPlaces.join(', ')}` : 'No shared places',
      `${series.events.length} event${series.events.length === 1 ? '' : 's'}`,
    ].join(' · ');
    card.append(links);
    if (series.events.length) {
      const eventHeading = document.createElement('h4');
      eventHeading.textContent = 'Series timeline';
      const timeline = document.createElement('ol');
      timeline.className = 'series-card-timeline';
      const orderByStory = new Map(books.map((book, index) => [book.id, index]));
      series.events.slice().sort((a, b) => {
        const aOrder = orderByStory.has(a.bookId) ? orderByStory.get(a.bookId) : -1;
        const bOrder = orderByStory.has(b.bookId) ? orderByStory.get(b.bookId) : -1;
        return aOrder - bOrder || series.events.indexOf(a) - series.events.indexOf(b);
      }).forEach((event) => {
        const row = document.createElement('li');
        const eventTitle = document.createElement('strong');
        eventTitle.textContent = event.title;
        const detail = document.createElement('span');
        const book = books.find((item) => item.id === event.bookId);
        detail.textContent = [book ? `Book ${book.seriesOrder}: ${book.title || 'Untitled story'}`
          : event.bookId ? 'Book no longer available' : 'Series-wide',
          event.chapter, event.description].filter(Boolean).join(' · ');
        row.append(eventTitle, detail);
        timeline.append(row);
      });
      card.append(eventHeading, timeline);
    }
    list.append(card);
  });
}

function renderSeriesEventEditor() {
  const list = document.querySelector('#series-events-list');
  list.replaceChildren();
  const seriesId = document.querySelector('#series-id').value;
  const books = seriesId ? getSeriesBooks(seriesId) : [];
  const bookPicker = document.querySelector('#series-event-book');
  const selectedBook = bookPicker.value;
  bookPicker.replaceChildren(new Option('Series-wide / not assigned', ''));
  books.forEach((book) => {
    bookPicker.add(new Option(`Book ${book.seriesOrder}: ${book.title || 'Untitled story'}`, book.id));
  });
  bookPicker.value = books.some((book) => book.id === selectedBook) ? selectedBook : '';
  const orderByStory = new Map(books.map((book, index) => [book.id, index]));
  editingSeriesEvents.slice().sort((a, b) => {
    const aOrder = orderByStory.has(a.bookId) ? orderByStory.get(a.bookId) : -1;
    const bOrder = orderByStory.has(b.bookId) ? orderByStory.get(b.bookId) : -1;
    return aOrder - bOrder || editingSeriesEvents.indexOf(a) - editingSeriesEvents.indexOf(b);
  }).forEach((event) => {
    const item = document.createElement('li');
    const text = document.createElement('span');
    const book = books.find((entry) => entry.id === event.bookId);
    text.textContent = [event.title, book ? `Book ${book.seriesOrder}: ${book.title || 'Untitled story'}`
      : event.bookId ? 'Book no longer available' : 'Series-wide',
      event.chapter, event.description].filter(Boolean).join(' · ');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.removeSeriesEvent = event.id;
    remove.setAttribute('aria-label', `Remove event: ${event.title}`);
    remove.textContent = 'Remove';
    item.append(text, remove);
    list.append(item);
  });
  document.querySelector('#series-events-empty').classList.toggle('hidden', editingSeriesEvents.length > 0);
}

function openSeriesEditor(seriesId = '') {
  const series = bookSeries.find((item) => item.id === seriesId);
  editingSeriesEvents = series ? series.events.map((event) => ({ ...event })) : [];
  document.querySelector('#series-id').value = series?.id || '';
  document.querySelector('#series-name').value = series?.name || '';
  document.querySelector('#series-summary').value = series?.summary || '';
  document.querySelector('#series-editor-title').textContent = series ? 'Edit series' : 'Create a series';
  document.querySelector('#series-delete').classList.toggle('hidden', !series);
  renderSharedSeriesPicker(document.querySelector('#series-characters'), characters,
    series?.characterIds || [], 'character');
  renderSharedSeriesPicker(document.querySelector('#series-places'), places,
    series?.placeIds || [], 'place');
  renderSeriesEventEditor();
  document.querySelector('#series-editor').classList.remove('hidden');
  document.querySelector('#series-name').focus();
}

function saveBookSeries(event) {
  event.preventDefault();
  const name = document.querySelector('#series-name').value.trim();
  const currentId = document.querySelector('#series-id').value || createId();
  if (bookSeries.some((series) => series.id !== currentId && series.name.toLowerCase() === name.toLowerCase())) {
    showToast('A series with that name already exists. Choose a different name.');
    document.querySelector('#series-name').focus();
    return;
  }
  const series = {
    id: currentId,
    name,
    summary: document.querySelector('#series-summary').value.trim(),
    characterIds: [...document.querySelectorAll('#series-characters input:checked')].map((input) => input.value),
    placeIds: [...document.querySelectorAll('#series-places input:checked')].map((input) => input.value),
    events: editingSeriesEvents,
    updatedAt: new Date().toISOString(),
  };
  const next = [...bookSeries];
  const index = next.findIndex((item) => item.id === currentId);
  if (index >= 0) next[index] = series;
  else next.unshift(series);
  if (!writeStorage(SERIES_STORAGE_KEY, next)) {
    showToast('Could not save this series. Your browser storage may be full.');
    return;
  }
  bookSeries = next;
  document.querySelector('#series-editor').classList.add('hidden');
  renderStories();
  scheduleFolderBackup();
  showToast(index >= 0 ? 'Series updated.' : 'Series created.');
}

function deleteBookSeries() {
  const seriesId = document.querySelector('#series-id').value;
  const series = bookSeries.find((item) => item.id === seriesId);
  if (series) requestDeleteItem(seriesId, 'book-series', series, document.querySelector('#series-delete'));
}

function openStoryEditor(storyId = '', returnFocus = document.activeElement) {
  flushStoryDraft();
  window.clearTimeout(storyContinuityTimer);
  storyContinuityTimer = 0;
  storyEditorSavedRange = null;
  activeStoryId = storyId || createId();
  storyReturnFocus = returnFocus;
  const saved = savedStories.find((story) => story.id === activeStoryId);
  const draft = storyDrafts[activeStoryId];
  storyCompareSelection = [];
  document.querySelector('#story-note-chapter').value = '';
  document.querySelector('#story-toolbar-tools').open = false;
  const templatePanel = document.querySelector('#story-template-panel');
  templatePanel.classList.toggle('hidden', Boolean(saved || draft));
  templatePanel.open = false;
  document.querySelector('#story-template-select').value = '';
  renderStoryTemplatePreview('');
  const story = draft || saved || {
    id: activeStoryId, title: '', text: '', titleFont: 'playfair', bodyFont: editorPreferences.defaultFont,
    backgroundColor: writingPreferences.readingAppearance, image: '',
    ...normalizeStoryMeta({ kind: writingPreferences.defaultKind }),
  };
  document.querySelector('#story-title').value = story.title;
  document.querySelector('#story-text').value = story.text;
  renderStoryEditorContent(story.text);
  document.querySelector('#story-title-font').value = story.titleFont || 'playfair';
  document.querySelector('#story-body-font').value = story.bodyFont || 'dm-sans';
  document.querySelector('#story-background').value = normalizeStoryBackground(story.backgroundColor);
  document.querySelector('#story-background-hex').value = normalizeStoryBackground(story.backgroundColor);
  document.querySelector('#story-image-url').value = story.image;
  syncStoryImageChip();
  const meta = normalizeStoryMeta(story);
  document.querySelector('#story-kind').value = meta.kind;
  document.querySelector('#story-progress').value = meta.progress;
  updateStorySeriesPicker(meta.seriesId);
  document.querySelector('#story-series-order').value = String(meta.seriesOrder);
  document.querySelector('#story-word-goal').value = String(meta.wordGoal);
  document.querySelector('#story-summary').value = meta.summary;
  document.querySelector('#story-setting').value = meta.setting;
  document.querySelector('#story-tags').value = meta.tags.join(', ');
  document.querySelector('#story-details').open = Boolean(meta.kind !== writingPreferences.defaultKind
    || meta.progress !== 'drafting' || meta.seriesId || meta.seriesOrder !== 1 || meta.wordGoal !== 50_000
    || meta.summary || meta.setting || meta.tags.length || meta.characterIds.length || meta.placeIds.length);
  document.querySelector('#story-chapter-places').value = JSON.stringify(meta.chapterPlaces);
  document.querySelector('#story-chapter-meta-data').value = JSON.stringify(meta.chapterMeta);
  activeStoryChapterIndex = meta.chapterMeta.length ? 0 : -1;
  loadCinemaSceneOrganization(activeStoryId);
  renderStoryNotesAndTodos(meta);
  renderStoryCharacterPicker(meta.characterIds);
  renderStoryPlacePicker([...new Set([...meta.placeIds, ...meta.chapterPlaces.map((entry) => entry.placeId)])]);
  renderStoryPeekList();
  document.querySelector('#story-peek-content').classList.add('hidden');
  document.querySelector('#story-peek-toggle').textContent = 'Open';
  document.querySelector('#story-peek-toggle').setAttribute('aria-expanded', 'false');
  document.querySelector('#story-peek-panel').classList.remove('is-expanded');
  document.querySelector('#story-peek-panel').style.height = '';
  document.querySelector('#story-mention-suggestions').classList.add('hidden');
  storyChaptersNeedingTimestamp.clear();
  const storyChapters = parseStoryChapters(story.text);
  lastStoryWordCount = updateStoryCounter(story.text, storyChapters);
  storyEditorOverLimit = story.text.length > STORY_CHARACTER_LIMIT;
  renderWritingGoal();
  storyEditorMode = 'writing';
  document.querySelector('#story-chapters-panel').open = false;
  renderStoryChapters(storyChapters, story.text);
  renderStoryHistory();
  disarmStoryDiscard();
  document.querySelector('#story-editor-title').textContent = story.title || 'Write a story';
  updateStorySaveStatus(draft || saved ? 'saved' : 'unsaved');
  setStoryDialogMode('edit');
  const dialog = document.querySelector('#story-dialog');
  if (!dialog.open) dialog.showModal();
  if (storyEditingMode === 'scene') {
    ensureCinemaReader().then(() => renderLiveStoryScenePreview()).catch((error) => {
      console.error('FictionCinema could not load the scene preview.', error);
      showToast('FictionCinema preview could not be loaded.');
    });
  }
  document.querySelector('#story-style-settings').open = Boolean(story.image
    || story.titleFont !== 'playfair' || story.bodyFont !== 'dm-sans'
    || story.backgroundColor !== DEFAULT_STORY_BACKGROUND);
  updateStoryPreview(story);
  updateStoryFormatToolbar();
  syncModalScrollLock();
  updateBackToTopVisibility();
  document.querySelector('#story-title').focus();
}

function saveProjectWordGoal() {
  const storyId = document.querySelector('#project-dashboard-story').value;
  const input = document.querySelector('#project-dashboard-word-goal');
  const requestedGoal = Number(input.value);
  if (!Number.isFinite(requestedGoal) || requestedGoal < 100 || requestedGoal > 1_000_000) {
    showToast('Choose a project word goal between 100 and 1,000,000.');
    renderProjectDashboard();
    return;
  }
  const wordGoal = Math.round(requestedGoal / 100) * 100;
  const currentDraft = storyDrafts[storyId];
  if (currentDraft) {
    const nextDrafts = { ...storyDrafts, [storyId]: { ...currentDraft, wordGoal, updatedAt: new Date().toISOString() } };
    if (!writeStorage(STORY_DRAFTS_KEY, nextDrafts)) {
      showToast('Could not save this project word goal. Your browser storage may be full.');
      renderProjectDashboard();
      return;
    }
    Object.keys(storyDrafts).forEach((id) => delete storyDrafts[id]);
    Object.assign(storyDrafts, nextDrafts);
  } else {
    const nextStories = savedStories.map((story) => story.id === storyId
      ? { ...story, wordGoal, updatedAt: new Date().toISOString() } : story);
    if (!nextStories.some((story) => story.id === storyId)) {
      renderProjectDashboard();
      return;
    }
    if (!writeStorage(STORIES_STORAGE_KEY, nextStories)) {
      showToast('Could not save this project word goal. Your browser storage may be full.');
      renderProjectDashboard();
      return;
    }
    savedStories.splice(0, savedStories.length, ...nextStories);
  }
  scheduleFolderBackup();
  renderStories();
  renderProjectDashboard();
}

function saveCurrentStory() {
  flushStoryEditorViews();
  flushStoryEditorContinuity();
  const story = currentStoryDraft();
  if (story.text.length > STORY_CHARACTER_LIMIT) {
    showToast(`Shorten this story to ${STORY_CHARACTER_LIMIT.toLocaleString()} characters or fewer before saving.`);
    document.querySelector('#story-rich-text').focus();
    return false;
  }
  if (!story.title) {
    showToast('Add a title so you can find this story later.');
    document.querySelector('#story-title').focus();
    return;
  }
  if (story.image && !validImageSource(story.image)) {
    showToast('Add a direct http(s) image link or upload an image file.');
    document.querySelector('#story-image-url').focus();
    return;
  }
  if (story.seriesId && getSeriesBooks(story.seriesId).some((book) => book.id !== story.id && book.seriesOrder === story.seriesOrder)) {
    showToast(`Book ${story.seriesOrder} is already in this series. Choose a different book number.`);
    document.querySelector('#story-series-order').focus();
    return;
  }
  const nextStories = [...savedStories];
  const existingIndex = nextStories.findIndex((item) => item.id === story.id);
  if (existingIndex >= 0) nextStories[existingIndex] = story;
  else nextStories.unshift(story);
  updateStorySaveStatus('saving');
  if (!writeStorage(STORIES_STORAGE_KEY, nextStories)) {
    updateStorySaveStatus('unsaved');
    showToast('Could not save this story. Your browser storage may be full.');
    return;
  }
  const previousSaved = savedStories.find((item) => item.id === story.id);
  savedStories.splice(0, savedStories.length, ...nextStories);
  cancelStoryDraftSave();
  delete storyDrafts[story.id];
  if (previousSaved && !(storyVersions[story.id] || []).length) recordStoryVersion(previousSaved);
  recordStoryVersion(story);
  renderStoryHistory();
  if (!writeStorage(STORY_DRAFTS_KEY, storyDrafts)) {
    showToast('Story saved, but its temporary draft could not be cleared.');
  }
  updateStorySaveStatus('saved');
  document.querySelector('#story-editor-title').textContent = story.title;
  persistCharacterLibrary();
  renderStories();
  renderPlaces();
  renderProjectDashboard();
  showToast('Story saved.');
  return true;
}

var storyDraftTimer = 0;
var storyDraftPending = false;

function saveStoryDraft() {
  storyDraftPending = true;
  updateStorySaveStatus('unsaved');
  window.clearTimeout(storyDraftTimer);
  storyDraftTimer = window.setTimeout(flushStoryDraft, 450);
}

function cancelStoryDraftSave() {
  window.clearTimeout(storyDraftTimer);
  storyDraftPending = false;
}

function flushPendingDrafts() {
  flushDraftSave();
  flushStoryDraft();
  flushDialogueDraft();
  flushPlaceDraft();
}

function flushStoryDraft() {
  flushStoryEditorViews();
  if (!storyDraftPending) return true;
  const draft = currentStoryDraft();
  if (draft.text.length > STORY_CHARACTER_LIMIT) {
    cancelStoryDraftSave();
    updateStorySaveStatus('unsaved');
    showToast(`Autosave paused: shorten this story to ${STORY_CHARACTER_LIMIT.toLocaleString()} characters or fewer.`);
    return false;
  }
  cancelStoryDraftSave();
  const saved = savedStories.find((story) => story.id === draft.id);
  const unchanged = saved && saved.title === draft.title && saved.text === draft.text
    && saved.titleFont === draft.titleFont && saved.bodyFont === draft.bodyFont
    && saved.backgroundColor === draft.backgroundColor && saved.image === draft.image
    && storyMetaEqual(saved, draft);
  if (unchanged) {
    delete storyDrafts[draft.id];
    const saved = writeStorage(STORY_DRAFTS_KEY, storyDrafts);
    if (saved) scheduleFolderBackup();
    window.dispatchEvent(new CustomEvent('FictionTales:story-draft-updated', { detail: { id: draft.id } }));
    updateStorySaveStatus(saved ? 'saved' : 'unsaved');
    return saved;
  }
  storyDrafts[draft.id] = draft;
  updateStorySaveStatus('saving');
  if (!writeStorage(STORY_DRAFTS_KEY, storyDrafts)) {
    updateStorySaveStatus('unsaved');
    showToast('Could not autosave this draft. Save the story before closing.');
    return false;
  }
  scheduleFolderBackup();
  updateStorySaveStatus('saved');
  document.querySelector('#story-editor-title').textContent = draft.title || 'Write a story';
  window.dispatchEvent(new CustomEvent('FictionTales:story-draft-updated', { detail: { id: draft.id } }));
  return true;
}

var storageMeterTimer = 0;
var storageWarned = false;
const UI_PREFS_KEY = 'FictionTales.ui.v1';
const UI_PREF_FIELDS = {
  '#cast-sort': 'castSort',
  '#story-sort': 'storySort', '#story-filter-kind': 'storyKind', '#story-filter-progress': 'storyProgress', '#story-export-format': 'storyExport',
  '#place-sort': 'placeSort', '#place-filter-kind': 'placeKind',
  '#settings-default-font': 'storyDefaultFont',
  '#settings-font-size': 'storyFontSize',
  '#settings-line-spacing': 'storyLineSpacing',
  '#settings-editor-width': 'storyEditorWidth',
  '#settings-story-type': 'storyDefaultKind',
  '#settings-chapter-format': 'storyChapterFormat',
  '#settings-word-count': 'storyWordCount',
  '#settings-reading-appearance': 'storyReadingAppearance',
};
let deferredInstallPrompt = null;
let appInstalledThisSession = false;
let globalSearchTimer = 0;
let storageEstimateGeneration = 0;
const globalSearchResults = document.querySelector('#global-search-results');

function estimateStorageBytes() {
  return window.FictionTaleStorage.getUsageBytes();
}

function updateStorageMeter() {
  storageMeterTimer = 0;
  const appUsage = document.querySelector('#settings-app-usage');
  const browserUsage = document.querySelector('#settings-browser-usage');
  let bytes = null;
  try {
    bytes = estimateStorageBytes();
  } catch (error) {
    console.warn('Could not read FictionTale storage use.', error);
  }
  const usageWarning = Number.isFinite(bytes)
    ? ''
    : 'FictionTale could not measure its saved data. Check for save warnings and keep a separate backup.';
  if (appUsage) appUsage.textContent = formatStorageSize(bytes);
  const estimateGeneration = ++storageEstimateGeneration;
  browserStorageRatio = null;
  storageMeasurementError = usageWarning;
  if (browserUsage) {
    browserUsage.textContent = 'Checking browser storage…';
    browserUsage.classList.remove('is-high');
  }
  updateWorkspaceStorageStatus();
  renderStorageWarning();
  let estimateMethod;
  try {
    estimateMethod = navigator.storage?.estimate;
  } catch (error) {
    console.warn('Could not access the browser storage estimate.', error);
  }
  if (typeof estimateMethod === 'function') {
    Promise.resolve().then(() => estimateMethod.call(navigator.storage)).then(({ usage, quota }) => {
      if (estimateGeneration !== storageEstimateGeneration) return;
      if (typeof usage !== 'number' || typeof quota !== 'number' || quota <= 0) {
        if (browserUsage) browserUsage.textContent = 'Usage estimate unavailable.';
        storageMeasurementError = [usageWarning, 'The browser did not provide a storage estimate. Keep a separate backup and watch for save warnings.']
          .filter(Boolean).join(' ');
        renderStorageWarning();
        return;
      }
      const ratio = usage / quota;
      browserStorageRatio = ratio;
      storageMeasurementError = usageWarning;
      if (browserUsage) {
        browserUsage.textContent = `${formatStorageSize(usage)} of ${formatStorageSize(quota)} used`;
        browserUsage.classList.toggle('is-high', ratio >= 0.8);
      }
      updateWorkspaceStorageStatus();
      renderStorageWarning();
      if (ratio > 0.9 && !storageWarned) {
        storageWarned = true;
        showToast('Browser storage is nearly full. Export a full backup from Settings before clearing unused data.');
      }
    }).catch((error) => {
      if (estimateGeneration !== storageEstimateGeneration) return;
      console.warn('Could not estimate browser storage quota.', error);
      if (browserUsage) {
        browserUsage.textContent = 'Could not read browser storage usage.';
        browserUsage.classList.remove('is-high');
      }
      storageMeasurementError = [usageWarning, 'The browser could not report its storage quota. Keep a separate backup and watch for save warnings.']
        .filter(Boolean).join(' ');
      renderStorageWarning();
    });
  } else {
    if (browserUsage) {
      browserUsage.textContent = 'Usage estimate unavailable in this browser.';
      browserUsage.classList.remove('is-high');
    }
    storageMeasurementError = [usageWarning, 'This browser cannot report its storage quota. Keep a separate backup and watch for save warnings.']
      .filter(Boolean).join(' ');
    renderStorageWarning();
  }
}

function renderStoragePersistenceStatus(status) {
  const label = document.querySelector('#settings-storage-persistence');
  const detail = document.querySelector('#settings-storage-persistence-detail');
  if (!label || !detail) return;
  const copy = {
    checking: ['Checking…', 'Checking whether this browser protects saved data from automatic eviction.'],
    granted: ['Protection granted', 'This helps limit automatic eviction, but browser data clearing or inactivity cleanup can still remove your work. Keep an external backup.'],
    'not-granted': ['Not granted', 'This browser may remove site data under storage pressure or after inactivity. Keep an external backup.'],
    unsupported: ['Not available', 'This browser does not support persistent-storage protection. Keep an external backup.'],
    error: ['Could not confirm', 'The browser could not confirm persistent-storage protection. Keep an external backup.'],
  }[status] || ['Could not confirm', 'The browser could not confirm persistent-storage protection. Keep an external backup.'];
  label.textContent = copy[0];
  detail.textContent = copy[1];
}

async function updateStoragePersistenceStatus(request = false) {
  const generation = ++persistenceStatusRequestGeneration;
  renderStoragePersistenceStatus('checking');
  const status = request
    ? await window.FictionTaleStorage.requestPersistence()
    : await window.FictionTaleStorage.getPersistenceStatus();
  if (generation !== persistenceStatusRequestGeneration) return;
  storagePersistenceGranted = status === 'granted';
  renderStoragePersistenceStatus(status);
}

function requestStoragePersistence(allowRetry = false) {
  if (!hasSuccessfulStorageWrite || (storagePersistenceRequestAttempted
    && (!allowRetry || storagePersistenceGranted))) return;
  storagePersistenceRequestAttempted = true;
  updateStoragePersistenceStatus(true);
}

function backupReminderText(timestamp = readStorage(BACKUP_LAST_KEY, '')) {
  const latestAttempt = getBackupHistory()[0];
  if (latestAttempt?.status === 'failed' || latestAttempt?.status === 'permission-needed') {
    return 'Backup needed · latest attempt did not complete';
  }
  if (latestAttempt?.status === 'download-requested') {
    return 'Download requested · save not confirmed';
  }
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return 'Backup needed';
  const ageDays = Math.max(0, Math.floor((Date.now() - parsed) / 86400000));
  const date = new Date(parsed).toLocaleDateString();
  return ageDays >= 7 ? `Backup needed · ${date}` : `Backup ${date}`;
}

function updateWorkspaceStorageStatus() {
  const status = document.querySelector('#workspace-storage-status');
  if (!status) return;
  const isLow = browserStorageRatio !== null && browserStorageRatio >= 0.8;
  const backupStatus = backupReminderText();
  const lastBackup = readStorage(BACKUP_LAST_KEY, '');
  const hasSaveError = storageProblemKeys.size > 0 || Boolean(storageAvailabilityError);
  const statusLabel = document.querySelector('#workspace-storage-label');
  const statusDetail = document.querySelector('#workspace-storage-detail');
  statusLabel.textContent = hasSaveError ? 'Unsaved changes'
    : storageSaveState === 'saving' ? 'Saving…' : 'Saved';
  statusDetail.textContent = storageAvailabilityError
    ? 'Browser storage is unavailable'
    : corruptedStorageKeys.size ? 'Saved data could not be read; restore from a backup before editing'
      : hasSaveError ? 'A save failed; changes are not safely stored'
      : `${storageSaveState === 'saving' ? 'Waiting for storage confirmation' : 'Saved to this device'}${isLow ? ' · Storage nearly full' : ''} · ${backupStatus}`;
  status.classList.toggle('is-warning', isLow || backupStatus.startsWith('Backup needed')
    || backupStatus.startsWith('Download requested'));
  status.classList.toggle('has-error', hasSaveError);
  status.setAttribute('aria-label', `${statusLabel.textContent}. ${statusDetail.textContent}. Open Data and Storage settings.`);
  const backupDate = Date.parse(lastBackup);
  const latestAttempt = getBackupHistory()[0];
  status.title = latestAttempt
    ? `Latest backup attempt: ${latestAttempt.status} at ${new Date(latestAttempt.timestamp).toLocaleString()} to ${latestAttempt.destination} (${latestAttempt.location}). Open Data & Storage for backup history.`
    : `Last backup: ${Number.isFinite(backupDate) ? new Date(backupDate).toLocaleString() : 'none recorded'}. Open Data & Storage to export or restore a backup.`;
}

function renderStorageWarning() {
  const warning = document.querySelector('#settings-storage-warning');
  if (!warning) return;
  if (storageAvailabilityError) {
    warning.textContent = storageAvailabilityError;
    warning.classList.remove('hidden');
  } else if (corruptedStorageKeys.size) {
    warning.textContent = 'Some saved data could not be read. The original stored value is preserved. Import a valid backup before editing the affected section.';
    warning.classList.remove('hidden');
  } else if (storageProblemKeys.size) {
    warning.textContent = storageProblemMessages.values().next().value
      || 'A save could not be completed. Export a full backup now and check available browser storage before continuing.';
    warning.classList.remove('hidden');
  } else if (browserStorageRatio !== null && browserStorageRatio >= 0.8) {
    warning.textContent = `Browser storage is about ${Math.round(browserStorageRatio * 100)}% full. Export a full backup and free unused browser storage before it reaches its limit.`;
    warning.classList.remove('hidden');
  } else if (storageMeasurementError) {
    warning.textContent = storageMeasurementError;
    warning.classList.remove('hidden');
  } else {
    warning.classList.add('hidden');
  }
}

function ensureBackupStorageReadable() {
  if (projectInitializationError) {
    storageAvailabilityError = `The project library could not be loaded. Restore browser storage or use another backup before continuing. ${projectInitializationError}`;
  } else if (window.FictionTaleStorage.hasUnavailableIndexedData()) {
    storageAvailabilityError = 'Some existing saved data is unavailable. Restore browser storage or use another backup before importing or exporting.';
    storageProblemKeys.add('backup storage unavailable');
    updateWorkspaceStorageStatus();
    renderStorageWarning();
    return false;
  }
  return true;
}

function ensureBackupStorageWritable() {
  if (!ensureBackupStorageReadable()) return false;
  if (!window.FictionTaleStorage.canUseLocalStorage()) {
    localStorageUnavailable = true;
    storageAvailabilityError = 'Browser storage is not writable. Restore storage access before importing a backup.';
  } else if (localStorageUnavailable) {
    localStorageUnavailable = false;
    storageAvailabilityError = '';
    storageProblemKeys.delete('browser storage');
  }
  if (!storageAvailabilityError) {
    storageProblemKeys.delete('backup storage unavailable');
    updateWorkspaceStorageStatus();
    renderStorageWarning();
    return true;
  }
  storageProblemKeys.add('backup storage unavailable');
  updateWorkspaceStorageStatus();
  renderStorageWarning();
  return false;
}

function formatStorageSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Unavailable';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function updateStorageMeterSoon() {
  if (storageMeterTimer) return;
  storageMeterTimer = window.setTimeout(updateStorageMeter, 700);
}

// The theme lives on <html> only (the inline script in index.html sets it before first paint).
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  delete document.body.dataset.theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#16284a' : '#c8d6e2';
  updateThemeToggle(theme);
}

function initUiPrefs() {
  const prefs = readStorage(UI_PREFS_KEY, {}) || {};
  const defaultFontField = document.querySelector('#settings-default-font');
  defaultFontField.replaceChildren(...[...document.querySelector('#story-body-font').options]
    .map((option) => new Option(option.textContent, option.value)));
  const savedTheme = prefs.theme === 'dark' || prefs.theme === 'light'
    ? prefs.theme
    : document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  applyTheme(savedTheme);
  setStoryEditingMode(prefs.storyEditingMode === 'scene' ? 'scene' : 'prose', false);
  document.querySelector('#theme-toggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
    const current = readStorage(UI_PREFS_KEY, {}) || {};
    current.theme = theme;
    writeStorage(UI_PREFS_KEY, current);
  });
  Object.entries(UI_PREF_FIELDS).forEach(([selector, key]) => {
    const field = document.querySelector(selector);
    if (!field) return;
    if (typeof prefs[key] === 'string' && [...field.options].some((option) => option.value === prefs[key])) {
      field.value = prefs[key];
    }
    field.addEventListener('change', () => {
      const current = readStorage(UI_PREFS_KEY, {}) || {};
      current[key] = field.value;
      writeStorage(UI_PREFS_KEY, current);
      if (selector.startsWith('#settings-')) {
        applyEditorPreferences();
        applyWritingPreferences();
      }
    });
  });
  const accessibilityFields = {
    '#settings-reduced-motion': 'reducedMotion',
    '#settings-high-contrast': 'highContrast',
    '#settings-large-text': 'largeText',
  };
  Object.entries(accessibilityFields).forEach(([selector, key]) => {
    const field = document.querySelector(selector);
    field.checked = prefs[key] === true;
    field.addEventListener('change', () => {
      const status = document.querySelector('#settings-accessibility-preview-status');
      if (accessibilityPreviewActive) {
        applyAccessibilityPreferences();
        status.textContent = 'Preview updated. Choose Save & apply to keep these settings, or cancel to discard them.';
      } else {
        status.textContent = 'These changes are not active or saved yet. Choose Preview changes to try them.';
      }
    });
  });
  document.querySelector('#settings-accessibility-preview').addEventListener('click', () => {
    accessibilityPreviewActive = true;
    applyAccessibilityPreferences();
    document.querySelector('#settings-accessibility-preview-controls').classList.remove('hidden');
    document.querySelector('#settings-accessibility-preview-status').textContent =
      'Preview active. Changes are temporary; choose Save & apply to keep them.';
  });
  document.querySelector('#settings-accessibility-apply').addEventListener('click', () => {
    const current = readStorage(UI_PREFS_KEY, {}) || {};
    Object.assign(current, accessibilityPreferencesFromControls());
    if (!writeStorage(UI_PREFS_KEY, current)) {
      document.querySelector('#settings-accessibility-preview-status').textContent =
        'Could not save these settings. The preview is still active; check the storage warning before closing Settings.';
      return;
    }
    accessibilityPreviewActive = false;
    document.querySelector('#settings-accessibility-preview-controls').classList.add('hidden');
    document.querySelector('#settings-accessibility-preview-status').textContent =
      'Settings saved on this device and will stay active after reload.';
  });
  document.querySelector('#settings-accessibility-cancel').addEventListener('click', cancelAccessibilityPreview);
  applyEditorPreferences();
  applyWritingPreferences();
  applyAccessibilityPreferences();
}

function applyEditorPreferences() {
  editorPreferences = {
    defaultFont: document.querySelector('#settings-default-font').value,
    fontSize: document.querySelector('#settings-font-size').value,
    lineSpacing: document.querySelector('#settings-line-spacing').value,
    editorWidth: document.querySelector('#settings-editor-width').value,
  };
  const editor = document.querySelector('#story-form');
  editor.style.setProperty('--story-editor-font-size', `${editorPreferences.fontSize}px`);
  editor.style.setProperty('--story-editor-line-spacing', editorPreferences.lineSpacing);
  editor.style.setProperty('--story-editor-width', editorPreferences.editorWidth);
}

function applyWritingPreferences() {
  writingPreferences = {
    defaultKind: document.querySelector('#settings-story-type').value || WRITING_PREFERENCES_DEFAULTS.defaultKind,
    chapterFormat: document.querySelector('#settings-chapter-format').value || WRITING_PREFERENCES_DEFAULTS.chapterFormat,
    wordCount: document.querySelector('#settings-word-count').value || WRITING_PREFERENCES_DEFAULTS.wordCount,
    readingAppearance: document.querySelector('#settings-reading-appearance').value || WRITING_PREFERENCES_DEFAULTS.readingAppearance,
  };
  updateStoryCounter(document.querySelector('#story-text').value);
}

function accessibilityPreferencesFromControls() {
  return {
    reducedMotion: document.querySelector('#settings-reduced-motion').checked,
    highContrast: document.querySelector('#settings-high-contrast').checked,
    largeText: document.querySelector('#settings-large-text').checked,
  };
}

function applyAccessibilityPreferences(preferences = accessibilityPreferencesFromControls()) {
  const root = document.documentElement;
  root.classList.toggle('accessibility-reduced-motion', preferences.reducedMotion);
  root.classList.toggle('accessibility-high-contrast', preferences.highContrast);
  root.classList.toggle('accessibility-large-text', preferences.largeText);
  document.querySelector('#settings-accessibility-motion-status').textContent =
    `Motion preview: animation ${preferences.reducedMotion ? 'reduced' : 'on'}`;
}

function cancelAccessibilityPreview() {
  const saved = readStorage(UI_PREFS_KEY, {}) || {};
  const preferences = {
    reducedMotion: saved.reducedMotion === true,
    highContrast: saved.highContrast === true,
    largeText: saved.largeText === true,
  };
  document.querySelector('#settings-reduced-motion').checked = preferences.reducedMotion;
  document.querySelector('#settings-high-contrast').checked = preferences.highContrast;
  document.querySelector('#settings-large-text').checked = preferences.largeText;
  applyAccessibilityPreferences(preferences);
  accessibilityPreviewActive = false;
  document.querySelector('#settings-accessibility-preview-controls').classList.add('hidden');
  document.querySelector('#settings-accessibility-preview-status').textContent =
    'Preview cancelled. Your saved accessibility settings are unchanged.';
}

function updateThemeToggle(theme) {
  const button = document.querySelector('#theme-toggle');
  const dark = theme === 'dark';
  button.setAttribute('aria-pressed', String(dark));
  button.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  button.innerHTML = `${dark ? '☀' : '☾'} <span>${dark ? 'Light mode' : 'Dark mode'}</span>`;
}

function getBackupHistory() {
  if (backupHistoryRecords) return backupHistoryRecords;
  const stored = readStorage(BACKUP_HISTORY_KEY, []);
  backupHistoryRecords = Array.isArray(stored)
    ? stored.filter((entry) => entry && typeof entry === 'object'
      && typeof entry.timestamp === 'string' && Number.isFinite(Date.parse(entry.timestamp))
      && typeof entry.destination === 'string' && typeof entry.location === 'string'
      && ['completed', 'download-requested', 'failed', 'permission-needed'].includes(entry.status))
      .slice(0, 10)
      .map((entry) => ({
        timestamp: entry.timestamp,
        destination: entry.destination.slice(0, 80),
        location: entry.location.slice(0, 120),
        status: entry.status,
        successful: entry.successful === true && ['completed', 'download-requested'].includes(entry.status),
        details: typeof entry.details === 'string' ? entry.details.slice(0, 240) : '',
      }))
    : [];
  return backupHistoryRecords;
}

function recordBackupAttempt({ destination, location, status, details, successful = false }) {
  const previousLatest = getBackupHistory()[0];
  const entry = {
    timestamp: new Date().toISOString(),
    destination: String(destination).slice(0, 80),
    location: String(location).slice(0, 120),
    status,
    successful,
    details: String(details).slice(0, 240),
  };
  backupHistoryRecords = [entry, ...getBackupHistory()].slice(0, 10);
  writeStorage(BACKUP_HISTORY_KEY, backupHistoryRecords);
  if (successful) writeStorage(BACKUP_LAST_KEY, entry.timestamp);
  renderBackupInformation();
  if (!successful && ['failed', 'permission-needed'].includes(status)
    && (previousLatest?.status !== status || previousLatest.details !== entry.details)) {
    showToast(`Backup did not complete: ${entry.details}`, {
      label: 'Review backup settings',
      onAction: () => openSettings(true),
      persistent: true,
    });
  }
}

function renderBackupInformation() {
  const history = getBackupHistory();
  const latest = history[0];
  const lastSuccessful = history.find((entry) => entry.successful);
  const lastBackup = readStorage(BACKUP_LAST_KEY, '');
  const lastBackupTime = Date.parse(lastBackup);
  const firstBackupReminder = document.querySelector('#settings-backup-reminder');
  const lastBackupLabel = document.querySelector('#settings-backup-last');
  const latestBackupLabel = document.querySelector('#settings-backup-latest');
  const historyList = document.querySelector('#settings-backup-history-list');
  if (firstBackupReminder) {
    firstBackupReminder.hidden = Boolean(lastSuccessful || Number.isFinite(lastBackupTime));
  }
  if (!lastBackupLabel || !latestBackupLabel) return;
  if (lastSuccessful) {
    const time = new Date(lastSuccessful.timestamp).toLocaleString();
    const result = lastSuccessful.status === 'download-requested'
      ? 'File created; browser save not confirmed'
      : 'File written successfully';
    lastBackupLabel.textContent = `Last successful backup: ${time} · ${lastSuccessful.destination} · ${lastSuccessful.location} · ${result}.`;
  } else if (Number.isFinite(lastBackupTime)) {
    lastBackupLabel.textContent = `Last backup recorded: ${new Date(lastBackupTime).toLocaleString()}. Its location and completion details were not saved by this version.`;
  } else {
    lastBackupLabel.textContent = 'No successful backup recorded yet.';
  }
  if (!latest) {
    latestBackupLabel.textContent = Number.isFinite(lastBackupTime)
      ? 'No detailed result is available for that earlier backup.'
      : 'No backup attempts recorded yet.';
    latestBackupLabel.classList.remove('is-warning', 'is-error');
  } else {
    const latestStatus = backupAttemptStatusLabel(latest.status);
    latestBackupLabel.textContent = `Latest attempt: ${latestStatus} · ${new Date(latest.timestamp).toLocaleString()} · ${latest.destination} · ${latest.location}. ${latest.details}`;
    latestBackupLabel.classList.toggle('is-error', latest.status === 'failed');
    latestBackupLabel.classList.toggle('is-warning', latest.status === 'permission-needed'
      || latest.status === 'download-requested');
  }
  if (historyList) {
    historyList.replaceChildren();
    history.slice(0, 5).forEach((entry) => {
      const item = document.createElement('li');
      if (entry.status === 'failed') item.classList.add('is-error');
      if (entry.status === 'permission-needed' || entry.status === 'download-requested') {
        item.classList.add('is-warning');
      }
      const status = document.createElement('strong');
      status.textContent = backupAttemptStatusLabel(entry.status);
      const details = document.createElement('small');
      details.textContent = `${new Date(entry.timestamp).toLocaleString()} · ${entry.destination} · ${entry.location}${entry.details ? ` · ${entry.details}` : ''}`;
      item.append(status, details);
      historyList.append(item);
    });
  }
  updateWorkspaceStorageStatus();
}

function backupAttemptStatusLabel(status) {
  if (status === 'completed') return 'Completed';
  if (status === 'download-requested') return 'Download requested; browser save not confirmed';
  if (status === 'permission-needed') return 'Not completed; folder permission needed';
  return 'Failed';
}

function markBackupCreated(destination, location, status = 'completed', details = '', successful = true) {
  recordBackupAttempt({ destination, location, status, details, successful });
}

function renderGlobalSearch() {
  const query = document.querySelector('#global-search-input').value.trim().toLowerCase();
  const list = document.querySelector('#global-search-list');
  list.replaceChildren();
  if (!query) {
    globalSearchResults.classList.add('hidden');
    return;
  }
  const results = [];
  characters.forEach((character) => {
    const detail = [character.role, character.description, character.story, character.goal, character.fear, character.secret,
      ...(character.traits || []), ...(character.groups || []), ...(character.tags || [])].filter(Boolean).join(' ');
    if (`${character.name} ${detail}`.toLowerCase().includes(query)) {
      results.push({ type: 'Character', title: character.name, detail: [character.role, character.description].filter(Boolean).join(' · '),
        open: (button) => openCharacterProfile(character, button) });
    }
  });
  const storiesById = new Map(savedStories.map((story) => [story.id, story]));
  Object.values(storyDrafts).forEach((story) => storiesById.set(story.id, story));
  storiesById.forEach((story) => {
    const detail = [story.text, story.summary, story.setting, ...(story.tags || []), ...storyCharacterNames(story), ...storyPlaceNames(story)].filter(Boolean).join(' ');
    if (`${story.title} ${detail}`.toLowerCase().includes(query)) {
      results.push({ type: storyDrafts[story.id] ? 'Story draft' : 'Story', title: story.title || 'Untitled story',
        detail: [story.summary, STORY_KINDS[story.kind] || 'Story'].filter(Boolean).join(' · '),
        open: (button) => openStoryEditor(story.id, button) });
    }
  });
  places.forEach((place) => {
    const detail = [place.summary, place.description, place.lore, place.partOf, ...place.tags, ...placeCharacterNames(place)].filter(Boolean).join(' ');
    if (`${place.name} ${detail}`.toLowerCase().includes(query)) {
      results.push({ type: 'Place', title: place.name, detail: [PLACE_KINDS[place.kind], place.summary].filter(Boolean).join(' · '),
        open: (button) => openPlaceEditor(place.id, button) });
    }
  });
  worldEntries.forEach((entry) => {
    const detail = [entry.summary, entry.description, entry.details, ...entry.tags].filter(Boolean).join(' ');
    if (`${entry.name} ${detail}`.toLowerCase().includes(query)) {
      results.push({ type: 'World entry', title: entry.name, detail: [WORLD_ENTRY_CATEGORIES[entry.category], entry.summary].filter(Boolean).join(' · '),
        open: (button) => openWorldEntryEditor(entry.id, button) });
    }
  });
  document.querySelector('#global-search-count').textContent = `${results.length} result${results.length === 1 ? '' : 's'}`;
  if (!results.length) {
    const empty = document.createElement('p');
    empty.className = 'global-search-empty';
    empty.textContent = 'No characters, stories, places, or world entries match that search.';
    list.append(empty);
  } else {
    results.slice(0, 30).forEach((result) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'global-search-result';
      const type = document.createElement('span');
      type.textContent = result.type;
      const text = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = result.title;
      const detail = document.createElement('small');
      detail.textContent = result.detail;
      text.append(title, detail);
      button.append(type, text);
      button.addEventListener('click', () => {
        globalSearchResults.classList.add('hidden');
        result.open(button);
      });
      list.append(button);
    });
  }
  globalSearchResults.classList.remove('hidden');
}

function initGlobalSearch() {
  const input = document.querySelector('#global-search-input');
  input.addEventListener('input', () => {
    window.clearTimeout(globalSearchTimer);
    globalSearchTimer = window.setTimeout(renderGlobalSearch, 120);
  });
  input.addEventListener('focus', renderGlobalSearch);
  document.querySelector('#global-search-close').addEventListener('click', () => {
    globalSearchResults.classList.add('hidden');
    input.value = '';
  });
  document.addEventListener('click', (event) => {
    if (event.target instanceof Node && !event.target.closest('.topbar') && !event.target.closest('#global-search-results')) {
      globalSearchResults.classList.add('hidden');
    }
  });
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      input.focus();
      input.select();
    } else if (event.key === 'Escape' && !globalSearchResults.classList.contains('hidden')) {
      globalSearchResults.classList.add('hidden');
      input.blur();
    }
  });
}

function initPwa() {
  window.addEventListener('beforeinstallprompt', (event) => {
    if (isAppRunningStandalone() || appInstalledThisSession) return;
    event.preventDefault();
    deferredInstallPrompt = event;
    syncInstallButton();
  });
  window.addEventListener('appinstalled', () => {
    appInstalledThisSession = true;
    deferredInstallPrompt = null;
    syncInstallButton();
    requestStoragePersistence(true);
  });
  const standaloneQuery = window.matchMedia('(display-mode: standalone)');
  if (typeof standaloneQuery.addEventListener === 'function') standaloneQuery.addEventListener('change', syncInstallButton);
  else standaloneQuery.addListener(syncInstallButton);
  window.addEventListener('resize', syncInstallButton, { passive: true });
  window.addEventListener('pageshow', syncInstallButton);
  document.querySelector('#install-app').addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      showManualInstallInstructions();
      return;
    }
    const installPrompt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    try {
      installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === 'accepted') appInstalledThisSession = true;
      syncInstallButton();
    } catch (error) {
      console.error('FictionTale could not open the install prompt.', error);
      syncInstallButton();
      showToast('The install prompt could not be opened. Try your browser’s menu to install the app.');
    }
  });
  syncInstallButton();
  if ('serviceWorker' in navigator && ['https:', 'http:'].includes(location.protocol)) {
    navigator.serviceWorker.register('./service-worker.js').then((registration) => {
      const notifyUpdateAvailable = (worker) => {
        if (!navigator.serviceWorker.controller || worker.state !== 'installed') return;
        showToast('A new version is available. Reload to update.', {
          label: 'Reload',
          persistent: true,
          onAction: () => {
            const waitingWorker = registration.waiting;
            if (!waitingWorker) {
              window.location.reload();
              return;
            }
            const reloadWhenActivated = () => {
              if (waitingWorker.state !== 'activated') return;
              waitingWorker.removeEventListener('statechange', reloadWhenActivated);
              window.location.reload();
            };
            waitingWorker.addEventListener('statechange', reloadWhenActivated);
            reloadWhenActivated();
            if (waitingWorker.state !== 'activated') {
              waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            }
          },
        });
      };
      if (registration.waiting) notifyUpdateAvailable(registration.waiting);
      registration.addEventListener('updatefound', () => {
        const installingWorker = registration.installing;
        if (installingWorker) installingWorker.addEventListener('statechange', () => {
          if (installingWorker.state === 'installed') notifyUpdateAvailable(installingWorker);
          if (installingWorker.state === 'redundant' && navigator.serviceWorker.controller) {
            showToast('The update could not be installed. Your current version remains available; check your connection and try again.');
          }
        });
      });
    }).catch((error) => {
      console.error('FictionTale offline support could not be enabled.', error);
    });
  }
}

function isAppRunningStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function syncInstallButton() {
  const button = document.querySelector('#install-app');
  const mobileBrowser = window.matchMedia('(max-width: 780px)').matches
    || window.matchMedia('(pointer: coarse)').matches
    || navigator.maxTouchPoints > 0
    || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  button.classList.toggle('hidden', isAppRunningStandalone() || appInstalledThisSession
    || (!deferredInstallPrompt && !mobileBrowser));
}

function showManualInstallInstructions() {
  const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  showToast(isAppleMobile
    ? 'To install, tap Share, then “Add to Home Screen”.'
    : 'To install, open your browser menu and choose “Install app” or “Add to Home screen”.');
}

document.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
  if (deleteDialog.open || document.querySelector('#image-crop-dialog').open) return;
  if (document.querySelector('#place-dialog').open) {
    event.preventDefault();
    document.querySelector('#place-form').requestSubmit();
  } else if (document.querySelector('#story-dialog').open) {
    event.preventDefault();
    saveCurrentStory();
  } else if (document.activeElement?.closest?.('#character-form')) {
    event.preventDefault();
    form.requestSubmit();
  }
});

function writeStorage(key, value, options) {
  const scopedKey = projectStorageKey(activeProjectId, key);
  pendingStorageKeys.add(scopedKey);
  storageSaveState = 'saving';
  updateWorkspaceStorageStatus();
  const saved = window.FictionTaleStorage.write(key, value, options);
  if (saved) updateStorageMeterSoon();
  else {
    pendingStorageKeys.delete(scopedKey);
    storageProblemKeys.add(scopedKey);
    if (!storageProblemMessages.has(scopedKey)) {
      storageProblemMessages.set(scopedKey, 'A save could not be completed. Check available browser storage before continuing.');
    }
    storageSaveState = pendingStorageKeys.size ? 'saving' : 'unsaved';
    updateWorkspaceStorageStatus();
    renderStorageWarning();
  }
  return saved;
}

function removeStorage(key) {
  const scopedKey = projectStorageKey(activeProjectId, key);
  pendingStorageKeys.add(scopedKey);
  storageSaveState = 'saving';
  updateWorkspaceStorageStatus();
  const removed = window.FictionTaleStorage.remove(key);
  if (removed) updateStorageMeterSoon();
  else {
    pendingStorageKeys.delete(scopedKey);
    storageProblemKeys.add(scopedKey);
    if (!storageProblemMessages.has(scopedKey)) {
      storageProblemMessages.set(scopedKey, 'A saved item could not be removed. Check available browser storage before continuing.');
    }
    storageSaveState = pendingStorageKeys.size ? 'saving' : 'unsaved';
    updateWorkspaceStorageStatus();
    renderStorageWarning();
  }
  return removed;
}

function snapshotStorage(key) {
  const value = readStorage(key, undefined);
  return {
    exists: value !== undefined,
    value,
    corrupted: projectStorage.isCorrupted(key),
  };
}

function restoreStorage(key, snapshot) {
  if (snapshot.corrupted) return projectStorage.restoreCorrupted(key);
  return snapshot.exists ? writeStorage(key, snapshot.value) : removeStorage(key);
}

function commitStorageUpdates(updates) {
  const previous = updates.map(([key]) => [key, snapshotStorage(key)]);
  for (let index = 0; index < updates.length; index += 1) {
    const [key, value] = updates[index];
    if (writeStorage(key, value)) continue;
    let restored = true;
    previous.slice(0, index).reverse().forEach(([savedKey, snapshot]) => {
      if (!restoreStorage(savedKey, snapshot)) restored = false;
    });
    if (!restored) console.error('Storage rollback failed after an incomplete library update.');
    return false;
  }
  return true;
}

function createRecentlyDeletedEntry(kind, record, related = {}) {
  return { id: createId(), kind, deletedAt: new Date().toISOString(), record, related };
}

function withRecentlyDeleted(entry) {
  return [entry, ...recentlyDeleted];
}

var draftSaveTimer = 0;
var draftSavePending = false;

function saveDraft() {
  draftSavePending = true;
  document.querySelector('#autosave-status').textContent = 'Saving…';
  window.clearTimeout(draftSaveTimer);
  draftSaveTimer = window.setTimeout(flushDraftSave, 450);
  return true;
}

function cancelDraftSave() {
  window.clearTimeout(draftSaveTimer);
  draftSavePending = false;
}

function flushDraftSave() {
  if (!draftSavePending) return true;
  cancelDraftSave();
  const saved = writeStorage(DRAFT_KEY, currentProfile());
  document.querySelector('#autosave-status').textContent = saved ? 'Draft saved' : 'Draft not saved';
  if (!saved && !draftSaveWarningShown) {
    showToast('Draft could not be saved. Export a backup or use Import JSON/CSV to restore it later.');
  }
  draftSaveWarningShown = !saved;
  if (saved) scheduleFolderBackup();
  return saved;
}

function traitsValue(traits) {
  return Array.isArray(traits) ? traits.join(', ') : String(traits || '');
}

function openFolderDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(FOLDER_DB_NAME, 1);
    request.addEventListener('upgradeneeded', () => {
      request.result.createObjectStore(FOLDER_STORE);
    });
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error));
  });
}

async function folderDatabaseRequest(mode, action) {
  const database = await openFolderDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(FOLDER_STORE, mode);
    const store = transaction.objectStore(FOLDER_STORE);
    const request = action(store);
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error));
    transaction.addEventListener('complete', () => database.close());
    transaction.addEventListener('abort', () => reject(transaction.error));
  });
}

async function rememberDataDirectory(handle) {
  await folderDatabaseRequest('readwrite', (store) => store.put(handle, FOLDER_HANDLE_KEY));
}

function setFolderStatus(message) {
  document.querySelector('#settings-folder-status').textContent = message;
}

function scheduleFolderBackup() {
  if (!dataDirectory) return;
  window.clearTimeout(folderBackupTimer);
  folderBackupTimer = window.setTimeout(() => {
    folderBackupTimer = 0;
    persistCharacterLibrary();
  }, 1500);
}

function persistCharacterLibrary() {
  if (!dataDirectory) return Promise.resolve(false);
  folderWritePending = folderWritePending.then(async () => {
    try {
      const permission = await dataDirectory.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted') {
        setFolderStatus('Folder remembered; reconnect to allow backup access');
        recordBackupAttempt({
          destination: 'Folder backup',
          location: dataDirectory.name,
          status: 'permission-needed',
          details: 'The browser did not grant permission to write the backup.',
        });
        return false;
      }
      if (!ensureBackupStorageReadable()) {
        setFolderStatus('Backup paused — browser storage is unavailable');
        recordBackupAttempt({
          destination: 'Folder backup',
          location: dataDirectory.name,
          status: 'failed',
          details: 'Backup paused because saved browser data is unavailable.',
        });
        return false;
      }
      flushPendingDrafts();
      window.clearTimeout(folderBackupTimer);
      folderBackupTimer = 0;
      await projectStorage.flush();
      const file = await dataDirectory.getFileHandle('FictionTales-library-backup.json', { create: true });
      const writable = await file.createWritable();
      await writable.write(JSON.stringify(createLibraryBackupBundle(), null, 2));
      await writable.close();
      markBackupCreated('Folder backup', dataDirectory.name, 'completed', 'Backup file was written successfully.');
      setFolderStatus(`Backup updated in ${dataDirectory.name}`);
      return true;
    } catch (error) {
      console.error('FictionTale could not write the folder backup.', error);
      setFolderStatus('Folder backup failed — use Export full backup');
      recordBackupAttempt({
        destination: 'Folder backup',
        location: dataDirectory.name,
        status: 'failed',
        details: 'The file could not be written. Check folder permission and available storage.',
      });
      return false;
    }
  });
  return folderWritePending;
}

async function initializeDataFolder() {
  const button = document.querySelector('#connect-data-folder');
  if (!window.showDirectoryPicker || !window.indexedDB) {
    button.disabled = true;
    button.title = 'Folder access is unavailable in this browser. Export a full backup from Settings instead.';
    setFolderStatus('Folder access unavailable — use Export full backup');
    return;
  }
  try {
    const handle = await folderDatabaseRequest('readonly', (store) => store.get(FOLDER_HANDLE_KEY));
    if (!handle) return;
    const permission = await handle.queryPermission({ mode: 'readwrite' });
    dataDirectory = handle;
    button.textContent = 'Change backup folder';
    setFolderStatus(permission === 'granted'
      ? `Destination connected: ${handle.name} · checking for a completed backup`
      : `Destination remembered: ${handle.name} · permission needed before backup`);
    if (permission === 'granted') await persistCharacterLibrary();
  } catch (error) {
    console.error('FictionTale could not restore the selected backup folder.', error);
    setFolderStatus('Could not restore folder access — choose it again');
  }
}

document.querySelector('#connect-data-folder').addEventListener('click', async () => {
  try {
    const handle = await window.showDirectoryPicker({ id: 'FictionTales-character-data', mode: 'readwrite' });
    const permission = await handle.requestPermission({ mode: 'readwrite' });
    if (permission !== 'granted') {
      setFolderStatus('Permission not granted — using browser autosave');
      recordBackupAttempt({
        destination: 'Folder backup',
        location: handle.name,
        status: 'permission-needed',
        details: 'Folder access was not granted, so no backup was written.',
      });
      return;
    }
    dataDirectory = handle;
    await rememberDataDirectory(handle);
    document.querySelector('#connect-data-folder').textContent = 'Change backup folder';
    setFolderStatus(`Destination connected: ${handle.name} · waiting for first completed backup`);
    const completed = await persistCharacterLibrary();
    if (completed) showToast(`A backup was written to ${handle.name}. Future backups will update this folder.`);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    console.error('FictionTale could not connect the selected backup folder.', error);
    setFolderStatus('Could not connect folder — use Export full backup');
    recordBackupAttempt({
      destination: 'Folder backup',
      location: 'Selected folder',
      status: 'failed',
      details: error instanceof Error ? error.message : 'The folder could not be connected. Check browser support and permission.',
    });
  }
});

const resetButton = document.querySelector('#reset-content');
const resetDialog = document.querySelector('#reset-dialog');
modalDialogs.push(resetDialog);
resetDialog.addEventListener('close', syncModalScrollLock);
let resetHoldTimer = 0;
let resetHoldKey = '';
let resetHoldTriggered = false;
const RESET_HOLD_DURATION_MS = 1400;

function cancelResetHold() {
  window.clearTimeout(resetHoldTimer);
  resetHoldTimer = 0;
  resetHoldKey = '';
  resetButton.classList.remove('is-holding');
}

function startResetHold(trigger) {
  if (resetHoldTimer || resetDialog.open) return;
  resetHoldKey = trigger;
  resetButton.classList.add('is-holding');
  resetHoldTimer = window.setTimeout(() => {
    resetHoldTimer = 0;
    resetHoldKey = '';
    resetButton.classList.remove('is-holding');
    resetHoldTriggered = true;
    resetDialog.showModal();
    syncModalScrollLock();
    document.querySelector('#cancel-reset').focus();
  }, RESET_HOLD_DURATION_MS);
}

resetButton.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  startResetHold('pointer');
});
resetButton.addEventListener('pointerup', (event) => {
  if (resetHoldKey === 'pointer') cancelResetHold();
});
resetButton.addEventListener('pointercancel', cancelResetHold);
resetButton.addEventListener('pointerleave', () => {
  if (resetHoldKey === 'pointer') cancelResetHold();
});
resetButton.addEventListener('keydown', (event) => {
  if (!['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat) startResetHold(event.key);
});
resetButton.addEventListener('keyup', (event) => {
  if (resetHoldKey === event.key) cancelResetHold();
});
resetButton.addEventListener('blur', () => {
  if (resetHoldKey) cancelResetHold();
});
resetButton.addEventListener('contextmenu', (event) => event.preventDefault());
resetButton.addEventListener('click', (event) => {
  event.preventDefault();
  if (resetHoldTriggered) {
    resetHoldTriggered = false;
    return;
  }
  showToast('Press and hold the reset button to open the confirmation.');
});
document.querySelector('#cancel-reset').addEventListener('click', () => resetDialog.close());
resetDialog.addEventListener('click', (event) => {
  if (event.target === resetDialog) resetDialog.close();
});
document.querySelector('#confirm-reset').addEventListener('click', async () => {
  const confirmButton = document.querySelector('#confirm-reset');
  confirmButton.disabled = true;
  try {
    if (window.FictionTaleStorage.hasUnavailableIndexedData()) {
      throw new Error('Reset was blocked because previously saved IndexedDB data is unavailable. Restore browser storage or use a backup before resetting content.');
    }
    cancelDraftSave();
    cancelStoryDraftSave();
    window.clearTimeout(placeDraftTimer);
    placeDraftPending = false;
    window.clearTimeout(folderBackupTimer);
    folderBackupTimer = 0;
    await folderWritePending;

    const handle = dataDirectory || (window.indexedDB ? await folderDatabaseRequest(
      'readonly',
      (store) => store.get(FOLDER_HANDLE_KEY),
    ) : null);
    if (handle) {
      let permission = await handle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted') permission = await handle.requestPermission({ mode: 'readwrite' });
      if (permission !== 'granted') {
        throw new Error('Reset was cancelled because permission to remove the saved folder backup was not granted.');
      }
      for (const filename of ['FictionTales-library-backup.json', 'FictionTales-studio-backup.json', 'FictionTales-character-library.json', 'fable-studio-backup.json', 'fable-character-library.json']) {
        try {
          await handle.removeEntry(filename);
        } catch (error) {
          if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
        }
      }
    }

    if (window.indexedDB) {
      await folderDatabaseRequest('readwrite', (store) => store.delete(FOLDER_HANDLE_KEY));
    }
    await window.FictionTaleStorage.clearAppData();
    resetDialog.close();
    window.location.reload();
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Reset failed. Your saved content was not cleared.');
  } finally {
    confirmButton.disabled = false;
  }
});

function setText(selector, value, fallback) {
  document.querySelector(selector).textContent = value || fallback;
}

function validImageSource(value) {
  return FictionTaleDomain.validImageSource(value);
}

function imageKey(source) {
  return `${source.length}:${source.slice(0, 64)}:${source.slice(-64)}`;
}

function setImageSource(image, value, onError = () => {}) {
  const source = (value || '').trim();
  if (!source || !validImageSource(source)) {
    image.dataset.imageKey = '';
    image.dataset.imageFailed = '';
    image.onerror = null;
    image.onload = null;
    image.removeAttribute('src');
    image.classList.add('hidden');
    return false;
  }
  const key = imageKey(source);
  const fail = () => {
    if (image.dataset.imageKey !== key) return;
    image.dataset.imageFailed = key;
    image.classList.add('hidden');
    onError();
  };
  if (image.dataset.imageKey === key) {
    image.onerror = fail;
    return image.dataset.imageFailed !== key;
  }
  image.dataset.imageKey = key;
  image.dataset.imageFailed = '';
  image.decoding = 'async';
  image.onload = () => {
    if (image.dataset.imageKey === key) image.classList.remove('hidden');
  };
  image.onerror = fail;
  image.src = source;
  image.classList.remove('hidden');
  return true;
}

var previewFrame = 0;

function schedulePreview() {
  if (previewFrame) return;
  previewFrame = window.setTimeout(() => {
    previewFrame = 0;
    updatePreview();
  }, 24);
}

function debounce(callback, delay = 150) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => callback(...args), delay);
  };
}

function updatePreview() {
  const profile = currentProfile();
  document.querySelector('#description-count').textContent = String(profile.description.length);
  document.querySelector('#backstory-count').textContent = String(profile.story.length);
  syncImageChips();
  syncGalleryThumbs();
}

function castGroupForCharacter(characterId) {
  return castGroups.find((group) => group.characterIds.includes(characterId)) || null;
}

function focusCastGroup(groupId) {
  const panel = [...document.querySelectorAll('.cast-group-panel')]
    .find((item) => item.dataset.castGroupId === (groupId || '__ungrouped__'));
  panel?.querySelector('.cast-group-toggle')?.focus();
}

function navigateToCastMembership(filterValue) {
  document.querySelector('#cast-membership-filter').value = filterValue;
  document.querySelector('#search-characters').value = '';
  document.querySelector('#cast-group-filter').value = '';
  renderCharacters();
  activateWorkspaceSection('cast');
}

function persistCastGroups(nextGroups, focus = {}) {
  const normalized = normalizeCastGroups(nextGroups);
  if (!writeStorage(CAST_GROUPS_KEY, normalized)) {
    showToast('Could not save cast groups. Check browser storage and try again.');
    return false;
  }
  castGroups = normalized;
  renderCharacters();
  if (focus.groupId !== undefined) focusCastGroup(focus.groupId);
  if (focus.characterId) {
    [...document.querySelectorAll('.cast-card-group-select select')]
      .find((select) => select.dataset.characterId === focus.characterId)?.focus();
  }
  return true;
}

function assignCharacterToCastGroup(characterId, groupId, focusSelect = true) {
  if (!characters.some((character) => character.id === characterId)) {
    showToast('That character is no longer in this project.');
    renderCharacters();
    return false;
  }
  const targetGroup = groupId ? castGroups.find((group) => group.id === groupId) : null;
  if (groupId && !targetGroup) {
    showToast('That cast group is no longer available.');
    renderCharacters();
    return false;
  }
  if ((castGroupForCharacter(characterId)?.id || '') === (targetGroup?.id || '')) return true;
  const nextGroups = castGroups.map((group) => ({
    ...group,
    characterIds: group.characterIds.filter((id) => id !== characterId),
  }));
  if (targetGroup) {
    nextGroups.find((group) => group.id === targetGroup.id).characterIds.push(characterId);
  }
  return persistCastGroups(nextGroups, focusSelect ? { characterId } : {});
}

function moveCastGroup(groupId, direction) {
  const index = castGroups.findIndex((group) => group.id === groupId);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= castGroups.length) return;
  const nextGroups = [...castGroups];
  [nextGroups[index], nextGroups[nextIndex]] = [nextGroups[nextIndex], nextGroups[index]];
  persistCastGroups(nextGroups, { groupId });
}

function groupNameExists(name, excludedId = '') {
  const normalizedName = name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  return castGroups.some((group) => group.id !== excludedId && group.name.toLocaleLowerCase() === normalizedName);
}

function beginCastGroupRename(groupId) {
  const group = castGroups.find((item) => item.id === groupId);
  if (!group) return;
  if (group.collapsed) {
    const expanded = castGroups.map((item) => item.id === groupId ? { ...item, collapsed: false } : item);
    if (!persistCastGroups(expanded)) return;
  }
  const panel = [...document.querySelectorAll('.cast-group-panel')]
    .find((item) => item.dataset.castGroupId === groupId);
  const formElement = panel?.querySelector('.cast-group-rename');
  const input = formElement?.querySelector('input');
  if (!formElement || !input) return;
  formElement.classList.remove('hidden');
  input.value = group.name;
  input.focus();
  input.select();
}

function requestCastGroupDelete(groupId, returnFocus) {
  const group = castGroups.find((item) => item.id === groupId);
  if (!group) return;
  pendingCastGroupDeleteId = groupId;
  pendingCastGroupDeleteFocus = returnFocus instanceof HTMLElement ? returnFocus : null;
  document.querySelector('#cast-group-delete-message').textContent =
    `Characters in “${group.name}” will become ungrouped. Their character profiles and tags will not be deleted.`;
  castGroupDeleteDialog.showModal();
  document.querySelector('#cancel-cast-group-delete').focus();
}

let activeCastGroupTouchDrag = null;
let castGroupTouchDragFrame = 0;
let suppressCastGroupMemberClick = false;

function castGroupDropzoneAtPoint(clientX, clientY) {
  const target = document.elementFromPoint(clientX, clientY);
  const panel = target?.closest('.cast-group-panel');
  const dropzone = target?.closest('.cast-group-members') || panel?.querySelector('.cast-group-members');
  return dropzone?.getClientRects().length ? dropzone : null;
}

function updateCastGroupTouchDrag(clientX, clientY) {
  const drag = activeCastGroupTouchDrag;
  if (!drag?.started) return;
  drag.clientX = clientX;
  drag.clientY = clientY;
  drag.preview.style.transform = `translate3d(${Math.round(clientX - drag.offsetX)}px, ${Math.round(clientY - drag.offsetY)}px, 0)`;
  const dropzone = castGroupDropzoneAtPoint(clientX, clientY);
  if (dropzone === drag.dropzone) return;
  drag.dropzone?.classList.remove('is-drop-target');
  drag.dropzone = dropzone;
  drag.dropzone?.classList.add('is-drop-target');
}

function autoScrollCastGroupTouchDrag() {
  const drag = activeCastGroupTouchDrag;
  if (!drag?.started) return;
  const edgeSize = 76;
  const maxScroll = 14;
  let scrollDelta = 0;
  if (drag.clientY < edgeSize && window.scrollY > 0) {
    scrollDelta = -Math.ceil(maxScroll * (edgeSize - drag.clientY) / edgeSize);
  } else if (drag.clientY > window.innerHeight - edgeSize
    && window.scrollY + window.innerHeight < document.documentElement.scrollHeight) {
    scrollDelta = Math.ceil(maxScroll * (drag.clientY - window.innerHeight + edgeSize) / edgeSize);
  }
  if (scrollDelta) window.scrollBy(0, scrollDelta);
  updateCastGroupTouchDrag(drag.clientX, drag.clientY);
  castGroupTouchDragFrame = window.requestAnimationFrame(autoScrollCastGroupTouchDrag);
}

function finishCastGroupTouchDrag(drop) {
  const drag = activeCastGroupTouchDrag;
  if (!drag) return;
  window.clearTimeout(drag.holdTimer);
  if (castGroupTouchDragFrame) window.cancelAnimationFrame(castGroupTouchDragFrame);
  castGroupTouchDragFrame = 0;
  activeCastGroupTouchDrag = null;
  drag.member.classList.remove('is-touch-dragging');
  drag.member.draggable = true;
  drag.dropzone?.classList.remove('is-drop-target');
  drag.preview?.remove();
  document.body.classList.remove('cast-group-touch-drag-active');
  if (drag.started) {
    suppressCastGroupMemberClick = true;
    window.setTimeout(() => { suppressCastGroupMemberClick = false; }, 0);
  }
  if (drop && drag.started && drag.dropzone?.isConnected) {
    assignCharacterToCastGroup(drag.characterId, drag.dropzone.dataset.castGroupDropzone, false);
  }
}

function beginCastGroupTouchDrag(member, character, touch) {
  if (activeCastGroupTouchDrag) return;
  const drag = {
    member,
    characterId: character.id,
    touchId: touch.identifier,
    startX: touch.clientX,
    startY: touch.clientY,
    clientX: touch.clientX,
    clientY: touch.clientY,
    started: false,
    holdTimer: 0,
    dropzone: null,
    preview: null,
  };
  activeCastGroupTouchDrag = drag;
  drag.holdTimer = window.setTimeout(() => {
    if (activeCastGroupTouchDrag !== drag) return;
    if (!member.isConnected) {
      finishCastGroupTouchDrag(false);
      return;
    }
    drag.started = true;
    const bounds = member.getBoundingClientRect();
    drag.offsetX = Math.min(bounds.width, Math.max(0, drag.startX - bounds.left));
    drag.offsetY = Math.min(bounds.height, Math.max(0, drag.startY - bounds.top));
    drag.preview = member.cloneNode(true);
    drag.preview.removeAttribute('draggable');
    drag.preview.setAttribute('aria-hidden', 'true');
    drag.preview.classList.add('cast-group-member-touch-preview');
    drag.preview.style.width = `${bounds.width}px`;
    drag.preview.style.transform = `translate3d(${Math.round(drag.clientX - drag.offsetX)}px, ${Math.round(drag.clientY - drag.offsetY)}px, 0)`;
    document.body.append(drag.preview);
    member.classList.add('is-touch-dragging');
    document.body.classList.add('cast-group-touch-drag-active');
    updateCastGroupTouchDrag(drag.clientX, drag.clientY);
    castGroupTouchDragFrame = window.requestAnimationFrame(autoScrollCastGroupTouchDrag);
  }, 300);
}

function renderCastGroupPanel(group, isUngrouped = false) {
  const groupId = group?.id || '';
  const id = group?.id || '__ungrouped__';
  const collapsed = isUngrouped ? ungroupedCastGroupCollapsed : Boolean(group?.collapsed);
  const members = isUngrouped
    ? characters.filter((character) => !castGroupForCharacter(character.id))
    : group.characterIds.map((characterId) => characters.find((character) => character.id === characterId)).filter(Boolean);
  const panel = document.createElement('article');
  panel.className = `cast-group-panel${collapsed ? ' is-collapsed' : ''}`;
  panel.dataset.castGroupId = id;

  const header = document.createElement('div');
  header.className = 'cast-group-header';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'cast-group-toggle';
  toggle.setAttribute('aria-expanded', String(!collapsed));
  toggle.setAttribute('aria-controls', `cast-group-body-${id}`);
  const icon = document.createElement('span');
  icon.className = 'cast-group-toggle-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '⌄';
  const name = document.createElement('span');
  name.className = 'cast-group-toggle-name';
  name.textContent = isUngrouped ? 'Ungrouped' : group.name;
  const count = document.createElement('span');
  count.className = 'cast-group-count';
  count.textContent = `${members.length} character${members.length === 1 ? '' : 's'}`;
  toggle.append(icon, name, count);
  toggle.addEventListener('click', () => {
    if (isUngrouped) {
      ungroupedCastGroupCollapsed = !ungroupedCastGroupCollapsed;
      renderCastGroups();
      focusCastGroup('');
      return;
    }
    const nextGroups = castGroups.map((item) => item.id === groupId
      ? { ...item, collapsed: !item.collapsed }
      : item);
    persistCastGroups(nextGroups, { groupId });
  });
  header.append(toggle);

  if (!isUngrouped) {
    const actions = document.createElement('div');
    actions.className = 'cast-group-actions';
    const rename = document.createElement('button');
    rename.type = 'button';
    rename.className = 'button button-quiet';
    rename.textContent = 'Rename';
    rename.addEventListener('click', () => beginCastGroupRename(groupId));
    const index = castGroups.findIndex((item) => item.id === groupId);
    const moveUp = document.createElement('button');
    moveUp.type = 'button';
    moveUp.className = 'button button-quiet';
    moveUp.textContent = '↑';
    moveUp.setAttribute('aria-label', `Move ${group.name} up`);
    moveUp.title = 'Move group up';
    moveUp.disabled = index <= 0;
    moveUp.addEventListener('click', () => moveCastGroup(groupId, -1));
    const moveDown = document.createElement('button');
    moveDown.type = 'button';
    moveDown.className = 'button button-quiet';
    moveDown.textContent = '↓';
    moveDown.setAttribute('aria-label', `Move ${group.name} down`);
    moveDown.title = 'Move group down';
    moveDown.disabled = index === castGroups.length - 1;
    moveDown.addEventListener('click', () => moveCastGroup(groupId, 1));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-danger';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => requestCastGroupDelete(groupId, remove));
    actions.append(rename, moveUp, moveDown, remove);
    header.append(actions);
  }
  panel.append(header);

  const body = document.createElement('div');
  body.className = `cast-group-body${collapsed ? ' hidden' : ''}`;
  body.id = `cast-group-body-${id}`;
  if (!isUngrouped) {
    const renameForm = document.createElement('form');
    renameForm.className = 'cast-group-rename hidden';
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 60;
    input.setAttribute('aria-label', `Rename ${group.name}`);
    label.textContent = 'Group name';
    label.append(input);
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'button button-primary';
    save.textContent = 'Save name';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'button button-quiet';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => {
      renameForm.classList.add('hidden');
      focusCastGroup(groupId);
    });
    renameForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const nextName = input.value.trim().replace(/\s+/g, ' ').slice(0, 60);
      if (!nextName) {
        showToast('Enter a name for this cast group.');
        input.focus();
        return;
      }
      if (groupNameExists(nextName, groupId)) {
        showToast('A cast group with that name already exists.');
        input.focus();
        return;
      }
      const renamed = castGroups.map((item) => item.id === groupId ? { ...item, name: nextName } : item);
      if (persistCastGroups(renamed, { groupId })) showToast(`Renamed cast group to “${nextName}”.`);
    });
    renameForm.append(label, save, cancel);
    body.append(renameForm);
  }

  const viewInCast = document.createElement('button');
  viewInCast.type = 'button';
  viewInCast.className = 'button button-quiet cast-group-view';
  viewInCast.textContent = !isUngrouped && members.length === 0
    ? 'Find ungrouped characters in Cast'
    : 'View in Cast';
  viewInCast.addEventListener('click', () => {
    const filterValue = !isUngrouped && members.length === 0
      ? 'ungrouped'
      : isUngrouped ? 'ungrouped' : `group:${groupId}`;
    navigateToCastMembership(filterValue);
  });
  body.append(viewInCast);

  const memberList = document.createElement('div');
  memberList.className = 'cast-group-members';
  memberList.dataset.castGroupDropzone = groupId;
  memberList.setAttribute('aria-label', `Characters in ${isUngrouped ? 'Ungrouped' : group.name}; drop a character here to move it`);
  memberList.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    memberList.classList.add('is-drop-target');
  });
  memberList.addEventListener('dragleave', (event) => {
    if (!memberList.contains(event.relatedTarget)) memberList.classList.remove('is-drop-target');
  });
  memberList.addEventListener('drop', (event) => {
    event.preventDefault();
    memberList.classList.remove('is-drop-target');
    const characterId = event.dataTransfer?.getData('text/plain') || '';
    if (characterId) assignCharacterToCastGroup(characterId, groupId, false);
  });
  if (!members.length) {
    const empty = document.createElement('p');
    empty.className = 'cast-group-empty';
    empty.textContent = isUngrouped
      ? characters.length ? 'All characters are assigned to a cast group.' : 'No characters have been created yet.'
      : 'No characters assigned yet. Assign one from Cast or drag a character here.';
    memberList.append(empty);
  }
  members.forEach((character) => {
    const memberItem = document.createElement('div');
    memberItem.className = 'cast-group-member-item';
    const member = document.createElement('button');
    member.type = 'button';
    member.className = 'cast-group-member';
    member.draggable = true;
    member.setAttribute('aria-label', `${character.name}. Drag or press and hold to move between cast groups, or activate to open the profile.`);
    const imageSource = character.avatar && (character.avatar.startsWith('data:image/') || validWebUrl(character.avatar));
    if (imageSource) {
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.src = character.avatar;
      applyImageCrop(image, character.avatarCrop);
      image.addEventListener('error', () => image.remove(), { once: true });
      member.append(image);
    } else {
      const initial = document.createElement('span');
      initial.className = 'cast-group-member-initial';
      initial.setAttribute('aria-hidden', 'true');
      initial.textContent = (character.name || '?').slice(0, 1).toUpperCase();
      member.append(initial);
    }
    const memberName = document.createElement('span');
    memberName.className = 'cast-group-member-name';
    memberName.textContent = character.name;
    member.append(memberName);
    member.addEventListener('touchstart', (event) => {
      if (event.touches.length !== 1) {
        if (activeCastGroupTouchDrag?.member === member) finishCastGroupTouchDrag(false);
        return;
      }
      if (activeCastGroupTouchDrag) return;
      const touch = event.changedTouches[0];
      member.draggable = false;
      beginCastGroupTouchDrag(member, character, touch);
    }, { passive: true });
    member.addEventListener('touchmove', (event) => {
      const drag = activeCastGroupTouchDrag;
      if (!drag || drag.member !== member) return;
      const touch = Array.from(event.changedTouches).find((item) => item.identifier === drag.touchId);
      if (!touch) return;
      if (!drag.started) {
        if (Math.hypot(touch.clientX - drag.startX, touch.clientY - drag.startY) > 12) {
          finishCastGroupTouchDrag(false);
        }
        return;
      }
      event.preventDefault();
      updateCastGroupTouchDrag(touch.clientX, touch.clientY);
    }, { passive: false });
    member.addEventListener('touchend', (event) => {
      const drag = activeCastGroupTouchDrag;
      if (!drag || drag.member !== member) return;
      const touch = Array.from(event.changedTouches).find((item) => item.identifier === drag.touchId);
      if (drag.started && touch) {
        event.preventDefault();
        updateCastGroupTouchDrag(touch.clientX, touch.clientY);
      }
      finishCastGroupTouchDrag(true);
    }, { passive: false });
    member.addEventListener('touchcancel', () => finishCastGroupTouchDrag(false), { passive: true });
    member.addEventListener('contextmenu', (event) => {
      if (activeCastGroupTouchDrag?.member === member) event.preventDefault();
    });
    member.addEventListener('click', (event) => {
      if (suppressCastGroupMemberClick) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      openCharacterProfile(character, member);
    });
    member.addEventListener('dragstart', (event) => {
      if (!event.dataTransfer) return;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', character.id);
      member.classList.add('is-dragging');
    });
    member.addEventListener('dragend', () => member.classList.remove('is-dragging'));
    memberItem.append(member);
    if (!isUngrouped) {
      const ungroup = document.createElement('button');
      ungroup.type = 'button';
      ungroup.className = 'button button-quiet cast-group-member-remove';
      ungroup.textContent = 'Remove';
      ungroup.title = `Remove ${character.name} from ${group.name}; keep their character profile`;
      ungroup.setAttribute('aria-label', `Remove ${character.name} from ${group.name}. Keep character in Cast.`);
      ungroup.addEventListener('click', () => {
        if (assignCharacterToCastGroup(character.id, '', false)) {
          focusCastGroup(groupId);
          showToast(`${character.name} is now ungrouped. Their character profile is still in Cast.`);
        }
      });
      memberItem.append(ungroup);
    }
    memberList.append(memberItem);
  });
  body.append(memberList);
  panel.append(body);
  return panel;
}

function renderCastGroups() {
  const list = document.querySelector('#cast-groups-list');
  if (!list) return;
  list.replaceChildren(...castGroups.map((group) => renderCastGroupPanel(group)));
  list.append(renderCastGroupPanel(null, true));
  const addButton = document.querySelector('#cast-group-create-form button[type="submit"]');
  addButton.disabled = castGroups.length >= 100;
  addButton.title = addButton.disabled ? 'A project can have up to 100 cast groups.' : '';
}

function renderCharacters() {
  const query = document.querySelector('#search-characters').value.trim().toLowerCase();
  const groupSelect = document.querySelector('#cast-group-filter');
  const membershipSelect = document.querySelector('#cast-membership-filter');
  const allGroups = [...new Set(characters.flatMap((character) => character.groups || []))].sort((a, b) => a.localeCompare(b));
  const previousGroup = groupSelect.value;
  groupSelect.replaceChildren(new Option('All affiliations', ''), ...allGroups.map((group) => new Option(group, group)));
  groupSelect.value = allGroups.includes(previousGroup) ? previousGroup : '';
  groupSelect.classList.toggle('hidden', !allGroups.length);
  const groupFilter = groupSelect.value;
  const previousMembership = membershipSelect.value;
  const membershipOptions = [
    new Option('All cast groups', ''),
    new Option('Ungrouped', 'ungrouped'),
    ...castGroups.map((group) => new Option(group.name, `group:${group.id}`)),
  ];
  membershipSelect.replaceChildren(...membershipOptions);
  membershipSelect.value = membershipOptions.some((option) => option.value === previousMembership)
    ? previousMembership
    : '';
  const membershipFilter = membershipSelect.value;
  const sortMode = document.querySelector('#cast-sort').value;
  const filtered = characters.filter((character) => {
    const assignedGroup = castGroupForCharacter(character.id);
    const matchesMembership = !membershipFilter
      || (membershipFilter === 'ungrouped' ? !assignedGroup : membershipFilter === `group:${assignedGroup?.id || ''}`);
    return matchesMembership && (!groupFilter || (character.groups || []).includes(groupFilter)) && [
      character.name,
      character.role,
      character.species,
      character.description,
      ...(character.traits || []),
      ...(character.groups || []),
      ...(character.tags || []),
    ].join(' ').toLowerCase().includes(query);
  });
  if (sortMode === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name));
  else if (sortMode === 'edited') filtered.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  characterGrid.replaceChildren();
  document.querySelector('#compare-characters').disabled = characters.length < 2;
  filtered.forEach((character) => {
    const item = document.createElement('div');
    item.className = 'character-card-item';
    const card = document.createElement('button');
    card.className = 'cast-card';
    card.type = 'button';
    card.style.setProperty('--thumb-accent', character.accent || '#4385e8');
    card.setAttribute('aria-label', `View profile for ${character.name}${character.role ? `, ${character.role}` : ''}`);
    card.title = [character.name, character.role, character.description].filter(Boolean).join(' — ');

    const thumb = document.createElement('span');
    thumb.className = 'cast-thumb';
    const initial = document.createElement('span');
    initial.className = 'cast-initial';
    initial.textContent = (character.name || '?').slice(0, 1).toUpperCase();
    thumb.append(initial);
    if (character.avatar) {
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.src = character.avatar;
      applyImageCrop(image, character.avatarCrop);
      image.addEventListener('error', () => {
        image.remove();
        thumb.classList.add('has-failed-image');
      }, { once: true });
      thumb.append(image);
    }

    const info = document.createElement('span');
    info.className = 'cast-info';
    const name = document.createElement('h3');
    name.textContent = character.name;
    const heading = document.createElement('span');
    heading.className = 'cast-role';
    heading.textContent = character.role || character.species || 'A character in your story';
    const description = document.createElement('span');
    description.className = 'cast-description';
    description.textContent = character.description || 'Their story is just beginning.';
    const traits = document.createElement('span');
    traits.className = 'cast-traits';
    const visibleTraits = [...(character.traits || []), ...(character.tags || [])].slice(0, 3);
    if (visibleTraits.length) {
      visibleTraits.forEach((trait) => {
        const chip = document.createElement('span');
        chip.textContent = trait;
        traits.append(chip);
      });
    }
    const viewProfile = document.createElement('span');
    viewProfile.className = 'cast-view-profile';
    viewProfile.textContent = 'View profile';
    const arrow = document.createElement('span');
    arrow.className = 'cast-arrow';
    arrow.textContent = '↗';
    info.append(name, heading, description);
    if ((character.groups || []).length) {
      const groupLine = document.createElement('span');
      groupLine.className = 'cast-groups';
      groupLine.textContent = `Affiliations: ${character.groups.slice(0, 2).join(', ')}${character.groups.length > 2 ? ` +${character.groups.length - 2}` : ''}`;
      info.append(groupLine);
    }
    if (visibleTraits.length) info.append(traits);
    info.append(viewProfile);
    card.append(thumb, info, arrow);
    card.addEventListener('click', () => openCharacterProfile(character, card));
    const remove = document.createElement('button');
    remove.className = 'card-delete-button character-delete-button';
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Delete character: ${character.name}`);
    remove.title = `Delete ${character.name}`;
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      requestDeleteItem(character.id, 'character', character, remove);
    });
    const assignment = document.createElement('label');
    assignment.className = 'cast-card-group-select';
    const assignmentLabel = document.createElement('span');
    assignmentLabel.textContent = 'Primary cast group';
    const assignmentSelect = document.createElement('select');
    assignmentSelect.dataset.characterId = character.id;
    assignmentSelect.setAttribute('aria-label', `Primary cast group for ${character.name}`);
    assignmentSelect.append(new Option('Ungrouped', ''));
    castGroups.forEach((group) => assignmentSelect.append(new Option(group.name, group.id)));
    assignmentSelect.value = castGroupForCharacter(character.id)?.id || '';
    assignmentSelect.addEventListener('change', () => assignCharacterToCastGroup(character.id, assignmentSelect.value));
    assignment.append(assignmentLabel, assignmentSelect);
    item.append(card, assignment, remove);
    characterGrid.append(item);
  });

  characterGrid.classList.toggle('is-horizontal', filtered.length >= 4);
  if (filtered.length >= 4) {
    characterGrid.tabIndex = 0;
    characterGrid.setAttribute('aria-label', 'Character cards. Scroll horizontally to see more.');
  } else {
    characterGrid.removeAttribute('tabindex');
    characterGrid.removeAttribute('aria-label');
  }
  renderNavigationContentCounts();
  document.querySelector('#cast-total').textContent = `(${characters.length})`;
  emptyState.classList.toggle('hidden', characters.length > 0);
  const clearFilters = document.querySelector('#cast-clear-filters');
  if (characters.length > 0 && filtered.length === 0) {
    emptyState.classList.remove('hidden');
    const selectedGroup = membershipFilter.startsWith('group:')
      ? castGroups.find((group) => `group:${group.id}` === membershipFilter)
      : null;
    emptyState.querySelector('h3').textContent = selectedGroup
      ? `No characters in ${selectedGroup.name} yet.`
      : membershipFilter === 'ungrouped'
        ? 'No ungrouped characters.'
        : 'No characters found.';
    emptyState.querySelector('p').textContent = selectedGroup
      ? 'Assign a character from the Cast group menu, or choose another cast group.'
      : membershipFilter === 'ungrouped'
        ? 'Every character is already assigned to a cast group.'
        : groupFilter
          ? 'No characters match this affiliation. Try another filter.'
          : 'Try a different search or cast group filter.';
    emptyState.querySelector('button').classList.add('hidden');
    clearFilters.classList.remove('hidden');
  } else {
    emptyState.querySelector('h3').textContent = 'Your story is a blank page.';
    emptyState.querySelector('p').textContent = 'Create a character to see their card and profile details here.';
    emptyState.querySelector('button').classList.remove('hidden');
    clearFilters.classList.add('hidden');
  }
  if (initializedWorkspaceSections.has('characters')) renderRelationEditors();
  const castSignature = characters.map((character) => `${character.id}:${character.name}`).join('|');
  if (castSignature !== lastCastSignature) {
    lastCastSignature = castSignature;
    if (initializedWorkspaceSections.has('places')) renderPlaces();
  }
  renderCastGroups();
  if (document.querySelector('#settings-dialog')?.open) renderBackupInformation();
}

var lastCastSignature = null;

function validWebUrl(value) {
  return FictionTaleDomain.validWebUrl(value);
}

function setProfileText(selector, value, fallback = '') {
  const element = document.querySelector(selector);
  element.textContent = value || fallback;
  element.classList.toggle('hidden', !value && !fallback);
}

function setProfileSectionVisible(element, visible) {
  element.closest('.profile-section')?.classList.toggle('hidden', !visible);
}

function renderProfileStories(characterId) {
  const box = document.querySelector('#profile-stories');
  box.replaceChildren();
  const storiesById = new Map(savedStories.map((story) => [story.id, story]));
  Object.values(storyDrafts).forEach((story) => storiesById.set(story.id, story));
  const appearances = [...storiesById.values()].map((story) => {
    const chapters = parseStoryChapters(story.text || '');
    const sections = chapters.length ? chapters.map((chapter, index) => ({
      title: chapter.title,
      content: story.text.slice(chapter.start + chapter.headingLength, chapter.end),
      index,
    })) : [{ title: 'Unsectioned text', content: story.text || '', index: -1 }];
    const appearedIn = sections.filter((section) => findCharacterMentions(section.content)
      .some((mention) => mention.character.id === characterId)).map((section) => section.title);
    return { story, appearedIn, linked: (story.characterIds || []).includes(characterId) };
  }).filter((entry) => entry.linked || entry.appearedIn.length);
  if (!appearances.length) {
    setProfileSectionVisible(box, false);
    return;
  }
  setProfileSectionVisible(box, true);
  appearances.forEach(({ story, appearedIn, linked }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'profile-story-link';
    const name = document.createElement('strong');
    name.textContent = story.title || 'Untitled story';
    const detail = document.createElement('span');
    const appearanceDetail = appearedIn.length ? `Appears in: ${appearedIn.join(', ')}` : 'Linked story · no @mentions yet';
    const draftLabel = storyDrafts[story.id] ? ' · Draft' : '';
    detail.textContent = `${STORY_KINDS[story.kind] || 'Story'} · ${STORY_PROGRESS[story.progress] || 'Drafting'}${draftLabel} · ${appearanceDetail}`;
    button.append(name, detail);
    button.addEventListener('click', () => {
      requestProfileClose(() => openStoryEditor(story.id, document.querySelector('#new-story')));
    });
    box.append(button);
  });
}

function openCharacterProfile(character, returnFocus = document.activeElement, draftPreview = false) {
  profileReturnFocus = returnFocus;
  profileDraftPreview = draftPreview;
  const profile = { ...character, traits: character.traits || [] };
  activeProfile = profile;
  profileGalleryRendered = false;
  const accent = profile.accent || '#4385e8';
  characterDialog.style.setProperty('--profile-accent', accent);
  characterDialog.style.setProperty('--profile-background', accent);
  document.querySelector('#profile-name').dataset.characterId = profile.id;
  setProfileText('#profile-name', profile.name, 'Your character');
  document.querySelector('#profile-back-label').textContent = draftPreview ? 'Back to studio' : 'Back to characters';
  document.querySelector('#profile-edit').textContent = draftPreview ? 'Back to studio' : 'Edit this character';
  setProfileText('#profile-role', profile.role);
  setProfileText('#profile-about', profile.description);

  const cover = document.querySelector('#profile-cover-image');
  const avatar = document.querySelector('#profile-avatar');
  const avatarPlaceholder = document.querySelector('#profile-avatar-placeholder');
  const coverImage = profile.cover || profile.avatar;
  const hasAvatar = setImageSource(avatar, profile.avatar, () => {
    avatarPlaceholder.textContent = (profile.name || '?').slice(0, 1).toUpperCase();
    avatarPlaceholder.classList.remove('hidden');
    showToast('Could not load the profile picture. Use a direct image URL or upload an image file.');
  });
  if (hasAvatar) {
    avatar.alt = `${profile.name || 'Character'} portrait`;
    avatar.decoding = 'async';
    applyImageCrop(avatar, profile.avatarCrop);
    avatarPlaceholder.classList.add('hidden');
  } else {
    avatarPlaceholder.textContent = (profile.name || '?').slice(0, 1).toUpperCase();
    avatarPlaceholder.classList.remove('hidden');
  }
  if (setImageSource(cover, coverImage, () => {
    showToast('Could not load the cover image. Use a direct image URL or upload an image file.');
  })) {
    cover.decoding = 'async';
    applyImageCrop(cover, profile.cover ? profile.coverCrop : profile.avatarCrop);
  }

  const tags = document.querySelector('#profile-tags');
  tags.replaceChildren();
  [...profile.traits, ...(profile.tags || []), profile.pronouns, profile.age, profile.species, ...(profile.groups || []).map((group) => `⚑ ${group}`)].filter(Boolean).forEach((item) => {
    const tag = document.createElement('span');
    tag.className = 'profile-tag';
    tag.textContent = item;
    tag.title = item;
    tags.append(tag);
  });

  const storyBlock = document.querySelector('#profile-story-block');
  storyBlock.classList.toggle('hidden', !profile.story);
  storyBlock.closest('.profile-section')?.classList.toggle('hidden', !profile.story);
  document.querySelector('#profile-story').textContent = profile.story || '';
  const gallery = document.querySelector('#profile-gallery');
  setProfileSectionVisible(gallery, profileImageSources(profile).length > 0);

  const stats = document.querySelector('#profile-stats');
  stats.replaceChildren();
  [
    ['Role', profile.role],
    ['Pronouns', profile.pronouns],
    ['Age', profile.age],
    ['Species', profile.species],
    ...(profile.stats || '').split(/\r?\n/).map((line) => {
      const separator = line.indexOf(':');
      return separator > -1 ? [line.slice(0, separator).trim(), line.slice(separator + 1).trim()] : ['', line.trim()];
    }),
  ].filter(([, value]) => value).forEach(([label, value]) => {
    const item = document.createElement('div');
    item.className = 'profile-stat';
    const term = document.createElement('span');
    term.textContent = label || 'Detail';
    const description = document.createElement('strong');
    description.textContent = value;
    item.title = `${label || 'Detail'}: ${value}`;
    item.append(term, description);
    stats.append(item);
  });
  setProfileSectionVisible(stats, Boolean(stats.childElementCount));

  setProfileText('#profile-relations', profile.relations);
  setProfileSectionVisible(document.querySelector('#profile-relations'), Boolean(profile.relations));
  setProfileText('#profile-worlds', profile.worlds);
  setProfileSectionVisible(document.querySelector('#profile-worlds'), Boolean(profile.worlds));
  renderProfileStories(profile.id);
  renderProfilePlaces(profile);
  renderProfileCustom(profile);
  renderProfileDepth(profile);
  renderProfilePersonality(profile);
  renderProfileConnections(profile);
  renderProfileTimeline(profile);
  renderProfileArc(profile);
  renderProfileSnapshots(profile);
  const links = document.querySelector('#profile-links');
  links.replaceChildren();
  (profile.links || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).forEach((line) => {
    const parts = line.split('|').map((part) => part.trim());
    const url = parts.length > 1 ? parts.pop() : parts[0];
    if (!validWebUrl(url)) return;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = parts.length ? parts.join(' | ') : url;
    link.title = url;
    links.append(link);
  });
  setProfileSectionVisible(links, Boolean(links.childElementCount));

  let openedInitialSection = false;
  document.querySelectorAll('.profile-section').forEach((section) => {
    const visible = !section.classList.contains('hidden');
    section.open = visible && !openedInitialSection;
    if (visible) openedInitialSection = true;
  });
  document.querySelector('#profile-gallery').replaceChildren();
  document.querySelector('#profile-gallery-empty').classList.add('hidden');
  characterDialog.classList.remove('is-closing');
  characterDialog.showModal();
  syncModalScrollLock();
  updateBackToTopVisibility();
  document.querySelector('#profile-close').focus();
}

function renderProfileGallery() {
  if (!activeProfile || profileGalleryRendered) return;
  const gallery = document.querySelector('#profile-gallery');
  const images = profileImageSources(activeProfile);
  images.forEach((url, index) => {
    const image = document.createElement('img');
    image.src = url;
    image.alt = `${activeProfile.name || 'Character'} image ${index + 1}`;
    image.loading = 'lazy';
    image.decoding = 'async';
    gallery.append(image);
  });
  document.querySelector('#profile-gallery-empty').classList.toggle('hidden', images.length > 0);
  profileGalleryRendered = true;
}

function profileImageSources(profile) {
  return [profile.cover, profile.avatar, ...(profile.gallery || '').split(/\r?\n/)]
    .map((url) => (url || '').trim())
    .filter((url, index, all) => url && all.indexOf(url) === index && (url.startsWith('data:image/') || validWebUrl(url)));
}

document.querySelector('#profile-gallery').closest('.profile-section').addEventListener('toggle', (event) => {
  if (event.currentTarget.open) renderProfileGallery();
});

function loadCharacter(id) {
  const character = characters.find((item) => item.id === id);
  if (!character) return;
  activeId = character.id;
  Object.entries({
    'character-id': character.id,
    name: character.name,
    role: character.role,
    pronouns: character.pronouns,
    age: character.age,
    species: character.species,
    description: character.description,
    traits: traitsValue(character.traits),
    avatar: character.avatar,
    cover: character.cover,
    accent: character.accent || '#4385e8',
    story: character.story,
    gallery: character.gallery,
    relations: character.relations,
    links: character.links,
    worlds: character.worlds,
    stats: character.stats,
    groups: traitsValue(character.groups),
    'character-tags': traitsValue(character.tags),
    goal: character.goal, fear: character.fear, secret: character.secret, flaw: character.flaw,
    voice: character.voice, 'voice-samples': character.voiceSamples, appearance: character.appearance,
    questionnaire: character.questionnaire, bonds: character.bonds, timeline: character.timeline, customSections: character.customSections,
    'arc-start': character.arcStart, 'arc-turning-point': character.arcTurningPoint, 'arc-end': character.arcEnd, snapshots: character.snapshots,
  }).forEach(([idName, value]) => { document.getElementById(idName).value = value || ''; });
  imageCropState = {
    avatar: normalizeImageCrop(character.avatarCrop),
    cover: normalizeImageCrop(character.coverCrop),
  };
  rememberImageSources();
  document.querySelector('#accent-hex').value = document.querySelector('#accent').value;
  document.querySelector('#save-label').textContent = 'Update character';
  syncCharacterActions(true);
  cancelDraftSave(); removeStorage(DRAFT_KEY);
  document.querySelector('#autosave-status').textContent = 'Editing saved character';
  characterFormHasChanges = false;
  setCharacterDisclosure(character);
  renderTimelineEditor();
  renderCharacterSnapshotsEditor();
  renderCharacterQuestionnaireEditor();
  renderRelationEditors();
  updatePreview();
  activateWorkspaceSection('characters', { behavior: getMotionScrollBehavior() });
}

function resetForm() {
  form.reset();
  document.querySelector('#character-id').value = '';
  document.querySelector('#accent').value = '#4385e8';
  document.querySelector('#accent-hex').value = '#4385e8';
  imageCropState = {
    avatar: { zoom: 1, x: 0, y: 0 },
    cover: { zoom: 1, x: 0, y: 0 },
  };
  rememberImageSources();
  activeId = '';
  document.querySelector('#save-label').textContent = 'Save character';
  syncCharacterActions(false);
  setCharacterDisclosure();
  renderTimelineEditor();
  renderCharacterSnapshotsEditor();
  renderCharacterQuestionnaireEditor();
  renderRelationEditors();
  cancelDraftSave(); removeStorage(DRAFT_KEY);
  characterFormHasChanges = false;
  document.querySelector('#autosave-status').textContent = 'Your draft saves automatically';
  updatePreview();
  const nameInput = document.querySelector('#name');
  setActiveNavigation('characters');
  nameInput.focus({ preventScroll: true });
  const previousScrollBehavior = document.documentElement.style.scrollBehavior;
  document.documentElement.style.scrollBehavior = 'auto';
  nameInput.scrollIntoView({ behavior: 'auto', block: 'center' });
  document.documentElement.style.scrollBehavior = previousScrollBehavior;
}

function showToast(message, action = null) {
  const toastAction = action && typeof action.onAction === 'function' ? action : null;
  toast.replaceChildren();
  const copy = document.createElement('span');
  copy.textContent = message;
  toast.append(copy);
  if (toastAction) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = toastAction.label;
    button.addEventListener('click', () => {
      window.clearTimeout(toastTimer);
      toast.classList.remove('show', 'has-action');
      toastAction.onAction();
    });
    toast.append(button);
  }
  toast.classList.toggle('has-action', Boolean(toastAction));
  syncToastLayer();
  toast.classList.add('show');
  clearTimeout(toastTimer);
  if (!toastAction?.persistent) {
    toastTimer = setTimeout(() => toast.classList.remove('show', 'has-action'), 2600);
  }
}

window.addEventListener('fictiontale-storage-pending', (event) => {
  const key = event.detail?.key;
  if (key) pendingStorageKeys.add(key);
  storageSaveState = 'saving';
  updateWorkspaceStorageStatus();
});

window.addEventListener('fictiontale-storage-updated', (event) => {
  const key = event.detail?.key;
  if (key) {
    pendingStorageKeys.delete(key);
    if (window.FictionTaleStorage.isCorrupted(key)) {
      corruptedStorageKeys.add(key);
    } else {
      corruptedStorageKeys.delete(key);
      storageProblemKeys.delete(key);
      storageProblemMessages.delete(key);
    }
  }
  hasSuccessfulStorageWrite = true;
  if (localStorageUnavailable && window.FictionTaleStorage.canUseLocalStorage()) {
    localStorageUnavailable = false;
    storageAvailabilityError = '';
    storageProblemKeys.delete('browser storage');
    storageProblemKeys.delete('backup storage unavailable');
  }
  storageSaveState = pendingStorageKeys.size ? 'saving' : 'saved';
  requestStoragePersistence(appInstalledThisSession || isAppRunningStandalone());
  updateWorkspaceStorageStatus();
  renderStorageWarning();
  updateStorageMeterSoon();
});

window.addEventListener('fictiontale-storage-error', (event) => {
  const key = event.detail?.key || 'saved data';
  pendingStorageKeys.delete(key);
  storageProblemKeys.add(key);
  const message = event.detail?.corrupted
    ? event.detail.message
    : 'A save could not be completed. Your existing saved data was left in place. Check browser storage and try again.';
  storageProblemMessages.set(key, message);
  if (event.detail?.corrupted) corruptedStorageKeys.add(key);
  if (window.FictionTaleStorage.hasUnavailableIndexedData()) {
    storageAvailabilityError = 'Some saved data is unavailable. Editing, deleting, and resetting are blocked to preserve recoverable data. Restore browser storage or use a backup before continuing.';
  }
  storageSaveState = pendingStorageKeys.size ? 'saving' : 'unsaved';
  updateWorkspaceStorageStatus();
  renderStorageWarning();
  showToast(message, {
    label: 'Review storage settings',
    onAction: () => openSettings(true),
    persistent: true,
  });
});

function syncToastLayer() {
  const activeDialog = modalDialogs.find((dialog) => dialog.open);
  const modalWindow = activeDialog?.querySelector('.profile-window');
  if (modalWindow) {
    if (toast.parentElement !== modalWindow) modalWindow.append(toast);
    toast.classList.add('toast-in-modal');
  } else {
    if (toast.parentElement !== document.body) document.body.append(toast);
    toast.classList.remove('toast-in-modal');
  }
}

function updateBackToTopVisibility() {
  const button = document.querySelector('#back-to-top');
  button.classList.toggle('is-visible', window.scrollY > 360 && !characterDialog.open && !aboutDialog.open && !changelogDialog.open && !document.querySelector('#place-dialog').open && !document.querySelector('#story-dialog').open);
}

document.querySelector('#back-to-top').addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: getMotionScrollBehavior() });
});
window.addEventListener('scroll', updateBackToTopVisibility, { passive: true });

form.addEventListener('input', (event) => {
  if (event.target.id === 'avatar' || event.target.id === 'cover') return;
  characterFormHasChanges = true;
  schedulePreview();
  saveDraft();
});

document.querySelector('#accent-hex').addEventListener('input', (event) => {
  const hex = event.currentTarget.value.trim();
  if (/^#[0-9a-f]{6}$/i.test(hex)) {
    document.querySelector('#accent').value = hex;
  }
});

document.querySelector('#accent').addEventListener('input', (event) => {
  document.querySelector('#accent-hex').value = event.currentTarget.value;
});

function handleImageUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    showToast('Choose an image that is 5 MB or smaller.');
    event.target.value = '';
    return;
  }
  if (!file.type.startsWith('image/')) {
    showToast('Choose a valid image file.');
    event.target.value = '';
    return;
  }
  const kind = event.target.id === 'cover-file' ? 'cover' : 'avatar';
  if (imageCandidateDirtyBefore[kind] === null) imageCandidateDirtyBefore[kind] = characterFormHasChanges;
  characterFormHasChanges = true;
  readImageFile(file, kind === 'cover' ? 1600 : 900).then((dataUrl) => {
    openImageCropDialog(kind, dataUrl, imageField(kind).dataset.confirmedSource || '', {
      zoom: 1, x: 0, y: 0,
    }, event.target);
  }).catch(() => {
    characterFormHasChanges = imageCandidateDirtyBefore[kind] ?? characterFormHasChanges;
    imageCandidateDirtyBefore[kind] = null;
    showToast('Could not read this image file. Try another image or paste an image URL.');
  });
}

let renderedGalleryValue = null;

function imageSummary(value) {
  if (value.startsWith('data:')) return 'Uploaded image';
  try {
    const url = new URL(value);
    const path = url.pathname.length > 1 ? url.pathname : '';
    return `${url.hostname.replace(/^www\./, '')}${path.length > 26 ? `${path.slice(0, 26)}…` : path}`;
  } catch {
    return 'Image link';
  }
}

function syncImageChip(chip, wrap, value, show) {
  const visible = Boolean(show && value && validImageSource(value));
  wrap.classList.toggle('has-image', visible);
  chip.classList.toggle('hidden', !visible);
  const image = chip.querySelector('img');
  if (!visible) {
    if (chip.dataset.src) {
      chip.dataset.src = '';
      image.removeAttribute('src');
    }
    return;
  }
  if (chip.dataset.src !== value) {
    chip.dataset.src = value;
    image.classList.remove('hidden');
    image.onerror = () => image.classList.add('hidden');
    image.src = value;
  }
  const label = chip.querySelector('.upload-chip-text');
  label.textContent = imageSummary(value);
  label.title = value.startsWith('data:') ? '' : value;
}

function syncImageChips() {
  ['avatar', 'cover'].forEach((kind) => {
    const field = imageField(kind);
    const value = field.value.trim();
    syncImageChip(document.querySelector(`#${kind}-chip`), field.closest('.avatar-input-wrap'), value,
      value === (field.dataset.confirmedSource || ''));
  });
}

function syncStoryImageChip() {
  const field = document.querySelector('#story-image-url');
  syncImageChip(document.querySelector('#story-image-chip'), field.closest('.story-image-control'), field.value.trim(), true);
}

function galleryLines() {
  return document.querySelector('#gallery').value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function setGalleryLines(lines) {
  const gallery = document.querySelector('#gallery');
  gallery.value = lines.join('\n');
  gallery.dispatchEvent(new Event('input', { bubbles: true }));
}

function syncGalleryThumbs() {
  const gallery = document.querySelector('#gallery');
  if (renderedGalleryValue === gallery.value) return;
  renderedGalleryValue = gallery.value;
  const list = document.querySelector('#gallery-thumbs');
  list.replaceChildren();
  galleryLines().forEach((line, index) => {
    const item = document.createElement('li');
    item.className = 'gallery-thumb';
    if (validImageSource(line)) {
      const image = document.createElement('img');
      image.alt = `Extra image ${index + 1}`;
      image.loading = 'lazy';
      image.title = line.startsWith('data:') ? 'Uploaded image' : line;
      image.addEventListener('error', () => {
        image.remove();
        item.classList.add('is-broken');
        item.dataset.note = 'Could not load';
      });
      image.src = line;
      item.append(image);
    } else {
      item.classList.add('is-broken');
      item.dataset.note = 'Not an image link';
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove extra image ${index + 1}`);
    remove.addEventListener('click', () => setGalleryLines(galleryLines().filter((_, position) => position !== index)));
    item.append(remove);
    list.append(item);
  });
}

function addGalleryLink() {
  const input = document.querySelector('#gallery-url');
  const value = input.value.trim();
  if (!value) {
    showToast('Paste an image link first.');
    input.focus();
    return;
  }
  if (!validWebUrl(value)) {
    showToast('Use a direct http(s) image link, or upload an image file.');
    input.focus();
    return;
  }
  if (galleryLines().includes(value)) {
    showToast('That image is already in the gallery.');
    return;
  }
  setGalleryLines([...galleryLines(), value]);
  input.value = '';
  input.focus();
}

function imageField(kind) {
  return document.querySelector(`#${kind}`);
}

function rememberImageSources() {
  ['avatar', 'cover'].forEach((kind) => {
    imageField(kind).dataset.confirmedSource = imageField(kind).value.trim();
    imageCandidateDirtyBefore[kind] = null;
  });
}

function setCropPreview(crop) {
  const preview = document.querySelector('#image-crop-preview');
  const profilePreview = document.querySelector('#image-crop-profile-image');
  applyImageCrop(preview, serializeImageCrop(crop));
  applyImageCrop(profilePreview, serializeImageCrop(crop));
  const maxPan = (crop.zoom - 1) * 50;
  ['x', 'y'].forEach((axis) => {
    const control = document.querySelector(`#image-crop-${axis}`);
    const position = crop[axis];
    control.min = String(-maxPan);
    control.max = String(maxPan);
    control.value = String(position);
    control.disabled = maxPan === 0;
    control.setAttribute('aria-valuetext', `${position.toFixed(1)} percent from center`);
    document.querySelector(`#image-crop-${axis}-value`).textContent =
      `${position > 0 ? '+' : ''}${position.toFixed(1)}%`;
  });
  document.querySelector('#image-crop-zoom').value = String(crop.zoom);
  document.querySelector('#image-crop-zoom-value').textContent =
    `${crop.zoom.toFixed(1)}× · ${Math.round(crop.zoom * 100)}%`;
}

function openImageCropDialog(kind, source, previousSource, crop, returnFocus = imageField(kind)) {
  if (imageCropDialog.open) return;
  const cleanSource = source.trim();
  if (!cleanSource || !validImageSource(cleanSource)) {
    showToast('Add a direct image URL or upload an image before editing it.');
    return;
  }
  const requestId = ++imageCropRequestId;
  const image = new Image();
  image.onload = () => {
    if (requestId !== imageCropRequestId || imageCropDialog.open) return;
    pendingImageCrop = {
      kind,
      source: cleanSource,
      previousSource,
      crop: normalizeImageCrop(serializeImageCrop(crop)),
      returnFocus,
      dirtyBefore: imageCandidateDirtyBefore[kind] ?? characterFormHasChanges,
    };
    const preview = document.querySelector('#image-crop-preview');
    preview.src = cleanSource;
    const frame = document.querySelector('#image-crop-frame');
    frame.classList.toggle('is-avatar', kind === 'avatar');
    frame.classList.toggle('is-cover', kind === 'cover');
    frame.classList.remove('show-thirds', 'show-center', 'show-crosshair');
    const targetLabel = kind === 'avatar' ? 'Character Portrait' : 'Profile Cover';
    const ratioLabel = kind === 'avatar' ? '1:1 · Square' : '16:9 · Landscape';
    document.querySelector('#image-crop-title').textContent = targetLabel;
    document.querySelector('#image-crop-target-label').textContent = targetLabel;
    document.querySelector('#image-crop-ratio').textContent = ratioLabel;
    frame.setAttribute('aria-label', `${targetLabel} crop area`);
    document.querySelector('#image-crop-help').textContent = kind === 'avatar'
      ? 'Drag to frame the portrait, or zoom in and use the arrow keys. This 1:1 square is shown as the character portrait.'
      : 'Drag to frame the cover, or zoom in and use the arrow keys. This 16:9 landscape is shown across the character profile.';
    ['thirds', 'center', 'crosshair'].forEach((guide) => {
      document.querySelector(`#image-crop-guide-${guide}`).checked = false;
    });
    const profileContext = document.querySelector('#image-crop-profile-context');
    profileContext.classList.toggle('is-avatar', kind === 'avatar');
    profileContext.classList.toggle('is-cover', kind === 'cover');
    document.querySelector('#image-crop-profile-image').src = cleanSource;
    document.querySelector('#image-crop-profile-name').textContent =
      document.querySelector('#name').value.trim() || 'Character name';
    document.querySelector('#image-crop-profile-role').textContent = kind === 'avatar'
      ? 'Character portrait'
      : document.querySelector('#role').value.trim() || 'Profile cover';
    setCropPreview(pendingImageCrop.crop);
    imageCropDialog.showModal();
    syncModalScrollLock();
    document.querySelector('#image-crop-zoom').focus();
  };
  image.onerror = () => {
    if (requestId !== imageCropRequestId) return;
    imageField(kind).value = previousSource;
    imageField(kind).dataset.confirmedSource = previousSource;
    characterFormHasChanges = imageCandidateDirtyBefore[kind] ?? characterFormHasChanges;
    imageCandidateDirtyBefore[kind] = null;
    updatePreview();
    showToast('Could not load this image. Use a direct image URL or choose another file.');
  };
  image.src = cleanSource;
}

function cancelImageCrop() {
  if (!imageCropDialog.open) return;
  closeImageCrop(false);
}

function closeImageCrop(confirmed) {
  imageCropRequestId += 1;
  const pending = pendingImageCrop;
  pendingImageCrop = null;
  if (pending && !confirmed) {
    imageField(pending.kind).value = pending.previousSource;
    imageField(pending.kind).dataset.confirmedSource = pending.previousSource;
    characterFormHasChanges = pending.dirtyBefore;
  } else if (pending) {
    characterFormHasChanges = true;
  }
  if (pending) imageCandidateDirtyBefore[pending.kind] = null;
  document.querySelector('#image-crop-preview').removeAttribute('src');
  document.querySelector('#image-crop-profile-image').removeAttribute('src');
  if (imageCropDialog.open) imageCropDialog.close();
  syncImageChips();
  syncModalScrollLock();
  if (pending?.returnFocus instanceof HTMLElement && pending.returnFocus.isConnected) pending.returnFocus.focus();
}

['avatar', 'cover'].forEach((kind) => {
  const field = imageField(kind);
  field.addEventListener('input', () => {
    if (field.value.trim()) {
      if (field.value.trim() !== field.dataset.confirmedSource) {
        if (imageCandidateDirtyBefore[kind] === null) imageCandidateDirtyBefore[kind] = characterFormHasChanges;
        characterFormHasChanges = true;
      }
      return;
    }
    imageCandidateDirtyBefore[kind] = null;
    imageCropState[kind] = { zoom: 1, x: 0, y: 0 };
    field.dataset.confirmedSource = '';
    characterFormHasChanges = true;
    updatePreview();
    saveDraft();
  });
  field.addEventListener('change', () => {
    const source = field.value.trim();
    const previousSource = field.dataset.confirmedSource || '';
    if (!source) return;
    if (source === previousSource) {
      if (imageCandidateDirtyBefore[kind] !== null) {
        characterFormHasChanges = imageCandidateDirtyBefore[kind];
        imageCandidateDirtyBefore[kind] = null;
      }
      return;
    }
    if (!validImageSource(source)) {
      field.value = previousSource;
      characterFormHasChanges = imageCandidateDirtyBefore[kind] ?? characterFormHasChanges;
      imageCandidateDirtyBefore[kind] = null;
      showToast('Use a direct http(s) image URL, or upload an image file.');
      return;
    }
    openImageCropDialog(kind, source, previousSource, { zoom: 1, x: 0, y: 0 });
  });
  document.querySelector(`#edit-${kind}-crop`).addEventListener('click', (event) => {
    const source = field.value.trim();
    if (!source) {
      showToast(`Add a ${kind === 'avatar' ? 'profile picture' : 'cover image'} URL or upload an image first.`);
      return;
    }
    if (source !== field.dataset.confirmedSource) return;
    openImageCropDialog(kind, source, field.dataset.confirmedSource || source, imageCropState[kind], event.currentTarget);
  });
});

document.querySelector('#image-crop-zoom').addEventListener('input', (event) => {
  if (!pendingImageCrop) return;
  const zoom = Number(event.currentTarget.value);
  const maxPan = (zoom - 1) * 50;
  pendingImageCrop.crop.zoom = zoom;
  pendingImageCrop.crop.x = Math.min(maxPan, Math.max(-maxPan, pendingImageCrop.crop.x));
  pendingImageCrop.crop.y = Math.min(maxPan, Math.max(-maxPan, pendingImageCrop.crop.y));
  setCropPreview(pendingImageCrop.crop);
});

const cropFrame = document.querySelector('#image-crop-frame');
document.querySelector('#reset-image-crop').addEventListener('click', () => {
  if (!pendingImageCrop) return;
  pendingImageCrop.crop = { zoom: 1, x: 0, y: 0 };
  setCropPreview(pendingImageCrop.crop);
});

[
  ['thirds', 'show-thirds'],
  ['center', 'show-center'],
  ['crosshair', 'show-crosshair'],
].forEach(([guide, className]) => {
  document.querySelector(`#image-crop-guide-${guide}`).addEventListener('change', (event) => {
    cropFrame.classList.toggle(className, event.currentTarget.checked);
  });
});

['x', 'y'].forEach((axis) => {
  document.querySelector(`#image-crop-${axis}`).addEventListener('input', (event) => {
    if (!pendingImageCrop) return;
    pendingImageCrop.crop[axis] = Number(event.currentTarget.value);
    setCropPreview(pendingImageCrop.crop);
  });
});

cropFrame.addEventListener('keydown', (event) => {
  if (!pendingImageCrop) return;
  const movement = {
    ArrowLeft: ['x', -1],
    ArrowRight: ['x', 1],
    ArrowUp: ['y', -1],
    ArrowDown: ['y', 1],
  }[event.key];
  if (!movement) return;
  const maxPan = (pendingImageCrop.crop.zoom - 1) * 50;
  if (maxPan === 0) return;
  event.preventDefault();
  const [axis, direction] = movement;
  const step = event.shiftKey ? 5 : 1;
  pendingImageCrop.crop[axis] = Math.min(maxPan, Math.max(-maxPan,
    pendingImageCrop.crop[axis] + direction * step));
  setCropPreview(pendingImageCrop.crop);
});
cropFrame.addEventListener('pointerdown', (event) => {
  if (!pendingImageCrop || pendingImageCrop.crop.zoom <= 1) return;
  cropFrame.setPointerCapture(event.pointerId);
  cropFrame.dataset.dragX = String(event.clientX);
  cropFrame.dataset.dragY = String(event.clientY);
  cropFrame.dataset.cropX = String(pendingImageCrop.crop.x);
  cropFrame.dataset.cropY = String(pendingImageCrop.crop.y);
  cropFrame.classList.add('is-dragging');
});
cropFrame.addEventListener('pointermove', (event) => {
  if (!pendingImageCrop || !cropFrame.hasPointerCapture(event.pointerId)) return;
  const zoom = pendingImageCrop.crop.zoom;
  const maxPan = (zoom - 1) * 50;
  const width = cropFrame.clientWidth;
  const height = cropFrame.clientHeight;
  pendingImageCrop.crop.x = Math.min(maxPan, Math.max(-maxPan,
    Number(cropFrame.dataset.cropX) + ((event.clientX - Number(cropFrame.dataset.dragX)) / width) * 100));
  pendingImageCrop.crop.y = Math.min(maxPan, Math.max(-maxPan,
    Number(cropFrame.dataset.cropY) + ((event.clientY - Number(cropFrame.dataset.dragY)) / height) * 100));
  setCropPreview(pendingImageCrop.crop);
});
cropFrame.addEventListener('pointerup', () => cropFrame.classList.remove('is-dragging'));
cropFrame.addEventListener('pointercancel', () => cropFrame.classList.remove('is-dragging'));

document.querySelector('#confirm-image-crop').addEventListener('click', () => {
  if (!pendingImageCrop) return;
  const { kind, source, crop } = pendingImageCrop;
  imageField(kind).value = source;
  imageField(kind).dataset.confirmedSource = source;
  imageCropState[kind] = normalizeImageCrop(serializeImageCrop(crop));
  characterFormHasChanges = true;
  updatePreview();
  saveDraft();
  closeImageCrop(true);
});
document.querySelectorAll('#cancel-image-crop, #cancel-image-crop-action').forEach((button) => {
  button.addEventListener('click', cancelImageCrop);
});
imageCropDialog.addEventListener('click', (event) => {
  if (event.target === imageCropDialog) cancelImageCrop();
});
imageCropDialog.addEventListener('close', () => {
  if (pendingImageCrop) closeImageCrop(false);
});
imageCropDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  cancelImageCrop();
});

async function readImageFile(file, maxSide = 1400) {
  try {
    return await resizeStoryImage(file, maxSide);
  } catch {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener('load', () => resolve(String(reader.result)));
      reader.addEventListener('error', () => reject(new Error(`Could not read ${file.name}. Try another image.`)));
      reader.readAsDataURL(file);
    });
  }
}

async function handleGalleryImageUpload(event) {
  const input = event.currentTarget;
  const files = [...(input.files || [])];
  if (!files.length) return;
  try {
    const urls = [];
    for (const file of files) {
      if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not a valid image.`);
      if (file.size > MAX_IMAGE_UPLOAD_BYTES) throw new Error(`${file.name} is larger than 5 MB.`);
      urls.push(await readImageFile(file));
    }
    const galleryInput = document.querySelector('#gallery');
    const current = galleryInput.value.trim();
    const nextValue = [current, ...urls].filter(Boolean).join('\n');
    if (nextValue.length > MAX_GALLERY_VALUE_LENGTH) {
      throw new Error('There is not enough room for these extra images. Upload fewer images or use direct image links.');
    }
    galleryInput.value = nextValue;
    galleryInput.dispatchEvent(new Event('input', { bubbles: true }));
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Could not upload these images.');
  } finally {
    input.value = '';
  }
}

document.querySelector('#avatar-file').addEventListener('change', handleImageUpload);
document.querySelector('#cover-file').addEventListener('change', handleImageUpload);
document.querySelector('#select-avatar-file').addEventListener('click', () => document.querySelector('#avatar-file').click());
document.querySelector('#select-cover-file').addEventListener('click', () => document.querySelector('#cover-file').click());
document.querySelector('#select-gallery-files').addEventListener('click', () => document.querySelector('#gallery-files').click());
document.querySelector('#gallery-files').addEventListener('change', handleGalleryImageUpload);

function requestProfileClose(afterClose = null) {
  if (!characterDialog.open || characterDialog.classList.contains('is-closing')) return;
  profileAfterClose = typeof afterClose === 'function' ? afterClose : null;
  characterDialog.classList.add('is-closing');
  const delay = getMotionDelay(180);
  profileCloseTimer = window.setTimeout(() => {
    characterDialog.close();
    profileCloseTimer = null;
  }, delay);
}

document.querySelector('#profile-close').addEventListener('click', requestProfileClose);
document.querySelector('#profile-back').addEventListener('click', requestProfileClose);
characterDialog.addEventListener('click', (event) => {
  if (event.target === characterDialog) requestProfileClose();
});
characterDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  requestProfileClose();
});
characterDialog.addEventListener('close', () => {
  if (profileCloseTimer) {
    window.clearTimeout(profileCloseTimer);
    profileCloseTimer = null;
  }
  characterDialog.classList.remove('is-closing');
  updateBackToTopVisibility();
  if (profileReturnFocus instanceof HTMLElement && profileReturnFocus.isConnected) profileReturnFocus.focus();
  const afterClose = profileAfterClose;
  profileAfterClose = null;
  if (typeof afterClose === 'function') afterClose();
});
document.querySelector('#profile-edit').addEventListener('click', () => {
  if (profileDraftPreview) {
    requestProfileClose(() => document.querySelector('#name').focus());
    return;
  }
  const id = document.querySelector('#profile-name').dataset.characterId;
  if (!id) return;
  requestProfileClose(() => loadCharacter(id));
});
document.querySelector('#character-preview-open').addEventListener('click', (event) => {
  openCharacterProfile(currentProfile(), event.currentTarget, true);
});
document.querySelector('#compare-characters').addEventListener('click', (event) => {
  openCharacterComparison(event.currentTarget);
});
document.querySelector('#compare-close').addEventListener('click', () => compareDialog.close());
[document.querySelector('#compare-character-a'), document.querySelector('#compare-character-b')]
  .forEach((select) => select.addEventListener('change', renderCharacterComparison));
compareDialog.addEventListener('click', (event) => {
  if (event.target === compareDialog) compareDialog.close();
});
compareDialog.addEventListener('close', () => {
  syncModalScrollLock();
  if (compareReturnFocus instanceof HTMLElement && compareReturnFocus.isConnected) compareReturnFocus.focus();
  compareReturnFocus = null;
});

const DOCUMENTATION_FILES = {
  changelog: './content/changelogs.md',
  quick: './content/tutorial/quick-start.md',
  detailed: './content/tutorial/detailed-guide.md',
  cinemaQuick: './content/tutorial/fictioncinema-quick-start.md',
  cinemaDetailed: './content/tutorial/fictioncinema-detailed-guide.md',
};
const TUTORIAL_TITLES = {
  quick: 'Creative Studio Quick Start',
  detailed: 'Creative Studio Detailed Guide',
  cinemaQuick: 'FictionCinema Quick Start',
  cinemaDetailed: 'FictionCinema Detailed Guide',
};
const TUTORIAL_PANELS = {
  quick: { panel: 'studio-quick-panel', content: 'studio-quick-content' },
  detailed: { panel: 'studio-detailed-panel', content: 'studio-detailed-content' },
  cinemaQuick: { panel: 'cinema-quick-panel', content: 'cinema-quick-content' },
  cinemaDetailed: { panel: 'cinema-detailed-panel', content: 'cinema-detailed-content' },
};
const QUICK_TUTORIAL_PATHS = new Set([DOCUMENTATION_FILES.quick, DOCUMENTATION_FILES.cinemaQuick]);
const DETAILED_TUTORIAL_PATHS = new Set([DOCUMENTATION_FILES.detailed, DOCUMENTATION_FILES.cinemaDetailed]);
let changelogEntries = [];
let changelogLoadPromise = null;
const tutorialLoadPromises = new Map();

async function fetchDocumentation(path) {
  const url = new URL(path, document.baseURI);
  const controller = navigator.serviceWorker?.controller;
  const serviceWorkerStatus = controller
    ? `controlled by ${controller.scriptURL}`
    : 'not controlled';
  if (location.protocol === 'file:') {
    throw new Error('Documentation is stored in separate Markdown files, but browsers block file:// pages from fetching sibling files. Open this folder with a local web server, such as VS Code Live Server. If Python is installed, run "python -m http.server 8000" in the FictionTale folder and open http://localhost:8000/.');
  }
  if (url.origin !== location.origin) {
    throw new Error(`Documentation request must be same-origin. URL: ${url.href}; Service worker: ${serviceWorkerStatus}.`);
  }

  let response;
  let servedFromCache = false;
  try {
    response = await fetch(url.href, { cache: 'no-cache' });
  } catch (error) {
    const fetchError = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    try {
      const cache = await caches.open(window.FICTION_TALE_CACHE_NAME);
      response = await cache.match(url.href, { ignoreSearch: true });
      if (!response) throw new Error('No cached response was found.');
      servedFromCache = true;
    } catch (cacheError) {
      const fallbackError = cacheError instanceof Error ? `${cacheError.name}: ${cacheError.message}` : String(cacheError);
      throw new Error(`Documentation network request failed. URL: ${url.href}; HTTP status: unavailable; Content-Type: unavailable; Service worker: ${serviceWorkerStatus}; Fetch error: ${fetchError}; Cache fallback error: ${fallbackError}`, { cause: error });
    }
  }

  const contentType = response.headers.get('content-type') || 'not provided';
  const responseDetails = `URL: ${url.href}; HTTP status: ${response.status}; Content-Type: ${contentType}; Service worker: ${serviceWorkerStatus}`;
  if (!response.ok) throw new Error(`Documentation request failed. ${responseDetails}.`);
  if (/text\/html\b/i.test(contentType)) throw new Error(`Expected Markdown but received HTML. ${responseDetails}.`);
  const markdown = await response.text();
  if (!markdown.trim()) throw new Error(`The documentation file is empty. ${responseDetails}.`);
  return {
    markdown,
    servedFromCache: servedFromCache || response.headers.get('X-FictionTale-Documentation-Source') === 'cache',
  };
}

function showDocumentationStatus(container, message, isError = false) {
  const status = document.createElement('p');
  status.className = 'documentation-status';
  status.setAttribute('role', isError ? 'alert' : 'status');
  status.textContent = message;
  container.replaceChildren(status);
}

function showDocumentationNotice(container, message) {
  const notice = document.createElement('p');
  notice.className = 'documentation-status';
  notice.setAttribute('role', 'status');
  notice.textContent = message;
  container.prepend(notice);
}

function appendDocumentationInline(parent, text, baseUrl) {
  const tokens = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)|\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_([^_\s].*?[^_\s])_|`([^`]+)`/g;
  let offset = 0;
  let match;
  while ((match = tokens.exec(text))) {
    if (match.index > offset) parent.append(document.createTextNode(text.slice(offset, match.index)));
    if (match[1] !== undefined) {
      let safeUrl = null;
      try {
        const url = new URL(match[2], baseUrl);
        if (['http:', 'https:', 'mailto:'].includes(url.protocol)) safeUrl = url.href;
      } catch (error) {
        safeUrl = null;
      }
      if (safeUrl) {
        const link = document.createElement('a');
        link.href = safeUrl;
        if (match[3]) link.title = match[3];
        appendDocumentationInline(link, match[1], baseUrl);
        parent.append(link);
      } else {
        appendDocumentationInline(parent, match[1], baseUrl);
      }
    } else {
      const strongText = match[4] ?? match[5];
      const emphasisText = match[6] ?? match[7];
      const element = document.createElement(strongText !== undefined ? 'strong' : emphasisText !== undefined ? 'em' : 'code');
      element.textContent = strongText ?? emphasisText ?? match[8];
      parent.append(element);
    }
    offset = tokens.lastIndex;
  }
  if (offset < text.length) parent.append(document.createTextNode(text.slice(offset)));
}

function renderDocumentationMarkdown(markdown, path, mode = 'generic') {
  const fragment = document.createDocumentFragment();
  const baseUrl = new URL(path, document.baseURI);
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let paragraph = [];
  let list = null;
  let listType = '';
  let guideContent = null;

  const target = () => guideContent || fragment;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const text = paragraph.join(' ').trim();
    const element = document.createElement('p');
    appendDocumentationInline(element, text, baseUrl);
    target().append(element);
    paragraph = [];
  };
  const flushList = () => {
    list = null;
    listType = '';
  };
  const flushBlocks = () => {
    flushParagraph();
    flushList();
  };

  lines.forEach((line) => {
    const heading = line.match(/^(#{1,6})[ \t]+(.+?)\s*#*\s*$/);
    const bullet = line.match(/^[ \t]*[-*+][ \t]+(.+)$/);
    const numbered = line.match(/^[ \t]*\d+[.)][ \t]+(.+)$/);
    const quote = line.match(/^>[ \t]?(.*)$/);
    if (!line.trim()) {
      flushBlocks();
      return;
    }
    if (heading) {
      flushBlocks();
      const guideHeading = mode === 'tutorial'
        ? heading[2].match(/^(\d{2})\s*[·.)-]\s*(.+)$/)
        : null;
      if (guideHeading) {
        const section = document.createElement('section');
        section.className = 'about-guide-step';
        const number = document.createElement('span');
        number.className = 'creation-step-number';
        number.textContent = guideHeading[1];
        const content = document.createElement('div');
        const title = document.createElement('h3');
        appendDocumentationInline(title, guideHeading[2], baseUrl);
        content.append(title);
        section.append(number, content);
        fragment.append(section);
        guideContent = content;
      } else {
        guideContent = null;
        const element = document.createElement(`h${heading[1].length}`);
        appendDocumentationInline(element, heading[2].replace(/[ \t]+#+$/, '').trim(), baseUrl);
        fragment.append(element);
      }
      return;
    }
    if (/^(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      flushBlocks();
      target().append(document.createElement('hr'));
      return;
    }
    if (quote) {
      flushParagraph();
      flushList();
      const detailedTutorial = mode === 'tutorial' && DETAILED_TUTORIAL_PATHS.has(path);
      const element = document.createElement(detailedTutorial ? 'aside' : 'blockquote');
      if (mode === 'tutorial') {
        element.className = QUICK_TUTORIAL_PATHS.has(path) ? 'tutorial-privacy-note' : 'about-note';
        if (detailedTutorial) {
          const dot = document.createElement('span');
          dot.className = 'status-dot';
          dot.setAttribute('aria-hidden', 'true');
          element.append(dot);
        }
      }
      const quoteParagraph = document.createElement('p');
      appendDocumentationInline(quoteParagraph, quote[1], baseUrl);
      element.append(quoteParagraph);
      target().append(element);
      return;
    }
    if (bullet || numbered) {
      flushParagraph();
      const nextType = numbered ? 'ol' : 'ul';
      if (!list || listType !== nextType) {
        list = document.createElement(nextType);
        listType = nextType;
        if (mode === 'tutorial' && QUICK_TUTORIAL_PATHS.has(path) && numbered) list.className = 'tutorial-steps';
        target().append(list);
      }
      const item = document.createElement('li');
      appendDocumentationInline(item, (bullet || numbered)[1], baseUrl);
      list.append(item);
      return;
    }
    flushList();
    paragraph.push(line);
  });
  flushBlocks();
  return fragment;
}

function parseChangelogMarkdown(markdown) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const starts = [];
  lines.forEach((line, index) => {
    const heading = line.match(/^##[ \t]+Version[ \t]+(\S+)[ \t]*$/i);
    if (heading) starts.push({ index, version: heading[1] });
  });
  if (!starts.length) throw new Error('No version entries were found.');

  return starts.map((start) => {
    const nextHeading = lines.findIndex((line, lineIndex) => lineIndex > start.index && /^##[ \t]+/.test(line));
    const end = nextHeading === -1 ? lines.length : nextHeading;
    const entryLines = lines.slice(start.index + 1, end);
    let date = '';
    const sections = [];
    let currentSection = null;
    const preamble = [];
    entryLines.forEach((line) => {
      const dateLine = line.match(/^[ \t]*(?:Release date|App Release):[ \t]*(\d{4}\/\d{2}\/\d{2})[ \t]*$/i);
      if (dateLine) {
        if (date) throw new Error(`Version ${start.version} has more than one release date.`);
        date = dateLine[1];
        return;
      }
      const sectionHeading = line.match(/^###[ \t]+(.+?)[ \t]*#*[ \t]*$/);
      if (sectionHeading) {
        currentSection = { label: sectionHeading[1], lines: [] };
        sections.push(currentSection);
      } else if (currentSection) {
        currentSection.lines.push(line);
      } else {
        preamble.push(line);
      }
    });
    if (!date) throw new Error(`Version ${start.version} is missing its release date.`);
    return { version: start.version, date, preamble: preamble.join('\n').trim(), sections };
  });
}

function renderChangelogList(container, entries, compact = false) {
  container.replaceChildren();
  entries.forEach((entry, index) => {
    const card = document.createElement('article');
    card.className = compact ? 'landing-changelog-entry' : 'changelog-entry';
    const header = document.createElement(compact ? 'header' : 'div');
    if (!compact) header.className = 'changelog-entry-header';
    const version = document.createElement(compact ? 'h3' : 'h2');
    version.textContent = `Version number: ${entry.version}`;
    header.append(version);
    if (index === 0) {
      const badge = document.createElement('span');
      badge.className = compact ? 'landing-latest-badge' : 'changelog-badge';
      badge.textContent = 'Latest';
      header.append(badge);
    }
    const date = document.createElement('time');
    date.textContent = `Release date: ${entry.date}`;
    date.dateTime = entry.date.replaceAll('/', '-');
    header.append(date);

    const details = document.createElement('div');
    details.className = 'changelog-entry-details';
    if (entry.preamble) {
      const intro = document.createElement('div');
      intro.className = 'changelog-category';
      intro.append(renderDocumentationMarkdown(entry.preamble, DOCUMENTATION_FILES.changelog));
      details.append(intro);
    }
    const categories = [
      { label: 'Changes made', aliases: ['changes made', 'changes', 'new features'], empty: 'None listed.' },
      { label: 'Fixed bugs', aliases: ['fixed bugs', 'fixes', 'bug fixes'], empty: 'None listed.' },
      { label: 'Known issues', aliases: ['known issues'], empty: 'No known issues documented.' },
    ];
    categories.forEach((category) => {
      const matched = entry.sections.filter((section) => category.aliases.includes(section.label.toLowerCase()));
      const section = document.createElement('section');
      section.className = 'changelog-category';
      const heading = document.createElement(compact ? 'h4' : 'h3');
      heading.textContent = category.label;
      const content = document.createElement('div');
      content.className = 'changelog-category-content';
      const source = matched.map((item) => item.lines.join('\n').trim()).filter(Boolean).join('\n\n');
      if (source) content.append(renderDocumentationMarkdown(source, DOCUMENTATION_FILES.changelog));
      else {
        const message = document.createElement('p');
        message.textContent = category.empty;
        content.append(message);
      }
      section.append(heading, content);
      details.append(section);
    });
    entry.sections
      .filter((section) => !categories.some((category) => category.aliases.includes(section.label.toLowerCase())))
      .forEach((extra) => {
        const section = document.createElement('section');
        section.className = 'changelog-category';
        const heading = document.createElement(compact ? 'h4' : 'h3');
        heading.textContent = extra.label;
        section.append(heading, renderDocumentationMarkdown(extra.lines.join('\n').trim(), DOCUMENTATION_FILES.changelog));
        details.append(section);
      });
    card.append(header, details);
    container.append(card);
  });
}

function renderChangelog() {
  renderChangelogList(document.querySelector('#changelog-list'), changelogEntries);
  renderChangelogList(document.querySelector('#landing-changelog-list'), changelogEntries.slice(0, 3), true);
}

function loadChangelog() {
  if (changelogLoadPromise) return changelogLoadPromise;
  changelogLoadPromise = (async () => {
    try {
      const { markdown, servedFromCache } = await fetchDocumentation(DOCUMENTATION_FILES.changelog);
      changelogEntries = parseChangelogMarkdown(markdown);
      if (changelogEntries[0].version !== window.FICTION_TALE_VERSION) {
        console.error(`FictionTale version mismatch: changelogs.md starts with ${changelogEntries[0].version}, but app-version.js sets ${window.FICTION_TALE_VERSION}. Update both files manually.`);
      }
      renderChangelog();
      if (servedFromCache) {
        const notice = 'Showing a saved offline copy of the changelog; it may be out of date.';
        showDocumentationNotice(document.querySelector('#changelog-list'), notice);
        showDocumentationNotice(document.querySelector('#landing-changelog-list'), notice);
      }
    } catch (error) {
      console.error('FictionTale could not load its changelog.', error);
      const message = location.protocol === 'file:'
        ? 'Updates need the app to be opened through a local web server, such as VS Code Live Server. If Python is installed, run "python -m http.server 8000" in the FictionTale folder, then visit http://localhost:8000/.'
        : 'Updates could not be loaded. Please try again later.';
      showDocumentationStatus(document.querySelector('#changelog-list'), message, true);
      showDocumentationStatus(document.querySelector('#landing-changelog-list'), message, true);
      changelogLoadPromise = null;
    }
  })();
  return changelogLoadPromise;
}

async function loadTutorial(key, container) {
  const path = DOCUMENTATION_FILES[key];
  showDocumentationStatus(container, `Loading ${TUTORIAL_TITLES[key]}…`);
  let load = tutorialLoadPromises.get(key);
  if (!load) {
    load = fetchDocumentation(path);
    tutorialLoadPromises.set(key, load);
  }
  try {
    const { markdown, servedFromCache } = await load;
    container.replaceChildren(renderDocumentationMarkdown(markdown, path, 'tutorial'));
    if (servedFromCache) {
      showDocumentationNotice(container, 'Showing a saved offline copy of this guide; it may be out of date.');
    }
  } catch (error) {
    tutorialLoadPromises.delete(key);
    console.error(`FictionTale could not load the ${TUTORIAL_TITLES[key]} tutorial.`, error);
    const message = location.protocol === 'file:'
      ? 'This guide needs the app to be opened through a local web server, such as VS Code Live Server. If Python is installed, run "python -m http.server 8000" in the FictionTale folder, then visit http://localhost:8000/.'
      : 'This guide could not be loaded. Please try again later.';
    showDocumentationStatus(container, message, true);
  }
}

document.querySelector('#landing-version').textContent = `Version ${window.FICTION_TALE_VERSION}`;

function requestChangelogClose() {
  if (!changelogDialog.open || changelogDialog.classList.contains('is-closing')) return;
  changelogDialog.classList.add('is-closing');
  const delay = getMotionDelay(180);
  changelogCloseTimer = window.setTimeout(() => {
    changelogDialog.close();
    changelogCloseTimer = null;
  }, delay);
}
document.querySelector('#changelog-open').addEventListener('click', (event) => {
  changelogReturnFocus = event.currentTarget;
  loadChangelog();
  changelogDialog.classList.remove('is-closing');
  changelogDialog.showModal();
  syncModalScrollLock();
  changelogDialog.querySelector('.profile-scroll').scrollTop = 0;
  document.querySelector('#changelog-close').focus();
});
document.querySelector('#changelog-close').addEventListener('click', requestChangelogClose);
changelogDialog.addEventListener('click', (event) => {
  if (event.target === changelogDialog) requestChangelogClose();
});
changelogDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  requestChangelogClose();
});
changelogDialog.addEventListener('close', () => {
  if (changelogCloseTimer) {
    window.clearTimeout(changelogCloseTimer);
    changelogCloseTimer = null;
  }
  changelogDialog.classList.remove('is-closing');
  updateBackToTopVisibility();
  if (changelogReturnFocus instanceof HTMLElement && changelogReturnFocus.isConnected) changelogReturnFocus.focus();
});

function openTutorial(returnFocus) {
  const returnToMobileMenu = sidebar.contains(returnFocus)
    && getComputedStyle(mobileNavigationToggle).display !== 'none';
  if (returnToMobileMenu) {
    setMobileNavigationOpen(false);
    returnFocus = mobileNavigationToggle;
  }
  aboutReturnFocus = returnFocus instanceof HTMLElement ? returnFocus : null;
  document.querySelector('#tutorial-choices').classList.remove('hidden');
  document.querySelectorAll('.tutorial-panel').forEach((panel) => panel.classList.add('hidden'));
  aboutDialog.classList.remove('is-closing');
  aboutDialog.showModal();
  syncModalScrollLock();
  document.querySelector('[data-tutorial-guide]').focus();
}
document.querySelector('#about-website').addEventListener('click', (event) => openTutorial(event.currentTarget));
document.querySelector('#workspace-help-open').addEventListener('click', (event) => openTutorial(event.currentTarget));
document.querySelectorAll('[data-tutorial-home]').forEach((button) => {
  button.addEventListener('click', () => openTutorial(button));
});
document.querySelectorAll('[data-tutorial-open]').forEach((button) => {
  button.addEventListener('click', () => {
    openTutorial(button);
    document.querySelector(`[data-tutorial-guide="${button.dataset.tutorialOpen}"]`).click();
  });
});
document.querySelectorAll('[data-tutorial-guide]').forEach((button) => {
  button.addEventListener('click', () => {
    const key = button.dataset.tutorialGuide;
    const guide = TUTORIAL_PANELS[key];
    document.querySelector('#tutorial-choices').classList.add('hidden');
    document.querySelectorAll('.tutorial-panel').forEach((panel) => panel.classList.add('hidden'));
    const panel = document.getElementById(guide.panel);
    panel.classList.remove('hidden');
    panel.focus();
    loadTutorial(key, document.getElementById(guide.content));
  });
});
document.querySelectorAll('[data-tutorial-back]').forEach((button) => {
  button.addEventListener('click', () => {
    const key = button.dataset.tutorialBack;
    document.querySelectorAll('.tutorial-panel').forEach((panel) => panel.classList.add('hidden'));
    document.querySelector('#tutorial-choices').classList.remove('hidden');
    document.querySelector(`[data-tutorial-guide="${key}"]`).focus();
  });
});
function requestAboutClose() {
  if (!aboutDialog.open || aboutDialog.classList.contains('is-closing')) return;
  aboutDialog.classList.add('is-closing');
  const delay = getMotionDelay(180);
  aboutCloseTimer = window.setTimeout(() => {
    aboutDialog.close();
    aboutCloseTimer = null;
  }, delay);
}
document.querySelector('#about-close').addEventListener('click', requestAboutClose);
aboutDialog.addEventListener('click', (event) => {
  if (event.target === aboutDialog) requestAboutClose();
});
aboutDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  requestAboutClose();
});
aboutDialog.addEventListener('close', () => {
  if (aboutCloseTimer) {
    window.clearTimeout(aboutCloseTimer);
    aboutCloseTimer = null;
  }
  aboutDialog.classList.remove('is-closing');
  updateBackToTopVisibility();
  if (aboutReturnFocus instanceof HTMLElement && aboutReturnFocus.isConnected) aboutReturnFocus.focus();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (imageCropDialog.open) return;
  const unconfirmedImageKind = ['avatar', 'cover'].find((kind) => {
    const field = imageField(kind);
    return field.value.trim() && field.value.trim() !== field.dataset.confirmedSource;
  });
  if (unconfirmedImageKind) {
    const field = imageField(unconfirmedImageKind);
    openImageCropDialog(unconfirmedImageKind, field.value, field.dataset.confirmedSource || '', {
      zoom: 1, x: 0, y: 0,
    });
    return;
  }
  const profile = currentProfile();
  if (!profile.name) {
    document.querySelector('#name').focus();
    return;
  }
  const invalidImageField = ['avatar', 'cover'].find((field) => profile[field] && !validImageSource(profile[field]));
  if (invalidImageField) {
    showToast('Use a direct http(s) image URL, or upload an image file.');
    document.querySelector(`#${invalidImageField}`).focus();
    return;
  }
  profile.id = activeId || createId();
  profile.updatedAt = new Date().toISOString();
  profile.customSections = serializeCustomSections(parseCustomSections(profile.customSections));
  profile.bonds = serializeBonds(parseBonds(profile.bonds).filter((bond) => bond.id !== profile.id && characters.some((item) => item.id === bond.id)));
  const existingIndex = characters.findIndex((item) => item.id === profile.id);
  const nextCharacters = [...characters];
  if (existingIndex >= 0) nextCharacters[existingIndex] = profile;
  else nextCharacters.unshift(profile);
  let saved = writeStorage(STORAGE_KEY, nextCharacters);
  if (!saved) {
    try {
      cancelDraftSave(); removeStorage(DRAFT_KEY);
      saved = writeStorage(STORAGE_KEY, nextCharacters);
    } catch {
      saved = false;
    }
  }
  if (!saved) {
    showToast('Could not save. Your browser storage may be full.');
    return;
  }
  const previousSaved = characters.find((item) => item.id === profile.id);
  characters = nextCharacters;
  if (previousSaved && !(characterVersions[profile.id] || []).length) recordCharacterVersion(previousSaved);
  recordCharacterVersion(profile);
  rememberImageSources();
  persistCharacterLibrary();
  activeId = profile.id;
  document.querySelector('#character-id').value = profile.id;
  cancelDraftSave(); removeStorage(DRAFT_KEY);
  characterFormHasChanges = false;
  document.querySelector('#autosave-status').textContent = 'Character saved';
  document.querySelector('#save-label').textContent = 'Update character';
  syncCharacterActions(true);
  renderCharacters();
  renderStories();
  const dialogueDraft = currentDialogueDraft();
  renderDialogueCharacters(dialogueDraft.participantIds);
  renderDialogueStories(dialogueDraft.storyId);
  renderDialogueDraftList();
  updateDialogueSaveButton();
  renderPlaces();
  updatePreview();
  const storyIdToResume = storyToResumeAfterCharacterCreate;
  storyToResumeAfterCharacterCreate = '';
  const storyToResume = storyIdToResume
    ? getProjectDashboardStories().find((story) => story.id === storyIdToResume) : null;
  if (storyToResume) {
    showToast(`${profile.name} is saved. Connect them to your story.`);
    const dashboard = document.querySelector('#project-dashboard');
    const returnFocus = document.querySelector('#project-workflow-list [data-story-workflow-step="characters"]');
    setActiveNavigation('project-dashboard');
    dashboard.scrollIntoView({ behavior: getMotionScrollBehavior() });
    openStoryWorkflowStep(storyToResume, 'characters', returnFocus || document.querySelector('#project-dashboard-open-story'));
  } else {
    showToast(`${profile.name} is saved to your cast.`);
  }
});

const exportFields = [
  ['id', 'ID'], ['name', 'Name'], ['role', 'Role'], ['pronouns', 'Pronouns'],
  ['age', 'Age'], ['species', 'Species'], ['description', 'Description'],
  ['traits', 'Traits'], ['tags', 'Tags'], ['story', 'Backstory'], ['avatar', 'Portrait'], ['cover', 'Cover'],
  ['avatarCrop', 'Portrait crop'], ['coverCrop', 'Cover crop'],
  ['accent', 'Accent'], ['gallery', 'Gallery'], ['relations', 'Relations'],
  ['links', 'Links'], ['worlds', 'Worlds'], ['stats', 'Stats'],
  ['groups', 'Groups'], ['goal', 'Goal'], ['fear', 'Fear'], ['secret', 'Secret'], ['flaw', 'Flaw'],
  ['voice', 'Voice'], ['appearance', 'Appearance'], ['bonds', 'Connections'], ['timeline', 'Timeline'],
  ['arcStart', 'Arc starting belief'], ['arcTurningPoint', 'Arc turning point'], ['arcEnd', 'Arc learned truth'],
  ['snapshots', 'Character snapshots'], ['customSections', 'Custom sections'],
];

function safeFilename(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'character';
}

function csvCell(value) {
  const text = Array.isArray(value) ? value.join(' | ') : String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

function toCsv(profiles) {
  const header = exportFields.map(([, label]) => csvCell(label)).join(',');
  const rows = profiles.map((profile) => exportFields.map(([key]) => csvCell(profile[key])).join(','));
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

function toText(profiles) {
  return profiles.map((profile) => exportFields
    .filter(([key]) => key !== 'id' && profile[key] !== '' && profile[key] != null && (!Array.isArray(profile[key]) || profile[key].length > 0))
    .map(([key, label]) => `${label}: ${key === 'bonds'
      ? parseBonds(profile[key]).map((bond) => {
        const name = characters.find((item) => item.id === bond.id)?.name || 'Unknown';
        const details = bondDetailParts(bond).join(' — ');
        return `${name}${details ? `: ${details}` : ''}`;
      }).join(', ')
      : key === 'customSections' ? parseCustomSections(profile[key]).map((section) => `${section.title}: ${section.text.replace(/\s+/g, ' ')}`).join(' | ')
      : key === 'timeline' ? parseTimeline(profile[key]).map((event) => `${event.when ? `${event.when}: ` : ''}${event.text}${event.knowledge ? ` (Knows: ${event.knowledge})` : ''}`).join('; ')
      : key === 'snapshots' ? parseCharacterSnapshots(profile[key]).map((snapshot) => `${snapshot.when}: ${[
        snapshot.appearance && `Appearance: ${snapshot.appearance}`,
        snapshot.knowledge && `Knows: ${snapshot.knowledge}`,
        snapshot.trust && `Trusts: ${snapshot.trust}`,
      ].filter(Boolean).join(', ')}`).join('; ')
      : Array.isArray(profile[key]) ? profile[key].join(', ') : profile[key]}`)
    .join('\n')).join('\n\n--------------------\n\n');
}

function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function zipBytes(files) {
  return FictionTaleDomain.zipBytes(files);
}

function xmlEscape(value) {
  const validXmlText = Array.from(String(value ?? '')).filter((character) => {
    const codePoint = character.codePointAt(0);
    return codePoint === 0x09 || codePoint === 0x0a || codePoint === 0x0d
      || (codePoint >= 0x20 && codePoint <= 0xd7ff)
      || (codePoint >= 0xe000 && codePoint <= 0xfffd)
      || (codePoint >= 0x10000 && codePoint <= 0x10ffff);
  }).join('');
  return validXmlText.replace(/[<>&"']/g, (character) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
  }[character]));
}

function storyExportBlocks(story) {
  const blocks = [];
  let type = '';
  let lines = [];
  const flush = () => {
    if (type && lines.length) blocks.push({ type, lines });
    type = '';
    lines = [];
  };
  const append = (nextType, value) => {
    if (type !== nextType) flush();
    type = nextType;
    lines.push(value);
  };
  String(story.text || '').replace(/\r\n/g, '\n').split('\n').forEach((line) => {
    if (!line.trim()) { flush(); return; }
    const image = parseStoryImageLine(line);
    if (image) {
      flush();
      blocks.push({ type: 'image', ...image });
      return;
    }
    const markdownHeading = line.match(/^(#{1,3})[ \t]+(\S.*)$/);
    const plainChapterLine = /chapter/i.test(line) ? storyPlainInlineText(line) : line;
    const plainChapterHeading = plainChapterLine.match(/^(Chapter[ \t]+\d+\b.*)$/i);
    const heading = markdownHeading
      ? { level: markdownHeading[1].length, text: markdownHeading[2] }
      : plainChapterHeading ? { level: 1, text: line } : null;
    if (heading) {
      flush();
      blocks.push({
        type: 'heading',
        level: heading.level,
        text: heading.text.trim(),
      });
      return;
    }
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      flush();
      blocks.push({ type: 'scene-break' });
      return;
    }
    const quoted = line.match(/^>[ \t]?(.*)$/);
    if (quoted) { append('quote', quoted[1]); return; }
    const bullet = line.match(/^[-*][ \t]+(\S.*)$/);
    if (bullet) { append('list', bullet[1]); return; }
    append('paragraph', line);
  });
  flush();
  return blocks;
}

function storyInlineTokens(text) {
  const tokens = [];
  const pattern = /<span data-ft-format="1" data-ft-(size|color)="([a-z]+)">|<\/span>|<(strong|b|em|i|u|s|del)>|<\/(strong|b|em|i|u|s|del)>|\*\*\*|\*\*|\*/gi;
  const htmlStyles = {
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    size: 'normal',
    color: 'default',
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
      .every((key) => previous[key] === token[key])) {
      previous.text += value;
    } else {
      tokens.push(token);
    }
  };
  const hasClosingMarker = (marker, start) => {
    let closing = text.indexOf(marker, start);
    while (closing >= 0) {
      if (marker.length > 1) {
        if (closing > start) return true;
      } else if (text[closing - 1] !== '*' && text[closing + 1] !== '*'
        && /\S/.test(text[closing - 1] || '')) {
        return true;
      }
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
      const allowed = kind.toLowerCase() === 'size'
        ? Object.prototype.hasOwnProperty.call(STORY_INLINE_SIZES, value)
        : value === 'default' || Object.prototype.hasOwnProperty.call(STORY_INLINE_COLORS, value);
      if (allowed && text.indexOf('</span>', index + marker.length) >= 0) {
        stack.push({ tag: 'span', state: { ...htmlStyles } });
        htmlStyles[kind.toLowerCase()] = value;
      } else {
        append(marker);
      }
    } else if (marker === '</span>') {
      const entry = stack[stack.length - 1];
      if (entry?.tag === 'span') {
        Object.assign(htmlStyles, entry.state);
        stack.pop();
      } else {
        append(marker);
      }
    } else if (openTag) {
      const tag = openTag[1].toLowerCase();
      const property = ['strong', 'b'].includes(tag) ? 'bold'
        : ['em', 'i'].includes(tag) ? 'italic'
          : tag === 'u' ? 'underline' : 'strikethrough';
      const closingTag = `</${tag}>`;
      if (text.toLowerCase().indexOf(closingTag, index + marker.length) >= 0) {
        stack.push({ tag, state: { ...htmlStyles } });
        htmlStyles[property] = true;
      } else {
        append(marker);
      }
    } else if (closeTag) {
      const tag = closeTag[1].toLowerCase();
      const stackIndex = stack.map((entry) => entry.tag).lastIndexOf(tag);
      if (stackIndex >= 0) {
        Object.assign(htmlStyles, stack[stackIndex].state);
        stack.splice(stackIndex);
      } else {
        append(marker);
      }
    } else if (marker === '***') {
      markdownStyles.bold = !markdownStyles.bold;
      markdownStyles.italic = !markdownStyles.italic;
    } else if (marker === '**') {
      markdownStyles.bold = !markdownStyles.bold;
    } else {
      markdownStyles.italic = !markdownStyles.italic;
    }
    offset = match.index + match[0].length;
  }
  append(text.slice(offset));
  return tokens;
}

function storyPlainInlineText(text) {
  return storyInlineTokens(text).map((token) => token.text).join('');
}

function storyExportMeta(story) {
  const series = bookSeries.find((item) => item.id === story.seriesId);
  const castNames = storyCharacterNames(story);
  return [
    STORY_KINDS[story.kind] || 'Story',
    STORY_PROGRESS[story.progress] || 'Drafting',
    story.isDraft && 'Unpublished draft',
    story.setting && `Setting: ${story.setting}`,
    series && `${series.name} · Book ${story.seriesOrder}`,
    castNames.length && `Featuring ${castNames.join(', ')}`,
    story.tags?.length && `Tags: ${story.tags.join(', ')}`,
  ].filter(Boolean).join(' · ');
}

function prepareStoryDocument(story) {
  const images = [];
  const addImage = (source, alt, caption = '') => {
    if (!source) return null;
    if (!validImageSource(source)) throw new Error(`An attached image has an invalid source: ${alt || 'untitled image'}.`);
    const image = {
      id: `story-image-${images.length + 1}`,
      source,
      alt,
      caption,
    };
    images.push(image);
    return image;
  };
  const coverImage = addImage(story.image, story.title ? `${story.title} cover` : 'Story cover');
  if (coverImage) coverImage.isCover = true;
  let chapterIndex = 0;
  const blocks = storyExportBlocks(story).map((block) => {
    if (block.type === 'image') {
      return { ...block, image: addImage(block.source, block.alt, block.alt) };
    }
    const isChapterHeading = block.type === 'heading' && (
      block.level === 1 || /^chapter\b/i.test(storyPlainInlineText(block.text).trim())
    );
    if (isChapterHeading) {
      chapterIndex += 1;
      return {
        ...block,
        chapterId: `chapter-${chapterIndex}`,
        chapterStart: true,
        pageBreakBefore: chapterIndex > 1,
      };
    }
    return block;
  });
  return {
    title: story.title || 'Untitled story',
    summary: story.summary || '',
    metadata: storyExportMeta(story),
    titleFont: story.titleFont,
    bodyFont: story.bodyFont,
    blocks,
    images,
    coverImage,
  };
}

function storyImageBlobFromDataUrl(source) {
  const match = source.match(/^data:(image\/[^;,]+)((?:;[^,]*)?),(.*)$/is);
  if (!match) throw new Error('The image data URL is malformed.');
  const mimeType = match[1].toLowerCase();
  const parameters = match[2];
  const payload = match[3];
  if (/;base64(?:;|$)/i.test(parameters)) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type: mimeType });
  }
  return new Blob([decodeURIComponent(payload)], { type: mimeType });
}

async function loadCrossOriginImageBlob(asset, sourceUrl) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  try {
    image.src = asset.source;
    if (typeof image.decode === 'function') {
      await image.decode();
    } else {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('the browser could not decode the image'));
      });
    }
  } catch (error) {
    const reason = navigator.onLine === false
      ? 'network access is unavailable while offline'
      : 'network, CORS, or image-format access failed; the browser does not expose which';
    throw new Error(`Could not retrieve ${asset.alt || 'an attached image'} from ${sourceUrl.origin}: ${reason}. Check that the HTTPS host permits CORS image access and serves a supported image format.`);
  }
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error(`Could not retrieve ${asset.alt || 'an attached image'} from ${sourceUrl.origin}: the image has no readable dimensions.`);
  }
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(`Could not prepare ${asset.alt || 'an attached image'} from ${sourceUrl.origin}: the browser could not create an image canvas.`);
  context.drawImage(image, 0, 0);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('the browser could not convert the image to a portable PNG'));
    }, 'image/png');
  }).catch((error) => {
    throw new Error(`Could not prepare ${asset.alt || 'an attached image'} from ${sourceUrl.origin}: ${error.message}`);
  });
  return blob;
}

async function loadStoryDocumentAssets(storyDocument, { includeBytes = true } = {}) {
  for (const asset of storyDocument.images) {
    if (!includeBytes) {
      const image = new Image();
      try {
        image.src = asset.source;
        if (typeof image.decode === 'function') await image.decode();
        else await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error('The image could not be decoded.'));
        });
        asset.width = image.naturalWidth;
        asset.height = image.naturalHeight;
        if (!asset.width || !asset.height) throw new Error('The image has no readable dimensions.');
        asset.printSource = asset.source;
      } catch (error) {
        throw new Error(`Could not retrieve ${asset.alt || 'an attached image'}: ${error.message}`);
      }
      continue;
    }
    let blob;
    if (asset.source.startsWith('data:image/')) {
      try {
        blob = storyImageBlobFromDataUrl(asset.source);
      } catch (error) {
        throw new Error(`Could not retrieve ${asset.alt || 'an attached image'}: ${error.message}`);
      }
    } else {
      try {
        const sourceUrl = new URL(asset.source);
        if (sourceUrl.origin !== location.origin) {
          if (sourceUrl.protocol !== 'https:') {
            throw new Error('External image URLs must use HTTPS to be included in an edition.');
          }
          blob = await loadCrossOriginImageBlob(asset, sourceUrl);
        } else {
          const response = await fetch(asset.source, { credentials: 'same-origin' });
          if (!response.ok) {
            throw new Error(`the server returned HTTP ${response.status}`);
          }
          blob = await response.blob();
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('Could not retrieve ')) throw error;
        const sourceHost = (() => {
          try {
            return new URL(asset.source).origin;
          } catch {
            return 'the image source';
          }
        })();
        throw new Error(`Could not retrieve ${asset.alt || 'an attached image'} from ${sourceHost}: ${cinemaEditionRequestFailure(error, sourceHost)}.`);
      }
    }
    if (!blob.type.startsWith('image/') || !blob.size) {
      throw new Error(`${asset.alt || 'An attached image'} is not a readable image.`);
    }
    const objectUrl = URL.createObjectURL(blob);
    const image = new Image();
    try {
      if (typeof image.decode === 'function') {
        image.src = objectUrl;
        await image.decode();
      } else {
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error('The image could not be decoded.'));
          image.src = objectUrl;
        });
      }
      asset.width = image.naturalWidth;
      asset.height = image.naturalHeight;
      if (!asset.width || !asset.height) throw new Error('The image has no readable dimensions.');
      if (!['image/png', 'image/jpeg', 'image/gif'].includes(blob.type.toLowerCase())) {
        const canvas = document.createElement('canvas');
        canvas.width = asset.width;
        canvas.height = asset.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('The browser could not prepare an image for export.');
        context.drawImage(image, 0, 0);
        blob = await new Promise((resolve, reject) => {
          canvas.toBlob((result) => {
            if (result) resolve(result);
            else reject(new Error('The browser could not convert an image for export.'));
          }, 'image/png');
        });
      }
      asset.blob = blob;
      asset.mimeType = blob.type.toLowerCase();
      asset.extension = asset.mimeType === 'image/jpeg' ? 'jpg'
        : asset.mimeType === 'image/gif' ? 'gif' : 'png';
      asset.bytes = new Uint8Array(await blob.arrayBuffer());
    } catch (error) {
      throw new Error(`Could not prepare ${asset.alt || 'an attached image'}: ${error.message}`);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
  return storyDocument;
}

function storyXhtmlInline(text) {
  return storyInlineTokens(text).map((token) => {
    let content = xmlEscape(token.text);
    if (token.size !== 'normal') content = `<span class="ft-size-${token.size}">${content}</span>`;
    if (token.color !== 'default') content = `<span class="ft-color-${token.color}">${content}</span>`;
    if (token.strikethrough) content = `<span class="ft-strikethrough">${content}</span>`;
    if (token.underline) content = `<span class="ft-underline">${content}</span>`;
    if (token.italic) content = `<em>${content}</em>`;
    if (token.bold) content = `<strong>${content}</strong>`;
    return content;
  }).join('');
}

function storyXhtmlBlock(block) {
  const text = block.lines?.map(storyXhtmlInline).join('<br/>') || '';
  if (block.type === 'heading') {
    const level = Math.min(4, block.level + 1);
    const id = block.chapterId ? ` id="${block.chapterId}"` : '';
    const className = block.pageBreakBefore ? ' class="chapter-start"' : '';
    return `<h${level}${id}${className}>${storyXhtmlInline(block.text)}</h${level}>`;
  }
  if (block.type === 'image') {
    const caption = block.image.caption ? `<figcaption>${xmlEscape(block.image.caption)}</figcaption>` : '';
    return `<figure><img src="${block.image.epubPath}" alt="${xmlEscape(block.image.alt)}"/>${caption}</figure>`;
  }
  if (block.type === 'quote') return `<blockquote><p>${text}</p></blockquote>`;
  if (block.type === 'list') return `<ul>${block.lines.map((line) => `<li>${storyXhtmlInline(line)}</li>`).join('')}</ul>`;
  if (block.type === 'scene-break') return '<hr class="scene-break"/>';
  return `<p>${text}</p>`;
}

function createDocx(storyDocuments) {
  const paragraphs = [];
  const imageRelationships = [];
  const imageFiles = [];
  let nextRelationshipId = 2;
  let nextDrawingId = 1;
  const paragraph = (text, style = '', options = {}) => {
    const properties = [
      style && `<w:pStyle w:val="${style}"/>`,
      options.pageBreak && '<w:pageBreakBefore/>',
      options.center && '<w:jc w:val="center"/>',
      options.keepNext && '<w:keepNext/>',
    ].filter(Boolean).join('');
    return `<w:p>${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${text}</w:p>`;
  };
  const runs = (text) => storyInlineTokens(text).map((token) => {
    const formatting = [
      token.bold && '<w:b/>',
      token.italic && '<w:i/>',
      token.underline && '<w:u w:val="single"/>',
      token.strikethrough && '<w:strike/>',
      token.size !== 'normal' && `<w:sz w:val="${STORY_INLINE_SIZES[token.size].docx}"/>`,
      token.color !== 'default' && `<w:color w:val="${STORY_INLINE_COLORS[token.color].export}"/>`,
    ].filter(Boolean).join('');
    return `<w:r>${formatting ? `<w:rPr>${formatting}</w:rPr>` : ''}<w:t xml:space="preserve">${xmlEscape(token.text)}</w:t></w:r>`;
  }).join('');
  const imageParagraph = (image) => {
    const relationshipId = `rId${nextRelationshipId}`;
    const drawingId = nextDrawingId;
    nextRelationshipId += 1;
    nextDrawingId += 1;
    const fileName = `${image.id}.${image.extension}`;
    imageRelationships.push(`<Relationship Id="${relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fileName}"/>`);
    imageFiles.push({ name: `word/media/${fileName}`, content: image.bytes });
    const maxWidth = 6_110_000;
    const maxHeight = 8_800_000;
    const emusPerPixel = 9525;
    const scale = Math.min(1, maxWidth / (image.width * emusPerPixel), maxHeight / (image.height * emusPerPixel));
    const width = Math.max(1, Math.round(image.width * scale * emusPerPixel));
    const height = Math.max(1, Math.round(image.height * scale * emusPerPixel));
    const drawing = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${width}" cy="${height}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${drawingId}" name="${xmlEscape(image.alt || 'Story image')}" descr="${xmlEscape(image.alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${drawingId}" name="${xmlEscape(image.alt || 'Story image')}"/><pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    return paragraph(drawing, '', { center: true, keepNext: Boolean(image.caption) });
  };
  storyDocuments.forEach((story, storyIndex) => {
    paragraphs.push(paragraph(runs(story.title), 'Title', { pageBreak: storyIndex > 0 }));
    if (story.summary) paragraphs.push(paragraph(runs(story.summary), 'Subtitle'));
    if (story.metadata) paragraphs.push(paragraph(runs(story.metadata), 'StoryMeta'));
    if (story.coverImage) paragraphs.push(imageParagraph(story.coverImage));
    story.blocks.forEach((block) => {
      if (block.type === 'heading') {
        paragraphs.push(paragraph(runs(block.text), `Heading${Math.min(3, block.level)}`, { pageBreak: block.pageBreakBefore }));
      } else if (block.type === 'image') {
        paragraphs.push(imageParagraph(block.image));
        if (block.image.caption) paragraphs.push(paragraph(runs(block.image.caption), 'ImageCaption', { center: true }));
      } else if (block.type === 'scene-break') {
        paragraphs.push(paragraph(runs('* * *'), 'SceneBreak', { center: true }));
      } else if (block.type === 'list') {
        block.lines.forEach((line) => paragraphs.push(paragraph(runs(`• ${line}`), 'ListParagraph')));
      } else {
        const style = block.type === 'quote' ? 'Quote' : '';
        const content = block.lines.map((line, index) => `${index ? '<w:r><w:br/></w:r>' : ''}${runs(line)}`).join('');
        paragraphs.push(paragraph(content, style));
      }
    });
  });
  const contentTypes = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Default Extension="png" ContentType="image/png"/>',
    '<Default Extension="jpg" ContentType="image/jpeg"/>',
    '<Default Extension="gif" ContentType="image/gif"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
  ].join('');
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${paragraphs.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:sz w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
    <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
    <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:before="2400" w:after="480"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr><w:rPr><w:i/><w:color w:val="666666"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="180"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="300" w:after="160"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="480"/><w:spacing w:before="120" w:after="120"/></w:pPr><w:rPr><w:i/><w:color w:val="555555"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="480"/></w:pPr></w:style>
    <w:style w:type="paragraph" w:styleId="ImageCaption"><w:name w:val="Image caption"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr><w:rPr><w:i/><w:color w:val="666666"/><w:sz w:val="20"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="StoryMeta"><w:name w:val="Story metadata"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="600"/></w:pPr><w:rPr><w:color w:val="666666"/><w:sz w:val="20"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="SceneBreak"><w:name w:val="Scene break"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="240"/></w:pPr></w:style>
  </w:styles>`;
  return zipBytes([
    { name: '[Content_Types].xml', content: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${contentTypes}</Types>` },
    { name: '_rels/.rels', content: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/_rels/document.xml.rels', content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${imageRelationships.join('')}</Relationships>` },
    { name: 'word/document.xml', content: documentXml },
    { name: 'word/styles.xml', content: stylesXml },
    ...imageFiles,
  ]);
}

function createEpub(storyDocuments) {
  const modified = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const entries = storyDocuments.map((story, index) => {
    const id = `story-${index + 1}`;
    const title = story.title || `Untitled story ${index + 1}`;
    const summary = story.summary ? `<p class="summary">${xmlEscape(story.summary)}</p>` : '';
    const metadata = story.metadata ? `<p class="story-meta">${xmlEscape(story.metadata)}</p>` : '';
    story.images.forEach((image) => { image.epubPath = `images/${id}-${image.id}.${image.extension}`; });
    const cover = story.coverImage
      ? `<figure class="story-cover"><img src="${story.coverImage.epubPath}" alt="${xmlEscape(story.coverImage.alt)}"/></figure>` : '';
    const body = story.blocks.map(storyXhtmlBlock).join('');
    const chapters = story.blocks.filter((block) => block.chapterId);
    return {
      id,
      title,
      chapters,
      images: story.images,
      coverImage: story.coverImage,
      html: `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en"><head><title>${xmlEscape(title)}</title><meta charset="utf-8"/><link rel="stylesheet" type="text/css" href="style.css"/></head><body><h1>${xmlEscape(title)}</h1>${summary}${metadata}${cover}${body}</body></html>`,
    };
  });
  const imageItems = entries.flatMap((entry) => entry.images.map((image) => `<item id="${entry.id}-${image.id}" href="${image.epubPath}" media-type="${image.mimeType}"${image === entry.coverImage ? ' properties="cover-image"' : ''}/>`)).join('');
  const manifest = entries.map((entry) => `<item id="${entry.id}" href="${entry.id}.xhtml" media-type="application/xhtml+xml"/>`).join('')
    + imageItems
    + '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="style" href="style.css" media-type="text/css"/>';
  const spine = '<itemref idref="nav"/>'
    + entries.map((entry) => `<itemref idref="${entry.id}"/>`).join('');
  const nav = entries.map((entry) => {
    const chapterLinks = entry.chapters.map((chapter) => `<li><a href="${entry.id}.xhtml#${chapter.chapterId}">${xmlEscape(storyPlainInlineText(chapter.text))}</a></li>`).join('');
    return `<li><a href="${entry.id}.xhtml">${xmlEscape(entry.title)}</a>${chapterLinks ? `<ol>${chapterLinks}</ol>` : ''}</li>`;
  }).join('');
  const bookTitle = entries.length === 1 ? entries[0].title : 'FictionTale Story Collection';
  const files = entries.flatMap((entry) => entry.images.map((image) => ({
    name: `OEBPS/${image.epubPath}`,
    content: image.bytes,
  })));
  return zipBytes([
    { name: 'mimetype', content: 'application/epub+zip' },
    { name: 'META-INF/container.xml', content: '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'OEBPS/content.opf', content: `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">urn:fictiontale:${Date.now()}</dc:identifier><dc:title>${xmlEscape(bookTitle)}</dc:title><dc:creator>FictionTale</dc:creator><dc:language>en</dc:language><dc:date>${modified.slice(0, 10)}</dc:date><meta property="dcterms:modified">${modified}</meta></metadata><manifest>${manifest}</manifest><spine>${spine}</spine></package>` },
    { name: 'OEBPS/nav.xhtml', content: `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${nav}</ol></nav></body></html>` },
    { name: 'OEBPS/style.css', content: 'body{font-family:serif;line-height:1.65;margin:5%}h1{text-align:center;margin:2em 0 1em}h2,h3,h4{margin-top:2em;page-break-after:avoid;break-after:avoid}.chapter-start{page-break-before:always;break-before:page}.summary{text-align:center;font-style:italic}.story-meta{text-align:center;color:#555;font-size:.9em;margin-bottom:3em}blockquote{margin:1em 1.5em;font-style:italic}ul{padding-left:1.5em}li{margin:.4em 0}figure{margin:1.5em auto;text-align:center;break-inside:avoid}figure img{display:block;max-width:100%;max-height:80vh;width:auto;height:auto;margin:auto;object-fit:contain}figcaption{font-size:.9em;font-style:italic;margin-top:.5em}.scene-break{border:0;text-align:center;margin:2em auto;width:30%}.scene-break:after{content:"⁂"}.ft-size-small{font-size:.85em}.ft-size-normal{font-size:1em}.ft-size-medium{font-size:1.15em}.ft-size-large{font-size:1.35em}.ft-size-heading{font-size:1.6em}.ft-color-blue{color:#1d4ed8}.ft-color-green{color:#047857}.ft-color-amber{color:#b45309}.ft-color-rose{color:#be123c}.ft-color-violet{color:#6d28d9}.ft-underline{text-decoration:underline}.ft-strikethrough{text-decoration:line-through}' },
    ...entries.map((entry) => ({ name: `OEBPS/${entry.id}.xhtml`, content: entry.html })),
    ...files,
  ]);
}

async function getStoryDocumentForExport(includeImageBytes = true) {
  const form = document.querySelector('#story-form');
  if (document.querySelector('#story-dialog').open
    && !form.classList.contains('hidden') && activeStoryId === previewStoryId) {
    handleStoryEditorInput();
  }
  if (!flushStoryDraft()) throw new Error('The latest draft could not be saved. Save the story and try again.');
  const story = storyDrafts[previewStoryId] || savedStories.find((item) => item.id === previewStoryId);
  if (!story) throw new Error('Open a story preview before exporting it.');
  const snapshot = { ...story, isDraft: Boolean(storyDrafts[story.id] || story.isDraft) };
  return loadStoryDocumentAssets(prepareStoryDocument(snapshot), { includeBytes: includeImageBytes });
}

function appendStoryPrintInline(element, text) {
  element.innerHTML = storyXhtmlInline(text);
}

function appendStoryPrintImage(parent, asset, objectUrls, className = '') {
  const figure = document.createElement('figure');
  if (className) figure.className = className;
  const image = document.createElement('img');
  if (asset.printSource) {
    image.src = asset.printSource;
  } else {
    const objectUrl = URL.createObjectURL(asset.blob);
    objectUrls.push(objectUrl);
    image.src = objectUrl;
  }
  image.alt = asset.alt;
  figure.append(image);
  if (asset.caption) {
    const caption = document.createElement('figcaption');
    caption.textContent = asset.caption;
    figure.append(caption);
  }
  parent.append(figure);
}

function renderStoryPrintDocument(storyDocument, objectUrls) {
  const printDocument = document.createElement('article');
  printDocument.className = 'story-print-document';
  printDocument.style.setProperty('--story-print-font', STORY_FONTS[storyDocument.bodyFont] || STORY_FONTS['dm-sans']);
  const title = document.createElement('h1');
  title.textContent = storyDocument.title;
  title.style.fontFamily = STORY_FONTS[storyDocument.titleFont] || STORY_FONTS.playfair;
  printDocument.append(title);
  if (storyDocument.summary) {
    const summary = document.createElement('p');
    summary.className = 'story-print-summary';
    summary.textContent = storyDocument.summary;
    printDocument.append(summary);
  }
  if (storyDocument.metadata) {
    const metadata = document.createElement('p');
    metadata.className = 'story-print-meta';
    metadata.textContent = storyDocument.metadata;
    printDocument.append(metadata);
  }
  if (storyDocument.coverImage) appendStoryPrintImage(printDocument, storyDocument.coverImage, objectUrls, 'story-print-cover');
  const body = document.createElement('div');
  body.className = 'story-print-body';
  storyDocument.blocks.forEach((block) => {
    let element;
    if (block.type === 'heading') {
      element = document.createElement(`h${Math.min(4, block.level + 1)}`);
      if (block.chapterStart) element.classList.add('chapter-heading');
      if (block.pageBreakBefore) element.classList.add('chapter-start');
      appendStoryPrintInline(element, block.text);
    } else if (block.type === 'image') {
      appendStoryPrintImage(body, block.image, objectUrls);
      return;
    } else if (block.type === 'quote') {
      element = document.createElement('blockquote');
      block.lines.forEach((line, index) => {
        if (index) element.append(document.createElement('br'));
        const lineContent = document.createElement('span');
        appendStoryPrintInline(lineContent, line);
        element.append(lineContent);
      });
    } else if (block.type === 'list') {
      element = document.createElement('ul');
      block.lines.forEach((line) => {
        const item = document.createElement('li');
        appendStoryPrintInline(item, line);
        element.append(item);
      });
    } else if (block.type === 'scene-break') {
      element = document.createElement('hr');
      element.className = 'story-scene-break';
    } else {
      element = document.createElement('p');
      block.lines.forEach((line, index) => {
        if (index) element.append(document.createElement('br'));
        const lineContent = document.createElement('span');
        appendStoryPrintInline(lineContent, line);
        element.append(lineContent);
      });
    }
    body.append(element);
  });
  printDocument.append(body);
  return printDocument;
}

let storyPrintObjectUrls = [];

function cleanupStoryPrintAssets() {
  storyPrintObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  storyPrintObjectUrls = [];
}

function populateStoryPrintWindow(printWindow, storyDocument, printDocument) {
  const printPage = printWindow.document;
  printPage.documentElement.lang = 'en';
  printPage.title = storyDocument.title;
  const meta = printPage.createElement('meta');
  meta.setAttribute('charset', 'utf-8');
  const style = printPage.createElement('style');
  style.textContent = `
    @page { size: A4; margin: 20mm; }
    html, body { margin: 0; padding: 0; background: #fff; color: #172b3b; }
    body { font: 11pt/1.55 Georgia, "Times New Roman", serif; }
    .story-print-document { display: block; max-width: none; margin: 0; padding: 0; overflow: visible; }
    .story-print-document h1 { margin: 0 0 12mm; color: #172b3b; font: 700 25pt/1.15 var(--story-print-font, Georgia, serif); text-align: center; overflow-wrap: anywhere; }
    .story-print-summary { margin: 0 0 5mm; font-size: 13pt; font-style: italic; text-align: center; }
    .story-print-meta { margin: 0 0 12mm; padding-bottom: 5mm; border-bottom: 1px solid #999; color: #444; font-size: 9pt; text-align: center; }
    .story-print-body { font: inherit; }
    .story-print-document h2, .story-print-document h3, .story-print-document h4 { color: #172b3b; break-after: avoid-page; page-break-after: avoid; orphans: 3; widows: 3; }
    .story-print-document .chapter-start { break-before: page; page-break-before: always; }
    .story-print-document p, .story-print-document blockquote, .story-print-document li { color: #172b3b; orphans: 3; widows: 3; overflow-wrap: anywhere; }
    .story-print-document figure { margin: 7mm auto; text-align: center; break-inside: avoid; page-break-inside: avoid; }
    .story-print-document figure img { display: block; width: auto; height: auto; max-width: 100%; max-height: 235mm; margin: 0 auto; object-fit: contain; }
    .story-print-document figcaption { margin-top: 3mm; color: #444; font-size: 9pt; font-style: italic; }
    .story-print-document .ft-size-small { font-size: .85em; }
    .story-print-document .ft-size-normal { font-size: 1em; }
    .story-print-document .ft-size-medium { font-size: 1.15em; }
    .story-print-document .ft-size-large { font-size: 1.35em; }
    .story-print-document .ft-size-heading { font-size: 1.6em; }
    .story-print-document .ft-color-blue { color: #1d4ed8; }
    .story-print-document .ft-color-green { color: #047857; }
    .story-print-document .ft-color-amber { color: #b45309; }
    .story-print-document .ft-color-rose { color: #be123c; }
    .story-print-document .ft-color-violet { color: #6d28d9; }
    .story-print-document .ft-underline { text-decoration: underline; }
    .story-print-document .ft-strikethrough { text-decoration: line-through; }
  `;
  printPage.head.replaceChildren(meta, printPage.createElement('title'), style);
  printPage.querySelector('title').textContent = storyDocument.title;
  printPage.body.replaceChildren(printPage.importNode(printDocument, true));
}

async function exportStoryPdf() {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    showToast('Allow pop-ups to open the print-ready PDF document.');
    return;
  }
  try {
    cleanupStoryPrintAssets();
    const storyDocument = await getStoryDocumentForExport(false);
    const printDocument = renderStoryPrintDocument(storyDocument, storyPrintObjectUrls);
    await Promise.all([...printDocument.querySelectorAll('img')].map((image) => image.decode()));
    if (document.fonts?.ready) await document.fonts.ready;
    populateStoryPrintWindow(printWindow, storyDocument, printDocument);
    await Promise.all([...printWindow.document.images].map((image) => image.decode()));
    if (printWindow.document.fonts?.ready) await printWindow.document.fonts.ready;
    printWindow.addEventListener('afterprint', () => printWindow.close(), { once: true });
    printWindow.focus();
    printWindow.print();
  } catch (error) {
    if (!printWindow.closed) printWindow.close();
    console.error('Could not prepare story PDF.', error);
    showToast(`Could not prepare PDF: ${error.message}`);
  }
}

async function exportStoryDocument(format) {
  try {
    const storyDocument = await getStoryDocumentForExport();
    const isDocx = format === 'docx';
    if (!isDocx && format !== 'epub') throw new Error(`Unsupported story export format: ${format}`);
    const content = isDocx ? createDocx([storyDocument]) : createEpub([storyDocument]);
    const mimeType = isDocx
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/epub+zip';
    downloadFile(`${safeFilename(storyDocument.title)}.${format}`, content, mimeType);
    showToast(`Story exported as ${format.toUpperCase()}.`);
  } catch (error) {
    console.error(`Could not export story as ${format}.`, error);
    showToast(`Could not export ${format.toUpperCase()}: ${error.message}`);
  }
}

function exportCharacterSheetImage(profile = activeProfile) {
  if (!profile) {
    showToast('Open a character profile first.');
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1500;
  const context = canvas.getContext('2d');
  if (!context) {
    showToast('Your browser could not create the character sheet image.');
    return;
  }
  const accent = /^#[0-9a-f]{6}$/i.test(profile.accent || '') ? profile.accent : '#4385e8';
  context.fillStyle = '#f5f8fd';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = accent;
  context.fillRect(0, 0, canvas.width, 390);
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.font = '700 24px sans-serif';
  context.fillText('FictionTale Character Sheet', 600, 76);
  context.font = '700 58px sans-serif';
  context.fillText(profile.name || 'Your character', 600, 188, 1000);
  context.font = '600 23px sans-serif';
  context.fillText([profile.role, profile.pronouns, profile.species].filter(Boolean).join(' · ') || 'A story waiting to happen', 600, 240, 1000);
  let y = 310;
  const sections = [
    ['ABOUT', profile.description],
    ['TRAITS & TAGS', [...(profile.traits || []), ...(profile.tags || [])].join(' · ')],
    ['WANTS & FEARS', [profile.goal && `Wants: ${profile.goal}`, profile.fear && `Fears: ${profile.fear}`].filter(Boolean).join('\n')],
    ['BACKSTORY', profile.story],
    ['VOICE', [profile.voice, ...(profile.voiceSamples || '').split(/\r?\n/).filter(Boolean).slice(0, 3)].filter(Boolean).join('\n')],
    ['CHARACTER ARC', [profile.arcStart && `Believes: ${profile.arcStart}`, profile.arcTurningPoint && `Turning point: ${profile.arcTurningPoint}`, profile.arcEnd && `Learns: ${profile.arcEnd}`].filter(Boolean).join('\n')],
  ];
  context.textAlign = 'left';
  sections.forEach(([heading, value]) => {
    if (!value || y > 1340) return;
    context.fillStyle = accent;
    context.font = '700 18px sans-serif';
    context.fillText(heading, 80, y);
    y += 28;
    context.fillStyle = '#33485c';
    context.font = '22px sans-serif';
    String(value).split(/\r?\n/).forEach((line) => {
      const words = line.split(/\s+/);
      let row = '';
      words.forEach((word) => {
        const next = row ? `${row} ${word}` : word;
        if (context.measureText(next).width > 1020 && row) {
          if (y < 1380) context.fillText(row, 80, y, 1040);
          y += 31;
          row = word;
        } else row = next;
      });
      if (row && y < 1380) context.fillText(row, 80, y, 1040);
      y += 34;
    });
    y += 18;
  });
  context.fillStyle = '#8293a1';
  context.textAlign = 'center';
  context.font = '16px sans-serif';
  context.fillText('Made with FictionTale · Your story, your way', 600, 1450);
  canvas.toBlob((blob) => {
    if (!blob) {
      showToast('The character sheet image could not be exported.');
      return;
    }
    downloadFile(`${safeFilename(profile.name || 'character')}-sheet.png`, blob, 'image/png');
    showToast('Character sheet image exported.');
  }, 'image/png');
}

function yamlScalar(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => typeof item === 'string' ? JSON.stringify(item) : String(item)).join(', ')}]`;
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (value == null) return 'null';
  return String(value);
}

function toYaml(data) {
  return Object.entries(data).map(([key, value]) => {
    if (!Array.isArray(value)) return `${key}: ${yamlScalar(value)}`;
    if (!value.length) return `${key}: []`;
    return `${key}:\n${value.map((record) => {
      const entries = Object.entries(record);
      return entries.map(([field, fieldValue], index) => (
        `${index === 0 ? '  - ' : '    '}${field}: ${yamlScalar(fieldValue)}`
      )).join('\n');
    }).join('\n')}`;
  }).join('\n') + '\n';
}

function stripYamlComment(line) {
  let quoted = false;
  let singleQuoted = false;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '"' && !singleQuoted && line[index - 1] !== '\\') quoted = !quoted;
    else if (line[index] === "'" && !quoted) singleQuoted = !singleQuoted;
    else if (line[index] === '#' && !quoted && !singleQuoted && (index === 0 || /\s/.test(line[index - 1]))) {
      return line.slice(0, index).trimEnd();
    }
  }
  return line.trimEnd();
}

function parseYamlScalar(value) {
  const scalar = value.trim();
  if (!scalar) return '';
  if (scalar.startsWith('"')) {
    try {
      return JSON.parse(scalar);
    } catch {
      throw new Error('YAML contains an invalid quoted value.');
    }
  }
  if (scalar.startsWith("'") && scalar.endsWith("'")) return scalar.slice(1, -1).replace(/''/g, "'");
  if (scalar.startsWith('[') && scalar.endsWith(']')) {
    const contents = scalar.slice(1, -1).trim();
    if (!contents) return [];
    return contents.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(parseYamlScalar);
  }
  if (/^(null|~)$/i.test(scalar)) return '';
  if (/^(true|false)$/i.test(scalar)) return scalar.toLowerCase() === 'true';
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(scalar)) return Number(scalar);
  return scalar;
}

function parseYaml(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const root = {};
  let collection = null;
  let record = null;
  let rootSequence = false;
  const parseEntry = (content) => {
    const separator = content.indexOf(':');
    if (separator < 1) throw new Error('YAML entries must use a key: value format.');
    return [content.slice(0, separator).trim(), content.slice(separator + 1).trim()];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const raw = stripYamlComment(lines[index]);
    if (!raw.trim() || raw.trim() === '---' || raw.trim() === '...') continue;
    if (raw.includes('\t')) throw new Error('YAML indentation must use spaces, not tabs.');
    const indent = raw.length - raw.trimStart().length;
    const content = raw.trim();
    if (indent === 0 && content.startsWith('- ')) {
      if (!rootSequence) {
        rootSequence = true;
        root.records = [];
      }
      record = {};
      root.records.push(record);
      const [key, value] = parseEntry(content.slice(2));
      record[key] = parseYamlScalar(value);
      collection = root.records;
      continue;
    }
    if (indent === 0) {
      record = null;
      const [key, value] = parseEntry(content);
      if (value) {
        root[key] = parseYamlScalar(value);
        collection = null;
      } else {
        root[key] = [];
        collection = root[key];
      }
      continue;
    }
    if (indent === 2 && content.startsWith('- ')) {
      if (!collection) throw new Error('YAML story or character lists must be under a named section.');
      record = {};
      collection.push(record);
      const [key, value] = parseEntry(content.slice(2));
      record[key] = parseYamlScalar(value);
      continue;
    }
    if (indent >= 4 && record) {
      const [key, value] = parseEntry(content);
      if (/^[|>][+-]?$/.test(value)) {
        const blockIndent = indent;
        const blockLines = [];
        while (index + 1 < lines.length) {
          const next = lines[index + 1];
          if (!next.trim()) {
            blockLines.push('');
            index += 1;
            continue;
          }
          const nextIndent = next.length - next.trimStart().length;
          if (nextIndent <= blockIndent) break;
          blockLines.push(next.slice(Math.min(nextIndent, blockIndent + 2)));
          index += 1;
        }
        record[key] = value.startsWith('>') ? blockLines.join(' ').trim() : blockLines.join('\n').replace(/\n+$/, '');
      } else {
        record[key] = parseYamlScalar(value);
      }
      continue;
    }
    throw new Error('Could not read the YAML structure. Use a list of records under stories: or characters:.');
  }
  return rootSequence ? root.records : root;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted && char === '"' && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && char === ',') {
      row.push(cell);
      cell = '';
    } else if (!quoted && (char === '\n' || char === '\r')) {
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
      if (char === '\r' && text[index + 1] === '\n') index += 1;
    } else {
      cell += char;
    }
  }
  if (quoted) throw new Error('CSV contains an unfinished quoted value.');
  if (cell || row.length) {
    row.push(cell);
    if (row.some((value) => value.trim())) rows.push(row);
  }
  if (rows.length < 2) throw new Error('CSV must include a header row and at least one character.');

  const headers = rows[0].map((header) => header.replace(/^\uFEFF/, '').trim());
  if (!headers.some((header) => ['name', 'character name', 'display name'].includes(header.toLowerCase()))) {
    throw new Error('CSV is missing a Name or Character Name column.');
  }
  return rows.slice(1).map((values) => Object.fromEntries(
    headers.map((header, index) => [header, values[index] || '']),
  ));
}

function normalizeCharacter(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const fields = Object.fromEntries(Object.entries(record).map(([key, value]) => [
    key.toLowerCase().replace(/[^a-z0-9]/g, ''),
    value,
  ]));
  const get = (...keys) => {
    for (const key of keys) {
      const value = fields[key.replace(/[^a-z0-9]/gi, '').toLowerCase()];
      if (value !== undefined && value !== null) return value;
    }
    return '';
  };
  const toString = (value, limit) => String(value ?? '').trim().slice(0, limit);
  const name = toString(get('name', 'character name', 'display name', 'title'), 48);
  if (!name) return null;
  const rawTraits = get('traits', 'personality') || get('tags');
  const traits = Array.isArray(rawTraits)
    ? rawTraits.map((trait) => toString(trait, 40)).filter(Boolean)
    : toString(rawTraits, 160).split(/[|,]/).map((trait) => trait.trim()).filter(Boolean);
  const toList = (raw, itemLimit, max) => (Array.isArray(raw)
    ? raw.map((item) => toString(item, itemLimit))
    : toString(raw, 400).split(/[|,]/).map((item) => item.trim().slice(0, itemLimit))).filter(Boolean).slice(0, max);
  const rawAccent = toString(get('accent', 'color', 'card color'), 7);
  const accent = /^#[0-9a-f]{6}$/i.test(rawAccent) ? rawAccent : '#4385e8';
  return {
    id: toString(get('id', 'uuid'), 100) || createId(),
    name,
    role: toString(get('role', 'type', 'occupation'), 60),
    pronouns: toString(get('pronouns'), 30),
    age: toString(get('age'), 24),
    species: toString(get('species', 'race'), 36),
    description: toString(get('description', 'about', 'summary', 'quote'), 360),
    traits: traits.slice(0, 20),
    avatar: toString(get('avatar', 'portrait', 'image', 'image url'), MAX_IMAGE_DATA_URL_LENGTH),
    cover: toString(get('cover', 'cover image', 'banner', 'banner image'), MAX_IMAGE_DATA_URL_LENGTH),
    avatarCrop: serializeImageCrop(normalizeImageCrop(get('avatarCrop', 'portrait crop'))),
    coverCrop: serializeImageCrop(normalizeImageCrop(get('coverCrop'))),
    accent,
    story: toString(get('story', 'backstory', 'background'), 4000),
    gallery: toString(get('gallery', 'images', 'image urls'), MAX_GALLERY_VALUE_LENGTH),
    relations: toString(get('relations', 'relationships'), 700),
    links: toString(get('links', 'url', 'website'), 700),
    worlds: toString(get('worlds', 'world', 'setting'), 700),
    stats: toString(get('stats', 'extra stats'), 700),
    groups: toList(get('groups', 'group', 'factions', 'faction'), 40, 10),
    tags: toList(get('tags'), 40, 20),
    goal: toString(get('goal', 'goals'), 200),
    fear: toString(get('fear', 'fears'), 200),
    secret: toString(get('secret', 'secrets'), 300),
    flaw: toString(get('flaw', 'flaws'), 200),
    voice: toString(get('voice', 'catchphrase'), 160),
    voiceSamples: toString(get('voiceSamples', 'voice samples', 'dialogue samples'), 1600),
    appearance: toString(get('appearance', 'looks'), 500),
    questionnaire: serializeCharacterQuestionnaire(get('questionnaire', 'personality questionnaire', 'questionnaire answers')),
    bonds: serializeBonds(parseBonds(get('bonds', 'connections'))),
    timeline: serializeTimeline(parseTimeline(get('timeline', 'events', 'life events'))),
    arcStart: toString(get('arcStart', 'arc starting belief', 'starting belief', 'arc start'), 400),
    arcTurningPoint: toString(get('arcTurningPoint', 'arc turning point', 'turning point'), 400),
    arcEnd: toString(get('arcEnd', 'arc learned truth', 'learned truth', 'end state'), 400),
    snapshots: serializeCharacterSnapshots(get('snapshots', 'character snapshots')),
    customSections: (() => {
      const raw = get('customSections', 'custom sections', 'custom');
      return serializeCustomSections(parseCustomSections(Array.isArray(raw) ? JSON.stringify(raw) : toString(raw, 40000)));
    })(),
    updatedAt: toString(get('updatedAt', 'updated at'), 40),
  };
}

function parseImportFile(text, filename) {
  const cleanText = text.replace(/^\uFEFF/, '').trim();
  const extension = filename.split('.').pop().toLowerCase();
  if (extension === 'csv' || (!['yaml', 'yml'].includes(extension) && !['{', '['].includes(cleanText[0]) && cleanText.includes(','))) {
    return parseCsv(cleanText);
  }
  if (extension === 'yaml' || extension === 'yml') {
    const parsedYaml = parseYaml(cleanText);
    if (Array.isArray(parsedYaml)) return parsedYaml;
    if (Array.isArray(parsedYaml.characters)) return parsedYaml.characters;
    if (Array.isArray(parsedYaml.data)) return parsedYaml.data;
    if (parsedYaml.character && typeof parsedYaml.character === 'object') return [parsedYaml.character];
    return [parsedYaml];
  }
  let parsed;
  try {
    parsed = JSON.parse(cleanText);
  } catch {
    throw new Error('Could not read the file. Choose a valid JSON, YAML, or CSV backup.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('JSON must contain a character or character library.');
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed.characters)) return parsed.characters;
  if (Array.isArray(parsed.data)) return parsed.data;
  if (parsed.character && typeof parsed.character === 'object') return [parsed.character];
  if (parsed.profile && typeof parsed.profile === 'object') return [parsed.profile];
  return [parsed];
}

function normalizeImportedStory(record, forceDraft = false) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const story = {
    id: typeof record.id === 'string' && record.id.trim() ? record.id.trim().slice(0, 100) : createId(),
    title: typeof record.title === 'string' ? record.title.trim().slice(0, 100) : '',
    text: typeof record.text === 'string' ? record.text : '',
    titleFont: STORY_FONTS[record.titleFont] ? record.titleFont : 'playfair',
    bodyFont: STORY_FONTS[record.bodyFont] ? record.bodyFont : 'dm-sans',
    backgroundColor: normalizeStoryBackground(record.backgroundColor),
    image: typeof record.image === 'string' ? record.image.slice(0, MAX_IMAGE_DATA_URL_LENGTH) : '',
    updatedAt: typeof record.updatedAt === 'string' && record.updatedAt ? record.updatedAt : new Date().toISOString(),
    ...normalizeStoryMeta(record),
  };
  if (!story.title && !story.text.trim() && !story.image) return null;
  return { ...story, isDraft: forceDraft || record.status === 'draft' || !story.title };
}

function storyRecordsFromImport(parsed) {
  if (Array.isArray(parsed)) return parsed.map((story) => ({ story, draft: story?.status === 'draft' }));
  if (!parsed || typeof parsed !== 'object') return [];
  const records = [];
  if (Array.isArray(parsed.stories)) records.push(...parsed.stories.map((story) => ({ story, draft: false })));
  if (Array.isArray(parsed.drafts)) records.push(...parsed.drafts.map((story) => ({ story, draft: true })));
  if (!records.length && parsed.story && typeof parsed.story === 'object') records.push({ story: parsed.story, draft: false });
  if (!records.length && (typeof parsed.title === 'string' || typeof parsed.text === 'string')) {
    records.push({ story: parsed, draft: parsed.status === 'draft' });
  }
  return records;
}

function storiesToReadable(items, markdown) {
  return items.map((story) => {
    const names = storyCharacterNames(story);
    const title = story.title || 'Untitled story';
    const meta = [
      STORY_KINDS[story.kind], `${STORY_PROGRESS[story.progress] || 'Drafting'}${story.isDraft ? ' (unsaved draft)' : ''}`,
      story.setting && `Setting: ${story.setting}`,
      names.length && `Characters: ${names.join(', ')}`,
      story.tags?.length && `Tags: ${story.tags.join(', ')}`,
    ].filter(Boolean).join(' · ');
    return [
      markdown ? `# ${title}` : `${title}\n${'='.repeat(Math.min(title.length, 60))}`,
      meta,
      story.summary && (markdown ? `> ${story.summary}` : story.summary),
      story.text.trim(),
    ].filter(Boolean).join('\n\n');
  }).join(markdown ? '\n\n---\n\n' : '\n\n\n');
}

async function exportStories() {
  const format = document.querySelector('#story-export-format').value;
  const dialog = document.querySelector('#story-dialog');
  if (dialog.open && !document.querySelector('#story-form').classList.contains('hidden')) {
    handleStoryEditorInput();
  }
  if (!flushStoryDraft()) {
    showToast('The latest draft could not be saved. Save the story and try again.');
    return;
  }
  const drafts = { ...storyDrafts };
  const data = {
    format: 'FictionTales-story-library',
    version: 1,
    stories: savedStories,
    drafts: Object.values(drafts),
  };
  if (!data.stories.length && !data.drafts.length) {
    showToast('There are no stories or drafts to export yet.');
    return;
  }
  try {
    const readable = format === 'md' || format === 'txt';
    const extension = ['md', 'txt', 'yaml', 'docx', 'epub'].includes(format) ? format : 'json';
    const sourceStories = [...data.stories, ...data.drafts.map((draft) => ({ ...draft, isDraft: true }))];
    let content;
    if (format === 'docx' || format === 'epub') {
      const storyDocuments = [];
      for (const story of sourceStories) {
        storyDocuments.push(await loadStoryDocumentAssets(prepareStoryDocument(story)));
      }
      content = format === 'docx' ? createDocx(storyDocuments) : createEpub(storyDocuments);
    } else if (readable) {
      content = storiesToReadable(sourceStories, format === 'md');
    } else if (format === 'yaml') {
      content = toYaml(data);
    } else {
      content = JSON.stringify(data, null, 2);
    }
    const mimeType = format === 'md' ? 'text/markdown;charset=utf-8' : format === 'txt' ? 'text/plain;charset=utf-8'
      : format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : format === 'epub' ? 'application/epub+zip' : format === 'yaml' ? 'text/yaml;charset=utf-8' : 'application/json;charset=utf-8';
    if (format === 'docx' || format === 'epub') {
      downloadFile(`FictionTales-story-library.${extension}`, content, mimeType);
      showToast(`Story collection exported as ${extension.toUpperCase()}.`);
      return;
    }
    downloadFile(`FictionTales-story-library.${extension}`, content, mimeType);
    showToast(readable
      ? `Stories exported as ${extension.toUpperCase()} for reading. Use JSON or YAML for backups you can import.`
      : `Story library and drafts exported as ${extension.toUpperCase()}.`);
  } catch (error) {
    console.error('Could not export the story library.', error);
    showToast(`Could not export stories: ${error.message}`);
  }
}

function exportProfiles(profiles, format, library = false) {
  if (!profiles.length) {
    showToast(library ? 'There are no saved characters to export.' : 'Add a character name before exporting.');
    return;
  }
  try {
    const filename = library ? 'FictionTales-character-library' : safeFilename(profiles[0].name);
    if (format === 'csv') {
      downloadFile(`${filename}.csv`, toCsv(profiles), 'text/csv;charset=utf-8');
    } else if (format === 'txt') {
      downloadFile(`${filename}.txt`, toText(profiles), 'text/plain;charset=utf-8');
    } else if (format === 'yaml') {
      const data = library
        ? { format: 'FictionTales-character-library', version: 1, characters: profiles }
        : { characters: profiles };
      downloadFile(`${filename}.yaml`, toYaml(data), 'text/yaml;charset=utf-8');
    } else {
      const data = library
        ? { format: 'FictionTales-character-library', version: 1, characters: profiles }
        : profiles[0];
      downloadFile(`${filename}.json`, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
    }
    showToast(`${library ? 'Character library' : profiles[0].name} exported as ${format.toUpperCase()}.`);
  } catch {
    showToast('Export failed. Try another format or check browser download permissions.');
  }
}

function getProjectBackupData(projectId) {
  const data = {};
  PROJECT_DATA_STORAGE_KEYS.forEach((key) => {
    const value = readUnscopedStorage(projectStorageKey(projectId, key), undefined);
    if (value !== undefined) data[key.slice(STORAGE_PREFIX.length)] = value;
  });
  if (projectId !== activeProjectId) return data;

  const drafts = { ...storyDrafts };
  const storyDialog = document.querySelector('#story-dialog');
  if (storyDialog.open && !document.querySelector('#story-form').classList.contains('hidden')) {
    const currentDraft = currentStoryDraft();
    const saved = savedStories.find((story) => story.id === currentDraft.id);
    const unchanged = saved && saved.title === currentDraft.title && saved.text === currentDraft.text
      && saved.titleFont === currentDraft.titleFont && saved.bodyFont === currentDraft.bodyFont
      && saved.backgroundColor === currentDraft.backgroundColor && saved.image === currentDraft.image
      && storyMetaEqual(saved, currentDraft);
    if (unchanged) delete drafts[currentDraft.id];
    else if (currentDraft.title || currentDraft.text.trim() || currentDraft.image) drafts[currentDraft.id] = currentDraft;
  }
  const placeDraftSnapshot = { ...placeDrafts };
  if (placeDraftPending && document.querySelector('#place-dialog').open) {
    const currentDraft = currentPlaceDraft();
    if (document.querySelector('#place-name').value.trim()
      || currentDraft.description || currentDraft.lore || currentDraft.notes || currentDraft.summary || currentDraft.image) {
      currentDraft.name = document.querySelector('#place-name').value.trim() || 'Untitled place';
      placeDraftSnapshot[currentDraft.id] = currentDraft;
    }
  }
  const dialogueDraftSnapshot = { ...dialogueDrafts };
  if (dialogueDraftTimer && document.querySelector('#dialogue-workshop-form')) {
    const currentDraft = currentDialogueDraft();
    if (currentDraft.title || currentDraft.context || currentDraft.text.trim() || currentDraft.participantIds.length) {
      dialogueDraftSnapshot[currentDraft.id] = currentDraft;
    }
  }
  Object.assign(data, {
    'characters.v1': characters,
    'stories.v1': savedStories,
    'story-drafts.v1': drafts,
    'book-series.v1': bookSeries,
    'dialogue-drafts.v1': dialogueDraftSnapshot,
    'writing-goals.v1': writingGoals,
    'cast-groups.v1': castGroups,
    'places.v1': places,
    'world-entries.v1': worldEntries,
    'recently-deleted.v1': recentlyDeleted,
    'planning.v1': window.FictionTalesPlanning?.getData() || readStorage('FictionTales.planning.v1', {}),
    'place-draft.v1': placeDraftSnapshot,
  });
  const characterDraft = draftSavePending ? currentProfile() : readStorage(DRAFT_KEY, null);
  if (characterDraft) data['draft.v1'] = characterDraft;
  return data;
}

function createLibraryBackupBundle() {
  return {
    format: 'FictionTales-library-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    projects: projects.map((project) => ({
      project,
      data: getProjectBackupData(project.id),
    })),
  };
}

async function exportLibraryBackup() {
  try {
    if (!ensureBackupStorageReadable()) throw new Error(storageAvailabilityError);
    const corruptedProjectData = window.FictionTaleStorage.getCorruptedKeys().filter((key) => (
      key === PROJECTS_STORAGE_KEY
      || key === ACTIVE_PROJECT_STORAGE_KEY
      || key.startsWith(`${STORAGE_PREFIX}projects.`)
      || PROJECT_DATA_STORAGE_KEYS.has(key)
      || key.startsWith(LEGACY_STORAGE_PREFIX)
    ));
    if (corruptedProjectData.length) {
      throw new Error('A full backup was not created because some saved project data could not be read. The original stored value is preserved. Import a valid backup to recover it before editing.');
    }
    flushPendingDrafts();
    flushPlaceDraft();
    await projectStorage.flush();
    const bundle = createLibraryBackupBundle();
    downloadFile('FictionTales-library-backup.json',
      JSON.stringify(bundle, null, 2), 'application/json;charset=utf-8');
    markBackupCreated(
      'Browser download',
      'Browser-managed Downloads (exact location not reported)',
      'download-requested',
      'The backup file was created and sent to the browser; its final save was not confirmed.',
    );
    showToast(`Full backup exported with ${projects.length} project${projects.length === 1 ? '' : 's'}.`);
  } catch (error) {
    console.error('FictionTale could not export a full library backup.', error);
    recordBackupAttempt({
      destination: 'Browser download',
      location: 'Browser-managed Downloads',
      status: 'failed',
      details: error instanceof Error ? error.message : 'The backup could not be created or sent to the browser.',
    });
  }
}

function mergeById(existing, imported) {
  const next = [...existing];
  imported.forEach((item) => {
    const index = next.findIndex((current) => current.id === item.id);
    if (index >= 0) next[index] = item;
    else next.unshift(item);
  });
  return next;
}

function normalizeBackupStories(parsed) {
  const entries = storyRecordsFromImport(parsed);
  const imported = entries.map(({ story, draft }) => normalizeImportedStory(story, draft)).filter(Boolean);
  return {
    stories: imported.filter((story) => !story.isDraft).map(({ isDraft, ...story }) => story),
    drafts: imported.filter((story) => story.isDraft).reduce((result, { isDraft, ...draft }) => {
      result[draft.id] = draft;
      return result;
    }, {}),
  };
}

function verifyStorage(key, expected) {
  return window.FictionTaleStorage.verify(projectStorageKey(activeProjectId, key), expected);
}

function validateProjectLibraryBackup(parsed) {
  if (parsed.version !== 1 || !Array.isArray(parsed.projects) || parsed.projects.length > 500) {
    throw new Error('This library backup has an unsupported version or project list.');
  }
  const arraySuffixes = new Set([
    'characters.v1', 'stories.v1', 'book-series.v1', 'recently-deleted.v1', 'places.v1', 'world-entries.v1', 'cast-groups.v1',
  ]);
  const objectSuffixes = new Set([
    'draft.v1', 'story-drafts.v1', 'dialogue-drafts.v1', 'writing-goals.v1',
    'story-versions.v1', 'character-versions.v1', 'place-draft.v1', 'planning.v1', 'project-extensions.v1',
  ]);
  const sourceIds = new Set();
  return parsed.projects.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)
      || !entry.project || typeof entry.project !== 'object' || Array.isArray(entry.project)
      || typeof entry.project.id !== 'string' || !/^[\w-]{1,100}$/.test(entry.project.id)
      || typeof entry.project.name !== 'string' || !entry.project.name.trim() || entry.project.name.trim().length > 80
      || sourceIds.has(entry.project.id)
      || !entry.data || typeof entry.data !== 'object' || Array.isArray(entry.data)) {
      throw new Error('The library backup contains invalid or duplicate project details.');
    }
    sourceIds.add(entry.project.id);
    Object.entries(entry.data).forEach(([suffix, value]) => {
      const key = `${STORAGE_PREFIX}${suffix}`;
      if (!PROJECT_DATA_STORAGE_KEYS.has(key) || value === null || value === undefined) {
        throw new Error(`The library backup contains unsupported or empty data: "${suffix}".`);
      }
      if (arraySuffixes.has(suffix)) {
        if (!Array.isArray(value) || value.some((record) => {
          return !record || typeof record !== 'object' || Array.isArray(record)
            || typeof record.id !== 'string' || !record.id;
        })) throw new Error(`The library backup contains invalid records in "${suffix}".`);
      }
      if (suffix === 'cast-groups.v1' && !validateCastGroupRecords(value, entry.data['characters.v1'])) {
        throw new Error('The library backup contains invalid cast groups or character references.');
      }
      if (objectSuffixes.has(suffix) && (!value || typeof value !== 'object' || Array.isArray(value))) {
        throw new Error(`The library backup contains invalid data in "${suffix}".`);
      }
      if (suffix === 'project-cover.v1' && typeof value !== 'string') {
        throw new Error('The library backup contains an invalid project cover.');
      }
    });
    const [project] = normalizeProjects([entry.project]);
    if (!project) throw new Error('The library backup contains invalid project details.');
    return { project, data: entry.data };
  });
}

async function importProjectLibraryBackup(parsed) {
  const entries = validateProjectLibraryBackup(parsed);
  if (projects.length + entries.length > 500) {
    throw new Error('Your project library does not have room for every project in this backup.');
  }

  const existingNames = [...projects];
  const restoredProjects = [];
  const dataWrites = [];
  entries.forEach(({ project: sourceProject, data }) => {
    let id = `project-${createId()}`;
    while (projects.some((project) => project.id === id) || restoredProjects.some((project) => project.id === id)) {
      id = `project-${createId()}`;
    }
    const now = new Date().toISOString();
    const project = {
      ...sourceProject,
      id,
      name: uniqueImportedProjectName(sourceProject.name, existingNames),
      createdAt: sourceProject.createdAt || now,
      updatedAt: sourceProject.updatedAt || now,
      lastOpenedAt: '',
    };
    existingNames.push(project);
    restoredProjects.push(project);
    Object.entries(data).forEach(([suffix, value]) => {
      dataWrites.push([projectStorageKey(id, `${STORAGE_PREFIX}${suffix}`), value]);
    });
  });

  const previousProjects = [...projects];
  const projectListWasCorrupted = isUnscopedStorageCorrupted(PROJECTS_STORAGE_KEY);
  const nextProjects = normalizeProjects([...previousProjects, ...restoredProjects]);
  const writtenKeys = [];
  let projectListUpdated = false;
  try {
    for (const [key, value] of dataWrites) {
      if (!writeUnscopedStorage(key, value)) {
        throw new Error('Could not restore every project in the backup. Check browser storage and try again.');
      }
      writtenKeys.push(key);
    }
    await projectStorage.flush();
    const verified = await Promise.all(dataWrites.map(([key, value]) => projectStorage.verify(key, value)));
    if (!verified.every(Boolean)) throw new Error('Restored project data could not be verified.');
    if (!saveProjectList(nextProjects, { replaceCorrupted: true })) {
      throw new Error('The restored projects could not be added to your library.');
    }
    projectListUpdated = true;
    await projectStorage.flush();
    if (!await projectStorage.verify(PROJECTS_STORAGE_KEY, nextProjects)) {
      throw new Error('The restored project library could not be verified.');
    }
    if (projectListWasCorrupted) clearUnscopedCorruptedStorage(PROJECTS_STORAGE_KEY);
    showToast(`Restored ${restoredProjects.length} project${restoredProjects.length === 1 ? '' : 's'} alongside your existing work.`);
  } catch (error) {
    let projectListRestored = true;
    if (projectListUpdated) {
      if (projectListWasCorrupted) {
        projectListRestored = restoreUnscopedCorruptedStorage(PROJECTS_STORAGE_KEY);
        if (projectListRestored) {
          projects = previousProjects;
          renderProjectLibrary();
        }
      } else {
        projectListRestored = writeUnscopedStorage(PROJECTS_STORAGE_KEY, previousProjects);
      }
      if (projectListRestored && !projectListWasCorrupted) {
        projects = previousProjects;
        renderProjectLibrary();
        await projectStorage.flush();
        projectListRestored = await projectStorage.verify(PROJECTS_STORAGE_KEY, previousProjects);
      }
    }
    const dataRemoved = await removeImportedProjectData('', writtenKeys);
    if (!projectListRestored || !dataRemoved) {
      throw new Error('Import failed and rollback could not be verified. Export any remaining work and check browser storage.');
    }
    throw error;
  }
}

async function rollbackStorageSnapshots(snapshots) {
  let restored = true;
  for (const [key, snapshot] of [...snapshots].reverse()) {
    if (!restoreStorage(key, snapshot)) restored = false;
  }
  await window.FictionTaleStorage.flush();
  const verified = await Promise.all(snapshots.map(([key, snapshot]) => (
    snapshot.corrupted
      ? Promise.resolve(projectStorage.isCorrupted(key))
      : verifyStorage(key, snapshot.exists ? snapshot.value : undefined)
  )));
  return restored && verified.every(Boolean);
}

async function importLibraryBackup(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  try {
    if (!ensureBackupStorageWritable()) throw new Error(storageAvailabilityError);
    const extension = file.name.split('.').pop().toLowerCase();
    if (!['json', 'yaml', 'yml', 'csv'].includes(extension)) throw new Error('Choose a JSON, YAML, or legacy CSV backup.');
    if (file.size > MAX_BACKUP_FILE_BYTES) throw new Error('Choose a backup file that is 100 MB or smaller.');
    const contents = await file.text();
    const parsed = extension === 'csv' ? { characters: parseImportFile(contents, file.name) }
      : extension === 'json' ? JSON.parse(contents.replace(/^\uFEFF/, '')) : parseYaml(contents);
    if (!parsed || typeof parsed !== 'object') throw new Error('The backup must contain a FictionTale library or exported records.');

    if (parsed.format === 'FictionTales-library-backup') {
      await importProjectLibraryBackup(parsed);
      return;
    }
    const supportedFormats = new Set([
      'FictionTales-studio-backup',
      'fable-studio-backup',
      'FictionTales-character-library',
      'FictionTales-story-library',
    ]);
    if (parsed.format && !supportedFormats.has(parsed.format)) {
      throw new Error('This backup format is not supported here. Project files can be imported from the Project Library.');
    }
    if (parsed.format === 'fable-studio-backup') {
      if (parsed.version !== undefined && parsed.version !== 1) throw new Error('This backup version is not supported.');
    } else if (parsed.format && parsed.version !== 1) {
      throw new Error('This backup version is not supported.');
    }

    const hasBundle = ['FictionTales-studio-backup', 'fable-studio-backup'].includes(parsed.format);
    if (hasBundle) {
      const arrayFields = ['characters', 'stories', 'drafts', 'bookSeries', 'places', 'worldEntries', 'recentlyDeleted'];
      arrayFields.forEach((field) => {
        if (parsed[field] !== undefined && !Array.isArray(parsed[field])) {
          throw new Error(`The backup contains invalid "${field}" data.`);
        }
      });
      ['planning', 'writingGoals'].forEach((field) => {
        if (parsed[field] !== undefined && (!parsed[field] || typeof parsed[field] !== 'object' || Array.isArray(parsed[field]))) {
          throw new Error(`The backup contains invalid "${field}" data.`);
        }
      });
      if (parsed.dialogueDrafts !== undefined
        && !Array.isArray(parsed.dialogueDrafts)
        && (!parsed.dialogueDrafts || typeof parsed.dialogueDrafts !== 'object')) {
        throw new Error('The backup contains invalid dialogue drafts.');
      }
      if (parsed.characterDraft !== undefined
        && !Array.isArray(parsed.characterDraft)
        && (!parsed.characterDraft || typeof parsed.characterDraft !== 'object' || Array.isArray(parsed.characterDraft))) {
        throw new Error('The backup contains an invalid character draft.');
      }
      if (parsed.placeDrafts !== undefined
        && !Array.isArray(parsed.placeDrafts)
        && (!parsed.placeDrafts || typeof parsed.placeDrafts !== 'object' || Array.isArray(parsed.placeDrafts))) {
        throw new Error('The backup contains invalid place drafts.');
      }
    }
    const characterRecords = Array.isArray(parsed.characters) ? parsed.characters
      : hasBundle ? [] : parsed.character ? [parsed.character]
        : parsed.profile ? [parsed.profile] : typeof parsed.name === 'string' ? [parsed] : [];
    const importedCharacters = characterRecords.map(normalizeCharacter).filter(Boolean);
    const storyResult = normalizeBackupStories(hasBundle || Array.isArray(parsed.stories) || Array.isArray(parsed.drafts)
      ? parsed : (parsed.story || parsed.title || parsed.text ? parsed : {}));
    const placeRecords = Array.isArray(parsed.places) ? parsed.places
      : !hasBundle && parsed.name && !parsed.title ? [parsed] : [];
    const importedPlaces = placeRecords.map(normalizePlace).filter(Boolean);
    const worldEntryRecords = Array.isArray(parsed.worldEntries) ? parsed.worldEntries
      : !hasBundle && parsed.worldEntry && typeof parsed.worldEntry === 'object' ? [parsed.worldEntry] : [];
    const importedWorldEntries = worldEntryRecords.map(normalizeWorldEntry).filter(Boolean);
    const hasBookSeries = Array.isArray(parsed.bookSeries);
    const importedBookSeries = hasBookSeries ? normalizeBookSeries(parsed.bookSeries) : [];
    const hasPlanning = parsed.planning && typeof parsed.planning === 'object' && !Array.isArray(parsed.planning);
    const importedPlanning = hasPlanning ? window.FictionTalesPlanning.normalize(parsed.planning) : null;
    const hasWritingGoals = parsed.writingGoals && typeof parsed.writingGoals === 'object' && !Array.isArray(parsed.writingGoals);
    const importedWritingGoals = hasWritingGoals ? normalizeWritingGoals(parsed.writingGoals) : null;
    const hasRecentlyDeleted = Array.isArray(parsed.recentlyDeleted);
    const importedRecentlyDeleted = hasRecentlyDeleted ? normalizeRecentlyDeleted(parsed.recentlyDeleted) : [];
    const hasDialogueDrafts = Array.isArray(parsed.dialogueDrafts)
      || parsed.dialogueDrafts && typeof parsed.dialogueDrafts === 'object';
    const importedDialogueDrafts = hasDialogueDrafts ? normalizeDialogueDrafts(parsed.dialogueDrafts) : {};

    if (!hasBundle && !importedCharacters.length && !storyResult.stories.length
      && !Object.keys(storyResult.drafts).length && !Object.keys(importedDialogueDrafts).length
      && !importedPlaces.length && !importedWorldEntries.length && !importedBookSeries.length
      && !hasPlanning && !hasWritingGoals && !importedRecentlyDeleted.length) {
      const legacy = parseImportFile(contents, file.name);
      importedCharacters.push(...legacy.map(normalizeCharacter).filter(Boolean));
    }
    if (!importedCharacters.length && !storyResult.stories.length && !Object.keys(storyResult.drafts).length
      && !Object.keys(importedDialogueDrafts).length && !importedPlaces.length && !importedWorldEntries.length && !hasPlanning
      && !importedBookSeries.length && !hasWritingGoals && !importedRecentlyDeleted.length
      && !parsed.characterDraft && !parsed.placeDraft && !parsed.placeDrafts) {
      throw new Error('No characters, stories, drafts, series, dialogue drafts, places, world entries, planning data, or writing goals were found in that backup.');
    }

    const nextCharacters = mergeById(characters, importedCharacters);
    const nextStories = mergeById(savedStories, storyResult.stories);
    const nextDrafts = { ...storyDrafts, ...storyResult.drafts };
    const nextPlaces = mergeById(places, importedPlaces);
    const nextWorldEntries = mergeById(worldEntries, importedWorldEntries);
    const nextBookSeries = mergeById(bookSeries, importedBookSeries);
    const nextRecentlyDeleted = mergeById(recentlyDeleted, importedRecentlyDeleted);
    const nextDialogueDrafts = { ...dialogueDrafts, ...importedDialogueDrafts };
    const nextWritingGoals = importedWritingGoals ? {
      target: importedWritingGoals.target,
      days: { ...writingGoals.days },
    } : writingGoals;
    if (importedWritingGoals) {
      Object.entries(importedWritingGoals.days).forEach(([date, words]) => {
        nextWritingGoals.days[date] = Math.max(nextWritingGoals.days[date] || 0, words);
      });
    }
    const storageUpdates = [
      [STORAGE_KEY, nextCharacters],
      [STORIES_STORAGE_KEY, nextStories],
      [STORY_DRAFTS_KEY, nextDrafts],
      [PLACES_STORAGE_KEY, nextPlaces],
      [WORLD_ENTRIES_STORAGE_KEY, nextWorldEntries],
    ];
    if (hasDialogueDrafts) storageUpdates.push([DIALOGUE_DRAFTS_KEY, nextDialogueDrafts]);
    if (hasBookSeries) storageUpdates.push([SERIES_STORAGE_KEY, nextBookSeries]);
    if (hasRecentlyDeleted) storageUpdates.push([RECENTLY_DELETED_KEY, nextRecentlyDeleted]);
    if (hasWritingGoals) storageUpdates.push([WRITING_GOALS_KEY, nextWritingGoals]);
    if (hasPlanning) storageUpdates.push(['FictionTales.planning.v1', importedPlanning]);
    const rawCharacterDraft = Array.isArray(parsed.characterDraft) ? parsed.characterDraft[0] : parsed.characterDraft;
    if (rawCharacterDraft && typeof rawCharacterDraft === 'object') {
      storageUpdates.push([DRAFT_KEY, rawCharacterDraft]);
    }
    const rawPlaceDrafts = Array.isArray(parsed.placeDrafts) ? parsed.placeDrafts
      : parsed.placeDrafts && typeof parsed.placeDrafts === 'object' ? Object.values(parsed.placeDrafts) : [];
    if (parsed.placeDraft && typeof parsed.placeDraft === 'object') rawPlaceDrafts.push(parsed.placeDraft);
    const nextPlaceDrafts = { ...placeDrafts };
    rawPlaceDrafts.forEach((draft) => {
      if (!draft || typeof draft !== 'object') return;
      const normalized = normalizePlace({ ...draft, name: draft.name || 'Untitled place' });
      if (normalized) nextPlaceDrafts[normalized.id] = { ...normalized, name: typeof draft.name === 'string' ? draft.name : '' };
    });
    if (rawPlaceDrafts.length) {
      storageUpdates.push([PLACE_DRAFT_KEY, nextPlaceDrafts]);
    }
    if (hasBundle) {
      const collections = [
        ['characters', characterRecords, importedCharacters],
        ['stories', Array.isArray(parsed.stories) ? parsed.stories : [], storyResult.stories.concat(Object.values(storyResult.drafts))],
        ['places', placeRecords, importedPlaces],
        ['world entries', worldEntryRecords, importedWorldEntries],
        ['book series', Array.isArray(parsed.bookSeries) ? parsed.bookSeries : [], importedBookSeries],
        ['recently deleted items', Array.isArray(parsed.recentlyDeleted) ? parsed.recentlyDeleted : [], importedRecentlyDeleted],
      ];
      collections.forEach(([label, source, normalized]) => {
        if (source.length !== normalized.length) {
          throw new Error(`The backup contains invalid ${label}; no data was imported.`);
        }
      });
    }
    const countConflicts = (existing, incoming) => incoming.filter((record) => record?.id
      && existing.some((item) => item.id === record.id)).length;
    let conflictCount = countConflicts(characters, importedCharacters)
      + countConflicts(savedStories, storyResult.stories)
      + countConflicts(places, importedPlaces)
      + countConflicts(worldEntries, importedWorldEntries)
      + countConflicts(bookSeries, importedBookSeries)
      + countConflicts(recentlyDeleted, importedRecentlyDeleted)
      + Object.keys(storyResult.drafts).filter((id) => storyDrafts[id]).length
      + Object.keys(importedDialogueDrafts).filter((id) => dialogueDrafts[id]).length
      + rawPlaceDrafts.filter((draft) => draft?.id && placeDrafts[draft.id]).length;
    if (rawCharacterDraft && readStorage(DRAFT_KEY, null)) conflictCount += 1;
    if (hasPlanning && JSON.stringify(importedPlanning) !== JSON.stringify(readStorage('FictionTales.planning.v1', {}))) {
      conflictCount += 1;
    }
    if (hasWritingGoals && importedWritingGoals.target !== writingGoals.target) conflictCount += 1;
    if (conflictCount && !window.confirm(
      `Replace matching data with this backup?\n\nThis import found ${conflictCount} existing data conflict${conflictCount === 1 ? '' : 's'}. Matching records and included sections will be replaced; other current data will remain. Cancel leaves all current data unchanged.`,
    )) return;

    const previous = storageUpdates.map(([key]) => [key, snapshotStorage(key)]);
    for (let index = 0; index < storageUpdates.length; index += 1) {
      const [key, value] = storageUpdates[index];
      if (writeStorage(key, value, { replaceCorrupted: true })) continue;
      const restored = await rollbackStorageSnapshots(previous.slice(0, index));
      throw new Error(restored
        ? 'Could not import the full backup. Your previous data was restored; browser storage may be full.'
        : 'Import failed and rollback could not be verified. Export any remaining data and check browser storage before continuing.');
    }

    await window.FictionTaleStorage.flush();
    const verified = await Promise.all(storageUpdates.map(([key, value]) => verifyStorage(key, value)));
    if (!verified.every(Boolean)) {
      const restored = await rollbackStorageSnapshots(previous);
      throw new Error(restored
        ? 'Backup verification failed. Your previous data was restored; try importing the backup again.'
        : 'Backup verification and rollback both failed. Export any remaining data and check browser storage before continuing.');
    }
    storageUpdates.forEach(([key]) => projectStorage.clearCorrupted(key));

    characters = nextCharacters;
    savedStories.splice(0, savedStories.length, ...nextStories);
    Object.keys(storyDrafts).forEach((id) => delete storyDrafts[id]);
    Object.assign(storyDrafts, nextDrafts);
    if (hasDialogueDrafts) {
      Object.keys(dialogueDrafts).forEach((id) => delete dialogueDrafts[id]);
      Object.assign(dialogueDrafts, nextDialogueDrafts);
    }
    if (hasWritingGoals) {
      writingGoals.target = nextWritingGoals.target;
      Object.keys(writingGoals.days).forEach((date) => delete writingGoals.days[date]);
      Object.assign(writingGoals.days, nextWritingGoals.days);
      renderWritingGoal();
    }
    places.splice(0, places.length, ...nextPlaces);
    worldEntries.splice(0, worldEntries.length, ...nextWorldEntries);
    if (hasBookSeries) bookSeries = nextBookSeries;
    if (hasRecentlyDeleted) recentlyDeleted = nextRecentlyDeleted;
    if (hasBundle && rawPlaceDrafts.length) {
      Object.keys(placeDrafts).forEach((id) => delete placeDrafts[id]);
      Object.assign(placeDrafts, nextPlaceDrafts);
    }
    renderCharacters();
    renderStories();
    renderSeriesLibrary();
    renderDialogueDraftList();
    renderDialogueStories(document.querySelector('#dialogue-story').value);
    renderPlaces();
    renderWorldEntries();
    renderRecentlyDeleted();
    window.FictionTalesPlanning?.reloadFromStorage();
    persistCharacterLibrary();
    showToast(`Backup imported and verified: ${importedCharacters.length} characters, ${storyResult.stories.length} stories, ${Object.keys(storyResult.drafts).length} drafts, ${importedBookSeries.length} series, ${Object.keys(importedDialogueDrafts).length} dialogue drafts, ${importedPlaces.length} places, ${importedWorldEntries.length} world entries, ${importedRecentlyDeleted.length} recently deleted items, ${hasPlanning ? 'planning data' : 'no planning data'}, and ${hasWritingGoals ? 'writing goals' : 'no writing goals'}.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Import failed. Check that the backup is valid JSON or YAML.');
  } finally {
    input.value = '';
  }
}

document.querySelector('#export-character').addEventListener('click', () => {
  const profile = currentProfile();
  if (!profile.name) {
    showToast('Add a character name before exporting.');
    document.querySelector('#name').focus();
    return;
  }
  exportProfiles([profile], document.querySelector('#character-export-format').value);
});
document.querySelector('#settings-export').addEventListener('click', exportLibraryBackup);
document.querySelector('#settings-first-backup').addEventListener('click', exportLibraryBackup);
document.querySelector('#settings-import').addEventListener('click', () => document.querySelector('#settings-import-file').click());
document.querySelector('#settings-import-file').addEventListener('change', importLibraryBackup);
document.querySelector('#profile-print').addEventListener('click', () => window.print());
document.querySelector('#profile-export-image').addEventListener('click', () => {
  const profile = activeProfile;
  if (!profile) {
    showToast('Open a character profile first.');
    return;
  }
  if (!profile.name) {
    showToast('Add a character name before exporting a character sheet.');
    return;
  }
  exportCharacterSheetImage(profile);
});
document.querySelector('#story-export-stories').addEventListener('click', exportStories);
document.querySelector('#story-print').addEventListener('click', exportStoryPdf);
document.querySelector('#story-export-docx').addEventListener('click', () => exportStoryDocument('docx'));
document.querySelector('#story-export-epub').addEventListener('click', () => exportStoryDocument('epub'));
window.addEventListener('afterprint', cleanupStoryPrintAssets);
window.addEventListener('beforeprint', () => {
  if (!characterDialog.open || printSectionState) return;
  renderProfileGallery();
  const sections = [...document.querySelectorAll('.profile-section')];
  printSectionState = sections.map((section) => section.open);
  sections.forEach((section) => { section.open = true; });
});
window.addEventListener('afterprint', () => {
  if (!printSectionState) return;
  document.querySelectorAll('.profile-section').forEach((section, index) => {
    section.open = printSectionState[index] ?? false;
  });
  printSectionState = null;
});

function recentlyDeletedItemLabel(entry) {
  const kind = entry.kind === 'world-entry' ? 'World entry'
    : entry.kind === 'story' && entry.related.draft && !entry.related.saved ? 'Story draft'
      : entry.kind === 'book-series' ? 'Book series'
        : entry.kind === 'dialogue-draft' ? 'Dialogue draft'
      : entry.kind[0].toUpperCase() + entry.kind.slice(1);
  const label = entry.record.name || entry.record.title || 'Untitled';
  return `${kind} · ${label}`;
}

function renderRecentlyDeleted() {
  const list = document.querySelector('#recently-deleted-list');
  if (!list) return;
  list.replaceChildren();
  recentlyDeleted.forEach((entry) => {
    const item = document.createElement('article');
    item.className = 'recently-deleted-item';
    const info = document.createElement('div');
    info.className = 'recently-deleted-item-info';
    const title = document.createElement('strong');
    title.textContent = recentlyDeletedItemLabel(entry);
    const deletedAt = document.createElement('span');
    const timestamp = Date.parse(entry.deletedAt);
    deletedAt.textContent = Number.isFinite(timestamp) ? `Deleted ${new Date(timestamp).toLocaleString()}` : 'Recently deleted';
    info.append(title, deletedAt);
    const actions = document.createElement('div');
    actions.className = 'recently-deleted-item-actions';
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'button button-quiet';
    restore.dataset.restoreDeleted = entry.id;
    restore.textContent = 'Restore';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-danger';
    remove.dataset.permanentlyDelete = entry.id;
    remove.textContent = 'Delete forever';
    actions.append(restore, remove);
    item.append(info, actions);
    list.append(item);
  });
  document.querySelector('#recently-deleted-empty').classList.toggle('hidden', recentlyDeleted.length > 0);
}

function mergeRestoredLinks(items, snapshots, property) {
  const savedById = new Map((snapshots || []).map((snapshot) => [snapshot.id, snapshot[property] || []]));
  return items.map((item) => {
    const saved = savedById.get(item.id);
    if (!saved) return item;
    const current = item[property] || [];
    const restored = [...current, ...saved.filter((id) => !current.includes(id))];
    return { ...item, [property]: restored };
  });
}

function addLinksToDeletedSeries(trash, snapshots, property) {
  const savedById = new Map((snapshots || []).map((snapshot) => [snapshot.id, snapshot[property] || []]));
  return trash.map((entry) => {
    if (entry.kind !== 'book-series' || !savedById.has(entry.record.id)) return entry;
    const current = entry.record[property] || [];
    const links = [...current, ...savedById.get(entry.record.id).filter((id) => !current.includes(id))];
    return links.length === current.length ? entry : {
      ...entry,
      record: { ...entry.record, [property]: links },
    };
  });
}

function removeLinkFromDeletedSeries(trash, id, property) {
  return trash.map((entry) => {
    if (entry.kind !== 'book-series' || !(entry.record[property] || []).includes(id)) return entry;
    return {
      ...entry,
      record: { ...entry.record, [property]: entry.record[property].filter((linkId) => linkId !== id) },
    };
  });
}

function mergeSeriesLinks(items, seriesId, snapshots) {
  const savedById = new Map((snapshots || []).map((snapshot) => [snapshot.id, snapshot]));
  return items.map((item) => {
    const saved = savedById.get(item.id);
    if (!saved || item.seriesId) return item;
    return {
      ...item,
      seriesId,
      ...(saved.seriesOrder === undefined ? {} : { seriesOrder: saved.seriesOrder }),
    };
  });
}

function addSeriesLinksToDeletedStories(trash, seriesId, snapshots) {
  const savedById = new Map((snapshots || []).map((snapshot) => [snapshot.id, snapshot]));
  return trash.map((entry) => {
    let changed = false;
    const restoreStoryLink = (story) => {
      const saved = story && savedById.get(story.id);
      if (!saved || story.seriesId) return story;
      changed = true;
      return {
        ...story,
        seriesId,
        ...(saved.seriesOrder === undefined ? {} : { seriesOrder: saved.seriesOrder }),
      };
    };
    if (entry.kind === 'story') {
      const record = restoreStoryLink(entry.record);
      const related = {
        ...entry.related,
        saved: restoreStoryLink(entry.related.saved),
        draft: restoreStoryLink(entry.related.draft),
      };
      return changed ? { ...entry, record, related } : entry;
    }
    if (entry.kind === 'character' || entry.kind === 'place') {
      const related = {
        ...entry.related,
        stories: (entry.related.stories || []).map(restoreStoryLink),
        storyDrafts: (entry.related.storyDrafts || []).map(restoreStoryLink),
      };
      return changed ? { ...entry, related } : entry;
    }
    return entry;
  });
}

function removeSeriesLinksFromDeletedStories(trash, seriesId) {
  return trash.map((entry) => {
    let changed = false;
    const removeStoryLink = (story) => {
      if (!story || story.seriesId !== seriesId) return story;
      changed = true;
      return { ...story, seriesId: '' };
    };
    if (entry.kind === 'story') {
      const record = removeStoryLink(entry.record);
      const related = {
        ...entry.related,
        saved: removeStoryLink(entry.related.saved),
        draft: removeStoryLink(entry.related.draft),
      };
      return changed ? { ...entry, record, related } : entry;
    }
    if (entry.kind === 'character' || entry.kind === 'place') {
      const related = {
        ...entry.related,
        stories: (entry.related.stories || []).map(removeStoryLink),
        storyDrafts: (entry.related.storyDrafts || []).map(removeStoryLink),
      };
      return changed ? { ...entry, related } : entry;
    }
    return entry;
  });
}

function storyLinksFromRecentlyDeleted(storyId) {
  const characterIds = recentlyDeleted.flatMap((entry) => entry.kind === 'character'
    ? [...(entry.related.stories || []), ...(entry.related.storyDrafts || [])]
      .filter((snapshot) => snapshot.id === storyId).flatMap((snapshot) => snapshot.characterIds || [])
    : []);
  const placeSnapshots = recentlyDeleted.filter((entry) => entry.kind === 'place');
  const placeIds = placeSnapshots.flatMap((entry) => [...(entry.related.stories || []), ...(entry.related.storyDrafts || [])]
    .filter((snapshot) => snapshot.id === storyId).flatMap((snapshot) => snapshot.placeIds || []));
  const chapterPlaces = placeSnapshots.flatMap((entry) => (entry.related.chapterPlaces || [])
    .filter((snapshot) => snapshot.id === storyId).flatMap((snapshot) => snapshot.chapterPlaces || []));
  return { characterIds, placeIds, chapterPlaces };
}

function addLinksToDeletedStories(trash, snapshots, property) {
  const savedById = new Map((snapshots || []).map((snapshot) => [snapshot.id, snapshot[property] || []]));
  return trash.map((entry) => {
    if (entry.kind !== 'story') return entry;
    const related = { ...entry.related };
    const restoreField = (story) => {
      if (!story || !savedById.has(story.id)) return story;
      return mergeRestoredLinks([story], [{ id: story.id, [property]: savedById.get(story.id) }], property)[0];
    };
    related.saved = restoreField(related.saved);
    related.draft = restoreField(related.draft);
    const record = restoreField(entry.record);
    return { ...entry, record, related };
  });
}

function addLinksToDeletedPlaces(trash, snapshots, property) {
  const savedById = new Map((snapshots || []).map((snapshot) => [snapshot.id, snapshot[property] || []]));
  return trash.map((entry) => {
    if (entry.kind !== 'place' || !savedById.has(entry.record.id)) return entry;
    const record = mergeRestoredLinks([entry.record], [{
      id: entry.record.id,
      [property]: savedById.get(entry.record.id),
    }], property)[0];
    return { ...entry, record };
  });
}

function placeLinksFromRecentlyDeleted(placeId) {
  return recentlyDeleted.filter((entry) => entry.kind === 'character')
    .flatMap((entry) => (entry.related.places || []).filter((snapshot) => snapshot.id === placeId)
      .flatMap((snapshot) => snapshot.characterIds || []));
}

function addChapterPlacesToDeletedStories(trash, snapshots) {
  const savedById = new Map((snapshots || []).map((snapshot) => [snapshot.id, snapshot.chapterPlaces || []]));
  return trash.map((entry) => {
    if (entry.kind !== 'story') return entry;
    const related = { ...entry.related };
    const restoreField = (story) => {
      if (!story || !savedById.has(story.id)) return story;
      return { ...story, chapterPlaces: mergeStoryChapterPlaces(story.chapterPlaces, savedById.get(story.id)) };
    };
    related.saved = restoreField(related.saved);
    related.draft = restoreField(related.draft);
    return { ...entry, record: restoreField(entry.record), related };
  });
}

function restoreRecentlyDeleted(id) {
  const entry = recentlyDeleted.find((item) => item.id === id);
  if (!entry) {
    showToast('This deleted item is no longer available.');
    renderRecentlyDeleted();
    return;
  }
  const { record, related } = entry;
  let nextTrash = recentlyDeleted.filter((item) => item.id !== id);
  let updates = [];
  const restoredLabel = recentlyDeletedItemLabel(entry);
  if (entry.kind === 'character') {
    if (characters.some((item) => item.id === record.id)) {
      showToast('A character with this ID already exists. Delete or rename that character before restoring.');
      return;
    }
    const nextCharacters = [record, ...characters.map((item) => ({ ...item }))];
    (related.characterBonds || []).forEach(({ id: characterId, bonds }) => {
      const character = nextCharacters.find((item) => item.id === characterId);
      if (!character) return;
      const currentBonds = parseBonds(character.bonds);
      const restoredBonds = bonds.filter((bond) => !currentBonds.some((item) => item.id === bond.id));
      character.bonds = serializeBonds([...currentBonds, ...restoredBonds]);
    });
    const nextStories = mergeRestoredLinks(savedStories, related.stories, 'characterIds');
    const nextDrafts = { ...storyDrafts };
    Object.assign(nextDrafts, Object.fromEntries(Object.entries(nextDrafts).map(([draftId, draft]) => [
      draftId, mergeRestoredLinks([draft], related.storyDrafts, 'characterIds')[0],
    ])));
    const nextPlaces = mergeRestoredLinks(places, related.places, 'characterIds');
    const nextSeries = mergeRestoredLinks(bookSeries, related.bookSeries, 'characterIds');
    const restoredCastGroupIds = Array.isArray(related.castGroupIds) ? related.castGroupIds : [];
    const nextCastGroups = castGroups.map((group) => restoredCastGroupIds.includes(group.id)
      ? { ...group, characterIds: [...group.characterIds.filter((characterId) => characterId !== record.id), record.id] }
      : group);
    nextTrash = addLinksToDeletedStories(nextTrash, [
      ...(related.stories || []),
      ...(related.storyDrafts || []),
    ], 'characterIds');
    nextTrash = addLinksToDeletedPlaces(nextTrash, related.places, 'characterIds');
    nextTrash = addLinksToDeletedSeries(nextTrash, related.bookSeries, 'characterIds');
    updates = [
      [STORAGE_KEY, nextCharacters],
      [STORIES_STORAGE_KEY, nextStories],
      [STORY_DRAFTS_KEY, nextDrafts],
      [PLACES_STORAGE_KEY, nextPlaces],
      [SERIES_STORAGE_KEY, nextSeries],
      [RECENTLY_DELETED_KEY, nextTrash],
    ];
    if (nextCastGroups.some((group, index) => group !== castGroups[index])) updates.push([CAST_GROUPS_KEY, nextCastGroups]);
    if (related.versions) updates.push([CHARACTER_VERSIONS_KEY, { ...characterVersions, [record.id]: related.versions }]);
    if (!commitStorageUpdates(updates)) {
      showToast('Could not restore this character. Your browser storage may be unavailable.');
      return;
    }
    characters = nextCharacters;
    savedStories.splice(0, savedStories.length, ...nextStories);
    Object.keys(storyDrafts).forEach((draftId) => delete storyDrafts[draftId]);
    Object.assign(storyDrafts, nextDrafts);
    places.splice(0, places.length, ...nextPlaces);
    bookSeries = nextSeries;
    castGroups = nextCastGroups;
    if (related.versions) characterVersions[record.id] = related.versions;
    renderCharacters();
    renderStories();
    const dialogueDraft = currentDialogueDraft();
    renderDialogueCharacters(dialogueDraft.participantIds);
    renderDialogueStories(dialogueDraft.storyId);
    renderDialogueDraftList();
    updateDialogueSaveButton();
    renderPlaces();
    updatePreview();
  } else if (entry.kind === 'story') {
    if (savedStories.some((item) => item.id === record.id) || storyDrafts[record.id]) {
      showToast('A story with this ID already exists. Delete or rename that story before restoring.');
      return;
    }
    const savedStory = related.saved || (record.isDraft ? null : record);
    const storyDraft = related.draft || (record.isDraft ? record : null);
    const restoredLinks = storyLinksFromRecentlyDeleted(record.id);
    const restoreStoryLinks = (story) => {
      if (!story) return story;
      const withCharacters = mergeRestoredLinks([story], [{ id: story.id, characterIds: restoredLinks.characterIds }], 'characterIds')[0];
      const withPlaces = mergeRestoredLinks([withCharacters], [{ id: story.id, placeIds: restoredLinks.placeIds }], 'placeIds')[0];
      return { ...withPlaces, chapterPlaces: mergeStoryChapterPlaces(withPlaces.chapterPlaces, restoredLinks.chapterPlaces) };
    };
    const restoredSavedStory = restoreStoryLinks(savedStory);
    const restoredStoryDraft = restoreStoryLinks(storyDraft);
    const nextStories = restoredSavedStory ? [restoredSavedStory, ...savedStories] : [...savedStories];
    const nextDrafts = restoredStoryDraft ? { ...storyDrafts, [record.id]: restoredStoryDraft } : { ...storyDrafts };
    updates = [
      [STORIES_STORAGE_KEY, nextStories],
      [STORY_DRAFTS_KEY, nextDrafts],
      [RECENTLY_DELETED_KEY, nextTrash],
    ];
    if (related.versions) updates.push([STORY_VERSIONS_KEY, { ...storyVersions, [record.id]: related.versions }]);
    if (!commitStorageUpdates(updates)) {
      showToast('Could not restore this story. Your browser storage may be unavailable.');
      return;
    }
    savedStories.splice(0, savedStories.length, ...nextStories);
    Object.keys(storyDrafts).forEach((draftId) => delete storyDrafts[draftId]);
    Object.assign(storyDrafts, nextDrafts);
    if (related.versions) storyVersions[record.id] = related.versions;
    renderStories();
    renderPlaces();
  } else if (entry.kind === 'place') {
    if (places.some((item) => item.id === record.id)) {
      showToast('A place with this ID already exists. Delete or rename that place before restoring.');
      return;
    }
    const restoredPlace = {
      ...record,
      characterIds: [...new Set([...(record.characterIds || []), ...placeLinksFromRecentlyDeleted(record.id)])],
    };
    const nextPlaces = [restoredPlace, ...places];
    const nextStories = (related.stories || []).reduce((items, snapshot) => mergeRestoredLinks(items, [snapshot], 'placeIds'),
      savedStories.map((item) => ({ ...item, chapterPlaces: [...(item.chapterPlaces || [])] })));
    const nextDrafts = Object.fromEntries(Object.entries(storyDrafts)
      .map(([draftId, draft]) => [draftId, { ...draft, chapterPlaces: [...(draft.chapterPlaces || [])] }]));
    const nextSeries = mergeRestoredLinks(bookSeries, related.bookSeries, 'placeIds');
    (related.storyDrafts || []).forEach((snapshot) => {
      if (nextDrafts[snapshot.id]) nextDrafts[snapshot.id] = mergeRestoredLinks([nextDrafts[snapshot.id]], [snapshot], 'placeIds')[0];
    });
    (related.chapterPlaces || []).forEach((snapshot) => {
      const story = nextStories.find((item) => item.id === snapshot.id);
      if (story) story.chapterPlaces = mergeStoryChapterPlaces(story.chapterPlaces, snapshot.chapterPlaces);
      const draft = nextDrafts[snapshot.id];
      if (draft) draft.chapterPlaces = mergeStoryChapterPlaces(draft.chapterPlaces, snapshot.chapterPlaces);
    });
    const nextPlaceDrafts = { ...placeDrafts };
    if (related.placeDraft) nextPlaceDrafts[record.id] = related.placeDraft;
    nextTrash = addLinksToDeletedStories(nextTrash, [
      ...(related.stories || []),
      ...(related.storyDrafts || []),
    ], 'placeIds');
    nextTrash = addChapterPlacesToDeletedStories(nextTrash, related.chapterPlaces);
    nextTrash = addLinksToDeletedSeries(nextTrash, related.bookSeries, 'placeIds');
    updates = [
      [PLACES_STORAGE_KEY, nextPlaces],
      [STORIES_STORAGE_KEY, nextStories],
      [STORY_DRAFTS_KEY, nextDrafts],
      [PLACE_DRAFT_KEY, nextPlaceDrafts],
      [SERIES_STORAGE_KEY, nextSeries],
      [RECENTLY_DELETED_KEY, nextTrash],
    ];
    if (!commitStorageUpdates(updates)) {
      showToast('Could not restore this place. Your browser storage may be unavailable.');
      return;
    }
    places.splice(0, places.length, ...nextPlaces);
    savedStories.splice(0, savedStories.length, ...nextStories);
    Object.keys(storyDrafts).forEach((draftId) => delete storyDrafts[draftId]);
    Object.assign(storyDrafts, nextDrafts);
    Object.keys(placeDrafts).forEach((draftId) => delete placeDrafts[draftId]);
    Object.assign(placeDrafts, nextPlaceDrafts);
    bookSeries = nextSeries;
    renderStories();
    renderPlaces();
  } else if (entry.kind === 'book-series') {
    if (bookSeries.some((item) => item.id === record.id)) {
      showToast('A series with this ID already exists. Delete or rename that series before restoring.');
      return;
    }
    if (bookSeries.some((item) => item.name.toLowerCase() === record.name.toLowerCase())) {
      showToast('A series with this name already exists. Rename it before restoring this series.');
      return;
    }
    const nextSeries = [record, ...bookSeries];
    const storyLinks = related.storyLinks || [];
    const nextStories = mergeSeriesLinks(savedStories, record.id, storyLinks);
    const nextDrafts = Object.fromEntries(Object.entries(storyDrafts)
      .map(([draftId, draft]) => [draftId, mergeSeriesLinks([draft], record.id, storyLinks)[0]]));
    nextTrash = addSeriesLinksToDeletedStories(nextTrash, record.id, storyLinks);
    updates = [
      [SERIES_STORAGE_KEY, nextSeries],
      [STORIES_STORAGE_KEY, nextStories],
      [STORY_DRAFTS_KEY, nextDrafts],
      [RECENTLY_DELETED_KEY, nextTrash],
    ];
    if (!commitStorageUpdates(updates)) {
      showToast('Could not restore this book series. Your browser storage may be unavailable.');
      return;
    }
    bookSeries = nextSeries;
    savedStories.splice(0, savedStories.length, ...nextStories);
    Object.keys(storyDrafts).forEach((draftId) => delete storyDrafts[draftId]);
    Object.assign(storyDrafts, nextDrafts);
    renderStories();
  } else if (entry.kind === 'dialogue-draft') {
    if (dialogueDrafts[record.id]) {
      showToast('A dialogue draft with this ID already exists. Rename or delete that draft before restoring.');
      return;
    }
    const nextDialogueDrafts = { ...dialogueDrafts, [record.id]: record };
    updates = [
      [DIALOGUE_DRAFTS_KEY, nextDialogueDrafts],
      [RECENTLY_DELETED_KEY, nextTrash],
    ];
    if (!commitStorageUpdates(updates)) {
      showToast('Could not restore this dialogue draft. Your browser storage may be unavailable.');
      return;
    }
    Object.keys(dialogueDrafts).forEach((draftId) => delete dialogueDrafts[draftId]);
    Object.assign(dialogueDrafts, nextDialogueDrafts);
  } else {
    if (worldEntries.some((item) => item.id === record.id)) {
      showToast('A world entry with this ID already exists. Delete or rename that entry before restoring.');
      return;
    }
    const nextEntries = [record, ...worldEntries];
    updates = [[WORLD_ENTRIES_STORAGE_KEY, nextEntries], [RECENTLY_DELETED_KEY, nextTrash]];
    if (!commitStorageUpdates(updates)) {
      showToast('Could not restore this world entry. Your browser storage may be unavailable.');
      return;
    }
    worldEntries.splice(0, worldEntries.length, ...nextEntries);
    renderWorldEntries();
  }
  recentlyDeleted = nextTrash;
  renderRecentlyDeleted();
  persistCharacterLibrary();
  scheduleFolderBackup();
  syncRestoreRelatedEntities();
  showToast(`${restoredLabel} restored.`);
}

function mergeStoryChapterPlaces(current = [], restored = []) {
  const next = [...current];
  restored.forEach((entry) => {
    if (!next.some((item) => item.chapter === entry.chapter && item.placeId === entry.placeId)) next.push(entry);
  });
  return next;
}

function syncRestoreRelatedEntities() {
  renderStories();
  renderPlaces();
  renderWorldEntries();
  renderCharacters();
  renderSeriesLibrary();
  renderDialogueDraftList();
}

function permanentlyDeleteRecentlyDeleted(id) {
  const entry = recentlyDeleted.find((item) => item.id === id);
  if (!entry) {
    showToast('This deleted item is no longer available.');
    renderRecentlyDeleted();
    return;
  }
  pendingDeleteId = id;
  pendingDeleteKind = 'permanent-delete';
  pendingDeleteFocus = document.activeElement;
  document.querySelector('#delete-dialog-title').textContent = 'Permanently delete this item?';
  document.querySelector('#delete-dialog-message').textContent =
    `Permanently delete ${recentlyDeletedItemLabel(entry)}? This removes it from Recently Deleted and cannot be undone.`;
  document.querySelector('#cancel-delete').textContent = 'Keep in Recently Deleted';
  document.querySelector('#confirm-delete').textContent = 'Delete forever';
  deleteDialog.showModal();
  syncModalScrollLock();
  document.querySelector('#cancel-delete').focus();
}

function requestDeleteItem(id, kind, item, returnFocus = document.activeElement) {
  if (kind === 'dialogue-draft' && document.querySelector('#dialogue-draft-id').value === id) {
    window.clearTimeout(dialogueDraftTimer);
    dialogueDraftTimer = 0;
    if (!flushDialogueDraft()) return;
    item = dialogueDrafts[id] || item;
  }
  pendingDeleteId = id;
  pendingDeleteKind = kind;
  pendingDeleteFocus = returnFocus;
  const isDraft = kind === 'story' && item.isDraft;
  const hasSavedVersion = kind === 'story' && savedStories.some((story) => story.id === id);
  const itemType = kind === 'character' ? 'character'
    : kind === 'place' ? 'place'
      : kind === 'world-entry' ? 'world entry'
        : kind === 'book-series' ? 'book series'
          : kind === 'dialogue-draft' ? 'dialogue draft'
            : isDraft && !hasSavedVersion ? 'story draft' : 'story';
  const itemName = item.name || item.title || 'Untitled';
  const detail = kind === 'book-series'
    ? 'Its books will stay in Stories. You can restore the series later from Settings → Recently Deleted.'
    : isDraft && hasSavedVersion
      ? 'The saved story, its unsaved draft, and its version history will be kept for restoration.'
      : `You can restore this ${itemType} later from Settings → Recently Deleted.`;
  document.querySelector('#delete-dialog-title').textContent = 'Move to Recently Deleted?';
  document.querySelector('#delete-dialog-message').textContent = `${itemName} will be moved to Recently Deleted. ${detail}`;
  document.querySelector('#cancel-delete').textContent = 'Cancel';
  document.querySelector('#confirm-delete').textContent = 'Move to Recently Deleted';
  deleteDialog.showModal();
  syncModalScrollLock();
  document.querySelector('#cancel-delete').focus();
}

let pendingDeleteFocus = null;

document.querySelector('#delete-character').addEventListener('click', () => {
  const profile = characters.find((character) => character.id === activeId);
  if (!profile) return;
  requestDeleteItem(profile.id, 'character', profile, document.querySelector('#delete-character'));
});
document.querySelector('#cancel-delete').addEventListener('click', () => {
  pendingDeleteId = '';
  pendingDeleteKind = '';
  deleteDialog.close();
});
deleteDialog.addEventListener('click', (event) => {
  if (event.target === deleteDialog) {
    pendingDeleteId = '';
    pendingDeleteKind = '';
    deleteDialog.close();
  }
});
deleteDialog.addEventListener('close', () => {
  pendingDeleteId = '';
  pendingDeleteKind = '';
  if (pendingDeleteFocus instanceof HTMLElement && pendingDeleteFocus.isConnected) pendingDeleteFocus.focus();
  pendingDeleteFocus = null;
});
document.querySelector('#confirm-delete').addEventListener('click', () => {
  const characterId = pendingDeleteId;
  const kind = pendingDeleteKind;
  if (!characterId || !kind) return;
  if (kind === 'discard-character') {
    pendingDeleteFocus = null;
    deleteDialog.close();
    resetForm();
    return;
  }
  if (kind === 'discard-place') {
    pendingDeleteFocus = null;
    placeHasChanges = false;
    window.clearTimeout(placeDraftTimer);
    placeDraftPending = false;
    if (placeDrafts[activePlaceId]) {
      const nextPlaceDrafts = { ...placeDrafts };
      delete nextPlaceDrafts[activePlaceId];
      if (!writeStorage(PLACE_DRAFT_KEY, nextPlaceDrafts)) {
        showToast('Could not discard this place draft. Your browser storage may be unavailable.');
        return;
      }
      delete placeDrafts[activePlaceId];
      scheduleFolderBackup();
    }
    deleteDialog.close();
    closePlaceNow();
    return;
  }
  if (kind === 'discard-world-entry') {
    pendingDeleteFocus = null;
    worldEntryHasChanges = false;
    deleteDialog.close();
    closeWorldEntryEditor();
    return;
  }
  if (kind === 'permanent-delete') {
    const deletedEntry = recentlyDeleted.find((item) => item.id === characterId);
    if (!deletedEntry) return;
    let nextTrash = recentlyDeleted.filter((entry) => entry.id !== characterId);
    const updates = [[RECENTLY_DELETED_KEY, nextTrash]];
    let nextVersions = null;
    let nextStories = null;
    let nextDrafts = null;
    if (deletedEntry.kind === 'character') {
      nextVersions = { ...characterVersions };
      delete nextVersions[deletedEntry.record.id];
      updates.push([CHARACTER_VERSIONS_KEY, nextVersions]);
    } else if (deletedEntry.kind === 'story') {
      nextVersions = { ...storyVersions };
      delete nextVersions[deletedEntry.record.id];
      updates.push([STORY_VERSIONS_KEY, nextVersions]);
    } else if (deletedEntry.kind === 'book-series') {
      const seriesId = deletedEntry.record.id;
      nextStories = savedStories.map((story) => story.seriesId === seriesId ? { ...story, seriesId: '' } : story);
      nextDrafts = Object.fromEntries(Object.entries(storyDrafts).map(([id, draft]) => [
        id, draft.seriesId === seriesId ? { ...draft, seriesId: '' } : draft,
      ]));
      nextTrash = removeSeriesLinksFromDeletedStories(nextTrash, seriesId);
      updates[0] = [RECENTLY_DELETED_KEY, nextTrash];
      if (nextStories.some((story, index) => story !== savedStories[index])) updates.push([STORIES_STORAGE_KEY, nextStories]);
      if (Object.entries(nextDrafts).some(([id, draft]) => draft !== storyDrafts[id])) updates.push([STORY_DRAFTS_KEY, nextDrafts]);
    }
    if (!commitStorageUpdates(updates)) {
      showToast('Could not permanently delete this item. Your browser storage may be unavailable.');
      return;
    }
    recentlyDeleted = nextTrash;
    if (deletedEntry.kind === 'character') {
      Object.keys(characterVersions).forEach((versionId) => delete characterVersions[versionId]);
      Object.assign(characterVersions, nextVersions);
    } else if (deletedEntry.kind === 'story') {
      Object.keys(storyVersions).forEach((versionId) => delete storyVersions[versionId]);
      Object.assign(storyVersions, nextVersions);
    } else if (deletedEntry.kind === 'book-series') {
      savedStories.splice(0, savedStories.length, ...nextStories);
      Object.keys(storyDrafts).forEach((draftId) => delete storyDrafts[draftId]);
      Object.assign(storyDrafts, nextDrafts);
    }
    renderRecentlyDeleted();
    if (deletedEntry.kind === 'book-series') {
      renderStories();
      renderSeriesLibrary();
    }
    persistCharacterLibrary();
    scheduleFolderBackup();
    deleteDialog.close();
    showToast('Item permanently deleted.');
    return;
  }
  if (kind === 'book-series') {
    const series = bookSeries.find((item) => item.id === characterId);
    if (!series) return;
    const nextSeries = bookSeries.filter((item) => item.id !== characterId);
    const nextStories = savedStories.map((story) => story.seriesId === characterId ? { ...story, seriesId: '' } : story);
    const nextDrafts = Object.fromEntries(Object.entries(storyDrafts).map(([id, draft]) => [
      id, draft.seriesId === characterId ? { ...draft, seriesId: '' } : draft,
    ]));
    const storyLinks = new Map();
    const rememberStoryLink = (story) => {
      if (story?.seriesId === characterId) {
        storyLinks.set(story.id, { id: story.id, seriesOrder: story.seriesOrder });
      }
    };
    savedStories.forEach(rememberStoryLink);
    Object.values(storyDrafts).forEach(rememberStoryLink);
    recentlyDeleted.forEach((entry) => {
      if (entry.kind === 'story') {
        [entry.record, entry.related.saved, entry.related.draft].forEach(rememberStoryLink);
      } else if (entry.kind === 'character' || entry.kind === 'place') {
        [...(entry.related.stories || []), ...(entry.related.storyDrafts || [])].forEach(rememberStoryLink);
      }
    });
    const trashEntry = createRecentlyDeletedEntry('book-series', series, { storyLinks: [...storyLinks.values()] });
    const nextTrash = removeSeriesLinksFromDeletedStories(withRecentlyDeleted(trashEntry), characterId);
    const updates = [
      [SERIES_STORAGE_KEY, nextSeries],
      [STORIES_STORAGE_KEY, nextStories],
      [STORY_DRAFTS_KEY, nextDrafts],
      [RECENTLY_DELETED_KEY, nextTrash],
    ];
    if (!commitStorageUpdates(updates)) {
      showToast('Could not move this book series to Recently Deleted. Your browser storage may be unavailable.');
      return;
    }
    bookSeries = nextSeries;
    savedStories.splice(0, savedStories.length, ...nextStories);
    Object.keys(storyDrafts).forEach((id) => delete storyDrafts[id]);
    Object.assign(storyDrafts, nextDrafts);
    recentlyDeleted = nextTrash;
    document.querySelector('#series-editor').classList.add('hidden');
    renderSeriesLibrary();
    renderStories();
    renderRecentlyDeleted();
    scheduleFolderBackup();
    pendingDeleteFocus = document.querySelector('#series-create');
    deleteDialog.close();
    showToast('Book series moved to Recently Deleted.', {
      label: 'Undo',
      onAction: () => restoreRecentlyDeleted(trashEntry.id),
    });
    return;
  }
  if (kind === 'dialogue-draft') {
    const draft = dialogueDrafts[characterId];
    if (!draft) return;
    const nextDrafts = { ...dialogueDrafts };
    delete nextDrafts[characterId];
    const trashEntry = createRecentlyDeletedEntry('dialogue-draft', draft);
    const nextTrash = withRecentlyDeleted(trashEntry);
    if (!commitStorageUpdates([
      [DIALOGUE_DRAFTS_KEY, nextDrafts],
      [RECENTLY_DELETED_KEY, nextTrash],
    ])) {
      showToast('Could not move this dialogue draft to Recently Deleted. Your browser storage may be unavailable.');
      return;
    }
    Object.keys(dialogueDrafts).forEach((id) => delete dialogueDrafts[id]);
    Object.assign(dialogueDrafts, nextDrafts);
    if (document.querySelector('#dialogue-draft-id').value === characterId) {
      window.clearTimeout(dialogueDraftTimer);
      dialogueDraftTimer = 0;
      startNewDialogue(false);
    }
    recentlyDeleted = nextTrash;
    renderDialogueDraftList();
    renderRecentlyDeleted();
    scheduleFolderBackup();
    deleteDialog.close();
    showToast('Dialogue draft moved to Recently Deleted.', {
      label: 'Undo',
      onAction: () => restoreRecentlyDeleted(trashEntry.id),
    });
    return;
  }
  if (kind === 'world-entry') {
    const deletedEntry = worldEntries.find((entry) => entry.id === characterId);
    if (!deletedEntry) return;
    const nextEntries = worldEntries.filter((entry) => entry.id !== characterId);
    const trashEntry = createRecentlyDeletedEntry('world-entry', deletedEntry);
    const nextTrash = withRecentlyDeleted(trashEntry);
    if (!commitStorageUpdates([[WORLD_ENTRIES_STORAGE_KEY, nextEntries], [RECENTLY_DELETED_KEY, nextTrash]])) {
      showToast('Could not delete this world entry. Your browser storage may be unavailable.');
      return;
    }
    worldEntries.splice(0, worldEntries.length, ...nextEntries);
    recentlyDeleted = nextTrash;
    scheduleFolderBackup();
    renderWorldEntries();
    renderRecentlyDeleted();
    deleteDialog.close();
    if (activeWorldEntryId === characterId) closeWorldEntryEditor();
    showToast('World entry moved to Recently Deleted.', {
      label: 'Undo',
      onAction: () => restoreRecentlyDeleted(trashEntry.id),
    });
    return;
  }
  if (kind === 'place') {
    const deletedPlace = places.find((place) => place.id === characterId);
    if (!deletedPlace) return;
    const nextPlaces = places.filter((place) => place.id !== characterId);
    const nextSeries = bookSeries.map((series) => (series.placeIds || []).includes(characterId)
      ? { ...series, placeIds: series.placeIds.filter((id) => id !== characterId) } : series);
    const removePlaceLink = (story) => {
      const placeIds = (story.placeIds || []).filter((id) => id !== characterId);
      const chapterPlaces = (story.chapterPlaces || []).filter((item) => item.placeId !== characterId);
      return placeIds.length === (story.placeIds || []).length && chapterPlaces.length === (story.chapterPlaces || []).length
        ? story : { ...story, placeIds, chapterPlaces };
    };
    const nextStories = savedStories.map(removePlaceLink);
    const nextStoryDrafts = { ...storyDrafts };
    Object.keys(nextStoryDrafts).forEach((id) => {
      nextStoryDrafts[id] = removePlaceLink(nextStoryDrafts[id]);
    });
    const nextPlaceDrafts = { ...placeDrafts };
    delete nextPlaceDrafts[characterId];
    const related = {
      stories: savedStories.filter((story) => (story.placeIds || []).includes(characterId))
        .map((story) => ({ id: story.id, placeIds: (story.placeIds || []).filter((id) => id === characterId) })),
      storyDrafts: Object.values(storyDrafts).filter((story) => (story.placeIds || []).includes(characterId))
        .map((story) => ({ id: story.id, placeIds: (story.placeIds || []).filter((id) => id === characterId) })),
      chapterPlaces: [
        ...savedStories,
        ...Object.values(storyDrafts),
      ].filter((story) => (story.chapterPlaces || []).some((item) => item.placeId === characterId))
        .map((story) => ({ id: story.id, chapterPlaces: (story.chapterPlaces || []).filter((item) => item.placeId === characterId) })),
      bookSeries: [
        ...bookSeries.filter((series) => (series.placeIds || []).includes(characterId))
          .map((series) => ({ id: series.id, placeIds: [characterId] })),
        ...recentlyDeleted.filter((entry) => entry.kind === 'book-series'
          && (entry.record.placeIds || []).includes(characterId))
          .map((entry) => ({ id: entry.record.id, placeIds: [characterId] })),
      ],
      placeDraft: placeDrafts[characterId] || null,
    };
    const trashEntry = createRecentlyDeletedEntry('place', deletedPlace, related);
    const nextTrash = removeLinkFromDeletedSeries(withRecentlyDeleted(trashEntry), characterId, 'placeIds');
    const updates = [[PLACES_STORAGE_KEY, nextPlaces]];
    if (nextStories.some((story, index) => story !== savedStories[index])) updates.push([STORIES_STORAGE_KEY, nextStories]);
    if (JSON.stringify(nextStoryDrafts) !== JSON.stringify(storyDrafts)) updates.push([STORY_DRAFTS_KEY, nextStoryDrafts]);
    if (nextSeries.some((series, index) => series !== bookSeries[index])) updates.push([SERIES_STORAGE_KEY, nextSeries]);
    if (placeDrafts[characterId]) updates.push([PLACE_DRAFT_KEY, nextPlaceDrafts]);
    updates.push([RECENTLY_DELETED_KEY, nextTrash]);
    if (!commitStorageUpdates(updates)) {
      showToast('Could not delete this place and update its links. Your browser storage may be unavailable.');
      return;
    }
    places.splice(0, places.length, ...nextPlaces);
    savedStories.splice(0, savedStories.length, ...nextStories);
    Object.keys(storyDrafts).forEach((id) => delete storyDrafts[id]);
    Object.assign(storyDrafts, nextStoryDrafts);
    bookSeries = nextSeries;
    if (placeDrafts[characterId]) {
      Object.keys(placeDrafts).forEach((id) => delete placeDrafts[id]);
      Object.assign(placeDrafts, nextPlaceDrafts);
    }
    recentlyDeleted = nextTrash;
    renderStories();
    renderPlaces();
    renderRecentlyDeleted();
    persistCharacterLibrary();
    deleteDialog.close();
    if (activePlaceId === characterId) {
      placeHasChanges = false;
      closePlaceNow();
    }
    showToast('Place moved to Recently Deleted.', {
      label: 'Undo',
      onAction: () => restoreRecentlyDeleted(trashEntry.id),
    });
    return;
  }
  if (kind === 'story') {
    const savedStory = savedStories.find((story) => story.id === characterId) || null;
    const draft = storyDrafts[characterId] || null;
    const wasSaved = Boolean(savedStory);
    if (!savedStory && !draft) return;
    const nextStories = savedStories.filter((story) => story.id !== characterId);
    const nextDrafts = { ...storyDrafts };
    delete nextDrafts[characterId];
    const versions = storyVersions[characterId] || null;
    const nextVersions = { ...storyVersions };
    delete nextVersions[characterId];
    const trashEntry = createRecentlyDeletedEntry('story', savedStory || draft, {
      saved: savedStory,
      draft,
      versions,
    });
    const nextTrash = withRecentlyDeleted(trashEntry);
    if (!commitStorageUpdates([
      [STORIES_STORAGE_KEY, nextStories],
      [STORY_DRAFTS_KEY, nextDrafts],
      [STORY_VERSIONS_KEY, nextVersions],
      [RECENTLY_DELETED_KEY, nextTrash],
    ])) {
      showToast('Could not delete this story. Your browser storage may be unavailable.');
      return;
    }
    savedStories.splice(0, savedStories.length, ...nextStories);
    if (activeStoryId === characterId) cancelStoryDraftSave();
    delete storyDrafts[characterId];
    if (storyVersions[characterId]) delete storyVersions[characterId];
    if (previewStoryId === characterId) previewStoryId = '';
    recentlyDeleted = nextTrash;
    renderStories();
    renderPlaces();
    renderRecentlyDeleted();
    persistCharacterLibrary();
    deleteDialog.close();
    showToast(wasSaved ? 'Story moved to Recently Deleted.' : 'Story draft moved to Recently Deleted.', {
      label: 'Undo',
      onAction: () => restoreRecentlyDeleted(trashEntry.id),
    });
    return;
  }
  const deletedCharacter = characters.find((character) => character.id === characterId);
  if (!deletedCharacter) return;
  const nextCharacters = characters.filter((character) => character.id !== characterId).map((character) => (
    parseBonds(character.bonds).some((bond) => bond.id === characterId)
      ? { ...character, bonds: serializeBonds(parseBonds(character.bonds).filter((bond) => bond.id !== characterId)) }
      : character
  ));
  const strip = (item) => ((item.characterIds || []).includes(characterId)
    ? { ...item, characterIds: item.characterIds.filter((id) => id !== characterId) } : item);
  const nextStories = savedStories.map(strip);
  const nextDrafts = Object.fromEntries(Object.entries(storyDrafts).map(([id, draft]) => [id, strip(draft)]));
  const nextPlaces = places.map(strip);
  const nextSeries = bookSeries.map(strip);
  const castGroupIds = castGroups.filter((group) => group.characterIds.includes(characterId)).map((group) => group.id);
  const nextCastGroups = castGroups.map((group) => ({
    ...group,
    characterIds: group.characterIds.filter((id) => id !== characterId),
  }));
  const related = {
    stories: savedStories.filter((item) => (item.characterIds || []).includes(characterId))
      .map((item) => ({ id: item.id, characterIds: [characterId] })),
    storyDrafts: Object.values(storyDrafts).filter((item) => (item.characterIds || []).includes(characterId))
      .map((item) => ({ id: item.id, characterIds: [characterId] })),
    places: places.filter((item) => (item.characterIds || []).includes(characterId))
      .map((item) => ({ id: item.id, characterIds: [characterId] })),
    bookSeries: [
      ...bookSeries.filter((item) => (item.characterIds || []).includes(characterId))
        .map((item) => ({ id: item.id, characterIds: [characterId] })),
      ...recentlyDeleted.filter((entry) => entry.kind === 'book-series'
        && (entry.record.characterIds || []).includes(characterId))
        .map((entry) => ({ id: entry.record.id, characterIds: [characterId] })),
    ],
    characterBonds: characters.filter((item) => item.id !== characterId)
      .map((item) => ({ id: item.id, bonds: parseBonds(item.bonds).filter((bond) => bond.id === characterId) }))
      .filter((item) => item.bonds.length),
    castGroupIds,
    versions: characterVersions[characterId] || null,
  };
  const nextVersions = { ...characterVersions };
  delete nextVersions[characterId];
  const trashEntry = createRecentlyDeletedEntry('character', deletedCharacter, related);
  const nextTrash = removeLinkFromDeletedSeries(withRecentlyDeleted(trashEntry), characterId, 'characterIds');
  const updates = [
    [STORAGE_KEY, nextCharacters],
    [STORIES_STORAGE_KEY, nextStories],
    [STORY_DRAFTS_KEY, nextDrafts],
    [PLACES_STORAGE_KEY, nextPlaces],
    [SERIES_STORAGE_KEY, nextSeries],
    [CHARACTER_VERSIONS_KEY, nextVersions],
    [RECENTLY_DELETED_KEY, nextTrash],
  ];
  if (castGroupIds.length) updates.push([CAST_GROUPS_KEY, nextCastGroups]);
  if (!commitStorageUpdates(updates)) {
    showToast('Could not delete. Your browser storage may be unavailable.');
    return;
  }
  savedStories.splice(0, savedStories.length, ...nextStories);
  Object.keys(storyDrafts).forEach((id) => delete storyDrafts[id]);
  Object.assign(storyDrafts, nextDrafts);
  places.splice(0, places.length, ...nextPlaces);
  bookSeries = nextSeries;
  characters = nextCharacters;
  castGroups = nextCastGroups;
  if (characterVersions[characterId]) delete characterVersions[characterId];
  recentlyDeleted = nextTrash;
  persistCharacterLibrary();
  renderCharacters();
  renderStories();
  renderPlaces();
  renderRecentlyDeleted();
  deleteDialog.close();
  if (activeId === characterId) resetForm();
  showToast('Character moved to Recently Deleted.', {
    label: 'Undo',
    onAction: () => restoreRecentlyDeleted(trashEntry.id),
  });
});

document.querySelector('#search-characters').addEventListener('input', debounce(renderCharacters, 140));
['empty-create', 'character-new-button'].forEach((id) => document.getElementById(id).addEventListener('click', (event) => requestNewCharacter(event.currentTarget)));
document.querySelector('#duplicate-character').addEventListener('click', duplicateCharacter);
document.querySelector('#bond-add').addEventListener('click', addBondFromEditor);
document.querySelector('#bond-label').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    addBondFromEditor();
  }
});
['#cast-sort', '#cast-group-filter', '#cast-membership-filter'].forEach((selector) => {
  document.querySelector(selector).addEventListener('input', renderCharacters);
});
document.querySelector('#cast-clear-filters').addEventListener('click', () => {
  document.querySelector('#search-characters').value = '';
  document.querySelector('#cast-group-filter').value = '';
  document.querySelector('#cast-membership-filter').value = '';
  renderCharacters();
  document.querySelector('#search-characters').focus();
});
document.querySelector('#cast-group-create-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = document.querySelector('#cast-group-name');
  const name = input.value.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!name) {
    showToast('Enter a name for the new cast group.');
    input.focus();
    return;
  }
  if (castGroups.length >= 100) {
    showToast('A project can have up to 100 cast groups.');
    return;
  }
  if (groupNameExists(name)) {
    showToast('A cast group with that name already exists.');
    input.focus();
    return;
  }
  let id = `cast-${createId()}`;
  while (castGroups.some((group) => group.id === id)) id = `cast-${createId()}`;
  const group = { id, name, characterIds: [], collapsed: false };
  if (persistCastGroups([...castGroups, group], { groupId: id })) {
    input.value = '';
    showToast(`Created cast group “${name}”.`);
  }
});
document.querySelector('#cancel-cast-group-delete').addEventListener('click', () => castGroupDeleteDialog.close());
document.querySelector('#confirm-cast-group-delete').addEventListener('click', () => {
  const group = castGroups.find((item) => item.id === pendingCastGroupDeleteId);
  if (!group) {
    castGroupDeleteDialog.close();
    return;
  }
  const nextGroups = castGroups.filter((item) => item.id !== group.id);
  if (!persistCastGroups(nextGroups)) return;
  castGroupDeleteDialog.close();
  showToast(`Deleted “${group.name}”. Its characters are now ungrouped.`);
});
castGroupDeleteDialog.addEventListener('close', () => {
  const returnFocus = pendingCastGroupDeleteFocus;
  pendingCastGroupDeleteId = '';
  pendingCastGroupDeleteFocus = null;
  if (returnFocus?.isConnected) returnFocus.focus();
  else document.querySelector('#cast-group-name').focus();
});
document.querySelector('#gallery-url-add').addEventListener('click', addGalleryLink);
document.querySelector('#gallery-url').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    addGalleryLink();
  }
});
['avatar', 'cover'].forEach((kind) => {
  document.querySelector(`#${kind}-chip .upload-chip-remove`).addEventListener('click', () => {
    const field = imageField(kind);
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    syncImageChips();
    field.focus();
  });
});
document.querySelector('#story-image-url').addEventListener('change', syncStoryImageChip);
document.querySelector('#story-image-chip .upload-chip-remove').addEventListener('click', () => {
  const field = document.querySelector('#story-image-url');
  field.value = '';
  syncStoryImageChip();
  handleStoryEditorInput();
  field.focus();
});
document.querySelector('#custom-add').addEventListener('click', addBlankCustomSection);
document.querySelector('#new-place').addEventListener('click', (event) => openPlaceEditor('', event.currentTarget));
document.querySelector('#place-empty-create').addEventListener('click', (event) => openPlaceEditor('', event.currentTarget));
document.querySelector('#place-search').addEventListener('input', debounce(renderPlaces, 140));
['#place-filter-kind', '#place-sort'].forEach((selector) => document.querySelector(selector).addEventListener('input', renderPlaces));
document.querySelector('#place-filter-reset').addEventListener('click', () => {
  document.querySelector('#place-search').value = '';
  document.querySelector('#place-filter-kind').value = '';
  document.querySelector('#place-filter-kind').dispatchEvent(new Event('change', { bubbles: true }));
  document.querySelector('#place-sort').value = 'newest';
  document.querySelector('#place-sort').dispatchEvent(new Event('change', { bubbles: true }));
  renderPlaces();
});
document.querySelector('#new-world-entry').addEventListener('click', (event) => openWorldEntryEditor('', event.currentTarget));
document.querySelector('#world-entry-empty-create').addEventListener('click', (event) => openWorldEntryEditor('', event.currentTarget));
document.querySelector('#world-entry-search').addEventListener('input', debounce(renderWorldEntries, 140));
['#world-entry-filter-category', '#world-entry-sort'].forEach((selector) => {
  document.querySelector(selector).addEventListener('input', renderWorldEntries);
});
document.querySelector('#world-entry-filter-reset').addEventListener('click', () => {
  document.querySelector('#world-entry-search').value = '';
  document.querySelector('#world-entry-filter-category').value = '';
  document.querySelector('#world-entry-sort').value = 'newest';
  renderWorldEntries();
});
document.querySelector('#world-entry-form').addEventListener('submit', saveWorldEntry);
document.querySelector('#world-entry-close').addEventListener('click', requestWorldEntryClose);
document.querySelector('#world-entry-breadcrumb-back').addEventListener('click', requestWorldEntryClose);
document.querySelector('#world-entry-cancel').addEventListener('click', requestWorldEntryClose);
document.querySelector('#world-entry-form').addEventListener('input', () => {
  worldEntryHasChanges = true;
});
document.querySelector('#world-entry-name').addEventListener('input', (event) => {
  document.querySelector('#world-entry-breadcrumb-current').textContent = event.currentTarget.value.trim() || 'New entry';
});
document.querySelector('#world-entry-form').addEventListener('change', () => {
  worldEntryHasChanges = true;
});
document.querySelector('#world-entry-dialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) requestWorldEntryClose();
});
document.querySelector('#world-entry-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  requestWorldEntryClose();
});
document.querySelector('#world-entry-dialog').addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  event.preventDefault();
  requestWorldEntryClose();
});
document.querySelector('#world-entry-dialog').addEventListener('close', () => {
  activeWorldEntryId = '';
  worldEntryHasChanges = false;
  syncModalScrollLock();
  if (worldEntryReturnFocus instanceof HTMLElement && worldEntryReturnFocus.isConnected) worldEntryReturnFocus.focus();
  worldEntryReturnFocus = null;
});
document.querySelector('#world-entry-delete').addEventListener('click', () => {
  const entry = worldEntries.find((item) => item.id === activeWorldEntryId);
  if (entry) requestDeleteItem(entry.id, 'world-entry', entry, document.querySelector('#world-entry-delete'));
});
document.querySelector('#place-form').addEventListener('input', (event) => {
  placeHasChanges = true;
  if (event.target.id === 'place-name') {
    document.querySelector('#place-breadcrumb-current').textContent = event.target.value.trim() || 'New place';
  }
  if (event.target.id === 'place-description') {
    document.querySelector('#place-description-count').textContent = String(event.target.value.length);
  }
  if (event.target.id === 'place-lore') {
    document.querySelector('#place-lore-count').textContent = `${countWords(event.target.value)} words`;
  }
  savePlaceDraft();
});
document.querySelector('#place-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (savePlaceFromForm()) closePlaceNow();
});
document.querySelector('#place-close').addEventListener('click', requestPlaceClose);
document.querySelector('#place-breadcrumb-back').addEventListener('click', requestPlaceClose);
document.querySelector('#place-cancel').addEventListener('click', requestPlaceClose);
document.querySelector('#place-preview').addEventListener('click', (event) => {
  if (!document.querySelector('#place-name').value.trim()) {
    showToast('Add a place name to open its preview.');
    document.querySelector('#place-name').focus();
    return;
  }
  openEntityPreview('place', currentPlaceDraft(), event.currentTarget, true);
});
document.querySelector('#world-entry-preview').addEventListener('click', (event) => {
  const record = normalizeWorldEntry({
    id: activeWorldEntryId || createId(),
    name: document.querySelector('#world-entry-name').value,
    category: document.querySelector('#world-entry-category').value,
    summary: document.querySelector('#world-entry-summary').value,
    description: document.querySelector('#world-entry-description').value,
    details: document.querySelector('#world-entry-details').value,
    tags: document.querySelector('#world-entry-tags').value,
    updatedAt: new Date().toISOString(),
  });
  if (!record) {
    showToast('Add an entry name to open its preview.');
    document.querySelector('#world-entry-name').focus();
    return;
  }
  openEntityPreview('world', record, event.currentTarget, true);
});
document.querySelector('#entity-preview-close').addEventListener('click', closeEntityPreview);
document.querySelector('#entity-preview-print').addEventListener('click', () => window.print());
document.querySelector('#entity-preview-edit').addEventListener('click', () => {
  const current = entityPreview;
  closeEntityPreview();
  if (!current || current.fromEditor) return;
  if (current.kind === 'place') openPlaceEditor(current.id, entityPreviewReturnFocus);
  else openWorldEntryEditor(current.id, entityPreviewReturnFocus);
});
document.querySelector('#entity-preview-dialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeEntityPreview();
});
document.querySelector('#entity-preview-related').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-related-kind][data-related-id]');
  if (!button) return;
  if (button.dataset.relatedKind === 'character') {
    const character = characters.find((item) => item.id === button.dataset.relatedId);
    if (character) openCharacterProfile(character, button);
  } else if (button.dataset.relatedKind === 'story') {
    const story = savedStories.find((item) => item.id === button.dataset.relatedId);
    if (story) openStoryEditor(story.id, button);
  }
});
document.querySelector('#entity-preview-dialog').addEventListener('close', () => {
  if (!modalDialogs.some((dialog) => dialog.open)) entityPreviewReturnFocus?.focus?.();
});
document.querySelector('#place-delete').addEventListener('click', () => {
  const place = places.find((item) => item.id === activePlaceId);
  if (place) requestDeleteItem(place.id, 'place', place, document.querySelector('#place-delete'));
});
document.querySelector('#place-image-upload-button').addEventListener('click', () => document.querySelector('#place-image-file').click());
document.querySelector('#place-image-file').addEventListener('change', handlePlaceImageUpload);
document.querySelector('#place-image-url').addEventListener('change', () => {
  syncPlaceImageChip();
  placeHasChanges = true;
  savePlaceDraft();
});
document.querySelector('#place-image-chip .upload-chip-remove').addEventListener('click', () => {
  const field = document.querySelector('#place-image-url');
  field.value = '';
  syncPlaceImageChip();
  placeHasChanges = true;
  savePlaceDraft();
  field.focus();
});
document.querySelector('#place-dialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) requestPlaceClose();
});
document.querySelector('#place-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  requestPlaceClose();
});
document.querySelector('#place-dialog').addEventListener('close', () => {
  if (placeCloseTimer) {
    window.clearTimeout(placeCloseTimer);
    placeCloseTimer = null;
  }
  document.querySelector('#place-dialog').classList.remove('is-closing');
  syncModalScrollLock();
  updateBackToTopVisibility();
  if (placeReturnFocus instanceof HTMLElement && placeReturnFocus.isConnected) placeReturnFocus.focus();
});
document.querySelector('#timeline-add').addEventListener('click', addTimelineEvent);
['#timeline-when', '#timeline-text'].forEach((selector) => document.querySelector(selector).addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    addTimelineEvent();
  }
}));
document.querySelector('#snapshot-add').addEventListener('click', () => {
  const when = document.querySelector('#snapshot-when');
  if (!when.value.trim()) {
    showToast('Add a chapter or moment for this snapshot.');
    when.focus();
    return;
  }
  const snapshots = parseCharacterSnapshots(document.querySelector('#snapshots').value);
  if (snapshots.length >= 40) {
    showToast('A character can have up to 40 snapshots.');
    return;
  }
  snapshots.push({
    when: when.value.trim(),
    appearance: document.querySelector('#snapshot-appearance').value.trim(),
    knowledge: document.querySelector('#snapshot-knowledge').value.trim(),
    trust: document.querySelector('#snapshot-trust').value.trim(),
    location: document.querySelector('#snapshot-location').value.trim(),
    age: document.querySelector('#snapshot-age').value.trim(),
    availability: document.querySelector('#snapshot-availability').value,
  });
  when.value = '';
  document.querySelector('#snapshot-appearance').value = '';
  document.querySelector('#snapshot-knowledge').value = '';
  document.querySelector('#snapshot-trust').value = '';
  document.querySelector('#snapshot-location').value = '';
  document.querySelector('#snapshot-age').value = '';
  document.querySelector('#snapshot-availability').value = '';
  setCharacterSnapshots(snapshots, snapshots.length - 1);
});
document.querySelector('#questionnaire-add').addEventListener('click', addCharacterQuestionnaireAnswer);
document.querySelector('#questionnaire-answer').addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    addCharacterQuestionnaireAnswer();
  }
});
document.querySelector('#prompt-spark').addEventListener('click', nextCharacterPrompt);
document.querySelector('#prompt-next').addEventListener('click', nextCharacterPrompt);
document.querySelector('#prompt-use').addEventListener('click', useCharacterPrompt);

document.querySelector('#new-story').addEventListener('click', (event) => openStoryEditor('', event.currentTarget));
document.querySelector('#story-empty-create').addEventListener('click', (event) => openStoryEditor('', event.currentTarget));
document.querySelector('#story-preview-open').addEventListener('click', openStoryPreview);
document.querySelector('#story-reading-mode-open').addEventListener('click', openStoryReadingMode);
document.querySelector('#story-reader-preview').addEventListener('click', () => {
  setStoryDialogMode('preview');
  document.querySelector('#story-reading-mode-open').focus();
});
document.querySelector('#story-reader-font-down').addEventListener('click', () => {
  storyReaderFontSize = Math.max(16, storyReaderFontSize - 2);
  updateStoryReaderFontSize();
});
document.querySelector('#story-reader-font-up').addEventListener('click', () => {
  storyReaderFontSize = Math.min(32, storyReaderFontSize + 2);
  updateStoryReaderFontSize();
});
document.querySelector('#story-reading-view').addEventListener('scroll', updateStoryReaderProgress, { passive: true });
window.addEventListener('resize', updateStoryReaderProgress);
document.querySelector('#story-preview-edit').addEventListener('click', () => {
  const story = Object.values(storyDrafts).find((item) => item.id === activeStoryId)
    || savedStories.find((item) => item.id === activeStoryId);
  if (!story) return;
  openStoryEditor(story.id, storyReturnFocus || document.querySelector('#story-preview-open'));
});
document.querySelector('#story-back-to-draft').addEventListener('click', () => {
  const dialog = document.querySelector('#story-dialog');
  if (!dialog.open || !previewFromEditor) return;
  previewFromEditor = false;
  setStoryDialogMode('edit');
  updateStorySaveStatus(storyDraftPending ? 'unsaved' : 'saved');
  document.querySelector('#story-rich-text').focus();
});
document.querySelector('#story-editor-preview').addEventListener('click', openStoryPreview);
document.querySelector('#story-form').addEventListener('input', (event) => {
  if (event.target.closest('#story-scene-manager')) return;
  handleStoryEditorInput(event);
});
document.querySelector('#story-chapter-summary').addEventListener('input', (event) => {
  updateStoryChapterMetadata(activeStoryChapterIndex, { summary: event.currentTarget.value });
});
document.querySelector('#story-chapter-timeline-point').addEventListener('input', (event) => {
  updateStoryChapterMetadata(activeStoryChapterIndex, { timelinePoint: event.currentTarget.value });
});
document.querySelector('#story-chapter-status').addEventListener('change', (event) => {
  updateStoryChapterMetadata(activeStoryChapterIndex, { status: event.currentTarget.value });
  handleStoryEditorInput(event);
});
document.querySelector('#story-chapter-pov').addEventListener('change', (event) => {
  updateStoryChapterMetadata(activeStoryChapterIndex, { povCharacterId: event.currentTarget.value });
  handleStoryEditorInput(event);
});
document.querySelector('#story-chapter-location').addEventListener('change', (event) => {
  const chapters = parseStoryChapters(document.querySelector('#story-text').value);
  const chapter = chapters[activeStoryChapterIndex];
  if (!chapter) return;
  const current = parseStoryChapterPlaces(document.querySelector('#story-chapter-places').value);
  const next = current.filter((entry) => entry.chapter.toLowerCase() !== chapter.title.toLowerCase());
  if (event.currentTarget.value) next.push({ chapter: chapter.title, placeId: event.currentTarget.value });
  document.querySelector('#story-chapter-places').value = JSON.stringify(next);
  updateStoryChapterMetadata(activeStoryChapterIndex, {});
  const linkedPlace = [...document.querySelectorAll('#story-places input')].find((input) => input.value === event.currentTarget.value);
  if (linkedPlace && event.currentTarget.value) linkedPlace.checked = true;
  handleStoryEditorInput(event);
});
document.querySelector('#story-scene-add').addEventListener('click', addStoryScene);
document.querySelector('#story-scene-title').addEventListener('input', (event) => {
  const title = event.currentTarget.value.trim().replace(/\s+/g, ' ').slice(0, 100);
  if (title) updateSelectedStoryScene({ title });
});
document.querySelector('#story-scene-title').addEventListener('change', () => renderStorySceneManager());
document.querySelector('#story-scene-description').addEventListener('input', (event) => {
  updateSelectedStoryScene({ description: event.currentTarget.value });
});
document.querySelector('#story-scene-location').addEventListener('change', (event) => {
  updateSelectedStoryScene({ locationId: event.currentTarget.value });
  renderStorySceneManager();
});
document.querySelector('#story-scene-background').addEventListener('change', (event) => {
  updateSelectedStoryScene({ backgroundSource: event.currentTarget.value });
});
document.querySelector('#story-scene-chapter').addEventListener('change', (event) => {
  reassignStoryScene(event.currentTarget.value);
});
document.querySelector('#story-scene-delete').addEventListener('click', () => {
  const chapter = currentCinemaSceneChapter();
  const scene = selectedCinemaScene();
  if (!chapter || !scene) return;
  chapter.scenes = chapter.scenes.filter((item) => item.id !== scene.id);
  normalizeCinemaSceneOrder(chapter);
  activeStorySceneId = chapter.scenes[0]?.id || '';
  persistCinemaSceneOrganization();
  renderStorySceneManager();
});
document.querySelector('#story-scene-preview').addEventListener('click', previewStoryScene);
document.querySelectorAll('[data-story-block-add]').forEach((button) => {
  button.addEventListener('click', () => addStoryContentBlock(button.dataset.storyBlockAdd));
});
document.querySelector('#story-scene-block-type').addEventListener('change', (event) => {
  updateSelectedStoryContentBlock({ type: event.currentTarget.value });
  renderStorySceneManager();
});
document.querySelector('#story-scene-block-character-action').addEventListener('change', (event) => {
  updateSelectedStoryContentBlock({ action: event.currentTarget.value });
  renderStorySceneManager();
});
document.querySelector('#story-scene-block-text').addEventListener('input', (event) => {
  updateSelectedStoryContentBlock({ text: event.currentTarget.value });
});
document.querySelector('#story-scene-block-character').addEventListener('change', (event) => {
  updateSelectedStoryContentBlock({ characterId: event.currentTarget.value });
  renderStorySceneManager();
});
document.querySelector('#story-scene-block-appearance').addEventListener('change', (event) => {
  const portraitSource = event.currentTarget.value;
  updateSelectedStoryContentBlock({
    portraitSource,
    expression: portraitSource && portraitSource !== '__default__'
      ? selectedStoryContentBlock()?.expression || '' : '',
  });
  renderStorySceneManager();
});
document.querySelector('#story-scene-block-expression').addEventListener('input', (event) => {
  updateSelectedStoryContentBlock({ expression: event.currentTarget.value });
});
document.querySelector('#story-scene-block-position').addEventListener('change', (event) => {
  updateSelectedStoryContentBlock({ position: event.currentTarget.value });
});
document.querySelector('#story-scene-block-location').addEventListener('change', (event) => {
  updateSelectedStoryContentBlock({
    locationId: event.currentTarget.value === '__clear__' ? '' : event.currentTarget.value,
    clearLocation: event.currentTarget.value === '__clear__',
  });
});
document.querySelector('#story-scene-block-background').addEventListener('change', (event) => {
  updateSelectedStoryContentBlock({
    backgroundSource: event.currentTarget.value === '__clear__' ? '' : event.currentTarget.value,
    clearBackground: event.currentTarget.value === '__clear__',
  });
});
document.querySelector('#story-scene-block-delete').addEventListener('click', () => {
  const scene = selectedCinemaScene();
  if (!scene) return;
  scene.blocks = scene.blocks.filter((block) => block.id !== activeStoryContentBlockId);
  normalizeStoryContentBlockOrder(scene);
  activeStoryContentBlockId = scene.blocks[0]?.id || '';
  persistCinemaSceneOrganization();
  renderStorySceneManager();
});
document.querySelector('#story-daily-target').addEventListener('change', (event) => setWritingGoalTarget(Number(event.currentTarget.value)));
document.querySelector('#settings-writing-goal').addEventListener('change', (event) => setWritingGoalTarget(Number(event.currentTarget.value)));
document.querySelector('#story-writing-mode').addEventListener('click', () => setStoryEditorMode('writing'));
document.querySelector('#story-planning-mode').addEventListener('click', () => setStoryEditorMode('planning'));
document.querySelector('#story-prose-mode').addEventListener('click', () => setStoryEditingMode('prose'));
document.querySelector('#story-scene-studio-mode').addEventListener('click', () => setStoryEditingMode('scene'));
document.querySelector('#story-editing-chapter').addEventListener('change', (event) => {
  const text = document.querySelector('#story-text').value;
  const chapters = parseStoryChapters(text);
  const index = Number(event.currentTarget.value);
  const chapter = chapters[index];
  if (!chapter) return;
  activeStoryChapterIndex = index;
  updateStoryCounter(text, chapters);
  renderStoryChapters(chapters, text, null, { renderContinuity: false });
  if (storyEditingMode === 'prose') jumpToStoryPosition(chapter.start, chapter.headingLength);
});
document.querySelector('#story-note-add').addEventListener('click', () => {
  const input = document.querySelector('#story-note-input');
  const noteText = input.value.trim();
  if (!noteText) {
    showToast('Write a note before adding it.');
    input.focus();
    return;
  }
  const notes = normalizeStoryNotes(document.querySelector('#story-notes-data').value);
  if (notes.length >= 100) {
    showToast('A story can have up to 100 margin notes.');
    return;
  }
  const selection = storyEditorSelectionText().trim();
  const selectedChapter = document.querySelector('#story-note-chapter').value;
  const chapter = selectedChapter === '__general__' ? ''
    : selectedChapter || parseStoryChapters(document.querySelector('#story-text').value)[activeStoryChapterIndex]?.title || '';
  notes.push({ id: createId(), text: noteText, quote: selection.slice(0, 240), chapter, createdAt: new Date().toISOString() });
  document.querySelector('#story-notes-data').value = JSON.stringify(notes);
  input.value = '';
  renderStoryNotesAndTodos({ notes, todos: document.querySelector('#story-todos-data').value });
  handleStoryEditorInput();
});
document.querySelector('#story-note-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    document.querySelector('#story-note-add').click();
  }
});
document.querySelector('#story-todo-add').addEventListener('click', () => {
  const input = document.querySelector('#story-todo-input');
  const text = input.value.trim();
  if (!text) {
    showToast('Write a task before adding it.');
    input.focus();
    return;
  }
  const todos = normalizeStoryTodos(document.querySelector('#story-todos-data').value);
  if (todos.length >= 100) {
    showToast('A story can have up to 100 tasks.');
    return;
  }
  todos.push({ id: createId(), text, done: false });
  document.querySelector('#story-todos-data').value = JSON.stringify(todos);
  input.value = '';
  renderStoryNotesAndTodos({ notes: document.querySelector('#story-notes-data').value, todos });
  handleStoryEditorInput();
});
document.querySelector('#story-todo-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    document.querySelector('#story-todo-add').click();
  }
});
document.querySelector('#story-rich-text').addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing) {
    const key = event.key.toLowerCase();
    let shortcut = '';
    if (key === 'z') shortcut = event.shiftKey ? 'redo' : 'undo';
    else if (event.shiftKey && key === 'x') shortcut = 'strikethrough';
    else if (!event.shiftKey) shortcut = { b: 'bold', i: 'italic', u: 'underline' }[key] || '';
    if (shortcut) {
      event.preventDefault();
      saveStoryEditorSelection();
      applyStoryFormat(shortcut);
      return;
    }
  }
  const suggestions = document.querySelector('#story-mention-suggestions');
  if (!suggestions.classList.contains('hidden') && storyMentionMatches.length) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      storyMentionActiveIndex = (storyMentionActiveIndex + direction + storyMentionMatches.length) % storyMentionMatches.length;
      [...suggestions.querySelectorAll('.story-mention-option')].forEach((option, index) => {
        option.setAttribute('aria-selected', String(index === storyMentionActiveIndex));
      });
      return;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      insertStoryMention(storyMentionMatches[storyMentionActiveIndex]);
      return;
    }
    if (event.key === 'Escape') {
      suggestions.classList.add('hidden');
      storyMentionMatches = [];
      storyMentionDismissed = true;
      return;
    }
  }
  if (event.key === 'Enter' && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const selection = getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (range && document.querySelector('#story-rich-text').contains(range.startContainer)
      && document.querySelector('#story-rich-text').contains(range.endContainer)) {
      const quotes = storyEditorQuoteRootsForRange(range);
      if (quotes.length === 1 && quotes[0].contains(range.startContainer) && quotes[0].contains(range.endContainer)) {
        event.preventDefault();
        insertStoryEditorQuoteLineBreak();
      }
    }
  }
});
document.querySelector('#story-rich-text').addEventListener('keyup', (event) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
    syncStoryChapterFromCaret();
    renderStoryMentionSuggestions();
  }
  saveStoryEditorSelection();
  updateStoryFormatToolbar();
});
document.querySelector('#story-rich-text').addEventListener('click', () => {
  syncStoryChapterFromCaret();
  updateStoryFormatToolbar();
});
document.querySelector('#story-rich-text').addEventListener('mouseup', () => {
  saveStoryEditorSelection();
  updateStoryFormatToolbar();
});
document.querySelector('#story-rich-text').addEventListener('input', (event) => {
  convertStoryMarkdownAtCaret();
  saveStoryEditorSelection();
  updateStoryFormatToolbar();
});
document.querySelector('#story-rich-text').addEventListener('beforeinput', (event) => {
  const boundary = storyAutoFormatTypingBoundary;
  if (!boundary) return;
  const selection = getSelection();
  if (!selection?.isCollapsed || selection.anchorNode !== boundary.node || selection.anchorOffset !== boundary.offset) {
    storyAutoFormatTypingBoundary = null;
    return;
  }
  if (event.inputType !== 'insertText' || typeof event.data !== 'string' || !event.data) return;
  event.preventDefault();
  storyAutoFormatTypingBoundary = null;
  const editor = document.querySelector('#story-rich-text');
  const command = executeStoryEditorCommand('insertHTML', escapeStoryEditorText(event.data));
  if (!command.executed) {
    console.error('Could not clear the story editor typing style after automatic formatting.');
    showToast('Could not reset text formatting. Text was inserted, but may inherit the previous style.');
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const text = document.createTextNode(event.data);
    range.insertNode(text);
    range.setStartAfter(text);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    handleStoryEditorInput({ target: editor });
    saveStoryEditorSelection();
    return;
  }
  if (!command.inputObserved) handleStoryEditorInput({ target: editor });
  saveStoryEditorSelection();
});
document.addEventListener('selectionchange', () => {
const editor = document.querySelector('#story-rich-text');
const toolbar = document.querySelector('#story-format-bar');
const selection = getSelection();
if (storyAutoFormatTypingBoundary
  && (!selection?.isCollapsed || selection.anchorNode !== storyAutoFormatTypingBoundary.node
    || selection.anchorOffset !== storyAutoFormatTypingBoundary.offset)) {
  storyAutoFormatTypingBoundary = null;
}
if (document.activeElement === editor) saveStoryEditorSelection();
if (document.activeElement === editor || toolbar.contains(document.activeElement)) updateStoryFormatToolbar();
});
document.querySelector('#story-rich-text').addEventListener('paste', (event) => {
  event.preventDefault();
  const text = event.clipboardData?.getData('text/plain') || '';
  document.execCommand('insertText', false, text.replace(/\r\n?/g, '\n'));
});
document.addEventListener('pointerdown', (event) => {
  const suggestions = document.querySelector('#story-mention-suggestions');
  if (suggestions.classList.contains('hidden') || suggestions.contains(event.target)) return;
  suggestions.classList.add('hidden');
  storyMentionMatches = [];
  storyMentionDismissed = true;
}, true);
document.querySelector('#story-peek-toggle').addEventListener('click', (event) => {
  const content = document.querySelector('#story-peek-content');
  const open = content.classList.toggle('hidden') === false;
  const panel = document.querySelector('#story-peek-panel');
  panel.classList.toggle('is-expanded', open);
  if (!open) panel.style.height = '';
  event.currentTarget.textContent = open ? 'Close' : 'Open';
  event.currentTarget.setAttribute('aria-expanded', String(open));
});
document.querySelector('.story-peek-tabs').addEventListener('click', (event) => {
  const button = event.target.closest('[data-peek-kind]');
  if (!button) return;
  storyPeekKind = button.dataset.peekKind;
  document.querySelectorAll('[data-peek-kind]').forEach((tab) => tab.classList.toggle('active', tab === button));
  renderStoryPeekList();
  document.querySelector('#story-peek-detail').textContent = `Choose a ${storyPeekKind} to see a quick reference.`;
  if (storyPeekKind === 'world-entry') document.querySelector('#story-peek-detail').textContent = 'Choose a world entry to see a quick reference.';
});
document.querySelector('#story-reading-text').addEventListener('click', (event) => {
  const mention = event.target.closest('.story-character-mention');
  if (mention) showStoryPeek('character', mention.dataset.characterId);
});
document.querySelector('#story-background-hex').addEventListener('input', (event) => {
  const color = event.currentTarget.value.trim();
  if (/^#[0-9a-f]{6}$/i.test(color)) document.querySelector('#story-background').value = color;
});
document.querySelector('#story-background').addEventListener('input', (event) => {
  document.querySelector('#story-background-hex').value = event.currentTarget.value;
});
document.querySelector('#story-image-upload-button').addEventListener('click', () => document.querySelector('#story-image-file').click());
document.querySelector('#story-image-file').addEventListener('change', handleStoryImageUpload);
document.querySelector('#story-form').addEventListener('submit', (event) => {
  event.preventDefault();
  saveCurrentStory();
});
document.querySelector('#story-close').addEventListener('click', () => document.querySelector('#story-dialog').close());
document.querySelector('#story-save-close').addEventListener('click', () => {
  if (saveCurrentStory()) document.querySelector('#story-dialog').close();
});
document.querySelector('#story-discard').addEventListener('click', discardStoryChanges);
document.querySelector('#story-format-bar').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-format]');
  if (button) {
    applyStoryFormat(button.dataset.format);
    updateStoryFormatToolbar();
  }
});
document.querySelector('#story-format-bar').addEventListener('mousedown', (event) => {
  if (event.target.closest('button, select')) saveStoryEditorSelection();
  if (event.target.closest('button')) event.preventDefault();
});
document.querySelector('#story-format-bar').addEventListener('pointerdown', (event) => {
  if (event.target.closest('button, select')) saveStoryEditorSelection();
});
document.querySelector('#story-text-size').addEventListener('change', (event) => {
  restoreStoryEditorSelection();
  if (event.currentTarget.value) applyStoryTextAppearance('size', event.currentTarget.value);
  updateStoryFormatToolbar();
});
document.querySelector('#story-text-color').addEventListener('change', (event) => {
  restoreStoryEditorSelection();
  if (event.currentTarget.value) applyStoryTextAppearance('color', event.currentTarget.value);
  updateStoryFormatToolbar();
});
document.querySelector('#story-starters').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-starter]');
  if (button) insertStoryStarter(button.dataset.starter);
});
document.querySelector('#story-template-select').addEventListener('change', (event) => {
  renderStoryTemplatePreview(event.currentTarget.value);
});
document.querySelector('#story-template-apply').addEventListener('click', applyStoryTemplate);
document.querySelector('#dialogue-new').addEventListener('click', () => startNewDialogue());
document.querySelector('#dialogue-workshop-form').addEventListener('submit', (event) => event.preventDefault());
document.querySelector('#dialogue-workshop-form').addEventListener('input', scheduleDialogueDraftSave);
document.querySelector('#dialogue-workshop-form').addEventListener('change', scheduleDialogueDraftSave);
document.querySelector('#dialogue-character-list').addEventListener('change', renderDialogueSpeakerChoices);
document.querySelector('#dialogue-speaker-select').addEventListener('change', (event) => {
  document.querySelector('#dialogue-insert-speaker').disabled = !event.currentTarget.value;
});
document.querySelector('#dialogue-insert-speaker').addEventListener('click', insertDialogueSpeaker);
document.querySelector('#dialogue-save-draft').addEventListener('click', () => {
  const draft = currentDialogueDraft();
  if (!draft.title) {
    showToast('Add a title to this conversation first.');
    document.querySelector('#dialogue-title').focus();
    return;
  }
  if (!draft.text.trim()) {
    showToast('Write some dialogue before saving this draft.');
    document.querySelector('#dialogue-text').focus();
    return;
  }
  saveDialogueDraft(true);
});
document.querySelector('#dialogue-add-to-story').addEventListener('click', saveDialogueToStory);
document.querySelector('#dialogue-create-story').addEventListener('click', () => document.querySelector('#new-story').click());
document.querySelector('#dialogue-draft-list').addEventListener('click', (event) => {
  const load = event.target.closest('[data-load-dialogue]');
  if (load) {
    loadDialogueDraft(load.dataset.loadDialogue);
    return;
  }
  const remove = event.target.closest('[data-delete-dialogue]');
  if (remove) deleteDialogueDraft(remove.dataset.deleteDialogue);
});
document.querySelector('#dialogue-draft-search').addEventListener('input', renderDialogueDraftList);
document.querySelector('#story-search').addEventListener('input', debounce(renderStories, 140));
document.querySelector('#story-clear-filters').addEventListener('click', () => {
  document.querySelector('#story-search').value = '';
  document.querySelector('#story-filter-kind').value = '';
  document.querySelector('#story-filter-progress').value = '';
  renderStories();
  document.querySelector('#story-search').focus();
});
['#story-filter-kind', '#story-filter-progress', '#story-sort'].forEach((selector) => {
  document.querySelector(selector).addEventListener('input', renderStories);
});
document.querySelector('#story-dialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
document.querySelector('#story-dialog').addEventListener('close', () => {
  setStoryEditorMode('writing');
  flushStoryDraft();
  renderStories();
  renderDialogueStories(document.querySelector('#dialogue-story').value);
  updateDialogueSaveButton();
  updateBackToTopVisibility();
  const storyCard = [...document.querySelectorAll('#story-library .story-card')]
    .find((card) => card.dataset.storyId === activeStoryId);
  const returnFocus = storyReturnFocus instanceof HTMLElement
    && storyReturnFocus.isConnected
    && storyReturnFocus.getClientRects().length
    ? storyReturnFocus : storyCard || document.querySelector('#new-story');
  if (returnFocus instanceof HTMLElement) returnFocus.focus();
});
window.addEventListener('FictionTales:open-outline-scene', (event) => {
  const { storyId, chapterTitle, returnFocus } = event.detail || {};
  const title = String(chapterTitle || '').replace(/[\r\n]+/g, ' ').replace(/^\s*#+\s*/, '').trim().slice(0, 100);
  if (!storyId || !title) return;
  const story = storyDrafts[storyId] || savedStories.find((item) => item.id === storyId);
  if (!story) {
    showToast('This story is no longer available.');
    return;
  }
  openStoryEditor(storyId, returnFocus instanceof HTMLElement ? returnFocus : document.querySelector('#new-story'));
  const textarea = document.querySelector('#story-text');
  let chapter = parseStoryChapters(textarea.value).find((item) => item.title.toLowerCase() === title.toLowerCase());
  if (!chapter) {
    const separator = textarea.value.trim() ? '\n\n' : '';
    const start = textarea.value.length + separator.length;
    textarea.value += `${separator}## ${title}\n\n`;
    handleStoryEditorInput();
    chapter = parseStoryChapters(textarea.value).find((item) => item.title.toLowerCase() === title.toLowerCase());
  }
  document.querySelector('#story-chapters-panel').open = true;
  if (chapter) jumpToStoryPosition(chapter.start, chapter.headingLength);
});

function saveProjectList(nextProjects, options) {
  const normalized = normalizeProjects(nextProjects);
  if (!writeUnscopedStorage(PROJECTS_STORAGE_KEY, normalized, options)) {
    showToast('Project changes could not be saved. Check your browser storage space.');
    return false;
  }
  projects = normalized;
  renderProjectLibrary();
  return true;
}

const PROJECT_BACKUP_IMAGE_FIELDS = new Set([
  'image', 'avatar', 'cover', 'gallery', 'backgroundsource', 'portraitsource', 'project-cover.v1',
]);

function collectProjectBackupImages(data) {
  return FictionTaleDomain.collectProjectBackupImages(data, validImageSource, parseStoryImageLine);
}

async function loadProjectBackupImage(source, label) {
  let blob;
  if (source.startsWith('data:image/')) {
    blob = storyImageBlobFromDataUrl(source);
  } else {
    if (!validImageSource(source)) throw new Error('The image reference is not supported.');
    const response = await fetch(source);
    if (!response.ok) throw new Error(`The image could not be retrieved (HTTP ${response.status}).`);
    blob = await response.blob();
    if (!blob.type.toLowerCase().startsWith('image/')) {
      const extension = new URL(source, location.href).pathname.split('.').pop().toLowerCase();
      const mimeType = {
        avif: 'image/avif',
        bmp: 'image/bmp',
        gif: 'image/gif',
        jpeg: 'image/jpeg',
        jpg: 'image/jpeg',
        png: 'image/png',
        svg: 'image/svg+xml',
        webp: 'image/webp',
      }[extension];
      if (!mimeType) throw new Error('The image response has no supported image media type.');
      blob = new Blob([blob], { type: mimeType });
    }
  }
  if (!blob.type.toLowerCase().startsWith('image/') || !blob.size) {
    throw new Error('The image data is empty or has an unsupported media type.');
  }
  if (blob.size > MAX_PROJECT_FILE_BYTES) throw new Error('An image exceeds the 100 MB project-file limit.');
  const objectUrl = URL.createObjectURL(blob);
  const image = new Image();
  try {
    image.src = objectUrl;
    if (typeof image.decode === 'function') await image.decode();
    else await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('The image could not be decoded.'));
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('The image has no readable dimensions.');
  } catch (error) {
    throw new Error(`${label}: ${error instanceof Error ? error.message : 'the image could not be decoded'}`);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  return blob;
}

async function projectBackupDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return `data:${blob.type.toLowerCase()};base64,${btoa(binary)}`;
}

function rewriteProjectBackupImages(value, assetSources, key = '') {
  return FictionTaleDomain.rewriteProjectBackupImages(value, assetSources, key);
}

async function preparePortableProjectData(data) {
  const imageSources = collectProjectBackupImages(data);
  const assetSources = new Map();
  const failures = [];
  let totalImageBytes = 0;
  for (const asset of imageSources) {
    if (!validImageSource(asset.source)) {
      throw new Error(`${[...asset.labels].join(', ')}: the image reference is not supported.`);
    }
    try {
      const blob = await loadProjectBackupImage(asset.source, [...asset.labels].join(', '));
      if (totalImageBytes + blob.size > MAX_PROJECT_FILE_BYTES) {
        throw new Error('The referenced images exceed the 100 MB project-file limit.');
      }
      assetSources.set(asset.source, asset.source.startsWith('data:image/')
        ? asset.source : await projectBackupDataUrl(blob));
      totalImageBytes += blob.size;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'asset could not be included';
      if (asset.source.startsWith('data:image/')) {
        throw new Error(`${[...asset.labels].join(', ')}: ${message}`);
      }
      failures.push(`${[...asset.labels].join(', ')}: ${message}`);
    }
  }
  return {
    data: rewriteProjectBackupImages(data, assetSources),
    imageCount: assetSources.size,
    imageBytes: totalImageBytes,
    warnings: failures,
  };
}

function validateProjectSceneBackup(value) {
  return FictionTaleDomain.validateProjectSceneBackup(value);
}

function validateProjectBackupDataTypes(data) {
  const arraySuffixes = new Set([
    'characters.v1', 'stories.v1', 'book-series.v1', 'recently-deleted.v1',
    'places.v1', 'world-entries.v1', 'cast-groups.v1',
  ]);
  const objectSuffixes = new Set([
    'draft.v1', 'story-drafts.v1', 'dialogue-drafts.v1', 'writing-goals.v1',
    'story-versions.v1', 'character-versions.v1', 'place-draft.v1',
    'planning.v1', 'lore.v1', 'cinema-library.v1', 'project-extensions.v1',
    'cinema-scenes.v1',
  ]);
  for (const [key, value] of Object.entries(data)) {
    const suffix = key.slice(STORAGE_PREFIX.length);
    if (arraySuffixes.has(suffix) && (!Array.isArray(value) || value.some((record) => (
      !record || typeof record !== 'object' || Array.isArray(record)
    )))) {
      throw new Error(`The project file contains invalid records in "${suffix}".`);
    }
    if (objectSuffixes.has(suffix) && (!value || typeof value !== 'object' || Array.isArray(value))) {
      throw new Error(`The project file contains invalid data in "${suffix}".`);
    }
    if (suffix === 'project-cover.v1' && typeof value !== 'string') {
      throw new Error('The project file contains an invalid project cover.');
    }
  }
}

async function validateProjectBackupImages(data) {
  const externalImages = [];
  for (const asset of collectProjectBackupImages(data)) {
    if (asset.source.startsWith('data:image/')) {
      try {
        await loadProjectBackupImage(asset.source, [...asset.labels].join(', '));
      } catch (error) {
        throw new Error(`The project file contains an invalid embedded image: ${error instanceof Error ? error.message : 'image could not be read'}`);
      }
    } else if (validImageSource(asset.source)) {
      externalImages.push(asset);
    } else {
      throw new Error(`The project file contains an unsupported image reference: ${[...asset.labels].join(', ')}.`);
    }
  }
  return externalImages;
}

async function exportProjectFile(projectId) {
  const project = projects.find((entry) => entry.id === projectId);
  if (!project) {
    showToast('This project is no longer available to export.');
    return;
  }
  try {
    const { data, imageCount, imageBytes, warnings } = await preparePortableProjectData(getProjectBackupData(projectId));
    const bundle = {
      format: 'FictionTales-project',
      version: 1,
      exportedAt: new Date().toISOString(),
      project,
      data,
    };
    const content = JSON.stringify(bundle, null, 2);
    if (new Blob([content]).size > MAX_PROJECT_FILE_BYTES) {
      throw new Error('The project file exceeds the 100 MB limit. Reduce the size of its referenced images and try again.');
    }
    downloadFile(`FictionTales-${safeFilename(project.name)}.project.json`,
      content, 'application/json;charset=utf-8');
    const imageWarning = warnings.length
      ? ` ${warnings.length} image reference${warnings.length === 1 ? '' : 's'} could not be embedded and remain linked to their original URLs: ${warnings.join(' | ')}`
      : '';
    showToast(`“${project.name}” exported with its project data and ${imageCount} embedded image${imageCount === 1 ? '' : 's'} (${Math.ceil(imageBytes / 1024)} KB).${imageWarning}`);
  } catch (error) {
    console.error('FictionTale could not export this project.', error);
    showToast(error instanceof Error ? error.message : 'Project export failed. Check browser download permissions and try again.');
  }
}

function uniqueImportedProjectName(name, existingProjects = projects) {
  const existingNames = new Set(existingProjects.map((project) => project.name.toLowerCase()));
  if (!existingNames.has(name.toLowerCase())) return name;
  let suffix = ' (imported)';
  let candidate = `${name.slice(0, 80 - suffix.length)}${suffix}`;
  let index = 2;
  while (existingNames.has(candidate.toLowerCase())) {
    suffix = ` (imported ${index})`;
    candidate = `${name.slice(0, 80 - suffix.length)}${suffix}`;
    index += 1;
  }
  return candidate;
}

async function removeImportedProjectData(projectId, keys) {
  try {
    let removed = true;
    for (const key of keys) {
      if (!removeUnscopedStorage(key)) removed = false;
    }
    await projectStorage.flush();
    for (const key of keys) {
      if (!await projectStorage.verify(key, undefined)) removed = false;
    }
    if (!removed) console.error(`FictionTale could not fully roll back imported project "${projectId}".`);
    return removed;
  } catch (error) {
    console.error(`FictionTale could not verify rollback for imported project "${projectId}".`, error);
    return false;
  }
}

async function importProjectFile(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  let importedProjectId = '';
  const writtenKeys = [];
  try {
    if (file.size > MAX_PROJECT_FILE_BYTES) {
      throw new Error('Choose a project file that is 100 MB or smaller.');
    }
    const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
    if (parsed?.format === 'FictionTales-library-backup') {
      await importProjectLibraryBackup(parsed);
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
      || parsed.format !== 'FictionTales-project' || parsed.version !== 1
      || !parsed.project || typeof parsed.project !== 'object' || Array.isArray(parsed.project)
      || !parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
      throw new Error('This is not a supported FictionTale project file.');
    }
    const [sourceProject] = normalizeProjects([parsed.project]);
    if (!sourceProject) throw new Error('The project file does not contain valid project details.');
    if (projects.length >= 500) throw new Error('Your project library is full. Archive or delete a project before importing another.');
    const updates = [];
    const seenKeys = new Set();
    const preservedExtensions = Object.create(null);
    const addPreservedExtension = (suffix, value) => {
      if (Object.prototype.hasOwnProperty.call(preservedExtensions, suffix)) {
        throw new Error('The project file contains duplicate unrecognized data sections.');
      }
      preservedExtensions[suffix] = value;
    };
    for (const [suffix, value] of Object.entries(parsed.data)) {
      const key = normalizeProjectFileDataKey(suffix);
      if (key === PROJECT_EXTENSIONS_KEY) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          throw new Error('The project file contains invalid preserved extension data.');
        }
        Object.entries(value).forEach(([extensionSuffix, extensionValue]) => (
          addPreservedExtension(extensionSuffix, extensionValue)
        ));
      } else if (PROJECT_DATA_STORAGE_KEYS.has(key)) {
        if (seenKeys.has(key)) {
          throw new Error('The project file contains duplicate versions of the same project data.');
        }
        seenKeys.add(key);
        updates.push([key, value]);
      } else {
        addPreservedExtension(suffix, value);
      }
    }
    validateProjectBackupDataTypes(Object.fromEntries(updates));
    if (Object.keys(preservedExtensions).length) {
      updates.push([PROJECT_EXTENSIONS_KEY, preservedExtensions]);
    }
    const importedData = new Map(updates);
    const importedCastGroups = importedData.get(`${STORAGE_PREFIX}cast-groups.v1`);
    if (importedCastGroups !== undefined
      && !validateCastGroupRecords(importedCastGroups, importedData.get(`${STORAGE_PREFIX}characters.v1`))) {
      throw new Error('The project file contains invalid cast groups or character references.');
    }
    const sceneData = importedData.get(CINEMA_SCENES_KEY);
    if (sceneData !== undefined) validateProjectSceneBackup(sceneData);
    const externalImages = await validateProjectBackupImages(Object.fromEntries(
      [...importedData].map(([key, value]) => [key.slice(STORAGE_PREFIX.length), value]),
    ));

    importedProjectId = `project-${createId()}`;
    while (projects.some((project) => project.id === importedProjectId)) {
      importedProjectId = `project-${createId()}`;
    }
    const sceneDataIndex = updates.findIndex(([key]) => key === CINEMA_SCENES_KEY);
    if (sceneDataIndex >= 0) {
      const [key, organizations] = updates[sceneDataIndex];
      if (organizations && typeof organizations === 'object' && !Array.isArray(organizations)) {
        updates[sceneDataIndex] = [key, Object.fromEntries(Object.entries(organizations).map(([storyId, organization]) => (
          organization && typeof organization === 'object' && !Array.isArray(organization)
            ? [storyId, { ...organization, projectId: importedProjectId }]
            : [storyId, organization]
        )))];
      }
    }
    const now = new Date().toISOString();
    const importedProject = {
      ...sourceProject,
      id: importedProjectId,
      name: uniqueImportedProjectName(sourceProject.name),
      createdAt: sourceProject.createdAt || now,
      updatedAt: now,
      lastOpenedAt: '',
      archivedAt: '',
    };

    for (const [key, value] of updates) {
      const scopedKey = projectStorageKey(importedProjectId, key);
      if (!writeUnscopedStorage(scopedKey, value)) {
        throw new Error('Could not import the full project. Check browser storage space and try again.');
      }
      writtenKeys.push(scopedKey);
    }
    await projectStorage.flush();
    const verified = await Promise.all(updates.map(([key, value]) => (
      projectStorage.verify(projectStorageKey(importedProjectId, key), value)
    )));
    if (!verified.every(Boolean)) {
      throw new Error('Project data could not be verified after import. The project was not added to your library.');
    }
    if (!saveProjectList([...projects, importedProject])) {
      throw new Error('The project data was imported, but its library entry could not be saved.');
    }
    const importDetails = [];
    if (Object.keys(preservedExtensions).length) importDetails.push('unrecognized data was preserved for compatibility');
    if (externalImages.length) {
      importDetails.push(`${externalImages.length} image reference${externalImages.length === 1 ? ' remains' : 's remain'} external and may be unavailable`);
    }
    showToast(importDetails.length
      ? `“${importedProject.name}” imported; ${importDetails.join('; ')}.`
      : `“${importedProject.name}” imported with its saved progress, drafts, scenes, and images.`);
  } catch (error) {
    if (importedProjectId && writtenKeys.length) {
      const removed = await removeImportedProjectData(importedProjectId, writtenKeys);
      if (!removed) {
        showToast('Import failed, and some temporary project data could not be removed. Check browser storage.');
        return;
      }
    }
    showToast(error instanceof Error ? error.message : 'Project import failed. Check that the file is valid.');
  } finally {
    input.value = '';
  }
}

const SAMPLE_PROJECT_DEFINITIONS = {
  brinewake: {
    name: 'Sample: The Lanterns of Brinewake',
    description: 'Mara’s inherited tide chart leads her toward a harbor hidden beneath the spring tide—and a family secret.',
    genre: 'Coastal fantasy · Mystery',
    tags: ['Sample project', 'Fantasy', 'Mystery'],
    characters: [
      {
        key: 'mara', name: 'Mara Venn', role: 'Coastal cartographer', pronouns: 'she / her', age: '29', species: 'Human',
        description: 'A meticulous mapmaker who trusts coastlines more than promises.',
        traits: ['observant', 'patient', 'stubborn'],
        story: 'Mara returned to Brinewake after receiving a chart in her late mother’s handwriting. The map shows a harbor that does not exist at low tide.',
        goal: 'Find the vanished harbor before the spring storms.',
        fear: 'That the chart is accurate—and that her mother knew why.',
        voice: '“A map is a promise. Someone has to check the shoreline.”',
        accent: '#4385e8',
      },
      {
        key: 'iven', name: 'Iven Pell', role: 'Harbor tidekeeper', pronouns: 'they / them', age: '34', species: 'Human',
        description: 'A practical tidekeeper who can read the harbor by sound and smell.',
        traits: ['steady', 'wry', 'protective'],
        story: 'Iven has kept Brinewake’s tide records for years and remembers the night Mara’s mother stopped charting the eastern shoals.',
        goal: 'Keep the harbor safe while helping Mara test the chart.',
        fear: 'That an old mistake will put the town in danger again.',
        accent: '#3d998d',
      },
      {
        key: 'ori', name: 'Ori Sable', role: 'Lighthouse apprentice', pronouns: 'he / him', age: '19', species: 'Human',
        description: 'A curious apprentice who notices that the lighthouse beam bends toward the open water.',
        traits: ['curious', 'earnest', 'resourceful'],
        goal: 'Earn a keeper’s place at the lighthouse.',
        fear: 'Being sent away before he can prove what he saw.',
        accent: '#ba8452',
      },
    ],
    castGroups: [
      { name: 'Main Characters', members: ['mara'] },
      { name: 'Side Characters', members: ['iven', 'ori'] },
      { name: 'Background Characters', members: [] },
    ],
    places: [
      {
        key: 'brinewake', name: 'Brinewake Harbor', kind: 'city',
        summary: 'A tide-bound port built around a lighthouse that never goes dark.',
        description: 'Salt-stained warehouses ring the old harbor. At the lowest tides, a line of black stones appears beyond the eastern breakwater.',
        atmosphere: 'Fog bells, wet rope, and the smell of rain on warm stone.',
        tags: ['coastal', 'mystery'], characterKeys: ['mara', 'iven', 'ori'],
      },
      {
        key: 'bell-house', name: 'Old Bell House', kind: 'building',
        summary: 'The shuttered chart room where Mara’s mother kept her tide records.',
        description: 'A narrow room above the western quay, lined with tide marks and cabinets that still smell of cedar.',
        tags: ['maps', 'family'], characterKeys: ['mara', 'iven'],
      },
    ],
    worldEntries: [
      {
        name: 'The Low-Tide Chart', category: 'artifact',
        summary: 'An inherited chart whose ink shifts when seawater touches it.',
        description: 'A second harbor appears only during the lowest spring tides. Its marks match the black stones beyond Brinewake’s eastern breakwater.',
        details: 'Mara’s mother left one note in the margin: “Do not follow the lights alone.”',
        tags: ['map', 'tide', 'mystery'],
      },
    ],
    series: {
      name: 'The Brinewake Maps',
      summary: 'A coastal fantasy mystery about maps, memory, and the people who make a home by the sea.',
      events: [
        { title: 'The road appears', chapter: 'Chapter 1 · The Wrong Shore', description: 'Black stones surface beyond the breakwater.' },
        { title: 'A light below the water', chapter: 'Chapter 2 · The Bell Underwater', description: 'The chart reveals a second lighthouse.' },
      ],
    },
    story: {
      title: 'The Harbor That Wasn’t There',
      summary: 'A mapmaker discovers a vanished harbor appearing on her inherited chart.',
      setting: 'Brinewake Harbor',
      text: '## Chapter 1 · The Wrong Shore\n\nMara found the harbor on a map that had been blank the night before.\n\nAt dawn, the tide pulled away from Brinewake and left a road of black stones pointing east. The lighthouse bell rang once, though no one had touched it. Iven checked the tide ledger; the water was falling on the wrong schedule.\n\nMara folded the chart into her coat and went to find out where the road ended.\n\n## Chapter 2 · The Bell Underwater\n\nThe stones led them to a bell tower beneath the surface, its bronze mouth full of pale light. Ori swore the lighthouse beam had turned to watch them.\n\nOn the chart, a new line appeared in her mother’s handwriting: “Bring the light home before the tide turns.”',
      tags: ['coastal fantasy', 'mystery'],
      wordGoal: 12000,
      characters: ['mara', 'iven', 'ori'],
      places: ['brinewake', 'bell-house'],
      chapters: [
        { title: 'Chapter 1 · The Wrong Shore', summary: 'Mara and Iven follow a newly revealed road beyond the breakwater.', status: 'draft', pov: 'mara', place: 'brinewake', timelinePoint: 'Spring tide · dawn' },
        { title: 'Chapter 2 · The Bell Underwater', summary: 'A submerged tower changes what Mara believes about her mother’s chart.', status: 'draft', pov: 'mara', place: 'bell-house', timelinePoint: 'Spring tide · morning' },
      ],
    },
    outline: [
      { act: 1, title: 'Follow the black stones', summary: 'Mara and Iven reach the vanished harbor before the rising tide covers the road.', chapter: 'Chapter 1 · The Wrong Shore' },
      { act: 1, title: 'Read the bell tower', summary: 'Ori spots a second light and the chart reveals a warning from Mara’s mother.', chapter: 'Chapter 2 · The Bell Underwater' },
    ],
  },
  table: {
    name: 'Sample: A Place at the Table',
    description: 'A student cook and her neighbors work together to keep their community kitchen open through a difficult year.',
    genre: 'Realistic Fiction',
    tags: ['Sample project', 'Realistic fiction', 'Community'],
    characters: [
      {
        key: 'nia', name: 'Nia Brooks', role: 'Student and kitchen volunteer', pronouns: 'she / her', age: '17', species: 'Human',
        description: 'A thoughtful student who experiments with recipes when she needs time to think.',
        traits: ['determined', 'observant', 'impatient'],
        story: 'Nia has spent Saturdays at Maple Street Kitchen since she was little. This year, school and family responsibilities are pulling her in different directions.',
        goal: 'Organize a neighborhood supper that shows how much the kitchen means to people.',
        fear: 'That asking for help will make everyone’s burdens heavier.',
        voice: '“If we’re going to do this, let’s make enough for everyone.”',
        accent: '#d07852',
      },
      {
        key: 'lou', name: 'Lou Alvarez', role: 'Kitchen coordinator', pronouns: 'he / him', age: '62', species: 'Human',
        description: 'A patient coordinator who remembers the names and favorite meals of every regular.',
        traits: ['warm', 'practical', 'private'],
        story: 'Lou took over the weekly meal program after retiring from the city bus service. He has kept the kitchen running by solving problems one small favor at a time.',
        goal: 'Make sure the neighborhood can keep meeting even if the building changes hands.',
        fear: 'That the kitchen will close before anyone has time to say goodbye.',
        accent: '#648e6b',
      },
      {
        key: 'tessa', name: 'Tessa Grant', role: 'Student photographer', pronouns: 'she / her', age: '18', species: 'Human',
        description: 'A quiet photographer who is more comfortable documenting a moment than joining it.',
        traits: ['creative', 'careful', 'loyal'],
        goal: 'Make a photo wall that helps the kitchen tell its own story.',
        fear: 'That people will see her work as an assignment instead of an invitation.',
        accent: '#7c79b5',
      },
    ],
    castGroups: [
      { name: 'Main Characters', members: ['nia'] },
      { name: 'Side Characters', members: ['lou', 'tessa'] },
      { name: 'Background Characters', members: [] },
    ],
    places: [
      {
        key: 'kitchen', name: 'Maple Street Kitchen', kind: 'building',
        summary: 'A neighborhood kitchen where a weekly meal brings different generations together.',
        description: 'The old storefront has a narrow galley kitchen, mismatched tables, and a noticeboard covered with handwritten recipes.',
        atmosphere: 'Warm bread, clattering dishes, and people calling hello from the doorway.',
        tags: ['community', 'food'], characterKeys: ['nia', 'lou', 'tessa'],
      },
      {
        key: 'hall', name: 'Eastbank Community Hall', kind: 'building',
        summary: 'A multipurpose room used for meetings, classes, and neighborhood celebrations.',
        description: 'The hall sits across from the kitchen and has a small stage, folding chairs, and a long table near the windows.',
        tags: ['neighborhood', 'events'], characterKeys: ['nia', 'tessa'],
      },
    ],
    worldEntries: [
      {
        name: 'Maple Street Meal Circle', category: 'faction',
        summary: 'Neighbors who share the work of planning and serving a weekly community meal.',
        description: 'The group started with a borrowed stove and a rotating list of volunteers. Everyone contributes what they can: ingredients, time, a recipe, or a chair.',
        details: 'The kitchen’s future is uncertain, but the meal circle has begun collecting stories and recipes to decide what they want to preserve.',
        tags: ['community', 'volunteers'],
      },
    ],
    series: null,
    story: {
      title: 'The Friday Dinner',
      summary: 'Nia discovers that saving a community kitchen starts with listening to the people who use it.',
      setting: 'Maple Street Kitchen',
      text: '## Chapter 1 · The Notice\n\nThe notice was taped to the kitchen door between the lunch menu and a flyer for free guitar lessons. Nia read it twice: the building’s lease would not be renewed in the fall.\n\nLou kept chopping carrots. “We have until September,” he said, as if naming a date could make it smaller. Nia looked at the tables filling with neighbors and began counting how many people had found a place here.\n\n## Chapter 2 · Two Extra Chairs\n\nTessa brought her camera and asked everyone for a recipe that reminded them of home. At first, people offered quick answers. Then Lou set two extra chairs by the window, and the stories began to last longer than the meal.\n\nNia wrote the recipes on the back of the supper sign-up sheet. It was not a plan to save the building yet. It was a way to ask what the kitchen should become next.',
      tags: ['realistic fiction', 'community', 'coming of age'],
      wordGoal: 18000,
      characters: ['nia', 'lou', 'tessa'],
      places: ['kitchen', 'hall'],
      chapters: [
        { title: 'Chapter 1 · The Notice', summary: 'Nia learns the kitchen may close and sees how many neighbors rely on it.', status: 'draft', pov: 'nia', place: 'kitchen', timelinePoint: 'Late summer · Monday' },
        { title: 'Chapter 2 · Two Extra Chairs', summary: 'A recipe-sharing supper gives the neighbors room to tell their stories.', status: 'draft', pov: 'nia', place: 'hall', timelinePoint: 'Late summer · Friday' },
      ],
    },
    outline: [
      { act: 1, title: 'Find out what matters', summary: 'Nia listens to kitchen regulars before deciding what kind of help to ask for.', chapter: 'Chapter 2 · Two Extra Chairs' },
      { act: 2, title: 'Make a shared plan', summary: 'The meal circle tests a new schedule and gathers the community’s ideas.', chapter: 'Chapter 2 · Two Extra Chairs' },
    ],
  },
  'copper-pass': {
    name: 'Sample: Beyond the Copper Pass',
    description: 'A small expedition crosses a remote mountain route to deliver a beacon and find a missing field team.',
    genre: 'Adventure Fiction',
    tags: ['Sample project', 'Adventure fiction', 'Expedition'],
    characters: [
      {
        key: 'ava', name: 'Ava Quill', role: 'Field engineer', pronouns: 'she / her', age: '31', species: 'Human',
        description: 'A field engineer who plans carefully but knows when a plan has to change.',
        traits: ['resourceful', 'direct', 'curious'],
        story: 'Ava joined the survey team to repair remote relay stations. When their scheduled check-in never arrives, she volunteers to lead the supply crossing.',
        goal: 'Reach the northern station with the replacement beacon and bring the team home.',
        fear: 'That a small delay will leave someone out of reach when they need help.',
        voice: '“We check the route, we check each other, and then we move.”',
        accent: '#5487a9',
      },
      {
        key: 'malik', name: 'Malik Okafor', role: 'Radio technician', pronouns: 'he / him', age: '28', species: 'Human',
        description: 'A patient radio technician who can make old equipment useful again.',
        traits: ['calm', 'inventive', 'humorous'],
        story: 'Malik has maintained the expedition’s communications gear through two seasons of rough weather and unreliable power.',
        goal: 'Restore a clear signal between the field stations.',
        fear: 'That the team will mistake silence for safety.',
        accent: '#a47b43',
      },
      {
        key: 'tenzin', name: 'Tenzin Dorje', role: 'Mountain guide', pronouns: 'they / them', age: '36', species: 'Human',
        description: 'A local guide who knows the old pass markers and the people who maintain them.',
        traits: ['measured', 'generous', 'decisive'],
        story: 'Tenzin learned the Copper Pass from their aunt, who taught them to treat every marker as a message from someone who came through before.',
        goal: 'Lead the team safely and make sure the route remains open to the villages on both sides.',
        fear: 'That outsiders will take the route’s knowledge without sharing responsibility for it.',
        accent: '#6f8c66',
      },
    ],
    castGroups: [
      { name: 'Main Characters', members: ['ava'] },
      { name: 'Side Characters', members: ['malik', 'tenzin'] },
      { name: 'Background Characters', members: [] },
    ],
    places: [
      {
        key: 'northwind', name: 'Northwind Field Station', kind: 'building',
        summary: 'A weather station and supply depot at the edge of the high-country route.',
        description: 'The station has a radio room, a shared kitchen, and a wall of route maps annotated by the crews who pass through.',
        atmosphere: 'Wind against the shutters, warm tea, and the steady click of the weather instruments.',
        tags: ['expedition', 'communications'], characterKeys: ['ava', 'malik', 'tenzin'],
      },
      {
        key: 'pass', name: 'The Copper Pass', kind: 'region',
        summary: 'A high route marked by copper-colored stones and small shelters.',
        description: 'The pass links two valleys. Its waypoints are maintained by nearby communities and recorded in a shared route ledger.',
        tags: ['mountains', 'route'], characterKeys: ['ava', 'tenzin'],
      },
    ],
    worldEntries: [
      {
        name: 'Northstar Relay Beacon', category: 'system',
        summary: 'A portable relay unit that links the field stations across the mountain route.',
        description: 'The beacon can store short messages when the signal drops and forward them when a station comes back into range.',
        details: 'The replacement unit is lighter than the old model but needs a clear view of the northern ridge to reach the remote station.',
        tags: ['technology', 'communications'],
      },
    ],
    series: {
      name: 'The Meridian Expeditions',
      summary: 'An adventure series about field teams, shared knowledge, and the routes that connect remote places.',
      events: [
        { title: 'The northern station misses check-in', chapter: 'Chapter 1 · The Last Signal', description: 'Ava’s team prepares to cross the pass with a replacement beacon.' },
        { title: 'The relay comes back to life', chapter: 'Chapter 2 · Markers in the Snow', description: 'A repaired waypoint carries the first message from the missing crew.' },
      ],
    },
    story: {
      title: 'The Last Signal',
      summary: 'A field team crosses the Copper Pass to reconnect a remote station and locate its crew.',
      setting: 'The Copper Pass',
      text: '## Chapter 1 · The Last Signal\n\nThe northern station missed its check-in by six minutes. Malik tried the backup frequency, then the old hand-cranked set. All he heard was a burst of static and three short tones.\n\nAva packed the replacement beacon while Tenzin checked the route ledger. The pass was open, but the weather window was narrow. They agreed to travel together, leave a note at every shelter, and turn back if the next waypoint was not clear.\n\n## Chapter 2 · Markers in the Snow\n\nThe first marker stood exactly where the ledger said it would, its copper face polished by years of gloved hands. Beneath it, someone had tucked a strip of waterproof paper with the northern crew’s station code.\n\nMalik connected the beacon. A small green light blinked once, then again. The reply was faint, but it was a reply—and it came from the other side of the ridge.',
      tags: ['adventure', 'expedition', 'teamwork'],
      wordGoal: 22000,
      characters: ['ava', 'malik', 'tenzin'],
      places: ['northwind', 'pass'],
      chapters: [
        { title: 'Chapter 1 · The Last Signal', summary: 'A missed check-in sends Ava’s team toward the northern station.', status: 'draft', pov: 'ava', place: 'northwind', timelinePoint: 'Day 1 · morning' },
        { title: 'Chapter 2 · Markers in the Snow', summary: 'The team finds a message at the first waypoint and restores the relay.', status: 'draft', pov: 'malik', place: 'pass', timelinePoint: 'Day 1 · afternoon' },
      ],
    },
    outline: [
      { act: 1, title: 'Pack for the crossing', summary: 'The team reviews the route ledger, checks the beacon, and agrees on safe turn-back points.', chapter: 'Chapter 1 · The Last Signal' },
      { act: 2, title: 'Follow the waypoint notes', summary: 'A message at the first shelter gives the team a new lead on the missing crew.', chapter: 'Chapter 2 · Markers in the Snow' },
    ],
  },
};

function openSampleProjectPicker() {
  if (!document.body.classList.contains('project-library-active')) openProjectLibrary();
  const panel = document.querySelector('#sample-project-picker');
  panel.classList.remove('hidden');
  document.querySelector('#project-sample-open').setAttribute('aria-expanded', 'true');
  panel.scrollIntoView({ behavior: getMotionScrollBehavior(), block: 'start' });
  focusViewHeading(document.querySelector('#sample-project-picker-title'));
}

function toggleSampleProjectPicker() {
  if (!document.body.classList.contains('project-library-active')) {
    openSampleProjectPicker();
    return;
  }
  const panel = document.querySelector('#sample-project-picker');
  const isOpening = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !isOpening);
  document.querySelector('#project-sample-open').setAttribute('aria-expanded', String(isOpening));
  if (isOpening) {
    panel.scrollIntoView({ behavior: getMotionScrollBehavior(), block: 'start' });
    focusViewHeading(document.querySelector('#sample-project-picker-title'));
  } else {
    document.querySelector('#project-sample-open').focus();
  }
}

async function createSampleProject(sampleId) {
  const template = SAMPLE_PROJECT_DEFINITIONS[sampleId];
  if (!template) {
    showToast('Choose one of the available sample projects and try again.');
    return;
  }
  if (projects.length >= 500) {
    showToast('Your project library is full. Archive or delete a project before adding a sample.');
    return;
  }

  const now = new Date().toISOString();
  const storyId = createId();
  const projectId = `project-${createId()}`;
  const characterIds = new Map();
  const characters = template.characters.map(({ key, ...record }) => {
    const id = createId();
    characterIds.set(key, id);
    return normalizeCharacter({ ...record, id, updatedAt: now });
  }).filter(Boolean);
  const characterIdFor = (key) => characterIds.get(key) || '';
  const placeIds = new Map();
  const places = template.places.map(({ key, characterKeys = [], ...record }) => {
    const id = createId();
    placeIds.set(key, id);
    return normalizePlace({
      ...record,
      id,
      characterIds: characterKeys.map(characterIdFor),
      updatedAt: now,
    });
  }).filter(Boolean);
  const worldEntries = template.worldEntries.map((record) => normalizeWorldEntry({
    ...record,
    id: createId(),
    updatedAt: now,
  })).filter(Boolean);
  const seriesId = template.series ? createId() : '';
  const storyChapters = template.story.chapters;
  const normalizedStory = normalizeImportedStory({
    id: storyId,
    title: template.story.title,
    text: template.story.text,
    summary: template.story.summary,
    setting: template.story.setting,
    kind: 'story',
    progress: 'drafting',
    wordGoal: template.story.wordGoal,
    seriesId,
    seriesOrder: 1,
    characterIds: template.story.characters.map(characterIdFor),
    placeIds: template.story.places.map((key) => placeIds.get(key) || ''),
    chapterPlaces: storyChapters.map((chapter) => ({
      chapter: chapter.title,
      placeId: placeIds.get(chapter.place) || '',
    })),
    chapterMeta: storyChapters.map((chapter) => ({
      title: chapter.title,
      summary: chapter.summary,
      status: chapter.status,
      povCharacterId: characterIdFor(chapter.pov),
      timelinePoint: chapter.timelinePoint,
      updatedAt: now,
    })),
    tags: template.story.tags,
    updatedAt: now,
  });
  const story = normalizedStory && !normalizedStory.isDraft
    ? Object.fromEntries(Object.entries(normalizedStory).filter(([key]) => key !== 'isDraft'))
    : null;
  const series = template.series ? normalizeBookSeries([{
    id: seriesId,
    name: template.series.name,
    summary: template.series.summary,
    characterIds: template.story.characters.map(characterIdFor),
    placeIds: template.story.places.map((key) => placeIds.get(key) || ''),
    events: template.series.events.map((event) => ({
      id: createId(),
      title: event.title,
      bookId: storyId,
      chapter: event.chapter,
      description: event.description,
    })),
    updatedAt: now,
  }]) : [];
  const castGroups = template.castGroups.map((group) => ({
    id: `cast-${createId()}`,
    name: group.name,
    characterIds: group.members.map(characterIdFor),
    collapsed: false,
  }));
  if (characters.length !== template.characters.length || places.length !== template.places.length
    || worldEntries.length !== template.worldEntries.length || !story
    || (template.series && !series.length) || !validateCastGroupRecords(castGroups, characters)) {
    showToast('The sample project could not be prepared. Your existing projects were not changed.');
    return;
  }

  const project = {
    id: projectId,
    name: uniqueImportedProjectName(template.name),
    description: template.description,
    genre: template.genre,
    tags: template.tags,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    archivedAt: '',
  };
  const data = {
    characters,
    stories: [story],
    'book-series': series,
    'cast-groups': castGroups,
    places,
    'world-entries': worldEntries,
    planning: {
      events: [],
      moodboards: [],
      outline: template.outline.map((item) => ({
        ...item,
        id: createId(),
        storyId,
        createdAt: now,
      })),
    },
  };
  const writtenKeys = [];
  const previousActiveProjectId = readUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY, '');
  const previousProjects = projects;
  let activeProjectChanged = false;
  try {
    for (const [suffix, value] of Object.entries(data)) {
      const key = `${STORAGE_PREFIX}${suffix}.v1`;
      if (!PROJECT_DATA_STORAGE_KEYS.has(key)) throw new Error('Sample project data is not supported.');
      const scopedKey = projectStorageKey(projectId, key);
      if (!writeUnscopedStorage(scopedKey, value)) {
        throw new Error('Could not save the sample project. Check your browser storage space.');
      }
      writtenKeys.push(scopedKey);
    }
    await projectStorage.flush();
    const verified = await Promise.all(Object.entries(data).map(([suffix, value]) => (
      projectStorage.verify(projectStorageKey(projectId, `${STORAGE_PREFIX}${suffix}.v1`), value)
    )));
    if (!verified.every(Boolean)) throw new Error('The sample project could not be verified and was not added.');
    if (!writeUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY, projectId)) {
      throw new Error('The sample project was saved but could not be opened.');
    }
    activeProjectChanged = true;
    if (!saveProjectList([...projects, project])) {
      throw new Error('The sample project could not be added to your library.');
    }
    activeProjectId = projectId;
    projectNavigationPending = true;
    window.history.pushState(null, '', '#studio');
    window.location.reload();
  } catch (error) {
    let rollbackMessage = '';
    if (projects.some((entry) => entry.id === projectId)) {
      if (!writeUnscopedStorage(PROJECTS_STORAGE_KEY, previousProjects)) {
        showToast('The sample project was created but could not be rolled back. It remains in your project library.');
        return;
      }
      projects = previousProjects;
      renderProjectLibrary();
    }
    if (activeProjectChanged) {
      const restored = previousActiveProjectId
        ? writeUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY, previousActiveProjectId)
        : removeUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY);
      if (!restored) rollbackMessage = 'The sample project could not be opened, and the previous active project could not be restored.';
    }
    const removed = await removeImportedProjectData(projectId, writtenKeys);
    if (!removed) {
      showToast('The sample project could not be added, and some temporary data could not be removed. Check browser storage.');
      return;
    }
    showToast(rollbackMessage || (error instanceof Error ? error.message : 'The sample project could not be created.'));
  }
}

function projectDateLabel(value, fallback = 'Not opened yet') {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

function projectStats(projectId) {
  const readProject = (key, fallback) => readUnscopedStorage(projectStorageKey(projectId, key), fallback);
  const characters = readProject(STORAGE_KEY, []);
  const stories = readProject(STORIES_STORAGE_KEY, []);
  const drafts = readProject(STORY_DRAFTS_KEY, {});
  const places = readProject(PLACES_STORAGE_KEY, []);
  const worldEntries = readProject(WORLD_ENTRIES_STORAGE_KEY, []);
  const savedIds = new Set(Array.isArray(stories) ? stories.map((story) => story.id) : []);
  const draftCount = drafts && typeof drafts === 'object'
    ? Object.values(drafts).filter((draft) => draft && !savedIds.has(draft.id)).length
    : 0;
  return {
    stories: (Array.isArray(stories) ? stories.length : 0) + draftCount,
    characters: Array.isArray(characters) ? characters.length : 0,
    places: Array.isArray(places) ? places.length : 0,
    worldEntries: Array.isArray(worldEntries) ? worldEntries.length : 0,
    coverImage: readProject(PROJECT_COVER_STORAGE_KEY, ''),
  };
}

function createProjectCard(project, archived = false) {
  const card = document.createElement('article');
  card.className = `project-card${project.id === activeProjectId ? ' is-current-project' : ''}`;
  const top = document.createElement('div');
  top.className = 'project-card-top';
  const label = document.createElement('span');
  label.className = 'project-card-type';
  label.textContent = project.id === activeProjectId ? 'CURRENT PROJECT' : 'WRITING PROJECT';
  const date = document.createElement('time');
  date.textContent = archived
    ? `Archived ${projectDateLabel(project.archivedAt)}`
    : `Opened ${projectDateLabel(project.lastOpenedAt, 'Not yet opened')}`;
  date.dateTime = archived ? project.archivedAt : project.lastOpenedAt;
  top.append(label, date);
  const title = document.createElement('h3');
  title.textContent = project.name;
  const description = document.createElement('p');
  description.className = 'project-card-description';
  description.textContent = project.description || 'A new world begins here.';
  const stats = document.createElement('p');
  stats.className = 'project-card-stats';
  const projectSummary = projectStats(project.id);
  stats.textContent = [
    `${projectSummary.stories} stories`,
    `${projectSummary.characters} characters`,
    `${projectSummary.places} places`,
    `${projectSummary.worldEntries} world entries`,
  ].join(' · ');
  const genre = document.createElement('p');
  genre.className = 'project-card-genre';
  genre.textContent = project.genre ? `Genre · ${project.genre}` : '';
  const tags = document.createElement('div');
  tags.className = 'project-card-tags';
  project.tags.forEach((value) => {
    const tag = document.createElement('span');
    tag.textContent = value;
    tags.append(tag);
  });
  const actions = document.createElement('div');
  actions.className = 'project-card-actions';
  const openButton = document.createElement('button');
  openButton.className = 'button project-card-open';
  openButton.type = 'button';
  openButton.dataset.projectAction = 'open';
  openButton.dataset.projectId = project.id;
  openButton.textContent = 'Open workspace';
  openButton.setAttribute('aria-label', `Open ${project.name} workspace`);
  const archiveButton = document.createElement('button');
  archiveButton.className = 'project-card-archive';
  archiveButton.type = 'button';
  archiveButton.dataset.projectAction = archived ? 'restore' : 'archive';
  archiveButton.dataset.projectId = project.id;
  archiveButton.textContent = archived ? 'Restore' : 'Archive';
  archiveButton.setAttribute('aria-label', `${archived ? 'Restore' : 'Archive'} ${project.name}`);
  const exportButton = document.createElement('button');
  exportButton.className = 'project-card-export';
  exportButton.type = 'button';
  exportButton.dataset.projectAction = 'export';
  exportButton.dataset.projectId = project.id;
  exportButton.textContent = 'Save project file';
  exportButton.setAttribute('aria-label', `Save or export ${project.name} with its progress`);
  if (archived) {
    const deleteButton = document.createElement('button');
    deleteButton.className = 'project-card-delete';
    deleteButton.type = 'button';
    deleteButton.dataset.projectAction = 'delete';
    deleteButton.dataset.projectId = project.id;
    deleteButton.textContent = 'Delete permanently';
    deleteButton.setAttribute('aria-label', `Permanently delete ${project.name}`);
    actions.append(archiveButton, exportButton, deleteButton);
  } else {
    actions.append(openButton, exportButton, archiveButton);
  }
  if (projectSummary.coverImage && validImageSource(projectSummary.coverImage)) {
    const cover = document.createElement('img');
    cover.className = 'project-card-cover';
    cover.alt = '';
    setImageSource(cover, projectSummary.coverImage, () => cover.classList.add('hidden'));
    card.append(cover);
  }
  card.append(top, title, description);
  if (project.genre) card.append(genre);
  card.append(stats);
  if (project.tags.length) card.append(tags);
  card.append(actions);
  return card;
}

function renderProjectCards(container, entries, archived = false) {
  container.replaceChildren(...entries.map((project) => createProjectCard(project, archived)));
}

function renderProjectLibrary() {
  const activeGrid = document.querySelector('#project-active-grid');
  if (!activeGrid) return;
  const search = document.querySelector('#project-search').value.trim().toLowerCase();
  const sortBy = document.querySelector('#project-sort').value;
  const matchesSearch = (project) => !search
    || [project.name, project.description, project.genre, ...project.tags].join(' ').toLowerCase().includes(search);
  const active = projects.filter((project) => !project.archivedAt && matchesSearch(project));
  const archived = projects.filter((project) => project.archivedAt && matchesSearch(project));
  const sortProjects = (entries) => [...entries].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    if (sortBy === 'created') return (b.createdAt || '').localeCompare(a.createdAt || '');
    if (sortBy === 'updated') return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    return (b.lastOpenedAt || '').localeCompare(a.lastOpenedAt || '');
  });
  const sortedActive = sortProjects(active);
  const recent = [...active].filter((project) => project.lastOpenedAt)
    .sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt)).slice(0, 3);
  const recentGrid = document.querySelector('#project-recent-grid');
  renderProjectCards(recentGrid, recent);
  document.querySelector('#project-recent-empty').classList.toggle('hidden', recent.length > 0);
  renderProjectCards(activeGrid, sortedActive);
  document.querySelector('#project-active-count').textContent = `(${active.length})`;
  const empty = document.querySelector('#project-empty');
  empty.classList.toggle('hidden', active.length > 0);
  if (!active.length) {
    const title = empty.querySelector('h3');
    const description = empty.querySelector('p');
    title.textContent = search ? 'No matching projects.' : 'Your next story starts here.';
    description.textContent = search
      ? 'Try another search or clear the search field.'
      : 'Create a project to bring its stories, characters, places, and planning together.';
    empty.querySelector('[data-open-project-form]').classList.toggle('hidden', Boolean(search));
    document.querySelector('#project-sample-empty').classList.toggle('hidden', Boolean(search));
  }
  const archivedGrid = document.querySelector('#project-archived-grid');
  renderProjectCards(archivedGrid, sortProjects(archived), true);
  document.querySelector('#project-archived-count').textContent = String(archived.length);
  document.querySelector('#project-archive-empty').classList.toggle('hidden', archived.length > 0);
  const warning = document.querySelector('#project-library-warning');
  warning.textContent = projectInitializationError;
  warning.classList.toggle('hidden', !projectInitializationError);
  const currentProject = projects.find((project) => project.id === activeProjectId);
  document.querySelector('#active-project-label').textContent = currentProject?.name || 'YOUR PROJECT';
  document.querySelector('#project-breadcrumb-name').textContent = currentProject?.name || 'YOUR PROJECT';
  document.querySelector('#workspace-project-title').textContent = currentProject?.name || 'Your project';
  document.querySelector('#workspace-project-meta').textContent = currentProject
    ? [currentProject.genre, ...currentProject.tags].filter(Boolean).join(' · ') || 'No genre or tags set yet'
    : '';
}

function toggleProjectCreateForm(isOpen) {
  const panel = document.querySelector('#project-create-panel');
  panel.classList.toggle('hidden', !isOpen);
  document.querySelector('#project-create-open').setAttribute('aria-expanded', String(isOpen));
  if (isOpen) document.querySelector('#project-name').focus();
}

let routeAnnouncementFrame = 0;
function focusViewHeading(container) {
  if (!(container instanceof Element)) return;
  const heading = container.matches('h1, h2')
    ? container
    : [...container.querySelectorAll('h1, h2')].find((candidate) => candidate.getClientRects().length);
  if (!(heading instanceof HTMLElement) || !heading.getClientRects().length) return;

  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });

  const announcement = document.querySelector('#route-announcement');
  if (!announcement) return;
  window.cancelAnimationFrame(routeAnnouncementFrame);
  announcement.textContent = '';
  routeAnnouncementFrame = window.requestAnimationFrame(() => {
    const title = heading.textContent.replace(/\s+/g, ' ').trim();
    const spokenTitle = /[.!?…]$/.test(title) ? title : `${title}.`;
    announcement.textContent = `Showing ${spokenTitle}`;
    routeAnnouncementFrame = 0;
  });
}

function openProjectLibrary() {
  flushPendingDrafts();
  if (location.hash !== '#projects') window.history.pushState(null, '', '#projects');
  document.body.classList.remove('workspace-active');
  document.body.classList.remove('experience-home-active', 'studio-landing-active', 'fictioncinema-active');
  document.body.classList.add('project-library-active');
  transitionEntryView('project-library', '#project-library');
  document.querySelector('.project-library-page').scrollTo({ top: 0 });
  window.scrollTo({ top: 0, behavior: getMotionScrollBehavior() });
  setMobileNavigationOpen(false);
  renderProjectLibrary();
  focusViewHeading(document.querySelector('#project-library-title'));
  syncExperienceSwitcherState();
}

function openLandingPage() {
  flushPendingDrafts();
  if (location.hash !== '#landing-page') window.history.pushState(null, '', '#landing-page');
  document.body.classList.remove('workspace-active', 'project-library-active', 'experience-home-active', 'fictioncinema-active');
  document.body.classList.add('studio-landing-active');
  transitionEntryView('landing', '#landing-page');
  loadChangelog();
  window.scrollTo({ top: 0, behavior: getMotionScrollBehavior() });
  focusViewHeading(document.querySelector('#landing-start-title'));
  syncExperienceSwitcherState();
}

function openFictionCinema() {
  flushPendingDrafts();
  if (location.hash !== '#fictioncinema') window.history.pushState(null, '', '#fictioncinema');
  document.body.classList.remove('workspace-active', 'project-library-active', 'experience-home-active', 'studio-landing-active');
  document.body.classList.add('fictioncinema-active');
  transitionEntryView('fictioncinema', '#fictioncinema');
  window.scrollTo({ top: 0, behavior: getMotionScrollBehavior() });
  renderCinemaLibrary();
  focusViewHeading(document.querySelector('#fictioncinema-title'));
  syncExperienceSwitcherState();
}

function openExperienceHome() {
  flushPendingDrafts();
  if (location.hash !== '#home') window.history.pushState(null, '', '#home');
  document.body.classList.remove('workspace-active', 'project-library-active', 'studio-landing-active', 'fictioncinema-active');
  document.body.classList.add('experience-home-active');
  transitionEntryView('experience-home', '#experience-home');
  window.scrollTo({ top: 0, behavior: getMotionScrollBehavior() });
  focusViewHeading(document.querySelector('#experience-home-title'));
  syncExperienceSwitcherState();
}

function openProjectOverviewOnEntry() {
  if (location.hash !== '#studio') return;
  requestAnimationFrame(() => {
    const overview = document.querySelector('#project-dashboard');
    const previousScrollBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';
    overview.scrollIntoView({ behavior: 'auto', block: 'start' });
    document.documentElement.style.scrollBehavior = previousScrollBehavior;
    setActiveNavigation(overview.id);
  });
}

function openProject(projectId) {
  const project = projects.find((entry) => entry.id === projectId && !entry.archivedAt);
  if (!project) {
    showToast('This project is unavailable. Restore it from Archived projects to continue.');
    return;
  }
  const now = new Date().toISOString();
  const nextProjects = projects.map((entry) => entry.id === project.id
    ? { ...entry, lastOpenedAt: now }
    : entry);
  if (!writeUnscopedStorage(PROJECTS_STORAGE_KEY, nextProjects)) {
    showToast('This project could not be opened because its activity could not be saved.');
    return;
  }
  if (!writeUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY, project.id)) {
    showToast('This project could not be opened. Check your browser storage space.');
    return;
  }
  projects = nextProjects;
  activeProjectId = project.id;
  projectNavigationPending = true;
  window.history.pushState(null, '', '#studio');
  window.location.reload();
}

function updateProjectArchive(projectId, archived) {
  const now = new Date().toISOString();
  const nextProjects = projects.map((project) => project.id === projectId
    ? { ...project, archivedAt: archived ? now : '', updatedAt: now }
    : project);
  if (!saveProjectList(nextProjects)) return;
  showToast(archived ? 'Project moved to Archived projects.' : 'Project restored to your library.');
}

function requestProjectDelete(projectId, returnFocus = document.activeElement) {
  const project = projects.find((entry) => entry.id === projectId && entry.archivedAt);
  if (!project) {
    showToast('Only archived projects can be permanently deleted.');
    return;
  }
  pendingProjectDeleteId = project.id;
  pendingProjectDeleteFocus = returnFocus;
  document.querySelector('#project-delete-title').textContent = `Delete "${project.name}" permanently?`;
  document.querySelector('#project-delete-message').textContent =
    'This permanently removes the project and all of its stories, characters, places, plans, and saved history from this browser. This cannot be undone.';
  document.querySelector('#project-delete-name').textContent = project.name;
  const nameInput = document.querySelector('#project-delete-name-input');
  nameInput.value = '';
  nameInput.dataset.projectName = project.name;
  document.querySelector('#confirm-project-delete').disabled = true;
  projectDeleteDialog.showModal();
  syncModalScrollLock();
  nameInput.focus();
}

async function restoreArchivedProjectData(snapshots) {
  for (const [key, value] of snapshots) {
    if (value !== undefined && !writeUnscopedStorage(key, value)) {
      throw new Error(`Could not restore project data for "${key}" after a failed deletion.`);
    }
  }
  await projectStorage.flush();
  for (const [key, value] of snapshots) {
    if (!await projectStorage.verify(key, value)) {
      throw new Error(`Could not verify restored project data for "${key}".`);
    }
  }
}

async function removeArchivedProjectData(projectId) {
  const projectKeys = [...PROJECT_DATA_STORAGE_KEYS].map((key) => projectStorageKey(projectId, key));
  await projectStorage.flush();
  const snapshots = projectKeys.map((key) => [key, readUnscopedStorage(key, undefined)]);
  let removed = true;
  for (const key of projectKeys) {
    if (!removeUnscopedStorage(key)) {
      removed = false;
      break;
    }
  }
  await projectStorage.flush();
  for (const key of projectKeys) {
    if (!await projectStorage.verify(key, undefined)) removed = false;
  }
  if (!removed) {
    await restoreArchivedProjectData(snapshots);
    return null;
  }
  return snapshots;
}

document.querySelector('#project-delete-name-input').addEventListener('input', (event) => {
  const input = event.currentTarget;
  document.querySelector('#confirm-project-delete').disabled =
    input.value.trim() !== input.dataset.projectName;
});
document.querySelector('#cancel-project-delete').addEventListener('click', () => projectDeleteDialog.close());
projectDeleteDialog.addEventListener('click', (event) => {
  if (event.target === projectDeleteDialog) projectDeleteDialog.close();
});
projectDeleteDialog.addEventListener('close', () => {
  pendingProjectDeleteId = '';
  if (pendingProjectDeleteFocus instanceof HTMLElement && pendingProjectDeleteFocus.isConnected) {
    pendingProjectDeleteFocus.focus();
  }
  pendingProjectDeleteFocus = null;
});
document.querySelector('#confirm-project-delete').addEventListener('click', async (event) => {
  const projectId = pendingProjectDeleteId;
  const project = projects.find((entry) => entry.id === projectId && entry.archivedAt);
  if (!project) {
    showToast('This archived project is no longer available.');
    projectDeleteDialog.close();
    return;
  }
  const confirmButton = event.currentTarget;
  confirmButton.disabled = true;
  confirmButton.textContent = 'Deleting…';
  try {
    const projectDataSnapshots = await removeArchivedProjectData(projectId);
    if (!projectDataSnapshots) {
      showToast('Some project data could not be removed. The archived project remains listed; check browser storage and try again.');
      return;
    }
    if (!saveProjectList(projects.filter((entry) => entry.id !== projectId))) {
      await restoreArchivedProjectData(projectDataSnapshots);
      return;
    }
    if (activeProjectId === projectId) {
      activeProjectId = '';
      if (!writeUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY, '')) {
        console.error('The archived project was deleted, but its active-project marker could not be cleared.');
      }
      renderProjectLibrary();
    }
    pendingProjectDeleteFocus = null;
    projectDeleteDialog.close();
    showToast('Project permanently deleted.');
  } catch (error) {
    console.error('FictionTale could not permanently delete the archived project.', error);
    showToast('The project could not be permanently deleted. Check browser storage and try again.');
  } finally {
    confirmButton.textContent = 'Delete permanently';
    confirmButton.disabled = document.querySelector('#project-delete-name-input').value.trim()
      !== document.querySelector('#project-delete-name-input').dataset.projectName;
  }
});

function transitionEntryView(view, selector) {
  if (activeEntryView === view) return;
  document.querySelectorAll('.entry-route-transition').forEach((element) => {
    element.classList.remove('entry-route-transition');
  });
  if (activeEntryView && selector && !shouldReduceMotion()) {
    document.querySelector(selector)?.classList.add('entry-route-transition');
  }
  activeEntryView = view;
}

function syncEntryRoute() {
  const route = location.hash.slice(1);
  if (route === 'studio' && activeProjectId
    && projects.some((project) => project.id === activeProjectId && !project.archivedAt)) {
    document.body.classList.add('workspace-active');
    document.body.classList.remove('project-library-active', 'experience-home-active', 'studio-landing-active', 'fictioncinema-active');
    transitionEntryView('workspace', '#project-dashboard');
    activateWorkspaceSection('project-dashboard', { updateHistory: false });
  } else if (route === 'projects' || route === 'studio') {
    document.body.classList.remove('workspace-active', 'experience-home-active', 'studio-landing-active', 'fictioncinema-active');
    document.body.classList.add('project-library-active');
    transitionEntryView('project-library', '#project-library');
    if (route === 'studio') window.history.replaceState(null, '', '#projects');
    renderProjectLibrary();
    focusViewHeading(document.querySelector('#project-library-title'));
  } else if (route === 'fictioncinema') {
    document.body.classList.remove('workspace-active', 'project-library-active', 'experience-home-active', 'studio-landing-active');
    document.body.classList.add('fictioncinema-active');
    transitionEntryView('fictioncinema', '#fictioncinema');
    renderCinemaLibrary();
    focusViewHeading(document.querySelector('#fictioncinema-title'));
  } else if (!route || route === 'home') {
    document.body.classList.remove('workspace-active', 'project-library-active', 'studio-landing-active', 'fictioncinema-active');
    document.body.classList.add('experience-home-active');
    transitionEntryView('experience-home', '#experience-home');
    focusViewHeading(document.querySelector('#experience-home-title'));
  } else if (navSections.some((section) => section.id === route)) {
    document.body.classList.remove('project-library-active', 'experience-home-active', 'studio-landing-active', 'fictioncinema-active');
    document.body.classList.add('workspace-active');
    transitionEntryView('workspace', `#${CSS.escape(route)}`);
    activateWorkspaceSection(route, { updateHistory: false });
  } else {
    document.body.classList.remove('workspace-active', 'project-library-active', 'experience-home-active', 'fictioncinema-active');
    document.body.classList.add('studio-landing-active');
    transitionEntryView('landing', '#landing-page');
    loadChangelog();
    focusViewHeading(document.getElementById(route) || document.querySelector('#landing-start-title'));
  }
  syncExperienceSwitcherState();
}

function syncExperienceSwitcherState() {
  const activeExperience = document.body.classList.contains('fictioncinema-active')
    ? 'cinema'
    : document.body.classList.contains('workspace-active')
      || document.body.classList.contains('project-library-active')
      || document.body.classList.contains('studio-landing-active')
      ? 'studio'
      : '';
  document.querySelectorAll('[data-experience]').forEach((link) => {
    if (link.dataset.experience === activeExperience) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

const navLinks = [...document.querySelectorAll('.nav-link[href], .nav-sublink[href], .project-navigation-link[href], .breadcrumb-project-link[href]')];
const mainContent = document.querySelector('.main-content');
let sectionInsertionPoint = document.querySelector('.project-workspace-header');
const navSections = [...document.querySelectorAll('#main-navigation a[href]')]
  .map((link) => document.querySelector(link.getAttribute('href')))
  .filter(Boolean);
navSections.forEach((section) => section.classList.add('workspace-route-view'));
navSections.filter((section) => section.parentElement === mainContent).forEach((section) => {
  sectionInsertionPoint.after(section);
  sectionInsertionPoint = section;
});
const sidebar = document.querySelector('.sidebar');
const mobileNavigationToggle = document.querySelector('#mobile-nav-toggle');
const settingsDialog = document.querySelector('#settings-dialog');
const settingsNavLink = document.querySelector('#settings-open');
const navigationBreadcrumbs = {
  'project-dashboard': { group: '', section: 'Overview' },
  lore: { group: 'Writing', section: 'Stories' },
  'dialogue-workshop': { group: 'Writing', section: 'Dialogue' },
  'book-series': { group: 'Writing', section: 'Series' },
  characters: { group: 'Characters', section: 'Character editor' },
  cast: { group: 'Characters', section: 'Cast' },
  'cast-groups': { group: 'Characters', section: 'Cast Groups' },
  places: { group: 'Worldbuilding', section: 'Places' },
  'world-entries': { group: 'Worldbuilding', section: 'World Entries' },
  planning: { group: '', section: 'Planning' },
  settings: { group: '', section: 'Settings' },
};
let settingsReturnFocus = null;
let scrollSpyFrame = 0;
let pendingNavigationTarget = '';
let navigationFallbackTimer = 0;
let activeWorkspaceSectionId = 'project-dashboard';

function ensurePlanningFeatureModule() {
  if (window.FictionTalesPlanning) return Promise.resolve();
  if (!featureModuleLoadPromise) {
    if (typeof window.FictionTaleLoadFeatures !== 'function') {
      return Promise.reject(new Error('The planning feature loader is unavailable.'));
    }
    featureModuleLoadPromise = window.FictionTaleLoadFeatures().then(() => {
      if (!window.FictionTalesPlanning) throw new Error('The planning feature module did not initialize.');
    }).catch((error) => {
      featureModuleLoadPromise = null;
      throw error;
    });
  }
  return featureModuleLoadPromise;
}

function requestPlanningFeatureModule() {
  ensurePlanningFeatureModule().catch((error) => {
    console.error('FictionTale could not load its planning features.', error);
    showToast('Planning tools could not be loaded. Try again after checking your connection.');
  });
}

function initializeWorkspaceSection(sectionId) {
  if (initializedWorkspaceSections.has(sectionId)) return;
  initializedWorkspaceSections.add(sectionId);

  if (sectionId === 'characters') {
    renderCharacterSnapshotsEditor();
    renderCharacterQuestionnaireEditor();
    rememberImageSources();
    renderCharacters();
    updatePreview();
  } else if (sectionId === 'cast') {
    renderCharacters();
    renderCastGroups();
    requestPlanningFeatureModule();
  } else if (sectionId === 'cast-groups') {
    renderCastGroups();
  } else if (sectionId === 'lore') {
    renderStories();
  } else if (sectionId === 'book-series') {
    renderSeriesLibrary();
  } else if (sectionId === 'places') {
    renderPlaces();
  } else if (sectionId === 'world-entries') {
    renderWorldEntries();
  } else if (sectionId === 'planning') {
    requestPlanningFeatureModule();
  }
}

function activateWorkspaceSection(sectionId, options = {}) {
  if (sectionId === 'studio') sectionId = 'characters';
  const section = document.querySelector(`#${CSS.escape(sectionId)}`);
  if (!section) return;

  const animateSectionChange = activeWorkspaceSectionId !== sectionId && !shouldReduceMotion();
  activeWorkspaceSectionId = sectionId;
  navSections.forEach((workspaceSection) => {
    const isActiveSection = workspaceSection === section;
    workspaceSection.classList.toggle('hidden', !isActiveSection);
    workspaceSection.classList.toggle('is-transitioning-in', isActiveSection && animateSectionChange);
  });

  if (sectionId === 'project-dashboard') {
    initializedWorkspaceSections.add(sectionId);
    renderProjectDashboard();
  } else if (sectionId === 'dialogue-workshop') {
    flushDialogueDraft();
    renderDialogueCharacters(currentDialogueDraft().participantIds);
    renderDialogueStories(currentDialogueDraft().storyId);
    renderDialogueDraftList();
    updateDialogueSaveButton();
    initializedWorkspaceSections.add(sectionId);
  } else {
    initializeWorkspaceSection(sectionId);
  }

  setActiveNavigation(sectionId);
  if (document.body.classList.contains('workspace-active')) focusViewHeading(section);
  if (options.updateHistory !== false) {
    history.replaceState(null, '', `#${sectionId}`);
  }
  window.scrollTo({ top: 0, behavior: options.behavior || 'auto' });
  window.dispatchEvent(new Event('resize'));
}

document.querySelectorAll('[data-open-workspace]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    openProjectLibrary();
  });
});

document.querySelectorAll('.workspace-home-link, .landing-footer-brand, [data-go-home]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    openLandingPage();
  });
});

document.querySelectorAll('[data-experience]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    if (link.dataset.experience === 'cinema') openFictionCinema();
    else if (link.dataset.experience === 'studio') openLandingPage();
    else openExperienceHome();
  });
});

document.querySelectorAll('[data-open-project-library]').forEach((button) => {
  button.addEventListener('click', openProjectLibrary);
});

document.querySelector('#project-create-open').addEventListener('click', () => toggleProjectCreateForm(true));
document.querySelector('#project-import-open').addEventListener('click', () => {
  document.querySelector('#project-import-file').click();
});
document.querySelector('#project-import-file').addEventListener('change', importProjectFile);
document.querySelector('#project-sample-open').addEventListener('click', toggleSampleProjectPicker);
document.querySelectorAll('[data-open-sample-project]').forEach((button) => {
  button.addEventListener('click', openSampleProjectPicker);
});
document.querySelector('#project-sample-empty').addEventListener('click', openSampleProjectPicker);
document.querySelectorAll('[data-sample-project]').forEach((button) => {
  button.addEventListener('click', (event) => createSampleProject(event.currentTarget.dataset.sampleProject));
});
document.querySelector('#project-create-close').addEventListener('click', () => toggleProjectCreateForm(false));
document.querySelector('#project-create-cancel').addEventListener('click', () => toggleProjectCreateForm(false));
document.querySelectorAll('[data-open-project-form]').forEach((button) => {
  button.addEventListener('click', () => {
    if (!document.body.classList.contains('project-library-active')) openProjectLibrary();
    toggleProjectCreateForm(true);
  });
});
document.querySelector('#project-search').addEventListener('input', renderProjectLibrary);
document.querySelector('#project-sort').addEventListener('change', renderProjectLibrary);
document.querySelector('#project-create-panel').addEventListener('submit', (event) => {
  event.preventDefault();
  const nameInput = document.querySelector('#project-name');
  const name = nameInput.value.trim();
  if (!name) {
    showToast('Add a project name first.');
    nameInput.focus();
    return;
  }
  if (projects.some((project) => project.name.toLowerCase() === name.toLowerCase())) {
    showToast('A project with that name already exists. Choose a different name.');
    nameInput.focus();
    return;
  }
  const now = new Date().toISOString();
  const tags = [...new Set(document.querySelector('#project-tags').value.split(',')
    .map((tag) => tag.trim().slice(0, 24)).filter(Boolean))].slice(0, 12);
  const project = {
    id: globalThis.crypto?.randomUUID?.() || `project-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name,
    description: document.querySelector('#project-description').value.trim(),
    genre: document.querySelector('#project-genre').value.trim().slice(0, 60),
    tags,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    archivedAt: '',
  };
  if (!saveProjectList([...projects, project])) return;
  if (!writeUnscopedStorage(ACTIVE_PROJECT_STORAGE_KEY, project.id)) {
    showToast('The project was created but could not be opened. You can try opening it from the library.');
    return;
  }
  activeProjectId = project.id;
  projectNavigationPending = true;
  window.history.pushState(null, '', '#studio');
  window.location.reload();
});
document.querySelector('.project-library-main').addEventListener('click', (event) => {
  const button = event.target.closest('[data-project-action]');
  if (!button) return;
  if (button.dataset.projectAction === 'open') openProject(button.dataset.projectId);
  else if (button.dataset.projectAction === 'export') exportProjectFile(button.dataset.projectId);
  else if (button.dataset.projectAction === 'archive') updateProjectArchive(button.dataset.projectId, true);
  else if (button.dataset.projectAction === 'restore') updateProjectArchive(button.dataset.projectId, false);
  else if (button.dataset.projectAction === 'delete') requestProjectDelete(button.dataset.projectId, button);
});
window.addEventListener('popstate', syncEntryRoute);
renderNavigationContentCounts();

function setMobileNavigationOpen(isOpen) {
  sidebar.classList.toggle('is-open', isOpen);
  mobileNavigationToggle.setAttribute('aria-expanded', String(isOpen));
}

mobileNavigationToggle.addEventListener('click', () => {
  setMobileNavigationOpen(mobileNavigationToggle.getAttribute('aria-expanded') !== 'true');
});

function openSettings(focusStorage = false) {
  settingsReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  setMobileNavigationOpen(false);
  document.querySelector('#settings-writing-goal').value = String(writingGoals.target);
  document.querySelector('#settings-accessibility-preview-controls').classList.add('hidden');
  document.querySelector('#settings-accessibility-preview-status').textContent =
    'Preview changes first; settings are not saved until you choose Save & apply.';
  renderRecentlyDeleted();
  updateStorageMeter();
  renderBackupInformation();
  settingsDialog.showModal();
  setActiveNavigation('settings');
  focusViewHeading(settingsDialog);
  if (focusStorage) {
    requestAnimationFrame(() => document.querySelector('#settings-data-heading').scrollIntoView({ block: 'start' }));
  }
}

document.querySelector('#settings-open').addEventListener('click', () => openSettings());
document.querySelector('#workspace-storage-status').addEventListener('click', () => openSettings(true));
document.querySelector('#project-dashboard-story').addEventListener('change', renderProjectDashboard);
document.querySelector('#project-dashboard-word-goal').addEventListener('change', saveProjectWordGoal);
document.querySelector('#project-overview-edit').addEventListener('click', openProjectOverviewForm);
document.querySelector('#project-overview-cancel').addEventListener('click', () => {
  document.querySelector('#project-overview-form').classList.add('hidden');
  document.querySelector('#project-overview-edit').classList.remove('hidden');
});
document.querySelector('#project-overview-cover-input').addEventListener('input', previewProjectOverviewCover);
document.querySelector('#project-overview-upload').addEventListener('click', () => {
  document.querySelector('#project-overview-cover-file').click();
});
document.querySelector('#project-overview-cover-file').addEventListener('change', async (event) => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > MAX_IMAGE_UPLOAD_BYTES) {
    showToast('Choose a valid image that is 5 MB or smaller.');
    input.value = '';
    return;
  }
  try {
    document.querySelector('#project-overview-cover-input').value = await resizeStoryImage(file, 1200, 0.78);
    previewProjectOverviewCover();
  } catch (error) {
    console.error('FictionTale could not read the project cover image.', error);
    showToast('Could not read that image. Try another file or paste an image link.');
  } finally {
    input.value = '';
  }
});
document.querySelector('#project-overview-remove-cover').addEventListener('click', () => {
  document.querySelector('#project-overview-cover-input').value = '';
  previewProjectOverviewCover();
});
document.querySelector('#project-overview-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const currentProject = projects.find((project) => project.id === activeProjectId);
  const nameInput = document.querySelector('#project-overview-name-input');
  const name = nameInput.value.trim();
  if (!currentProject || !name) {
    showToast('Add a project title before saving.');
    nameInput.focus();
    return;
  }
  if (projects.some((project) => project.id !== activeProjectId && project.name.toLowerCase() === name.toLowerCase())) {
    showToast('A project with that title already exists. Choose a different title.');
    nameInput.focus();
    return;
  }
  const coverImage = document.querySelector('#project-overview-cover-input').value.trim();
  if (coverImage && (coverImage.length > MAX_IMAGE_DATA_URL_LENGTH || !validImageSource(coverImage))) {
    showToast('Use a direct http(s) image link or upload a valid cover image.');
    document.querySelector('#project-overview-cover-input').focus();
    return;
  }
  const previousCover = projectStorage.read(PROJECT_COVER_STORAGE_KEY, '');
  if (coverImage !== previousCover) {
    const coverSaved = coverImage
      ? writeStorage(PROJECT_COVER_STORAGE_KEY, coverImage)
      : !previousCover || removeStorage(PROJECT_COVER_STORAGE_KEY);
    if (!coverSaved) {
      showToast('The project cover could not be saved. Check your browser storage space.');
      return;
    }
  }
  const now = new Date().toISOString();
  const tags = [...new Set(document.querySelector('#project-overview-tags-input').value.split(',')
    .map((tag) => tag.trim().slice(0, 24)).filter(Boolean))].slice(0, 12);
  const nextProjects = projects.map((project) => project.id === activeProjectId ? {
    ...project,
    name,
    description: document.querySelector('#project-overview-description-input').value.trim(),
    genre: document.querySelector('#project-overview-genre-input').value.trim().slice(0, 60),
    tags,
    updatedAt: now,
  } : project);
  if (!saveProjectList(nextProjects)) {
    if (coverImage !== previousCover) {
      const restored = previousCover
        ? writeStorage(PROJECT_COVER_STORAGE_KEY, previousCover)
        : removeStorage(PROJECT_COVER_STORAGE_KEY);
      if (!restored) showToast('Project details were not saved, and the previous cover could not be restored.');
      renderProjectLibrary();
    }
    return;
  }
  document.querySelector('#project-overview-form').classList.add('hidden');
  document.querySelector('#project-overview-edit').classList.remove('hidden');
  renderProjectOverview();
  renderProjectLibrary();
  showToast('Project overview saved.');
});
document.querySelector('#project-dashboard-open-story').addEventListener('click', (event) => {
  const storyId = document.querySelector('#project-dashboard-story').value;
  if (storyId) openStoryEditor(storyId, event.currentTarget);
});
document.querySelector('#project-dashboard-create-story').addEventListener('click', (event) => {
  openStoryEditor('', event.currentTarget);
});
document.querySelector('#project-workflow-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-story-workflow-step]');
  if (!button) return;
  const storyId = document.querySelector('#project-dashboard-story').value;
  const story = getProjectDashboardStories().find((item) => item.id === storyId);
  if (story) openStoryWorkflowStep(story, button.dataset.storyWorkflowStep, button);
});
document.querySelector('#project-dashboard-tasks').addEventListener('click', (event) => {
  const button = event.target.closest('[data-project-story-id]');
  if (button) openStoryEditor(button.dataset.projectStoryId, button);
});
window.addEventListener('FictionTales:story-draft-updated', () => {
  renderSeriesLibrary();
  renderProjectDashboard();
});
document.querySelector('#series-create').addEventListener('click', () => openSeriesEditor());
document.querySelector('#series-empty-create').addEventListener('click', () => openSeriesEditor());
document.querySelector('#series-editor').addEventListener('submit', saveBookSeries);
document.querySelector('#series-editor-close').addEventListener('click', () => document.querySelector('#series-editor').classList.add('hidden'));
document.querySelector('#series-cancel').addEventListener('click', () => document.querySelector('#series-editor').classList.add('hidden'));
document.querySelector('#series-record-select').addEventListener('change', (event) => {
  document.querySelector('#series-edit-selected').disabled = !event.currentTarget.value;
});
document.querySelector('#series-edit-selected').addEventListener('click', () => {
  openSeriesEditor(document.querySelector('#series-record-select').value);
});
document.querySelector('#series-library').addEventListener('click', (event) => {
  const edit = event.target.closest('[data-edit-series]');
  if (edit) {
    document.querySelector('#series-record-select').value = edit.dataset.editSeries;
    document.querySelector('#series-edit-selected').disabled = false;
    openSeriesEditor(edit.dataset.editSeries);
    return;
  }
  const openBook = event.target.closest('[data-open-series-book]');
  if (openBook) openStoryEditor(openBook.dataset.openSeriesBook, openBook);
  const addStory = event.target.closest('[data-series-add-story]');
  if (addStory) {
    const seriesId = addStory.dataset.seriesAddStory;
    const picker = addStory.closest('.series-membership-tools')?.querySelector('[data-series-story-picker]');
    const storyId = picker?.value || '';
    const story = getProjectDashboardStories().find((item) => item.id === storyId);
    if (!story || story.seriesId) {
      showToast('Choose an ungrouped story to add to this series.');
      return;
    }
    const order = getAvailableSeriesBookOrder(seriesId);
    if (!order) {
      showToast('This series has reached the maximum of 1,000 book positions.');
      return;
    }
    if (updateSeriesBookDetails([{ id: story.id, seriesId, seriesOrder: order }],
      `${story.title || 'Story'} added to the series.`)) {
      [...document.querySelectorAll('[data-open-series-book]')]
        .find((button) => button.dataset.openSeriesBook === story.id)?.focus();
    }
    return;
  }
  const action = event.target.closest('[data-series-book-action]');
  if (!action || action.disabled) return;
  const { seriesId, storyId } = action.dataset;
  if (action.dataset.seriesBookAction === 'remove') {
    const story = getProjectDashboardStories().find((item) => item.id === storyId);
    if (!story || story.seriesId !== seriesId) {
      showToast('This story is no longer linked to the series.');
      renderSeriesLibrary();
      return;
    }
    if (updateSeriesBookDetails([{ id: story.id, seriesId: '', seriesOrder: story.seriesOrder }],
      `${story.title || 'Story'} removed from the series. The story was kept.`)) {
      [...document.querySelectorAll('[data-series-story-picker]')]
        .find((picker) => picker.dataset.seriesStoryPicker === seriesId)?.focus();
    }
    return;
  }
  const books = getSeriesBooks(seriesId);
  const index = books.findIndex((book) => book.id === storyId);
  const direction = action.dataset.seriesBookAction === 'move-up' ? -1 : 1;
  const neighbor = books[index + direction];
  const story = books[index];
  if (!story || !neighbor) return;
  let changes;
  if (story.seriesOrder === neighbor.seriesOrder) {
    const reorderedBooks = [...books];
    [reorderedBooks[index], reorderedBooks[index + direction]] = [neighbor, story];
    changes = reorderedBooks.map((book, position) => ({
      id: book.id,
      seriesId,
      seriesOrder: position + 1,
    }));
  } else {
    changes = [
      { id: story.id, seriesId, seriesOrder: neighbor.seriesOrder },
      { id: neighbor.id, seriesId, seriesOrder: story.seriesOrder },
    ];
  }
  if (updateSeriesBookDetails(changes, `${story.title || 'Story'} moved ${direction < 0 ? 'earlier' : 'later'}.`)) {
    const preferredAction = direction < 0 ? 'move-up' : 'move-down';
    const controls = [...document.querySelectorAll('[data-series-book-action]')];
    const preferred = controls.find((button) => button.dataset.storyId === storyId
      && button.dataset.seriesBookAction === preferredAction && !button.disabled);
    const fallback = controls.find((button) => button.dataset.storyId === storyId
      && button.dataset.seriesBookAction !== 'remove' && !button.disabled);
    (preferred || fallback || [...document.querySelectorAll('[data-open-series-book]')]
      .find((button) => button.dataset.openSeriesBook === storyId))?.focus();
  }
});
document.querySelector('#series-library').addEventListener('change', (event) => {
  const picker = event.target.closest('[data-series-story-picker]');
  if (!picker) return;
  const add = picker.closest('.series-membership-tools')?.querySelector('[data-series-add-story]');
  if (!add) return;
  add.disabled = !picker.value || !getAvailableSeriesBookOrder(picker.dataset.seriesStoryPicker);
});
document.querySelector('#series-event-add').addEventListener('click', () => {
  const titleInput = document.querySelector('#series-event-title');
  const title = titleInput.value.trim();
  if (!title) {
    showToast('Add an event name first.');
    titleInput.focus();
    return;
  }
  editingSeriesEvents.push({
    id: createId(),
    title,
    bookId: document.querySelector('#series-event-book').value,
    chapter: document.querySelector('#series-event-chapter').value.trim(),
    description: document.querySelector('#series-event-description').value.trim(),
  });
  titleInput.value = '';
  document.querySelector('#series-event-chapter').value = '';
  document.querySelector('#series-event-description').value = '';
  renderSeriesEventEditor();
  titleInput.focus();
});
document.querySelector('#series-events-list').addEventListener('click', (event) => {
  const remove = event.target.closest('[data-remove-series-event]');
  if (!remove) return;
  editingSeriesEvents = editingSeriesEvents.filter((item) => item.id !== remove.dataset.removeSeriesEvent);
  renderSeriesEventEditor();
});
document.querySelector('#series-delete').addEventListener('click', deleteBookSeries);
document.querySelector('#story-series').addEventListener('change', (event) => {
  const seriesId = event.currentTarget.value;
  document.querySelector('#story-series-order').disabled = !seriesId;
  if (seriesId) document.querySelector('#story-series-order').value = String(getNextSeriesBookOrder(seriesId, activeStoryId));
  handleStoryEditorInput();
});
document.querySelector('#story-series-order').addEventListener('change', (event) => {
  const seriesId = document.querySelector('#story-series').value;
  const order = Number(event.currentTarget.value);
  const duplicate = seriesId && getSeriesBooks(seriesId).some((book) =>
    book.id !== activeStoryId && book.seriesOrder === order);
  if (duplicate) {
    const nextOrder = getNextSeriesBookOrder(seriesId, activeStoryId);
    event.currentTarget.value = String(nextOrder);
    showToast(`Book ${order} is already in this series. The next open number is ${nextOrder}.`);
  }
  handleStoryEditorInput();
});
document.querySelector('#recently-deleted-list').addEventListener('click', (event) => {
  const restore = event.target.closest('[data-restore-deleted]');
  if (restore) {
    restoreRecentlyDeleted(restore.dataset.restoreDeleted);
    return;
  }
  const remove = event.target.closest('[data-permanently-delete]');
  if (remove) permanentlyDeleteRecentlyDeleted(remove.dataset.permanentlyDelete);
});
document.querySelector('.settings-about-options').addEventListener('click', (event) => {
  const selected = event.target.closest('[data-about-placeholder]');
  if (!selected) return;
  if (selected.dataset.aboutPlaceholder === 'version') {
    const version = window.FICTION_TALE_VERSION;
    document.querySelector('#settings-about-version').textContent = typeof version === 'string' && version
      ? `Version ${version}`
      : 'Version information is unavailable.';
  }
  const isExpanded = selected.getAttribute('aria-expanded') === 'true';
  document.querySelectorAll('.settings-about-options [data-about-placeholder]').forEach((button) => {
    button.setAttribute('aria-expanded', String(button === selected && !isExpanded));
  });
  document.querySelectorAll('.settings-about-content > p').forEach((content) => {
    content.classList.toggle('hidden', isExpanded || content.id !== selected.getAttribute('aria-controls'));
  });
});
function closeSettings() {
  const returnFocus = settingsReturnFocus;
  settingsReturnFocus = null;
  cancelAccessibilityPreview();
  settingsDialog.close();
  scheduleNavigationSync();
  const menuTriggerIsHidden = sidebar.contains(returnFocus)
    && getComputedStyle(mobileNavigationToggle).display !== 'none'
    && !sidebar.classList.contains('is-open');
  const focusTarget = !menuTriggerIsHidden && returnFocus?.isConnected && returnFocus.getClientRects().length
    ? returnFocus
    : mobileNavigationToggle;
  focusTarget.focus();
}

document.querySelector('#settings-close').addEventListener('click', closeSettings);
settingsDialog.addEventListener('click', (event) => {
  if (event.target === settingsDialog) closeSettings();
});
settingsDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeSettings();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && settingsDialog.open) {
    closeSettings();
    return;
  }
  if (event.key === 'Escape' && mobileNavigationToggle.getAttribute('aria-expanded') === 'true') {
    setMobileNavigationOpen(false);
    mobileNavigationToggle.focus();
  }
});

document.addEventListener('click', (event) => {
  if (mobileNavigationToggle.getAttribute('aria-expanded') === 'true' && !sidebar.contains(event.target)) {
    setMobileNavigationOpen(false);
  }
});

function setActiveNavigation(sectionId) {
  if (settingsDialog.open) sectionId = 'settings';
  const mainNavigationSectionId = sectionId === 'cast' ? 'characters' : sectionId;
  navLinks.forEach((link) => {
    const isActive = link.getAttribute('href') === `#${sectionId}`
      || (link.getAttribute('href') === `#${mainNavigationSectionId}`
        && !(sectionId === 'cast' && link.classList.contains('nav-sublink')));
    link.classList.toggle('active', isActive);
    if (isActive) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  const settingsIsActive = sectionId === 'settings';
  settingsNavLink.classList.toggle('active', settingsIsActive);
  if (settingsIsActive) settingsNavLink.setAttribute('aria-current', 'page');
  else settingsNavLink.removeAttribute('aria-current');
  const breadcrumb = navigationBreadcrumbs[sectionId] || { group: '', section: 'Overview' };
  const breadcrumbGroup = document.querySelector('#breadcrumb-group');
  const breadcrumbGroupSeparator = document.querySelector('#breadcrumb-group-separator');
  breadcrumbGroup.textContent = breadcrumb.group;
  breadcrumbGroup.classList.toggle('hidden', !breadcrumb.group);
  breadcrumbGroupSeparator.classList.toggle('hidden', !breadcrumb.group);
  document.querySelector('#breadcrumb-section').textContent = breadcrumb.section;
  document.querySelectorAll('.nav-group').forEach((group) => {
    const hasActiveLink = Boolean(group.querySelector('.nav-sublink.active'));
    group.open = hasActiveLink;
    group.querySelector('summary').classList.toggle('active', hasActiveLink);
  });
}

function syncNavigationToScroll() {
  scrollSpyFrame = 0;
  setActiveNavigation(activeWorkspaceSectionId);
}

function scheduleNavigationSync() {
  if (scrollSpyFrame) return;
  scrollSpyFrame = window.requestAnimationFrame(syncNavigationToScroll);
}

function finishNavigationScroll() {
  if (!pendingNavigationTarget) return;
  pendingNavigationTarget = '';
  window.clearTimeout(navigationFallbackTimer);
  navigationFallbackTimer = 0;
  scheduleNavigationSync();
}

navLinks.forEach((link) => link.addEventListener('click', (event) => {
  event.preventDefault();
  const target = document.querySelector(link.getAttribute('href'));
  if (!target) return;
  if (navSections.includes(target)) {
    activateWorkspaceSection(target.id);
  }
  setMobileNavigationOpen(false);
  pendingNavigationTarget = window.matchMedia('(min-width: 781px)').matches ? target.id : '';
  window.clearTimeout(navigationFallbackTimer);
  if (pendingNavigationTarget) {
    navigationFallbackTimer = window.setTimeout(finishNavigationScroll, getMotionDelay(1400));
  }
  setActiveNavigation(target.id);
  target.scrollIntoView({ behavior: getMotionScrollBehavior(), block: 'start' });
}));
window.addEventListener('scroll', scheduleNavigationSync, { passive: true });
window.addEventListener('scrollend', finishNavigationScroll);
window.addEventListener('wheel', () => {
  if (pendingNavigationTarget) finishNavigationScroll();
}, { passive: true });
window.addEventListener('resize', () => {
  if (!window.matchMedia('(min-width: 781px)').matches) finishNavigationScroll();
  scheduleNavigationSync();
});
window.addEventListener('hashchange', () => {
  const sectionId = location.hash.slice(1);
  if (navSections.some((section) => section.id === sectionId)) {
    activateWorkspaceSection(sectionId, { updateHistory: false });
  } else syncEntryRoute();
});
syncEntryRoute();
syncNavigationToScroll();

const savedDraft = readStorage(DRAFT_KEY, null);
if (savedDraft) {
  characterFormHasChanges = true;
  Object.entries({
    name: savedDraft.name, role: savedDraft.role, pronouns: savedDraft.pronouns, age: savedDraft.age,
    species: savedDraft.species, description: savedDraft.description, traits: traitsValue(savedDraft.traits),
    avatar: savedDraft.avatar, cover: savedDraft.cover, accent: savedDraft.accent, story: savedDraft.story,
    gallery: savedDraft.gallery, relations: savedDraft.relations, links: savedDraft.links,
    worlds: savedDraft.worlds, stats: savedDraft.stats, groups: traitsValue(savedDraft.groups), 'character-tags': traitsValue(savedDraft.tags),
    goal: savedDraft.goal, fear: savedDraft.fear, secret: savedDraft.secret, flaw: savedDraft.flaw,
    voice: savedDraft.voice, 'voice-samples': savedDraft.voiceSamples, appearance: savedDraft.appearance,
    questionnaire: savedDraft.questionnaire, bonds: savedDraft.bonds, timeline: savedDraft.timeline, customSections: savedDraft.customSections,
    'arc-start': savedDraft.arcStart, 'arc-turning-point': savedDraft.arcTurningPoint, 'arc-end': savedDraft.arcEnd, snapshots: savedDraft.snapshots,
  }).forEach(([id, value]) => { document.getElementById(id).value = value || ''; });
  imageCropState = {
    avatar: normalizeImageCrop(savedDraft.avatarCrop),
    cover: normalizeImageCrop(savedDraft.coverCrop),
  };
  document.querySelector('#accent-hex').value = document.querySelector('#accent').value;
  document.querySelector('#autosave-status').textContent = 'Draft restored';
  if (savedDraft.id && characters.some((character) => character.id === savedDraft.id)) {
    activeId = savedDraft.id;
    document.querySelector('#character-id').value = savedDraft.id;
    document.querySelector('#save-label').textContent = 'Update character';
    syncCharacterActions(true);
  }
  setCharacterDisclosure(savedDraft);
}
initUiPrefs();
initGlobalSearch();
initPwa();
openProjectOverviewOnEntry();
window.addEventListener('storage', updateStorageMeterSoon);
const scheduleStartupMaintenance = (callback) => {
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(callback, { timeout: 1500 });
  } else {
    window.setTimeout(callback, 0);
  }
};
scheduleStartupMaintenance(() => {
  updateStorageMeter();
  updateStoragePersistenceStatus();
  initializeDataFolder();
});
if (window.FictionTaleStorage.hasUnavailableIndexedData()) {
  storageAvailabilityError = 'Some existing saved data could not be loaded. Avoid editing or resetting content until browser storage is available again, or restore from a backup.';
  storageProblemKeys.add('unavailable indexed data');
  updateWorkspaceStorageStatus();
  renderStorageWarning();
  showToast(storageAvailabilityError);
} else if (!window.FictionTaleStorage.canUseLocalStorage()) {
  localStorageUnavailable = true;
  storageAvailabilityError = 'Browser storage is not writable. Changes cannot be saved until storage access is restored.';
  storageProblemKeys.add('browser storage');
  updateWorkspaceStorageStatus();
  renderStorageWarning();
  showToast(storageAvailabilityError);
} else if (!window.FictionTaleStorage.isAvailable()) {
  showToast('IndexedDB is unavailable. Large saves may be limited by browser storage.');
}
const corruptedStorageRecords = window.FictionTaleStorage.getCorruptedKeys();
corruptedStorageRecords.forEach((key) => {
  corruptedStorageKeys.add(key);
  storageProblemKeys.add(key);
  storageProblemMessages.set(key, 'Some saved data could not be read. Its original stored value has been preserved. Import a valid backup before editing the affected section.');
});
if (corruptedStorageRecords.length) {
  updateWorkspaceStorageStatus();
  renderStorageWarning();
  if (!window.FictionTaleStorage.hasUnavailableIndexedData()) {
    showToast('Some saved data could not be read. Its original stored value has been preserved. Import a valid backup before editing the affected section.', {
      label: 'Open backup and storage settings',
      onAction: () => openSettings(true),
      persistent: true,
    });
  }
}

function initializeMultiTabWarning() {
  const warning = document.querySelector('#multi-tab-warning');
  const dismiss = document.querySelector('#multi-tab-warning-dismiss');
  if (!warning || !dismiss || !('BroadcastChannel' in window)) return;
  const tabId = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const channel = new BroadcastChannel('FictionTale-tabs-v1');
  let dismissed = false;

  const showWarning = () => {
    if (!dismissed) warning.classList.remove('hidden');
  };
  dismiss.addEventListener('click', () => {
    dismissed = true;
    warning.classList.add('hidden');
  });
  channel.addEventListener('message', (event) => {
    const message = event.data;
    if (!message || message.tabId === tabId || message.app !== 'FictionTale') return;
    if (message.type === 'hello' || message.type === 'presence') showWarning();
    if (message.type === 'hello') channel.postMessage({ app: 'FictionTale', type: 'presence', tabId });
  });
  channel.postMessage({ app: 'FictionTale', type: 'hello', tabId });
  window.addEventListener('pagehide', () => {
    channel.postMessage({ app: 'FictionTale', type: 'bye', tabId });
    channel.close();
  }, { once: true });
}

initializeMultiTabWarning();

const shortcutUrl = new URL(window.location.href);
if (shortcutUrl.searchParams.get('action') === 'new-story') {
  shortcutUrl.searchParams.delete('action');
  window.history.replaceState(null, '', `${shortcutUrl.pathname}${shortcutUrl.search}${shortcutUrl.hash}`);
  if (!activeProjectId || !projects.some((project) => project.id === activeProjectId && !project.archivedAt)) {
    openProjectLibrary();
    showToast('Choose a project before starting a story.');
  } else {
    activateWorkspaceSection('lore');
    document.querySelector('#new-story').click();
  }
}

window.dispatchEvent(new Event('fictiontale-app-ready'));
