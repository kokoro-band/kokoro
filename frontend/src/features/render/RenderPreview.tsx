import { useEffect, useState } from "react"

import type { Project } from "../studio/types"
import { type RenderSettings } from "./render-math"
import { renderShot } from "./render-shot"
import { useObjectUrl } from "./use-object-url"

export function RenderPreview({
  project,
  settings,
  paused,
}: {
  project: Project
  settings: RenderSettings
  paused: boolean
}) {
  const [preview, setPreview] = useState<Blob | null>(null)
  const [error, setError] = useState(false)
  const url = useObjectUrl(preview)
  useEffect(() => {
    if (paused) return
    const controller = new AbortController()
    const { signal } = controller
    const [width, height] =
      settings.view === "panorama"
        ? [448, 224]
        : settings.aspect.split(":").map(Number)
    const scale = 448 / Math.max(width, height)
    const timer = window.setTimeout(() => {
      renderShot(
        project,
        { ...settings, resolution: "standard", quality: "빠르게" },
        {
          signal,
          size: {
            width: Math.round(width * scale),
            height: Math.round(height * scale),
          },
        }
      )
        .then((blob) => {
          if (signal.aborted) return
          setPreview(blob)
          setError(false)
        })
        .catch(() => {
          if (!signal.aborted) setError(true)
        })
    }, 180)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [project, settings, paused])

  return (
    <div className="render-preview" aria-busy={!url && !error}>
      {url ? (
        <img src={url} alt="렌더샷 미리보기" />
      ) : (
        <p>
          {error
            ? "미리보기를 만들지 못했어요."
            : "미리보기를 준비하고 있어요."}
        </p>
      )}
    </div>
  )
}
