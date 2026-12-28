// Starter scene cards for new projects, and a short guide to the four sections.
(function () {
  "use strict";
  const SEEN = "FictionTales.guide-seen.v1";
  const STARTERS = {
    novel: [["Act 1", "Opening image", "The hero's ordinary world"], ["Act 1", "Inciting event", "What changes everything"], ["Act 2", "Midpoint", "The stakes rise"], ["Act 3", "Climax", "The final confrontation"]],
    short: [["", "Hook", "Start close to the trouble"], ["", "Turn", "What the character did not expect"], ["", "Ending", "What is different now"]],
    comic: [["Issue 1", "Splash page", "The image that sells the story"], ["Issue 1", "Page turn reveal", "What the reader must see next"], ["Issue 1", "Cliffhanger", "Why they return"]],
    rpg: [["Session 1", "Opening scene", "Bring the players together"], ["Session 1", "First encounter", "A choice with consequences"], ["Session 1", "Quest hook", "Where they could go next"]]
  };
  const STEPS = [
    ["Stories", "Write your manuscript, chapter by chapter.", "#project-stories"],
    ["Characters", "Keep profiles, groups and relationships.", "#project-characters"],
    ["World Building", "Record places, lore and rules.", "#project-worldbuilding"],
    ["Planning", "Arrange scene cards, timelines and notes.", "#project-planning/scenes"]
  ];
  let dialog;

  function seen() { try { return localStorage.getItem(SEEN) === "1"; } catch (e) { return false; } }

  function open() {
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "guide-dialog";
      dialog.setAttribute("aria-labelledby", "guide-title");
      dialog.innerHTML = '<h2 id="guide-title">How your project works</h2><ol>' +
        STEPS.map((s) => '<li><a href="' + s[2] + '">' + s[0] + "</a><p>" + s[1] + "</p></li>").join("") +
        '</ol><button class="button button-primary" type="button">Got it</button>';
      dialog.addEventListener("click", (e) => { if (e.target.closest("a, button")) dialog.close(); });
      dialog.addEventListener("close", () => { try { localStorage.setItem(SEEN, "1"); } catch (e) { /* guide shows again */ } });
      document.body.append(dialog);
    }
    if (!dialog.open) dialog.showModal();
  }

  document.addEventListener("ft-project-created", (event) => {
    const { id, type } = event.detail;
    const now = new Date().toISOString();
    const cards = (STARTERS[type] || []).map(([act, title, description], i) => ({
      id: "planning-scene-" + Date.now() + "-" + i, title, description, act, purpose: "", notes: "", storyId: "", chapterId: "",
      characterIds: [], status: "Idea", createdAt: now, updatedAt: now
    }));
    if (cards.length) window.FictionTaleProjectLibrary.writeProject(id, "FictionTales.planning.v1", { sceneCards: cards });
    if (!seen()) open();
  });

  document.addEventListener("DOMContentLoaded", () => {
    const after = document.querySelector("#workspace-continue");
    if (!after) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-quiet";
    button.textContent = "How this project works";
    button.addEventListener("click", open);
    after.after(button);
  });
})();
