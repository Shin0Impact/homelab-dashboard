// Curated one-click app templates, in the order the store lists them.
import { CORE } from "./core.js";
import { MULTI } from "./multi.js";
import { EXTRAS } from "./extras.js";
import { SIMPLE } from "./simple.js";
import { OPS } from "./ops.js";
import { DATA } from "./data.js";
import { HOME } from "./home.js";

export const TEMPLATES = [...CORE, ...MULTI, ...EXTRAS, ...SIMPLE, ...OPS, ...DATA, ...HOME];

export function renderEnv(template, values = {}) {
  return (
    template.fields
      .map((f) => `${f.key}=${String(values[f.key] ?? f.default).replace(/[\r\n]/g, "")}`)
      .join("\n") + "\n"
  );
}
