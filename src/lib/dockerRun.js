// Turns a `docker run ...` command into a compose.yaml. Handles the flags
// people actually use; anything it doesn't understand is reported so nothing
// is silently dropped.

export function tokenize(input) {
  const text = input.replace(/\\\r?\n/g, " ").replace(/\^\r?\n/g, " "); // bash and cmd line continuations
  const out = [];
  let cur = "";
  let quote = null;
  let has = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === "\\" && quote === '"' && /["\\$`]/.test(text[i + 1] || "")) cur += text[++i];
      else cur += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      has = true;
    } else if (/\s/.test(c)) {
      if (cur || has) out.push(cur);
      cur = "";
      has = false;
    } else if (c === "\\" && i + 1 < text.length) {
      cur += text[++i];
    } else cur += c;
  }
  if (cur || has) out.push(cur);
  return out;
}

const NO_VALUE = new Set(["-d", "--detach", "--rm", "-i", "--interactive", "-t", "--tty", "-it", "-dit", "-di", "-dt", "--init", "--read-only", "--privileged", "--no-healthcheck", "--sig-proxy=false", "-P", "--publish-all"]);
const IGNORED = new Set(["--pull", "--platform", "--log-driver", "--log-opt", "--stop-timeout", "--stop-signal", "--pid", "--ipc", "--cgroupns", "--runtime", "--detach-keys"]);

const q = (s) => {
  s = String(s);
  return /^[\w./:@%+=,-]+$/.test(s) && !/^(true|false|yes|no|null|on|off|\d+(\.\d+)?)$/i.test(s) && !s.includes(": ") ? s : JSON.stringify(s);
};

export function dockerRunToCompose(command) {
  const warnings = [];
  let tokens = tokenize(command.trim());
  while (tokens[0] === "sudo") tokens.shift();
  if (tokens[0] === "docker") tokens.shift();
  if (tokens[0] === "container") tokens.shift();
  if (tokens[0] !== "run") throw new Error('That does not start with "docker run".');
  tokens.shift();

  const svc = { ports: [], volumes: [], environment: [], env_file: [], labels: [], cap_add: [], cap_drop: [], devices: [], extra_hosts: [], dns: [], group_add: [], security_opt: [], tmpfs: [] };
  let name = "";
  let image = "";
  let rest = [];

  for (let i = 0; i < tokens.length; i++) {
    let t = tokens[i];
    if (!t.startsWith("-") || t === "-") { image = t; rest = tokens.slice(i + 1); break; }
    let val;
    if (t.startsWith("--") && t.includes("=")) { val = t.slice(t.indexOf("=") + 1); t = t.slice(0, t.indexOf("=")); }
    const next = () => (val !== undefined ? val : tokens[++i]);

    // Short flags glued to their value: -p8080:80, -v/a:/b, -eKEY=1
    const glued = /^-([pvelhmuw])(.+)$/.exec(t);
    if (glued && !NO_VALUE.has(t) && t.length > 2 && !t.startsWith("--")) { t = `-${glued[1]}`; val = glued[2]; }

    if (NO_VALUE.has(t)) {
      if (t === "--privileged") svc.privileged = true;
      else if (t === "--init") svc.init = true;
      else if (t === "--read-only") svc.read_only = true;
      else if (t === "-P" || t === "--publish-all") warnings.push("-P (publish all ports) has no compose equivalent; list the ports you need.");
    } else if (t === "--name") name = next();
    else if (t === "-p" || t === "--publish") svc.ports.push(next());
    else if (t === "-v" || t === "--volume") svc.volumes.push(next());
    else if (t === "--mount") warnings.push(`--mount ${next()} was not converted; use the volumes: syntax.`);
    else if (t === "-e" || t === "--env") svc.environment.push(next());
    else if (t === "--env-file") svc.env_file.push(next());
    else if (t === "--restart") svc.restart = next();
    else if (t === "--network" || t === "--net") svc.network_mode = next();
    else if (t === "-h" || t === "--hostname") svc.hostname = next();
    else if (t === "-u" || t === "--user") svc.user = next();
    else if (t === "-w" || t === "--workdir") svc.working_dir = next();
    else if (t === "-l" || t === "--label") svc.labels.push(next());
    else if (t === "--entrypoint") svc.entrypoint = next();
    else if (t === "--cap-add") svc.cap_add.push(next());
    else if (t === "--cap-drop") svc.cap_drop.push(next());
    else if (t === "--device") svc.devices.push(next());
    else if (t === "--add-host") svc.extra_hosts.push(next());
    else if (t === "--dns") svc.dns.push(next());
    else if (t === "--group-add") svc.group_add.push(next());
    else if (t === "--security-opt") svc.security_opt.push(next());
    else if (t === "--tmpfs") svc.tmpfs.push(next());
    else if (t === "-m" || t === "--memory") svc.mem_limit = next();
    else if (t === "--cpus") svc.cpus = next();
    else if (t === "--shm-size") svc.shm_size = next();
    else if (t === "--health-cmd") (svc.healthcheck ||= {}).test = ["CMD-SHELL", next()];
    else if (t === "--health-interval") (svc.healthcheck ||= {}).interval = next();
    else if (IGNORED.has(t)) { next(); }
    else {
      warnings.push(`${t} was not converted.`);
      if (val === undefined && tokens[i + 1] && !tokens[i + 1].startsWith("-") && tokens[i + 1] !== image) {
        // can't know whether it takes a value; leave the next token alone
      }
    }
  }
  if (!image) throw new Error("No image found in that command.");

  const svcName = (name || image.split("/").pop().split(":")[0]).toLowerCase().replace(/[^a-z0-9_-]/g, "-") || "app";
  const L = [];
  // Ports are always quoted: unquoted 22:22 is read as a base-60 number by some YAML parsers.
  const list = (key, arr) => { if (arr.length) { L.push(`    ${key}:`); arr.forEach((v) => L.push(`      - ${key === "ports" ? JSON.stringify(v) : q(v)}`)); } };

  L.push("services:", `  ${svcName}:`, `    image: ${q(image)}`);
  if (name) L.push(`    container_name: ${q(name)}`);
  if (svc.restart) L.push(`    restart: ${q(svc.restart)}`);
  if (svc.network_mode) L.push(`    network_mode: ${q(svc.network_mode)}`);
  if (svc.hostname) L.push(`    hostname: ${q(svc.hostname)}`);
  if (svc.user) L.push(`    user: ${q(svc.user)}`);
  if (svc.working_dir) L.push(`    working_dir: ${q(svc.working_dir)}`);
  if (svc.privileged) L.push("    privileged: true");
  if (svc.init) L.push("    init: true");
  if (svc.read_only) L.push("    read_only: true");
  if (svc.entrypoint) L.push(`    entrypoint: ${q(svc.entrypoint)}`);
  if (rest.length) { L.push("    command:"); rest.forEach((v) => L.push(`      - ${q(v)}`)); }
  if (svc.network_mode === "host" && svc.ports.length) warnings.push("Ports are ignored with host networking, so they were dropped.");
  else list("ports", svc.ports);
  list("volumes", svc.volumes);
  list("environment", svc.environment);
  list("env_file", svc.env_file);
  list("labels", svc.labels);
  list("cap_add", svc.cap_add);
  list("cap_drop", svc.cap_drop);
  list("devices", svc.devices);
  list("extra_hosts", svc.extra_hosts);
  list("dns", svc.dns);
  list("group_add", svc.group_add);
  list("security_opt", svc.security_opt);
  list("tmpfs", svc.tmpfs);
  if (svc.mem_limit) L.push(`    mem_limit: ${q(svc.mem_limit)}`);
  if (svc.cpus) L.push(`    cpus: ${q(svc.cpus)}`);
  if (svc.shm_size) L.push(`    shm_size: ${q(svc.shm_size)}`);
  if (svc.healthcheck?.test) {
    L.push("    healthcheck:", `      test: [${svc.healthcheck.test.map(q).join(", ")}]`);
    if (svc.healthcheck.interval) L.push(`      interval: ${q(svc.healthcheck.interval)}`);
  }

  return { yaml: L.join("\n") + "\n", name: svcName, warnings };
}
