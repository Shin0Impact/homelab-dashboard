import express from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { authenticateToken, requireAdmin, USERNAME_RE, ROLES } from "./auth.js";
import { getUsers, saveUsers } from "../helpers/storage.js";

const router = express.Router();

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;
const BCRYPT_COST = 12;

router.get("/", authenticateToken, requireAdmin, (req, res) => {
  const users = getUsers();
  const safeUsers = users.map(({ passwordHash, ...u }) => u);
  res.json(safeUsers);
});

router.post("/", authenticateToken, requireAdmin, async (req, res) => {
  const { username: rawName, password, role } = req.body || {};
  const username = typeof rawName === "string" ? rawName.trim() : "";

  if (!USERNAME_RE.test(username) || typeof password !== "string") {
    return res.status(400).json({
      message: "Username must be 3-32 characters: letters, numbers, . _ -",
    });
  }
  if (role !== undefined && !ROLES.includes(role)) {
    return res.status(400).json({ message: "Role must be Admin or Viewer" });
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return res.status(400).json({
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    });
  }

  const users = getUsers();
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return res.status(400).json({ message: "User already exists" });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  const newUser = {
    id: crypto.randomUUID(),
    username,
    passwordHash,
    role: role || "Viewer",
    tv: 0,
  };

  users.push(newUser);
  saveUsers(users);
  res
    .status(201)
    .json({ id: newUser.id, username: newUser.username, role: newUser.role });
});

router.delete("/:id", authenticateToken, requireAdmin, (req, res) => {
  const { id } = req.params;
  let users = getUsers();

  const userToDelete = users.find((u) => u.id === id);
  if (!userToDelete) {
    return res.status(404).json({ message: "User not found" });
  }

  // Protect the last remaining Admin, whoever they are — not a hardcoded
  // "admin" username. First-run setup lets you pick any username, so a
  // string check here would silently stop protecting the actual owner.
  const adminCount = users.filter((u) => u.role === "Admin").length;
  if (userToDelete.role === "Admin" && adminCount <= 1) {
    return res
      .status(403)
      .json({ message: "Cannot delete the last remaining Admin account" });
  }

  users = users.filter((u) => u.id !== id);
  saveUsers(users);
  res.json({ message: "User deleted" });
});

router.put(
  "/:id/password",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    const { id } = req.params;
    const { newPassword } = req.body;

    if (
      typeof newPassword !== "string" ||
      newPassword.length < MIN_PASSWORD_LENGTH ||
      newPassword.length > MAX_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      });
    }

    const users = getUsers();
    const targetUser = users.find((u) => u.id === id);
    if (!targetUser) {
      return res.status(404).json({ message: "User not found" });
    }

    targetUser.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
    targetUser.tv = (targetUser.tv || 0) + 1; // revoke existing sessions
    saveUsers(users);

    res.json({
      message: `Password for user '${targetUser.username}' updated successfully.`,
    });
  },
);

router.put("/:id/role", authenticateToken, requireAdmin, (req, res) => {
  const { role } = req.body || {};
  if (!ROLES.includes(role)) {
    return res.status(400).json({ message: "Role must be Admin or Viewer" });
  }
  const users = getUsers();
  const target = users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ message: "User not found" });
  if (
    target.role === "Admin" &&
    role !== "Admin" &&
    users.filter((u) => u.role === "Admin").length <= 1
  ) {
    return res
      .status(403)
      .json({ message: "Cannot demote the last remaining Admin" });
  }
  target.role = role;
  target.tv = (target.tv || 0) + 1;
  saveUsers(users);
  res.json({ id: target.id, username: target.username, role: target.role });
});

export default router;
