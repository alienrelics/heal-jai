// Tests for the daily check-in points/streak engine (forgiving — never resets).
// Run: node --test progress.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadProgress, recordCheckin, redeem,
  loadRewards, logRedemption, loadRedemptions, markRedemptionFulfilled,
  daysBetween, weeklyStats,
} from "./progress.mjs";

const fresh = () => mkdtempSync(join(tmpdir(), "jai-prog-"));

test("loadProgress returns zeroed defaults when no file", () => {
  const d = fresh();
  const p = loadProgress(d);
  assert.equal(p.points, 0);
  assert.equal(p.streak, 0);
  assert.equal(p.longestStreak, 0);
  assert.equal(p.totalCheckins, 0);
  assert.equal(p.lastCheckinDate, null);
  rmSync(d, { recursive: true, force: true });
});

test("first check-in (chat) awards 1 point, streak 1", () => {
  const d = fresh();
  const r = recordCheckin(d, "2026-06-01", "chat");
  assert.equal(r.counted, true);
  assert.equal(r.awarded, 1);
  assert.equal(r.streak, 1);
  assert.equal(r.points, 1);
  assert.equal(loadProgress(d).totalCheckins, 1);
  rmSync(d, { recursive: true, force: true });
});

test("same-day chat does not double-count", () => {
  const d = fresh();
  recordCheckin(d, "2026-06-01", "chat");
  const r = recordCheckin(d, "2026-06-01", "chat");
  assert.equal(r.counted, false);
  assert.equal(r.awarded, 0);
  assert.equal(loadProgress(d).points, 1);
  rmSync(d, { recursive: true, force: true });
});

test("guided check-in awards 1 point (flat per day)", () => {
  const d = fresh();
  const r = recordCheckin(d, "2026-06-01", "guided");
  assert.equal(r.awarded, 1);
  assert.equal(loadProgress(d).points, 1);
  rmSync(d, { recursive: true, force: true });
});

test("second check-in same day does not add points", () => {
  const d = fresh();
  recordCheckin(d, "2026-06-01", "chat");        // +1
  const r = recordCheckin(d, "2026-06-01", "guided"); // same day -> no extra
  assert.equal(r.counted, false);
  assert.equal(r.awarded, 0);
  assert.equal(loadProgress(d).points, 1);
  rmSync(d, { recursive: true, force: true });
});

test("consecutive days increment streak", () => {
  const d = fresh();
  recordCheckin(d, "2026-06-01", "chat");
  const r = recordCheckin(d, "2026-06-02", "chat");
  assert.equal(r.streak, 2);
  assert.equal(r.gapDays, 0); // no missed day between
  assert.equal(loadProgress(d).points, 2);
  rmSync(d, { recursive: true, force: true });
});

test("FORGIVING: a missed day never resets — streak keeps growing", () => {
  const d = fresh();
  recordCheckin(d, "2026-06-01", "chat"); // streak 1
  // skip 06-02, 06-03
  const r = recordCheckin(d, "2026-06-04", "chat");
  assert.equal(r.streak, 2);       // NOT reset to 1
  assert.equal(r.gapDays, 2);      // reports the gap (for a warm message)
  assert.equal(loadProgress(d).points, 2);
  rmSync(d, { recursive: true, force: true });
});

test("longestStreak tracked", () => {
  const d = fresh();
  recordCheckin(d, "2026-06-01", "chat");
  recordCheckin(d, "2026-06-02", "chat");
  recordCheckin(d, "2026-06-03", "chat");
  assert.equal(loadProgress(d).longestStreak, 3);
  rmSync(d, { recursive: true, force: true });
});

test("redeem deducts when affordable, refuses when not", () => {
  const d = fresh();
  recordCheckin(d, "2026-06-01", "guided"); // +1
  recordCheckin(d, "2026-06-02", "guided"); // +1 -> 2 total
  const ok = redeem(d, 2);
  assert.equal(ok.ok, true);
  assert.equal(ok.remaining, 0);
  const no = redeem(d, 1);
  assert.equal(no.ok, false);
  assert.equal(no.remaining, 0);
  rmSync(d, { recursive: true, force: true });
});

test("rewards/redemptions: load, log, mark fulfilled", () => {
  const d = fresh();
  assert.deepEqual(loadRewards(d), []); // none yet
  writeFileSync(join(d, "rewards.json"), JSON.stringify([{ id: "movie", name: "ดูหนัง", cost: 5 }]), "utf8");
  assert.equal(loadRewards(d)[0].id, "movie");

  logRedemption(d, { rewardId: "movie", name: "ดูหนัง", cost: 5, ts: "2026-06-01T10:00:00.000Z" });
  let log = loadRedemptions(d);
  assert.equal(log.length, 1);
  assert.equal(log[0].fulfilled, false);

  markRedemptionFulfilled(d, "2026-06-01T10:00:00.000Z");
  log = loadRedemptions(d);
  assert.equal(log[0].fulfilled, true);
  rmSync(d, { recursive: true, force: true });
});

test("weeklyStats summarises last 7 days, tallies helpers/triggers, ignores older", () => {
  const cks = [
    { date: "2026-06-01", mood: "ดี", dir: "good", tags: ["เจอเพื่อน", "ได้พัก"] },
    { date: "2026-06-03", mood: "เศร้า", dir: "hard", tags: ["งาน", "นอนไม่พอ"] },
    { date: "2026-06-05", mood: "ดี", dir: "good", tags: ["เจอเพื่อน"] },
    { date: "2026-05-20", mood: "เฉย ๆ", dir: "good", tags: ["ได้พัก"] }, // outside the week
  ];
  const s = weeklyStats(cks, "2026-06-07");
  assert.equal(s.daysShownUp, 3);
  assert.equal(s.count, 3);
  assert.equal(s.helpers[0].tag, "เจอเพื่อน");
  assert.equal(s.helpers[0].n, 2);
  assert.equal(s.triggers.length, 2);
  assert.equal(weeklyStats([], "2026-06-07").daysShownUp, 0);
});

test("daysBetween handles nulls and gaps", () => {
  assert.equal(daysBetween(null, "2026-06-01"), 0);
  assert.equal(daysBetween("2026-06-01", "2026-06-02"), 1);
  assert.equal(daysBetween("2026-06-01", "2026-06-05"), 4);
  assert.equal(daysBetween("2026-06-01", "2026-06-01"), 0);
});
