// ฮีลใจ — daily check-in points/streak engine + rewards ledger.
// Pure fs + arithmetic, unit-testable. FORGIVING by design: a missed day never
// resets or lowers anything. The streak is "how many days she has shown up",
// and it only ever goes up.
//
// State per profile:
//   profiles/<id>/progress.json     { points, streak, longestStreak, totalCheckins, lastCheckinDate, todayKind }
//   profiles/<id>/rewards.json      [ { id, name, cost, icon? } ]   (you-edited catalog)
//   profiles/<id>/redemptions.json  [ { rewardId, name, cost, ts, fulfilled } ]

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const POINTS = { chat: 1, guided: 1 }; // flat +1 per day, however she shows up

const read = (p) => readFileSync(p, "utf8");
function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  try { return JSON.parse(read(path)); } catch { return fallback; }
}

// ── Date math (UTC, date-only strings "YYYY-MM-DD") ───────────────────
export function daysBetween(a, b) {
  if (!a || !b) return 0;
  const pa = Date.parse(a + "T00:00:00Z");
  const pb = Date.parse(b + "T00:00:00Z");
  if (Number.isNaN(pa) || Number.isNaN(pb)) return 0;
  return Math.round((pb - pa) / 86400000);
}

// ── Progress ──────────────────────────────────────────────────────────
const DEFAULT_PROGRESS = { points: 0, streak: 0, longestStreak: 0, totalCheckins: 0, lastCheckinDate: null, todayKind: null };

export function loadProgress(profileDir) {
  return { ...DEFAULT_PROGRESS, ...readJson(join(profileDir, "progress.json"), {}) };
}
function saveProgress(profileDir, p) {
  writeFileSync(join(profileDir, "progress.json"), JSON.stringify(p, null, 2), "utf8");
  return p;
}

// Record a check-in for a local calendar date. `kind` = "chat" | "guided".
// Returns { counted, awarded, streak, points, longestStreak, gapDays }.
export function recordCheckin(profileDir, localDate, kind = "chat") {
  const p = loadProgress(profileDir);
  const base = POINTS[kind] || POINTS.chat;

  if (p.lastCheckinDate === localDate) {
    // Already counted today. Allow a top-up if she now does the (worth-more) guided
    // check-in after a plain chat earlier — so she never loses the bonus by saying hi first.
    if (kind === "guided" && p.todayKind !== "guided") {
      const topUp = POINTS.guided - (POINTS[p.todayKind] || POINTS.chat);
      if (topUp > 0) { p.points += topUp; p.todayKind = "guided"; saveProgress(profileDir, p); return counted(false, topUp, p, 0); }
    }
    return counted(false, 0, p, 0);
  }

  const gapDays = p.lastCheckinDate ? Math.max(0, daysBetween(p.lastCheckinDate, localDate) - 1) : 0;
  p.points += base;
  p.streak += 1;                 // never decreases, even after a gap
  p.totalCheckins += 1;
  p.longestStreak = Math.max(p.longestStreak, p.streak);
  p.lastCheckinDate = localDate;
  p.todayKind = kind;
  saveProgress(profileDir, p);
  return counted(true, base, p, gapDays);
}
function counted(was, awarded, p, gapDays) {
  return { counted: was, awarded, streak: p.streak, points: p.points, longestStreak: p.longestStreak, gapDays };
}

// Spend points on a reward. Returns { ok, remaining }.
export function redeem(profileDir, cost) {
  const p = loadProgress(profileDir);
  if (p.points < cost) return { ok: false, remaining: p.points };
  p.points -= cost;
  saveProgress(profileDir, p);
  return { ok: true, remaining: p.points };
}

// ── Rewards catalog + redemption ledger ───────────────────────────────
export function loadRewards(profileDir) {
  return readJson(join(profileDir, "rewards.json"), []);
}

export function loadRedemptions(profileDir) {
  return readJson(join(profileDir, "redemptions.json"), []);
}
function saveRedemptions(profileDir, list) {
  writeFileSync(join(profileDir, "redemptions.json"), JSON.stringify(list, null, 2), "utf8");
}
export function logRedemption(profileDir, entry) {
  const list = loadRedemptions(profileDir);
  list.push({ ...entry, fulfilled: false });
  saveRedemptions(profileDir, list);
  return list;
}
export function markRedemptionFulfilled(profileDir, ts) {
  const list = loadRedemptions(profileDir);
  for (const r of list) if (r.ts === ts) r.fulfilled = true;
  saveRedemptions(profileDir, list);
  return list;
}

// ── Check-in log (structured mood/trigger history → trend + learning) ──
export function loadCheckins(profileDir) {
  return readJson(join(profileDir, "checkins.json"), []);
}
export function logCheckin(profileDir, entry) {
  const list = loadCheckins(profileDir);
  list.push(entry);
  if (list.length > 400) list.splice(0, list.length - 400); // keep it bounded
  writeFileSync(join(profileDir, "checkins.json"), JSON.stringify(list, null, 2), "utf8");
  return list;
}

// ── Calendar helpers for Mon-Sun weekly and calendar-month windows ──────
export function getMondayOf(dateStr) {
  const d = new Date(dateStr + "T00:00:00Z");
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon, …, 6=Sat
  d.setUTCDate(d.getUTCDate() + (dow === 0 ? -6 : 1 - dow));
  return d.toISOString().slice(0, 10);
}
export function getSundayOf(dateStr) {
  const d = new Date(getMondayOf(dateStr) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
}
export function getMonthBounds(dateStr) {
  const y = parseInt(dateStr.slice(0, 4), 10);
  const m = parseInt(dateStr.slice(5, 7), 10);
  const firstDay = `${y}-${String(m).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(y, m, 0)); // day-0 of next month = last of this month
  return { firstDay, lastDay: last.toISOString().slice(0, 10), daysInMonth: last.getUTCDate() };
}

// Summarise the last `days` days (inclusive of `today`) for the weekly/monthly review.
// Pure — takes the checkins array + today's local date.
export function weeklyStats(checkins, today, days = 7) {
  const span = Math.max(0, days - 1);
  const week = (checkins || []).filter((c) => { const d = daysBetween(c.date, today); return d >= 0 && d <= span; });
  const shownDays = new Set(week.map((c) => c.date)).size;
  const tally = (dir) => {
    const m = {};
    week.filter((c) => c.dir === dir).forEach((c) => (c.tags || []).forEach((t) => { m[t] = (m[t] || 0) + 1; }));
    return Object.keys(m).map((t) => ({ tag: t, n: m[t] })).sort((a, b) => b.n - a.n);
  };
  return { daysShownUp: shownDays, count: week.length, moods: week.map((c) => c.mood).filter(Boolean), helpers: tally("good"), triggers: tally("hard") };
}
