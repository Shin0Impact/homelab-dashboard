import express from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { JWT_SECRET } from "../config/constants.js";
import {
  getUsers,
  saveUsers,
  StorageCorruptError,
} from "../helpers/storage.js";

export const USERNAME_RE = /^[A-Za-z0-9._-]{3,32}$/;
export const ROLES = ["Admin", "Viewer"];
const BCRYPT_COST = 12;
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);

function signToken(user, expiresIn) {
  return jwt.sign(
    { id: user.id, tv: user.tv || 0 },
    JWT_SECRET,
    { expiresIn, algorithm: "HS256" },
  );
}

function publicUser(u) {
  return { id: u.id, username: u.username, role: u.role };
}

function storageDown(res, err) {
  console.error("[auth]", err.message);
  return res.status(503).json({
    message: "User store is unreadable. Fix or restore server/data/users.json.",
  });
}

const router = express.Router();

// --- Rate limiting ----------------------------------------------------------
// Small in-memory limiter (no new dependency needed): a handful of attempts
// per IP is fine, hammering it is not. Used for both /login and /register.
function createRateLimiter({ windowMs, maxAttempts }) {
  const attempts = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of attempts) {
      if (now - v.firstAttempt > windowMs) attempts.delete(k);
    }
  }, windowMs).unref();
  const limiter = function rateLimiter(req, res, next) {
    const key = req.ip;
    const now = Date.now();
    const entry = attempts.get(key);

    if (!entry || now - entry.firstAttempt > windowMs) {
      attempts.set(key, { count: 1, firstAttempt: now });
      return next();
    }

    if (entry.count >= maxAttempts) {
      const retryAfterSec = Math.ceil(
        (entry.firstAttempt + windowMs - now) / 1000,
      );
      res.setHeader("Retry-After", String(retryAfterSec));
      return res
        .status(429)
        .json({ message: "Too many attempts. Try again later." });
    }

    entry.count += 1;
    next();
  };
  limiter.reset = (key) => attempts.delete(key);
  return limiter;
}

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
});
const registerRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
});

// Lets the frontend show a "create your admin account" screen instead of a
// login form when no account exists yet. No auth needed — that's the point,
// this runs before anyone can log in.
router.get("/setup-status", (req, res) => {
  try {
    res.json({ setupRequired: getUsers().length === 0 });
  } catch (err) {
    // Corrupt user file must NEVER look like "no users yet".
    return storageDown(res, err);
  }
});

// Creates the first (and only, via this route) admin account. Once any user
// exists, this permanently refuses — it's a one-time bootstrap, not an open
// registration endpoint. Whoever reaches this first after a fresh deploy
// becomes the owner, same trade-off most self-hosted apps make (Nextcloud,
// Immich, etc.) — so set this up right after first starting the container.
router.post("/register", registerRateLimiter, async (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ message: "Username and password required" });
  }
  if (!USERNAME_RE.test(username.trim())) {
    return res.status(400).json({
      message: "Username must be 3-32 characters: letters, numbers, . _ -",
    });
  }
  if (password.length < 8 || password.length > 200) {
    return res
      .status(400)
      .json({ message: "Password must be 8-200 characters" });
  }

  try {
    if (getUsers().length > 0) {
      return res.status(403).json({ message: "Setup has already been completed" });
    }
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    // Re-check after the (slow) hash and write synchronously, so two racing
    // requests can't both create an admin.
    if (getUsers().length > 0) {
      return res.status(403).json({ message: "Setup has already been completed" });
    }
    const newUser = {
      id: crypto.randomUUID(),
      username: username.trim(),
      passwordHash,
      role: "Admin",
      tv: 0,
    };
    saveUsers([newUser]);

    res.status(201).json({
      token: signToken(newUser, "30d"),
      user: publicUser(newUser),
    });
  } catch (err) {
    if (err instanceof StorageCorruptError) return storageDown(res, err);
    throw err;
  }
});

router.post("/login", loginRateLimiter, async (req, res) => {
  const { username, password, remember } = req.body || {};

  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ message: "Username and password required" });
  }

  let users;
  try {
    users = getUsers();
  } catch (err) {
    return storageDown(res, err);
  }
  const user = users.find(
    (u) => u.username.toLowerCase() === username.toLowerCase(),
  );

  // Always run one bcrypt compare so response time doesn't reveal whether
  // the username exists.
  const hash = user?.passwordHash || DUMMY_HASH;
  const isMatch = await bcrypt.compare(password, hash);
  if (!user || !isMatch) {
    return res.status(401).json({ message: "Invalid username or password" });
  }

  loginRateLimiter.reset(req.ip);

  // remember = 30 day token, otherwise 12h.
  res.json({
    token: signToken(user, remember ? "30d" : "12h"),
    user: publicUser(user),
  });
});

// Invalidate every token this user has (all devices).
router.post("/logout-all", authenticateToken, (req, res) => {
  const users = getUsers();
  const me = users.find((u) => u.id === req.user.id);
  if (me) {
    me.tv = (me.tv || 0) + 1;
    saveUsers(users);
  }
  res.json({ message: "All sessions signed out" });
});

// Self-service password change (any role). Revokes all other sessions.
router.put("/me/password", authenticateToken, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return res.status(400).json({ message: "Both passwords required" });
  }
  if (newPassword.length < 8 || newPassword.length > 200) {
    return res.status(400).json({ message: "New password must be 8-200 characters" });
  }
  const users = getUsers();
  const me = users.find((u) => u.id === req.user.id);
  if (!me || !(await bcrypt.compare(currentPassword, me.passwordHash))) {
    return res.status(401).json({ message: "Current password is incorrect" });
  }
  me.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
  me.tv = (me.tv || 0) + 1;
  saveUsers(users);
  res.json({ token: signToken(me, "30d"), message: "Password updated" });
});

export function authenticateToken(req, res, next) {
  const header = req.headers["authorization"] || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Access token required" });

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    // Expired and invalid are both 401 so the client drops to login.
    return res.status(401).json({ message: "Invalid or expired token" });
  }

  // Role and validity come from the stored user, not the token: deleting,
  // demoting or changing the password of a user takes effect immediately.
  let user;
  try {
    user = getUsers().find((u) => u.id === payload.id);
  } catch (err) {
    return storageDown(res, err);
  }
  if (!user || (user.tv || 0) !== (payload.tv || 0)) {
    return res.status(401).json({ message: "Session no longer valid" });
  }
  req.user = publicUser(user);
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "Admin") {
    return res.status(403).json({ message: "Admin privileges required" });
  }
  next();
}

export default router;
