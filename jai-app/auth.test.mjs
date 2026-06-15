import { test } from "node:test";
import assert from "node:assert/strict";
import { isLocalDirect, keyFrom, tokenMatches } from "./auth.mjs";

const reqLocal  = { socket: { remoteAddress: "127.0.0.1" }, headers: {} };
const reqLocal6 = { socket: { remoteAddress: "::1" }, headers: {} };
const reqLocalMapped = { socket: { remoteAddress: "::ffff:127.0.0.1" }, headers: {} };
const reqRemote = { socket: { remoteAddress: "127.0.0.1" }, headers: { "x-forwarded-for": "100.64.0.9" } };

test("isLocalDirect: loopback with no X-Forwarded-For", () => {
  assert.equal(isLocalDirect(reqLocal), true);
  assert.equal(isLocalDirect(reqLocal6), true);
  assert.equal(isLocalDirect(reqLocalMapped), true);
});
test("isLocalDirect: false when X-Forwarded-For present (came via tailscale serve)", () => {
  assert.equal(isLocalDirect(reqRemote), false);
});

test("keyFrom: header wins, then query, then body", () => {
  const url = new URL("http://x/?k=qq");
  assert.equal(keyFrom({ headers: { "x-jai-key": "hh" } }, url, { k: "bb" }), "hh");
  assert.equal(keyFrom({ headers: {} }, url, { k: "bb" }), "qq");
  assert.equal(keyFrom({ headers: {} }, new URL("http://x/"), { k: "bb" }), "bb");
  assert.equal(keyFrom({ headers: {} }, new URL("http://x/"), null), null);
});

test("tokenMatches: constant-shape compare", () => {
  assert.equal(tokenMatches("abc", "abc"), true);
  assert.equal(tokenMatches("abc", "abd"), false);
  assert.equal(tokenMatches("", "abc"), false);
  assert.equal(tokenMatches(null, null), false);
});
