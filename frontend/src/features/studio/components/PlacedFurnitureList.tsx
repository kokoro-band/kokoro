import { useState } from "react"
import {
  IconChevronDownLine,
  IconChevronRightLine,
  IconEyeLine,
  IconEyeSlashLine,
  IconLockLine,
  IconLockOpenedLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon } from "@seed-design/react"

import { SearchField } from "@/components/kokoro/SearchField"
import { Type } from "@/components/kokoro/Type"
import { useLengthUnit } from "@/features/settings/preferences"
import { formatLength } from "@/features/studio/format"
import { roomForFurniture } from "@/features/studio/house-navigation"
import type { PlacementIssue } from "@/features/studio/placement-issues"
import type { Furniture, Project } from "@/features/studio/types"

import { FurnitureThumb } from "./FurnitureThumb"

export function PlacedFurnitureList({
  project,
  visibleProject,
  roomIndex,
  selectedIds,
  issues,
  onSelect,
  onVisibility,
  onLock,
}: {
  project: Project
  visibleProject: Project
  roomIndex: number | null
  selectedIds: string[]
  issues: PlacementIssue[]
  onSelect: (id: string, extend: boolean) => void
  onVisibility: (id: string) => void
  onLock: (id: string, locked: boolean) => void
}) {
  const unit = useLengthUnit()
  const [query, setQuery] = useState("")
  const [collapsed, setCollapsed] = useState<number[]>([])
  const rooms = project.room?.rooms ?? []
  const search = query.trim().toLocaleLowerCase()
  const visible = new Set(visibleProject.furniture.map(({ id }) => id))
  const issueOf = new Map(issues.map((issue) => [issue.furnitureId, issue]))
  const grouped = new Map<number, Furniture[]>()
  for (const item of project.furniture) {
    const index = roomForFurniture(rooms, item)
    if (roomIndex !== null && index !== roomIndex) continue
    if (search && !item.name.toLocaleLowerCase().includes(search)) continue
    grouped.set(index, [...(grouped.get(index) ?? []), item])
  }
  const groups = [
    ...rooms.map(({ name }, index) => ({ name, index })),
    { name: "방 밖", index: -1 },
  ].filter(({ index }) => grouped.has(index))
  const total = project.furniture.filter(
    (item) => roomIndex === null || roomForFurniture(rooms, item) === roomIndex
  ).length

  const row = (item: Furniture, roomName: string | null) => {
    const shown = visible.has(item.id)
    const issue = issueOf.get(item.id)
    const selected = selectedIds.includes(item.id)
    return (
      <li
        key={item.id}
        className="layers-item"
        data-hidden={shown ? undefined : ""}
        data-issue={issue ? "" : undefined}
        data-selected={selected ? "" : undefined}
      >
        <button
          type="button"
          className="layers-item-main"
          data-furniture-id={item.id}
          aria-pressed={selected}
          aria-description={roomName ?? undefined}
          onClick={(event) => onSelect(item.id, event.shiftKey)}
        >
          <FurnitureThumb
            catalogId={item.catalogId}
            category={item.category}
            color={item.color}
          />
          <span className="layers-item-text">
            <Type variant="label" maxLines={1}>
              {item.name}
            </Type>
            <Type variant="caption" maxLines={1} numeric>
              {issue && <span className="sr-only">배치 확인 필요: </span>}
              {issue
                ? issue.reason
                : `위치 ${formatLength(item.x, unit)}, ${formatLength(item.z, unit)} · ${item.rotation}°`}
            </Type>
          </span>
        </button>
        <ActionButton
          variant="ghost"
          size="xsmall"
          layout="iconOnly"
          className="layers-item-toggle"
          data-active={shown ? undefined : ""}
          aria-label={`${item.name} ${shown ? "숨기기" : "보이기"}`}
          title={shown ? "화면에서 숨기기" : "화면에 보이기"}
          onClick={() => onVisibility(item.id)}
        >
          <Icon
            svg={shown ? <IconEyeLine /> : <IconEyeSlashLine />}
            size="x4"
          />
        </ActionButton>
        <ActionButton
          variant="ghost"
          size="xsmall"
          layout="iconOnly"
          className="layers-item-toggle"
          data-active={item.locked ? "" : undefined}
          aria-label={`${item.name} ${item.locked ? "잠금 해제" : "잠금"}`}
          title={item.locked ? "잠금 풀기" : "잠가서 실수로 옮기지 않기"}
          onClick={() => onLock(item.id, !item.locked)}
        >
          <Icon
            svg={item.locked ? <IconLockLine /> : <IconLockOpenedLine />}
            size="x4"
          />
        </ActionButton>
      </li>
    )
  }

  return (
    <section className="layers-panel" aria-label="놓은 가구 목록">
      {total > 5 && (
        <SearchField
          label="놓은 가구 찾기"
          placeholder="가구 이름으로 찾기"
          className="layers-search"
          value={query}
          onValueChange={setQuery}
        />
      )}
      {roomIndex !== null ? (
        <ul className="layers-items">
          {(grouped.get(roomIndex) ?? []).map((item) => row(item, null))}
        </ul>
      ) : (
        <ul className="layers-rooms">
          {groups.map(({ name, index }) => {
            const open = Boolean(search) || !collapsed.includes(index)
            const items = grouped.get(index) ?? []
            const listId = `layers-room-${index}`
            return (
              <li key={index}>
                <button
                  type="button"
                  className="layers-room"
                  aria-expanded={open}
                  aria-controls={open ? listId : undefined}
                  onClick={() =>
                    setCollapsed((current) =>
                      current.includes(index)
                        ? current.filter((entry) => entry !== index)
                        : [...current, index]
                    )
                  }
                >
                  <Icon
                    svg={
                      open ? <IconChevronDownLine /> : <IconChevronRightLine />
                    }
                    size="x4"
                  />
                  <Type variant="label" maxLines={1}>
                    {name}
                  </Type>
                  <Type variant="caption" numeric>
                    {items.length}
                  </Type>
                </button>
                {open && (
                  <ul className="layers-items" id={listId}>
                    {items.map((item) => row(item, name))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {search && grouped.size === 0 && (
        <Type variant="description" as="p" className="layers-none">
          ‘{query.trim()}’와 이름이 맞는 가구가 없어요.
        </Type>
      )}
    </section>
  )
}
