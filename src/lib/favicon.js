// Keeps the browser-tab icon in step with the chosen accent colour. The icon
// keeps only big shapes (roof, bars, lights) so it stays clean at 16px, and flips between
// light and dark bars with the browser's own setting.
export function applyFavicon() {
  const css = getComputedStyle(document.documentElement)
  const c = css.getPropertyValue("--accent-c").trim() || "0.1"
  const h = css.getPropertyValue("--accent-h").trim() || "178"
  const dark = `oklch(0.8 ${c} ${h})`
  const light = `oklch(0.52 ${c} ${h})`
  let bars = ""
  for (const y of [42, 59, 76]) bars += `<rect class="b" x="16" y="${y}" width="68" height="14" rx="4"/><circle class="d" cx="27" cy="${y + 7}" r="5.5"/>`
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 6 84 88"><style>` +
    `.r{stroke:${dark}}.d{fill:${dark}}.b{fill:#e6e1d8}@media (prefers-color-scheme:light){.r{stroke:${light};stroke-width:11}.d{fill:${light}}.b{fill:#1f1c18;stroke:#1f1c18;stroke-width:1.4}}` +
    `</style><path class="r" d="M14 36 L50 12 L86 36" fill="none" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>${bars}</svg>`
  const href = `data:image/svg+xml,${encodeURIComponent(svg)}`
  let link = document.querySelector('link[rel="icon"][type="image/svg+xml"]')
  if (!link) {
    link = document.createElement("link")
    link.rel = "icon"
    link.type = "image/svg+xml"
    document.head.appendChild(link)
  }
  link.href = href
}
