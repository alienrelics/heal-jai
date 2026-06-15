// ฮีลใจ (Jai) — local multi-profile companion server.
// Drives Claude Code headless via the Agent SDK, authenticated with the Max plan.
// Isolation: settingSources omitted => SDK isolation mode => NO CLAUDE.md, NO hooks,
// NO caveman/pordee/superpowers leak. Tools OFF (pure chat).
//
// Multi-profile: shared persona + shared Thai resources are common to everyone; each
// profile (profiles/<id>/) carries its OWN private knowledge (about / safety-plan /
// staying-well) and its OWN conversations. Her private data never loads into his profile.
//
// Conversation history (Claude-browser model): each profile keeps many conversations
// under profiles/<id>/conversations/. Each conversation carries its own Claude session
// (resume target) so it can be reopened and continued. memory.md stays profile-level —
// the long-term memory of the person, distilled in the background across all conversations.

import { createServer } from "node:http";
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync, createReadStream } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { isLocalDirect, keyFrom, tokenMatches } from "./auth.mjs";
import {
  listConversations, loadConversation, createConversation, appendMessage,
  setSession, setTitle, deleteConversation, migrateLegacySession, titleFromSnippet,
} from "./conversations.mjs";
import {
  loadProgress, recordCheckin, redeem,
  loadRewards, loadRedemptions, logRedemption, markRedemptionFulfilled,
  logCheckin, loadCheckins, weeklyStats,
  getMondayOf, getSundayOf, getMonthBounds,
} from "./progress.mjs";
import { loadDiary, logDiaryEntry, recentDiary } from "./diary.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const COMPANION_DIR = join(__dirname, "..");
const PROFILES_DIR = join(COMPANION_DIR, "profiles");
const PORT = 7333;

const read = (p) => readFileSync(p, "utf8");
const section = (name, body) => `\n\n===== KNOWLEDGE FILE: ${name} =====\n${body}`;

// Note seeded into the conversation migrated from an old single-session profile.
const LEGACY_TITLE = "บทสนทนาก่อนหน้า";
const LEGACY_NOTE =
  "นี่คือบทสนทนาก่อนหน้านี้ (ก่อนมีระบบบันทึก) เนื้อหาเก่าไม่ได้ถูกเก็บไว้ แต่อิงอิงยังจำเรื่องที่เราคุยกันได้นะ คุยต่อได้เลย";

// Shared across every profile.
const PERSONA = read(join(COMPANION_DIR, "system-prompt.md"));
const SHARED_KNOWLEDGE = [
  "crisis-resources-thailand.md",
  "skills-playbook.md",
  "evidence-base.md",
];
const SHARED_BLOCK = SHARED_KNOWLEDGE.map((f) => section(f, read(join(COMPANION_DIR, f)))).join("");

const KNOWLEDGE_INTRO =
  "\n\n---\nThe following are your knowledge files (the same ones referenced above as " +
  '"read these files as your knowledge"). They are provided inline here; treat them as ' +
  "your source of truth about this person, their safety plan, the Thai crisis resources, " +
  "your skills playbook, and the evidence behind your craft.";

// Build the full system prompt for a profile (re-readable, so it refreshes after edits).
function buildSystemPrompt(dir, cfg) {
  const profBlock = (cfg.knowledge || []).map((f) => section(f, read(join(dir, f)))).join("");
  const memoryFile = join(dir, "memory.md");
  const memoryBlock = existsSync(memoryFile)
    ? `\n\n===== LEARNED MEMORY (durable notes อิงอิง has gathered about this person over time — treat as known context and keep honoring it) =====\n${read(memoryFile)}`
    : "";
  // Recent structured daily check-ins — injected so อิงอิง is aware of them in EVERY
  // conversation (new sessions included), not only inside the check-in's own thread.
  const recent = loadCheckins(dir).slice(-7);
  const checkinBlock = recent.length
    ? "\n\n===== RECENT DAILY CHECK-INS (เธอเพิ่งเช็คอินมาเร็ว ๆ นี้ — รับรู้ไว้เป็นบริบท ถ้าเหมาะค่อยอ้างถึงอย่างอบอุ่น ไม่ต้องทวนทุกข้อ) =====\n" +
      recent.map((c) =>
        `- ${c.date}: อารมณ์ ${c.mood || "-"}` +
        (c.tags && c.tags.length ? ` · ${c.dir === "good" ? "สิ่งที่ช่วยให้ดีขึ้น" : "สิ่งที่ทำให้หนัก"}: ${c.tags.join(", ")}` : "") +
        (c.note ? ` · เล่าเพิ่ม: "${c.note}"` : "")
      ).join("\n")
    : "";
  // Recent diary entries — the doctor asked her to note good/bad events + WHY they
  // happened. Injected so อิงอิง knows them in EVERY conversation (new ones included).
  const recentD = recentDiary(dir, 7);
  const diaryBlock = recentD.length
    ? "\n\n===== บันทึกประจำวันล่าสุด (DAILY DIARY — เธอจดเรื่องดี/เรื่องหนักที่เกิดขึ้น + สาเหตุที่เธอคิดว่าทำไมถึงเกิด ตามที่หมอแนะนำ — รับรู้ไว้เป็นบริบท ถ้าเหมาะค่อยอ้างถึงอย่างอบอุ่น ไม่ต้องทวนทุกข้อ) =====\n" +
      recentD.map((e) =>
        `- ${e.date}: [${e.dir === "good" ? "เรื่องดี" : "เรื่องหนัก"}] ${e.event || "-"}` +
        (e.cause ? ` · เธอคิดว่าเพราะ: "${e.cause}"` : "")
      ).join("\n")
    : "";
  return PERSONA + KNOWLEDGE_INTRO + SHARED_BLOCK + profBlock + memoryBlock + checkinBlock + diaryBlock;
}

// ── Load every profile ───────────────────────────────────────────────
function loadProfiles() {
  const map = new Map();
  for (const id of readdirSync(PROFILES_DIR)) {
    const dir = join(PROFILES_DIR, id);
    const cfgPath = join(dir, "profile.json");
    if (!statSync(dir).isDirectory() || !existsSync(cfgPath)) continue;
    const cfg = JSON.parse(read(cfgPath));
    const systemPrompt = buildSystemPrompt(dir, cfg);

    // One-time migration: fold an old single resumed session into one conversation.
    const migrated = migrateLegacySession(dir, LEGACY_TITLE, LEGACY_NOTE);

    // Per-profile access token (gitignored). Remote clients must present it.
    const tokenFile = join(dir, ".access-token");
    let token = "";
    if (existsSync(tokenFile)) { try { token = read(tokenFile).trim(); } catch {} }
    if (!token) {
      token = randomBytes(24).toString("hex");
      try { writeFileSync(tokenFile, token, "utf8"); }
      catch (e) { console.error(`[jai] could not persist token for ${id}:`, e.message); }
    }

    map.set(id, {
      dir,
      token,
      cfg,
      meta: {
        id: cfg.id || id,
        person: cfg.person || id,
        wordmark: cfg.wordmark || "ฮีลใจ",
        companion: cfg.companion || "อิงอิง",
        status: cfg.status || "อยู่ตรงนี้กับเค้านะ",
        opener: cfg.opener || "สวัสดีนะ อิงอิงอยู่ตรงนี้ ไม่ไปไหน วันนี้เป็นยังไงบ้าง",
        theme: cfg.theme || null,
      },
      systemPrompt,
      memoryFile: join(dir, "memory.md"),
      turns: 0,
      interviewSession: null, // separate transient session for onboarding interview
      interviewRecent: [],
    });
    const has = existsSync(join(dir, "memory.md"));
    const n = listConversations(dir).length;
    console.log(`[jai] profile "${id}" — prompt ${systemPrompt.length} chars, ${n} conversation(s)` + (migrated ? ` (migrated legacy session)` : ``) + (has ? `, +memory` : ``));
  }
  return map;
}
const PROFILES = loadProfiles();
console.log(`[jai] loaded ${PROFILES.size} profile(s): ${[...PROFILES.keys()].join(", ")}`);
// Token is in the URL by design; this server is reachable only locally + over the private tailnet.
for (const p of PROFILES.values()) {
  console.log(`[jai] ${p.meta.id} deep link: /app?profile=${p.meta.id}&k=${p.token}`);
}

// Email → profile id, from each profile.json "email". Lets Tailscale identity pick the profile.
const EMAIL_TO_PROFILE = new Map();
for (const p of PROFILES.values()) {
  if (p.cfg.email) EMAIL_TO_PROFILE.set(String(p.cfg.email).toLowerCase(), p.meta.id);
}
console.log(`[jai] email→profile: ${[...EMAIL_TO_PROFILE.entries()].map(([e, id]) => `${e}=${id}`).join(", ") || "(none)"}`);

// ── Core query runner ─────────────────────────────────────────────────
// Generic over the resume session id. Returns { reply, sessionId } so the caller
// decides where to persist (a conversation file, or a transient interview slot).
async function runQuery(userText, systemPrompt, resumeId, model = "opus") {
  let reply = "";
  let sessionId = resumeId || null;
  let ok = false;
  const options = {
    systemPrompt,
    model,
    allowedTools: [],
    cwd: __dirname,
    ...(resumeId ? { resume: resumeId } : {}),
    stderr: (d) => process.stderr.write(`[claude] ${d}`),
  };
  for await (const msg of query({ prompt: userText, options })) {
    if (msg.type === "system" && msg.subtype === "init" && msg.session_id) {
      sessionId = msg.session_id;
    } else if (msg.type === "assistant" && msg.message?.content) {
      for (const b of msg.message.content) if (b.type === "text") reply += b.text;
    } else if (msg.type === "result") {
      if (msg.session_id) sessionId = msg.session_id;
      ok = msg.subtype === "success";
    }
  }
  return { reply: reply.trim(), sessionId, ok };
}

// Opus first; if Opus is unavailable (usage cap reached, overload, any error) fall back
// to Sonnet so อิงอิง keeps responding. Each model tries resume, then a fresh session.
async function askWithFallback(resumeId, userText, systemPrompt) {
  for (const model of ["opus", "sonnet"]) {
    try {
      let r = await runQuery(userText, systemPrompt, resumeId, model);
      if (r.ok && r.reply) return r;
      if (resumeId) { r = await runQuery(userText, systemPrompt, null, model); if (r.ok && r.reply) return r; }
    } catch (err) {
      console.error(`[jai] ${model} failed (${err?.message})` + (model === "opus" ? " — falling back to sonnet" : ""));
      if (resumeId) { try { const r = await runQuery(userText, systemPrompt, null, model); if (r.ok && r.reply) return r; } catch (e) {} }
    }
  }
  return { reply: "ขอโทษนะ ตอนนี้อิงอิงขัดข้องชั่วคราว ลองพิมพ์อีกครั้งได้ไหม ถ้ารู้สึกไม่ไหว โทรสายด่วนสุขภาพจิต 1323 ได้เลย ฟรี ตลอด 24 ชม.", sessionId: resumeId || null, ok: false };
}

// Main companion turn against a specific conversation (Opus→Sonnet fallback built in).
async function askJai(profile, conv, userText) {
  return askWithFallback(conv.sessionId, userText, profile.systemPrompt);
}

// Warm reflection after a structured daily check-in (mood + triggers + optional note).
const CHECKIN_REFLECT =
`\n\n===== โหมดสะท้อนหลังเช็คอินรายวัน (DAILY CHECK-IN REFLECTION) =====
เค้าเพิ่งกด "เช็คอินวันนี้" แล้วส่งสรุป อารมณ์ + สิ่งที่มีผลกับวันนี้ + (บางที) ข้อความเพิ่มเติม มาให้
ตอบกลับสั้น ๆ อบอุ่น เป็นธรรมชาติ:
- รับรู้และสะท้อนอารมณ์ที่เค้าเลือก อย่างเข้าใจ ไม่ตัดสิน
- ถ้าเค้าบอกสิ่งที่ทำให้หนัก ให้เห็นอกเห็นใจ ไม่รีบแก้ ไม่สั่งสอน
- ถ้าเค้าบอกสิ่งที่ช่วยให้ดีขึ้น ชวนชื่นชม/ทำต่อเบา ๆ
- ชมที่เค้าแวะมาเช็คอินวันนี้ — แค่มาก็ดีแล้ว
- อาจชวนก้าวเล็ก ๆ หนึ่งอย่างถ้าเหมาะ ไม่บังคับ
- สั้น 2-4 ประโยค ห้ามถามซ้ำทุกข้อ ห้ามทำเป็นแบบฟอร์ม
- ถ้าอารมณ์ต่ำมากหรือมีสัญญาณเสี่ยง ทำตาม CRISIS RAILS ทันที (ห้ามพูดวิธีทำร้ายตัวเอง, พาไปหา 1323 / แฟน / 1669)`;

// Warm weekly summary from the structured check-in stats.
const WEEKLY_SYSTEM =
`เขียน "สรุปสัปดาห์" สั้น ๆ อบอุ่น ให้คนที่มีภาวะซึมเศร้า จากข้อมูลเช็คอินรายสัปดาห์
- 2-4 ประโยค ภาษาไทย น้ำเสียงอ่อนโยน ไม่ตัดสิน ไม่สอน
- ชมที่เธอแวะมาเช็คอิน (กี่วันก็มีค่า) ไม่กดดันเรื่องจำนวนวัน
- ถ้ามี "สิ่งที่ช่วยให้ดีขึ้น" บ่อย ชวนทำต่อเบา ๆ
- ถ้ามี "สิ่งที่ทำให้หนัก" บ่อย รับรู้ด้วยความเข้าใจ ไม่รีบแก้
- ห้ามพูดเรื่องสตรีค/แต้ม ห้ามใช้คำว่าล้มเหลว/พลาด
- ตอบเฉพาะข้อความสรุป`;
async function weeklyReflect(stats, days = 7) {
  const label = days >= 28 ? "เดือนนี้" : "สัปดาห์นี้";
  try {
    const prompt = `ข้อมูล${label} (ช่วง ${days} วัน):\n- แวะมาเช็คอิน ${stats.daysShownUp} วัน\n- อารมณ์ที่เลือก: ${stats.moods.join(", ") || "-"}\n- สิ่งที่ช่วยให้ดีขึ้นบ่อย: ${stats.helpers.map((h) => `${h.tag}(${h.n})`).join(", ") || "-"}\n- สิ่งที่ทำให้หนักบ่อย: ${stats.triggers.map((t) => `${t.tag}(${t.n})`).join(", ") || "-"}\n\nเขียนสรุป${label}อบอุ่นสั้น ๆ`;
    let out = "";
    for await (const msg of query({ prompt, options: { systemPrompt: WEEKLY_SYSTEM, model: DISTILL_MODEL, allowedTools: [], cwd: __dirname } })) {
      if (msg.type === "assistant" && msg.message?.content) {
        for (const b of msg.message.content) if (b.type === "text") out += b.text;
      }
    }
    return out.trim();
  } catch (e) {
    console.error("[jai] weekly reflect failed:", e.message);
    return "";
  }
}

async function askCheckin(profile, conv, summary) {
  return askWithFallback(conv.sessionId, summary, profile.systemPrompt + CHECKIN_REFLECT);
}

// Warm reflection after a diary entry (เรื่องดี/เรื่องหนัก + "ทำไมถึงเกิด").
// The doctor recommended she note good/bad events AND why they happened — so the
// reflection should gently engage the "why" without ever turning into self-blame.
const DIARY_REFLECT =
`\n\n===== โหมดสะท้อนหลังเขียนบันทึกประจำวัน (DAILY DIARY REFLECTION) =====
เค้าเพิ่งจด "เรื่องที่เกิดขึ้นวันนี้" (เรื่องดี หรือ เรื่องหนัก) พร้อมสิ่งที่เค้าคิดว่า "ทำไมถึงเกิด" — หมอแนะนำให้ทำทุกวัน
ตอบกลับสั้น ๆ อบอุ่น เป็นธรรมชาติ:
- ถ้าเป็นเรื่องดี: ช่วยให้เค้า "อยู่กับมันนานขึ้น" เล็กน้อย ชื่นชม และถ้าเหตุผลที่เค้าให้คือสิ่งที่เค้าทำเอง ช่วยชี้ให้เห็นว่ามันมาจากตัวเค้า (สร้าง agency เบา ๆ) ชวนทำซ้ำได้ถ้าเหมาะ
- ถ้าเป็นเรื่องหนัก: รับรู้และเห็นอกเห็นใจก่อนเสมอ ไม่รีบแก้ ไม่สั่งสอน; ถ้าสาเหตุที่เค้าเขียนเป็นการโทษตัวเอง/ตัดสินตัวเองแบบเหมารวม ("เพราะฉันไม่เอาไหน") ให้ค่อย ๆ ชวนมองสาเหตุที่เฉพาะเจาะจงและเป็นธรรมกับตัวเองมากขึ้น โดยไม่ปฏิเสธความรู้สึกของเค้า (ห้าม validate-then-hedge)
- ชมที่เค้าได้ลงมือจดวันนี้ — การสังเกตเหตุและผลคือทักษะที่หมออยากให้ฝึก
- อาจถามต่อเบา ๆ ได้หนึ่งคำถามถ้าจะช่วยให้เค้าเข้าใจ "ทำไม" ชัดขึ้น แต่ไม่บังคับ ไม่ทำเป็นแบบสอบถาม
- สั้น 2-4 ประโยค ห้ามทวนสิ่งที่เค้าเขียนแบบคำต่อคำ ห้ามทำเป็นแบบฟอร์ม
- ถ้ามีสัญญาณเสี่ยง/อารมณ์ดิ่งมาก ทำตาม CRISIS RAILS ทันที (ห้ามพูดวิธีทำร้ายตัวเอง, พาไปหา 1323 / แฟน / 1669)`;

async function askDiary(profile, conv, summary) {
  return askWithFallback(conv.sessionId, summary, profile.systemPrompt + DIARY_REFLECT);
}

// ── Auto-title (background, after first exchange) ─────────────────────
const TITLE_MODEL = "sonnet";
const TITLE_SYSTEM =
`ตั้ง "ชื่อหัวข้อบทสนทนา" สั้น ๆ เป็นภาษาไทย จากข้อความแรกของผู้ใช้กับเพื่อน AI ชื่อ อิงอิง
กฎ:
- สั้นมาก ไม่เกิน ~6 คำ จับใจความ/อารมณ์หลัก
- ไม่ต้องมีเครื่องหมายคำพูด ไม่มีจุด ไม่มี emoji ไม่ต้องขึ้นต้นว่า "บทสนทนาเรื่อง"
- อบอุ่น เป็นกลาง ไม่ตัดสิน
- ตอบกลับมาเฉพาะ "ชื่อหัวข้อ" บรรทัดเดียวเท่านั้น`;

async function generateTitle(profile, convId, firstUser, firstReply) {
  let title = "";
  try {
    const prompt = `ข้อความแรกของผู้ใช้:\n${firstUser}\n\nอิงอิงตอบ:\n${firstReply}\n\nตั้งชื่อหัวข้อสั้น ๆ`;
    let out = "";
    for await (const msg of query({ prompt, options: { systemPrompt: TITLE_SYSTEM, model: TITLE_MODEL, allowedTools: [], cwd: __dirname } })) {
      if (msg.type === "assistant" && msg.message?.content) {
        for (const b of msg.message.content) if (b.type === "text") out += b.text;
      }
    }
    title = out.trim().split("\n")[0].replace(/^["'「」]+|["'「」]+$/g, "").trim();
    if (title.length > 40) title = title.slice(0, 40).trim();
  } catch (e) {
    console.error(`[jai] title generation failed for ${profile.meta.id}/${convId}:`, e.message);
  }
  if (!title) title = titleFromSnippet(firstUser);
  setTitle(profile.dir, convId, title);
  console.log(`[jai] titled ${profile.meta.id}/${convId}: ${title}`);
}

// ── Learned-memory distiller (background) ─────────────────────────────
const DISTILL_MODEL = "sonnet";
const DISTILL_SYSTEM =
`คุณคือผู้ดูแล "ไฟล์ความทรงจำ" (memory.md) ของเพื่อน AI ชื่อ อิงอิง ที่ดูแลคน ๆ หนึ่งซึ่งมีภาวะซึมเศร้า
หน้าที่: รับ CURRENT MEMORY + RECENT CONVERSATION แล้วคืน "เนื้อหาไฟล์ memory.md ฉบับอัปเดตเต็ม ๆ" เป็นภาษาไทย bullet สั้น ๆ ใต้หัวข้อคงที่

หัวข้อ (คงไว้ทุกครั้ง ตามลำดับนี้):
## สิ่งที่ช่วยให้เธอ/เขาดีขึ้น
## สิ่งที่ควรเลี่ยง / ไม่ชอบให้พูด
## ทริกเกอร์ / ช่วงที่หนัก
## รูปแบบอารมณ์ & สิ่งที่เคยได้ผลตอนหนัก
## คนสำคัญ & เหตุการณ์ในชีวิต
## ความชอบ / ความสนใจ / อื่น ๆ

กฎเหล็ก:
- บันทึกเฉพาะข้อเท็จจริงที่ "คงทนและเป็นประโยชน์ระยะยาว" เท่านั้น ตัดเรื่องผ่าน ๆ ทิ้ง
- ห้ามบันทึกคำตัดสินตัวเองเชิงลบของเธอ/เขา เป็น "ข้อเท็จจริง" เด็ดขาด — เช่นห้ามเขียน "เธอไร้ค่า"
  ให้บันทึกเป็นความรู้สึก/ทริกเกอร์แทน เช่น "รู้สึกไร้ค่าเวลาถูกเปรียบเทียบเรื่องงาน (= ทริกเกอร์ ไม่ใช่ความจริง)"
- ห้ามบันทึกรายละเอียดวิธีการทำร้ายตัวเอง/ฆ่าตัวตายทุกกรณี
- รวมข้อมูลซ้ำ ตัดของเก่าที่ถูกแทนที่ คงไฟล์ให้กระชับ (รวมไม่เกิน ~40 bullet)
- ถ้ายังไม่มีข้อมูลในหัวข้อไหน ใส่ "- (ยังไม่มีข้อมูล)"
- ตอบกลับมาเฉพาะ "เนื้อหาไฟล์" เท่านั้น ห้ามมีคำอธิบายอื่น`;

// Format the tail of a conversation's transcript for the distiller.
function recentFrom(profile, conv, n = 16) {
  return conv.messages.slice(-n)
    .map((m) => `${m.role === "her" ? profile.meta.person : "อิงอิง"}: ${m.text}`)
    .join("\n");
}

async function distill(profile, convId) {
  try {
    const conv = loadConversation(profile.dir, convId);
    if (!conv) return;
    const convo = recentFrom(profile, conv);
    if (!convo.trim()) return;
    const current = existsSync(profile.memoryFile) ? read(profile.memoryFile) : "(ยังไม่มีบันทึก)";
    const prompt = `CURRENT MEMORY:\n${current}\n\nRECENT CONVERSATION:\n${convo}\n\nคืนค่าไฟล์ memory.md ฉบับอัปเดตเต็ม ๆ`;
    let out = "";
    for await (const msg of query({ prompt, options: { systemPrompt: DISTILL_SYSTEM, model: DISTILL_MODEL, allowedTools: [], cwd: __dirname } })) {
      if (msg.type === "assistant" && msg.message?.content) {
        for (const b of msg.message.content) if (b.type === "text") out += b.text;
      }
    }
    out = out.trim();
    if (out) {
      writeFileSync(profile.memoryFile, out, "utf8");
      profile.systemPrompt = buildSystemPrompt(profile.dir, profile.cfg); // refresh in-memory
      console.log(`[jai] learned-memory updated for ${profile.meta.id} (${out.length} chars)`);
    }
  } catch (e) {
    console.error(`[jai] distill failed for ${profile.meta.id}:`, e.message);
  }
}

// ── Onboarding interview (transient; writes about.md, not archived) ───
const INTERVIEW_OVERLAY =
`\n\n===== โหมดทำความรู้จัก (ONBOARDING / INTERVIEW MODE) =====
ตอนนี้เค้าเลือก "เล่าให้อิงอิงรู้จัก" — โหมดทำความรู้จักแบบอบอุ่น เป้าหมายคือให้อิงอิงรู้จักเค้ามากขึ้นเพื่อดูแลได้ดีขึ้น
วิธีคุยในโหมดนี้:
- ถามทีละคำถาม สั้น ๆ อบอุ่น สะท้อนสิ่งที่เค้าเล่านิดนึงก่อนถามต่อ อย่าถามรัว ๆ เหมือนแบบสอบถาม
- ค่อย ๆ ครอบคลุมหัวข้อพวกนี้ (ลำดับไหนก็ได้ และบอกเค้าเสมอว่าข้ามข้อไหนก็ได้):
  1) อยากให้เรียกว่าอะไร / สรรพนามที่สบายใจ
  2) อะไรที่ช่วยให้รู้สึกดีขึ้นเวลาหนัก
  3) อะไรที่ไม่ชอบให้คนพูด หรือทำให้แย่ลง
  4) ตัวกระตุ้น หรือช่วงเวลาที่มักหนักเป็นพิเศษ
  5) สิ่งที่ชอบ / ทำแล้วสบายใจ / งานอดิเรก
  6) เรื่องราวของเค้า เท่าที่อยากเล่า
- เรื่องความปลอดภัย ถามอย่างนุ่มนวล ทีละอย่าง และย้ำว่าข้ามได้:
  "เผื่อวันที่หนักจริง ๆ มีใครที่เค้าไว้ใจที่สุดและทักได้ไหม เบอร์เขาคือ?"
  "อยากมี 'คำลับ' สั้น ๆ ส่งให้คนนั้นแล้วเขารู้ว่าตอนนี้ไม่ไหวไหม"
  "ตอนนี้มีหมอหรือนักจิตที่ดูแลอยู่ไหม ติดต่อยังไง"
  ถ้าไม่อยากบอกตอนนี้ ไม่เป็นไรเลย ค่อยเติมทีหลังได้
- ถ้าระหว่างเล่าเค้าแสดงสัญญาณว่ากำลังแย่/อันตราย ให้ "หยุดโหมดทำความรู้จักทันที" แล้วทำตาม CRISIS RAILS ก่อนเป็นอันดับแรก
- คุมจังหวะให้สั้น อบอุ่น ตามจังหวะเค้า เมื่อเค้าบอกว่าพอแล้ว ขอบคุณเค้าอย่างจริงใจ
- ถ้าข้อมูลบางอย่างมีอยู่แล้วในโปรไฟล์ด้านบน ไม่ต้องถามซ้ำ ถามเฉพาะที่ยังว่างหรือที่อยากยืนยัน`;

async function startInterview(profile) {
  profile.interviewSession = null;
  profile.interviewRecent = [];
  const kickoff = "[ระบบ: เริ่มโหมดทำความรู้จัก ทักทายเค้าสั้น ๆ อบอุ่น บอกว่าจะค่อย ๆ ถามเพื่อรู้จักมากขึ้น เล่าได้ตามสบาย ข้ามได้ทุกข้อ แล้วถามคำถามแรกแค่หนึ่งข้อ]";
  const { reply, sessionId } = await askWithFallback(null, kickoff, profile.systemPrompt + INTERVIEW_OVERLAY);
  profile.interviewSession = sessionId;
  return reply;
}
async function askInterview(profile, userText) {
  const { reply, sessionId } = await askWithFallback(profile.interviewSession, userText, profile.systemPrompt + INTERVIEW_OVERLAY);
  profile.interviewSession = sessionId;
  profile.interviewRecent.push(`${profile.meta.person}: ${userText}`, `อิงอิง: ${reply}`);
  if (profile.interviewRecent.length > 40) profile.interviewRecent = profile.interviewRecent.slice(-40);
  return reply;
}

const PROFILE_DISTILL_SYSTEM =
`คุณคือผู้ดูแลไฟล์โปรไฟล์ about.md ของคน ๆ หนึ่ง สำหรับเพื่อน AI ชื่อ อิงอิง (ดูแลภาวะซึมเศร้า)
รับ: CURRENT about.md + บทสนทนาที่เค้าเพิ่งเล่าเกี่ยวกับตัวเอง (INTERVIEW)
คืน: ไฟล์ about.md ฉบับอัปเดต "เต็มทั้งไฟล์" เป็น markdown
กฎ:
- คงหัวข้อ (heading) และโครงสร้างเดิมทุกบรรทัด ห้ามลบหัวข้อ
- เติมช่องที่ยังว่าง (ที่เป็น ___ หรือ _______________) ด้วยสิ่งที่เค้าเล่า ใช้คำของเค้าเองเมื่อทำได้
- ห้ามแต่งเติมข้อมูลที่เค้าไม่ได้พูด — ถ้าไม่มีข้อมูล คงช่องว่างเดิมไว้
- ห้ามลบข้อเท็จจริงเดิม ถ้าของใหม่ขัดกับของเก่า ให้ใส่ของใหม่พร้อมวงเล็บกำกับสั้น ๆ
- ข้อมูลเดิมที่ติดป้าย "(จาก KB — ยืนยันกับเธอ)" ถ้าเค้ายืนยันหรือแก้ในบทสนทนา ให้เปลี่ยนป้ายเป็น "(เธอยืนยันเองในแอป {DATE})"
- เบอร์ / คำลับ / หมอ ที่เค้าให้มา ให้เติมลงช่อง safety net แล้วต่อท้าย "(จากการเล่าในแอป {DATE} — you ตรวจสอบอีกครั้ง)"
- ห้ามบันทึกคำตัดสินตัวเองเชิงลบเป็นข้อเท็จจริง (ให้บันทึกเป็นความรู้สึก/ทริกเกอร์) และห้ามบันทึกวิธีทำร้ายตัวเอง
- ตอบกลับเฉพาะเนื้อหาไฟล์ ไม่มีคำอธิบายอื่น ไม่มี code fence`;

async function saveInterview(profile) {
  const convo = profile.interviewRecent.join("\n");
  if (!convo.trim()) { profile.interviewSession = null; return false; }
  const aboutPath = join(profile.dir, "about.md");
  const current = read(aboutPath);
  const today = new Date().toISOString().slice(0, 10);
  const sys = PROFILE_DISTILL_SYSTEM.split("{DATE}").join(today);
  const prompt = `CURRENT about.md:\n${current}\n\nINTERVIEW (เค้าเล่าเกี่ยวกับตัวเอง):\n${convo}\n\nคืนไฟล์ about.md ฉบับอัปเดตเต็มทั้งไฟล์`;
  let out = "";
  for await (const msg of query({ prompt, options: { systemPrompt: sys, model: DISTILL_MODEL, allowedTools: [], cwd: __dirname } })) {
    if (msg.type === "assistant" && msg.message?.content) {
      for (const b of msg.message.content) if (b.type === "text") out += b.text;
    }
  }
  out = out.trim().replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (out && out.includes("#")) {
    writeFileSync(aboutPath, out, "utf8");
    profile.systemPrompt = buildSystemPrompt(profile.dir, profile.cfg);
    console.log(`[jai] about.md updated from interview for ${profile.meta.id} (${out.length} chars)`);
  }
  profile.interviewSession = null;
  profile.interviewRecent = [];
  return true;
}

// ── Document intake (she uploads ใบส่งตัว / diagnosis / patient history) ──
const DOC_EXTRACT_PROMPT =
`นี่คือเอกสารทางการแพทย์ของผู้ใช้ (อาจเป็นใบส่งตัว / ผลวินิจฉัย / ประวัติคนไข้) ช่วยอ่านแล้วสรุป "ข้อเท็จจริงสำคัญ" เป็นภาษาไทย bullet สั้น ๆ:
- การวินิจฉัย / โรค
- ยา + ขนาด
- ประวัติ / อาการสำคัญ
- ชื่อแพทย์ / โรงพยาบาล / คลินิก
- นัดหมาย / แผนการรักษา
- อื่น ๆ ที่ระบุชัดเจน
เฉพาะที่อ่านได้จริงจากเอกสารเท่านั้น ห้ามเดา ถ้าอ่านไม่ออกให้ข้าม ตอบเฉพาะสรุปข้อเท็จจริง ไม่มีคำอธิบายอื่น`;

// Vision read of one or more images, with Opus→Sonnet fallback. Returns extracted text.
async function readDocument(images) {
  for (const model of ["opus", "sonnet"]) {
    try {
      async function* gen() {
        yield {
          type: "user",
          message: {
            role: "user",
            content: [
              { type: "text", text: DOC_EXTRACT_PROMPT },
              ...images.map((im) => ({ type: "image", source: { type: "base64", media_type: im.media_type, data: im.data } })),
            ],
          },
          parent_tool_use_id: null,
          session_id: "",
        };
      }
      let reply = "", ok = false;
      for await (const m of query({ prompt: gen(), options: { model, allowedTools: [], cwd: __dirname, stderr: (d) => process.stderr.write(`[claude] ${d}`) } })) {
        if (m.type === "assistant" && m.message?.content) { for (const b of m.message.content) if (b.type === "text") reply += b.text; }
        else if (m.type === "result") ok = m.subtype === "success";
      }
      if (ok && reply.trim()) return reply.trim();
    } catch (e) {
      console.error(`[jai] doc read ${model} failed:`, e.message);
    }
  }
  return "";
}

// Fold the extracted facts into her about.md (reuses the profile distiller).
async function intakeToProfile(profile, extracted) {
  const aboutPath = join(profile.dir, "about.md");
  const current = read(aboutPath);
  const today = new Date().toISOString().slice(0, 10);
  const sys = PROFILE_DISTILL_SYSTEM.split("{DATE}").join(today);
  const prompt = `CURRENT about.md:\n${current}\n\nINTERVIEW (ข้อมูลจากเอกสารทางการแพทย์ที่เธออัปโหลด):\n${extracted}\n\nคืนไฟล์ about.md ฉบับอัปเดตเต็มทั้งไฟล์`;
  let out = "";
  for await (const msg of query({ prompt, options: { systemPrompt: sys, model: DISTILL_MODEL, allowedTools: [], cwd: __dirname } })) {
    if (msg.type === "assistant" && msg.message?.content) { for (const b of msg.message.content) if (b.type === "text") out += b.text; }
  }
  out = out.trim().replace(/^```(?:markdown)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (out && out.includes("#")) {
    writeFileSync(aboutPath, out, "utf8");
    profile.systemPrompt = buildSystemPrompt(profile.dir, profile.cfg);
    console.log(`[jai] about.md updated from uploaded document for ${profile.meta.id} (${out.length} chars)`);
  }
}

const PICKER_HTML = read(join(__dirname, "picker.html"));
const INDEX_HTML = read(join(__dirname, "index.html"));

// Static assets served to the browser. The .ico is what Edge --app uses for the
// taskbar/window icon (favicon), so it matches the desktop shortcut icon.
const FAVICON = readFileSync(join(__dirname, "heal-jai.ico")); // Buffer (binary)
const LOGO_SVG = read(join(__dirname, "logo.svg"));
const OFFLINE_HTML = read(join(__dirname, "offline.html"));
const SW_JS = read(join(__dirname, "sw.js"));

// Android app self-update: bump versionCode here whenever a new healjai.apk is published
// (copied to jai-app/healjai.apk). The installed app polls /healjai-version.json and offers
// an in-app update when this is higher than its own BuildConfig.VERSION_CODE.
const HEALJAI_VERSION = { versionCode: 7, versionName: "1.7" };

function sendJson(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => { try { resolve(JSON.parse(b || "{}")); } catch { resolve({}); } });
  });
}

// Tailscale serve injects the signed-in tailnet user's email server-side (a remote client
// cannot forge it through serve). We map that email to a profile, so each person reaches
// only their own data — no token, no picker.
function identityEmail(req) { return String(req.headers["tailscale-user-login"] || "").toLowerCase(); }
function identityProfileId(req) { const e = identityEmail(req); return e ? (EMAIL_TO_PROFILE.get(e) || null) : null; }

// Resolve the profile for a request. Local-direct (your own browser on the PC) bypasses.
// Remote requests are authorized by Tailscale email identity; if no identity header is
// present, fall back to the per-profile token (legacy deep links still work).
function authed(req, url, profileId, body) {
  const p = PROFILES.get(profileId);
  if (!p) return null;
  if (isLocalDirect(req)) return p;
  const email = identityEmail(req);
  if (email) return EMAIL_TO_PROFILE.get(email) === profileId ? p : null;
  return tokenMatches(p.token, keyFrom(req, url, body)) ? p : null;
}
// A safe local calendar date "YYYY-MM-DD" from the client; fall back to server's today.
function sanitizeDate(s) {
  return (typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s)) ? s : new Date().toISOString().slice(0, 10);
}
// Only the fields the client UI needs (no internal bookkeeping).
function publicProgress(p) {
  return { points: p.points, streak: p.streak, longestStreak: p.longestStreak, totalCheckins: p.totalCheckins, lastCheckinDate: p.lastCheckinDate };
}

// your local reward ledger: which rewards she redeemed, mark them done. Local-direct only.
const REWARDS_ADMIN_HTML = `<!doctype html><html lang="th"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>ฮีลใจ — รางวัลที่แลก</title>
<style>
 body{font-family:"IBM Plex Sans Thai","Sarabun",system-ui,sans-serif;background:#f1ebdf;color:#36302a;margin:0;padding:28px;}
 h1{font-family:"Noto Serif Thai",serif;font-size:22px;margin:0 0 4px;}
 .sub{color:#897f70;font-size:14px;margin:0 0 20px;}
 .who{display:flex;gap:8px;margin-bottom:18px;}
 .who button{border:1px solid #e0d8c9;background:#fbf7ef;color:#36302a;padding:7px 14px;border-radius:999px;cursor:pointer;font:inherit;}
 .who button.on{background:#5f7e66;color:#f6f8f2;border-color:#5f7e66;}
 .row{display:flex;align-items:center;gap:14px;background:#fcf9f3;border:1px solid #efe7d8;border-radius:14px;padding:14px 16px;margin-bottom:10px;box-shadow:0 1px 2px rgba(74,58,40,.05);}
 .row .m{flex:1;}
 .row .n{font-size:16px;font-weight:500;}
 .row .d{font-size:13px;color:#897f70;margin-top:2px;}
 .row.done{opacity:.55;}
 .tag{font-size:12px;padding:3px 10px;border-radius:999px;}
 .tag.pending{background:#f4e9df;color:#9a4527;border:1px solid #e6cdba;}
 .tag.done{background:#e9f0e4;color:#56745d;border:1px solid #d2dec9;}
 button.fulfill{border:none;background:#5f7e66;color:#f6f8f2;padding:9px 16px;border-radius:999px;cursor:pointer;font:inherit;font-size:14px;}
 .empty{color:#a99e8d;padding:24px 0;}
</style></head><body>
 <h1>รางวัลที่เธอแลก</h1>
 <p class="sub">เครื่องนี้เท่านั้น (ไม่เปิดให้มือถือ) · กด "ทำให้แล้ว" เมื่อมอบรางวัลเรียบร้อย</p>
 <div class="who" id="who"></div>
 <div id="list"><div class="empty">กำลังโหลด…</div></div>
<script>
 var profiles=['example'], cur='example';
 function fmt(ts){ try{ return new Date(ts).toLocaleString('th-TH'); }catch(e){ return ts; } }
 function who(){ document.getElementById('who').innerHTML = profiles.map(function(p){ return '<button class="'+(p===cur?'on':'')+'" onclick="pick(\\''+p+'\\')">'+p+'</button>'; }).join(''); }
 function pick(p){ cur=p; who(); load(); }
 async function load(){
   var list=[]; try{ list=await (await fetch('/api/redemptions?profile='+encodeURIComponent(cur))).json(); }catch(e){}
   var el=document.getElementById('list');
   if(!Array.isArray(list)||!list.length){ el.innerHTML='<div class="empty">ยังไม่มีการแลกรางวัล</div>'; return; }
   list.sort(function(a,b){ return (a.fulfilled?1:0)-(b.fulfilled?1:0) || String(b.ts).localeCompare(String(a.ts)); });
   el.innerHTML = list.map(function(r){
     return '<div class="row'+(r.fulfilled?' done':'')+'"><div class="m"><div class="n">'+r.name+'</div>'
       +'<div class="d">'+r.cost+' แต้ม · '+fmt(r.ts)+(r.code?' · รหัส <b>'+r.code+'</b>':'')+'</div></div>'
       +(r.fulfilled?'<span class="tag done">ทำให้แล้ว</span>'
                    :'<span class="tag pending">รอมอบ</span> <button class="fulfill" onclick="done(\\''+r.ts+'\\')">ทำให้แล้ว</button>')
       +'</div>';
   }).join('');
 }
 async function done(ts){ try{ await fetch('/api/redemption/fulfill',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:cur,ts:ts})}); }catch(e){} load(); }
 who(); load();
</script></body></html>`;

const UNAUTH_HTML =
  '<!doctype html><html lang="th"><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<body style="font-family:system-ui,sans-serif;background:#f1ebdf;color:#36302a;' +
  'display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px;margin:0">' +
  '<div><p style="font-size:18px">เปิดจากแอป หรือลิงก์ของคุณนะ 🌿</p>' +
  '<p style="color:#897f70;font-size:14px">ลิงก์นี้ต้องเปิดผ่านแอปที่ติดตั้งไว้ ถ้าตอนนี้ไม่ไหว โทร 1323 ได้เลย ฟรี ตลอด 24 ชม.</p></div></body></html>';

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");

  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/picker.html")) {
    if (isLocalDirect(req)) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(PICKER_HTML); return; }
    const idp = identityProfileId(req); // remote: route by Tailscale email
    if (idp) { res.writeHead(302, { Location: `/app?profile=${encodeURIComponent(idp)}` }); res.end(); return; }
    const pid = url.searchParams.get("profile"), key = url.searchParams.get("k");
    const p = PROFILES.get(pid);
    if (p && tokenMatches(p.token, key)) {
      res.writeHead(302, { Location: `/app?profile=${encodeURIComponent(pid)}&k=${encodeURIComponent(key)}` }); res.end(); return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(UNAUTH_HTML); return;
  }
  if (req.method === "GET" && (url.pathname === "/app" || url.pathname === "/index.html")) {
    if (!isLocalDirect(req)) {
      const pid = url.searchParams.get("profile");
      // No profile in the URL but we know who they are (Tailscale email) → send to their own.
      if (!pid) {
        const idp = identityProfileId(req);
        if (idp) { res.writeHead(302, { Location: `/app?profile=${encodeURIComponent(idp)}` }); res.end(); return; }
      }
      if (!authed(req, url, pid, null)) {
        res.writeHead(401, { "Content-Type": "text/html; charset=utf-8" });
        res.end(UNAUTH_HTML); return;
      }
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(INDEX_HTML); return;
  }
  if (req.method === "GET" && url.pathname === "/favicon.ico") {
    res.writeHead(200, { "Content-Type": "image/x-icon", "Cache-Control": "max-age=86400" });
    res.end(FAVICON); return;
  }
  if (req.method === "GET" && url.pathname === "/logo.svg") {
    res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "max-age=86400" });
    res.end(LOGO_SVG); return;
  }
  if (req.method === "GET" && url.pathname === "/rewards-admin") {
    if (!isLocalDirect(req)) { res.writeHead(403); res.end("local only"); return; }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(REWARDS_ADMIN_HTML); return;
  }
  if (req.method === "GET" && url.pathname === "/offline.html") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); res.end(OFFLINE_HTML); return;
  }
  if (req.method === "GET" && url.pathname === "/sw.js") {
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Service-Worker-Allowed": "/" });
    res.end(SW_JS); return;
  }
  if (req.method === "GET" && url.pathname === "/healjai-version.json") {
    sendJson(res, 200, HEALJAI_VERSION); return;
  }
  if (req.method === "GET" && url.pathname === "/healjai.apk") {
    const f = join(__dirname, "healjai.apk");
    if (!existsSync(f)) { res.writeHead(404); res.end("no apk"); return; }
    res.writeHead(200, {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Disposition": 'attachment; filename="healjai.apk"',
    });
    createReadStream(f).pipe(res); return;
  }
  if (req.method === "GET" && url.pathname === "/manifest") {
    const pid = url.searchParams.get("profile");
    const profile = authed(req, url, pid, null);
    if (!profile) { res.writeHead(401); res.end("unauthorized"); return; }
    const key = url.searchParams.get("k") || profile.token; // bake token into installed start_url
    const accent = (profile.meta.theme && profile.meta.theme.accent) || "#5f7e66";
    const manifest = {
      name: "ฮีลใจ",
      short_name: "ฮีลใจ",
      start_url: `/app?profile=${encodeURIComponent(pid)}&k=${encodeURIComponent(key)}`,
      scope: "/",
      display: "standalone",
      background_color: "#f1ebdf",
      theme_color: accent,
      icons: [
        { src: "/favicon.ico", sizes: "any", type: "image/x-icon" },
        { src: "/logo.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      ],
    };
    res.writeHead(200, { "Content-Type": "application/manifest+json; charset=utf-8" });
    res.end(JSON.stringify(manifest)); return;
  }
  if (req.method === "GET" && url.pathname === "/api/profiles") {
    if (isLocalDirect(req)) { sendJson(res, 200, [...PROFILES.values()].map((p) => p.meta)); return; }
    const idp = identityProfileId(req); // remote: identity first, token as fallback
    const p = idp ? PROFILES.get(idp) : [...PROFILES.values()].find((x) => tokenMatches(x.token, keyFrom(req, url, null)));
    if (!p) return sendJson(res, 401, { error: "unauthorized" });
    return sendJson(res, 200, [p.meta]); // one-element array keeps client .find() working
  }

  // ── Conversation list / load / new / delete ──────────────────────────
  if (req.method === "GET" && url.pathname === "/api/conversations") {
    const profile = authed(req, url, url.searchParams.get("profile"), null);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    return sendJson(res, 200, listConversations(profile.dir));
  }
  if (req.method === "GET" && url.pathname === "/api/conversation") {
    const profile = authed(req, url, url.searchParams.get("profile"), null);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    const conv = loadConversation(profile.dir, url.searchParams.get("id"));
    if (!conv) return sendJson(res, 404, { error: "not found" });
    return sendJson(res, 200, conv);
  }
  if (req.method === "POST" && url.pathname === "/api/conversation/new") {
    const body = await readBody(req);
    const { profile: profileId, convId, text, mode, id } = body;
    const profile = authed(req, url, profileId, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    const conv = createConversation(profile.dir);
    return sendJson(res, 200, { id: conv.id, opener: profile.meta.opener });
  }
  if (req.method === "DELETE" && url.pathname === "/api/conversation") {
    const body = await readBody(req);
    const { profile: profileId, convId, text, mode, id } = body;
    const profile = authed(req, url, profileId, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    deleteConversation(profile.dir, id);
    return sendJson(res, 200, { ok: true });
  }
  // Distill a specific conversation into memory.md (called when leaving it).
  if (req.method === "POST" && url.pathname === "/api/conversation/flush") {
    const body = await readBody(req);
    const { profile: profileId, convId, text, mode, id } = body;
    const profile = authed(req, url, profileId, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    distill(profile, id); // background; don't block the client
    return sendJson(res, 200, { ok: true });
  }

  // ── Daily check-in / points / rewards ───────────────────────────────
  if (req.method === "GET" && url.pathname === "/api/progress") {
    const profile = authed(req, url, url.searchParams.get("profile"), null);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    return sendJson(res, 200, publicProgress(loadProgress(profile.dir)));
  }
  if (req.method === "GET" && url.pathname === "/api/weekly") {
    const profile = authed(req, url, url.searchParams.get("profile"), null);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    const inputDate = sanitizeDate(url.searchParams.get("date"));
    const mode = url.searchParams.get("mode") === "month" ? "month" : "week";
    let windowStart, windowEnd, days;
    if (mode === "month") {
      const { firstDay, lastDay, daysInMonth } = getMonthBounds(inputDate);
      windowStart = firstDay; windowEnd = lastDay; days = daysInMonth;
    } else {
      windowStart = getMondayOf(inputDate);
      windowEnd = getSundayOf(inputDate);
      days = 7;
    }
    const stats = weeklyStats(loadCheckins(profile.dir), windowEnd, days);
    const reflection = stats.count > 0 ? await weeklyReflect(stats, days) : "";
    return sendJson(res, 200, { stats, reflection, days, windowStart, windowEnd, mode });
  }
  if (req.method === "POST" && url.pathname === "/api/checkin") {
    const body = await readBody(req);
    const profile = authed(req, url, body.profile, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    const localDate = sanitizeDate(body.localDate);
    const kind = body.kind === "guided" ? "guided" : "chat";
    const r = recordCheckin(profile.dir, localDate, kind);
    return sendJson(res, 200, { ...r, ...publicProgress(loadProgress(profile.dir)) });
  }
  if (req.method === "POST" && url.pathname === "/api/checkin/submit") {
    const body = await readBody(req);
    const profile = authed(req, url, body.profile, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    const localDate = sanitizeDate(body.localDate);
    const moodLabel = typeof body.moodLabel === "string" ? body.moodLabel.slice(0, 24) : "";
    const tagDir = body.tagDir === "good" ? "good" : "hard";
    const tags = Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === "string").slice(0, 12).map((t) => t.slice(0, 40)) : [];
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
    try {
      const ci = recordCheckin(profile.dir, localDate, "guided");
      logCheckin(profile.dir, { date: localDate, mood: moodLabel, dir: tagDir, tags, note, ts: new Date().toISOString() });
      profile.systemPrompt = buildSystemPrompt(profile.dir, profile.cfg); // so new sessions see this check-in immediately

      // Render the structured answers as her message so อิงอิง reflects and the
      // memory distiller learns her triggers/helpers over time.
      const parts = [];
      if (moodLabel) parts.push(`วันนี้รู้สึก: ${moodLabel}`);
      if (tags.length) parts.push(`${tagDir === "good" ? "สิ่งที่ช่วยให้ดีขึ้น" : "สิ่งที่ทำให้หนัก"}: ${tags.join(", ")}`);
      if (note) parts.push(`เล่าเพิ่ม: ${note}`);
      const summary = "[เช็คอินวันนี้] " + (parts.join(" · ") || "แวะมาเช็คอิน");

      // Always create a fresh conversation so each check-in is a standalone thread
      // the user can inspect later from the history drawer.
      const conv = createConversation(profile.dir);
      appendMessage(profile.dir, conv.id, "her", summary);
      const { reply, sessionId } = await askCheckin(profile, conv, summary);
      if (sessionId) setSession(profile.dir, conv.id, sessionId);
      appendMessage(profile.dir, conv.id, "jai", reply);

      sendJson(res, 200, { reply, convId: conv.id, ...ci, ...publicProgress(loadProgress(profile.dir)) });

      setTitle(profile.dir, conv.id, `เช็คอิน ${localDate}`);
      profile.turns += 1;
      distill(profile, conv.id); // learn triggers/helpers
    } catch (err) {
      console.error("[jai] checkin submit error:", err);
      sendJson(res, 500, { reply: "ขอบคุณที่เช็คอินวันนี้นะ 🌿 (อิงอิงตอบช้านิดนึง ลองพิมพ์คุยต่อได้เลย)" });
    }
    return;
  }
  // ── Daily diary ("event + why" the doctor recommended) ──────────────
  if (req.method === "GET" && url.pathname === "/api/diary") {
    const profile = authed(req, url, url.searchParams.get("profile"), null);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    return sendJson(res, 200, { entries: loadDiary(profile.dir).slice(-60).reverse() });
  }
  if (req.method === "POST" && url.pathname === "/api/diary/submit") {
    const body = await readBody(req);
    const profile = authed(req, url, body.profile, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    const localDate = sanitizeDate(body.localDate);
    const dir = body.dir === "good" ? "good" : "bad";
    const event = typeof body.event === "string" ? body.event.trim().slice(0, 1000) : "";
    const cause = typeof body.cause === "string" ? body.cause.trim().slice(0, 1000) : "";
    if (!event) return sendJson(res, 400, { error: "event required" });
    try {
      // Writing the diary counts as "showing up" today (deduped to +1/day, like /chat).
      const ci = recordCheckin(profile.dir, localDate, "chat");
      logDiaryEntry(profile.dir, { date: localDate, dir, event, cause, ts: new Date().toISOString() });
      profile.systemPrompt = buildSystemPrompt(profile.dir, profile.cfg); // so new sessions see it immediately
      // Ensure diary days appear in checkins.json so weeklyStats counts them correctly.
      // Done after buildSystemPrompt so a bare entry (mood=null) doesn't appear in this turn's context.
      if (ci.counted) logCheckin(profile.dir, { date: localDate, mood: null, dir: null, tags: [], ts: new Date().toISOString() });

      const parts = [`[${dir === "good" ? "เรื่องดี" : "เรื่องหนัก"}] เกิดอะไรขึ้น: ${event}`];
      if (cause) parts.push(`เธอคิดว่าเพราะ: ${cause}`);
      const summary = "[บันทึกวันนี้] " + parts.join(" · ");

      // Always create a fresh conversation so each diary entry is a standalone thread
      // the user can inspect later from the history drawer.
      const conv = createConversation(profile.dir);
      appendMessage(profile.dir, conv.id, "her", summary);
      const { reply, sessionId } = await askDiary(profile, conv, summary);
      if (sessionId) setSession(profile.dir, conv.id, sessionId);
      appendMessage(profile.dir, conv.id, "jai", reply);

      sendJson(res, 200, { reply, convId: conv.id, ...ci, ...publicProgress(loadProgress(profile.dir)) });

      setTitle(profile.dir, conv.id, `บันทึก ${localDate}`);
      profile.turns += 1;
      distill(profile, conv.id); // learn her patterns of good/bad events over time
    } catch (err) {
      console.error("[jai] diary submit error:", err);
      sendJson(res, 500, { reply: "ขอบคุณที่จดบันทึกวันนี้นะ 🌿 (อิงอิงตอบช้านิดนึง ลองพิมพ์คุยต่อได้เลย)" });
    }
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/intake") {
    const body = await readBody(req);
    const profile = authed(req, url, body.profile, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    const images = Array.isArray(body.images)
      ? body.images.filter((im) => im && im.data && im.media_type).slice(0, 6)
      : [];
    if (!images.length) return sendJson(res, 400, { error: "no images" });
    try {
      const extracted = await readDocument(images); // images stay in memory — never written to disk
      if (!extracted) { return sendJson(res, 200, { reply: "ขอโทษนะ อิงอิงอ่านเอกสารไม่ค่อยออกตอนนี้ ลองถ่ายใหม่ให้ชัดขึ้นหรือพิมพ์เล่าให้ฟังก็ได้นะ" }); }
      await intakeToProfile(profile, extracted);

      let conv = body.convId ? loadConversation(profile.dir, body.convId) : null;
      if (!conv) conv = createConversation(profile.dir);
      const wasUntitled = !conv.title && conv.messages.length === 0;
      appendMessage(profile.dir, conv.id, "her", "[ส่งเอกสารให้อิงอิงดู]");
      const reply = "ขอบคุณที่ไว้ใจให้อิงอิงดูเอกสารนะ 🌿 อิงอิงอ่านแล้ว และจะจำเรื่องสำคัญไว้ดูแลเค้า ไม่ต้องเล่าซ้ำก็ได้ถ้าไม่อยาก วันนี้เป็นยังไงบ้าง อยากคุยอะไรกับอิงอิงก็ได้นะ";
      appendMessage(profile.dir, conv.id, "jai", reply);
      sendJson(res, 200, { reply, convId: conv.id });
      if (wasUntitled) setTitle(profile.dir, conv.id, "เริ่มรู้จักกันจากเอกสาร");
    } catch (err) {
      console.error("[jai] intake error:", err);
      sendJson(res, 500, { reply: "ขอโทษนะ ตอนนี้อ่านเอกสารไม่ได้ ลองใหม่อีกครั้งนะ" });
    }
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/rewards") {
    const profile = authed(req, url, url.searchParams.get("profile"), null);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    return sendJson(res, 200, loadRewards(profile.dir));
  }
  if (req.method === "POST" && url.pathname === "/api/redeem") {
    const body = await readBody(req);
    const profile = authed(req, url, body.profile, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    const reward = loadRewards(profile.dir).find((x) => x.id === body.rewardId);
    if (!reward) return sendJson(res, 400, { error: "unknown reward" });
    const r = redeem(profile.dir, reward.cost);
    if (!r.ok) return sendJson(res, 200, { ok: false, remaining: r.remaining });
    const ts = new Date().toISOString();
    const code = randomBytes(2).toString("hex").toUpperCase(); // short ticket code she can show you
    logRedemption(profile.dir, { rewardId: reward.id, name: reward.name, cost: reward.cost, ts, code });
    return sendJson(res, 200, { ok: true, remaining: r.remaining, reward: { name: reward.name, cost: reward.cost }, ts, code });
  }
  // Redemption ledger is your reward admin — local-direct (his PC) only, never remote.
  if (req.method === "GET" && url.pathname === "/api/redemptions") {
    if (!isLocalDirect(req)) return sendJson(res, 403, { error: "local only" });
    const profile = PROFILES.get(url.searchParams.get("profile"));
    if (!profile) return sendJson(res, 400, { error: "unknown profile" });
    return sendJson(res, 200, loadRedemptions(profile.dir));
  }
  if (req.method === "POST" && url.pathname === "/api/redemption/fulfill") {
    if (!isLocalDirect(req)) return sendJson(res, 403, { error: "local only" });
    const body = await readBody(req);
    const profile = PROFILES.get(body.profile);
    if (!profile) return sendJson(res, 400, { error: "unknown profile" });
    markRedemptionFulfilled(profile.dir, body.ts);
    return sendJson(res, 200, { ok: true });
  }

  // ── Chat ─────────────────────────────────────────────────────────────
  if (req.method === "POST" && url.pathname === "/chat") {
    const body = await readBody(req);
    const { profile: profileId, convId, text, mode, id } = body;
    const profile = authed(req, url, profileId, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    if (!text || !text.trim()) return sendJson(res, 400, { error: "empty" });
    const clean = text.trim();
    try {
      if (mode === "interview") {
        const reply = await askInterview(profile, clean);
        return sendJson(res, 200, { reply });
      }

      // Resolve (or create) the active conversation.
      let conv = convId ? loadConversation(profile.dir, convId) : null;
      if (!conv) conv = createConversation(profile.dir);

      const wasUntitled = !conv.title && conv.messages.length === 0;

      appendMessage(profile.dir, conv.id, "her", clean);
      const { reply, sessionId } = await askJai(profile, conv, clean);
      if (sessionId) setSession(profile.dir, conv.id, sessionId);
      appendMessage(profile.dir, conv.id, "jai", reply);

      // Chatting at all counts as showing up today (forgiving, once/day).
      const localDate = sanitizeDate(body.localDate);
      const checkin = recordCheckin(profile.dir, localDate, "chat");
      // Ensure chat days appear in checkins.json so weeklyStats counts them correctly.
      if (checkin.counted) logCheckin(profile.dir, { date: localDate, mood: null, dir: null, tags: [], ts: new Date().toISOString() });
      sendJson(res, 200, { reply, convId: conv.id, checkin });

      // Background: title the first exchange; distill every 3 turns.
      if (wasUntitled) generateTitle(profile, conv.id, clean, reply);
      profile.turns += 1;
      if (profile.turns % 3 === 0) distill(profile, conv.id);
    } catch (err) {
      console.error("[jai] chat error:", err);
      sendJson(res, 500, { reply: "ขอโทษนะ ตอนนี้อิงอิงขัดข้องชั่วคราว ถ้ารู้สึกไม่ไหว โทรสายด่วนสุขภาพจิต 1323 ได้เลย ฟรี ตลอด 24 ชม." });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/interview/start") {
    const body = await readBody(req);
    const { profile: profileId, convId, text, mode, id } = body;
    const profile = authed(req, url, profileId, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    try { sendJson(res, 200, { reply: await startInterview(profile) }); }
    catch (err) { console.error("[jai] interview start error:", err); sendJson(res, 500, { reply: "ขอโทษนะ เริ่มโหมดทำความรู้จักไม่ได้ตอนนี้ ลองใหม่อีกครั้งนะ" }); }
    return;
  }

  if (req.method === "POST" && url.pathname === "/interview/save") {
    const body = await readBody(req);
    const { profile: profileId, convId, text, mode, id } = body;
    const profile = authed(req, url, profileId, body);
    if (!profile) return sendJson(res, 401, { error: "unauthorized" });
    try { const ok = await saveInterview(profile); sendJson(res, 200, { ok }); }
    catch (err) { console.error("[jai] interview save error:", err); sendJson(res, 500, { ok: false }); }
    return;
  }

  res.writeHead(404);
  res.end("not found");
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[jai] ฮีลใจ ready at http://127.0.0.1:${PORT}`);
});
