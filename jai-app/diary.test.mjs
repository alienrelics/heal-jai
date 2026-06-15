// Tests for the daily diary log (event + why). Run: node --test diary.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadDiary, logDiaryEntry, recentDiary } from "./diary.mjs";

const fresh = () => mkdtempSync(join(tmpdir(), "jai-diary-"));

test("loadDiary returns [] when no file", () => {
  const d = fresh();
  assert.deepEqual(loadDiary(d), []);
  rmSync(d, { recursive: true, force: true });
});

test("logDiaryEntry appends and persists", () => {
  const d = fresh();
  logDiaryEntry(d, { date: "2026-06-02", dir: "good", event: "เดินเล่นกับหมา", cause: "อากาศดี", ts: "2026-06-02T03:00:00Z" });
  const list = loadDiary(d);
  assert.equal(list.length, 1);
  assert.equal(list[0].dir, "good");
  assert.equal(list[0].event, "เดินเล่นกับหมา");
  assert.equal(list[0].cause, "อากาศดี");
  rmSync(d, { recursive: true, force: true });
});

test("multiple entries on the same day are all kept (event-driven, not once/day)", () => {
  const d = fresh();
  logDiaryEntry(d, { date: "2026-06-02", dir: "bad", event: "ทะเลาะกับแม่", cause: "เรื่องงาน", ts: "2026-06-02T03:00:00Z" });
  logDiaryEntry(d, { date: "2026-06-02", dir: "good", event: "ทำกับข้าวอร่อย", cause: "ลองสูตรใหม่", ts: "2026-06-02T09:00:00Z" });
  assert.equal(loadDiary(d).length, 2);
  rmSync(d, { recursive: true, force: true });
});

test("recentDiary returns the last n, newest last", () => {
  const d = fresh();
  for (let i = 0; i < 10; i++) logDiaryEntry(d, { date: "2026-06-02", dir: "good", event: "e" + i, cause: "c", ts: "t" + i });
  const r = recentDiary(d, 3);
  assert.equal(r.length, 3);
  assert.equal(r[0].event, "e7");
  assert.equal(r[2].event, "e9");
  rmSync(d, { recursive: true, force: true });
});

test("diary log is bounded to 400 entries", () => {
  const d = fresh();
  for (let i = 0; i < 410; i++) logDiaryEntry(d, { date: "2026-06-02", dir: "good", event: "e" + i, cause: "c", ts: "t" + i });
  const list = loadDiary(d);
  assert.equal(list.length, 400);
  assert.equal(list[0].event, "e10");   // oldest 10 dropped
  assert.equal(list[399].event, "e409");
  rmSync(d, { recursive: true, force: true });
});
