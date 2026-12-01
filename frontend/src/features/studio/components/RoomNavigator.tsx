import { activeFloorId } from "../floors"
import type { FinishScope } from "../floor-finishes"
import { FinishPalette } from "./RoomFinishes"
import type { Surface } from "../room-finishes"
import { useState } from "react"
import { IconChevronLeftLine } from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon } from "@seed-design/react"
import { List, ListButtonItem } from "seed-design/ui/list"
import { TabsList, TabsRoot, TabsTrigger } from "seed-design/ui/tabs"

import { Type } from "@/components/kokoro/Type"
import { formatMeters, formatPrice } from "@/features/studio/format"
import {
  furniturePrice,
  roomArea,
  roomForFurniture,
} from "@/features/studio/house-navigation"
import {
  type Category,
  type Furniture,
  type Project,
} from "@/features/studio/types"
import type { PlacementIssue } from "@/features/studio/placement-issues"

import { FurnitureThumb } from "./FurnitureThumb"
import type { CatalogSort } from "../catalog-search"
import { FurnitureLibrary } from "./FurnitureLibrary"
import { RoomChoices } from "./RoomChoices"
import { PlacementIssueList } from "./PlacementIssueList"

function sumPrice(items: Furniture[]) {
  return items.reduce((total, item) => total + furniturePrice(item), 0)
}

export function RoomNavigator({
  project,
  roomIndex,
  tab,
  category,
  selectedId,
  onRoomChange,
  onTabChange,
  onCategoryChange,
  onSetFinish,
  onImportFinishes,
  onAddFurniture,
  onAddFromPhoto,
  allowCatalogDrag,
  onSelectFurniture,
  hidden,
  onShowFurniture,
  issues,
  onSelectIssue,
}: {
  project: Project
  roomIndex: number | null
  tab: "furniture" | "placed"
  category: Category
  selectedId: string | null
  onRoomChange: (index: number | null) => void
  onTabChange: (tab: "furniture" | "placed") => void
  onImportFinishes?: () => void
  onSetFinish?: (
    index: number | null,
    surface: Surface,
    id: string,
    scope: FinishScope
  ) => void
  onCategoryChange: (category: Category) => void
  onAddFurniture: (catalogId: string) => void
  /** 사진으로 크기를 재서 가구를 추가합니다. 없으면 버튼을 숨깁니다. */
  onAddFromPhoto?: () => void
  allowCatalogDrag: boolean
  onSelectFurniture: (id: string) => void
  hidden?: ReadonlySet<string>
  onShowFurniture?: (id: string) => void
  issues: PlacementIssue[]
  onSelectIssue: (id: string) => void
}) {
  const [finishesOpen, setFinishesOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<CatalogSort>("default")
  // 집 전체에서는 방 목록이 먼저 보이고, 방에 들어가지 않고도 가구를 놓거나 고릅니다.
  const [houseTab, setHouseTab] = useState<"rooms" | typeof tab>("rooms")
  const rooms = project.room?.rooms ?? []
  const room = roomIndex === null ? null : rooms[roomIndex]
  const overviewName =
    project.floors && project.floors.length > 1
      ? `${project.floors.find((floor) => floor.id === activeFloorId(project))!.name} 전체`
      : "집 전체"
  const issueList = (
    <PlacementIssueList
      furniture={project.furniture}
      issues={issues}
      rooms={rooms}
      roomIndex={room ? roomIndex : null}
      selectedId={selectedId}
      onSelect={onSelectIssue}
    />
  )

  const roomFurniture = room
    ? project.furniture.filter(
        (item) => roomForFurniture(rooms, item) === roomIndex
      )
    : project.furniture
  const hiddenCount = roomFurniture.filter((item) =>
    hidden?.has(item.id)
  ).length
  const placeName = (item: Furniture) =>
    rooms[roomForFurniture(rooms, item)]?.name ?? "방 밖"
  const activeTab = room ? tab : houseTab
  const changeTab = (value: typeof houseTab) => {
    if (!room) setHouseTab(value)
    else if (value !== "rooms") onTabChange(value)
  }

  return (
    <div className="panel">
      {!room && (
        <header className="panel-header">
          <Type variant="title" as="h2">
            {overviewName}
          </Type>
          <Type variant="caption">
            방 {rooms.length}개 · 가구 {project.furniture.length}개
          </Type>
        </header>
      )}
      {room && (
        <header className="panel-header panel-header-back">
          <ActionButton
            variant="ghost"
            size="small"
            layout="iconOnly"
            aria-label={overviewName + "로 돌아가기"}
            onClick={() => onRoomChange(null)}
          >
            <Icon svg={<IconChevronLeftLine />} size="x5" />
          </ActionButton>
          <div className="panel-header-text">
            <Type variant="title" as="h2" maxLines={1}>
              {room.name}
            </Type>
            <Type variant="caption" numeric>
              {roomArea(room).toFixed(1)} m² · 가구 {roomFurniture.length}개 ·{" "}
              {formatPrice(sumPrice(roomFurniture))}
            </Type>
          </div>
        </header>
      )}
      <TabsRoot
        className="panel-tabs"
        value={finishesOpen ? "finishes" : activeTab}
        onValueChange={(value) => {
          setFinishesOpen(value === "finishes")
          if (value !== "finishes") changeTab(value as typeof houseTab)
        }}
        triggerLayout="fill"
        size="small"
      >
        <TabsList aria-label={room ? "가구 보기" : "방과 가구 보기"}>
          {!room && <TabsTrigger value="rooms">방 {rooms.length}</TabsTrigger>}
          <TabsTrigger value="furniture">가구 추가</TabsTrigger>
          {onSetFinish && rooms.length > 0 && (
            <TabsTrigger value="finishes">마감재</TabsTrigger>
          )}
          <TabsTrigger value="placed">
            배치한 가구 {roomFurniture.length}
          </TabsTrigger>
        </TabsList>
      </TabsRoot>
      {hiddenCount > 0 && (finishesOpen || activeTab !== "placed") && (
        <ActionButton
          variant="ghost"
          size="small"
          onClick={() => {
            setFinishesOpen(false)
            changeTab("placed")
          }}
        >
          숨긴 가구 {hiddenCount}개 보기
        </ActionButton>
      )}
      {finishesOpen && project.room && onSetFinish ? (
        <FinishPalette
          key={activeFloorId(project) + ":" + (room ? roomIndex : "all")}
          project={project}
          model={project.room}
          index={room ? roomIndex : null}
          onSelect={onSetFinish}
          onImport={onImportFinishes}
          draggable={allowCatalogDrag}
        />
      ) : activeTab === "rooms" ? (
        <div className="panel-body">
          {issueList}
          <Type variant="description" as="p" className="panel-intro">
            꾸밀 방을 고르세요. 평면도에서 방을 눌러도 돼요.
          </Type>
          {project.room && (
            <RoomChoices
              model={project.room}
              furniture={project.furniture}
              onEnter={onRoomChange}
            />
          )}
        </div>
      ) : activeTab === "furniture" ? (
        <div className="panel-body">
          {issueList}
          <FurnitureLibrary
            allowDrag={allowCatalogDrag}
            roomName={room?.name ?? "집"}
            query={query}
            sort={sort}
            category={category}
            onQueryChange={setQuery}
            onSortChange={setSort}
            onCategoryChange={onCategoryChange}
            onAddFromPhoto={onAddFromPhoto}
            onAddFurniture={onAddFurniture}
          />
        </div>
      ) : roomFurniture.length === 0 ? (
        <div className="panel-body panel-empty">
          {issueList}
          <Type variant="heading" as="p">
            {room
              ? "아직 이 방에 놓은 가구가 없어요"
              : "아직 놓은 가구가 없어요"}
          </Type>
          <Type variant="description" as="p">
            가구 추가에서 고르거나 AI 배치에 원하는 모습을 적어 보세요.
          </Type>
          <ActionButton
            variant="neutralWeak"
            size="small"
            onClick={() => changeTab("furniture")}
          >
            가구 고르기
          </ActionButton>
        </div>
      ) : (
        <div className="panel-body">
          {issueList}
          <List className="catalog-list">
            {roomFurniture.map((item) => (
              <ListButtonItem
                key={item.id}
                data-furniture-id={item.id}
                aria-label={
                  hidden?.has(item.id) ? item.name + " 다시 표시" : undefined
                }
                highlighted={selectedId === item.id}
                aria-pressed={selectedId === item.id}
                // 집 전체에서는 가구가 어느 방에 있는지도 알려 줍니다. 접미 글자는
                // 버튼 밖에 그려지므로 보조기기에는 설명으로 따로 전합니다.
                aria-description={room ? undefined : placeName(item)}
                suffix={
                  !room && (
                    <Type variant="caption" maxLines={1}>
                      {placeName(item)}
                    </Type>
                  )
                }
                prefix={
                  <FurnitureThumb
                    catalogId={item.catalogId}
                    category={item.category}
                    color={item.color}
                  />
                }
                title={item.name}
                detail={`${hidden?.has(item.id) ? "숨김 · 다시 표시 · " : ""}위치 가로 ${formatMeters(item.x)} · 세로 ${formatMeters(item.z)} · ${item.rotation}°`}
                onClick={() =>
                  hidden?.has(item.id)
                    ? onShowFurniture?.(item.id)
                    : onSelectFurniture(item.id)
                }
              />
            ))}
          </List>
        </div>
      )}
      {!room && (
        <footer className="panel-footer panel-total">
          <Type variant="caption">예상 가구 비용</Type>
          <Type variant="title" numeric>
            {formatPrice(sumPrice(project.furniture))}
          </Type>
        </footer>
      )}
    </div>
  )
}
