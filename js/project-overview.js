(function () {
  "use strict";

  const PROJECTS_KEY = "FictionTales.projects.v1";
  const ACTIVE_PROJECT_KEY = "FictionTales.active-project.v1";
  const PROJECT_COVER_KEY = "FictionTales.project-cover.v1";
  const SUPPORTED_CONTENT_KEYS = [
    "FictionTales.characters.v1",
    "FictionTales.stories.v1",
    "FictionTales.story-drafts.v1",
    "FictionTales.book-series.v1",
    "FictionTales.dialogue-drafts.v1",
    "FictionTales.places.v1",
    "FictionTales.world-entries.v1",
    "FictionTales.planning.v1",
    "FictionTales.lore.v1",
    "FictionTales.cinema-scenes.v1",
    "FictionTales.cast-groups.v1"
  ];

  let statusTimer = 0;

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/"/g, "&quot;");
  }

  function read(key, fallback) {
    return window.FictionTaleStorage ? window.FictionTaleStorage.read(key, fallback) : fallback;
  }

  function write(key, value) {
    return window.FictionTaleStorage ? window.FictionTaleStorage.write(key, value) : false;
  }

  function dateLabel(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
  }

  function showStatus(message) {
    const status = document.querySelector("#workspace-status");
    if (!status) return;
    status.textContent = message;
    status.classList.add("is-visible");
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(function () {
      status.classList.remove("is-visible");
    }, 3600);
  }

  function getActiveProject() {
    const projects = window.FictionTaleProjectLibrary
      ? window.FictionTaleProjectLibrary.getProjects()
      : [];
    const activeId = window.FictionTaleProjectLibrary
      ? window.FictionTaleProjectLibrary.getActiveProjectId()
      : read(ACTIVE_PROJECT_KEY, "");
    return projects.find(function (project) { return project.id === activeId; }) || projects[0] || null;
  }

  function countRecords(value) {
    if (Array.isArray(value)) return value.length;
    if (value && typeof value === "object") return Object.keys(value).length;
    return 0;
  }

  function calculateProgress(project) {
    const service = window.FictionTaleProjectLibrary;
    if (!service) return { percent: 0, milestones: [] };

    const stories = service.readProject(project.id, "FictionTales.stories.v1", []);
    const planning = service.readProject(project.id, "FictionTales.planning.v1", {});
    const characters = service.readProject(project.id, "FictionTales.characters.v1", []);
    const places = service.readProject(project.id, "FictionTales.places.v1", []);
    const worldEntries = service.readProject(project.id, "FictionTales.world-entries.v1", []);
    const lore = service.readProject(project.id, "FictionTales.lore.v1", []);
    const scenes = service.readProject(project.id, "FictionTales.cinema-scenes.v1", []);

    const storyRecords = Array.isArray(stories) ? stories : [];
    const planningRecords = planning && typeof planning === "object"
      ? countRecords(planning.outline)
      : 0;
    const hasCharacters = countRecords(characters) > 0;
    const hasWorldbuilding = countRecords(places) + countRecords(worldEntries) + countRecords(lore) > 0;
    const hasScenes =
      countRecords(scenes) > 0 ||
      storyRecords.some(function (story) {
        return Array.isArray(story.chapters) && story.chapters.length > 0;
      });
    const draftComplete = storyRecords.some(function (story) {
      return story.status === "complete" || story.status === "completed" || story.draftComplete === true;
    });

    const milestones = [
      { name: "Story Outline", complete: planningRecords > 0 },
      { name: "Characters", complete: hasCharacters },
      { name: "Worldbuilding", complete: hasWorldbuilding },
      { name: "Scenes", complete: hasScenes },
      { name: "Draft Complete", complete: draftComplete }
    ];
    const percent = Math.round((milestones.filter(function (item) { return item.complete; }).length / milestones.length) * 100);
    return { percent: percent, milestones: milestones };
  }

  function getProjectCover(project) {
    const service = window.FictionTaleProjectLibrary;
    const cover = service ? service.getProjectCover(project) : read("FictionTales.projects." + project.id + "." + PROJECT_COVER_KEY.slice("FictionTales.".length), "");
    return typeof cover === "string" && cover.trim() ? cover : "assets/images/CreativeStudio-banner.png";
  }

  function renderProjectSelector(project) {
    const select = document.querySelector("#workspace-project-select");
    if (!select) return;
    const projects = window.FictionTaleProjectLibrary
      ? window.FictionTaleProjectLibrary.getProjects()
      : [];
    select.innerHTML = projects.map(function (entry) {
      return '<option value="' + escapeHtml(entry.id) + '"' +
        (entry.id === project.id ? " selected" : "") + ">" +
        escapeHtml(entry.name) + "</option>";
    }).join("");
  }

  function renderProgress(project) {
    const progress = calculateProgress(project);
    const ring = document.querySelector("#project-progress-ring");
    ring.style.setProperty("--progress", progress.percent + "%");
    document.querySelector("#project-progress-percent").textContent = progress.percent + "%";
    document.querySelector("#project-progress-milestones").innerHTML = progress.milestones.map(function (milestone) {
      return '<div class="progress-milestone' + (milestone.complete ? " is-complete" : "") + '">' +
        '<span>' + escapeHtml(milestone.name) + '</span>' +
        '<span>' + (milestone.complete ? "Complete" : "Not started") + '</span>' +
        '</div>';
    }).join("");
  }

  function renderActivity(project) {
    const container = document.querySelector("#workspace-recent-activity");
    const activity = [];
    if (project.lastOpenedAt) {
      activity.push({ label: "Project opened", date: project.lastOpenedAt });
    }
    if (project.updatedAt && project.updatedAt !== project.createdAt) {
      activity.push({ label: "Project metadata updated", date: project.updatedAt });
    }
    if (project.createdAt) {
      activity.push({ label: "Project created", date: project.createdAt });
    }

    if (!activity.length) {
      container.innerHTML = '<p class="activity-empty">No recent project activity is recorded yet.</p>';
      return;
    }
    container.innerHTML = activity
      .sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); })
      .slice(0, 4)
      .map(function (item) {
        return '<div class="activity-item"><time>' + escapeHtml(dateLabel(item.date) || "Recorded date unavailable") + '</time><span>' + escapeHtml(item.label) + '</span></div>';
      }).join("");
  }

  function renderWorkspace() {
    const project = getActiveProject();
    const workspace = document.querySelector("#project-workspace");
    if (!workspace || workspace.hidden) return;

    if (!project) {
      document.querySelector("#workspace-project-title").textContent = "No active project";
      document.querySelector("#workspace-project-description").textContent = "Choose or create a project in the Project Library.";
      document.querySelector("#workspace-project-genre").textContent = "";
      document.querySelector("#workspace-project-edited").textContent = "";
      document.querySelector("#workspace-project-select").innerHTML = "";
      document.querySelector("#workspace-recent-activity").innerHTML =
        '<p class="activity-empty">No recent project activity is recorded yet.</p>';
      document.querySelector("#project-progress-percent").textContent = "0%";
      document.querySelector("#project-progress-milestones").innerHTML = "";
      document.querySelector("#workspace-continue").textContent = "Open Project Library";
      return;
    }

    document.querySelector("#workspace-project-title").textContent = project.name;
    document.querySelector("#workspace-project-description").textContent =
      project.description || "A new creative project.";
    document.querySelector("#workspace-project-genre").textContent = project.genre || "Uncategorized";
    const edited = dateLabel(project.updatedAt || project.lastOpenedAt);
    document.querySelector("#workspace-project-edited").textContent = edited ? "Edited " + edited : "";

    const cover = getProjectCover(project);
    const coverElement = document.querySelector("#workspace-cover");
    coverElement.src = cover;
    coverElement.onerror = function () {
      coverElement.onerror = null;
      coverElement.src = "assets/images/CreativeStudio-banner.png";
    };

    renderProjectSelector(project);
    renderProgress(project);
    renderActivity(project);
    document.querySelector("#workspace-continue").textContent = "Continue Working";
  }

  function chooseModule(moduleName) {
    const names = {
      stories: "Stories",
      characters: "Characters",
      worldbuilding: "Worldbuilding",
      planning: "Planning",
      "scene-studio": "Scene Studio",
      settings: "Settings"
    };
    showStatus(names[moduleName] + " is preserved for its dedicated reconstruction milestone.");
  }

  function bindWorkspaceEvents() {
    const menuToggle = document.querySelector("#workspace-menu-toggle");
    const sidebar = document.querySelector("#workspace-sidebar");
    menuToggle.addEventListener("click", function () {
      const open = sidebar.classList.toggle("is-open");
      menuToggle.setAttribute("aria-expanded", String(open));
    });

    document.querySelector("#workspace-project-select").addEventListener("change", function (event) {
      if (window.FictionTaleProjectLibrary) {
        window.FictionTaleProjectLibrary.setActiveProject(event.target.value);
      }
    });

    document.querySelector("#workspace-theme-toggle").addEventListener("click", function () {
      const root = document.documentElement;
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      document.querySelector('meta[name="theme-color"]').setAttribute("content", next === "dark" ? "#0b1238" : "#fff0d6");
      try {
        window.localStorage.setItem("fictiontale-next-theme", next);
      } catch (error) {
        // The selected theme remains active for this session.
      }
      document.querySelector("#workspace-theme-toggle").setAttribute(
        "aria-label",
        "Switch to " + (next === "dark" ? "light" : "dark") + " mode"
      );
    });

    document.querySelector("#workspace-continue").addEventListener("click", function () {
      const project = getActiveProject();
      if (!project) {
        location.hash = "#projects";
        return;
      }
      const stories = window.FictionTaleProjectLibrary
        ? window.FictionTaleProjectLibrary.readProject(project.id, "FictionTales.stories.v1", [])
        : [];
      if (Array.isArray(stories) && stories.length) {
        chooseModule("stories");
      } else {
        showStatus("Create the first story in the Stories module.");
        chooseModule("stories");
      }
    });

    document.querySelector("#workspace-new-story").addEventListener("click", function () {
      chooseModule("stories");
    });

    document.querySelector("#workspace-export").addEventListener("click", function () {
      const project = getActiveProject();
      if (!project) {
        showStatus("Open a project before exporting.");
        return;
      }
      if (window.FictionTaleProjectLibrary) {
        window.FictionTaleProjectLibrary.exportProject(project.id);
      }
    });

    document.querySelector("#workspace-import").addEventListener("click", function () {
      document.querySelector("#workspace-import-file").click();
    });

    document.querySelector("#workspace-import-file").addEventListener("change", async function (event) {
      const file = event.currentTarget.files && event.currentTarget.files[0];
      event.currentTarget.value = "";
      if (!file) return;
      const project = getActiveProject();
      if (!project) {
        showStatus("Open a project before importing content.");
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        showStatus("Choose a content JSON file that is 20 MB or smaller.");
        return;
      }
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Choose a FictionTale content JSON object.");
        }
        const source = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
        let imported = 0;
        const service = window.FictionTaleProjectLibrary;
        SUPPORTED_CONTENT_KEYS.forEach(function (key) {
          const shortKey = key.slice("FictionTales.".length);
          if (!Object.prototype.hasOwnProperty.call(source, key) && !Object.prototype.hasOwnProperty.call(source, shortKey)) return;
          const value = Object.prototype.hasOwnProperty.call(source, key) ? source[key] : source[shortKey];
          if (Array.isArray(value) || (value && typeof value === "object")) {
            if (service.writeProject(project.id, key, value)) imported += 1;
          }
        });
        if (!imported) {
          showStatus("No supported project content was found. Supported: characters, stories, places, world entries, planning, scenes, lore, series, and drafts.");
          return;
        }
        renderWorkspace();
        showStatus("Imported " + imported + " supported content collection" + (imported === 1 ? "." : "s."));
      } catch (error) {
        showStatus(error instanceof Error ? error.message : "The content file could not be imported.");
      }
    });

    document.querySelectorAll("[data-workspace-link], [data-workspace-page]").forEach(function (link) {
      link.addEventListener("click", function (event) {
        const moduleName = link.dataset.workspaceLink || link.dataset.workspacePage;
        if (moduleName && moduleName !== "overview") {
          event.preventDefault();
          chooseModule(moduleName);
        }
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bindWorkspaceEvents();
  });

  document.addEventListener("fictiontale-workspace-route", function () {
    renderWorkspace();
  });

  window.addEventListener("hashchange", function () {
    if (location.hash === "#project-overview") {
      window.requestAnimationFrame(renderWorkspace);
    }
  });
})();
