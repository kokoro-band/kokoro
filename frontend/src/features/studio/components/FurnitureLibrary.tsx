import { useRef } from "react"
import { ActionButton } from "@seed-design/react"
import { Plus, Search, X } from "lucide-react"
import {
  ChipTabsList,
  ChipTabsRoot,
  ChipTabsTrigger,
} from "seed-design/ui/chip-tabs"
import { Type } from "@/components/kokoro/Type"
import { catalog } from "../data"
import { formatPrice } from "../format"
import { furnitureCategories, type Category } from "../types"
import { FurnitureThumb } from "./FurnitureThumb"
import "@/styles/furniture-library.css"

const categories: Category[] = ["전체", ...furnitureCategories]
export type CatalogSort = "default" | "price-asc" | "price-desc"

export function FurnitureLibrary({
  roomName,
  category,
  query,
  sort,
  onCategoryChange,
  onQueryChange,
  onSortChange,
  onAddFurniture,
}: {
  roomName: string
  category: Category
  query: string
  sort: CatalogSort
  onCategoryChange: (category: Category) => void
  onQueryChange: (value: string) => void
  onSortChange: (sort: CatalogSort) => void
  onAddFurniture: (catalogId: string) => void
}) {
  const searchRef = useRef<HTMLInputElement>(null)
  const words = query.normalize("NFC").trim().toLowerCase().split(/\s+/)
  const items = catalog.filter((item) => {
    if (category !== "전체" && item.category !== category) return false
    const searchable = `${item.name} ${item.category} ${item.description}`
      .normalize("NFC")
      .toLowerCase()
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
      <div className="library-filters">
        <div className="library-search">
          <Search aria-hidden size={18} />
          <input
            type="search"
            ref={searchRef}
            aria-label="가구 검색"
            placeholder="이름, 종류, 소재로 검색"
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
            {categories.map((entry) => (
              <ChipTabsTrigger key={entry} value={entry}>
                {entry}
              </ChipTabsTrigger>
            ))}
          </ChipTabsList>
        </ChipTabsRoot>
      </div>
      <div className="library-result-tools">
        <Type variant="label" role="status" aria-label="가구 검색 결과" numeric>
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
        <ul className="library-products" aria-label="가구 목록">
          {items.map((item) => (
            <li key={item.id}>
              <button
                className="library-product"
                type="button"
                aria-label={`${item.name} ${roomName}에 놓기`}
                aria-description={`가로 ${item.width} m, 깊이 ${item.depth} m, ${formatPrice(item.price)}`}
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
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
