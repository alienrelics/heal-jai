// ฮีลใจ (Jai) — conversation storage layer.
// One JSON file per conversation under profiles/<id>/conversations/.
// Pure fs, no SDK dependency, so it is unit-testable in isolation.
//
// A conversation = {
//   id, title, created, updated, sessionId (Claude resume target), messages[]
// }  where messages = [{ role:"her"|"jai", text, ts }]

import {
  readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync,
  unlinkSync, statSync,
} from "node:fs";
import { join } from "node:path";

export const CONV_DIRNAME = "conversations";
const TITLE_MAX = 40;

const nowIso = () => new Date().toISOString();
const read = (p) => readFileSync(p, "utf8");

function convDir(profileDir) {
  return join(profileDir, CONV_DIRNAME);
}
function ensureDir(profileDir) {
  const d = convDir(profileDir);
  if (!existsSync(d)) mkdirSync(d, { recursive: true });
  return d;
}
function convPath(profileDir, id) {
  return join(convDir(profileDir), id + ".json");
}
function newId() {
  return `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
function save(profileDir, conv) {
  ensureDir(profileDir);
  writeFileSync(convPath(profileDir, conv.id), JSON.stringify(conv, null, 2), "utf8");
  return conv;
}

// ── Title helpers ────────────────────────────────────────────────────
export function titleFromSnippet(text) {
  const t = (text || "").trim();
  if (!t) return "บทสนทนาใหม่";
  return t.length > TITLE_MAX ? t.slice(0, TITLE_MAX).trim() : t;
}

// ── CRUD ─────────────────────────────────────────────────────────────
export function createConversation(profileDir) {
  const ts = nowIso();
  return save(profileDir, {
    id: newId(),
    title: "",
    created: ts,
    updated: ts,
    sessionId: null,
    messages: [],
  });
}

export function loadConversation(profileDir, id) {
  const p = convPath(profileDir, id);
  if (!id || !existsSync(p)) return null;
  try { return JSON.parse(read(p)); } catch { return null; }
}

export function appendMessage(profileDir, id, role, text) {
  const conv = loadConversation(profileDir, id);
  if (!conv) return null;
  conv.messages.push({ role, text, ts: nowIso() });
  conv.updated = nowIso();
  return save(profileDir, conv);
}

export function setSession(profileDir, id, sessionId) {
  const conv = loadConversation(profileDir, id);
  if (!conv) return null;
  conv.sessionId = sessionId;
  conv.updated = nowIso();
  return save(profileDir, conv);
}

export function setTitle(profileDir, id, title) {
  const conv = loadConversation(profileDir, id);
  if (!conv) return null;
  conv.title = (title || "").trim();
  return save(profileDir, conv);
}

export function deleteConversation(profileDir, id) {
  const p = convPath(profileDir, id);
  try { if (existsSync(p)) unlinkSync(p); return true; } catch { return false; }
}

// Headers only (no messages), newest-updated first. Corrupt files are skipped.
export function listConversations(profileDir) {
  const d = convDir(profileDir);
  if (!existsSync(d)) return [];
  const out = [];
  for (const f of readdirSync(d)) {
    if (!f.endsWith(".json")) continue;
    try {
      const c = JSON.parse(read(join(d, f)));
      if (!c || !c.id) continue;
      out.push({ id: c.id, title: c.title || "", created: c.created, updated: c.updated });
    } catch {
      console.error(`[jai] skipping corrupt conversation file: ${f}`);
    }
  }
  out.sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")));
  return out;
}

// ── Legacy migration ─────────────────────────────────────────────────
// Convert an old profiles/<id>/.session.json (single resumed session, no stored
// transcript) into one conversation carrying that sessionId plus a seeded note.
// No-op (returns false) if there is no legacy file, or if conversations already exist.
export function migrateLegacySession(profileDir, title, noteText) {
  const legacy = join(profileDir, ".session.json");
  if (!existsSync(legacy)) return false;
  if (listConversations(profileDir).length > 0) return false;

  let sessionId = null;
  try { sessionId = JSON.parse(read(legacy)).sessionId || null; } catch { sessionId = null; }

  const ts = nowIso();
  save(profileDir, {
    id: newId(),
    title: title || "บทสนทนาก่อนหน้า",
    created: ts,
    updated: ts,
    sessionId,
    messages: [{ role: "jai", text: noteText, ts }],
  });

  try { unlinkSync(legacy); } catch {}
  return true;
}
