import { useLayoutEffect, useRef, useState } from "react"
import { ActionButton } from "@seed-design/react"
import { ArrowLeft, ChevronRight, Plus, Search, X } from "lucide-react"
import {
  ChipTabsList,
  ChipTabsRoot,
  ChipTabsTrigger,
} from "seed-design/ui/chip-tabs"
import { Type } from "@/components/kokoro/Type"
import { catalog } from "../data"
import { startCatalogDrag } from "../catalog-drag"
import { formatPrice } from "../format"
import { catalogCategories, type CatalogItem, type Category } from "../types"
import { ProductSources } from "./ProductSources"
import { FurnitureThumb } from "./FurnitureThumb"
import "@/styles/furniture-library.css"

const categoryPreviews = catalogCategories
  .map((category) => catalog.find((item) => item.category === category))
  .filter((item) => item !== undefined)
export type CatalogSort = "default" | "price-asc" | "price-desc"

function searchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .normalize("NFC")
    .toLowerCase()
}

export function FurnitureLibrary({
  roomName,
  category,
  query,
  sort,
  onCategoryChange,
  onQueryChange,
  onSortChange,
  onAddFromPhoto,
  onAddFurniture,
  allowDrag,
}: {
  roomName: string
  category: Category
  query: string
  sort: CatalogSort
  onCategoryChange: (category: Category) => void
  onQueryChange: (value: string) => void
  onSortChange: (sort: CatalogSort) => void
  onAddFromPhoto?: () => void
  onAddFurniture: (catalogId: string) => void
  allowDrag: boolean
}) {
  const searchRef = useRef<HTMLInputElement>(null)
  const [detail, setDetail] = useState<CatalogItem | null>(null)
  const detailTrigger = useRef<HTMLButtonElement | null>(null)
  const backButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(
    function focusCatalogView() {
      if (detail) backButton.current?.focus()
      else if (detailTrigger.current) {
        detailTrigger.current.focus()
        detailTrigger.current = null
      }
    },
    [detail]
  )
  const words = searchText(query).trim().split(/\s+/)
  const items = catalog.filter((item) => {
    if (category !== "전체" && item.category !== category) return false
    const article = item.commerce?.articleNumber ?? ""
    const searchable = searchText(
      `${item.name} ${item.category} ${item.description} ${item.commerce?.brand ?? ""} ${article} ${article.replace(/[.\s-]/g, "")}`
    )
    return words.every((word) => searchable.includes(word))
  })
  if (sort === "price-asc") items.sort((a, b) => a.price - b.price)
  if (sort === "price-desc") items.sort((a, b) => b.price - a.price)

  function clearQuery() {
    onQueryChange("")
    searchRef.current?.focus()
  }

  return (
    <div className="furniture-library">
      {detail && (
        <section className="library-detail" aria-label={`${detail.name} 상세`}>
          <button
            className="library-detail-back"
            ref={backButton}
            type="button"
            onClick={() => setDetail(null)}
          >
            <ArrowLeft size={16} aria-hidden /> 가구 목록으로
          </button>
          <FurnitureThumb
            catalogId={detail.id}
            category={detail.category}
            color={detail.color}
            size="large"
          />
          <div>
            <Type as="h3" variant="title">
              {detail.name}
            </Type>
            <Type as="p" variant="description">
              {detail.description}
            </Type>
          </div>
          <dl className="library-detail-specs">
            <div>
              <dt>가로</dt>
              <dd>{Number((detail.width * 100).toFixed(2))} cm</dd>
            </div>
            <div>
              <dt>깊이</dt>
              <dd>{Number((detail.depth * 100).toFixed(2))} cm</dd>
            </div>
            {detail.commerce && (
              <div>
                <dt>높이</dt>
                <dd>{Number((detail.commerce.height * 100).toFixed(2))} cm</dd>
              </div>
            )}
            <div>
              <dt>{detail.commerce ? "제조사 표시 가격" : "예제 가격"}</dt>
              <dd>{formatPrice(detail.price)}</dd>
            </div>
          </dl>
          {detail.commerce && <ProductSources product={detail.commerce} />}
          <ActionButton
            variant="brandSolid"
            size="medium"
            onClick={() => onAddFurniture(detail.id)}
          >
            {roomName}에 놓기
          </ActionButton>
        </section>
      )}
      <div hidden={detail !== null}>
        <div className="library-filters">
          <div className="library-search">
            <Search aria-hidden size={18} />
            <input
              type="search"
              ref={searchRef}
              aria-label="가구 검색"
              placeholder="이름, 소재, 상품번호로 검색"
              value={query}
              maxLength={80}
              onChange={(event) => onQueryChange(event.currentTarget.value)}
            />
            {query.length > 0 && (
              <button
                type="button"
                aria-label="검색어 지우기"
                onClick={clearQuery}
              >
                <X aria-hidden size={16} />
              </button>
            )}
          </div>
          <ChipTabsRoot
            value={category}
            onValueChange={(value) => onCategoryChange(value as Category)}
            variant="neutralSolid"
            size="medium"
          >
            <ChipTabsList className="library-categories" aria-label="가구 종류">
              <Type variant="label" className="library-category-heading">
                가구 종류
              </Type>
              <ChipTabsTrigger value="전체" className="library-category-all">
                전체 보기
              </ChipTabsTrigger>
              {categoryPreviews.map((item) => (
                <ChipTabsTrigger
                  key={item.category}
                  value={item.category}
                  className="library-category-tile"
                >
                  <span>{item.category}</span>
                  <FurnitureThumb
                    catalogId={item.id}
                    category={item.category}
                    color={item.color}
                  />
                </ChipTabsTrigger>
              ))}
            </ChipTabsList>
          </ChipTabsRoot>
        </div>
        {onAddFromPhoto && (
          <div className="photo-add">
            <ActionButton
              variant="neutralWeak"
              size="medium"
              onClick={onAddFromPhoto}
            >
              사진으로 추가
            </ActionButton>
          </div>
        )}
        <div className="library-result-tools">
          <Type
            variant="label"
            role="status"
            aria-label="가구 검색 결과"
            numeric
          >
            가구 {items.length}개
          </Type>
          <select
            aria-label="가구 정렬"
            value={sort}
            onChange={(event) =>
              onSortChange(event.currentTarget.value as CatalogSort)
            }
          >
            <option value="default">기본순</option>
            <option value="price-asc">낮은 가격순</option>
            <option value="price-desc">높은 가격순</option>
          </select>
        </div>
        {items.length === 0 ? (
          <div className="library-empty">
            <Type variant="heading" as="p">
              조건에 맞는 가구가 없어요
            </Type>
            <ActionButton
              variant="neutralWeak"
              size="small"
              onClick={() => {
                onCategoryChange("전체")
                clearQuery()
              }}
            >
              필터 초기화
            </ActionButton>
          </div>
        ) : (
          <>
            {allowDrag && (
              <Type as="p" variant="caption" className="catalog-drag-guide">
                가구를 도면의 원하는 자리에 끌어다 놓으세요.
              </Type>
            )}
            <ul className="library-products" aria-label="가구 목록">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    className="library-product"
                    type="button"
                    draggable={allowDrag}
                    onDragStart={(event) => {
                      if (allowDrag)
                        startCatalogDrag(event.dataTransfer, item.id)
                    }}
                    aria-label={`${item.name} ${roomName}에 놓기`}
                    aria-description={`가로 ${item.width} m, 깊이 ${item.depth} m, ${item.commerce ? "제조사 표시 가격" : "예제 가격"} ${formatPrice(item.price)}`}
                    onClick={() => onAddFurniture(item.id)}
                  >
                    <span className="library-product-preview">
                      <FurnitureThumb
                        catalogId={item.id}
                        category={item.category}
                        color={item.color}
                      />
                      <span className="library-product-add" aria-hidden>
                        <Plus size={14} />
                      </span>
                    </span>
                    <Type variant="label">{item.name}</Type>
                    <Type variant="caption" numeric>
                      {item.width} × {item.depth} m
                    </Type>
                    <Type variant="heading" numeric>
                      {formatPrice(item.price)}
                    </Type>
                  </button>
                  <button
                    type="button"
                    className="library-detail-trigger"
                    aria-label={`${item.name} 상세 보기`}
                    onClick={(event) => {
                      detailTrigger.current = event.currentTarget
                      setDetail(item)
                    }}
                  >
                    상세 보기 <ChevronRight size={13} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
