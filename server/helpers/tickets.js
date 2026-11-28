import crypto from "crypto";

// Short-lived, single-use tickets for things that can't send an
// Authorization header (WebSocket upgrade, <a href> downloads). A ticket is
// minted by an authenticated request, bound to a scope + payload, and burned
// on first use.
const tickets = new Map();
const TTL_MS = 30_000;

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of tickets) if (v.exp < now) tickets.delete(k);
}, 15_000).unref();

export function mintTicket(scope, data) {
  const id = crypto.randomBytes(24).toString("hex");
  tickets.set(id, { scope, data, exp: Date.now() + TTL_MS });
  return id;
}

export function redeemTicket(id, scope) {
  const t = tickets.get(id);
  if (!t) return null;
  tickets.delete(id);
  if (t.exp < Date.now() || t.scope !== scope) return null;
  return t.data;
}
