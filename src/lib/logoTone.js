import { useEffect, useState } from "react"

// Logos that are nearly the same colour as the page (a black logo on a dark
// theme, a white one on the light theme) disappear. This measures how bright a
// logo is, and the caller puts a contrasting plate behind it when needed.

const cache = new Map()

export function logoBrightness(url) {
  if (cache.has(url)) return cache.get(url)
  const job = new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
      try {
        const size = 32
        const canvas = document.createElement("canvas")
        canvas.width = canvas.height = size
        const ctx = canvas.getContext("2d", { willReadFrequently: true })
        ctx.drawImage(img, 0, 0, size, size)
        const px = ctx.getImageData(0, 0, size, size).data
        let sum = 0
        let weight = 0
        for (let i = 0; i < px.length; i += 4) {
          const a = px[i + 3] / 255
          if (a < 0.2) continue
          sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255 * a
          weight += a
        }
        resolve(weight > 5 ? sum / weight : null)
      } catch {
        resolve(null) // image host did not allow reading pixels
      }
    }
    img.onerror = () => resolve(null)
    img.src = url
  })
  cache.set(url, job)
  return job
}

const isLightTheme = () => document.documentElement.classList.contains("light")

function useLightTheme() {
  const [light, setLight] = useState(isLightTheme)
  useEffect(() => {
    const watch = new MutationObserver(() => setLight(isLightTheme()))
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => watch.disconnect()
  }, [])
  return light
}

// Style for a plate behind the logo, or undefined when the logo already stands out.
export function useLogoPlate(url) {
  const light = useLightTheme()
  const [tone, setTone] = useState(null)
  useEffect(() => {
    let live = true
    setTone(null)
    if (url) logoBrightness(url).then((b) => live && setTone(b))
    return () => { live = false }
  }, [url])
  if (tone == null) return undefined
  const pageBrightness = light ? 0.97 : 0.05
  if (Math.abs(tone - pageBrightness) > 0.3) return undefined
  const color = light ? "#1f2025" : "#ececf0"
  return { background: color, border: `0.3rem solid ${color}`, borderRadius: "22%" }
}
