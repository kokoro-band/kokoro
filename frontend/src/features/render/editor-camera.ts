import { createContext } from "react"

import type { CameraPose } from "./render-math"

export const EditorCameraContext = createContext<
  ((reader: (() => CameraPose) | null) => void) | null
>(null)
