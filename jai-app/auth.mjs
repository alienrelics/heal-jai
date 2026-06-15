// Pure auth predicates for the Jai server (unit-testable, no HTTP/SDK).

// A request is "local-direct" (your own browser hitting 127.0.0.1 directly) when
// its socket is loopback AND it carries no X-Forwarded-For. `tailscale serve` always
// adds X-Forwarded-For, so phone-over-Tailscale requests are NOT local-direct.
export function isLocalDirect(req) {
  const a = (req.socket && req.socket.remoteAddress) || "";
  const loopback = a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
  return loopback && !req.headers["x-forwarded-for"];
}

// Where the access key may live, in priority order: header, query, body.
export function keyFrom(req, url, body) {
  return (
    (req.headers && req.headers["x-jai-key"]) ||
    (url && url.searchParams.get("k")) ||
    (body && body.k) ||
    null
  );
}

// Both present and equal.
export function tokenMatches(token, key) {
  return Boolean(token) && Boolean(key) && token === key;
}
