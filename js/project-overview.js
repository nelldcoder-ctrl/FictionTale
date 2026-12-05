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
  let pendingImport = null;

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

  function longDateLabel(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(date);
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
    const hasScenes = countRecords(scenes) > 0;
    const draftComplete = storyRecords.some(function (story) {
      return story.status === "complete" || story.status === "completed" || story.draftComplete === true;
    });

    const milestones = [
      { name: "Story Outline", condition: "At least one story exists with an outline", complete: planningRecords > 0 },
      { name: "Characters", condition: "At least one character exists", complete: hasCharacters },
      { name: "Worldbuilding", condition: "At least one place, world entry, or lore entry exists", complete: hasWorldbuilding },
      { name: "Scenes", condition: "At least one structured scene exists", complete: hasScenes },
      { name: "Draft Complete", condition: "A defined story completion condition is met", complete: draftComplete }
    ];
    const percent = Math.round((milestones.filter(function (item) { return item.complete; }).length / milestones.length) * 100);
    return { percent: percent, milestones: milestones };
  }

  function getProjectCover(project) {
    const service = window.FictionTaleProjectLibrary;
    const cover = service ? service.getProjectCover(project) : read("FictionTales.projects." + project.id + "." + PROJECT_COVER_KEY.slice("FictionTales.".length), "");
    const hasCover = typeof cover === "string" && cover.trim() && !cover.endsWith("CreativeStudio-banner.png");
    return hasCover ? cover : "";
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
    ring.setAttribute("aria-label", "Project progress: " + progress.percent + "% complete");
    document.querySelector("#project-progress-percent").textContent = progress.percent + "%";
    document.querySelector("#project-progress-milestones").innerHTML = progress.milestones.map(function (milestone) {
      return '<tr class="' + (milestone.complete ? "is-complete" : "") + '">' +
        '<th scope="row"><span class="milestone-mark" aria-hidden="true"></span>' +
        escapeHtml(milestone.name) +
        '<span class="visually-hidden"> — ' + (milestone.complete ? "complete" : "not started") + '</span></th>' +
        '<td>' + escapeHtml(milestone.condition) + '</td>' +
        '</tr>';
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
      container.innerHTML = '<li class="activity-empty">No recent project activity is recorded yet.</li>';
      return;
    }
    container.innerHTML = activity
      .sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); })
      .slice(0, 4)
      .map(function (item) {
        return '<li class="activity-item"><span>' + escapeHtml(item.label) +
          '</span><time datetime="' + escapeHtml(item.date || "") + '">' +
          escapeHtml(dateLabel(item.date) || "Recorded date unavailable") + '</time></li>';
      }).join("");
  }

  function setMeta(itemId, textId, text) {
    document.querySelector(textId).textContent = text;
    document.querySelector(itemId).hidden = !text;
  }

  function renderWorkspace() {
    const project = getActiveProject();
    const workspace = document.querySelector("#project-workspace");
    if (!workspace || workspace.hidden) return;

    const banner = document.querySelector("#workspace-banner");
    const coverElement = document.querySelector("#workspace-cover");

    if (!project) {
      document.querySelector("#workspace-project-title").textContent = "No active project";
      document.querySelector("#workspace-project-description").textContent = "Choose or create a project in the Project Library.";
      setMeta("#workspace-project-genre-item", "#workspace-project-genre", "");
      setMeta("#workspace-project-edited-item", "#workspace-project-edited", "");
      document.querySelector("#workspace-project-select").innerHTML = "";
      document.querySelector("#workspace-recent-activity").innerHTML =
        '<li class="activity-empty">No recent project activity is recorded yet.</li>';
      document.querySelector("#project-progress-percent").textContent = "0%";
      document.querySelector("#project-progress-milestones").innerHTML = "";
      document.querySelector("#workspace-continue span").textContent = "Open Project Library";
      coverElement.hidden = true;
      banner.classList.remove("has-cover");
      return;
    }

    document.querySelector("#workspace-project-title").textContent = project.name;
    document.querySelector("#workspace-project-description").textContent =
      project.description || "A new creative project.";
    setMeta("#workspace-project-genre-item", "#workspace-project-genre", project.genre || "Uncategorized");
    const edited = longDateLabel(project.updatedAt || project.lastOpenedAt);
    setMeta("#workspace-project-edited-item", "#workspace-project-edited", edited ? "Last edited: " + edited : "");

    const cover = getProjectCover(project);
    if (cover) {
      coverElement.onerror = function () {
        coverElement.onerror = null;
        coverElement.hidden = true;
        banner.classList.remove("has-cover");
      };
      coverElement.src = cover;
      coverElement.hidden = false;
      banner.classList.add("has-cover");
    } else {
      coverElement.removeAttribute("src");
      coverElement.hidden = true;
      banner.classList.remove("has-cover");
    }

    renderProjectSelector(project);
    renderProgress(project);
    renderActivity(project);
    document.querySelector("#workspace-continue span").textContent = "Continue Working";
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
    showStatus(names[moduleName] + " is Coming Soon. It is available in a later FictionTale milestone.");
  }

  function bindWorkspaceEvents() {
    const workspace = document.querySelector("#project-workspace");
    const menuToggle = document.querySelector("#workspace-menu-toggle");
    const sidebar = document.querySelector("#workspace-sidebar");

    function setMenuOpen(open) {
      sidebar.classList.toggle("is-open", open);
      workspace.classList.toggle("is-menu-open", open);
      menuToggle.setAttribute("aria-expanded", String(open));
    }

    menuToggle.addEventListener("click", function () {
      setMenuOpen(!sidebar.classList.contains("is-open"));
    });

    // Close the mobile menu by tapping outside it, pressing Escape, or choosing a link.
    workspace.addEventListener("click", function (event) {
      if (event.target === workspace) setMenuOpen(false);
    });
    sidebar.addEventListener("click", function (event) {
      if (event.target.closest(".workspace-nav-link")) setMenuOpen(false);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && sidebar.classList.contains("is-open")) {
        setMenuOpen(false);
        menuToggle.focus();
      }
    });

    document.querySelector("#workspace-project-select").addEventListener("change", function (event) {
      if (window.FictionTaleProjectLibrary) {
        window.FictionTaleProjectLibrary.setActiveProject(event.target.value);
      }
    });

    document.querySelector("#workspace-theme-toggle").addEventListener("click", function () {
      if (window.FictionTaleTheme && !window.FictionTaleTheme.toggle()) {
        showStatus("Theme changed for this session, but your browser could not save the preference.");
      }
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
        const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Choose a FictionTale content JSON object.");
        }
        const source = parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
        const included = [];
        SUPPORTED_CONTENT_KEYS.forEach(function (key) {
          const shortKey = key.slice("FictionTales.".length);
          if (!Object.prototype.hasOwnProperty.call(source, key) && !Object.prototype.hasOwnProperty.call(source, shortKey)) return;
          const value = Object.prototype.hasOwnProperty.call(source, key) ? source[key] : source[shortKey];
          if (Array.isArray(value) || (value && typeof value === "object")) {
            included.push({ key: key, value: value });
          }
        });
        if (!included.length) {
          showStatus("No supported project content was found. Supported: characters, stories, places, world entries, planning, scenes, lore, series, and drafts.");
          return;
        }
        pendingImport = { projectId: project.id, fileName: file.name, included: included };
        document.querySelector("#workspace-import-summary").textContent =
          '"' + file.name + '" contains ' + included.length + " supported content collection" +
          (included.length === 1 ? "." : "s.");
        document.querySelector("#workspace-import-collections").textContent =
          "Included: " + included.map(function (entry) {
            return entry.key.replace("FictionTales.", "").replace(/\.v\d+$/, "");
          }).join(", ");
        document.querySelector("#workspace-import-dialog").showModal();
      } catch (error) {
        showStatus(error instanceof Error ? error.message : "The content file could not be imported.");
      }
    });

    document.querySelector("#workspace-import-cancel").addEventListener("click", function () {
      pendingImport = null;
      document.querySelector("#workspace-import-dialog").close();
    });

    document.querySelector("#workspace-import-form").addEventListener("submit", function (event) {
      event.preventDefault();
      if (!pendingImport || !window.FictionTaleProjectLibrary) return;
      const mode = document.querySelector('input[name="workspace-import-mode"]:checked').value;
      let imported = 0;
      let failed = 0;

      pendingImport.included.forEach(function (entry) {
        let value = entry.value;
        if (mode === "merge") {
          const existing = window.FictionTaleProjectLibrary.readProject(
            pendingImport.projectId,
            entry.key,
            Array.isArray(entry.value) ? [] : {}
          );
          if (Array.isArray(existing) && Array.isArray(value)) {
            const seen = new Set(existing.map(function (item) { return JSON.stringify(item); }));
            value = existing.concat(value.filter(function (item) {
              const serialized = JSON.stringify(item);
              if (seen.has(serialized)) return false;
              seen.add(serialized);
              return true;
            }));
          } else if (existing && typeof existing === "object" && value && typeof value === "object") {
            value = { ...existing, ...value };
          }
        }
        if (window.FictionTaleProjectLibrary.writeProject(pendingImport.projectId, entry.key, value)) {
          imported += 1;
        } else {
          failed += 1;
        }
      });

      const dialog = document.querySelector("#workspace-import-dialog");
      if (dialog.open) dialog.close();
      pendingImport = null;
      renderWorkspace();
      if (failed) {
        showStatus("Imported " + imported + " collection" + (imported === 1 ? "" : "s") +
          "; " + failed + " could not be saved. Check browser storage.");
      } else {
        showStatus("Imported " + imported + " supported content collection" +
          (imported === 1 ? "." : "s."));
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
    window.scrollTo(0, 0);
    renderWorkspace();
  });

  window.addEventListener("hashchange", function () {
    if (location.hash === "#project-overview") {
      window.requestAnimationFrame(renderWorkspace);
    }
  });
})();
