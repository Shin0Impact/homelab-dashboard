// Keeps the browser-tab icon in step with the chosen accent colour. The icon
// also swaps its tile between dark and light with the browser's own setting.
export function applyFavicon() {
  const css = getComputedStyle(document.documentElement)
  const c = css.getPropertyValue("--accent-c").trim() || "0.1"
  const h = css.getPropertyValue("--accent-h").trim() || "178"
  const dark = `oklch(0.8 ${c} ${h})`
  const light = `oklch(0.52 ${c} ${h})`
  let rects = ""
  for (const y of [42, 59, 76]) {
    rects += `<rect class="u" x="16" y="${y}" width="68" height="14" rx="4" stroke-width="1.5"/><circle class="l" cx="26" cy="${y + 7}" r="3"/><rect class="n" x="42" y="${y + 5.5}" width="30" height="3" rx="1.5"/>`
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>` +
    `.t{fill:#2a2622}.r{stroke:${dark}}.u{fill:#3a352f;stroke:#e6e1d8}.l{fill:${dark}}.n{fill:#6b645a}` +
    `@media (prefers-color-scheme:light){.t{fill:#ece7dd}.r{stroke:${light}}.u{fill:#fff;stroke:#2a2622}.l{fill:${light}}.n{fill:#b8b0a2}}` +
    `</style><rect class="t" width="100" height="100" rx="22"/>` +
    `<path class="r" d="M14 36 L50 12 L86 36" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>${rects}</svg>`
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
