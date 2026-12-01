import { useRef, useState, type RefObject } from "react"
import {
  IconSquare2StackedLine,
  IconTrashcanLine,
  IconXmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon, PrefixIcon } from "@seed-design/react"
import { LockKeyhole, LockKeyholeOpen } from "lucide-react"
import { Slider } from "seed-design/ui/slider"
import { Callout } from "seed-design/ui/callout"
import { Type } from "@/components/kokoro/Type"
import { catalog } from "@/features/studio/data"
import { formatPrice } from "@/features/studio/format"
import {
  customFurnitureId,
  type Furniture,
  type FurnitureSize,
} from "@/features/studio/types"

import type { FurnitureArray } from "../furniture-motion"
import { kallaxColorOptions } from "../kallax-color-options"
import { FurnitureSizeEditor } from "./FurnitureSizeEditor"
import { FurnitureArrayForm } from "./FurnitureArrayForm"
import { FurnitureMirrorButtons } from "./FurnitureMirrorButtons"
import { FurnitureRoomMenu } from "./FurnitureRoomMenu"
import { ProductSources } from "./ProductSources"
import { FurnitureThumb } from "./FurnitureThumb"
import { MeterField } from "./MeterField"

export function FurnitureInspector({
  selected,
  bounds,
  onEditPhotoFurniture,
  onPlace,
  onPreview,
  onCommitPreview,
  onDuplicate,
  onFlip,
  onKallaxColorChange,
  onArray,
  onDelete,
  onToggleLock,
  onHide,
  onClose,
  issue,
  roomName,
  moveTargets = [],
  onMoveToRoom,
  copyTargets,
  copyRoomButton,
  onCopyToRoom,
  menuContainer,
}: {
  onEditPhotoFurniture?: (
    size: FurnitureSize,
    modelCatalogId?: string
  ) => string | null
  selected: Furniture
  bounds: { width: number; depth: number }
  /** 입력한 위치로 옮기고, 집 경계에 맞췄다면 true를 돌려줍니다. */
  onPlace: (update: { x?: number; z?: number }) => boolean
  onPreview: (update: Partial<Furniture>) => void
  onCommitPreview: () => void
  onDuplicate: () => void
  onFlip: (axis: "flipX" | "flipZ") => void
  onKallaxColorChange: (catalogId: string) => void
  onArray: (options: FurnitureArray) => string | null
  onDelete: () => void
  onToggleLock: () => void
  onHide?: () => void
  onClose?: () => void
  issue?: string
  roomName?: string
  /** 이 가구를 옮길 수 있는 다른 방들. */
  moveTargets?: { index: number; name: string }[]
  onMoveToRoom?: (index: number) => void
  copyTargets: { index: number; name: string }[]
  onCopyToRoom: (index: number) => void
  copyRoomButton: RefObject<HTMLButtonElement | null>
  /** 모달 시트 안에서는 메뉴도 시트 안에 그려야 보조기기가 읽을 수 있어요. */
  menuContainer?: RefObject<HTMLElement | null>
}) {
  const item = catalog.find((entry) => entry.id === selected.catalogId)
  const colors = kallaxColorOptions(selected.catalogId)
  const [arrayOpen, setArrayOpen] = useState(false)
  const arrayButton = useRef<HTMLButtonElement>(null)
  const [adjusted, setAdjusted] = useState(false)
  const place = (update: { x?: number; z?: number }) =>
    setAdjusted(onPlace(update))

  if (arrayOpen)
    return (
      <FurnitureArrayForm
        name={selected.name}
        onApply={onArray}
        onClose={() => {
          setArrayOpen(false)
          requestAnimationFrame(() => arrayButton.current?.focus())
        }}
      />
    )
  return (
    <div className="inspector-form">
      <header className="inspector-identity">
        <FurnitureThumb
          catalogId={selected.catalogId}
          category={selected.category}
          color={selected.color}
          size="large"
        />
        <div className="inspector-identity-text">
          <Type variant="title" as="h2" maxLines={2} title={selected.name}>
            {selected.name}
          </Type>
          {item ? (
            <>
              <Type variant="label" numeric>
                {formatPrice(item.price)}
              </Type>
              <Type variant="caption" numeric>
                가로 × 깊이 {item.width} × {item.depth} m
              </Type>
            </>
          ) : selected.size ? (
            <Type variant="caption" numeric>
              직접 추가 ·{" "}
              {[selected.size.width, selected.size.depth, selected.size.height]
                .map((side) => Math.round(side * 100))
                .join(" × ")}{" "}
              cm
            </Type>
          ) : (
            <Type variant="caption">{selected.category}</Type>
          )}
        </div>
        {onClose && (
          <ActionButton
            variant="ghost"
            size="small"
            layout="iconOnly"
            aria-label="선택 해제"
            onClick={onClose}
          >
            <Icon svg={<IconXmarkLine />} size="x4" />
          </ActionButton>
        )}
      </header>

      {selected.catalogId === customFurnitureId &&
        selected.size &&
        !selected.locked &&
        onEditPhotoFurniture && (
          <FurnitureSizeEditor
            key={selected.id}
            size={selected.size}
            category={selected.category}
            modelCatalogId={selected.modelCatalogId}
            onApply={onEditPhotoFurniture}
          />
        )}
      {colors.length > 0 && (
        <section className="inspector-section" aria-label="색상 옵션">
          <Type variant="heading" as="h3">
            색상
          </Type>
          <div className="field-pair">
            {colors.map(({ label, item: color }) => {
              const current = color.id === selected.catalogId
              return (
                <ActionButton
                  key={color.id}
                  size="small"
                  variant={current ? "neutralSolid" : "neutralWeak"}
                  aria-pressed={current}
                  disabled={selected.locked}
                  onClick={() => onKallaxColorChange(color.id)}
                >
                  {label}
                </ActionButton>
              )
            })}
          </div>
        </section>
      )}

      {item?.commerce && (
        <details className="inspector-product-info">
          <summary>
            <Type variant="label">상품 정보</Type>
          </summary>
          <ProductSources product={item.commerce} />
        </details>
      )}

      {roomName && (
        <section className="inspector-room" aria-label="가구가 있는 방">
          <div className="inspector-room-name">
            <Type variant="caption">가구가 있는 방</Type>
            <Type variant="heading" title={roomName} maxLines={1}>
              {roomName}
            </Type>
          </div>
          {!selected.locked && moveTargets.length > 0 && onMoveToRoom && (
            <FurnitureRoomMenu
              targets={moveTargets}
              onChoose={onMoveToRoom}
              menuContainer={menuContainer}
            />
          )}
          {copyTargets.length > 0 && (
            <FurnitureRoomMenu
              action="copy"
              triggerRef={copyRoomButton}
              targets={copyTargets}
              onChoose={onCopyToRoom}
              menuContainer={menuContainer}
            />
          )}
        </section>
      )}

      {onHide && (
        <ActionButton variant="neutralWeak" size="small" onClick={onHide}>
          편집 보기에서 숨기기
        </ActionButton>
      )}
      {issue && (
        <div className="placement-issue-detail">
          <Callout
            tone="critical"
            title="배치 확인 필요"
            description={`${issue} 아래 위치와 방향을 바꾸거나 가구를 빼 주세요. 수정 중에도 저장돼요.`}
          />
        </div>
      )}

      <section className="inspector-section" aria-labelledby="position-title">
        <div className="inspector-section-heading">
          <Type variant="heading" as="h3" id="position-title">
            위치
          </Type>
          <ActionButton
            variant="neutralWeak"
            size="small"
            onClick={onToggleLock}
          >
            {selected.locked ? (
              <LockKeyholeOpen size={16} aria-hidden />
            ) : (
              <LockKeyhole size={16} aria-hidden />
            )}
            {selected.locked ? "위치 잠금 해제" : "위치 잠금"}
          </ActionButton>
        </div>
        {selected.locked ? (
          <Type variant="description" as="p">
            위치가 잠겨 있어요. 옮기거나 돌리거나 빼려면 잠금을 풀어 주세요.
          </Type>
        ) : (
          <>
            <div className="field-pair">
              <MeterField
                label="가로"
                value={selected.x}
                max={bounds.width}
                onCommit={(x) => place({ x })}
              />
              <MeterField
                label="세로"
                value={selected.z}
                max={bounds.depth}
                onCommit={(z) => place({ z })}
              />
            </div>
            <Type variant="caption" as="p" role="status">
              {adjusted
                ? "집 바깥 경계에 닿아 들어갈 수 있는 위치에 맞췄어요."
                : "평면도 왼쪽 위 모서리에서 잰 거리예요."}
            </Type>
          </>
        )}
      </section>
      {!selected.locked && (
        <section className="inspector-section" aria-labelledby="rotation-title">
          <div className="inspector-section-heading">
            <Type variant="heading" as="h3" id="rotation-title">
              방향
            </Type>
            <Type variant="label" numeric>
              {selected.rotation}°
            </Type>
          </div>
          <Slider
            min={0}
            max={345}
            step={15}
            values={[selected.rotation]}
            markers={[
              { value: 0, label: "0°" },
              { value: 90, label: "90°" },
              { value: 180, label: "180°" },
              { value: 270, label: "270°" },
            ]}
            getAriaLabel={() => "가구 방향"}
            getAriaValuetext={(value) => `${value}도`}
            hideValueIndicator
            onValuesChange={([rotation]) => onPreview({ rotation })}
            onValuesCommit={onCommitPreview}
            // 키보드로 바꾼 값은 손을 뗄 때 한 번에 기록합니다.
            onKeyUp={onCommitPreview}
          />
        </section>
      )}
      <div
        className="furniture-mirror-options"
        role="group"
        aria-label="가구 반전"
      >
        <FurnitureMirrorButtons item={selected} onFlip={onFlip} />
      </div>
      <footer className="inspector-footer">
        <div className="field-pair">
          <ActionButton
            variant="neutralWeak"
            size="medium"
            onClick={onDuplicate}
          >
            <PrefixIcon svg={<IconSquare2StackedLine />} />
            가구 복사
          </ActionButton>
          <ActionButton
            ref={arrayButton}
            variant="neutralWeak"
            size="medium"
            onClick={() => setArrayOpen(true)}
          >
            배열 배치
          </ActionButton>
        </div>
        <ActionButton
          variant="ghost"
          size="medium"
          color="fg.critical"
          disabled={selected.locked}
          className="inspector-delete"
          onClick={onDelete}
        >
          <PrefixIcon svg={<IconTrashcanLine />} />
          가구 빼기
        </ActionButton>
      </footer>
    </div>
  )
}
