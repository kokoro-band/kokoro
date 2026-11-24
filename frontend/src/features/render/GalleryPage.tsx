import { PageHeader } from "@/components/kokoro/PageHeader"
import { RenderGallery } from "./RenderGallery"

import type { RenderStore } from "./render-store"

export function GalleryPage({ store }: { store?: RenderStore }) {
  return (
    <div className="home-page render-gallery-page">
      <PageHeader
        title="렌더 갤러리"
        description="프로젝트에서 찍은 렌더샷을 모아 봐요. 렌더샷은 이 브라우저에만 저장돼요."
      />
      <RenderGallery store={store} />
    </div>
  )
}
