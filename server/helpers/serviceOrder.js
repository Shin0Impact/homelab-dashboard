// The order apps are shown in on Home, saved as a list of keys. A container is
// identified by its name, because its id changes every time it is recreated.
export const serviceKey = (s) => s.containerName || s.name || s.id;

// Accepts only a list of short, unique strings.
export function cleanOrder(keys) {
  if (!Array.isArray(keys) || keys.length > 1000) return null;
  const out = [];
  for (const k of keys) {
    if (typeof k !== "string" || !k || k.length > 300) return null;
    if (!out.includes(k)) out.push(k);
  }
  return out;
}

// Adds `order` (position in the saved list, or null) to each service.
export function withOrder(services, keys) {
  const rank = new Map(keys.map((k, i) => [k, i]));
  return services.map((s) => ({ ...s, order: rank.get(serviceKey(s)) ?? null }));
}
