// Starter templates for new characters and places. Only empty fields are filled.
(function () {
  "use strict";
  const SETS = {
    "character-name": {
      Protagonist: { role: "Protagonist", type: "Protagonist", description: "Who they are, what they want and what stands in the way.", strengths: "What they rely on:", flaws: "What keeps getting them into trouble:", fears: "What they would lose if they failed:" },
      Antagonist: { role: "Antagonist", type: "Antagonist", description: "What they want and why they believe they are right.", strengths: "Their advantage over the hero:", flaws: "The blind spot that can undo them:", fears: "What they will not risk:" },
      Mentor: { role: "Mentor", type: "Supporting", description: "Who they guide and what they hold back.", strengths: "What they can teach:", flaws: "The mistake they have not admitted:", fears: "What they worry their student will repeat:" }
    },
    "place-name": {
      City: { kind: "City", description: "Who lives here and what the city is known for.", atmosphere: "Sounds, smells and pace of the streets:", climate: "Usual weather:" },
      Building: { kind: "Building", description: "What it was built for and how it is used now.", atmosphere: "What someone notices on walking in:" },
      Wilderness: { kind: "Natural location", description: "What the land looks like and why people go there.", atmosphere: "How it feels to be alone here:", climate: "Seasons and dangers:" }
    }
  };

  function addPicker(nameId) {
    const name = document.getElementById(nameId);
    const prefix = nameId.split("-")[0] + "-";
    const main = document.getElementById(prefix + (prefix === "place-" ? "atmosphere" : "strengths"));
    if (!name || !main || main.value || !name.form || name.form.querySelector(".template-picker")) return;
    const label = document.createElement("label");
    label.className = "template-picker " + prefix + "field " + prefix + "field-wide";
    label.innerHTML = "<span>Start from a template <small>Optional</small></span><select><option value=\"\">Blank</option>" +
      Object.keys(SETS[nameId]).map((key) => "<option>" + key + "</option>").join("") + "</select>";
    label.querySelector("select").addEventListener("change", (event) => {
      Object.entries(SETS[nameId][event.target.value] || {}).forEach(([key, value]) => {
        const field = document.getElementById(prefix + key);
        if (!field || field.value) return;
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    });
    name.closest("label").before(label);
  }

  new MutationObserver(() => Object.keys(SETS).forEach(addPicker)).observe(document.documentElement, { childList: true, subtree: true });
})();
