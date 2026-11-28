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

export function mintTicket(scope, data, ttlMs = TTL_MS, reusable = false) {
  const id = crypto.randomBytes(24).toString("hex");
  tickets.set(id, { scope, data, exp: Date.now() + ttlMs, reusable });
  return id;
}

export function redeemTicket(id, scope) {
  const t = tickets.get(id);
  if (!t) return null;
  if (t.exp < Date.now() || t.scope !== scope) {
    tickets.delete(id);
    return null;
  }
  // Media tickets are reusable: a <video> makes many range requests.
  if (!t.reusable) tickets.delete(id);
  return t.data;
}
