// CSV, Word and Markdown export for places and world entries. Read-only: records are never changed.
(() => {
  "use strict";
  const pairs = (text) => text.split("|").map((item) => item.split(":"));
  // Only listed fields are exported, so private or unknown data cannot slip in.
  const FIELDS = {
    place: pairs("summary:Summary|description:Description|locationContext:Location context|visualAppearance:Visual appearance|sounds:Sounds|smells:Smells|environmentalConditions:Environmental conditions|mood:General mood|atmosphere:Atmosphere|terrain:Terrain|climate:Climate|weatherPatterns:Weather patterns|naturalFeatures:Natural features|landmarks:Landmarks|waterSources:Water sources|naturalResources:Natural resources|architecture:Architecture|importantStructures:Important structures|routes:Routes and access|origin:Origin or founding|previousUses:Previous uses|historicalEvents:Historical events|formerNames:Former names|importantChanges:Important changes|historicalSignificance:Historical significance|currentState:Current state|narrativeSignificance:Narrative significance|importantStoryEvents:Important story events|storyPurpose:Purpose within the story|plotDetails:Plot details"),
    entry: pairs("summary:Summary|description:Description|detailedLore:Detailed lore|origins:Origins|importantHistory:Important history|founders:Founders|foundingDate:Founding date|historicalContext:Historical context|importantChanges:Important changes|coreCharacteristics:Core characteristics|rulesOrLimitations:Rules or limitations|exceptions:Exceptions|behaviorOrPractices:Behavior or practices")
  };
  const PRIVATE = {
    place: pairs("hiddenAreas:Hidden areas|secretPassages:Secret passages|unusualProperties:Unusual properties|localRules:Local rules|restrictions:Restrictions|phenomena:Unexplained phenomena|secretNotes:Unpublished details|authorNotes:Author notes"),
    entry: pairs("creatorNotes:Creator Notes|researchNotes:Research reminders")
  };
  const text = (value) => Array.isArray(value) ? value.join(", ") : value === null || value === undefined || typeof value === "object" ? "" : String(value);

  function rows(kind, records, includePrivate, imageOf) {
    const fields = includePrivate ? FIELDS[kind].concat(PRIVATE[kind]) : FIELDS[kind];
    const extraKeys = kind === "entry"
      ? [...new Set(records.flatMap((record) => Object.keys(record.categoryFields || {})))].filter((key) => includePrivate || !/secret|private|note/i.test(key))
      : [];
    const words = (key) => key.replace(/([A-Z])/g, " $1").replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase()).trim();
    return records.map((record) => {
      const image = imageOf(record) || "";
      return [
        ["Name", text(record.name || record.title)],
        [kind === "place" ? "Type" : "Category", text(record.customCategory || record.category || record.kind || record.type)],
        ["Tags", text(record.tags)],
        ...fields.map(([key, label]) => [label, text(record[key] || (key === "detailedLore" ? record.lore : ""))]),
        ...extraKeys.map((key) => [words(key), text((record.categoryFields || {})[key])]),
        ["Image link", /^data:/i.test(image) ? "Embedded image (not included)" : image]
      ];
    });
  }

  function csv(data) {
    const cell = (value) => '"' + (/^[=+\-@\t\r]/.test(value) ? "'" + value : value).replace(/"/g, '""') + '"';
    const lines = [data[0].map(([label]) => label), ...data.map((row) => row.map(([, value]) => value))];
    return "\ufeff" + lines.map((line) => line.map(cell).join(",")).join("\r\n");
  }

  const filled = (row) => row.slice(1).filter(([, value]) => value.trim());

  function markdown(data) {
    const safe = (value) => value.replace(/[\\`*_\[\]<>#]/g, "\\$&").replace(/\r?\n/g, "  \n");
    return data.map((row) => "# " + safe(row[0][1] || "Unnamed") + "\n\n" +
      filled(row).map(([label, value]) => "## " + label + "\n\n" + safe(value) + "\n").join("\n")).join("\n");
  }

  function html(data) {
    const safe = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return "<main>" + data.map((row, index) => "<h1" + (index ? ' data-page-break="1"' : "") + ">" + safe(row[0][1] || "Unnamed") + "</h1>" +
      filled(row).map(([label, value]) => "<h2>" + label.replace(/[<&]/g, "") + "</h2>" +
        value.split(/\r?\n/).filter((line) => line.trim()).map((line) => "<p>" + safe(line) + "</p>").join("")).join("")).join("") + "</main>";
  }

  function save(blob, name) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function open(kind, records, imageOf) {
    const dialog = document.createElement("dialog");
    dialog.className = "worldbuilding-dialog";
    const count = records.length + " " + (records.length === 1 ? kind : kind === "place" ? "places" : "entries");
    dialog.innerHTML = '<form method="dialog"><div class="worldbuilding-dialog-heading"><p class="story-library-eyebrow">Export</p><h2>Export ' + count + '</h2></div>' +
      '<label>Format<select name="format"><option value="csv">Spreadsheet (.csv)</option><option value="docx">Word (.docx)</option><option value="md">Markdown (.md)</option></select></label>' +
      '<label class="world-export-private"><input type="checkbox" name="private"> Include private notes</label>' +
      '<p role="alert" hidden></p><div class="world-export-actions"><button class="button button-quiet" value="cancel">Cancel</button><button class="button button-primary" type="button" data-export>Export</button></div></form>';
    document.body.appendChild(dialog);
    dialog.addEventListener("close", () => dialog.remove());
    dialog.querySelector("[data-export]").addEventListener("click", async () => {
      const form = dialog.querySelector("form");
      const format = form.elements.format.value;
      try {
        const data = rows(kind, records, form.elements.private.checked, imageOf);
        const base = (records.length === 1 ? data[0][0][1] : kind === "place" ? "places" : "world-entries").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80) || kind;
        const blob = format === "docx" ? await window.FictionTaleStoryExport.docx(html(data))
          : new Blob([format === "csv" ? csv(data) : markdown(data)], { type: format === "csv" ? "text/csv;charset=utf-8" : "text/markdown;charset=utf-8" });
        save(blob, base + "." + format);
        dialog.close();
      } catch (error) {
        const alert = dialog.querySelector('[role="alert"]');
        alert.textContent = "The export could not be created.";
        alert.hidden = false;
      }
    });
    dialog.showModal();
  }

  window.FictionTaleWorldExport = { open };
})();
