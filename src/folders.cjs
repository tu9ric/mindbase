const fs = require("node:fs");
const path = require("node:path");

function loadFolders(settings, fallback) {
  const valid = new Set();
  try {
    const saved = JSON.parse(fs.readFileSync(settings, "utf8"));
    if (Array.isArray(saved)) {
      for (const dir of saved) {
        if (typeof dir !== "string" || !path.isAbsolute(dir)) continue;
        try {
          if (fs.statSync(dir).isDirectory()) valid.add(dir);
        } catch {
          // A removable drive or network folder may be offline.
        }
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("Не удалось прочитать список папок", error.message);
  }
  valid.add(fallback);
  return [...valid];
}

module.exports = { loadFolders };
