// One-time backfill: create per-date conversations for chat days that are currently
// buried inside large "catch-all" conversations, and for check-in/diary data
// that predates the own-conversation feature (added 2026-06-08).
// Safe to re-run — skips any date that already has a titled conversation.
// Usage: node backfill-conversations.mjs

import {
  readFileSync, writeFileSync, existsSync, readdirSync, statSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  createConversation, appendMessage, setTitle, listConversations,
  loadConversation,
} from "./conversations.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROFILES_DIR = join(__dirname, "..", "profiles");

function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return fallback; }
}

// Overwrite created/updated/message timestamps to match the real date.
function backdate(profileDir, convId, isoTs) {
  const p = join(profileDir, "conversations", convId + ".json");
  if (!existsSync(p)) return;
  const data = JSON.parse(readFileSync(p, "utf8"));
  data.created = isoTs;
  data.updated = isoTs;
  for (const m of data.messages) m.ts = isoTs;
  writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
}

// Write a fully-formed conversation file directly (used for date-split copies
// so we can preserve the original message timestamps instead of overwriting them).
function writeConvFull(profileDir, conv) {
  const dir = join(profileDir, "conversations");
  writeFileSync(join(dir, conv.id + ".json"), JSON.stringify(conv, null, 2), "utf8");
}

let total = 0;

for (const id of readdirSync(PROFILES_DIR)) {
  const dir = join(PROFILES_DIR, id);
  try { if (!statSync(dir).isDirectory()) continue; } catch { continue; }
  if (!existsSync(join(dir, "profile.json"))) continue;

  // Build a set of titles that already exist (to avoid duplicates).
  const existingTitles = new Set(listConversations(dir).map((c) => c.title));

  // ── 1. Split existing "big" conversations by calendar date ─────────────
  // Any conversation with messages spanning more than 1 day gets split into
  // per-day "คุยกับอิงอิง YYYY-MM-DD" copies (original is left intact).
  const allConvs = listConversations(dir);
  for (const meta of allConvs) {
    const conv = loadConversation(dir, meta.id);
    if (!conv || !conv.messages || conv.messages.length === 0) continue;

    // Group messages by date (from their ts field).
    const byDate = new Map(); // date → messages[]
    for (const m of conv.messages) {
      const date = (m.ts || "").slice(0, 10);
      if (!date || date === "0000") continue;
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date).push(m);
    }

    if (byDate.size <= 1) continue; // single-day conversation — nothing to split

    for (const [date, msgs] of [...byDate].sort(([a], [b]) => a.localeCompare(b))) {
      const title = `คุยกับอิงอิง ${date}`;
      if (existingTitles.has(title)) {
        console.log(`[backfill] ${id}: skip "${title}" (exists)`);
        continue;
      }
      // Use check-in title instead if a structured check-in entry exists for this date.
      // (We'll check that in section 2 below; here we always use คุยกับอิงอิง.)

      const firstTs = msgs[0].ts || (date + "T00:00:00.000Z");
      const lastTs  = msgs[msgs.length - 1].ts || firstTs;
      const newConv = {
        id: `conv_${Date.parse(firstTs)}_${Math.random().toString(36).slice(2, 8)}`,
        title,
        created: firstTs,
        updated: lastTs,
        sessionId: null, // read-only history — no resumable Claude session
        messages: msgs,
      };
      writeConvFull(dir, newConv);
      existingTitles.add(title); // prevent duplicates within this loop
      total++;
      console.log(`[backfill] ${id}: created "${title}" (${msgs.length} messages from ${conv.title || conv.id})`);
    }
  }

  // ── 2. Backfill structured check-ins (checkins.json) ──────────────────
  const checkins = readJson(join(dir, "checkins.json"), []);

  // One conversation per date. Prefer the structured entry (mood != null).
  const byDate = new Map();
  for (const c of checkins) {
    if (!c.date) continue;
    const existing = byDate.get(c.date);
    if (!existing || (c.mood != null && existing.mood == null)) {
      byDate.set(c.date, c);
    }
  }

  for (const [date, ci] of [...byDate].sort(([a], [b]) => a.localeCompare(b))) {
    const title = `เช็คอิน ${date}`;
    if (existingTitles.has(title)) {
      console.log(`[backfill] ${id}: skip "${title}" (exists)`);
      continue;
    }

    const parts = [];
    if (ci.mood) parts.push(`วันนี้รู้สึก: ${ci.mood}`);
    if (ci.tags && ci.tags.length) {
      const label = ci.dir === "good" ? "สิ่งที่ช่วยให้ดีขึ้น" : "สิ่งที่ทำให้หนัก";
      parts.push(`${label}: ${ci.tags.join(", ")}`);
    }
    if (ci.note) parts.push(`เล่าเพิ่ม: ${ci.note}`);
    const summary = "[เช็คอินวันนี้] " + (parts.join(" · ") || "แวะมาเช็คอิน");

    const conv = createConversation(dir);
    appendMessage(dir, conv.id, "her", summary);
    appendMessage(dir, conv.id, "jai", "(บันทึกย้อนหลัง 🌿 อิงอิงรับทราบแล้ว)");
    setTitle(dir, conv.id, title);
    backdate(dir, conv.id, ci.ts || (date + "T00:00:00.000Z"));
    existingTitles.add(title);
    total++;
    console.log(`[backfill] ${id}: created "${title}"`);
  }

  // ── 3. Backfill diary entries (diary.json) ─────────────────────────────
  const diary = readJson(join(dir, "diary.json"), []);

  const diaryByDate = new Map();
  for (const e of diary) {
    if (!e.date) continue;
    if (!diaryByDate.has(e.date)) diaryByDate.set(e.date, []);
    diaryByDate.get(e.date).push(e);
  }

  for (const [date, entries] of [...diaryByDate].sort(([a], [b]) => a.localeCompare(b))) {
    const title = `บันทึก ${date}`;
    if (existingTitles.has(title)) {
      console.log(`[backfill] ${id}: skip "${title}" (exists)`);
      continue;
    }

    const conv = createConversation(dir);
    let latestTs = date + "T00:00:00.000Z";
    for (const e of entries) {
      const parts = [`[${e.dir === "good" ? "เรื่องดี" : "เรื่องหนัก"}] เกิดอะไรขึ้น: ${e.event}`];
      if (e.cause) parts.push(`เธอคิดว่าเพราะ: ${e.cause}`);
      appendMessage(dir, conv.id, "her", "[บันทึกวันนี้] " + parts.join(" · "));
      appendMessage(dir, conv.id, "jai", "(บันทึกย้อนหลัง 🌿 อิงอิงรับทราบแล้ว)");
      if (e.ts && e.ts > latestTs) latestTs = e.ts;
    }
    setTitle(dir, conv.id, title);
    backdate(dir, conv.id, latestTs);
    existingTitles.add(title);
    total++;
    console.log(`[backfill] ${id}: created "${title}"`);
  }
}

console.log(`\n[backfill] done — created ${total} conversation(s)`);
