import express from "express";
import { authenticateToken, requireAdmin } from "./auth.js";
import { ACTIONS, readJobs, saveJobs, sanitizeJob, runJob } from "../helpers/scheduler.js";

const router = express.Router();
const admin = [authenticateToken, requireAdmin];

router.get("/schedules", ...admin, (req, res) => res.json({ actions: ACTIONS, jobs: readJobs() }));

router.post("/schedules", ...admin, (req, res) => {
  const jobs = readJobs();
  if (jobs.length >= 50) return res.status(400).json({ message: "Too many scheduled tasks" });
  const { job, error } = sanitizeJob(req.body);
  if (error) return res.status(400).json({ message: error });
  saveJobs([...jobs, job]);
  res.status(201).json(job);
});

router.put("/schedules/:id", ...admin, (req, res) => {
  const jobs = readJobs();
  const i = jobs.findIndex((j) => j.id === req.params.id);
  if (i < 0) return res.status(404).json({ message: "Task not found" });
  const { job, error } = sanitizeJob(req.body, jobs[i]);
  if (error) return res.status(400).json({ message: error });
  jobs[i] = job;
  saveJobs(jobs);
  res.json(job);
});

router.delete("/schedules/:id", ...admin, (req, res) => {
  saveJobs(readJobs().filter((j) => j.id !== req.params.id));
  res.json({ ok: true });
});

router.post("/schedules/:id/run", ...admin, (req, res) => {
  const job = readJobs().find((j) => j.id === req.params.id);
  if (!job) return res.status(404).json({ message: "Task not found" });
  runJob(job, req.user.username).catch(() => {});
  res.status(202).json({ started: true });
});

export default router;
