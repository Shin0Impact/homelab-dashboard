import express from "express";
import crypto from "crypto";
import { docker } from "../helpers/dockerUtils.js";
import { buildAllServices } from "../helpers/serviceList.js";
import { getCustomServices, saveCustomServices } from "../helpers/storage.js";
import { authenticateToken, requireAdmin } from "./auth.js";

const router = express.Router();

// Reads: any logged-in user (Admin or Viewer) can see what's running.
// Hidden services are left out of the normal list entirely — that's what
// "hidden" means — and out of the counts, so the stat cards match what's
// actually shown.
router.get("/containers", authenticateToken, handleGetServices);
router.get("/services", authenticateToken, handleGetServices);

async function handleGetServices(req, res) {
  res.setHeader("Content-Type", "application/json");
  try {
    const all = await buildAllServices(req);
    const visible = all.filter((s) => !s.hidden);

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

// "Delete" means two different things depending on what this actually is:
//  - A service Homelab OS discovered from a real, still-running container:
//    we have no business destroying that container. This just hides it
//    from the dashboard (flips `hidden: true` on its override entry) —
//    reversible from the Hidden Services list.
//  - A purely custom entry with no backing container (added via "Add
//    Service"): there's nothing to preserve, so this actually removes it.
// Previously this always just filtered the override entry out, which for a
// discovered service either did nothing (if it had never been customized)
// or silently stripped its customization — the container, and the card
// on the dashboard, both stayed exactly as they were either way.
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

// Starting/stopping/restarting a container is a real infrastructure action —
// previously this had NO auth check at all, so anyone who could reach the
// API could control any container on the host. Admin-only now.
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

// Container logs — the frontend's LogModal already called this endpoint,
// but it never existed on the backend, so the log viewer was silently
// broken. Any logged-in user can view logs (matches read access elsewhere).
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

// Docker multiplexes stdout/stderr into one stream with an 8-byte header per
// frame (when the container wasn't created with a TTY), so a raw buffer
// isn't readable text on its own — strip the framing.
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
