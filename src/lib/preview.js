import { createContext, useContext } from "react"

// Set while a page is drawn as the sideways-swipe preview. Previews must not touch
// the shell (page count, floating + actions, swipe tabs) or navigate.
export const PreviewContext = createContext(null)
export const usePreview = () => useContext(PreviewContext)
