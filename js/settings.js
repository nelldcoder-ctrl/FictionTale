(function () {
  "use strict";

  const APP_SETTINGS_KEY = "FictionTales.app-settings.v1";
  const BACKUP_HISTORY_KEY = "FictionTales.backup-history.v1";
  const STORIES_KEY = "FictionTales.stories.v1";
  const CHARACTERS_KEY = "FictionTales.characters.v1";
  const PLACES_KEY = "FictionTales.places.v1";
  const WORLD_ENTRIES_KEY = "FictionTales.world-entries.v1";
  const DELETED_KEY = "FictionTales.recently-deleted.v1";

  const DEFAULT_APP_SETTINGS = {
    uiTextSize: "standard",
    reducedEffects: false,
    reducedMotion: "system",
    highContrast: false,
    editorFont: "serif",
    editorFontSize: "standard",
    editorLineSpacing: "1.75",
    editorWidth: "standard",
    showWordCount: true,
    defaultStoryStatus: "drafting",
    defaultStoryWordGoal: 0
  };


  const SECTIONS = [
    { id: "appearance", label: "Appearance" },
    { id: "editor", label: "Editor & Writing" },
    { id: "accessibility", label: "Accessibility" },
    { id: "storage", label: "Data & Storage" },
    { id: "backup", label: "Backup & Recovery" },
    { id: "deleted", label: "Recently Deleted" },
    { id: "about", label: "About & Help" }
  ];

  let activeSection = "appearance";
  let statusMessage = "";
  let statusTone = "info";
  let storageState = "saved";
  let lastStorageError = "";
  let persistenceStatus = "checking";
  let quotaEstimate = null;
  let swStatusText = "Checking offline support…";
  let pendingRestore = null;
  let pendingReset = null;
  let pendingPermanentDelete = null;

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  function storage() {
    return window.FictionTaleStorage;
  }

  function projectLibrary() {
    return window.FictionTaleProjectLibrary;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function dateLabel(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "Unavailable";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function normalizeAppSettings(raw) {
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const goalNum = Number(source.defaultStoryWordGoal);
    return {
      uiTextSize: ["standard", "large", "xlarge"].includes(source.uiTextSize) ? source.uiTextSize : DEFAULT_APP_SETTINGS.uiTextSize,
      reducedEffects: Boolean(source.reducedEffects),
      reducedMotion: ["system", "reduce", "full"].includes(source.reducedMotion) ? source.reducedMotion : DEFAULT_APP_SETTINGS.reducedMotion,
      highContrast: Boolean(source.highContrast),
      editorFont: ["serif", "sans", "mono"].includes(source.editorFont) ? source.editorFont : DEFAULT_APP_SETTINGS.editorFont,
      editorFontSize: ["compact", "standard", "large"].includes(source.editorFontSize) ? source.editorFontSize : DEFAULT_APP_SETTINGS.editorFontSize,
      editorLineSpacing: ["1.5", "1.75", "2"].includes(String(source.editorLineSpacing)) ? String(source.editorLineSpacing) : DEFAULT_APP_SETTINGS.editorLineSpacing,
      editorWidth: ["narrow", "standard", "wide"].includes(source.editorWidth) ? source.editorWidth : DEFAULT_APP_SETTINGS.editorWidth,
      showWordCount: source.showWordCount === undefined ? DEFAULT_APP_SETTINGS.showWordCount : Boolean(source.showWordCount),
      defaultStoryStatus: ["drafting", "outline"].includes(source.defaultStoryStatus) ? source.defaultStoryStatus : DEFAULT_APP_SETTINGS.defaultStoryStatus,
      defaultStoryWordGoal: Number.isFinite(goalNum) && goalNum >= 0 ? Math.min(1000000, Math.round(goalNum)) : 0
    };
  }

  function readAppSettings() {
    const store = storage();
    if (!store) return normalizeAppSettings(null);
    return normalizeAppSettings(store.read(APP_SETTINGS_KEY, DEFAULT_APP_SETTINGS));
  }

  function writeAppSettings(next) {
    const store = storage();
    const normalized = normalizeAppSettings(next);
    applyAppSettings(normalized);
    if (!store) return false;
    return store.write(APP_SETTINGS_KEY, normalized);
  }

  function applyAppSettings(settings) {
    const current = normalizeAppSettings(settings || readAppSettings());
    const root = document.documentElement;
    root.dataset.uiTextSize = current.uiTextSize;
    if (current.reducedEffects) root.dataset.reducedEffects = "true";
    else delete root.dataset.reducedEffects;

    const resolvedMotion = current.reducedMotion === "system"
      ? (reducedMotionQuery.matches ? "reduce" : "full")
      : current.reducedMotion;
    root.dataset.reducedMotion = resolvedMotion;

    if (current.highContrast) root.dataset.contrast = "high";
    else delete root.dataset.contrast;

    root.dataset.editorFont = current.editorFont;
    root.dataset.editorSize = current.editorFontSize;
    root.dataset.editorSpacing = current.editorLineSpacing;
    root.dataset.editorWidth = current.editorWidth;
    root.dataset.editorWordCount = current.showWordCount ? "shown" : "hidden";
    return current;
  }

  function getBackupHistory() {
    const store = storage();
    if (!store) return [];
    const list = store.read(BACKUP_HISTORY_KEY, []);
    return Array.isArray(list) ? list : [];
  }

  function recordBackupHistory(entry) {
    const store = storage();
    if (!store) return false;
    const history = getBackupHistory();
    history.unshift({
      id: "bh-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      type: String(entry?.type || "backup"),
      scope: String(entry?.scope || ""),
      filename: String(entry?.filename || ""),
      status: String(entry?.status || "completed")
    });
    return store.write(BACKUP_HISTORY_KEY, history.slice(0, 15));
  }

  function getActiveProject() {
    const lib = projectLibrary();
    if (!lib) return null;
    const activeId = lib.getActiveProjectId();
    const projects = lib.getProjects();
    return projects.find(function (p) { return p.id === activeId; }) || projects[0] || null;
  }

  function setStatus(message, tone) {
    statusMessage = message || "";
    statusTone = tone || "info";
    const statusEl = document.querySelector("#settings-status-banner");
    if (statusEl) {
      statusEl.hidden = !statusMessage;
      statusEl.dataset.tone = statusTone;
      statusEl.textContent = statusMessage;
    }
  }

  function computePersistenceState() {
    const store = storage();
    if (!store) return { code: "unavailable", label: "Storage unavailable" };
    if (store.hasUnavailableIndexedData()) {
      return { code: "recovery-required", label: "Recovery required — IndexedDB data unavailable" };
    }
    if (store.getCorruptedKeys().length > 0) {
      return { code: "recovery-required", label: "Recovery required — corrupted records detected" };
    }
    if (!store.canUseLocalStorage() && !store.isAvailable()) {
      return { code: "unavailable", label: "Storage unavailable" };
    }
    if (storageState === "error") {
      return { code: "error", label: "Save failed" };
    }
    if (storageState === "saving") {
      return { code: "saving", label: "Saving…" };
    }
    return { code: "saved", label: "Saved locally" };
  }

  async function refreshEnvironmentDiagnostics() {
    const store = storage();
    if (store) {
      persistenceStatus = await store.getPersistenceStatus();
    } else {
      persistenceStatus = "unsupported";
    }
    if (navigator.storage && typeof navigator.storage.estimate === "function") {
      try {
        quotaEstimate = await navigator.storage.estimate();
      } catch {
        quotaEstimate = null;
      }
    } else {
      quotaEstimate = null;
    }
    if ("serviceWorker" in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && reg.active) {
          swStatusText = "Service worker active (app-shell caching enabled).";
        } else {
          swStatusText = "No active service worker registered in this build. Local storage remains available offline while this page is loaded.";
        }
      } catch {
        swStatusText = "Service worker status could not be checked.";
      }
    } else {
      swStatusText = "Service workers are not supported in this browser.";
    }
    const workspace = document.querySelector("#settings-workspace");
    if (workspace && !workspace.hidden && activeSection === "storage") {
      render();
    }
  }

  function sectionFromHash() {
    const hash = location.hash || "";
    const match = hash.match(/^#project-settings\/([a-z0-9-]+)/i);
    if (match && SECTIONS.some(function (s) { return s.id === match[1]; })) {
      return match[1];
    }
    return activeSection;
  }

  function renderAppearanceSection(settings) {
    const themePref = window.FictionTaleTheme?.getPreference?.() || "system";
    const resolvedTheme = window.FictionTaleTheme?.getTheme?.() || "light";
    return '' +
      '<div class="settings-section-header">' +
        '<h2>Appearance</h2>' +
        '<p>Customize the global interface theme, text scale, and visual effects across FictionTale. Story content and editor preferences are managed in their own sections.</p>' +
      '</div>' +
      '<div class="settings-grid">' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Theme</h3></div>' +
          '<p class="settings-hint">Currently rendering <strong>' + escapeHtml(resolvedTheme) + '</strong> mode.</p>' +
          '<div class="settings-choice-row" role="radiogroup" aria-label="Interface theme">' +
            ['light', 'dark', 'system'].map(function (mode) {
              const label = mode === 'light' ? 'Light' : mode === 'dark' ? 'Dark' : 'System preference';
              const checked = themePref === mode;
              return '<button type="button" class="settings-choice-chip' + (checked ? ' is-selected' : '') + '" role="radio" aria-checked="' + checked + '" data-setting-theme="' + mode + '">' + label + '</button>';
            }).join('') +
          '</div>' +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Interface text size</h3></div>' +
          '<p class="settings-hint">Scales navigation, cards, forms, and dialogs across the workspace without altering manuscript export formatting.</p>' +
          '<label class="settings-field"><span>Text scale</span>' +
            '<select data-app-setting="uiTextSize">' +
              '<option value="standard"' + (settings.uiTextSize === 'standard' ? ' selected' : '') + '>Standard (100%)</option>' +
              '<option value="large"' + (settings.uiTextSize === 'large' ? ' selected' : '') + '>Large (112%)</option>' +
              '<option value="xlarge"' + (settings.uiTextSize === 'xlarge' ? ' selected' : '') + '>Extra large (124%)</option>' +
            '</select>' +
          '</label>' +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Visual effects</h3></div>' +
          '<p class="settings-hint">Reduce shadows, translucent blurs, and decorative elevation effects.</p>' +
          '<label class="settings-toggle-row">' +
            '<input type="checkbox" data-app-setting-bool="reducedEffects"' + (settings.reducedEffects ? ' checked' : '') + '>' +
            '<span>Reduce visual effects (shadows &amp; blur)</span>' +
          '</label>' +
        '</article>' +
      '</div>';
  }

  function renderEditorSection(settings, project) {
    return '' +
      '<div class="settings-section-header">' +
        '<h2>Editor &amp; Writing</h2>' +
        '<p>Configure default editor display preferences and defaults for newly created stories. Existing manuscripts and saved story goals are never overwritten.</p>' +
      '</div>' +
      '<div class="settings-grid">' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Writing Editor Display</h3></div>' +
          '<p class="settings-hint">Applies visually to the Prose Writing Editor surface without changing stored manuscript text or formatting.</p>' +
          '<div class="settings-form-grid">' +
            '<label class="settings-field"><span>Editor font</span>' +
              '<select data-app-setting="editorFont">' +
                '<option value="serif"' + (settings.editorFont === 'serif' ? ' selected' : '') + '>Editorial Serif (EB Garamond)</option>' +
                '<option value="sans"' + (settings.editorFont === 'sans' ? ' selected' : '') + '>Interface Sans (Karla)</option>' +
                '<option value="mono"' + (settings.editorFont === 'mono' ? ' selected' : '') + '>Monospace</option>' +
              '</select>' +
            '</label>' +
            '<label class="settings-field"><span>Editor font size</span>' +
              '<select data-app-setting="editorFontSize">' +
                '<option value="compact"' + (settings.editorFontSize === 'compact' ? ' selected' : '') + '>Compact</option>' +
                '<option value="standard"' + (settings.editorFontSize === 'standard' ? ' selected' : '') + '>Standard</option>' +
                '<option value="large"' + (settings.editorFontSize === 'large' ? ' selected' : '') + '>Large</option>' +
              '</select>' +
            '</label>' +
            '<label class="settings-field"><span>Line spacing</span>' +
              '<select data-app-setting="editorLineSpacing">' +
                '<option value="1.5"' + (settings.editorLineSpacing === '1.5' ? ' selected' : '') + '>1.5 (Compact)</option>' +
                '<option value="1.75"' + (settings.editorLineSpacing === '1.75' ? ' selected' : '') + '>1.75 (Standard)</option>' +
                '<option value="2"' + (settings.editorLineSpacing === '2' ? ' selected' : '') + '>2.0 (Relaxed)</option>' +
              '</select>' +
            '</label>' +
            '<label class="settings-field"><span>Editor width</span>' +
              '<select data-app-setting="editorWidth">' +
                '<option value="narrow"' + (settings.editorWidth === 'narrow' ? ' selected' : '') + '>Narrow</option>' +
                '<option value="standard"' + (settings.editorWidth === 'standard' ? ' selected' : '') + '>Standard</option>' +
                '<option value="wide"' + (settings.editorWidth === 'wide' ? ' selected' : '') + '>Wide</option>' +
              '</select>' +
            '</label>' +
          '</div>' +
          '<label class="settings-toggle-row">' +
            '<input type="checkbox" data-app-setting-bool="showWordCount"' + (settings.showWordCount ? ' checked' : '') + '>' +
            '<span>Show live word count bar in Writing Editor</span>' +
          '</label>' +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>New Story Defaults</h3><span class="settings-scope-badge">New content only</span></div>' +
          '<p class="settings-hint">Used when creating a new story. Existing stories keep their own status and word goals.</p>' +
          '<div class="settings-form-grid">' +
            '<label class="settings-field"><span>Default story status</span>' +
              '<select data-app-setting="defaultStoryStatus">' +
                '<option value="drafting"' + (settings.defaultStoryStatus === 'drafting' ? ' selected' : '') + '>Drafting</option>' +
                '<option value="outline"' + (settings.defaultStoryStatus === 'outline' ? ' selected' : '') + '>Outline</option>' +
              '</select>' +
            '</label>' +
            '<label class="settings-field"><span>Default story word goal (0 = none)</span>' +
              '<input type="number" min="0" max="1000000" step="100" value="' + escapeHtml(settings.defaultStoryWordGoal) + '" data-app-setting-number="defaultStoryWordGoal">' +
            '</label>' +
          '</div>' +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Active Project Scope</h3><span class="settings-scope-badge">Project-specific</span></div>' +
          (project
            ? '<dl class="settings-dl">' +
                '<div><dt>Project</dt><dd>' + escapeHtml(project.name) + '</dd></div>' +
                '<div><dt>Genre</dt><dd>' + escapeHtml(project.genre || "Uncategorized") + '</dd></div>' +
                '<div><dt>Tags</dt><dd>' + (Array.isArray(project.tags) && project.tags.length ? escapeHtml(project.tags.join(", ")) : "None") + '</dd></div>' +
              '</dl>' +
              '<div class="settings-inline-actions"><a class="button button-secondary" href="#project-overview">Open Project Overview</a></div>'
            : '<p class="settings-hint">No active project selected. Open or create a project in the Project Library.</p>') +
        '</article>' +
      '</div>';
  }

  function renderAccessibilitySection(settings) {
    return '' +
      '<div class="settings-section-header">' +
        '<h2>Accessibility</h2>' +
        '<p>Adjust motion, contrast, and text size preferences. Preferences persist across reloads and respect system settings when configured.</p>' +
      '</div>' +
      '<div class="settings-grid">' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Motion &amp; Transitions</h3></div>' +
          '<p class="settings-hint">System preference currently reports <strong>' + (reducedMotionQuery.matches ? 'Reduced motion' : 'Standard motion') + '</strong>.</p>' +
          '<label class="settings-field"><span>Motion behavior</span>' +
            '<select data-app-setting="reducedMotion">' +
              '<option value="system"' + (settings.reducedMotion === 'system' ? ' selected' : '') + '>Follow system preference</option>' +
              '<option value="reduce"' + (settings.reducedMotion === 'reduce' ? ' selected' : '') + '>Always reduce motion</option>' +
              '<option value="full"' + (settings.reducedMotion === 'full' ? ' selected' : '') + '>Allow standard transitions</option>' +
            '</select>' +
          '</label>' +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Contrast &amp; Legibility</h3></div>' +
          '<p class="settings-hint">Increases border definition, focus ring visibility, and text contrast in both light and dark themes.</p>' +
          '<label class="settings-toggle-row">' +
            '<input type="checkbox" data-app-setting-bool="highContrast"' + (settings.highContrast ? ' checked' : '') + '>' +
            '<span>Enable high-contrast mode</span>' +
          '</label>' +
          '<label class="settings-field"><span>Interface text size</span>' +
            '<select data-app-setting="uiTextSize">' +
              '<option value="standard"' + (settings.uiTextSize === 'standard' ? ' selected' : '') + '>Standard (100%)</option>' +
              '<option value="large"' + (settings.uiTextSize === 'large' ? ' selected' : '') + '>Large (112%)</option>' +
              '<option value="xlarge"' + (settings.uiTextSize === 'xlarge' ? ' selected' : '') + '>Extra large (124%)</option>' +
            '</select>' +
          '</label>' +
        '</article>' +
        '<article class="settings-card settings-card-wide">' +
          '<div class="settings-card-head"><h3>Live Accessibility Preview</h3><span class="settings-scope-badge">Preview</span></div>' +
          '<div class="settings-a11y-preview">' +
            '<p class="settings-a11y-sample-title">Sample workspace card</p>' +
            '<p>Important statuses use clear text labels and icons rather than color alone.</p>' +
            '<div class="settings-a11y-badges">' +
              '<span class="settings-status-badge" data-state="saved">✓ Saved locally</span>' +
              '<span class="settings-status-badge" data-state="warning">! Action recommended</span>' +
              '<button type="button" class="button button-secondary">Focusable sample button</button>' +
            '</div>' +
          '</div>' +
        '</article>' +
      '</div>';
  }

  function renderStorageSection() {
    const store = storage();
    const persistState = computePersistenceState();
    const localOk = store ? store.canUseLocalStorage() : false;
    const idbOk = store ? store.isAvailable() : false;
    const usageBytes = store ? store.getUsageBytes() : null;
    const corruptedKeys = store ? store.getCorruptedKeys() : [];
    const persistenceLabels = {
      granted: "Granted (browser will try to preserve data)",
      "not-granted": "Not granted (browser may evict data under storage pressure)",
      unsupported: "Unsupported in this browser",
      error: "Could not check persistent storage status",
      checking: "Checking…"
    };

    return '' +
      '<div class="settings-section-header">' +
        '<h2>Data &amp; Storage</h2>' +
        '<p>Inspect local browser storage health, estimated usage, and offline availability. All creative data stays on this device unless you export a backup.</p>' +
      '</div>' +
      '<div class="settings-grid">' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Persistence &amp; Save Status</h3><span class="settings-status-badge" data-state="' + escapeHtml(persistState.code) + '">' + escapeHtml(persistState.label) + '</span></div>' +
          '<dl class="settings-dl">' +
            '<div><dt>localStorage</dt><dd>' + (localOk ? "Available" : "Unavailable") + '</dd></div>' +
            '<div><dt>IndexedDB (large records)</dt><dd>' + (idbOk ? "Available" : "Unavailable") + '</dd></div>' +
            '<div><dt>Corrupted records</dt><dd>' + (corruptedKeys.length ? corruptedKeys.length + " key(s) flagged" : "None detected") + '</dd></div>' +
            (lastStorageError ? '<div><dt>Last storage error</dt><dd>' + escapeHtml(lastStorageError) + '</dd></div>' : '') +
          '</dl>' +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Estimated Storage Usage</h3><span class="settings-scope-badge">Device-specific</span></div>' +
          '<dl class="settings-dl">' +
            '<div><dt>FictionTale data (estimated)</dt><dd>' + escapeHtml(usageBytes === null ? "Unavailable" : formatBytes(usageBytes)) + '</dd></div>' +
            '<div><dt>Browser origin quota (estimated)</dt><dd>' + (quotaEstimate && Number.isFinite(quotaEstimate.quota) ? escapeHtml(formatBytes(quotaEstimate.usage || 0) + " / " + formatBytes(quotaEstimate.quota)) : "Not reported by browser") + '</dd></div>' +
            '<div><dt>Persistent storage</dt><dd>' + escapeHtml(persistenceLabels[persistenceStatus] || persistenceStatus) + '</dd></div>' +
          '</dl>' +
          (persistenceStatus === "not-granted"
            ? '<div class="settings-inline-actions"><button type="button" class="button button-secondary" id="settings-request-persistence">Request persistent storage</button></div>'
            : '') +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Connection &amp; Offline Status</h3><span class="settings-status-badge" data-state="' + (navigator.onLine ? "saved" : "warning") + '">' + (navigator.onLine ? "Online" : "Offline") + '</span></div>' +
          '<p class="settings-hint">' + escapeHtml(swStatusText) + '</p>' +
          '<p class="settings-hint">App version: <strong>' + escapeHtml(self.FICTION_TALE_VERSION || "2.1") + '</strong></p>' +
        '</article>' +
        '<article class="settings-card settings-card-wide">' +
          '<div class="settings-card-head"><h3>Important Local Storage Notice</h3></div>' +
          '<p class="settings-hint">Clearing browser site data, using private/incognito windows, or losing access to this device can permanently remove locally stored projects. A browser download does not guarantee your file was kept—verify your exported JSON backups in a safe folder.</p>' +
        '</article>' +
      '</div>';
  }

  function renderBackupSection(project) {
    const history = getBackupHistory();
    return '' +
      '<div class="settings-section-header">' +
        '<h2>Backup &amp; Recovery</h2>' +
        '<p>Export individual projects or a full application backup, restore from saved JSON files, and manage destructive resets with explicit safeguards.</p>' +
      '</div>' +
      '<div class="settings-grid">' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Export Backups</h3></div>' +
          '<p class="settings-hint">Full backups include all projects, stories, characters, World Building, planning, deleted-record bins, and global preferences.</p>' +
          '<div class="settings-inline-actions">' +
            '<button type="button" class="button button-primary" id="settings-export-full">Download full backup (.json)</button>' +
            (project
              ? '<button type="button" class="button button-secondary" id="settings-export-project">Export active project (“' + escapeHtml(project.name) + '”)</button>'
              : '') +
          '</div>' +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Import &amp; Restore</h3></div>' +
          '<p class="settings-hint">Import an individual project file or restore a full library backup. You will be asked to confirm merge vs. replace before any data is overwritten.</p>' +
          '<div class="settings-inline-actions">' +
            '<button type="button" class="button button-secondary" id="settings-restore-open">Choose backup or project file…</button>' +
            '<input class="visually-hidden" id="settings-restore-file" type="file" accept=".json,application/json" aria-label="Choose a FictionTale backup or project JSON file">' +
          '</div>' +
        '</article>' +
        '<article class="settings-card settings-card-wide">' +
          '<div class="settings-card-head"><h3>Recent Backup &amp; Restore Activity</h3></div>' +
          (history.length
            ? '<ul class="settings-history-list">' + history.map(function (item) {
                return '<li><div><strong>' + escapeHtml(item.type === "full-backup" ? "Full backup" : item.type === "project-export" ? "Project export" : "Backup restore") + '</strong>' +
                  '<span>' + escapeHtml(item.scope || item.filename) + '</span></div>' +
                  '<small>' + escapeHtml(dateLabel(item.timestamp)) + ' · ' + escapeHtml(item.status) + '</small></li>';
              }).join('') + '</ul>'
            : '<p class="settings-hint">No backup or restore actions recorded on this device yet.</p>') +
        '</article>' +
        '<article class="settings-card settings-card-wide settings-danger-zone">' +
          '<div class="settings-card-head"><h3>Destructive Actions</h3><span class="settings-scope-badge">Requires confirmation</span></div>' +
          '<p class="settings-hint">Permanent resets cannot be undone unless you have a verified external backup file.</p>' +
          '<div class="settings-inline-actions">' +
            (project
              ? '<button type="button" class="button button-secondary" id="settings-clear-project">Clear active project data…</button>'
              : '') +
            '<button type="button" class="button button-secondary settings-danger-btn" id="settings-reset-app"><span>Hold to reset entire application…</span></button>' +
          '</div>' +
        '</article>' +
      '</div>';
  }

  function renderDeletedSection(project) {
    const lib = projectLibrary();
    const deletedStories = project && lib ? lib.readProject(project.id, DELETED_KEY, []) : [];
    const safeDeletedStories = Array.isArray(deletedStories) ? deletedStories : [];
    const characters = project && lib ? lib.readProject(project.id, CHARACTERS_KEY, []) : [];
    const archivedCharacters = Array.isArray(characters)
      ? characters.filter(function (c) { return c && c.archivedAt; })
      : [];
    const places = project && lib ? lib.readProject(project.id, PLACES_KEY, []) : [];
    const archivedPlaces = Array.isArray(places)
      ? places.filter(function (p) { return p && p.archivedAt; })
      : [];
    const worldEntries = project && lib ? lib.readProject(project.id, WORLD_ENTRIES_KEY, []) : [];
    const archivedEntries = Array.isArray(worldEntries)
      ? worldEntries.filter(function (e) { return e && e.archivedAt; })
      : [];
    const archivedWorldCount = archivedPlaces.length + archivedEntries.length;
    const allProjects = lib && typeof lib.getAllProjects === "function" ? lib.getAllProjects() : [];
    const archivedProjects = allProjects.filter(function (p) { return p && p.archivedAt; });

    return '' +
      '<div class="settings-section-header">' +
        '<h2>Recently Deleted &amp; Archived</h2>' +
        '<p>Restore or permanently delete recoverable records. Restoring preserves original stable IDs and returns records to their original project.</p>' +
      '</div>' +
      '<div class="settings-grid">' +
        '<article class="settings-card settings-card-wide">' +
          '<div class="settings-card-head"><h3>Deleted Stories' + (project ? ' in “' + escapeHtml(project.name) + '”' : '') + '</h3><span class="settings-scope-badge">' + safeDeletedStories.length + '</span></div>' +
          (!project
            ? '<p class="settings-hint">Open a project to view its deleted stories.</p>'
            : safeDeletedStories.length
              ? '<ul class="settings-deleted-list">' + safeDeletedStories.map(function (entry, index) {
                  const story = entry.story || entry;
                  return '<li><div><strong>' + escapeHtml(story.title || "Untitled story") + '</strong>' +
                    '<small>Story · Deleted ' + escapeHtml(dateLabel(entry.deletedAt) || "recently") + '</small></div>' +
                    '<div class="settings-inline-actions">' +
                      '<button type="button" class="button button-secondary" data-restore-deleted-story="' + index + '">Restore</button>' +
                      '<button type="button" class="button button-secondary" data-perm-delete-story="' + index + '">Delete permanently</button>' +
                    '</div></li>';
                }).join('') + '</ul>'
              : '<p class="settings-hint">No deleted stories in this project.</p>') +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Archived Characters</h3><span class="settings-scope-badge">' + archivedCharacters.length + '</span></div>' +
          (!project
            ? '<p class="settings-hint">Open a project to view archived characters.</p>'
            : archivedCharacters.length
              ? '<ul class="settings-deleted-list">' + archivedCharacters.map(function (c) {
                  return '<li><div><strong>' + escapeHtml(c.name || "Unnamed character") + '</strong>' +
                    '<small>Character · Archived ' + escapeHtml(dateLabel(c.archivedAt)) + '</small></div>' +
                    '<div class="settings-inline-actions">' +
                      '<button type="button" class="button button-secondary" data-restore-character="' + escapeHtml(c.id) + '">Restore</button>' +
                      '<button type="button" class="button button-secondary" data-perm-delete-character="' + escapeHtml(c.id) + '">Delete permanently</button>' +
                    '</div></li>';
                }).join('') + '</ul>'
              : '<p class="settings-hint">No archived characters in this project.</p>') +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Archived Projects</h3><span class="settings-scope-badge">' + archivedProjects.length + '</span></div>' +
          (archivedProjects.length
            ? '<ul class="settings-deleted-list">' + archivedProjects.map(function (p) {
                return '<li><div><strong>' + escapeHtml(p.name || "Untitled project") + '</strong>' +
                  '<small>Project · Archived ' + escapeHtml(dateLabel(p.archivedAt)) + '</small></div>' +
                  '<div class="settings-inline-actions">' +
                    '<button type="button" class="button button-secondary" data-restore-project="' + escapeHtml(p.id) + '">Restore</button>' +
                  '</div></li>';
              }).join('') + '</ul>'
            : '<p class="settings-hint">No archived projects in your library.</p>') +
        '</article>' +
        '<article class="settings-card">' +
          '<div class="settings-card-head"><h3>Archived World</h3><span class="settings-scope-badge">' + archivedWorldCount + '</span></div>' +
          (!project
            ? '<p class="settings-hint">Open a project to view archived places and world entries.</p>'
            : archivedWorldCount
              ? '<ul class="settings-deleted-list">' +
                  archivedPlaces.map(function (p) {
                    return '<li><div><strong>' + escapeHtml(p.name || p.title || "Unnamed place") + '</strong>' +
                      '<small>Place · Archived ' + escapeHtml(dateLabel(p.archivedAt)) + '</small></div>' +
                      '<div class="settings-inline-actions">' +
                        '<button type="button" class="button button-secondary" data-restore-place="' + escapeHtml(p.id) + '">Restore</button>' +
                        '<button type="button" class="button button-secondary" data-perm-delete-place="' + escapeHtml(p.id) + '">Delete permanently</button>' +
                      '</div></li>';
                  }).join('') +
                  archivedEntries.map(function (e) {
                    return '<li><div><strong>' + escapeHtml(e.name || e.title || "Unnamed entry") + '</strong>' +
                      '<small>World Entry · Archived ' + escapeHtml(dateLabel(e.archivedAt)) + '</small></div>' +
                      '<div class="settings-inline-actions">' +
                        '<button type="button" class="button button-secondary" data-restore-world-entry="' + escapeHtml(e.id) + '">Restore</button>' +
                        '<button type="button" class="button button-secondary" data-perm-delete-world-entry="' + escapeHtml(e.id) + '">Delete permanently</button>' +
                      '</div></li>';
                  }).join('') +
                '</ul>'
              : '<p class="settings-hint">No archived places or world entries in this project.</p>') +
        '</article>' +
      '</div>' +
      '<p class="settings-hint">Note: Planning items are deleted immediately when removed in their module and do not use a soft-delete bin.</p>';
  }

  function renderAboutSection() {
    const version = self.FICTION_TALE_VERSION || "2.1";
    return '' +
      '<div class="settings-section-header">' +
        '<h2>About &amp; Help</h2>' +
        '<p>Application version, getting started guide, and credits.</p>' +
      '</div>' +
      '<div class="settings-grid">' +
        '<article class="settings-card settings-card-wide">' +
          '<div class="settings-card-head"><h3>FictionTale</h3><span class="settings-scope-badge">Version ' + escapeHtml(version) + '</span></div>' +
          '<p class="settings-hint">Create original stories, memorable characters, and fictional worlds locally in your browser.</p>' +
          '<dl class="settings-dl">' +
            '<div><dt>Typography</dt><dd>Karla &amp; EB Garamond</dd></div>' +
            '<div><dt>License &amp; Use</dt><dd>Personal, non-commercial creative studio</dd></div>' +
          '</dl>' +
          '<div class="settings-inline-actions">' +
            '<a class="button button-secondary" href="#landing-page">Landing Page</a>' +
            '<a class="button button-secondary" href="#projects">Project Library</a>' +
          '</div>' +
        '</article>' +
        '<article class="settings-card settings-card-wide">' +
          '<div class="settings-card-head"><h3>Creative Studio Quick Start</h3></div>' +
          '<ol class="settings-quickstart-list">' +
            '<li><strong>Open a project.</strong> From the Project Library, open a sample project or create your own.</li>' +
            '<li><strong>Start a story.</strong> Choose Stories → New story, add a title, and begin drafting chapters.</li>' +
            '<li><strong>Add characters.</strong> Open Characters to create profiles, cast groups, and relationships.</li>' +
            '<li><strong>Build the setting.</strong> Under World Building, add Places and World Entries and link them to stories.</li>' +
            '<li><strong>Plan your next step.</strong> Use Planning for timelines, prompts, scene cards, moodboards, and goals.</li>' +
            '<li><strong>Keep a backup.</strong> Open Settings → Backup &amp; Recovery to download a copy of your work.</li>' +
          '</ol>' +
        '</article>' +
      '</div>';
  }

  function render() {
    const workspace = document.querySelector("#settings-workspace");
    if (!workspace) return;
    const settings = applyAppSettings(readAppSettings());
    const project = getActiveProject();

    const navHtml = SECTIONS.map(function (section) {
      const selected = section.id === activeSection;
      return '<button type="button" class="settings-nav-tab' + (selected ? ' is-active' : '') + '" ' +
        'role="tab" aria-selected="' + selected + '" data-settings-tab="' + section.id + '">' +
        escapeHtml(section.label) + '</button>';
    }).join('');

    let panelHtml = "";
    if (activeSection === "appearance") panelHtml = renderAppearanceSection(settings);
    else if (activeSection === "editor") panelHtml = renderEditorSection(settings, project);
    else if (activeSection === "accessibility") panelHtml = renderAccessibilitySection(settings);
    else if (activeSection === "storage") panelHtml = renderStorageSection();
    else if (activeSection === "backup") panelHtml = renderBackupSection(project);
    else if (activeSection === "deleted") panelHtml = renderDeletedSection(project);
    else if (activeSection === "about") panelHtml = renderAboutSection();

    workspace.innerHTML =
      '<header class="settings-header">' +
        '<div>' +
          '<h1 id="settings-title" tabindex="-1">Settings</h1>' +
          '<p class="settings-subtitle">Appearance, writing defaults, and backups.</p>' +
        '</div>' +
      '</header>' +
      '<div class="settings-status-banner" id="settings-status-banner" role="status" aria-live="polite" data-tone="' + escapeHtml(statusTone) + '"' + (statusMessage ? '' : ' hidden') + '>' + escapeHtml(statusMessage) + '</div>' +
      '<div class="settings-nav" role="tablist" aria-label="Settings sections">' + navHtml + '</div>' +
      '<div class="settings-panel" role="tabpanel">' + panelHtml + '</div>';
  }

  function restoreDeletedStory(index) {
    const project = getActiveProject();
    const lib = projectLibrary();
    if (!project || !lib) return;
    const deleted = lib.readProject(project.id, DELETED_KEY, []);
    if (!Array.isArray(deleted) || !deleted[index]) return;
    const entry = deleted[index];
    const story = entry.story || entry;
    if (!story || !story.id) {
      setStatus("This deleted story record is missing a valid ID and could not be restored.", "error");
      return;
    }
    const stories = lib.readProject(project.id, STORIES_KEY, []);
    const safeStories = Array.isArray(stories) ? stories.slice() : [];
    if (!safeStories.some(function (s) { return s && s.id === story.id; })) {
      safeStories.push({ ...story, updatedAt: new Date().toISOString() });
      if (!lib.writeProject(project.id, STORIES_KEY, safeStories)) {
        setStatus("Could not restore story. Check browser storage.", "error");
        return;
      }
    }
    const remaining = deleted.slice();
    remaining.splice(index, 1);
    lib.writeProject(project.id, DELETED_KEY, remaining);
    setStatus('Restored "' + (story.title || "Untitled story") + '" to ' + project.name + ".", "success");
    render();
  }

  function permanentlyDeleteStory(index) {
    const project = getActiveProject();
    const lib = projectLibrary();
    if (!project || !lib) return;
    const deleted = lib.readProject(project.id, DELETED_KEY, []);
    if (!Array.isArray(deleted) || !deleted[index]) return;
    const entry = deleted[index];
    const story = entry.story || entry;
    const remaining = deleted.slice();
    remaining.splice(index, 1);
    if (!lib.writeProject(project.id, DELETED_KEY, remaining)) {
      setStatus("Could not permanently delete the story. Check browser storage.", "error");
      return;
    }
    setStatus('Permanently deleted "' + (story.title || "Untitled story") + '".', "info");
    render();
  }

  function restoreArchivedCharacter(characterId) {
    const project = getActiveProject();
    const lib = projectLibrary();
    if (!project || !lib) return;
    const characters = lib.readProject(project.id, CHARACTERS_KEY, []);
    if (!Array.isArray(characters)) return;
    const target = characters.find(function (c) { return c && c.id === characterId; });
    if (!target) return;
    const next = characters.map(function (c) {
      if (!c || c.id !== characterId) return c;
      const copy = { ...c, updatedAt: new Date().toISOString() };
      delete copy.archivedAt;
      return copy;
    });
    if (!lib.writeProject(project.id, CHARACTERS_KEY, next)) {
      setStatus("Could not restore character. Check browser storage.", "error");
      return;
    }
    setStatus('Restored "' + (target.name || "Character") + '" to active cast.', "success");
    render();
  }

  function permanentlyDeleteCharacter(characterId) {
    const project = getActiveProject();
    const lib = projectLibrary();
    if (!project || !lib) return;
    const characters = lib.readProject(project.id, CHARACTERS_KEY, []);
    if (!Array.isArray(characters)) return;
    const target = characters.find(function (c) { return c && c.id === characterId; });
    const next = characters.filter(function (c) { return c && c.id !== characterId; });
    if (!lib.writeProject(project.id, CHARACTERS_KEY, next)) {
      setStatus("Could not delete character. Check browser storage.", "error");
      return;
    }
    setStatus('Permanently deleted "' + (target?.name || "Character") + '".', "info");
    render();
  }

  function restoreArchivedWorldItem(key, itemId, labelFallback) {
    const project = getActiveProject();
    const lib = projectLibrary();
    if (!project || !lib) return;
    const items = lib.readProject(project.id, key, []);
    if (!Array.isArray(items)) return;
    const target = items.find(function (item) { return item && item.id === itemId; });
    if (!target) return;
    const next = items.map(function (item) {
      if (!item || item.id !== itemId) return item;
      const copy = { ...item, updatedAt: new Date().toISOString() };
      delete copy.archivedAt;
      return copy;
    });
    if (!lib.writeProject(project.id, key, next)) {
      setStatus("Could not restore " + labelFallback.toLowerCase() + ". Check browser storage.", "error");
      return;
    }
    setStatus('Restored "' + (target.name || target.title || labelFallback) + '" to World Building.', "success");
    render();
  }

  function permanentlyDeleteWorldItem(key, itemId, labelFallback) {
    const project = getActiveProject();
    const lib = projectLibrary();
    if (!project || !lib) return;
    const items = lib.readProject(project.id, key, []);
    if (!Array.isArray(items)) return;
    const target = items.find(function (item) { return item && item.id === itemId; });
    const next = items.filter(function (item) { return item && item.id !== itemId; });
    if (!lib.writeProject(project.id, key, next)) {
      setStatus("Could not delete " + labelFallback.toLowerCase() + ". Check browser storage.", "error");
      return;
    }
    setStatus('Permanently deleted "' + (target?.name || target?.title || labelFallback) + '".', "info");
    render();
  }

  function openPermanentDeleteDialog(target) {
    pendingPermanentDelete = target;
    const dialog = document.querySelector("#settings-permanent-delete-dialog");
    const summary = document.querySelector("#settings-permanent-delete-summary");
    if (!dialog || !summary) return;
    summary.textContent = 'Permanently delete "' + target.label + '"? This action cannot be undone unless you have a backup.';
    dialog.showModal();
  }

  function openRestoreDialog(parsed, fileName) {
    pendingRestore = { parsed: parsed, fileName: fileName };
    const dialog = document.querySelector("#settings-restore-dialog");
    const summary = document.querySelector("#settings-restore-summary");
    const replaceAckWrap = document.querySelector("#settings-restore-replace-ack-wrap");
    const replaceAck = document.querySelector("#settings-restore-replace-ack");
    const submitBtn = document.querySelector("#settings-restore-confirm");
    if (!dialog || !summary) return;

    const count = Array.isArray(parsed.projects) ? parsed.projects.length : 0;
    const exported = parsed.exportedAt ? dateLabel(parsed.exportedAt) : "unknown date";
    const hasPrefs = Boolean(parsed.preferences);
    summary.textContent = '"' + fileName + '" contains ' + count + ' project' + (count === 1 ? '' : 's') +
      (hasPrefs ? ' and global preferences' : '') + ' (exported ' + exported + ').';

    const mergeRadio = document.querySelector('input[name="settings-restore-mode"][value="merge"]');
    if (mergeRadio) mergeRadio.checked = true;
    if (replaceAckWrap) replaceAckWrap.hidden = true;
    if (replaceAck) replaceAck.checked = false;
    if (submitBtn) submitBtn.disabled = false;
    dialog.showModal();
  }

  // Leave Settings for the Project Library and confirm there what was reset.
  function returnToLibrary(message) {
    setStatus("", "info");
    activeSection = "appearance";
    location.hash = "#projects";
    const notice = document.querySelector("#workspace-status");
    if (!notice) return;
    notice.textContent = "✓ " + message;
    notice.classList.add("is-visible");
    window.clearTimeout(returnToLibrary.timer);
    returnToLibrary.timer = window.setTimeout(function () {
      notice.classList.remove("is-visible");
    }, 5000);
  }

  function openResetDialog(scope, project) {
    pendingReset = { scope: scope, project: project };
    const dialog = document.querySelector("#settings-reset-dialog");
    const title = document.querySelector("#settings-reset-title");
    const summary = document.querySelector("#settings-reset-summary");
    const phraseWrap = document.querySelector("#settings-reset-phrase-wrap");
    const phraseInput = document.querySelector("#settings-reset-confirm-input");
    const confirmBtn = document.querySelector("#settings-reset-confirm");
    if (!dialog || !summary || !title) return;

    if (scope === "app") {
      title.textContent = "Reset entire application";
      summary.textContent = "This permanently deletes ALL projects, stories, characters, World Building, planning data, backup history, and preferences on this device.";
      if (phraseWrap) phraseWrap.hidden = false;
      if (phraseInput) phraseInput.value = "";
      if (confirmBtn) confirmBtn.disabled = true;
    } else if (project) {
      title.textContent = "Clear active project data";
      summary.textContent = 'This permanently removes all stories, characters, World Building, and planning inside "' + project.name + '". Other projects and global preferences will not be touched.';
      if (phraseWrap) phraseWrap.hidden = true;
      if (confirmBtn) confirmBtn.disabled = false;
    }
    dialog.showModal();
  }

  function bindEvents() {
    const workspace = document.querySelector("#settings-workspace");
    if (!workspace) return;

    workspace.addEventListener("click", async function (event) {
      const tab = event.target.closest("[data-settings-tab]");
      if (tab) {
        activeSection = tab.dataset.settingsTab;
        setStatus("", "info");
        render();
        if (activeSection === "storage") refreshEnvironmentDiagnostics();
        return;
      }

      const themeBtn = event.target.closest("[data-setting-theme]");
      if (themeBtn && window.FictionTaleTheme?.setTheme) {
        const saved = window.FictionTaleTheme.setTheme(themeBtn.dataset.settingTheme);
        setStatus(saved ? "Theme preference updated." : "Theme applied for this session, but could not be saved.", saved ? "success" : "warning");
        render();
        return;
      }

      if (event.target.id === "settings-request-persistence" && storage()) {
        const result = await storage().requestPersistence();
        persistenceStatus = result;
        setStatus(
          result === "granted"
            ? "Persistent storage granted by your browser."
            : "Browser did not grant persistent storage.",
          result === "granted" ? "success" : "warning"
        );
        render();
        return;
      }

      if (event.target.id === "settings-export-full" && projectLibrary()) {
        const res = projectLibrary().exportLibraryBackup();
        setStatus(res?.ok ? "Full backup file downloaded (" + res.projectCount + " projects). Verify the file was saved safely." : "Could not create full backup.", res?.ok ? "success" : "error");
        render();
        return;
      }

      if (event.target.id === "settings-export-project" && projectLibrary()) {
        const project = getActiveProject();
        if (project) {
          const res = projectLibrary().exportProject(project.id);
          setStatus(res?.ok ? 'Project file downloaded for "' + project.name + '".' : "Could not export project.", res?.ok ? "success" : "error");
          render();
        }
        return;
      }

      if (event.target.id === "settings-restore-open") {
        document.querySelector("#settings-restore-file")?.click();
        return;
      }

      if (event.target.id === "settings-clear-project") {
        const project = getActiveProject();
        if (project) openResetDialog("project", project);
        return;
      }

      if (event.target.id === "settings-reset-app") {
        return;
      }

      const restoreStoryBtn = event.target.closest("[data-restore-deleted-story]");
      if (restoreStoryBtn) {
        restoreDeletedStory(Number(restoreStoryBtn.dataset.restoreDeletedStory));
        return;
      }

      const permDeleteStoryBtn = event.target.closest("[data-perm-delete-story]");
      if (permDeleteStoryBtn) {
        const idx = Number(permDeleteStoryBtn.dataset.permDeleteStory);
        const project = getActiveProject();
        const deleted = project && projectLibrary() ? projectLibrary().readProject(project.id, DELETED_KEY, []) : [];
        const entry = Array.isArray(deleted) ? deleted[idx] : null;
        const story = entry ? (entry.story || entry) : null;
        if (story) {
          openPermanentDeleteDialog({ kind: "story", index: idx, label: story.title || "Untitled story" });
        }
        return;
      }

      const restoreCharBtn = event.target.closest("[data-restore-character]");
      if (restoreCharBtn) {
        restoreArchivedCharacter(restoreCharBtn.dataset.restoreCharacter);
        return;
      }

      const permDeleteCharBtn = event.target.closest("[data-perm-delete-character]");
      if (permDeleteCharBtn) {
        const id = permDeleteCharBtn.dataset.permDeleteCharacter;
        const project = getActiveProject();
        const chars = project && projectLibrary() ? projectLibrary().readProject(project.id, CHARACTERS_KEY, []) : [];
        const target = Array.isArray(chars) ? chars.find(function (c) { return c && c.id === id; }) : null;
        if (target) {
          openPermanentDeleteDialog({ kind: "character", id: id, label: target.name || "Unnamed character" });
        }
        return;
      }

      const restoreProjBtn = event.target.closest("[data-restore-project]");
      if (restoreProjBtn && projectLibrary()?.archiveProject) {
        projectLibrary().archiveProject(restoreProjBtn.dataset.restoreProject, false);
        setStatus("Project restored to active library.", "success");
        render();
        return;
      }

      const restorePlaceBtn = event.target.closest("[data-restore-place]");
      if (restorePlaceBtn) {
        restoreArchivedWorldItem(PLACES_KEY, restorePlaceBtn.dataset.restorePlace, "Place");
        return;
      }

      const permDeletePlaceBtn = event.target.closest("[data-perm-delete-place]");
      if (permDeletePlaceBtn) {
        const id = permDeletePlaceBtn.dataset.permDeletePlace;
        const project = getActiveProject();
        const places = project && projectLibrary() ? projectLibrary().readProject(project.id, PLACES_KEY, []) : [];
        const target = Array.isArray(places) ? places.find(function (p) { return p && p.id === id; }) : null;
        if (target) {
          openPermanentDeleteDialog({ kind: "place", id: id, label: target.name || target.title || "Unnamed place" });
        }
        return;
      }

      const restoreEntryBtn = event.target.closest("[data-restore-world-entry]");
      if (restoreEntryBtn) {
        restoreArchivedWorldItem(WORLD_ENTRIES_KEY, restoreEntryBtn.dataset.restoreWorldEntry, "World entry");
        return;
      }

      const permDeleteEntryBtn = event.target.closest("[data-perm-delete-world-entry]");
      if (permDeleteEntryBtn) {
        const id = permDeleteEntryBtn.dataset.permDeleteWorldEntry;
        const project = getActiveProject();
        const entries = project && projectLibrary() ? projectLibrary().readProject(project.id, WORLD_ENTRIES_KEY, []) : [];
        const target = Array.isArray(entries) ? entries.find(function (e) { return e && e.id === id; }) : null;
        if (target) {
          openPermanentDeleteDialog({ kind: "world-entry", id: id, label: target.name || target.title || "Unnamed entry" });
        }
      }
    });

    workspace.addEventListener("keydown", function (event) {
      const tab = event.target.closest("[data-settings-tab]");
      if (!tab) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const idx = SECTIONS.findIndex(function (s) { return s.id === tab.dataset.settingsTab; });
      if (idx === -1) return;
      const nextIdx = event.key === "ArrowRight" ? (idx + 1) % SECTIONS.length : (idx - 1 + SECTIONS.length) % SECTIONS.length;
      activeSection = SECTIONS[nextIdx].id;
      render();
      const nextTab = workspace.querySelector('[data-settings-tab="' + activeSection + '"]');
      if (nextTab) nextTab.focus();
    });

    workspace.addEventListener("change", async function (event) {
      if (event.target.id === "settings-restore-file") {
        const file = event.target.files && event.target.files[0];
        event.target.value = "";
        if (!file) return;
        if (file.size > 100 * 1024 * 1024) {
          setStatus("Choose a backup or project file that is 100 MB or smaller.", "error");
          return;
        }
        try {
          const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
          if (parsed && parsed.format === "FictionTales-library-backup" && parsed.version === 1 && Array.isArray(parsed.projects)) {
            openRestoreDialog(parsed, file.name);
            return;
          }
          if (parsed && parsed.format === "FictionTales-project" && parsed.version === 1 && parsed.project && parsed.data) {
            if (projectLibrary()?.importProjectObject) {
              const res = await projectLibrary().importProjectObject(parsed);
              recordBackupHistory({
                type: "project-import",
                scope: res.projectName || parsed.project.name || file.name,
                filename: file.name,
                status: res.ok ? "imported" : "failed"
              });
              setStatus(res.message, res.ok ? "success" : "error");
              render();
              return;
            }
          }
          setStatus("Unsupported file format. Choose a FictionTale full backup (.json) or project (.project.json) file.", "error");
        } catch {
          setStatus("Could not read that JSON file. Check that it is valid JSON.", "error");
        }
        return;
      }

      const selectKey = event.target.dataset.appSetting;
      if (selectKey) {
        const next = readAppSettings();
        next[selectKey] = event.target.value;
        const ok = writeAppSettings(next);
        setStatus(ok ? "Preference saved." : "Applied for this session, but browser storage could not save it.", ok ? "success" : "warning");
        if (activeSection === "accessibility") render();
        return;
      }

      const boolKey = event.target.dataset.appSettingBool;
      if (boolKey) {
        const next = readAppSettings();
        next[boolKey] = event.target.checked;
        const ok = writeAppSettings(next);
        setStatus(ok ? "Preference saved." : "Applied for this session, but browser storage could not save it.", ok ? "success" : "warning");
        return;
      }

      const numKey = event.target.dataset.appSettingNumber;
      if (numKey) {
        const next = readAppSettings();
        next[numKey] = event.target.value;
        const ok = writeAppSettings(next);
        setStatus(ok ? "Preference saved." : "Applied for this session, but browser storage could not save it.", ok ? "success" : "warning");
        return;
      }

    });

    // Dialog bindings
    const restoreDialog = document.querySelector("#settings-restore-dialog");
    if (restoreDialog) {
      document.querySelector("#settings-restore-cancel")?.addEventListener("click", function () {
        pendingRestore = null;
        window.FictionTaleUI?.closeDialog?.(restoreDialog) || restoreDialog.close();
      });
      restoreDialog.addEventListener("change", function () {
        const mode = document.querySelector('input[name="settings-restore-mode"]:checked')?.value || "merge";
        const ackWrap = document.querySelector("#settings-restore-replace-ack-wrap");
        const ack = document.querySelector("#settings-restore-replace-ack");
        const submitBtn = document.querySelector("#settings-restore-confirm");
        if (ackWrap) ackWrap.hidden = mode !== "replace";
        if (submitBtn) submitBtn.disabled = mode === "replace" && !(ack && ack.checked);
      });
      document.querySelector("#settings-restore-form")?.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!pendingRestore || !projectLibrary()?.restoreLibraryBackup) return;
        const mode = document.querySelector('input[name="settings-restore-mode"]:checked')?.value || "merge";
        const res = await projectLibrary().restoreLibraryBackup(pendingRestore.parsed, mode);
        recordBackupHistory({
          type: "restore-" + mode,
          scope: res.projectCount + " projects",
          filename: pendingRestore.fileName,
          status: res.ok ? "restored" : "failed"
        });
        pendingRestore = null;
        window.FictionTaleUI?.closeDialog?.(restoreDialog) || restoreDialog.close();
        applyAppSettings(readAppSettings());
        setStatus(res.message, res.ok ? "success" : "error");
        render();
      });
    }

    const resetDialog = document.querySelector("#settings-reset-dialog");
    if (resetDialog) {
      document.querySelector("#settings-reset-cancel")?.addEventListener("click", function () {
        pendingReset = null;
        window.FictionTaleUI?.closeDialog?.(resetDialog) || resetDialog.close();
      });
      document.querySelector("#settings-reset-confirm-input")?.addEventListener("input", function (event) {
        const confirmBtn = document.querySelector("#settings-reset-confirm");
        if (confirmBtn && pendingReset?.scope === "app") {
          confirmBtn.disabled = event.target.value.trim() !== "RESET";
        }
      });
      document.querySelector("#settings-reset-form")?.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!pendingReset) return;
        const current = pendingReset;
        pendingReset = null;
        if (current.scope === "app") {
          try {
            await storage().clearAppData();
            try { window.localStorage.removeItem("fictiontale-next-theme"); } catch {}
            window.FictionTaleTheme?.setTheme?.("system");
            applyAppSettings(DEFAULT_APP_SETTINGS);
            await projectLibrary()?.refreshFromStorage?.();
            window.FictionTaleUI?.closeDialog?.(resetDialog) || resetDialog.close();
            returnToLibrary("Application data and preferences were reset.");
          } catch (error) {
            window.FictionTaleUI?.closeDialog?.(resetDialog) || resetDialog.close();
            setStatus(error instanceof Error ? error.message : "Could not reset application data.", "error");
          }
          return;
        }
        if (current.scope === "project" && current.project && projectLibrary()) {
          const keys = projectLibrary().getProjectDataKeys();
          let ok = true;
          keys.forEach(function (key) {
            const scoped = "FictionTales.projects." + current.project.id + "." + key.slice("FictionTales.".length);
            if (!storage().remove(scoped)) ok = false;
          });
          await storage().flush();
          window.FictionTaleUI?.closeDialog?.(resetDialog) || resetDialog.close();
          if (ok) {
            returnToLibrary('Cleared all content inside "' + current.project.name + '".');
          } else {
            setStatus("Some project records could not be cleared.", "warning");
            render();
          }
        }
      });
    }

    const permDeleteDialog = document.querySelector("#settings-permanent-delete-dialog");
    if (permDeleteDialog) {
      document.querySelector("#settings-permanent-delete-cancel")?.addEventListener("click", function () {
        pendingPermanentDelete = null;
        window.FictionTaleUI?.closeDialog?.(permDeleteDialog) || permDeleteDialog.close();
      });
      document.querySelector("#settings-permanent-delete-confirm")?.addEventListener("click", function () {
        const target = pendingPermanentDelete;
        pendingPermanentDelete = null;
        window.FictionTaleUI?.closeDialog?.(permDeleteDialog) || permDeleteDialog.close();
        if (!target) return;
        if (target.kind === "story") permanentlyDeleteStory(target.index);
        else if (target.kind === "character") permanentlyDeleteCharacter(target.id);
        else if (target.kind === "place") permanentlyDeleteWorldItem(PLACES_KEY, target.id, "Place");
        else if (target.kind === "world-entry") permanentlyDeleteWorldItem(WORLD_ENTRIES_KEY, target.id, "World entry");
      });
    }
  }

  (function holdToReset() {
    let timer = 0;
    let held = null;
    let lastHold = 0;
    function find(event) {
      return event.target.closest ? event.target.closest("#settings-reset-app") : null;
    }
    function cancel() {
      window.clearTimeout(timer);
      if (held) held.classList.remove("is-holding");
      held = null;
      lastHold = Date.now();
    }
    // Letting go of the hold would otherwise count as a click outside and close the pop-up.
    function keepOpenThroughRelease(button) {
      const dialog = document.querySelector("#settings-reset-dialog");
      if (!dialog || !button.dataset.pointerHeld) return;
      dialog.setAttribute("closedby", "closerequest");
      function restore() {
        document.removeEventListener("pointerup", restore, true);
        document.removeEventListener("pointercancel", restore, true);
        delete button.dataset.pointerHeld;
        window.setTimeout(function () { dialog.setAttribute("closedby", "any"); }, 50);
      }
      document.addEventListener("pointerup", restore, true);
      document.addEventListener("pointercancel", restore, true);
    }
    function start(button) {
      if (held) return;
      held = button;
      button.classList.add("is-holding");
      timer = window.setTimeout(function () {
        cancel();
        openResetDialog("app", null);
        keepOpenThroughRelease(button);
      }, 1000);
    }
    document.addEventListener("pointerdown", function (event) {
      const button = find(event);
      if (button && event.button === 0) {
        button.dataset.pointerHeld = "true";
        start(button);
      }
    });
    ["pointerup", "pointercancel", "keyup"].forEach(function (name) {
      document.addEventListener(name, function () { if (held) cancel(); });
    });
    document.addEventListener("pointermove", function (event) {
      if (!held) return;
      const box = held.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) cancel();
    });
    window.addEventListener("blur", function () { if (held) cancel(); });
    window.addEventListener("hashchange", function () { if (held) cancel(); });
    document.addEventListener("keydown", function (event) {
      const button = find(event);
      if (!button || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      if (!event.repeat) start(button);
    });
    document.addEventListener("contextmenu", function (event) {
      if (find(event)) event.preventDefault();
    });
    // A key still held from the hold must not press a button inside the pop-up.
    document.addEventListener("keydown", function (event) {
      if (event.repeat && (event.key === "Enter" || event.key === " ") &&
          event.target.closest && event.target.closest("#settings-reset-dialog")) event.preventDefault();
    }, true);
    // Screen readers activate with a click that has no pointer or key hold.
    document.addEventListener("click", function (event) {
      if (find(event) && event.detail === 0 && Date.now() - lastHold > 500) openResetDialog("app", null);
    });
  })();

  window.FictionTaleSettings = {
    getAppSettings: readAppSettings,
    applyAppSettings: applyAppSettings,
    recordBackupHistory: recordBackupHistory,
    getBackupHistory: getBackupHistory,
    render: render
  };

  // Apply saved preferences immediately to avoid theme/accessibility flash.
  applyAppSettings(readAppSettings());

  if (storage()?.ready) {
    storage().ready.then(function () {
      applyAppSettings(readAppSettings());
      refreshEnvironmentDiagnostics();
    });
  }

  reducedMotionQuery.addEventListener("change", function () {
    const current = readAppSettings();
    if (current.reducedMotion === "system") {
      applyAppSettings(current);
    }
  });

  window.addEventListener("fictiontale-storage-pending", function () {
    storageState = "saving";
  });

  window.addEventListener("fictiontale-storage-updated", function (event) {
    storageState = "saved";
    lastStorageError = "";
    if (event.detail?.key === APP_SETTINGS_KEY) {
      applyAppSettings(readAppSettings());
    }
  });

  window.addEventListener("fictiontale-storage-error", function (event) {
    storageState = "error";
    lastStorageError = event.detail?.message || "A storage write failed.";
    const workspace = document.querySelector("#settings-workspace");
    if (workspace && !workspace.hidden && activeSection === "storage") {
      render();
    }
  });

  window.addEventListener("online", function () {
    const workspace = document.querySelector("#settings-workspace");
    if (workspace && !workspace.hidden && activeSection === "storage") render();
  });

  window.addEventListener("offline", function () {
    const workspace = document.querySelector("#settings-workspace");
    if (workspace && !workspace.hidden && activeSection === "storage") render();
  });

  window.addEventListener("fictiontale-theme-changed", function () {
    const workspace = document.querySelector("#settings-workspace");
    if (workspace && !workspace.hidden && activeSection === "appearance") render();
  });

  document.addEventListener("fictiontale-settings-render", function () {
    activeSection = sectionFromHash();
    render();
    refreshEnvironmentDiagnostics();
  });

  document.addEventListener("DOMContentLoaded", function () {
    applyAppSettings(readAppSettings());
    bindEvents();
  });
})();
