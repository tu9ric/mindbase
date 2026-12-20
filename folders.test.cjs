const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadFolders } = require("./src/folders.cjs");

test("Восстановление библиотеки после потери настроек или диска", (t) => {
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "mindbase-"));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const file = path.join(dir, "folders.json");
  const books = path.join(dir, "books");
  fs.mkdirSync(books);
  assert.deepEqual(loadFolders(file, dir), [dir]);
  fs.writeFileSync(file, "[");
  assert.deepEqual(loadFolders(file, dir), [dir]);
  fs.writeFileSync(file, JSON.stringify([null, file, books, books, "missing"]));
  assert.deepEqual(loadFolders(file, dir), [books, dir]);
});
