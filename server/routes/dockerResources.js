import express from "express";
import { docker } from "../helpers/dockerUtils.js";
import { authenticateToken, requireAdmin } from "./auth.js";
import { listImages, listVolumes, listNetworks, removeUnusedVolumes, pruneImages, pruneNetworks } from "../helpers/dockerResources.js";

const router = express.Router();
router.use("/docker", authenticateToken, requireAdmin);

const IMAGE_RE = /^(sha256:)?[a-f0-9]{12,64}$/;
const NETWORK_RE = /^[a-f0-9]{12,64}$/;
const VOLUME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,254}$/;

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const code = err.statusCode;
    if (code === 409) return res.status(409).json({ message: "It is still in use. Stop or remove what uses it first." });
    if (code === 404) return res.status(404).json({ message: "Not found" });
    console.error("[docker]", err.message);
    res.status(500).json({ message: "Docker did not answer." });
  }
};

router.get("/docker/images", wrap(async (req, res) => res.json(await listImages())));
router.get("/docker/volumes", wrap(async (req, res) => res.json(await listVolumes())));
router.get("/docker/networks", wrap(async (req, res) => res.json(await listNetworks())));

router.post("/docker/images/prune", wrap(async (req, res) => res.json(await pruneImages(req.body?.all === true))));
router.post("/docker/networks/prune", wrap(async (req, res) => res.json(await pruneNetworks())));
router.post("/docker/volumes/remove-unused", wrap(async (req, res) => {
  const names = Array.isArray(req.body?.names) ? req.body.names.filter((n) => typeof n === "string" && VOLUME_RE.test(n)) : [];
  if (!names.length) return res.status(400).json({ message: "No volumes listed." });
  res.json(await removeUnusedVolumes(names));
}));

router.delete("/docker/images/:id", wrap(async (req, res) => {
  if (!IMAGE_RE.test(req.params.id)) return res.status(400).json({ message: "Bad image id" });
  await docker.getImage(req.params.id).remove({ force: false });
  res.json({ success: true });
}));
router.delete("/docker/volumes/:name", wrap(async (req, res) => {
  if (!VOLUME_RE.test(req.params.name)) return res.status(400).json({ message: "Bad volume name" });
  await docker.getVolume(req.params.name).remove();
  res.json({ success: true });
}));
router.delete("/docker/networks/:id", wrap(async (req, res) => {
  if (!NETWORK_RE.test(req.params.id)) return res.status(400).json({ message: "Bad network id" });
  await docker.getNetwork(req.params.id).remove();
  res.json({ success: true });
}));

export default router;
