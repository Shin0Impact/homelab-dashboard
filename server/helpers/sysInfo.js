import { exec, execFile } from "child_process";
import { promisify } from "util";

export const execAsync = promisify(exec);

// Runs a binary with an argv array and no shell, so arguments are never parsed
// as shell syntax. Use this instead of execAsync whenever part of the command
// comes from a request.
export const execFileAsync = promisify(execFile);

export const formatSize = (gb) =>
  gb >= 1000 ? `${(gb / 1024).toFixed(1)} TB` : `${gb.toFixed(1)} GB`;
