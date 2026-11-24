import { Skeleton } from "@seed-design/react"
import { useEffect, useRef, useState } from "react"

import { templateToProject } from "../home/templates"
import type { DesignTemplate } from "../home/types"
import { makeThumbnail } from "./render-image"
import { defaultRenderSettings } from "./render-math"
import { renderShot } from "./render-shot"
import { renderStore, type RenderStore } from "./render-store"
import { useObjectUrl } from "./use-object-url"

import { templatePreviewKey } from "./template-preview-key"

let previewQueue = Promise.resolve()

export function TemplateRenderPreview({
  template,
  store = renderStore,
}: {
  template: DesignTemplate
  store?: RenderStore
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [result, setResult] = useState<{
    key: string
    blob: Blob | null
  } | null>(null)
  const key = templatePreviewKey(template)
  const url = useObjectUrl(result?.key === key ? result.blob : null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        let blob = await store.getPreview(key).catch(() => null)
        if (!blob && !signal.aborted) {
          const png = await renderShot(
            templateToProject(template, {
              id: template.id,
              name: template.title,
            }),
            {
              ...defaultRenderSettings(),
              view: "orbit",
              resolution: "FHD",
              preset: "day",
              quality: "빠르게",
            },
            { signal }
          )
          signal.throwIfAborted()
          blob = await makeThumbnail(png)
          await store.savePreview(key, blob).catch(() => {})
        }
        if (!signal.aborted) setResult({ key, blob })
      } catch {
        if (!signal.aborted) setResult({ key, blob: null })
      }
    }
    const enqueue = () => {
      previewQueue = previewQueue.then(load)
    }

    if (typeof IntersectionObserver === "undefined") {
      enqueue()
      return () => controller.abort()
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      enqueue()
    })
    observer.observe(host)
    return () => {
      observer.disconnect()
      controller.abort()
    }
  }, [key, store, template])

  if (result?.key === key && !result.blob) return null
  return (
    <div className="template-render-preview" ref={hostRef} aria-busy={!url}>
      {url ? (
        <img src={url} alt={`${template.title} 조감도`} />
      ) : (
        <Skeleton width="100%" height="100%" />
      )}
    </div>
  )
}
