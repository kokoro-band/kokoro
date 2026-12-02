import { useRef, useState, type RefObject } from "react"
import {
  IconSquare2StackedLine,
  IconTrashcanLine,
  IconXmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon, PrefixIcon } from "@seed-design/react"
import { Slider } from "seed-design/ui/slider"
import { Callout } from "seed-design/ui/callout"
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "seed-design/ui/menu"

import { useLengthUnit } from "@/features/settings/preferences"
import {
  alignActions,
  type SelectionAction,
} from "@/features/editing/furniture-edits"
import { shortcutText } from "../shortcuts"
import { Type } from "@/components/kokoro/Type"
import { catalog } from "@/features/studio/data"
import { formatDimensions, formatPrice } from "@/features/studio/format"
import type { Furniture } from "@/features/studio/types"

import type { FurnitureArray } from "../furniture-motion"
import { FurnitureArrayForm } from "./FurnitureArrayForm"
import { FurnitureRoomMenu } from "./FurnitureRoomMenu"
import { ProductSources } from "./ProductSources"
import { FurnitureThumb } from "./FurnitureThumb"
import { MeterField } from "./MeterField"

export function FurnitureInspector({
  selected,
  selection = [selected],
  canUngroup = false,
  onEdit,
  bounds,
  onPlace,
  onPreview,
  onCommitPreview,
  onDuplicate,
  onArray,
  onDelete,
  onClose,
  issue,
  roomName,
  moveTargets = [],
  onMoveToRoom,
  menuContainer,
}: {
  selected: Furniture
  selection?: Furniture[]
  canUngroup?: boolean
  onEdit?: (action: SelectionAction) => void
  bounds: { width: number; depth: number }
  /** 입력한 위치로 옮기고, 집 경계에 맞췄다면 true를 돌려줍니다. */
  onPlace: (update: { x?: number; z?: number }) => boolean
  onPreview: (update: Partial<Furniture>) => void
  onCommitPreview: () => void
  onDuplicate: () => void
  onArray: (options: FurnitureArray) => string | null
  onDelete: () => void
  onClose?: () => void
  issue?: string
  roomName?: string
  /** 이 가구를 옮길 수 있는 다른 방들. */
  moveTargets?: { index: number; name: string }[]
  onMoveToRoom?: (index: number) => void
  /** 모달 시트 안에서는 메뉴도 시트 안에 그려야 보조기기가 읽을 수 있어요. */
  menuContainer?: RefObject<HTMLElement | null>
}) {
  const unit = useLengthUnit()
  const item = catalog.find((entry) => entry.id === selected.catalogId)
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
  const movable = selection.filter((entry) => !entry.locked).length
  if (selection.length > 1 && onEdit) {
    return (
      <div className="inspector-form">
        <Type variant="title" as="h2">
          가구 {selection.length}개 선택
        </Type>
        <div className="viewport-toolbar-group">
          <ActionButton
            variant="neutralWeak"
            size="small"
            onClick={() => onEdit("duplicate")}
          >
            복제
          </ActionButton>
          <ActionButton
            variant="ghost"
            size="small"
            onClick={() => onEdit(movable ? "lock" : "unlock")}
          >
            {movable ? "위치 잠금" : "위치 잠금 해제"}
          </ActionButton>
          <ActionButton
            variant="ghost"
            size="small"
            disabled={!movable}
            onClick={() => onEdit("rotate")}
          >
            90° 회전
          </ActionButton>
        </div>
        <div className="viewport-toolbar-group">
          <ActionButton
            variant="ghost"
            size="small"
            onClick={() => onEdit("group")}
          >
            그룹 만들기
          </ActionButton>
          {canUngroup && (
            <ActionButton
              variant="ghost"
              size="small"
              onClick={() => onEdit("ungroup")}
            >
              그룹 해제
            </ActionButton>
          )}
        </div>
        <MenuRoot size="small">
          <MenuTrigger asChild>
            <ActionButton
              variant="neutralWeak"
              size="small"
              disabled={movable < 2}
              title={shortcutText("alignFurniture")}
            >
              정렬
            </ActionButton>
          </MenuTrigger>
          <MenuContent
            positionerContainer={menuContainer}
            aria-label="가구 정렬"
          >
            {alignActions.map(({ id, label }) => (
              <MenuItem
                key={id}
                label={label}
                disabled={id === "distribute" && movable < 3}
                onClick={() => onEdit(id)}
              />
            ))}
          </MenuContent>
        </MenuRoot>
        <ActionButton
          variant="ghost"
          size="small"
          color="fg.critical"
          disabled={!movable}
          onClick={onDelete}
        >
          가구 빼기
        </ActionButton>
      </div>
    )
  }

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
          {selected.size ? (
            <Type variant="caption" numeric>
              직접 추가 ·{" "}
              {[selected.size.width, selected.size.depth, selected.size.height]
                .map((side) => Math.round(side * 100))
                .join(" × ")}{" "}
              cm
            </Type>
          ) : item ? (
            <>
              <Type variant="label" numeric>
                {formatPrice(item.price)}
              </Type>
              <Type variant="caption" numeric>
                가로 × 깊이 {formatDimensions(item.width, item.depth, unit)}
              </Type>
            </>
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
              onMove={onMoveToRoom}
              menuContainer={menuContainer}
            />
          )}
        </section>
      )}

      {issue && (
        <div className="placement-issue-detail">
          <Callout
            tone="critical"
            title={issue.replace(/\.$/, "")}
            description="아래에서 위치나 방향을 바꾸거나 가구를 빼 주세요."
          />
        </div>
      )}

      {selected.locked ? (
        <Type variant="description" as="p">
          가구가 잠겨 있어요.
        </Type>
      ) : (
        <>
          <section
            className="inspector-section"
            aria-labelledby="position-title"
          >
            <Type variant="heading" as="h3" id="position-title">
              위치
            </Type>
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
          </section>

          <section
            className="inspector-section"
            aria-labelledby="rotation-title"
          >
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
              onKeyUp={onCommitPreview}
            />
          </section>
        </>
      )}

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
        {onEdit && (
          <ActionButton
            variant="neutralWeak"
            size="small"
            title={shortcutText("lockFurniture")}
            onClick={() => onEdit(selected.locked ? "unlock" : "lock")}
          >
            {selected.locked ? "위치 잠금 해제" : "위치 잠금"}
          </ActionButton>
        )}
        <ActionButton
          variant="ghost"
          size="medium"
          color="fg.critical"
          className="inspector-delete"
          disabled={selected.locked}
          onClick={onDelete}
        >
          <PrefixIcon svg={<IconTrashcanLine />} />
          가구 빼기
        </ActionButton>
      </footer>
    </div>
  )
}
