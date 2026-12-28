const test = require("node:test");
const assert = require("node:assert");
const { records, activity, search, backupDue } = require("../js/extras.js");

const list = records({
  stories: [{ id: "s", title: "Harbor", createdAt: "2026-01-01", updatedAt: "2026-12-01",
    chapters: [{ chapterId: "c1", title: "Shore", body: "a silver bell", updatedAt: "2026-03-01" }] }],
  characters: [{ id: "a", name: "Mara", createdAt: "2026-02-01", updatedAt: "2026-02-01" },
    { id: "b", name: "Gone", archivedAt: "2026-02-02" }]
});

test("activity is newest first and ignores merely opening a story", () => {
  assert.deepStrictEqual(activity(list).map((r) => r.name), ["Shore", "Mara", "Harbor"]);
});
test("search covers names and chapter text, skips archived", () => {
  assert.strictEqual(search(list, "bell")[0].route, "#project-stories/s/writing/c1");
  assert.strictEqual(search(list, "mara")[0].type, "Character");
  assert.deepStrictEqual(search(list, "gone"), []);
  assert.deepStrictEqual(search(list, "a"), []);
});
test("backup is due after 7 days, and restores do not count", () => {
  const now = Date.parse("2026-12-27");
  const at = (timestamp, type, scope) => [{ timestamp, type, scope, status: "downloaded" }];
  assert.strictEqual(backupDue([], now, "P"), true);
  assert.strictEqual(backupDue(at("2026-12-25", "full-backup"), now, "P"), false);
  assert.strictEqual(backupDue(at("2026-12-25", "project-export", "P"), now, "P"), false);
  assert.strictEqual(backupDue(at("2026-12-25", "project-export", "Other"), now, "P"), true);
  assert.strictEqual(backupDue(at("2026-12-01", "full-backup"), now, "P"), true);
  assert.strictEqual(backupDue(at("2026-12-25", "backup-restore"), now, "P"), true);
});
