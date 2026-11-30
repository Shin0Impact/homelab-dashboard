// Builds the shell commands for pooling and preparing drives. The dashboard
// never runs these: they are shown for the owner to copy and run on the host.
// Every value is checked against a strict pattern first, so nothing typed into a
// field can add a second command to what gets copied.

const PATH = /^\/[A-Za-z0-9_.\-/]{1,120}$/
const SIZE = /^\d{1,4}[MGT]$/
const LABEL = /^[A-Za-z0-9_-]{1,16}$/
const DEVICE = /^\/dev\/(sd[a-z]{1,2}|vd[a-z]{1,2}|nvme\d{1,2}n\d{1,2})$/

export const POLICIES = {
  mfs: { label: "Balanced", detail: "New files go to the disk with the most free space" },
  ff: { label: "Fill one disk first", detail: "Uses the first disk until it is full, then the next. Keeps the other disks asleep" },
  epmfs: { label: "Keep folders together", detail: "New files go where their folder already is, otherwise the disk with the most free space" },
}

const clean = (p) => String(p || "").trim().replace(/\/+$/, "")

export function poolCommands({ branches, poolPath, policy = "mfs", minFree = "50G" }) {
  const list = [...new Set((branches || []).map(clean).filter(Boolean))]
  const pool = clean(poolPath)
  if (list.length < 2) return { error: "Pick at least two disks or folders to pool." }
  for (const b of list) if (!PATH.test(b)) return { error: `"${b}" is not a plain folder path. Use letters, numbers, dashes and underscores.` }
  if (!PATH.test(pool)) return { error: "Enter the folder where the pool should appear, such as /mnt/pool." }
  if (list.includes(pool) || list.some((b) => pool.startsWith(b + "/") || b.startsWith(pool + "/"))) return { error: "The pool folder cannot be inside one of its disks." }
  if (!Object.hasOwn(POLICIES, policy)) return { error: "Unknown placement rule." }
  if (!SIZE.test(minFree)) return { error: "Reserved space looks like 50G or 500M." }

  const opts = ["defaults", "allow_other", "use_ino", "cache.files=off", "moveonenospc=true", "dropcacheonclose=true", `category.create=${policy}`, `minfreespace=${minFree}`, "fsname=mergerfs"].join(",")
  const fstab = `${list.join(":")} ${pool} fuse.mergerfs ${opts} 0 0`
  return {
    fstab,
    steps: [
      { title: "Install mergerfs", command: "sudo apt install -y mergerfs" },
      { title: "Create the pool folder", command: `sudo mkdir -p ${pool}` },
      { title: "Make it mount at boot", command: `echo '${fstab}' | sudo tee -a /etc/fstab` },
      { title: "Mount it now", command: `sudo systemctl daemon-reload && sudo mount ${pool}` },
      { title: "Check it", command: `df -h ${pool}` },
    ],
    notes: [
      "Files already on each disk stay where they are and show up in the pool straight away.",
      `Point STORAGE_DIR in the dashboard's .env at ${pool}, then restart its stack so the file manager sees the whole pool.`,
      "Restart any app that should see the pool, because a container only picks up a mount that existed when it started.",
    ],
  }
}

export function driveCommands({ device, label, mountPath }) {
  const dev = String(device || "").trim()
  const mount = clean(mountPath)
  const name = String(label || "").trim()
  if (!DEVICE.test(dev)) return { error: "Enter the drive as /dev/sdb or /dev/nvme1n1, not a partition." }
  if (!LABEL.test(name)) return { error: "Give the drive a short name using letters, numbers, dashes or underscores." }
  if (!PATH.test(mount)) return { error: "Enter where it should be mounted, such as /mnt/disk2." }
  const part = /\d$/.test(dev) ? `${dev}p1` : `${dev}1`
  return {
    warning: `This erases everything on ${dev}. Run the first command and check the size and model match the drive you mean before going on.`,
    steps: [
      { title: "Check it is the right drive", command: "lsblk -o NAME,SIZE,MODEL,FSTYPE,MOUNTPOINT" },
      { title: "Erase it and make one partition", command: `sudo parted -s ${dev} mklabel gpt mkpart primary ext4 0% 100%` },
      { title: "Format it", command: `sudo mkfs.ext4 -L ${name} ${part}` },
      { title: "Create the folder", command: `sudo mkdir -p ${mount}` },
      { title: "Mount it at boot, by its ID", command: `echo "UUID=$(sudo blkid -s UUID -o value ${part}) ${mount} ext4 defaults,nofail 0 2" | sudo tee -a /etc/fstab` },
      { title: "Mount it now", command: `sudo systemctl daemon-reload && sudo mount ${mount}` },
    ],
  }
}
