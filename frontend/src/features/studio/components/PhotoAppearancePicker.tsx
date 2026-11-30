import { Type } from "@/components/kokoro/Type"
import type { PhotoBox } from "../photo-measure"
import type { CatalogItem } from "../types"
import { FurnitureThumb } from "./FurnitureThumb"

export function PhotoAppearancePicker({
  source,
  candidates,
  selectedId,
  onSelect,
}: {
  source?: { url: string; box: PhotoBox; imageRatio: number }
  candidates: CatalogItem[]
  selectedId?: string
  onSelect: (id: string | undefined) => void
}) {
  const activeId = selectedId ?? candidates[0]?.id
  return (
    <section className="photo-appearance" aria-label="가구 외형 비교">
      <Type as="p" variant="label">
        외형 비교
      </Type>
      <div className="photo-appearance-compare">
        {source && <PhotoCrop {...source} />}
        {candidates.length ? (
          <div
            className="photo-appearance-options"
            role="group"
            aria-label="가구 외형 후보"
          >
            {candidates.map((model, index) => (
              <button
                key={model.id}
                type="button"
                className="photo-appearance-option"
                aria-pressed={activeId === model.id}
                onClick={() => onSelect(index === 0 ? undefined : model.id)}
              >
                <FurnitureThumb
                  catalogId={model.id}
                  category={model.category}
                  color={model.color}
                />
                <span>{model.name}</span>
                {index === 0 && (
                  <span className="photo-appearance-recommendation">
                    치수 추천
                  </span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <Type as="p" variant="description">
            가구 종류를 고르면 비교할 외형이 표시돼요.
          </Type>
        )}
      </div>
    </section>
  )
}

function PhotoCrop({
  url,
  box: [x0, y0, x1, y1],
  imageRatio,
}: {
  url: string
  box: PhotoBox
  imageRatio: number
}) {
  const width = x1 - x0
  const height = y1 - y0
  const cropRatio = (imageRatio * width) / height
  return (
    <figure className="photo-appearance-source">
      <div
        className="photo-appearance-crop"
        style={{
          aspectRatio: cropRatio,
          width: Math.min(108, 104 * cropRatio),
        }}
      >
        <img
          src={url}
          alt="사진에서 선택한 가구 영역"
          draggable={false}
          style={{
            width: `${100 / width}%`,
            height: `${100 / height}%`,
            left: `${(-100 * x0) / width}%`,
            top: `${(-100 * y0) / height}%`,
          }}
        />
      </div>
      <figcaption>내 사진</figcaption>
    </figure>
  )
}
