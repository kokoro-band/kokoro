import { useState } from "react"
import { createPortal } from "react-dom"
import {
  IconILowercaseSerifCircleLine,
  IconPlusLine,
  IconXmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, BottomSheet, Icon, ScrollFog } from "@seed-design/react"
import {
  ChipTabsCarousel,
  ChipTabsList,
  ChipTabsRoot,
  ChipTabsTrigger,
} from "seed-design/ui/chip-tabs"
import { List, ListButtonItem } from "seed-design/ui/list"
import { SearchField } from "@/components/kokoro/SearchField"
import { SelectField } from "@/components/kokoro/SelectField"
import { Type } from "@/components/kokoro/Type"
import { useLengthUnit } from "@/features/settings/preferences"
import { FurnitureThumb } from "@/features/studio/components/FurnitureThumb"
import { catalog } from "@/features/studio/data"
import { formatLength, formatPrice } from "@/features/studio/format"
import {
  catalogCategories,
  type CatalogItem,
  type Category,
} from "@/features/studio/types"

import {
  catalogSorts,
  orderCatalog,
  searchCatalog,
  type CatalogSort,
} from "./catalog-search"
import "./catalog.css"

const categories = ["전체", ...catalogCategories] as const
const meterFormat = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 3 })

function ColorSwatch({ color }: { color: string }) {
  return (
    <span
      className="catalog-swatch"
      style={{ backgroundColor: color }}
      aria-hidden
    />
  )
}

function CatalogDetail({
  item,
  dimensions,
  onClose,
  onAdd,
}: {
  item: CatalogItem
  dimensions: string
  onClose: () => void
  onAdd: (variantId?: string) => void
}) {
  const [variantId, setVariantId] = useState(
    () => item.variants?.find((variant) => variant.color === item.color)?.id
  )
  const color =
    item.variants?.find((variant) => variant.id === variantId)?.color ??
    item.color
  return createPortal(
    <BottomSheet.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <BottomSheet.Backdrop />
      <BottomSheet.Positioner>
        <BottomSheet.Content>
          <BottomSheet.Header>
            <BottomSheet.Title>{item.name}</BottomSheet.Title>
            <BottomSheet.Description>
              {item.description}
            </BottomSheet.Description>
            <BottomSheet.CloseButton aria-label="닫기">
              <Icon svg={<IconXmarkLine />} size="x5" />
            </BottomSheet.CloseButton>
          </BottomSheet.Header>
          <BottomSheet.Body maxHeight="72dvh">
            <div className="catalog-detail-body">
              <FurnitureThumb
                catalogId={item.id}
                category={item.category}
                color={color}
                size="large"
              />
              <Type variant="body" as="p">
                {dimensions} (
                {item.height === undefined ? "폭 × 깊이" : "폭 × 깊이 × 높이"})
              </Type>
              <Type variant="body" as="p">
                예시 가격 {formatPrice(item.price)}
              </Type>
              {item.tags?.length ? (
                <Type variant="caption" as="p">
                  {item.tags.join(" · ")}
                </Type>
              ) : null}
              {item.variants?.length ? (
                <fieldset className="catalog-variant-group">
                  <legend>색상</legend>
                  <div className="catalog-variant-options">
                    {item.variants.map((variant) => (
                      <ActionButton
                        key={variant.id}
                        size="small"
                        variant={
                          variantId === variant.id
                            ? "neutralSolid"
                            : "neutralWeak"
                        }
                        aria-label={variant.name}
                        aria-pressed={variantId === variant.id}
                        onClick={() => setVariantId(variant.id)}
                      >
                        <ColorSwatch color={variant.color} />
                        {variant.name}
                      </ActionButton>
                    ))}
                  </div>
                </fieldset>
              ) : null}
            </div>
          </BottomSheet.Body>
          <BottomSheet.Footer>
            <ActionButton variant="brandSolid" onClick={() => onAdd(variantId)}>
              배치하기
            </ActionButton>
          </BottomSheet.Footer>
        </BottomSheet.Content>
      </BottomSheet.Positioner>
    </BottomSheet.Root>,
    document.body
  )
}

export function CatalogPanel({
  category,
  roomName,
  onCategoryChange,
  onAddFurniture,
  onAddFromPhoto,
}: {
  category: Category
  roomName: string
  onCategoryChange: (category: Category) => void
  onAddFurniture: (catalogId: string, variantId?: string) => void
  onAddFromPhoto?: () => void
}) {
  const unit = useLengthUnit()
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<CatalogSort>("recommended")
  const [detail, setDetail] = useState<CatalogItem | null>(null)
  const matches = searchCatalog(catalog, query)
  const visibleCatalog = orderCatalog(matches, category, sort)
  const dimensions = (item: CatalogItem) => {
    const values = [item.width, item.depth, item.height].filter(
      (value) => value !== undefined
    )
    return unit === "m"
      ? `${values.map((value) => meterFormat.format(value)).join(" × ")}\u00a0m`
      : values.map((value) => formatLength(value, unit)).join(" × ")
  }

  return (
    <>
      <ChipTabsRoot
        className="category-tabs"
        variant="neutralSolid"
        size="medium"
        value={category}
        onValueChange={(value) => {
          const next = categories.find((entry) => entry === value)
          if (next) onCategoryChange(next)
        }}
      >
        <ChipTabsCarousel>
          <ScrollFog placement={["left", "right"]}>
            <ChipTabsList aria-label="가구 종류" className="category-tabs-list">
              {categories.map((entry) => (
                <ChipTabsTrigger key={entry} value={entry} aria-label={entry}>
                  {entry}{" "}
                  <span className="catalog-count">
                    {entry === "전체"
                      ? matches.length
                      : matches.filter((item) => item.category === entry)
                          .length}
                  </span>
                </ChipTabsTrigger>
              ))}
            </ChipTabsList>
          </ScrollFog>
        </ChipTabsCarousel>
      </ChipTabsRoot>
      <div className="catalog-search catalog-controls">
        <SearchField
          label="가구 검색"
          placeholder="가구 찾기"
          maxLength={80}
          value={query}
          onValueChange={setQuery}
        />
        <SelectField
          label="정렬"
          showLabel={false}
          value={sort}
          options={catalogSorts}
          onValueChange={setSort}
        />
      </div>
      {onAddFromPhoto && (
        <div className="photo-add">
          <ActionButton
            variant="neutralWeak"
            size="medium"
            layout="withText"
            onClick={onAddFromPhoto}
          >
            사진으로 추가
          </ActionButton>
        </div>
      )}
      {visibleCatalog.length === 0 && (
        <div className="panel-empty">
          <Type variant="description" as="p" role="status">
            조건에 맞는 가구가 없어요
          </Type>
          <ActionButton
            variant="neutralWeak"
            size="small"
            onClick={() => {
              setQuery("")
              setSort("recommended")
              onCategoryChange("전체")
            }}
          >
            필터 초기화
          </ActionButton>
        </div>
      )}
      <List className="catalog-list">
        {visibleCatalog.map((item) => (
          <ListButtonItem
            key={item.id}
            prefix={
              <span className="catalog-thumb">
                <FurnitureThumb
                  catalogId={item.id}
                  category={item.category}
                  color={item.color}
                />
                <span className="catalog-add-hint" aria-hidden="true">
                  <Icon svg={<IconPlusLine />} size="x5" />
                </span>
              </span>
            }
            title={item.name}
            detail={
              <span className="catalog-card-meta">
                <span>{dimensions(item)}</span>
                <span>예시 {formatPrice(item.price)}</span>
                {item.variants?.length ? (
                  <span
                    className="catalog-card-colors"
                    aria-label={item.variants
                      .map((variant) => variant.name)
                      .join(", ")}
                  >
                    {item.variants.map((variant) => (
                      <ColorSwatch key={variant.id} color={variant.color} />
                    ))}
                  </span>
                ) : null}
              </span>
            }
            suffix={
              <ActionButton
                className="catalog-card-detail"
                variant="ghost"
                size="small"
                layout="iconOnly"
                aria-label={`${item.name} 상세 보기`}
                title="상세 보기"
                onClick={() => setDetail(item)}
              >
                <Icon svg={<IconILowercaseSerifCircleLine />} size="x5" />
              </ActionButton>
            }
            aria-label={`${item.name} ${roomName}에 놓기`}
            onClick={() => onAddFurniture(item.id)}
          />
        ))}
      </List>
      {detail && (
        <CatalogDetail
          key={detail.id}
          item={detail}
          dimensions={dimensions(detail)}
          onClose={() => setDetail(null)}
          onAdd={(variantId) => {
            onAddFurniture(detail.id, variantId)
            setDetail(null)
          }}
        />
      )}
    </>
  )
}
