// Network cards that carry real traffic. Loopback, Docker's bridges and
// virtual pairs, and VPN tunnels are left out: the same bytes already pass
// through the physical card (a Tailscale stream is counted once, as it leaves
// the machine), so adding them would count everything twice or more.
const VIRTUAL = /^(lo|docker|veth|br-|virbr|tailscale|ts\d|wg|tun|tap|dummy|cni|flannel|kube|zt)/i;

export function sumPhysical(stats) {
  const real = (Array.isArray(stats) ? stats : []).filter((n) => n?.iface && !VIRTUAL.test(n.iface));
  const rx = real.reduce((a, n) => a + (Number(n.rx_sec) || 0), 0);
  const tx = real.reduce((a, n) => a + (Number(n.tx_sec) || 0), 0);
  return { rx, tx, ifaces: real.map((n) => n.iface) };
}
