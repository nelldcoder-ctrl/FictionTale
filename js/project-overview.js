(function () {
  "use strict";

  const ACTIVE_PROJECT_KEY = "FictionTales.active-project.v1";
  const PROJECT_COVER_KEY = "FictionTales.project-cover.v1";
  const SUPPORTED_CONTENT_KEYS = [
    "FictionTales.characters.v1",
    "FictionTales.stories.v1",
    "FictionTales.story-drafts.v1",
    "FictionTales.writing-recovery.v1",
    "FictionTales.book-series.v1",
    "FictionTales.dialogue-drafts.v1",
    "FictionTales.places.v1",
    "FictionTales.world-entries.v1",
    "FictionTales.planning.v1",
    "FictionTales.lore.v1",
    "FictionTales.cinema-scenes.v1",
    "FictionTales.cinema-library.v1",
    "FictionTales.cinema-progress.v1",
    "FictionTales.cast-groups.v1"
  ];

  const MODULE_HASHES = {
    overview: "#project-overview",
    stories: "#project-stories",
    characters: "#project-characters",
    worldbuilding: "#project-worldbuilding",
    planning: "#project-planning",
    "scene-studio": "#project-scene-studio",
    fictioncinema: "#fictioncinema",
    settings: "#project-settings"
  };

  const SECONDARY_MODULES = new Set(["planning", "scene-studio"]);

  const MODULE_DETAILS = {
    stories: {
      title: "Stories",
      summary: "Draft chapters, organize story arcs, and keep word-count goals in sight.",
      icon: '<svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5ZM12 6.5v13"/></svg>'
    },
    characters: {
      title: "Characters",
      summary: "Build profiles, relationships, and cast groups for everyone who steps onto the page.",
      icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></svg>'
    },
    worldbuilding: {
      title: "World Building",
      summary: "Collect places, artifacts, factions, and lore entries across your fictional setting.",
      icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>'
    },
    planning: {
      title: "Planning",
      summary: "Map story outlines, key events, and series timelines before drafting scenes.",
      icon: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 3v3M16 3v3M8 13h2M12 13h2M8 16.5h2M12 16.5h2"/></svg>'
    },
    "scene-studio": {
      title: "Scene Studio",
      summary: "Compose dialogue and visual-novel-inspired scenes ready for FictionCinema.",
      icon: '<svg viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="11" rx="1.5"/><path d="m3 9 2.5-5 4 1-2.5 5M9.5 5l4 1-2.5 5M13.5 6l4 1-2.5 5"/></svg>'
    },
    settings: {
      title: "Settings",
      summary: "Review project metadata, tags, cover artwork, and export or backup preferences.",
      icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a2 2 0 0 0 .4 2.2l.1.1-1.8 1.8-.1-.1a2 2 0 0 0-2.2-.4 2 2 0 0 0-1.2 1.8V20H11v-.6a2 2 0 0 0-1.2-1.8 2 2 0 0 0-2.2.4l-.1.1-1.8-1.8.1-.1A2 2 0 0 0 6 13.9 2 2 0 0 0 4.2 13H3v-2h1.2A2 2 0 0 0 6 9.9a2 2 0 0 0-.4-2.2l-.1-.1 1.8-1.8.1.1a2 2 0 0 0 2.2.4A2 2 0 0 0 10.8 4V3h2v1.1A2 2 0 0 0 14 5.3a2 2 0 0 0 2.2-.4l.1-.1 1.8 1.8-.1.1A2 2 0 0 0 17.6 9a2 2 0 0 0 1.8 1.2H21v2h-1.6A2 2 0 0 0 17.6 13z"/></svg>'
    }
  };

  let statusTimer = 0;
  let pendingImport = null;
  let pendingModuleNotice = "";

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function read(key, fallback) {
    return window.FictionTaleStorage ? window.FictionTaleStorage.read(key, fallback) : fallback;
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

  function getContinueStory(project) {
    const service = window.FictionTaleProjectLibrary;
    if (!project || !service) return null;
    const stories = service.readProject(project.id, "FictionTales.stories.v1", []);
    if (!Array.isArray(stories)) return null;
    return stories.filter(function (story) {
      return story && typeof story.id === "string" && story.id;
    }).reduce(function (mostRecent, story) {
      if (!mostRecent) return story;
      return String(story.updatedAt || "") > String(mostRecent.updatedAt || "")
        ? story
        : mostRecent;
    }, null);
  }

  function countRecords(value) {
    if (Array.isArray(value)) return value.length;
    if (value && typeof value === "object") return Object.keys(value).length;
    return 0;
  }

  function currentWorkspacePage() {
    const hash = location.hash;
    for (const [page, targetHash] of Object.entries(MODULE_HASHES)) {
      if (hash === targetHash || hash.startsWith(targetHash + "/")) {
        return page;
      }
    }
    return "overview";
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
      { name: "Story Outline", condition: "At least one story exists with an outline", complete: storyRecords.length > 0 && planningRecords > 0 },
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
    if (!projects.length) {
      select.replaceChildren();
      return;
    }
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
      .toSorted(function (a, b) { return (b.date || "").localeCompare(a.date || ""); })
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

  function syncWorkspaceNavState(page) {
    document.querySelectorAll(".workspace-navigation [data-workspace-page], #mobile-pill-workspace [data-workspace-page], #mobile-workspace-more [data-workspace-page]").forEach(function (link) {
      const active = link.dataset.workspacePage === page;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    const moreTrigger = document.querySelector("#mobile-more-trigger");
    if (moreTrigger) {
      moreTrigger.classList.toggle("is-active", SECONDARY_MODULES.has(page));
    }

    window.requestAnimationFrame(function () {
      window.FictionTaleUI?.syncMobilePills();
    });
  }

  function getModuleStats(project, moduleName) {
    const service = window.FictionTaleProjectLibrary;
    if (!project || !service) return [];

    if (moduleName === "stories") {
      const stories = service.readProject(project.id, "FictionTales.stories.v1", []);
      const drafts = service.readProject(project.id, "FictionTales.story-drafts.v1", {});
      return [
        { label: "Stories", value: countRecords(stories) },
        { label: "Drafts", value: countRecords(drafts) }
      ];
    }
    if (moduleName === "characters") {
      const chars = service.readProject(project.id, "FictionTales.characters.v1", []);
      const groups = service.readProject(project.id, "FictionTales.cast-groups.v1", []);
      return [
        { label: "Characters", value: countRecords(chars) },
        { label: "Cast Groups", value: countRecords(groups) }
      ];
    }
    if (moduleName === "worldbuilding") {
      const places = service.readProject(project.id, "FictionTales.places.v1", []);
      const world = service.readProject(project.id, "FictionTales.world-entries.v1", []);
      const lore = service.readProject(project.id, "FictionTales.lore.v1", []);
      return [
        { label: "Places", value: countRecords(places) },
        { label: "World Entries", value: countRecords(world) },
        { label: "Lore", value: countRecords(lore) }
      ];
    }
    if (moduleName === "planning") {
      const planning = service.readProject(project.id, "FictionTales.planning.v1", {});
      const series = service.readProject(project.id, "FictionTales.book-series.v1", []);
      const outlines = Array.isArray(planning?.outlines) ? planning.outlines : [];
      const acts = outlines.reduce(function (total, outline) {
        return total + (Array.isArray(outline.acts) ? outline.acts.length : 0);
      }, 0);
      const beats = outlines.reduce(function (total, outline) {
        return total + (Array.isArray(outline.acts) ? outline.acts.reduce(function (actTotal, act) {
          return actTotal + (Array.isArray(act.sequences) ? act.sequences.reduce(function (sequenceTotal, sequence) {
            return sequenceTotal + (Array.isArray(sequence.beats) ? sequence.beats.length : 0);
          }, 0) : 0);
        }, 0) : 0);
      }, 0);
      return [
        { label: "Outline Beats", value: countRecords(planning?.outline) },
        { label: "Plot Outlines", value: countRecords(outlines) },
        { label: "Acts", value: acts },
        { label: "Plot Beats", value: beats },
        { label: "Timeline Events", value: countRecords(planning?.events) },
        { label: "Prompts", value: countRecords(planning?.prompts) },
        { label: "Scene Cards", value: countRecords(planning?.sceneCards) },
        { label: "Series", value: countRecords(series) },
        { label: "Active Goals", value: (Array.isArray(planning?.goals) ? planning.goals.filter(function (g) { return g.status === "active"; }).length : 0) },
        { label: "Notes", value: countRecords(planning?.notes) },
        { label: "Open Tasks", value: (Array.isArray(planning?.tasks) ? planning.tasks.filter(function (t) { return t.status === "todo" || t.status === "in_progress"; }).length : 0) },
        { label: "Continuity Issues", value: (Array.isArray(planning?.continuityIssues) ? planning.continuityIssues.filter(function (i) { return i.status === "open" || i.status === "reviewing"; }).length : 0) }
      ];
    }
    if (moduleName === "scene-studio") {
      const scenes = service.readProject(project.id, "FictionTales.cinema-scenes.v1", []);
      const dialogue = service.readProject(project.id, "FictionTales.dialogue-drafts.v1", {});
      return [
        { label: "Scenes", value: countRecords(scenes) },
        { label: "Dialogue Drafts", value: countRecords(dialogue) }
      ];
    }
    if (moduleName === "settings") {
      const tags = Array.isArray(project.tags) ? project.tags.length : 0;
      return [
        { label: "Genre", value: project.genre || "Uncategorized" },
        { label: "Tags", value: tags },
        { label: "Cover", value: getProjectCover(project) ? "Custom" : "Default" }
      ];
    }
    return [];
  }

  function renderModulePreview(page, project) {
    const preview = document.querySelector("#workspace-module-preview");
    const overview = document.querySelector("#workspace-overview-panel");
    const storyLibrary = document.querySelector("#story-library");
    const characterManagement = document.querySelector("#character-management-workspace");
    const worldbuilding = document.querySelector("#worldbuilding-workspace");
    const planning = document.querySelector("#planning-workspace");
    const sceneStudio = document.querySelector("#scene-studio-workspace");
    const fictionCinema = document.querySelector("#fictioncinema-workspace");
    const settingsWorkspace = document.querySelector("#settings-workspace");
    const workspace = document.querySelector("#project-workspace");
    if (!preview || !overview) return;

    const development = document.querySelector("#character-development-workspace");
    if (page !== "characters" && development) development.hidden = true;
    if (page !== "worldbuilding" && worldbuilding) worldbuilding.hidden = true;
    if (page !== "planning" && planning) planning.hidden = true;
    if (page !== "settings" && settingsWorkspace) settingsWorkspace.hidden = true;

    if (workspace) {
      workspace.classList.toggle("cinema-dedicated", page === "fictioncinema");
    }

    if (page === "fictioncinema") {
      overview.hidden = true;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = true;
      if (characterManagement) characterManagement.hidden = true;
      if (sceneStudio) sceneStudio.hidden = true;
      if (fictionCinema) fictionCinema.hidden = false;
      document.dispatchEvent(new CustomEvent("fictiontale-fictioncinema-render", {
        detail: { projectId: project ? project.id : "" }
      }));
      return;
    }

    if (fictionCinema) fictionCinema.hidden = true;

    if (page === "scene-studio") {
      overview.hidden = true;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = true;
      if (characterManagement) characterManagement.hidden = true;
      if (sceneStudio) sceneStudio.hidden = false;
      document.dispatchEvent(new CustomEvent("fictiontale-scene-studio-render", {
        detail: { projectId: project ? project.id : "" }
      }));
      return;
    }

    if (sceneStudio) sceneStudio.hidden = true;

    if (page === "overview") {
      overview.hidden = false;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = true;
      if (characterManagement) characterManagement.hidden = true;
      return;
    }

    if (page === "stories") {
      overview.hidden = true;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = false;
      if (characterManagement) characterManagement.hidden = true;
      return;
    }

    if (page === "characters") {
      overview.hidden = true;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = true;
      if (sceneStudio) sceneStudio.hidden = true;
      const development = document.querySelector("#character-development-workspace");
      if (location.hash.startsWith("#project-characters/development")) {
        if (characterManagement) characterManagement.hidden = true;
        if (development) development.hidden = false;
        document.dispatchEvent(new CustomEvent("fictiontale-character-development-render", {
          detail: { projectId: project ? project.id : "" }
        }));
      } else {
        if (development) development.hidden = true;
        if (characterManagement) characterManagement.hidden = false;
        document.dispatchEvent(new CustomEvent("fictiontale-character-management-render", {
          detail: { projectId: project ? project.id : "" }
        }));
      }
      return;
    }

    if (page === "worldbuilding") {
      pendingModuleNotice = "";
      overview.hidden = true;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = true;
      if (characterManagement) characterManagement.hidden = true;
      if (development) development.hidden = true;
      if (sceneStudio) sceneStudio.hidden = true;
      if (worldbuilding) worldbuilding.hidden = false;
      document.dispatchEvent(new CustomEvent("fictiontale-worldbuilding-render", {
        detail: { projectId: project ? project.id : "" }
      }));
      return;
    }

    if (page === "settings") {
      pendingModuleNotice = "";
      overview.hidden = true;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = true;
      if (characterManagement) characterManagement.hidden = true;
      if (worldbuilding) worldbuilding.hidden = true;
      if (development) development.hidden = true;
      if (planning) planning.hidden = true;
      if (sceneStudio) sceneStudio.hidden = true;
      if (fictionCinema) fictionCinema.hidden = true;
      if (settingsWorkspace) settingsWorkspace.hidden = false;
      document.dispatchEvent(new CustomEvent("fictiontale-settings-render", {
        detail: { projectId: project ? project.id : "" }
      }));
      return;
    }

    if (page === "planning") {
      pendingModuleNotice = "";
      overview.hidden = true;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = true;
      if (characterManagement) characterManagement.hidden = true;
      if (worldbuilding) worldbuilding.hidden = true;
      if (development) development.hidden = true;
      if (sceneStudio) sceneStudio.hidden = true;
      if (planning) planning.hidden = false;
      document.dispatchEvent(new CustomEvent("fictiontale-planning-render", {
        detail: { projectId: project ? project.id : "" }
      }));
      return;
    }

    if (characterManagement) characterManagement.hidden = true;
    const details = MODULE_DETAILS[page] || MODULE_DETAILS.stories;
    overview.hidden = true;
    preview.hidden = false;
    if (storyLibrary) storyLibrary.hidden = true;

    document.querySelector("#workspace-module-icon").innerHTML = details.icon;
    document.querySelector("#workspace-module-title").textContent = details.title;
    document.querySelector("#workspace-module-summary").textContent = project
      ? details.summary + ' Currently inspecting "' + project.name + '".'
      : details.summary + " Open or create a project in the Project Library to populate records.";

    if (page === "settings") {
      pendingModuleNotice = "";
      overview.hidden = true;
      preview.hidden = true;
      if (storyLibrary) storyLibrary.hidden = true;
      if (characterManagement) characterManagement.hidden = true;
      if (worldbuilding) worldbuilding.hidden = true;
      if (development) development.hidden = true;
      if (planning) planning.hidden = true;
      if (sceneStudio) sceneStudio.hidden = true;
      if (fictionCinema) fictionCinema.hidden = true;
      if (settingsWorkspace) settingsWorkspace.hidden = false;
      document.dispatchEvent(new CustomEvent("fictiontale-settings-render", {
        detail: { projectId: project ? project.id : "" }
      }));
      return;
    }

    if (page === "planning") {
      const actions = document.querySelector("#workspace-module-preview .workspace-module-actions");
      if (actions && !actions.querySelector('[href="#project-characters/relationships"]')) {
        const relationshipLink = document.createElement("a");
        relationshipLink.className = "button button-secondary";
        relationshipLink.href = "#project-characters/relationships";
        relationshipLink.textContent = "Open Character Relationships";
        actions.insertBefore(relationshipLink, actions.firstChild);
      }
    } else {
      const actions = document.querySelector("#workspace-module-preview .workspace-module-actions");
      const relationshipLink = actions && actions.querySelector('[href="#project-characters/relationships"]');
      if (relationshipLink) relationshipLink.remove();
    }

    const stats = getModuleStats(project, page);
    const statsEl = document.querySelector("#workspace-module-stats");
    if (stats.length) {
      statsEl.innerHTML = stats.map(function (stat) {
        return '<div class="workspace-module-stat">' +
          '<span class="workspace-module-stat-value">' + escapeHtml(stat.value) + '</span>' +
          '<span class="workspace-module-stat-label">' + escapeHtml(stat.label) + '</span>' +
          '</div>';
      }).join("");
      statsEl.hidden = false;
    } else {
      statsEl.replaceChildren();
      statsEl.hidden = true;
    }
  }

  function renderWorkspace() {
    const project = getActiveProject();
    const workspace = document.querySelector("#project-workspace");
    if (!workspace || workspace.hidden) return;

    const page = currentWorkspacePage();
    syncWorkspaceNavState(page);
    renderModulePreview(page, project);

    const banner = document.querySelector("#workspace-banner");
    const coverElement = document.querySelector("#workspace-cover");

    if (!project) {
      document.querySelector("#workspace-project-title").textContent = "No active project";
      document.querySelector("#workspace-project-description").textContent = "Choose or create a project in the Project Library.";
      setMeta("#workspace-project-genre-item", "#workspace-project-genre", "");
      setMeta("#workspace-project-edited-item", "#workspace-project-edited", "");
      document.querySelector("#workspace-project-select").replaceChildren();
      document.querySelector("#workspace-recent-activity").innerHTML =
        '<li class="activity-empty">No recent project activity is recorded yet.</li>';
      document.querySelector("#project-progress-ring").style.setProperty("--progress", "0%");
      document.querySelector("#project-progress-ring").setAttribute("aria-label", "Project progress: 0% complete");
      document.querySelector("#project-progress-percent").textContent = "0%";
      document.querySelector("#project-progress-milestones").replaceChildren();
      document.querySelector("#workspace-continue span").textContent = "Open Project Library";
      coverElement.hidden = true;
      banner.classList.remove("has-cover");
    } else {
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
      const continueStory = getContinueStory(project);
      document.querySelector("#workspace-continue span").textContent = continueStory
        ? "Continue Working · " + (continueStory.title || "Untitled story")
        : "Continue Working";
    }

    if (pendingModuleNotice) {
      showStatus(pendingModuleNotice);
      pendingModuleNotice = "";
    }
  }

  function chooseModule(moduleName, customMessage) {
    const targetHash = MODULE_HASHES[moduleName] || "#project-overview";
    const label = MODULE_DETAILS[moduleName]?.title || moduleName;
    if (moduleName === "stories" || moduleName === "scene-studio" || moduleName === "characters" ||
        moduleName === "planning" || moduleName === "worldbuilding") {
      pendingModuleNotice = "";
      if (location.hash === targetHash) {
        renderWorkspace();
      } else {
        location.hash = targetHash;
      }
      return;
    }
    const message = customMessage ||
      (label + " is Coming Soon. It is available in a later FictionTale milestone.");

    if (location.hash === targetHash) {
      pendingModuleNotice = message;
      renderWorkspace();
      return;
    }
    pendingModuleNotice = message;
    location.hash = targetHash;
  }

  function closeImportDialog() {
    const dialog = document.querySelector("#workspace-import-dialog");
    if (window.FictionTaleUI?.closeDialog) {
      window.FictionTaleUI.closeDialog(dialog);
    } else if (dialog.open) {
      dialog.close();
    }
  }

  function bindWorkspaceEvents() {
    document.querySelector("#workspace-project-select").addEventListener("change", function (event) {
      if (window.FictionTaleProjectLibrary) {
        window.FictionTaleProjectLibrary.setActiveProject(event.target.value);
      }
    });

    ["#workspace-theme-toggle", "#mobile-more-theme-toggle"].forEach(function (selector) {
      const btn = document.querySelector(selector);
      if (!btn) return;
      btn.addEventListener("click", function () {
        if (window.FictionTaleTheme && !window.FictionTaleTheme.toggle()) {
          showStatus("Theme changed for this session, but your browser could not save the preference.");
        }
      });
    });

    document.querySelector("#workspace-continue").addEventListener("click", function () {
      const project = getActiveProject();
      if (!project) {
        location.hash = "#projects";
        return;
      }
      const story = getContinueStory(project);
      if (story) {
        location.hash = "#project-stories/" + encodeURIComponent(story.id);
      } else {
        chooseModule("stories", "Create the first story in the Stories module (Coming Soon).");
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
        const supportedKeys = window.FictionTaleProjectLibrary?.getProjectDataKeys?.() || SUPPORTED_CONTENT_KEYS;
        supportedKeys.forEach(function (key) {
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
        const defaultMode = document.querySelector('input[name="workspace-import-mode"][value="merge"]');
        if (defaultMode) defaultMode.checked = true;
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

    document.querySelector("#workspace-import-cancel").addEventListener("click", closeImportDialog);
    document.querySelector("#workspace-import-dialog").addEventListener("close", function (event) {
      pendingImport = null;
      event.currentTarget.returnValue = "";
    });

    document.querySelector("#workspace-import-form").addEventListener("submit", function (event) {
      event.preventDefault();
      if (!pendingImport || !window.FictionTaleProjectLibrary) return;
      const checkedMode = document.querySelector('input[name="workspace-import-mode"]:checked');
      const mode = checkedMode ? checkedMode.value : "merge";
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

      if (imported > 0 && window.FictionTaleProjectLibrary.touchProjectUpdated) {
        window.FictionTaleProjectLibrary.touchProjectUpdated(pendingImport.projectId);
      }

      closeImportDialog();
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
      link.addEventListener("click", function () {
        const morePopover = document.querySelector("#mobile-workspace-more");
        if (morePopover && window.FictionTaleUI?.hidePopover) {
          window.FictionTaleUI.hidePopover(morePopover);
        }
        const moduleName = link.dataset.workspaceLink || link.dataset.workspacePage;
        if (moduleName && moduleName !== "overview" && moduleName !== "stories" &&
            moduleName !== "scene-studio" && moduleName !== "characters" &&
            moduleName !== "planning" && moduleName !== "worldbuilding") {
          pendingModuleNotice = (MODULE_DETAILS[moduleName]?.title || moduleName) +
            " is Coming Soon. It is available in a later FictionTale milestone.";
        }
        const href = link.getAttribute("href");
        if (href && href === location.hash) {
          renderWorkspace();
        }
      });
    });

    const morePopover = document.querySelector("#mobile-workspace-more");
    if (morePopover) {
      morePopover.addEventListener("click", function (event) {
        if (event.target.closest("a.mobile-more-link") && window.FictionTaleUI?.hidePopover) {
          window.FictionTaleUI.hidePopover(morePopover);
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    bindWorkspaceEvents();
  });

  document.addEventListener("fictiontale-workspace-route", function () {
    window.scrollTo(0, 0);
    renderWorkspace();
  });
})();
