import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

import { PORT } from "./config/constants.js";
import { initStorage } from "./helpers/storage.js";

import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import settingsRoutes from "./routes/settings.js";
import serviceRoutes from "./routes/services.js";
import telemetryRoutes from "./routes/telemetry.js";
import stackRoutes from "./routes/stacks.js";
import homepageRoutes from "./routes/homepage.js";
import { startUptimeMonitor } from "./helpers/uptime.js";
import appRoutes from "./routes/apps.js";
import fileRoutes from "./routes/files.js";
import diskRoutes from "./routes/disks.js";
import lanRoutes from "./routes/lan.js";
import sshRoutes, { attachSsh } from "./routes/ssh.js";
import activityRoutes from "./routes/activity.js";
import dockerResourceRoutes from "./routes/dockerResources.js";
import updateRoutes from "./routes/updates.js";
import backupRoutes from "./routes/backups.js";
import scheduleRoutes from "./routes/schedules.js";
import pushRoutes from "./routes/push.js";
import { startScheduler } from "./helpers/scheduler.js";
import { startMountWatch } from "./helpers/mountWatch.js";
import storageWatchRoutes from "./routes/storageWatch.js";
import storageAlertRoutes from "./routes/storageAlert.js";
import remountRoutes from "./routes/remount.js";
import upsRoutes from "./routes/ups.js";
import { auditMiddleware } from "./helpers/audit.js";
import containerRoutes, { attachTerminal } from "./routes/containers.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize data folders & default json files
initStorage();

const app = express();
// Behind a reverse proxy set TRUST_PROXY=1 so req.ip is the real client.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});

// CORS is only needed in development, where the Vite dev server (5173) calls
// the API on another port. In production the built frontend is served by this
// same process, so there is nothing to allow cross-origin.
if (process.env.NODE_ENV !== "production") {
  app.use(cors());
}
app.use(express.json({ limit: "1mb" }));

// API Routers
app.use("/api", auditMiddleware);
app.use("/api", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api", containerRoutes);
app.use("/api", appRoutes);
app.use("/api", homepageRoutes);
app.use("/api", fileRoutes);
app.use("/api", diskRoutes);
app.use("/api", storageWatchRoutes);
app.use("/api", storageAlertRoutes);
app.use("/api", remountRoutes);
app.use("/api", upsRoutes);
app.use("/api", lanRoutes);
app.use("/api", sshRoutes);
app.use("/api", activityRoutes);
app.use("/api", dockerResourceRoutes);
app.use("/api", updateRoutes);
app.use("/api", backupRoutes);
app.use("/api", scheduleRoutes);
app.use("/api", pushRoutes);
app.use("/api", serviceRoutes);
app.use("/api", telemetryRoutes);
app.use("/api/stacks", stackRoutes);

// Static Client Files Fallback
const distPath = fs.existsSync(path.resolve(__dirname, "../dist"))
  ? path.resolve(__dirname, "../dist")
  : path.resolve(__dirname, "dist");

app.use(express.static(distPath));

// Unknown API routes are JSON 404s, not the SPA's HTML.
app.use("/api", (req, res) => res.status(404).json({ message: "Not found" }));

app.get("*", (req, res) => {
  const indexPath = path.join(distPath, "index.html");
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res
      .status(404)
      .send("Frontend build not found. Please run 'npm run build'.");
  }
});

const server = app.listen(PORT, "0.0.0.0", () =>
  console.log(`Server listening on http://0.0.0.0:${PORT}`),
);
attachTerminal(server);
attachSsh(server);
startUptimeMonitor();
startScheduler();
startMountWatch();
