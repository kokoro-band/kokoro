import { useEffect, useState } from "react"

import { renderStore, type RenderStore } from "./render-store"
import { useObjectUrl } from "./use-object-url"

export function useProjectCover(
  projectId: string,
  store: RenderStore = renderStore
) {
  const [cover, setCover] = useState<{
    projectId: string
    blob: Blob | null
  } | null>(null)
  useEffect(() => {
    let revision = 0
    const refresh = async () => {
      const request = ++revision
      const blob = await store
        .getCover(projectId)
        .then((id) => (id ? store.getRenderThumbnail(id) : null))
        .catch(() => null)
      if (request === revision) setCover({ projectId, blob })
    }
    const unsubscribe = store.subscribe(() => void refresh())
    void refresh()
    return () => {
      revision++
      unsubscribe()
    }
  }, [projectId, store])
  return useObjectUrl(cover?.projectId === projectId ? cover.blob : null)
}
