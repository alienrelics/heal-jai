// Tests for the conversation storage layer (no SDK dependency).
// Run: node --test conversations.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  listConversations, loadConversation, createConversation, appendMessage,
  setSession, setTitle, deleteConversation, migrateLegacySession,
  titleFromSnippet, CONV_DIRNAME,
} from "./conversations.mjs";

function freshProfile() {
  return mkdtempSync(join(tmpdir(), "jai-prof-"));
}

test("createConversation makes a persisted empty conversation", () => {
  const dir = freshProfile();
  const c = createConversation(dir);
  assert.ok(c.id.startsWith("conv_"));
  assert.equal(c.title, "");
  assert.equal(c.sessionId, null);
  assert.deepEqual(c.messages, []);
  assert.ok(existsSync(join(dir, CONV_DIRNAME, c.id + ".json")));
  rmSync(dir, { recursive: true, force: true });
});

test("appendMessage adds messages and bumps updated", () => {
  const dir = freshProfile();
  const c = createConversation(dir);
  appendMessage(dir, c.id, "her", "สวัสดี");
  const after = appendMessage(dir, c.id, "jai", "สวัสดีนะ");
  assert.equal(after.messages.length, 2);
  assert.equal(after.messages[0].role, "her");
  assert.equal(after.messages[0].text, "สวัสดี");
  assert.equal(after.messages[1].role, "jai");
  assert.ok(after.messages[0].ts);
  rmSync(dir, { recursive: true, force: true });
});

test("setSession and setTitle persist", () => {
  const dir = freshProfile();
  const c = createConversation(dir);
  setSession(dir, c.id, "sess-123");
  setTitle(dir, c.id, "วันที่หนัก");
  const loaded = loadConversation(dir, c.id);
  assert.equal(loaded.sessionId, "sess-123");
  assert.equal(loaded.title, "วันที่หนัก");
  rmSync(dir, { recursive: true, force: true });
});

test("listConversations returns headers newest-updated first, skips corrupt", () => {
  const dir = freshProfile();
  const a = createConversation(dir);
  const b = createConversation(dir);
  // make b strictly newer
  appendMessage(dir, b.id, "her", "ใหม่กว่า");
  // drop a corrupt file in the conversations dir
  writeFileSync(join(dir, CONV_DIRNAME, "garbage.json"), "{not json", "utf8");
  const list = listConversations(dir);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, b.id); // newest first
  assert.equal(list[1].id, a.id);
  assert.ok(!("messages" in list[0])); // headers only
  rmSync(dir, { recursive: true, force: true });
});

test("loadConversation returns null for missing id", () => {
  const dir = freshProfile();
  assert.equal(loadConversation(dir, "conv_nope"), null);
  rmSync(dir, { recursive: true, force: true });
});

test("deleteConversation removes the file", () => {
  const dir = freshProfile();
  const c = createConversation(dir);
  deleteConversation(dir, c.id);
  assert.equal(loadConversation(dir, c.id), null);
  assert.equal(listConversations(dir).length, 0);
  rmSync(dir, { recursive: true, force: true });
});

test("migrateLegacySession converts .session.json into one conversation", () => {
  const dir = freshProfile();
  writeFileSync(join(dir, ".session.json"), JSON.stringify({ sessionId: "legacy-xyz" }), "utf8");
  const migrated = migrateLegacySession(dir, "บทสนทนาก่อนหน้า", "เนื้อหาเก่าไม่ได้ถูกเก็บไว้");
  assert.ok(migrated);
  assert.ok(!existsSync(join(dir, ".session.json")));
  const list = listConversations(dir);
  assert.equal(list.length, 1);
  const conv = loadConversation(dir, list[0].id);
  assert.equal(conv.sessionId, "legacy-xyz");
  assert.equal(conv.title, "บทสนทนาก่อนหน้า");
  assert.equal(conv.messages.length, 1);
  assert.equal(conv.messages[0].role, "jai");
  rmSync(dir, { recursive: true, force: true });
});

test("migrateLegacySession is idempotent and a no-op without legacy file", () => {
  const dir = freshProfile();
  assert.equal(migrateLegacySession(dir, "t", "n"), false); // nothing to migrate
  // with a legacy file but existing conversations present -> no-op
  mkdirSync(join(dir, CONV_DIRNAME), { recursive: true });
  createConversation(dir);
  writeFileSync(join(dir, ".session.json"), JSON.stringify({ sessionId: "x" }), "utf8");
  assert.equal(migrateLegacySession(dir, "t", "n"), false);
  // legacy file left untouched because conversations already exist
  assert.ok(existsSync(join(dir, ".session.json")));
  rmSync(dir, { recursive: true, force: true });
});

test("titleFromSnippet trims and bounds length", () => {
  assert.equal(titleFromSnippet("  สวัสดี  "), "สวัสดี");
  const long = "ก".repeat(100);
  assert.ok(titleFromSnippet(long).length <= 40);
  assert.equal(titleFromSnippet(""), "บทสนทนาใหม่");
  assert.equal(titleFromSnippet("   "), "บทสนทนาใหม่");
});
