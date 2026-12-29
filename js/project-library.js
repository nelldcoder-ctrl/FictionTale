(function () {
  "use strict";

  const STORAGE_PREFIX = "FictionTales.";
  const LEGACY_PREFIX = "fable.";
  const PROJECTS_KEY = "FictionTales.projects.v1";
  const ACTIVE_PROJECT_KEY = "FictionTales.active-project.v1";
  const PROJECT_COVER_KEY = "FictionTales.project-cover.v1";
  const PROJECT_DATA_KEYS = [
    "FictionTales.characters.v1",
    "FictionTales.draft.v1",
    "FictionTales.stories.v1",
    "FictionTales.story-drafts.v1",
    "FictionTales.writing-recovery.v1",
    "FictionTales.research.v1",
    "FictionTales.book-series.v1",
    "FictionTales.recently-deleted.v1",
    "FictionTales.writing-goals.v1",
    "FictionTales.story-versions.v1",
    "FictionTales.character-versions.v1",
    "FictionTales.cast-groups.v1",
    "FictionTales.character-relationships.v1",
    "FictionTales.character-timeline.v1",
    "FictionTales.character-snapshots.v1",
    "FictionTales.character-arcs.v1",
    "FictionTales.relationship-history.v1",
    "FictionTales.character-custom-sections.v1",
    "FictionTales.places.v1",
    "FictionTales.place-draft.v1",
    "FictionTales.world-entries.v1",
    "FictionTales.world-connections.v1",
    "FictionTales.planning.v1",
    "FictionTales.lore.v1",
    PROJECT_COVER_KEY,
    "FictionTales.image-frames.v1",
    "FictionTales.project-extensions.v1"
  ];

  let projects = [];
  let activeProjectId = "";
  let editingProjectId = "";
  let deletingProjectId = "";
  let deletingProjectName = "";
  let statusTimer = 0;
  let lastRouteKind = "";
  let hasSyncedInitialRoute = false;

  const SAMPLES = [
    {
      id: "brinewake",
      name: "The Lanterns of Brinewake",
      genre: "Fantasy · Mystery",
      description: "A mapmaker follows her mother's tide chart toward a harbor that appears only at the lowest spring tides.",
      cover: "assets/images/CreativeStudio-banner.svg",
      template: {
        characters: [
          { key:"mara", name:"Mara Venn", role:"Coastal cartographer", pronouns:"she / her", age:"29", species:"Human", description:"A meticulous mapmaker who trusts coastlines more than promises.", traits:["observant","patient","stubborn"], goal:"Find the vanished harbor before the spring storms.", fear:"That the chart is accurate—and that her mother knew why.", accent:"#4385e8" },
          { key:"iven", name:"Iven Pell", role:"Harbor tidekeeper", pronouns:"they / them", age:"34", species:"Human", description:"A practical tidekeeper who can read the harbor by sound and smell.", traits:["steady","wry","protective"], goal:"Keep the harbor safe while helping Mara test the chart.", fear:"That an old mistake will put the town in danger again.", accent:"#3d998d" },
          { key:"ori", name:"Ori Sable", role:"Lighthouse apprentice", pronouns:"he / him", age:"19", species:"Human", description:"A curious apprentice who notices that the lighthouse beam bends toward the open water.", traits:["curious","earnest","resourceful"], goal:"Earn a keeper's place at the lighthouse.", fear:"Being sent away before he can prove what he saw.", accent:"#ba8452" }
        ],
        castGroups: [{name:"Main Characters",members:["mara"]},{name:"Side Characters",members:["iven","ori"]},{name:"Background Characters",members:[]}],
        places:[
          {key:"brinewake",name:"Brinewake Harbor",kind:"city",summary:"A tide-bound port built around a lighthouse that never goes dark.",description:"Salt-stained warehouses ring the old harbor.",atmosphere:"Fog bells, wet rope, and the smell of rain on warm stone.",tags:["coastal","mystery"],characterKeys:["mara","iven","ori"]},
          {key:"bell-house",name:"Old Bell House",kind:"building",summary:"The chart room where Mara's mother kept her tide records.",description:"A narrow room above the western quay, lined with tide marks and cabinets.",tags:["maps","family"],characterKeys:["mara","iven"]}
        ],
        worldEntries:[{name:"The Low-Tide Chart",category:"artifact",summary:"An inherited chart whose ink shifts when seawater touches it.",description:"A second harbor appears during the lowest spring tides.",details:"Do not follow the lights alone.",tags:["map","tide","mystery"]}],
        series:{name:"The Brinewake Maps",summary:"A coastal fantasy mystery about maps, memory, and the sea.",events:[{title:"The road appears",chapter:"Chapter 1 · The Wrong Shore",description:"Black stones surface beyond the breakwater."},{title:"A light below the water",chapter:"Chapter 2 · The Bell Underwater",description:"The chart reveals a second lighthouse."}]},
        story:{title:"The Harbor That Wasn't There",summary:"A mapmaker discovers a vanished harbor appearing on her inherited chart.",setting:"Brinewake Harbor",text:"## Chapter 1 · The Wrong Shore\n\nMara found the harbor on a map that had been blank the night before.\n\n## Chapter 2 · The Bell Underwater\n\nThe stones led them to a bell tower beneath the surface.",tags:["coastal fantasy","mystery"],wordGoal:12000,characters:["mara","iven","ori"],places:["brinewake","bell-house"],chapters:[{title:"Chapter 1 · The Wrong Shore",summary:"Mara and Iven follow a road beyond the breakwater.",status:"draft",pov:"mara",place:"brinewake",timelinePoint:"Spring tide · dawn"},{title:"Chapter 2 · The Bell Underwater",summary:"A submerged tower changes what Mara believes.",status:"draft",pov:"mara",place:"bell-house",timelinePoint:"Spring tide · morning"}]},
        outline:[{act:1,title:"Follow the black stones",summary:"Mara and Iven reach the vanished harbor.",chapter:"Chapter 1 · The Wrong Shore"},{act:1,title:"Read the bell tower",summary:"Ori spots a second light.",chapter:"Chapter 2 · The Bell Underwater"}]
      }
    },
    {
      id: "table",
      name: "A Place at the Table",
      genre: "Realistic Fiction",
      description: "A high-school senior and her neighbors try to keep a familiar community kitchen open through a difficult year.",
      cover: "assets/images/CreativeStudio-banner.svg",
      template: {
        characters:[
          {key:"nia",name:"Nia Brooks",role:"Student and kitchen volunteer",pronouns:"she / her",age:"17",species:"Human",description:"A thoughtful student who experiments with recipes when she needs time to think.",traits:["determined","observant","impatient"],goal:"Organize a neighborhood supper.",fear:"Asking for help will make everyone's burdens heavier.",accent:"#d07852"},
          {key:"lou",name:"Lou Alvarez",role:"Kitchen coordinator",pronouns:"he / him",age:"62",species:"Human",description:"A patient coordinator who remembers names and favorite meals.",traits:["warm","practical","private"],goal:"Keep the community meeting together.",fear:"The kitchen will close before anyone can say goodbye.",accent:"#648e6b"},
          {key:"tessa",name:"Tessa Grant",role:"Student photographer",pronouns:"she / her",age:"18",species:"Human",description:"A quiet photographer more comfortable documenting than joining.",traits:["creative","careful","loyal"],goal:"Make a photo wall.",fear:"People will see her work as an assignment.",accent:"#7c79b5"}
        ],
        castGroups:[{name:"Main Characters",members:["nia"]},{name:"Side Characters",members:["lou","tessa"]},{name:"Background Characters",members:[]}],
        places:[{key:"kitchen",name:"Maple Street Kitchen",kind:"building",summary:"A neighborhood kitchen for weekly shared meals.",description:"An old storefront with mismatched tables and a recipe-covered noticeboard.",atmosphere:"Warm bread and clattering dishes.",tags:["community","food"],characterKeys:["nia","lou","tessa"]},{key:"hall",name:"Eastbank Community Hall",kind:"building",summary:"A room for meetings and neighborhood celebrations.",description:"A multipurpose hall across from the kitchen.",tags:["neighborhood","events"],characterKeys:["nia","tessa"]}],
        worldEntries:[{name:"Maple Street Meal Circle",category:"faction",summary:"Neighbors who plan and serve a weekly meal.",description:"The group shares ingredients, time, recipes, and a place at the table.",details:"The meal circle is collecting stories and recipes.",tags:["community","volunteers"]}],
        series:null,
        story:{title:"The Friday Dinner",summary:"Nia discovers that saving a community kitchen starts with listening.",setting:"Maple Street Kitchen",text:"## Chapter 1 · The Notice\n\nThe notice was taped to the kitchen door.\n\n## Chapter 2 · Two Extra Chairs\n\nTessa brought her camera and people began sharing stories.",tags:["realistic fiction","community"],wordGoal:18000,characters:["nia","lou","tessa"],places:["kitchen","hall"],chapters:[{title:"Chapter 1 · The Notice",summary:"Nia learns the kitchen may close.",status:"draft",pov:"nia",place:"kitchen",timelinePoint:"Late summer · Monday"},{title:"Chapter 2 · Two Extra Chairs",summary:"A recipe-sharing supper gives neighbors room to tell stories.",status:"draft",pov:"nia",place:"hall",timelinePoint:"Late summer · Friday"}]},
        outline:[{act:1,title:"Find out what matters",summary:"Nia listens to kitchen regulars.",chapter:"Chapter 2 · Two Extra Chairs"},{act:2,title:"Make a shared plan",summary:"The meal circle tests a new schedule.",chapter:"Chapter 2 · Two Extra Chairs"}]
      }
    },
    {
      id: "copper-pass",
      name: "Beyond the Copper Pass",
      genre: "Adventure Fiction",
      description: "A small expedition crosses a remote mountain route to deliver a beacon and find a missing field team.",
      cover: "assets/images/CreativeStudio-banner.svg",
      template: {
        characters:[
          {key:"ava",name:"Ava Quill",role:"Field engineer",pronouns:"she / her",age:"31",species:"Human",description:"A field engineer who plans carefully and knows when plans must change.",traits:["resourceful","direct","curious"],goal:"Reach the northern station and bring the team home.",fear:"A delay could leave someone out of reach.",accent:"#5487a9"},
          {key:"malik",name:"Malik Okafor",role:"Radio technician",pronouns:"he / him",age:"28",species:"Human",description:"A patient technician who makes old equipment useful.",traits:["calm","inventive","humorous"],goal:"Restore a clear signal.",fear:"The team may mistake silence for safety.",accent:"#a47b43"},
          {key:"tenzin",name:"Tenzin Dorje",role:"Mountain guide",pronouns:"they / them",age:"36",species:"Human",description:"A guide who knows the old pass markers and the people maintaining them.",traits:["measured","generous","decisive"],goal:"Lead safely and keep the route open.",fear:"Knowledge taken without responsibility.",accent:"#6f8c66"}
        ],
        castGroups:[{name:"Main Characters",members:["ava"]},{name:"Side Characters",members:["malik","tenzin"]},{name:"Background Characters",members:[]}],
        places:[{key:"northwind",name:"Northwind Field Station",kind:"building",summary:"A weather station and supply depot.",description:"The station has a radio room and wall of route maps.",atmosphere:"Wind, warm tea, and weather instruments.",tags:["expedition","communications"],characterKeys:["ava","malik","tenzin"]},{key:"pass",name:"The Copper Pass",kind:"region",summary:"A high route marked by copper-colored stones.",description:"The pass links valleys through maintained shelters.",tags:["mountains","route"],characterKeys:["ava","tenzin"]}],
        worldEntries:[{name:"Northstar Relay Beacon",category:"system",summary:"A portable relay for mountain field stations.",description:"The beacon stores short messages and forwards them when range returns.",details:"It needs a clear view of the northern ridge.",tags:["technology","communications"]}],
        series:{name:"The Meridian Expeditions",summary:"An adventure series about field teams and shared knowledge.",events:[{title:"The northern station misses check-in",chapter:"Chapter 1 · The Last Signal",description:"Ava's team prepares to cross."},{title:"The relay comes back to life",chapter:"Chapter 2 · Markers in the Snow",description:"A waypoint carries the missing crew's message."}]},
        story:{title:"The Last Signal",summary:"A field team crosses the pass to reconnect a remote station.",setting:"The Copper Pass",text:"## Chapter 1 · The Last Signal\n\nThe northern station missed its check-in.\n\n## Chapter 2 · Markers in the Snow\n\nThe team found a message beneath the first marker.",tags:["adventure","expedition","teamwork"],wordGoal:22000,characters:["ava","malik","tenzin"],places:["northwind","pass"],chapters:[{title:"Chapter 1 · The Last Signal",summary:"A missed check-in sends Ava's team toward the station.",status:"draft",pov:"ava",place:"northwind",timelinePoint:"Day 1 · morning"},{title:"Chapter 2 · Markers in the Snow",summary:"The team restores the relay.",status:"draft",pov:"malik",place:"pass",timelinePoint:"Day 1 · afternoon"}]},
        outline:[{act:1,title:"Pack for the crossing",summary:"The team reviews the route ledger.",chapter:"Chapter 1 · The Last Signal"},{act:2,title:"Follow the waypoint notes",summary:"A first shelter gives a lead.",chapter:"Chapter 2 · Markers in the Snow"}]
      }
    }
  ];

  function storage() {
    return window.FictionTaleStorage;
  }

  function scopedKey(projectId, key) {
    if (!projectId || !PROJECT_DATA_KEYS.includes(key)) return key;
    return STORAGE_PREFIX + "projects." + projectId + "." + key.slice(STORAGE_PREFIX.length);
  }

  function createId(prefix) {
    const uuid = globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    return prefix ? prefix + "-" + uuid : uuid;
  }

  function normalizeProjects(value) {
    if (!Array.isArray(value)) return [];
    const ids = new Set();
    return value.slice(0, 500).flatMap(function (record) {
      if (!record || typeof record !== "object") return [];
      const id = typeof record.id === "string" && /^[\w-]{1,100}$/.test(record.id) ? record.id : "";
      const name = typeof record.name === "string" ? record.name.trim().slice(0, 80) : "";
      if (!id || !name || ids.has(id)) return [];
      ids.add(id);
      return [{
        ...record,
        id: id,
        name: name,
        description: typeof record.description === "string" ? record.description.trim().slice(0, 300) : "",
        genre: typeof record.genre === "string" ? record.genre.trim().slice(0, 60) : "",
        tags: Array.isArray(record.tags)
          ? [...new Set(record.tags.filter(function (tag) { return typeof tag === "string"; })
              .map(function (tag) { return tag.trim().slice(0, 24); })
              .filter(Boolean))].slice(0, 12)
          : [],
        createdAt: typeof record.createdAt === "string" ? record.createdAt.slice(0, 40) : "",
        updatedAt: typeof record.updatedAt === "string" ? record.updatedAt.slice(0, 40) : "",
        lastOpenedAt: typeof record.lastOpenedAt === "string" ? record.lastOpenedAt.slice(0, 40) : "",
        archivedAt: typeof record.archivedAt === "string" ? record.archivedAt.slice(0, 40) : ""
      }];
    });
  }

  function read(key, fallback) {
    return storage().read(key, fallback);
  }

  function write(key, value) {
    return storage().write(key, value);
  }

  function remove(key) {
    return storage().remove(key);
  }

  function projectRead(projectId, key, fallback) {
    return read(scopedKey(projectId, key), fallback);
  }

  function projectWrite(projectId, key, value) {
    return write(scopedKey(projectId, key), value);
  }

  function dateLabel(value, fallback) {
    if (!value) return fallback;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? fallback : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
  }

  function pluralize(count, singular, plural) {
    return count + " " + (count === 1 ? singular : (plural || singular + "s"));
  }

  function isValidCoverUrl(cover) {
    if (!cover) return true;
    if (window.FictionTaleImagePolicy && typeof window.FictionTaleImagePolicy.validateImageSource === "function") {
      return window.FictionTaleImagePolicy.validateImageSource(cover, {
        allowRemote: true,
        allowDataUrl: true,
        allowBlob: false
      }).ok;
    }
    if (!cover.includes(":") && /^assets\//i.test(cover) && !cover.includes("..")) return true;
    try {
      const parsed = new URL(cover, window.location.href);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch (error) {
      return false;
    }
  }

  function showStatus(message) {
    const status = document.querySelector("#project-status");
    if (!status) return;
    status.textContent = message;
    status.classList.add("is-visible");
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(function () {
      status.classList.remove("is-visible");
    }, 3400);
  }

  async function initializeProjects() {
    await storage().ready;
    projects = normalizeProjects(read(PROJECTS_KEY, []));
    activeProjectId = typeof read(ACTIVE_PROJECT_KEY, "") === "string" ? read(ACTIVE_PROJECT_KEY, "") : "";

    if (!projects.length) {
      const unscopedKeys = PROJECT_DATA_KEYS.filter(function (key) {
        return read(key, undefined) !== undefined ||
          read(LEGACY_PREFIX + key.slice(STORAGE_PREFIX.length), undefined) !== undefined;
      });
      if (unscopedKeys.length) {
        const now = new Date().toISOString();
        let firstProjectId = "my-first-project";
        let collisionIndex = 2;
        while (PROJECT_DATA_KEYS.some(function (key) {
          return read(scopedKey(firstProjectId, key), undefined) !== undefined;
        })) {
          firstProjectId = "my-first-project-" + collisionIndex;
          collisionIndex += 1;
        }
        const firstProject = {
          id: firstProjectId,
          name: "My First Project",
          description: "Your existing FictionTale work, brought together.",
          genre: "",
          tags: [],
          createdAt: now,
          updatedAt: now,
          lastOpenedAt: now,
          archivedAt: ""
        };
        let migrated = true;
        PROJECT_DATA_KEYS.forEach(function (key) {
          const value = read(key, undefined);
          const legacyValue = read(LEGACY_PREFIX + key.slice(STORAGE_PREFIX.length), undefined);
          if (value !== undefined || legacyValue !== undefined) {
            if (!projectWrite(firstProject.id, key, value !== undefined ? value : legacyValue)) migrated = false;
          }
        });
        if (migrated && write(PROJECTS_KEY, [firstProject]) && write(ACTIVE_PROJECT_KEY, firstProject.id)) {
          projects = [firstProject];
          activeProjectId = firstProject.id;
        }
      }
    }

    if (!projects.some(function (project) { return project.id === activeProjectId && !project.archivedAt; })) {
      const firstActive = projects.find(function (project) { return !project.archivedAt; });
      activeProjectId = firstActive ? firstActive.id : "";
    }
  }

  function saveProjects(nextProjects) {
    const normalized = normalizeProjects(nextProjects);
    if (!write(PROJECTS_KEY, normalized)) {
      showStatus("Project changes could not be saved. Check browser storage and try again.");
      return false;
    }
    projects = normalized;
    renderLibrary();
    return true;
  }

  function projectCover(project) {
    const cover = projectRead(project.id, PROJECT_COVER_KEY, "");
    if (typeof cover !== "string" || !cover.trim()) return "";
    const path = cover.trim().replace(/CreativeStudio-banner\.png$/, "CreativeStudio-banner.svg");
    return isValidCoverUrl(path) ? path : "";
  }

  function projectStats(project) {
    const stories = projectRead(project.id, "FictionTales.stories.v1", []);
    const drafts = projectRead(project.id, "FictionTales.story-drafts.v1", {});
    const characters = projectRead(project.id, "FictionTales.characters.v1", []);
    const places = projectRead(project.id, "FictionTales.places.v1", []);
    const storyCount = Array.isArray(stories) ? stories.length : 0;
    const draftCount = drafts && typeof drafts === "object" ? Object.keys(drafts).length : 0;
    return {
      stories: storyCount + draftCount,
      characters: Array.isArray(characters) ? characters.length : 0,
      places: Array.isArray(places) ? places.length : 0
    };
  }

  function createCoverMarkup(project, sample) {
    if (sample) {
      return '<div class="project-card-cover"><img src="' + escapeAttribute(sample.cover) + '" alt="" loading="lazy"></div>';
    }
    const cover = projectCover(project);
    if (cover) {
      return '<div class="project-card-cover"><img src="' + escapeAttribute(cover) + '" alt="" loading="lazy"></div>';
    }
    return '<div class="project-card-cover project-cover-fallback" aria-hidden="true"></div>';
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/'/g, "&#39;");
  }

  function createContextMenuMarkup(project, suffix) {
    const safeId = project.id.replace(/[^a-zA-Z0-9_-]/g, "-");
    const menuId = "project-menu-" + suffix + "-" + safeId;
    const anchorName = "--menu-" + suffix + "-" + safeId;
    return '<div class="context-menu">' +
      '<button class="context-menu-trigger" type="button" popovertarget="' + escapeAttribute(menuId) + '" style="anchor-name: ' + escapeAttribute(anchorName) + '" aria-label="More actions for ' + escapeAttribute(project.name) + '">•••</button>' +
      '<div class="context-menu-popover" id="' + escapeAttribute(menuId) + '" popover="auto" style="position-anchor: ' + escapeAttribute(anchorName) + '">' +
        '<button type="button" data-project-action="edit" data-project-id="' + escapeAttribute(project.id) + '">Edit project</button>' +
        '<button type="button" data-project-action="archive" data-project-id="' + escapeAttribute(project.id) + '">Archive project</button>' +
      '</div>' +
    '</div>';
  }

  function renderFeaturedProject() {
    const featured = projects
      .filter(function (project) { return !project.archivedAt && project.lastOpenedAt; })
      .toSorted(function (a, b) { return b.lastOpenedAt.localeCompare(a.lastOpenedAt); })[0];
    const container = document.querySelector("#featured-project");
    if (!featured) {
      container.innerHTML =
        '<div class="project-empty"><span class="project-empty-mark" aria-hidden="true">✦</span>' +
        '<h3>No recently opened projects</h3>' +
        '<p>Open a project or create a new one, and it will appear here.</p></div>';
      return;
    }
    const cover = projectCover(featured);
    const coverContainerClass = cover ? "featured-project-cover" : "featured-project-cover project-cover-fallback";
    const coverInner = cover
      ? '<img src="' + escapeAttribute(cover) + '" alt="">'
      : "";
    const stats = projectStats(featured);
    container.innerHTML =
      '<article class="featured-project">' +
        '<div class="' + coverContainerClass + '"' + (cover ? '' : ' aria-hidden="true"') + '>' + coverInner + '</div>' +
        '<div class="featured-project-content">' +
          '<span class="featured-project-label">Recently opened</span>' +
          '<h3>' + escapeHtml(featured.name) + '</h3>' +
          '<p class="featured-project-description">' + escapeHtml(featured.description || "A space for your next creative work.") + '</p>' +
          '<div class="featured-project-meta">' +
            '<span class="meta-chip">' + escapeHtml(featured.genre || "Uncategorized") + '</span>' +
            '<span class="meta-chip">' + escapeHtml(pluralize(stats.stories, "story", "stories")) + '</span>' +
            '<span class="meta-chip">' + escapeHtml(pluralize(stats.characters, "character")) + '</span>' +
            '<span class="meta-chip">Opened ' + escapeHtml(dateLabel(featured.lastOpenedAt, "Not yet opened")) + '</span>' +
          '</div>' +
          '<div class="featured-project-actions">' +
            '<button class="button button-primary" type="button" data-project-action="open" data-project-id="' + escapeAttribute(featured.id) + '">Reopen project</button>' +
            '<button class="button button-secondary" type="button" data-project-action="export" data-project-id="' + escapeAttribute(featured.id) + '">Export</button>' +
            createContextMenuMarkup(featured, "featured") +
          '</div>' +
        '</div>' +
      '</article>';
  }

  function updateFilterOptions() {
    const select = document.querySelector("#project-filter");
    if (!select) return;
    const current = select.value;
    const genres = [...new Set(projects
      .filter(function (project) { return !project.archivedAt && project.genre; })
      .map(function (project) { return project.genre; }))].sort(function (a, b) { return a.localeCompare(b); });
    select.innerHTML = '<option value="">All categories</option>' +
      genres.map(function (genre) { return '<option value="' + escapeAttribute(genre) + '">' + escapeHtml(genre) + '</option>'; }).join("");
    select.value = genres.includes(current) ? current : "";
  }

  function renderProjectCards(entries, archived) {
    const grid = document.querySelector(archived ? "#archived-project-grid" : "#project-card-grid");
    grid.innerHTML = entries.map(function (project) {
      const stats = projectStats(project);
      const actions = archived
        ? '<button class="button button-secondary" type="button" data-project-action="restore" data-project-id="' + escapeAttribute(project.id) + '">Restore</button>' +
          '<button class="button button-secondary" type="button" data-project-action="delete" data-project-id="' + escapeAttribute(project.id) + '">Delete permanently</button>'
        : '<button class="button button-primary" type="button" data-project-action="open" data-project-id="' + escapeAttribute(project.id) + '">Open</button>' +
          '<button class="button button-secondary" type="button" data-project-action="export" data-project-id="' + escapeAttribute(project.id) + '">Export</button>' +
          createContextMenuMarkup(project, "card");
      return '<article class="project-card' + (project.id === activeProjectId ? ' is-current' : '') + '">' +
        createCoverMarkup(project, false) +
        '<div class="project-card-body">' +
          '<span class="project-card-category">' + escapeHtml(project.genre || "Uncategorized") + '</span>' +
          '<h3>' + escapeHtml(project.name) + '</h3>' +
          '<p class="project-card-description">' + escapeHtml(project.description || "A new creative project.") + '</p>' +
          '<div class="project-card-meta">' +
            '<span class="meta-chip">Modified ' + escapeHtml(dateLabel(project.updatedAt, "Not yet modified")) + '</span>' +
            '<span class="meta-chip">' + escapeHtml(pluralize(stats.stories, "story", "stories")) + '</span>' +
            '<span class="meta-chip">' + escapeHtml(pluralize(stats.characters, "character")) + '</span>' +
          '</div>' +
          '<div class="project-card-actions">' + actions + '</div>' +
        '</div>' +
      '</article>';
    }).join("");
  }

  function renderSamples() {
    const grid = document.querySelector("#sample-project-grid");
    grid.innerHTML = SAMPLES.map(function (sample) {
      return '<article class="project-card sample-project-card">' +
        createCoverMarkup(null, sample) +
        '<div class="project-card-body">' +
          '<span class="project-card-category">' + escapeHtml(sample.genre) + '</span>' +
          '<h3>' + escapeHtml(sample.name) + '</h3>' +
          '<p class="project-card-description">' + escapeHtml(sample.description) + '</p>' +
          '<div class="project-card-actions">' +
            '<button class="button button-primary" type="button" data-create-sample="' + escapeAttribute(sample.id) + '">Create & open copy</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join("");
  }

  // ---- Mobile "Workspace" pill availability ----
  // The Workspace pill is only usable once at least one non-archived project
  // exists (created manually, from a sample template, or imported). It opens
  // the most recently opened project, falling back to the most recently
  // updated or created one.
  function timeValue(value) {
    const time = Date.parse(value || "");
    return Number.isNaN(time) ? 0 : time;
  }

  function recentProject() {
    const available = projects.filter(function (project) { return !project.archivedAt; });
    if (!available.length) return null;
    return available.slice().sort(function (a, b) {
      return (timeValue(b.lastOpenedAt) - timeValue(a.lastOpenedAt)) ||
        (timeValue(b.updatedAt) - timeValue(a.updatedAt)) ||
        (timeValue(b.createdAt) - timeValue(a.createdAt));
    })[0];
  }

  function syncWorkspaceAvailability() {
    const link = document.querySelector('#mobile-pill-app [data-pill-route="workspace"]');
    if (!link) return;
    const target = recentProject();
    const enabled = Boolean(target);

    link.classList.toggle("is-disabled", !enabled);
    if (enabled) {
      link.setAttribute("href", "#project-overview");
      link.removeAttribute("aria-disabled");
      link.removeAttribute("tabindex");
      link.removeAttribute("title");
      link.dataset.projectId = target.id;
      link.setAttribute("aria-label", "Workspace: " + target.name);
    } else {
      link.removeAttribute("href");
      link.setAttribute("aria-disabled", "true");
      link.setAttribute("tabindex", "-1");
      link.setAttribute("title", "Create a project or use a template to unlock Workspace");
      link.removeAttribute("aria-label");
      delete link.dataset.projectId;
    }
    window.requestAnimationFrame(function () {
      window.FictionTaleUI?.syncMobilePills();
    });
  }

  function bindWorkspacePill() {
    const link = document.querySelector('#mobile-pill-app [data-pill-route="workspace"]');
    if (!link) return;
    link.addEventListener("click", function (event) {
      event.preventDefault();
      const target = recentProject();
      if (!target) {
        syncWorkspaceAvailability();
        showStatus("Create a project or use a template to unlock Workspace.");
        return;
      }
      openProject(target.id);
    });
  }

  function renderLibrary() {
    syncWorkspaceAvailability();
    updateFilterOptions();
    const search = document.querySelector("#project-search").value.trim().toLowerCase();
    const filter = document.querySelector("#project-filter").value;
    const sortBy = document.querySelector("#project-sort").value;

    let active = projects.filter(function (project) {
      if (project.archivedAt) return false;
      const haystack = [project.name, project.description, project.genre].concat(project.tags).join(" ").toLowerCase();
      return (!search || haystack.includes(search)) && (!filter || project.genre === filter);
    });
    const archived = projects.filter(function (project) {
      if (!project.archivedAt) return false;
      const haystack = [project.name, project.description, project.genre].concat(project.tags).join(" ").toLowerCase();
      return !search || haystack.includes(search);
    });

    const sortProjects = function (entries) {
      return entries.toSorted(function (a, b) {
        if (sortBy === "name") return a.name.localeCompare(b.name);
        if (sortBy === "created") return (b.createdAt || "").localeCompare(a.createdAt || "");
        if (sortBy === "updated") return (b.updatedAt || "").localeCompare(a.updatedAt || "");
        return (b.lastOpenedAt || "").localeCompare(a.lastOpenedAt || "");
      });
    };

    active = sortProjects(active);
    renderProjectCards(active, false);
    renderProjectCards(archived, true);
    document.querySelector("#all-projects-count").textContent = "(" + active.length + ")";
    document.querySelector("#project-empty").classList.toggle("hidden", active.length > 0);
    document.querySelector("#project-empty-action").classList.toggle("hidden", projects.some(function (project) { return !project.archivedAt; }));
    document.querySelector("#archived-project-count").textContent = String(archived.length);
    document.querySelector("#archived-project-empty").classList.toggle("hidden", archived.length > 0);
    renderFeaturedProject();
  }

  function toggleNewProject(open) {
    const panel = document.querySelector("#new-project-panel");
    panel.hidden = !open;
    document.querySelector("#new-project-open").setAttribute("aria-expanded", String(open));
    if (!open) {
      editingProjectId = "";
      document.querySelector("#project-type-field").hidden = false;
      document.querySelector("#new-project-panel h2").textContent = "Create a project";
      document.querySelector('#new-project-panel [type="submit"]').textContent = "Create project";
      document.querySelector("#project-cover").dataset.original = "";
      panel.reset();
    }
    if (open) {
      if (typeof panel.scrollIntoView === "function") {
        panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      document.querySelector("#project-name").focus();
    } else {
      document.querySelector("#new-project-open").focus();
    }
  }

  function openProjectEditor(projectId) {
    const project = projects.find(function (entry) { return entry.id === projectId && !entry.archivedAt; });
    if (!project) {
      showStatus("This project is unavailable.");
      return;
    }
    editingProjectId = projectId;
    document.querySelector("#project-type-field").hidden = true;
    document.querySelector("#project-name").value = project.name;
    document.querySelector("#project-description").value = project.description || "";
    document.querySelector("#project-genre").value = project.genre || "";
    document.querySelector("#project-tags").value = (project.tags || []).join(", ");
    const currentCover = projectCover(project);
    document.querySelector("#project-cover").value = currentCover;
    document.querySelector("#project-cover").dataset.original = currentCover;
    document.querySelector("#new-project-panel h2").textContent = "Edit project";
    document.querySelector('#new-project-panel [type="submit"]').textContent = "Save changes";
    toggleNewProject(true);
  }

  function uniqueName(name, list) {
    const pool = Array.isArray(list) ? list : projects;
    const existing = new Set(pool.map(function (project) { return project.name.toLowerCase(); }));
    if (!existing.has(name.toLowerCase())) return name;
    let suffix = " (copy)";
    let candidate = name.slice(0, 80 - suffix.length) + suffix;
    let index = 2;
    while (existing.has(candidate.toLowerCase())) {
      suffix = " (copy " + index + ")";
      candidate = name.slice(0, 80 - suffix.length) + suffix;
      index += 1;
    }
    return candidate;
  }

  function openProject(projectId) {
    const project = projects.find(function (entry) { return entry.id === projectId && !entry.archivedAt; });
    if (!project) {
      showStatus("This project is unavailable.");
      return;
    }
    const now = new Date().toISOString();
    const next = projects.map(function (entry) {
      return entry.id === projectId ? { ...entry, lastOpenedAt: now } : entry;
    });
    if (!write(PROJECTS_KEY, normalizeProjects(next)) || !write(ACTIVE_PROJECT_KEY, projectId)) {
      showStatus("The project could not be opened. Check browser storage.");
      return;
    }
    projects = normalizeProjects(next);
    activeProjectId = projectId;
    renderLibrary();
    location.hash = "#project-overview";
  }

  function touchProjectUpdated(projectId) {
    const now = new Date().toISOString();
    const next = projects.map(function (entry) {
      return entry.id === projectId ? { ...entry, updatedAt: now } : entry;
    });
    if (write(PROJECTS_KEY, normalizeProjects(next))) {
      projects = normalizeProjects(next);
      syncWorkspaceAvailability();
      return true;
    }
    return false;
  }

  function readGlobalPreferencesForBackup() {
    let savedTheme = null;
    try {
      const rawTheme = window.localStorage.getItem("fictiontale-next-theme");
      if (rawTheme === "light" || rawTheme === "dark") savedTheme = rawTheme;
    } catch {
      savedTheme = null;
    }
    return {
      appSettings: read("FictionTales.app-settings.v1", undefined),
      theme: savedTheme,
      activeProjectId: activeProjectId || ""
    };
  }

  function applyGlobalPreferencesFromBackup(preferences) {
    if (!preferences || typeof preferences !== "object") return true;
    let ok = true;
    if (preferences.appSettings && typeof preferences.appSettings === "object") {
      if (!write("FictionTales.app-settings.v1", preferences.appSettings)) ok = false;
    }
    if (preferences.theme === "light" || preferences.theme === "dark" || preferences.theme === null) {
      if (window.FictionTaleTheme?.setTheme) {
        window.FictionTaleTheme.setTheme(preferences.theme || "system");
      }
    }
    return ok;
  }

  async function refreshFromStorage() {
    await storage().ready;
    const saved = read(PROJECTS_KEY, []);
    projects = normalizeProjects(Array.isArray(saved) ? saved : []);
    const storedActive = read(ACTIVE_PROJECT_KEY, "");
    const activeMatch = projects.find(function (project) {
      return project.id === storedActive && !project.archivedAt;
    });
    activeProjectId = activeMatch ? activeMatch.id : "";
    renderLibrary();
    document.dispatchEvent(new CustomEvent("fictiontale-workspace-route"));
    return projects;
  }

  const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);
  const IMPORT_LIMITS = {
    maxFileBytes: 100 * 1024 * 1024,
    maxProjects: 500,
    maxArrayLength: 20000,
    maxDepth: 32,
    maxNodes: 250000,
    maxStringLength: 100 * 1024,
    maxLongTextLength: 5 * 1024 * 1024,
    maxDataImageStringLength: 3 * 1024 * 1024
  };
  const LONG_TEXT_KEYS = new Set(["text", "draft", "content", "body", "manuscript", "sectionText"]);
  const IMAGE_FIELD_KEYS = new Set(["portrait", "avatar", "portraitSource", "profilePicture", "image", "cover", "coverSource", "thumbnail"]);
  const REMOTE_IMAGE_NOTICE = " Note: This file includes remote image URLs that may reveal your IP address to external hosts when loaded.";

  function hasRemoteImages(value, seen) {
    if (!value || typeof value !== "object") return false;
    const visited = seen || new Set();
    if (visited.has(value)) return false;
    visited.add(value);
    if (Array.isArray(value)) {
      return value.some(function (item) { return hasRemoteImages(item, visited); });
    }
    return Object.keys(value).some(function (key) {
      const entry = value[key];
      if (typeof entry === "string" && IMAGE_FIELD_KEYS.has(key)) {
        return /^https?:\/\//i.test(entry.trim());
      }
      if (entry && typeof entry === "object") return hasRemoteImages(entry, visited);
      return false;
    });
  }
  const OBJECT_DATA_KEYS = new Set([
    "FictionTales.planning.v1",
    "FictionTales.writing-goals.v1",
    "FictionTales.writing-recovery.v1",
    "FictionTales.story-drafts.v1",
    "FictionTales.place-draft.v1",
    "FictionTales.project-extensions.v1"
  ]);
  // History and development records are saved as lists. An empty or earlier object value is still accepted.
  const LIST_HISTORY_KEYS = new Set([
    "FictionTales.story-versions.v1",
    "FictionTales.character-versions.v1",
    "FictionTales.character-timeline.v1",
    "FictionTales.character-snapshots.v1",
    "FictionTales.character-arcs.v1",
    "FictionTales.relationship-history.v1",
    "FictionTales.character-custom-sections.v1"
  ]);
  const ARRAY_DATA_KEYS = new Set([
    "FictionTales.characters.v1",
    "FictionTales.stories.v1",
    "FictionTales.research.v1",
    "FictionTales.book-series.v1",
    "FictionTales.recently-deleted.v1",
    "FictionTales.cast-groups.v1",
    "FictionTales.character-relationships.v1",
    "FictionTales.places.v1",
    "FictionTales.world-entries.v1",
    "FictionTales.world-connections.v1",
    "FictionTales.lore.v1"
  ]);

  function isPlainObject(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function validateValueTree(value, path, ctx) {
    ctx.nodes += 1;
    if (ctx.nodes > IMPORT_LIMITS.maxNodes) {
      return "Import exceeds the maximum allowed complexity (" + IMPORT_LIMITS.maxNodes + " items).";
    }
    if (ctx.depth > IMPORT_LIMITS.maxDepth) {
      return "Import exceeds maximum nesting depth (" + IMPORT_LIMITS.maxDepth + ") at " + path + ".";
    }
    if (value === null || typeof value === "boolean") return "";
    if (typeof value === "number") {
      return Number.isFinite(value) ? "" : "Invalid number at " + path + ".";
    }
    if (typeof value === "string") {
      const leafKey = path.split(".").pop().replace(/\[\d+\]$/, "");
      if (IMAGE_FIELD_KEYS.has(leafKey) && value.trim()) {
        if (/^data:/i.test(value.trim()) && value.length > IMPORT_LIMITS.maxDataImageStringLength) {
          return "Embedded image at " + path + " exceeds the size limit.";
        }
        if (window.FictionTaleImagePolicy && typeof window.FictionTaleImagePolicy.validateImageSource === "function") {
          const check = window.FictionTaleImagePolicy.validateImageSource(value, {
            allowRemote: true,
            allowDataUrl: true,
            allowBlob: false
          });
          if (!check.ok) return "Invalid image at " + path + ": " + check.reason;
        }
      } else {
        const limit = LONG_TEXT_KEYS.has(leafKey)
          ? IMPORT_LIMITS.maxLongTextLength
          : (/^data:/i.test(value) ? IMPORT_LIMITS.maxDataImageStringLength : IMPORT_LIMITS.maxStringLength);
        if (value.length > limit) {
          return "Text field at " + path + " exceeds the maximum length.";
        }
      }
      return "";
    }
    if (Array.isArray(value)) {
      if (value.length > IMPORT_LIMITS.maxArrayLength) {
        return "Array at " + path + " exceeds the maximum length (" + IMPORT_LIMITS.maxArrayLength + ").";
      }
      ctx.depth += 1;
      for (let i = 0; i < value.length; i += 1) {
        const err = validateValueTree(value[i], path + "[" + i + "]", ctx);
        if (err) {
          ctx.depth -= 1;
          return err;
        }
      }
      ctx.depth -= 1;
      return "";
    }
    if (isPlainObject(value)) {
      const keys = Object.keys(value);
      if (keys.length > IMPORT_LIMITS.maxArrayLength) {
        return "Object at " + path + " has too many properties.";
      }
      ctx.depth += 1;
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        if (FORBIDDEN_KEYS.has(key)) {
          ctx.depth -= 1;
          return "Forbidden property name \"" + key + "\" found at " + path + ".";
        }
        const err = validateValueTree(value[key], path + "." + key, ctx);
        if (err) {
          ctx.depth -= 1;
          return err;
        }
      }
      ctx.depth -= 1;
      return "";
    }
    return "Unsupported value type at " + path + ".";
  }

  function validateContentCollection(key, value, label) {
    const path = label || key;
    if (value === null || value === undefined) return "";
    if (key === PROJECT_COVER_KEY) {
      if (typeof value !== "string") return "Project cover at " + path + " must be a string.";
      if (value.trim() && !isValidCoverUrl(value.trim())) {
        const reason = window.FictionTaleImagePolicy?.validateImageSource?.(value.trim(), {
          allowRemote: true, allowDataUrl: true, allowBlob: false
        })?.reason;
        return "Project cover is invalid" + (reason ? ": " + reason : ".");
      }
      return "";
    }
    if (ARRAY_DATA_KEYS.has(key)) {
      if (!Array.isArray(value)) return "Collection " + path + " must be an array.";
      for (let i = 0; i < value.length; i += 1) {
        if (!isPlainObject(value[i])) {
          return "Record " + path + "[" + i + "] must be an object.";
        }
      }
    } else if (LIST_HISTORY_KEYS.has(key)) {
      const validList = Array.isArray(value) ? value.every(isPlainObject) : isPlainObject(value);
      if (!validList) return "Collection " + path + " must be a list of records.";
    } else if (OBJECT_DATA_KEYS.has(key)) {
      if (!isPlainObject(value)) return "Collection " + path + " must be an object.";
    }
    return validateValueTree(value, path, { depth: 0, nodes: 0 });
  }

  function validateProjectMetadata(record, label) {
    if (!isPlainObject(record)) return label + " metadata must be an object.";
    const keys = Object.keys(record);
    for (let i = 0; i < keys.length; i += 1) {
      if (FORBIDDEN_KEYS.has(keys[i])) {
        return "Forbidden property name \"" + keys[i] + "\" found in " + label + ".";
      }
    }
    if (typeof record.name !== "string" || !record.name.trim()) {
      return label + " is missing a valid project name.";
    }
    if (record.name.trim().length > 120) {
      return label + " name exceeds the maximum length.";
    }
    if (record.id !== undefined && (typeof record.id !== "string" || !/^[\w-]{1,100}$/.test(record.id))) {
      return label + " has an invalid project ID.";
    }
    if (record.description !== undefined && typeof record.description !== "string") {
      return label + " description must be a string.";
    }
    if (record.genre !== undefined && typeof record.genre !== "string") {
      return label + " genre must be a string.";
    }
    if (record.tags !== undefined) {
      if (!Array.isArray(record.tags) || record.tags.some(function (t) { return typeof t !== "string"; })) {
        return label + " tags must be an array of strings.";
      }
    }
    return "";
  }

  function validateProjectDataObject(data, label) {
    if (!isPlainObject(data)) return label + " data must be an object.";
    const keys = Object.keys(data);
    for (let i = 0; i < keys.length; i += 1) {
      const suffix = keys[i];
      if (FORBIDDEN_KEYS.has(suffix)) {
        return "Forbidden property name \"" + suffix + "\" found in " + label + ".data.";
      }
      const value = data[suffix];
      if (value === null || value === undefined) continue;
      const fullKey = suffix.startsWith(STORAGE_PREFIX) ? suffix : STORAGE_PREFIX + suffix;
      const err = validateContentCollection(fullKey, value, label + ".data." + suffix);
      if (err) return err;
    }
    return "";
  }

  function validateProjectPayload(parsed) {
    if (!isPlainObject(parsed)) {
      return { ok: false, message: "This file is not a valid FictionTale project JSON object." };
    }
    if (parsed.format !== "FictionTales-project" || parsed.version !== 1) {
      return { ok: false, message: "This is not a supported FictionTale project file." };
    }
    const metaErr = validateProjectMetadata(parsed.project, "project");
    if (metaErr) return { ok: false, message: metaErr };
    const dataErr = validateProjectDataObject(parsed.data, "project");
    if (dataErr) return { ok: false, message: dataErr };
    return { ok: true, message: "" };
  }

  function validateBackupPayload(parsed) {
    if (!isPlainObject(parsed)) {
      return { ok: false, message: "This file is not a valid FictionTale backup JSON object." };
    }
    if (parsed.format !== "FictionTales-library-backup" || parsed.version !== 1 || !Array.isArray(parsed.projects)) {
      return { ok: false, message: "This file is not a valid FictionTale full backup." };
    }
    if (parsed.projects.length > IMPORT_LIMITS.maxProjects) {
      return { ok: false, message: "This backup exceeds the maximum library limit of " + IMPORT_LIMITS.maxProjects + " projects." };
    }
    if (parsed.preferences !== undefined && parsed.preferences !== null) {
      if (!isPlainObject(parsed.preferences)) {
        return { ok: false, message: "Backup preferences must be an object." };
      }
      const prefErr = validateValueTree(parsed.preferences, "preferences", { depth: 0, nodes: 0 });
      if (prefErr) return { ok: false, message: prefErr };
    }
    for (let i = 0; i < parsed.projects.length; i += 1) {
      const entry = parsed.projects[i];
      const label = "projects[" + i + "]";
      if (!isPlainObject(entry)) {
        return { ok: false, message: "Backup entry " + label + " is malformed and must be an object." };
      }
      const metaErr = validateProjectMetadata(entry.project, label);
      if (metaErr) return { ok: false, message: metaErr };
      const dataErr = validateProjectDataObject(entry.data, label);
      if (dataErr) return { ok: false, message: dataErr };
    }
    return { ok: true, message: "" };
  }

  function buildIncomingProjectWrites(projectId, data) {
    const writesList = [];
    const preservedExtensions = Object.create(null);
    Object.keys(data).forEach(function (suffix) {
      if (FORBIDDEN_KEYS.has(suffix)) return;
      const val = data[suffix];
      if (val === null || val === undefined) return;
      const key = suffix.startsWith(STORAGE_PREFIX) ? suffix : STORAGE_PREFIX + suffix;
      if (PROJECT_DATA_KEYS.includes(key)) {
        // Imports get a new project ID, so history records must point to it or they stay hidden.
        const incoming = LIST_HISTORY_KEYS.has(key) && Array.isArray(val)
          ? val.map(function (record) { return record.projectId ? { ...record, projectId: projectId } : record; })
          : val;
        writesList.push([scopedKey(projectId, key), incoming]);
      } else {
        preservedExtensions[suffix] = val;
      }
    });
    if (Object.keys(preservedExtensions).length) {
      const cleanExtensions = Object.assign({}, preservedExtensions);
      writesList.push([
        scopedKey(projectId, "FictionTales.project-extensions.v1"),
        cleanExtensions
      ]);
    }
    return writesList;
  }

  async function verifyWrittenEntries(entries) {
    if (!storage() || typeof storage().verify !== "function") return true;
    for (let i = 0; i < entries.length; i += 1) {
      const ok = await storage().verify(entries[i][0], entries[i][1]);
      if (!ok) return false;
    }
    return true;
  }

  // Removes embedded images of an unsupported type so one picture cannot block a whole import.
  function dropUnsupportedImages(parsed) {
    let skipped = 0;
    const policy = window.FictionTaleImagePolicy;
    function walk(value, depth) {
      if (!value || typeof value !== "object" || depth > 40) return value;
      if (Array.isArray(value)) return value.map(function (item) { return walk(item, depth + 1); });
      const copy = {};
      Object.keys(value).forEach(function (key) {
        const entry = value[key];
        if (policy && IMAGE_FIELD_KEYS.has(key) && typeof entry === "string" && /^data:image\//i.test(entry.trim()) &&
            entry.length <= IMPORT_LIMITS.maxDataImageStringLength &&
            !policy.validateImageSource(entry, { allowRemote: true, allowDataUrl: true, allowBlob: false }).ok) {
          skipped += 1;
          return;
        }
        Object.defineProperty(copy, key, { value: walk(entry, depth + 1), enumerable: true, writable: true, configurable: true });
      });
      return copy;
    }
    const clean = walk(parsed, 0);
    return { clean: skipped ? clean : parsed, skipped: skipped };
  }

  function withSkippedNote(result, skipped) {
    if (result && result.ok && skipped) {
      result.message += " " + skipped + " unsupported image" + (skipped === 1 ? " was" : "s were") + " skipped.";
    }
    return result;
  }

  async function restoreLibraryBackup(parsed, mode) {
    const images = dropUnsupportedImages(parsed);
    return withSkippedNote(await restoreBackupData(images.clean, mode), images.skipped);
  }

  async function restoreBackupData(parsed, mode) {
    const validation = validateBackupPayload(parsed);
    if (!validation.ok) {
      return { ok: false, message: validation.message };
    }
    const restoreMode = mode === "replace" ? "replace" : "merge";
    if (restoreMode === "merge" && projects.length + parsed.projects.length > IMPORT_LIMITS.maxProjects) {
      return { ok: false, message: "The library is too full to merge every project in this backup." };
    }
    if (restoreMode === "replace" && parsed.projects.length > IMPORT_LIMITS.maxProjects) {
      return { ok: false, message: "This backup exceeds the maximum library limit of " + IMPORT_LIMITS.maxProjects + " projects." };
    }

    if (restoreMode === "merge") {
      const ok = await importLibraryBackup(parsed);
      return {
        ok: ok,
        mode: "merge",
        projectCount: ok ? parsed.projects.length : 0,
        message: ok
          ? "Backup merged into your existing library."
          : "The library backup could not be merged. Existing data was preserved."
      };
    }

    const previousProjects = projects.slice();
    const previousActiveId = activeProjectId;
    const previousData = new Map();
    previousProjects.forEach(function (existing) {
      PROJECT_DATA_KEYS.forEach(function (key) {
        const scoped = scopedKey(existing.id, key);
        const val = read(scoped, undefined);
        if (val !== undefined) previousData.set(scoped, val);
      });
    });

    const nextProjects = [];
    const nextWrites = [];
    const usedIds = new Set();
    parsed.projects.forEach(function (entry) {
      const source = normalizeProjects([entry.project])[0];
      const now = new Date().toISOString();
      let targetId = source.id;
      if (!targetId || usedIds.has(targetId)) targetId = createId("project");
      usedIds.add(targetId);
      const project = {
        ...source,
        id: targetId,
        createdAt: source.createdAt || now,
        updatedAt: source.updatedAt || now
      };
      nextProjects.push(project);
      const projectWrites = buildIncomingProjectWrites(project.id, entry.data);
      projectWrites.forEach(function (item) { nextWrites.push(item); });
    });

    const incomingKeys = new Set(nextWrites.map(function (entry) { return entry[0]; }));

    let writeFailed = false;
    nextWrites.forEach(function (entry) {
      if (!write(entry[0], entry[1])) writeFailed = true;
    });

    async function rollbackReplace() {
      nextWrites.forEach(function (entry) {
        if (!previousData.has(entry[0])) remove(entry[0]);
      });
      previousData.forEach(function (val, key) { write(key, val); });
      saveProjects(previousProjects);
      activeProjectId = previousActiveId;
      if (activeProjectId) write(ACTIVE_PROJECT_KEY, activeProjectId);
      else remove(ACTIVE_PROJECT_KEY);
      try { await storage().flush(); } catch {}
    }

    try {
      if (writeFailed) throw new Error("One or more backup records could not be written.");
      await storage().flush();
      const verified = await verifyWrittenEntries(nextWrites);
      if (!verified) throw new Error("Backup verification failed after writing records.");
      if (!saveProjects(nextProjects)) throw new Error("Could not commit restored project metadata.");
      await storage().flush();
    } catch (error) {
      await rollbackReplace();
      return {
        ok: false,
        mode: "replace",
        projectCount: 0,
        message: "The backup could not replace the library. Your previous library was preserved."
      };
    }

    // Delete obsolete keys only AFTER incoming data and metadata are verified and committed.
    previousData.forEach(function (_val, key) {
      if (!incomingKeys.has(key)) remove(key);
    });
    try { await storage().flush(); } catch {}

    if (parsed.preferences) {
      applyGlobalPreferencesFromBackup(parsed.preferences);
    }

    const desiredActive = parsed.preferences?.activeProjectId;
    const activeCandidate = nextProjects.find(function (p) { return p.id === desiredActive && !p.archivedAt; })
      || nextProjects.find(function (p) { return !p.archivedAt; });
    activeProjectId = activeCandidate ? activeCandidate.id : "";
    if (activeProjectId) write(ACTIVE_PROJECT_KEY, activeProjectId);
    else remove(ACTIVE_PROJECT_KEY);

    renderLibrary();
    document.dispatchEvent(new CustomEvent("fictiontale-workspace-route"));
    return {
      ok: true,
      mode: "replace",
      projectCount: nextProjects.length,
      message: "Full backup restored (" + nextProjects.length + " project" + (nextProjects.length === 1 ? "" : "s") + ")." +
        (hasRemoteImages(parsed) ? REMOTE_IMAGE_NOTICE : "")
    };
  }

  window.FictionTaleProjectLibrary = {
    getProjects: function () {
      return normalizeProjects(projects).filter(function (project) { return !project.archivedAt; });
    },
    getAllProjects: function () {
      return normalizeProjects(projects);
    },
    getActiveProjectId: function () {
      return activeProjectId;
    },
    setActiveProject: function (projectId) {
      openProject(projectId);
      document.dispatchEvent(new CustomEvent("fictiontale-workspace-route"));
    },
    touchProjectUpdated: touchProjectUpdated,
    archiveProject: function (projectId, archived) {
      archiveProject(projectId, archived);
    },
    exportProject: exportProject,
    exportLibraryBackup: exportLibraryBackup,
    restoreLibraryBackup: restoreLibraryBackup,
    importProjectObject: importProjectObject,
    validateProjectPayload: validateProjectPayload,
    validateBackupPayload: validateBackupPayload,
    validateContentCollection: validateContentCollection,
    refreshFromStorage: refreshFromStorage,
    getProjectDataKeys: function () {
      return PROJECT_DATA_KEYS.slice();
    },
    readProject: function (projectId, key, fallback) {
      return projectRead(projectId, key, fallback);
    },
    writeProject: function (projectId, key, value) {
      return projectWrite(projectId, key, value);
    },
    getProjectCover: projectCover
  };

  function archiveProject(projectId, archived) {
    const now = new Date().toISOString();
    const next = projects.map(function (project) {
      return project.id === projectId
        ? { ...project, archivedAt: archived ? now : "", updatedAt: now }
        : project;
    });
    if (archived && activeProjectId === projectId) {
      const replacement = next.find(function (project) { return !project.archivedAt; });
      activeProjectId = replacement ? replacement.id : "";
      if (activeProjectId) write(ACTIVE_PROJECT_KEY, activeProjectId);
      else remove(ACTIVE_PROJECT_KEY);
    }
    if (saveProjects(next)) {
      showStatus(archived ? "Project moved to Archived projects." : "Project restored to your library.");
    }
  }

  function permanentDeleteProject(projectId) {
    const project = projects.find(function (entry) { return entry.id === projectId && entry.archivedAt; });
    if (!project) {
      showStatus("Only archived projects can be permanently deleted.");
      return;
    }
    deletingProjectId = projectId;
    deletingProjectName = project.name;
    document.querySelector("#project-delete-title").textContent = 'Delete "' + project.name + '" permanently?';
    document.querySelector("#project-delete-message").textContent =
      "This permanently removes the project and all of its stories, characters, places, plans, and saved history. This cannot be undone.";
    document.querySelector("#project-delete-name").textContent = project.name;
    const input = document.querySelector("#project-delete-name-input");
    input.value = "";
    document.querySelector("#project-delete-confirm").disabled = true;
    document.querySelector("#project-delete-dialog").showModal();
  }

  function closeDeleteDialog() {
    const dialog = document.querySelector("#project-delete-dialog");
    if (window.FictionTaleUI?.closeDialog) {
      window.FictionTaleUI.closeDialog(dialog);
    } else if (dialog.open) {
      dialog.close();
    }
  }

  function completePermanentDeletion() {
    const projectId = deletingProjectId;
    const project = projects.find(function (entry) { return entry.id === projectId && entry.archivedAt; });
    if (!project) {
      closeDeleteDialog();
      showStatus("This archived project is no longer available.");
      return;
    }
    if (document.querySelector("#project-delete-name-input").value !== deletingProjectName) return;
    const confirmButton = document.querySelector("#project-delete-confirm");
    confirmButton.disabled = true;
    confirmButton.textContent = "Deleting…";

    const snapshots = [];
    PROJECT_DATA_KEYS.forEach(function (key) {
      const scoped = scopedKey(projectId, key);
      snapshots.push([scoped, read(scoped, undefined)]);
    });
    let removed = true;
    snapshots.forEach(function (entry) {
      if (entry[1] !== undefined && !remove(entry[0])) removed = false;
    });
    if (!removed) {
      snapshots.forEach(function (entry) {
        if (entry[1] !== undefined) write(entry[0], entry[1]);
      });
      confirmButton.textContent = "Delete permanently";
      closeDeleteDialog();
      showStatus("The project could not be deleted. Stored data was preserved.");
      return;
    }
    if (!saveProjects(projects.filter(function (entry) { return entry.id !== projectId; }))) {
      snapshots.forEach(function (entry) {
        if (entry[1] !== undefined) write(entry[0], entry[1]);
      });
      confirmButton.textContent = "Delete permanently";
      closeDeleteDialog();
      return;
    }
    if (activeProjectId === projectId) {
      activeProjectId = "";
      remove(ACTIVE_PROJECT_KEY);
    }
    confirmButton.textContent = "Delete permanently";
    closeDeleteDialog();
    showStatus("“" + project.name + "” was permanently deleted.");
  }

  function exportProject(projectId) {
    const project = projects.find(function (entry) { return entry.id === projectId; });
    if (!project) return { ok: false, filename: "", projectCount: 0 };
    const data = {};
    PROJECT_DATA_KEYS.forEach(function (key) {
      const value = projectRead(projectId, key, undefined);
      if (value !== undefined) data[key.slice(STORAGE_PREFIX.length)] = value;
    });
    const filename = "FictionTales-" + safeFilename(project.name) + ".project.json";
    const bundle = {
      format: "FictionTales-project",
      version: 1,
      appVersion: self.FICTION_TALE_VERSION || "2.1",
      exportedAt: new Date().toISOString(),
      project: project,
      data: data
    };
    downloadJson(filename, bundle);
    if (window.FictionTaleSettings?.recordBackupHistory) {
      window.FictionTaleSettings.recordBackupHistory({
        type: "project-export",
        scope: project.name,
        filename: filename,
        status: "downloaded"
      });
    }
    showStatus("Project file downloaded for “" + project.name + "”. Keep the downloaded file in a safe place.");
    return { ok: true, filename: filename, projectCount: 1 };
  }

  function safeFilename(value) {
    return String(value).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60) || "project";
  }

  function downloadJson(filename, value) {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportLibraryBackup() {
    const projectsToExport = projects.map(function (project) {
      const data = {};
      PROJECT_DATA_KEYS.forEach(function (key) {
        const value = projectRead(project.id, key, undefined);
        if (value !== undefined) data[key.slice(STORAGE_PREFIX.length)] = value;
      });
      return { project: project, data: data };
    });
    const filename = "FictionTales-library-backup.json";
    downloadJson(filename, {
      format: "FictionTales-library-backup",
      version: 1,
      appVersion: self.FICTION_TALE_VERSION || "2.1",
      exportedAt: new Date().toISOString(),
      projects: projectsToExport,
      preferences: readGlobalPreferencesForBackup()
    });
    if (window.FictionTaleSettings?.recordBackupHistory) {
      window.FictionTaleSettings.recordBackupHistory({
        type: "full-backup",
        scope: projectsToExport.length + " project" + (projectsToExport.length === 1 ? "" : "s") + " + global preferences",
        filename: filename,
        status: "downloaded"
      });
    }
    showStatus("Full backup file downloaded. Verify that the file was saved safely.");
    return { ok: true, filename: filename, projectCount: projectsToExport.length };
  }

  async function importProjectObject(parsed) {
    const images = dropUnsupportedImages(parsed);
    return withSkippedNote(await importProjectData(images.clean), images.skipped);
  }

  async function importProjectData(parsed) {
    const validation = validateProjectPayload(parsed);
    if (!validation.ok) {
      return { ok: false, projectName: "", message: validation.message };
    }
    const source = normalizeProjects([parsed.project])[0];
    if (!source) {
      return { ok: false, projectName: "", message: "The project file does not contain valid project details." };
    }
    if (projects.length >= IMPORT_LIMITS.maxProjects) {
      return { ok: false, projectName: "", message: "The project library is full." };
    }

    const now = new Date().toISOString();
    const project = {
      ...source,
      id: createId("project"),
      name: uniqueName(source.name),
      createdAt: source.createdAt || now,
      updatedAt: now,
      lastOpenedAt: "",
      archivedAt: ""
    };
    const stagedWrites = buildIncomingProjectWrites(project.id, parsed.data);
    let writeFailed = false;
    stagedWrites.forEach(function (entry) {
      if (!write(entry[0], entry[1])) writeFailed = true;
    });
    try {
      if (writeFailed) throw new Error("Could not write all imported project records.");
      await storage().flush();
      const verified = await verifyWrittenEntries(stagedWrites);
      if (!verified) throw new Error("Imported project data could not be verified in browser storage.");
      if (!saveProjects(projects.concat(project))) {
        throw new Error("The imported project could not be added to the library.");
      }
      await storage().flush();
      return {
        ok: true,
        projectName: project.name,
        message: "“" + project.name + "” was imported." + (hasRemoteImages(parsed) ? REMOTE_IMAGE_NOTICE : "")
      };
    } catch (error) {
      stagedWrites.forEach(function (entry) { remove(entry[0]); });
      try { await storage().flush(); } catch {}
      return {
        ok: false,
        projectName: "",
        message: error instanceof Error ? error.message : "The project file could not be imported."
      };
    }
  }

  async function importProjectFile(event) {
    const file = event.currentTarget.files && event.currentTarget.files[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (file.size > IMPORT_LIMITS.maxFileBytes) {
      showStatus("Choose a project file that is 100 MB or smaller.");
      return;
    }
    try {
      const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      if (isPlainObject(parsed) && parsed.format === "FictionTales-library-backup" && parsed.version === 1) {
        await importLibraryBackup(parsed);
        return;
      }
      const res = await importProjectObject(parsed);
      showStatus(res.message);
    } catch (error) {
      showStatus(error instanceof SyntaxError
        ? "Could not read that JSON file. Check that it is valid JSON."
        : (error instanceof Error ? error.message : "The project file could not be imported."));
    }
  }

  async function importLibraryBackup(parsed) {
    const validation = validateBackupPayload(parsed);
    if (!validation.ok) {
      showStatus(validation.message);
      return false;
    }
    if (projects.length + parsed.projects.length > IMPORT_LIMITS.maxProjects) {
      showStatus("The library is too full to import every project in this backup.");
      return false;
    }
    const next = [...projects];
    const stagedWrites = [];
    parsed.projects.forEach(function (entry) {
      const source = normalizeProjects([entry.project])[0];
      const now = new Date().toISOString();
      const project = {
        ...source,
        id: createId("project"),
        name: uniqueName(source.name, next),
        createdAt: source.createdAt || now,
        updatedAt: source.updatedAt || now,
        lastOpenedAt: "",
        archivedAt: source.archivedAt || ""
      };
      next.push(project);
      buildIncomingProjectWrites(project.id, entry.data).forEach(function (item) {
        stagedWrites.push(item);
      });
    });

    let writeFailed = false;
    stagedWrites.forEach(function (entry) {
      if (!write(entry[0], entry[1])) writeFailed = true;
    });
    try {
      if (writeFailed) throw new Error("One or more backup records could not be written.");
      await storage().flush();
      const verified = await verifyWrittenEntries(stagedWrites);
      if (!verified) throw new Error("Backup verification failed after writing records.");
      if (!saveProjects(next)) throw new Error("Could not commit imported backup metadata.");
      await storage().flush();
      showStatus("Library backup imported." + (hasRemoteImages(parsed) ? REMOTE_IMAGE_NOTICE : ""));
      return true;
    } catch (error) {
      stagedWrites.forEach(function (entry) { remove(entry[0]); });
      try { await storage().flush(); } catch {}
      showStatus("The library backup could not be imported. Existing data was preserved.");
      return false;
    }
  }

  function createSample(sampleId) {
    const sample = SAMPLES.find(function (entry) { return entry.id === sampleId; });
    if (!sample) return;
    if (projects.length >= 500) {
      showStatus("The project library is full.");
      return;
    }
    const now = new Date().toISOString();
    const project = {
      id: createId("project"),
      name: uniqueName(sample.name),
      description: sample.description,
      genre: sample.genre,
      tags: ["sample"],
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
      archivedAt: ""
    };
    const template = sample.template;
    const characterIds = new Map();
    const characters = template.characters.map(function (record) {
      const id = createId("character");
      characterIds.set(record.key, id);
      return { ...record, id: id, role: record.role || "", updatedAt: now };
    });
    const placeIds = new Map();
    const places = template.places.map(function (record) {
      const id = createId("place");
      placeIds.set(record.key, id);
      return {
        ...record,
        id: id,
        characterIds: (record.characterKeys || []).map(function (key) { return characterIds.get(key) || ""; }).filter(Boolean),
        updatedAt: now
      };
    });
    const worldEntries = template.worldEntries.map(function (record) {
      return { ...record, id: createId("world"), updatedAt: now };
    });
    const storyId = createId("story");
    const story = {
      id: storyId,
      title: template.story.title,
      text: template.story.text,
      summary: template.story.summary,
      setting: template.story.setting,
      kind: "story",
      progress: "drafting",
      wordGoal: template.story.wordGoal,
      characterIds: template.story.characters.map(function (key) { return characterIds.get(key) || ""; }).filter(Boolean),
      placeIds: template.story.places.map(function (key) { return placeIds.get(key) || ""; }).filter(Boolean),
      chapterMeta: template.story.chapters.map(function (chapter) {
        return {
          title: chapter.title,
          summary: chapter.summary,
          status: chapter.status,
          povCharacterId: characterIds.get(chapter.pov) || "",
          placeId: placeIds.get(chapter.place) || "",
          timelinePoint: chapter.timelinePoint,
          updatedAt: now
        };
      }),
      tags: template.story.tags,
      updatedAt: now
    };
    const castGroups = template.castGroups.map(function (group) {
      return {
        id: createId("cast"),
        name: group.name,
        characterIds: group.members.map(function (key) { return characterIds.get(key) || ""; }).filter(Boolean),
        collapsed: false
      };
    });
    let series = [];
    if (template.series) {
      const seriesId = createId("series");
      series = [{
        id: seriesId,
        name: template.series.name,
        summary: template.series.summary,
        characterIds: [...characterIds.values()],
        placeIds: [...placeIds.values()],
        events: template.series.events.map(function (event) {
          return { id: createId("event"), title: event.title, bookId: storyId, chapter: event.chapter, description: event.description };
        }),
        updatedAt: now
      }];
    }
    const planning = {
      events: [],
      moodboards: [],
      prompts: [],
      sceneCards: [],
      outlines: [],
      outline: template.outline.map(function (item) {
        return { ...item, id: createId("outline"), storyId: storyId, createdAt: now };
      })
    };
    const values = [
      ["FictionTales.characters.v1", characters],
      ["FictionTales.stories.v1", [story]],
      ["FictionTales.story-drafts.v1", {}],
      ["FictionTales.book-series.v1", series],
      ["FictionTales.cast-groups.v1", castGroups],
      ["FictionTales.character-relationships.v1", []],
      ["FictionTales.character-versions.v1", []],
      ["FictionTales.character-timeline.v1", []],
      ["FictionTales.character-snapshots.v1", []],
      ["FictionTales.character-arcs.v1", []],
      ["FictionTales.relationship-history.v1", []],
      ["FictionTales.character-custom-sections.v1", []],
      ["FictionTales.places.v1", places],
      ["FictionTales.world-entries.v1", worldEntries],
      ["FictionTales.world-connections.v1", []],
      ["FictionTales.planning.v1", planning],
      ["FictionTales.recently-deleted.v1", []]
    ];
    let valid = true;
    const writtenKeys = [];
    const previousActive = read(ACTIVE_PROJECT_KEY, "");
    values.forEach(function (entry) {
      if (!projectWrite(project.id, entry[0], entry[1])) valid = false;
      else writtenKeys.push(scopedKey(project.id, entry[0]));
    });
    if (!valid || !write(ACTIVE_PROJECT_KEY, project.id) || !saveProjects(projects.concat(project))) {
      writtenKeys.forEach(function (key) { remove(key); });
      if (previousActive) write(ACTIVE_PROJECT_KEY, previousActive);
      else remove(ACTIVE_PROJECT_KEY);
      showStatus("The sample project could not be created.");
      return;
    }
    activeProjectId = project.id;
    renderLibrary();
    showStatus("“" + project.name + "” was created as an editable copy.");
    location.hash = "#project-overview";
  }

  function bindEvents() {
    document.querySelector("#new-project-open").addEventListener("click", function () {
      toggleNewProject(document.querySelector("#new-project-panel").hidden);
    });
    document.querySelector("#new-project-close").addEventListener("click", function () { toggleNewProject(false); });
    document.querySelector("#new-project-cancel").addEventListener("click", function () { toggleNewProject(false); });
    document.querySelectorAll("[data-open-new-project]").forEach(function (button) {
      button.addEventListener("click", function () { toggleNewProject(true); });
    });
    document.querySelector("#new-project-panel").addEventListener("submit", function (event) {
      event.preventDefault();
      const name = document.querySelector("#project-name").value.trim();
      if (!name) {
        showStatus("Add a project name first.");
        document.querySelector("#project-name").focus();
        return;
      }
      if (projects.some(function (project) {
        return project.id !== editingProjectId && project.name.toLowerCase() === name.toLowerCase();
      })) {
        showStatus("A project with that name already exists.");
        document.querySelector("#project-name").focus();
        return;
      }
      if (editingProjectId) {
        const now = new Date().toISOString();
        const tags = [...new Set(document.querySelector("#project-tags").value.split(",")
          .map(function (tag) { return tag.trim().slice(0, 24); })
          .filter(Boolean))].slice(0, 12);
        const next = projects.map(function (project) {
          return project.id === editingProjectId
            ? {
                ...project,
                name: name.slice(0, 80),
                description: document.querySelector("#project-description").value.trim().slice(0, 300),
                genre: document.querySelector("#project-genre").value.trim().slice(0, 60),
                tags: tags,
                updatedAt: now
              }
            : project;
        });
        const coverInput = document.querySelector("#project-cover");
        const cover = coverInput.value.trim();
        const originalCover = coverInput.dataset.original || "";
        const coverChanged = cover !== originalCover;
        let coverSaved = true;
        let coverWriteStarted = false;
        if (coverChanged) {
          if (cover && !isValidCoverUrl(cover)) {
            coverSaved = false;
          }
          if (coverSaved) {
            coverWriteStarted = true;
            coverSaved = cover
              ? projectWrite(editingProjectId, PROJECT_COVER_KEY, cover)
              : remove(scopedKey(editingProjectId, PROJECT_COVER_KEY));
          }
        }
        if (!coverSaved || !saveProjects(next)) {
          if (coverWriteStarted) {
            if (originalCover) projectWrite(editingProjectId, PROJECT_COVER_KEY, originalCover);
            else remove(scopedKey(editingProjectId, PROJECT_COVER_KEY));
          }
          showStatus("The project changes could not be saved.");
          return;
        }
        const editedName = name.slice(0, 80);
        toggleNewProject(false);
        showStatus("“" + editedName + "” was updated.");
        return;
      }
      if (projects.length >= 500) {
        showStatus("The project library is full.");
        return;
      }
      const now = new Date().toISOString();
      const tags = [...new Set(document.querySelector("#project-tags").value.split(",")
        .map(function (tag) { return tag.trim().slice(0, 24); })
        .filter(Boolean))].slice(0, 12);
      const project = {
        id: createId("project"),
        name: name.slice(0, 80),
        description: document.querySelector("#project-description").value.trim().slice(0, 300),
        genre: document.querySelector("#project-genre").value.trim().slice(0, 60),
        tags: tags,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: now,
        archivedAt: ""
      };
      if (!saveProjects(projects.concat(project))) {
        showStatus("The project could not be created.");
        return;
      }
      const activated = write(ACTIVE_PROJECT_KEY, project.id);
      if (activated) {
        activeProjectId = project.id;
      }
      const cover = document.querySelector("#project-cover").value.trim();
      let coverStatus = "";
      if (cover) {
        if (!isValidCoverUrl(cover) || !projectWrite(project.id, PROJECT_COVER_KEY, cover)) {
          coverStatus = "The project was created, but its cover could not be saved.";
        }
      }
      const type = document.querySelector("#project-type").value;
      event.currentTarget.reset();
      toggleNewProject(false);
      renderLibrary();
      if (!activated) {
        showStatus("The project was created, but could not be set as active.");
      } else {
        showStatus(coverStatus || "“" + project.name + "” was created.");
        document.dispatchEvent(new CustomEvent("ft-project-created", { detail: { id: project.id, type: type } }));
      }
    });

    document.querySelector("#project-search").addEventListener("input", renderLibrary);
    document.querySelector("#project-filter").addEventListener("change", renderLibrary);
    document.querySelector("#project-sort").addEventListener("change", renderLibrary);
    document.querySelector("#import-project-open").addEventListener("click", function () {
      document.querySelector("#import-project-file").click();
    });
    document.querySelector("#export-library-open").addEventListener("click", exportLibraryBackup);
    document.querySelector("#import-project-file").addEventListener("change", importProjectFile);
    document.querySelector("#project-delete-name-input").addEventListener("input", function (event) {
      document.querySelector("#project-delete-confirm").disabled =
        event.currentTarget.value !== deletingProjectName;
    });
    document.querySelector("#project-delete-cancel").addEventListener("click", closeDeleteDialog);
    document.querySelector("#project-delete-confirm").addEventListener("click", completePermanentDeletion);
    document.querySelector("#project-delete-dialog").addEventListener("close", function (event) {
      deletingProjectId = "";
      deletingProjectName = "";
      document.querySelector("#project-delete-name-input").value = "";
      document.querySelector("#project-delete-confirm").disabled = true;
      document.querySelector("#project-delete-confirm").textContent = "Delete permanently";
      event.currentTarget.returnValue = "";
    });

    const libraryEl = document.querySelector("#project-library");

    // Delegated capture-phase error listener replaces fragile inline onerror attributes.
    libraryEl.addEventListener("error", function (event) {
      const img = event.target;
      if (!(img instanceof HTMLImageElement)) return;
      const parent = img.parentElement;
      if (!parent || (!parent.classList.contains("project-card-cover") && !parent.classList.contains("featured-project-cover"))) {
        return;
      }
      parent.classList.add("project-cover-fallback");
      img.remove();
    }, true);

    libraryEl.addEventListener("click", function (event) {
      const actionButton = event.target.closest("[data-project-action]");
      if (actionButton) {
        const pop = actionButton.closest("[popover]");
        if (pop && window.FictionTaleUI?.hidePopover) {
          window.FictionTaleUI.hidePopover(pop);
        }
        const action = actionButton.dataset.projectAction;
        const projectId = actionButton.dataset.projectId;
        if (action === "open") openProject(projectId);
        if (action === "export") exportProject(projectId);
        if (action === "edit") openProjectEditor(projectId);
        if (action === "archive") archiveProject(projectId, true);
        if (action === "restore") archiveProject(projectId, false);
        if (action === "delete") permanentDeleteProject(projectId);
        return;
      }
      const sampleButton = event.target.closest("[data-create-sample]");
      if (sampleButton) createSample(sampleButton.dataset.createSample);
    });

    document.querySelector("#project-theme-toggle").addEventListener("click", function () {
      const saved = window.FictionTaleTheme ? window.FictionTaleTheme.toggle() : false;
      const next = document.documentElement.dataset.theme;
      document.querySelector("#project-theme-status").textContent = saved
        ? (next === "dark" ? "Dark mode enabled." : "Light mode enabled.")
        : "Theme changed for this session, but your browser could not save the preference.";
    });
  }

  function workspaceTitleForHash(hash) {
    if (hash.startsWith("#project-stories")) {
      return hash.split("/")[2] === "preview"
        ? "Story Preview — FictionTale"
        : "Stories — FictionTale";
    }
    if (hash.startsWith("#project-characters")) return "Characters — FictionTale";
    if (hash.startsWith("#project-worldbuilding")) return "World Building — FictionTale";
    if (hash.startsWith("#project-planning")) return "Planning — FictionTale";
    if (hash.startsWith("#project-settings")) return "Settings — FictionTale";
    return "Project Overview — FictionTale";
  }

  function syncRoute() {
    const projectRoute = location.hash === "#projects";
    const workspaceRoute = location.hash === "#project-overview" ||
      location.hash.startsWith("#project-stories") ||
      location.hash.startsWith("#project-characters") ||
      location.hash.startsWith("#project-worldbuilding") ||
      location.hash.startsWith("#project-planning") ||
      location.hash.startsWith("#project-settings");

    if (workspaceRoute && !recentProject()) {
      // No project exists (or all are archived): the workspace is unavailable.
      window.history.replaceState(null, "", "#projects");
      syncRoute();
      return;
    }

    const routeKind = workspaceRoute ? "workspace" : projectRoute ? "library" : "landing";
    const routeChanged = hasSyncedInitialRoute && routeKind !== lastRouteKind;

    function applyRoute() {
      const landing = document.querySelector("#landing-page");
      const landingHeader = document.querySelector(".landing-view-only.site-header");
      const landingMain = document.querySelector(".landing-view-only.main-content");
      const projectView = document.querySelector("#project-library");
      const workspaceView = document.querySelector("#project-workspace");
      const pillApp = document.querySelector("#mobile-pill-app");
      const pillWorkspace = document.querySelector("#mobile-pill-workspace");
      const morePopover = document.querySelector("#mobile-workspace-more");

      if (morePopover && window.FictionTaleUI?.hidePopover) {
        window.FictionTaleUI.hidePopover(morePopover);
      }

      landingHeader.hidden = projectRoute || workspaceRoute;
      landingMain.hidden = projectRoute || workspaceRoute;
      projectView.hidden = !projectRoute;
      workspaceView.hidden = !workspaceRoute;

      if (pillApp) pillApp.hidden = workspaceRoute;
      if (pillWorkspace) pillWorkspace.hidden = !workspaceRoute;

      document.querySelectorAll("#mobile-pill-app [data-pill-route]").forEach(function (link) {
        const active = link.dataset.pillRoute === routeKind;
        link.classList.toggle("is-active", active);
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      });

      document.title = workspaceRoute
        ? workspaceTitleForHash(location.hash)
        : projectRoute
        ? "Project Library — FictionTale"
        : "FictionTale — Create Worlds, Share Stories, Step Inside";

      if (projectRoute) {
        landing.classList.add("project-route");
        landing.classList.remove("workspace-route");
        document.querySelector(".skip-link").setAttribute("href", "#project-library");
        renderLibrary();
      } else if (workspaceRoute) {
        landing.classList.add("project-route");
        landing.classList.add("workspace-route");
        document.querySelector(".skip-link").setAttribute("href", "#project-workspace");
        document.dispatchEvent(new CustomEvent("fictiontale-workspace-route", {
          detail: { animatePanel: !routeChanged }
        }));
      } else {
        landing.classList.remove("project-route");
        landing.classList.remove("workspace-route");
        document.querySelector(".skip-link").setAttribute("href", "#main");
      }

      window.requestAnimationFrame(function () {
        window.FictionTaleUI?.syncMobilePills();
      });
    }

    function routeFocus() {
      if (routeKind === "library") {
        document.querySelector("#project-library-title")?.focus({ preventScroll: true });
      } else if (routeKind === "workspace") {
        const heading = location.hash.split("/")[2] === "preview"
          ? document.querySelector("#story-preview-title")
          : location.hash === "#project-overview"
            ? document.querySelector("#workspace-project-title")
            : document.querySelector("#workspace-module-title");
        heading?.focus({ preventScroll: true });
      } else if (routeChanged) {
        document.querySelector("#hero-title")?.focus({ preventScroll: true });
      }
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const withinWorkspace = routeKind === "workspace" && !document.querySelector("#project-workspace")?.hidden;
    if (routeChanged && !reducedMotion && !withinWorkspace && typeof document.startViewTransition === "function") {
      const transition = document.startViewTransition(applyRoute);
      transition.finished.finally(routeFocus);
    } else {
      applyRoute();
      if (routeChanged && !reducedMotion && !withinWorkspace) {
        const enteringRoot = routeKind === "workspace"
          ? document.querySelector("#project-workspace")
          : routeKind === "library"
          ? document.querySelector("#project-library")
          : document.querySelector(".landing-view-only.main-content");
        if (enteringRoot) {
          enteringRoot.classList.remove("is-page-entering");
          void enteringRoot.offsetWidth;
          enteringRoot.classList.add("is-page-entering");
          enteringRoot.addEventListener("animationend", function () {
            enteringRoot.classList.remove("is-page-entering");
          }, { once: true });
        }
      }
      if (routeChanged || routeKind === "library") {
        window.requestAnimationFrame(routeFocus);
      }
    }

    lastRouteKind = routeKind;
    hasSyncedInitialRoute = true;
  }

  document.addEventListener("DOMContentLoaded", async function () {
    await initializeProjects();
    renderSamples();
    bindEvents();
    bindWorkspacePill();
    syncWorkspaceAvailability();
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
  });
})();
