(function () {
  "use strict";

  const STORAGE_KEY = "fictiontale-next-theme";
  const THEME_COLORS = { light: "#fff0d6", dark: "#0b1238" };

  const root = document.documentElement;
  const systemQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  let storageUnavailable = false;

  function readSavedTheme() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved === "light" || saved === "dark" ? saved : null;
    } catch (error) {
      if (!(error instanceof DOMException)) {
        throw error;
      }
      storageUnavailable = true;
      return null;
    }
  }

  function saveTheme(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
      return true;
    } catch (error) {
      if (!(error instanceof DOMException)) {
        throw error;
      }
      return false;
    }
  }

  function systemTheme() {
    return systemQuery.matches ? "dark" : "light";
  }

  // Runs immediately (this script is loaded synchronously in <head>),
  // so the right theme is in place before the first paint.
  function applyTheme(theme) {
    root.dataset.theme = theme;
    if (themeColorMeta) {
      themeColorMeta.setAttribute("content", THEME_COLORS[theme]);
    }

    const themeButton = document.getElementById("theme-toggle");
    if (themeButton) {
      themeButton.setAttribute(
        "aria-label",
        "Switch to " + (theme === "dark" ? "light" : "dark") + " mode"
      );
    }

    // Sun/moon switches (role="switch") report the state instead of changing their label.
    document.querySelectorAll("[data-theme-switch]").forEach(function (switchButton) {
      switchButton.setAttribute("aria-checked", String(theme === "dark"));
    });
  }

  // Shared by every theme control on the site. Returns whether the choice was saved.
  function toggleTheme() {
    const nextTheme = root.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme);
    return saveTheme(nextTheme);
  }

  window.FictionTaleTheme = { toggle: toggleTheme };

  applyTheme(readSavedTheme() || systemTheme());

  // Follow the system theme live, until the visitor picks one themselves.
  systemQuery.addEventListener("change", function () {
    if (!readSavedTheme()) {
      applyTheme(systemTheme());
    }
  });

  document.addEventListener("DOMContentLoaded", function () {
    const themeButton = document.getElementById("theme-toggle");
    const themeStatus = document.getElementById("theme-status");
    const updateList = document.querySelector(".update-list");
    const emptyUpdatesMessage = document.querySelector(".updates-empty");

    // Button label depends on the DOM, so sync it once the page exists.
    applyTheme(root.dataset.theme);

    // Single source of truth for the version shown in the footer.
    if (self.FICTION_TALE_VERSION) {
      document.querySelectorAll("[data-app-version]").forEach(function (element) {
        element.textContent = "Version " + self.FICTION_TALE_VERSION;
      });
    }

    if (updateList && emptyUpdatesMessage) {
      emptyUpdatesMessage.hidden = updateList.children.length > 0;
    }

    if (!themeButton || !themeStatus) {
      return;
    }

    if (storageUnavailable) {
      themeStatus.textContent =
        "Theme preference could not be read. The theme follows your system preference.";
    }

    themeButton.addEventListener("click", function () {
      const saved = toggleTheme();

      themeStatus.textContent = saved
        ? (root.dataset.theme === "dark" ? "Dark mode enabled." : "Light mode enabled.")
        : "Theme changed for this session, but your browser could not save the preference.";
    });
  });
})();
