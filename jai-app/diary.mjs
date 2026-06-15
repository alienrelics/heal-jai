// ฮีลใจ — daily diary ("event + why" log the doctor recommended for the user).
// When something good or bad happens, she notes WHAT happened and WHY she thinks
// it happened. Event-driven (several entries a day are fine) and distinct from the
// once-a-day mood check-in (which is a single "how I feel right now" snapshot).
// Pure fs + arithmetic, unit-testable.
//
// State per profile:
//   profiles/<id>/diary.json   [ { date, dir:"good"|"bad", event, cause, ts } ]

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const read = (p) => readFileSync(p, "utf8");
function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  try { return JSON.parse(read(path)); } catch { return fallback; }
}

export function loadDiary(profileDir) {
  return readJson(join(profileDir, "diary.json"), []);
}

// Append one entry. `entry` = { date, dir:"good"|"bad", event, cause, ts }.
export function logDiaryEntry(profileDir, entry) {
  const list = loadDiary(profileDir);
  list.push(entry);
  if (list.length > 400) list.splice(0, list.length - 400); // keep it bounded
  writeFileSync(join(profileDir, "diary.json"), JSON.stringify(list, null, 2), "utf8");
  return list;
}

// Last `n` entries, newest last (as stored). For the system-prompt awareness block.
export function recentDiary(profileDir, n = 7) {
  return loadDiary(profileDir).slice(-n);
}
