import { useRef, useState } from "react"
import { ActionButton } from "@seed-design/react"
import { ChevronRight, MapPin, Plus, Search, Undo2 } from "lucide-react"
import { Type } from "@/components/kokoro/Type"
import { catalog } from "../data"
import { searchCatalog, type CatalogSort } from "../catalog-search"
import { formatPrice } from "../format"
import { furnitureCategories, type Category, type RoomLabel } from "../types"
import { FurnitureThumb } from "./FurnitureThumb"
import { ProductSources } from "./ProductSources"
import "./furniture-shop.css"

const categories = furnitureCategories.filter((category) =>
  catalog.some((item) => item.category === category)
)
const centimeters = (meters: number) => Number((meters * 100).toFixed(2))

export function FurnitureShop({
  rooms,
  roomIndex,
  onRoomChange,
  onAdd,
  onOpenStructure,
  onArrange,
  editingLocked,
  canUndo,
  onUndo,
}: {
  rooms: RoomLabel[]
  roomIndex: number | null
  onRoomChange: (index: number | null) => void
  onAdd: (id: string, room: RoomLabel) => boolean
  onOpenStructure: () => void
  onArrange: () => void
  editingLocked: boolean
  canUndo: boolean
  onUndo: () => void
}) {
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<Category>("전체")
  const [sort, setSort] = useState<CatalogSort>("default")
  const [needsRoom, setNeedsRoom] = useState(false)
  const selector = useRef<HTMLSelectElement>(null)
  const room = roomIndex === null ? undefined : rooms[roomIndex]
  const items = searchCatalog(query, category, sort)

  function place(id: string) {
    if (room) onAdd(id, room)
    else {
      setNeedsRoom(true)
      selector.current?.focus()
    }
  }

  return (
    <section className="furniture-shop" aria-label="가구 상품">
      <div className="shop-content">
        <header className="shop-heading">
          <Type as="h1" variant="display">
            가구 상품
          </Type>
          <ActionButton variant="neutralWeak" size="small" onClick={onArrange}>
            배치 화면 <ChevronRight size={15} aria-hidden />
          </ActionButton>
        </header>
        <div className="shop-destination">
          <MapPin size={19} aria-hidden />
          <Type variant="label">배치할 방</Type>
          {rooms.length > 0 ? (
            <>
              <select
                ref={selector}
                aria-label="배치할 방"
                aria-invalid={!room && needsRoom}
                aria-describedby={
                  !room && needsRoom ? "shop-choose-room" : undefined
                }
                value={room ? roomIndex! : ""}
                onChange={(event) => {
                  setNeedsRoom(false)
                  onRoomChange(
                    event.currentTarget.value === ""
                      ? null
                      : Number(event.currentTarget.value)
                  )
                }}
              >
                <option value="">방 선택</option>
                {rooms.map((r, index) => (
                  <option key={index} value={index}>
                    {r.name}
                  </option>
                ))}
              </select>
              {!room && needsRoom && (
                <Type role="alert" id="shop-choose-room" variant="caption">
                  가구를 추가할 방을 선택해 주세요.
                </Type>
              )}
            </>
          ) : (
            <ActionButton
              variant="neutralWeak"
              size="small"
              onClick={onOpenStructure}
            >
              구조에서 방 만들기
            </ActionButton>
          )}
          <button
            type="button"
            className="shop-undo"
            aria-label="실행 취소"
            title="실행 취소"
            disabled={editingLocked || !canUndo}
            onClick={onUndo}
          >
            <Undo2 size={17} aria-hidden />
          </button>
        </div>
        <div className="shop-find">
          <label className="library-search shop-search">
            <Search size={18} aria-hidden />
            <input
              type="search"
              aria-label="상품 검색"
              placeholder="이름, 소재, 상품번호 검색"
              maxLength={80}
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <div className="shop-categories" role="group" aria-label="상품 종류">
            {(["전체", ...categories] as const).map((kind) => (
              <button
                type="button"
                key={kind}
                aria-pressed={category === kind}
                onClick={() => setCategory(kind)}
              >
                {kind}
              </button>
            ))}
          </div>
        </div>
        <div className="shop-result">
          <Type variant="label" role="status" numeric>
            상품 {items.length}개
          </Type>
          <select
            aria-label="상품 정렬"
            value={sort}
            onChange={(event) =>
              setSort(event.currentTarget.value as CatalogSort)
            }
          >
            <option value="default">기본순</option>
            <option value="price-asc">낮은 가격순</option>
            <option value="price-desc">높은 가격순</option>
          </select>
        </div>
        {items.length ? (
          <ul className="shop-grid" aria-label="상품 목록">
            {items.map((item) => (
              <li key={item.id}>
                <div className="shop-image">
                  <FurnitureThumb
                    catalogId={item.id}
                    category={item.category}
                    color={item.color}
                    size="large"
                  />
                </div>
                <div className="shop-card-info">
                  <Type variant="caption">
                    {item.commerce?.brand ?? "예제 가구"} · {item.category}
                  </Type>
                  <Type as="h2" variant="heading">
                    {item.name}
                  </Type>
                  <Type
                    variant="caption"
                    numeric
                    title={item.commerce ? "가로 × 깊이 × 높이" : "가로 × 깊이"}
                  >
                    {centimeters(item.width)} × {centimeters(item.depth)}
                    {item.commerce &&
                      " × " + centimeters(item.commerce.height)}{" "}
                    cm
                  </Type>
                  <div className="shop-price">
                    <Type variant="heading" numeric>
                      {formatPrice(item.price)}
                    </Type>
                    <Type variant="caption">
                      {item.commerce ? "제조사 표시" : "예제 가격"}
                    </Type>
                  </div>
                  {item.commerce && (
                    <details className="shop-sources">
                      <summary>상품 출처</summary>
                      <ProductSources product={item.commerce} />
                    </details>
                  )}
                </div>
                <button
                  type="button"
                  className="shop-add"
                  aria-label={item.name + " 추가"}
                  onClick={() => place(item.id)}
                  disabled={editingLocked || !rooms.length}
                >
                  <Plus size={16} aria-hidden />
                  추가
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="library-empty">
            <Type variant="heading">검색 결과가 없어요</Type>
            <ActionButton
              variant="neutralWeak"
              size="small"
              onClick={() => {
                setQuery("")
                setCategory("전체")
                setSort("default")
              }}
            >
              필터 초기화
            </ActionButton>
          </div>
        )}
      </div>
    </section>
  )
}
