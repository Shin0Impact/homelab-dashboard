import express from "express";
import crypto from "crypto";
import { docker } from "../helpers/dockerUtils.js";
import { buildAllServices } from "../helpers/serviceList.js";
import { getCustomServices, saveCustomServices, getServiceOrder, saveServiceOrder } from "../helpers/storage.js";
import { cleanOrder, withOrder } from "../helpers/serviceOrder.js";
import { authenticateToken, requireAdmin } from "./auth.js";

const router = express.Router();

// Reads: any logged-in user (Admin or Viewer) can see what's running.
// Hidden services are left out of the normal list entirely, that's what
// "hidden" means, and out of the counts, so the stat cards match what's
// actually shown.
router.get("/containers", authenticateToken, handleGetServices);
router.get("/services", authenticateToken, handleGetServices);

async function handleGetServices(req, res) {
  res.setHeader("Content-Type", "application/json");
  try {
    const all = await buildAllServices(req);
    const visible = withOrder(all.filter((s) => !s.hidden), getServiceOrder());

    res.json({
      services: visible,
      totalContainers: visible.length,
      onlineCount: visible.filter((s) => s.online).length,
    });
  } catch (err) {
    console.error("Error fetching containers:", err);
    res
      .status(500)
      .json({ error: "Failed to list containers", details: err.message });
  }
}

// The flip side of hiding: lets the UI show what's hidden and offer to
// bring it back. Admin-only, since hiding/unhiding is an Admin action.
router.get("/services/hidden", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const all = await buildAllServices(req);
    res.json({ services: all.filter((s) => s.hidden) });
  } catch (err) {
    res
      .status(500)
      .json({ error: "Failed to list hidden services", details: err.message });
  }
});

// Writes: registering, editing, or removing a service entry is an
// infrastructure change, so it's Admin-only, same as container start/stop.
// Only these fields may be set from a request (no mass-assignment).
function pickServiceFields(b = {}) {
  const out = {};
  for (const k of ["name", "category", "icon", "containerName", "url", "image", "stack"]) {
    if (typeof b[k] === "string") out[k] = b[k].slice(0, 300);
  }
  if (b.port === null || (Number.isInteger(b.port) && b.port > 0 && b.port < 65536)) out.port = b.port;
  for (const k of ["hidden", "is_favorite", "favorite", "online"]) {
    if (typeof b[k] === "boolean") out[k] = b[k];
  }
  return out;
}

router.post("/services", authenticateToken, requireAdmin, (req, res) => {
  try {
    const custom = getCustomServices();
    const newService = {
      id: `custom-${crypto.randomUUID()}`,
      isCustom: true,
      online: true,
      hidden: false,
      ...pickServiceFields(req.body),
    };

    custom.push(newService);
    saveCustomServices(custom);
    res.status(201).json(newService);
  } catch (err) {
    res.status(500).json({ error: "Failed to create service" });
  }
});

// Must come before /services/:id, or "order" would be taken as an id.
router.put("/services/order", authenticateToken, requireAdmin, (req, res) => {
  const keys = cleanOrder(req.body?.keys);
  if (!keys) return res.status(400).json({ message: "keys must be a list of names" });
  saveServiceOrder(keys);
  res.json({ saved: keys.length });
});

router.put("/services/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    let custom = getCustomServices();
    const { id } = req.params;

    const fields = pickServiceFields(req.body);
    let containerName = fields.containerName || "";
    if (!containerName) {
      try {
        const rawContainers = await docker.listContainers({ all: true });
        const match = rawContainers.find((c) => c.Id === id);
        if (match && match.Names[0]) {
          containerName = match.Names[0].replace("/", "");
        }
      } catch (e) {}
    }

    const existingIndex = custom.findIndex(
      (s) =>
        s.id === id || (containerName && s.containerName === containerName),
    );

    const updatedData = { id, ...fields, containerName };

    if (existingIndex > -1) {
      custom[existingIndex] = { ...custom[existingIndex], ...updatedData };
    } else {
      custom.push(updatedData);
    }

    saveCustomServices(custom);
    res.json({ success: true, service: updatedData });
  } catch (err) {
    res.status(500).json({ error: "Failed to update service" });
  }
});

// Delete does one of two things:
//  - For a service backed by a real container, it only hides it from the
//    dashboard (hidden: true on its override), reversible from Hidden Services.
//    The container itself is never touched.
//  - For a custom entry with no container behind it, it removes the entry.
router.delete("/services/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    let stillHasContainer = false;
    try {
      const rawContainers = await docker.listContainers({ all: true });
      stillHasContainer = rawContainers.some((c) => c.Id === id);
    } catch (e) {
      console.error("Failed to check container existence before delete:", e);
    }

    let custom = getCustomServices();

    if (stillHasContainer) {
      const existingIndex = custom.findIndex((s) => s.id === id);
      if (existingIndex > -1) {
        custom[existingIndex] = { ...custom[existingIndex], id, hidden: true };
      } else {
        custom.push({ id, hidden: true });
      }
      saveCustomServices(custom);
      return res.json({ success: true, hidden: true });
    }

    custom = custom.filter((s) => s.id !== id);
    saveCustomServices(custom);
    res.json({ success: true, deleted: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete service" });
  }
});

// Start, stop and restart act on real containers, so admins only.
router.post(
  "/containers/:id/:action",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    const { id, action } = req.params;
    try {
      const container = docker.getContainer(id);
      if (action === "start") await container.start();
      else if (action === "stop") await container.stop();
      else if (action === "restart") await container.restart();
      else return res.status(400).json({ error: "Invalid action" });

      res.json({ success: true });
    } catch (err) {
      res
        .status(500)
        .json({ error: `Failed to ${action} container`, details: err.message });
    }
  },
);

// Container logs. Any logged-in user can read them.
router.get(
  "/containers/:id/logs",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    const { id } = req.params;
    try {
      const container = docker.getContainer(id);
      const rawLogs = await container.logs({
        stdout: true,
        stderr: true,
        tail: 500,
        timestamps: false,
      });
      res.type("text/plain").send(demuxDockerLogBuffer(rawLogs));
    } catch (err) {
      res
        .status(500)
        .json({ error: "Failed to fetch container logs", details: err.message });
    }
  },
);

// Without a TTY, Docker interleaves stdout and stderr with an 8-byte header
// per frame, so the raw buffer has to be unwrapped before it reads as text.
function demuxDockerLogBuffer(buffer) {
  let result = "";
  let offset = 0;
  while (offset + 8 <= buffer.length) {
    const frameSize = buffer.readUInt32BE(offset + 4);
    const start = offset + 8;
    const end = start + frameSize;
    if (end > buffer.length) break;
    result += buffer.toString("utf-8", start, end);
    offset = end;
  }
  return result || buffer.toString("utf-8");
}

export default router;
