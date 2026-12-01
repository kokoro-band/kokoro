import { useMemo, useState } from "react"
import { recentFinishProjectId } from "../local-finish-import"
import { startFinishDrag } from "../finish-drag"
import { floorTextureUrl } from "../floor-patterns"
import { formatPrice } from "../format"
import {
  finishCatalog,
  finishSurfaces,
  selectedFinish,
  studioCatalog,
  roomQuote,
  type Surface,
} from "../room-finishes"
import { activeFloorId, floorEntries } from "../floors"
import type { FinishScope } from "../floor-finishes"
import type { Project, RoomModel } from "../types"
import "./room-finishes.css"

const surfaceNames: Record<Surface, string> = {
  floorFinish: "바닥재",
  wallFinish: "벽 마감재",
  ceilingFinish: "천장 도장",
}

export function FinishPalette({
  project,
  model,
  index,
  onSelect,
  onImport,
  draggable,
}: {
  project: Project
  model: RoomModel
  index: number | null
  onImport?: () => void
  draggable: boolean
  onSelect: (
    index: number | null,
    surface: Surface,
    id: string,
    scope: FinishScope
  ) => void
}) {
  const [scope, setScope] = useState<FinishScope>(
    index === null ? "floor" : "room"
  )
  const floors = floorEntries(project)
  const multi = floors.length > 1
  const active = floors.find(
    (entry) => entry.floor.id === activeFloorId(project)
  )!
  const targets =
    scope === "house"
      ? floors.flatMap((entry) => entry.room?.rooms ?? [])
      : scope === "room" && index !== null
        ? [model.rooms[index]]
        : model.rooms
  return (
    <div className="panel-body finish-palette">
      {multi || (index !== null && model.rooms.length > 1) ? (
        <label className="finish-scope">
          적용 범위
          <select
            aria-label="마감 적용 범위"
            value={scope}
            onChange={(e) => setScope(e.target.value as FinishScope)}
          >
            {index !== null && (
              <option value="room">{model.rooms[index].name} 한 방</option>
            )}
            <option value="floor">
              {multi ? `${active.floor.name} 전체` : "집 전체"}
            </option>
            {multi && <option value="house">모든 층의 방 전체</option>}
          </select>
        </label>
      ) : (
        <h3>
          {index === null
            ? "집 전체에 적용"
            : `${model.rooms[index].name}에 적용`}
        </h3>
      )}
      {draggable && (
        <p className="finish-drag-help">
          마감재를 도면 위에 끌어 놓으세요. 천장 도장은 3D 눈높이 보기에서
          천장에 놓을 수 있어요.
        </p>
      )}
      {scope !== "house" &&
        index === null &&
        onImport &&
        recentFinishProjectId() && (
          <button type="button" onClick={onImport}>
            최근 도면의 마감 가져오기
          </button>
        )}
      {finishSurfaces.map((surface) => (
        <fieldset key={surface}>
          <legend>{surfaceNames[surface]}</legend>
          {Object.entries(finishCatalog[surface]).map(([id, finish]) => {
            const fromSource = !Object.hasOwn(studioCatalog[surface], id)
            if (
              fromSource &&
              !targets.some((room) => selectedFinish(room, surface) === id)
            )
              return null
            const selected = targets.every(
              (room) => selectedFinish(room, surface) === id
            )
            return (
              <button
                type="button"
                draggable={draggable}
                onDragStart={
                  draggable
                    ? (event) =>
                        startFinishDrag(event.dataTransfer, surface, id)
                    : undefined
                }
                key={id}
                aria-label={
                  fromSource
                    ? `${finish.name} ㎡당 ${formatPrice(finish.price)}`
                    : finish.name
                }
                aria-pressed={selected}
                onClick={() => onSelect(index, surface, id, scope)}
              >
                <span
                  aria-hidden="true"
                  className={"finish-swatch finish-" + id}
                  style={{
                    backgroundColor: finish.color,
                    backgroundImage:
                      surface === "floorFinish" && !fromSource
                        ? `url(${floorTextureUrl(id)})`
                        : undefined,
                  }}
                />
                <span>
                  {finish.name}
                  <small>
                    {id === "original"
                      ? "추가 재료비 없음"
                      : `㎡당 ${formatPrice(finish.price)}`}
                  </small>
                </span>
                {selected && (
                  <span aria-hidden="true" className="finish-check">
                    ✓
                  </span>
                )}
              </button>
            )
          })}
        </fieldset>
      ))}
    </div>
  )
}

export function FinishEstimate({
  model,
  floorName,
}: {
  model: RoomModel
  floorName?: string
}) {
  const title = floorName ? `${floorName} 마감재 견적` : "마감재 예제 견적"
  const quotes = useMemo(
    () => model.rooms.map((room) => roomQuote(model, room)),
    [model]
  )
  return (
    <section className="finish-estimate" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <strong>
          {formatPrice(quotes.reduce((sum, q) => sum + q.total, 0))}
        </strong>
      </header>
      {quotes.map((q, i) => (
        <details className="finish-cost" key={i}>
          <summary>
            <strong>{model.rooms[i].name}</strong>
            <span>{formatPrice(q.total)}</span>
          </summary>
          <p>
            <span>
              {selectedFinish(model.rooms[i], "floorFinish")
                ? q.floor.name
                : "미선택"}{" "}
              · 바닥 {q.floorArea.toFixed(2)}㎡
            </span>
            <b>{formatPrice(q.floorCost)}</b>
          </p>
          <p>
            <span>
              {selectedFinish(model.rooms[i], "wallFinish")
                ? q.wall.name
                : "미선택"}{" "}
              · 벽 {q.wallArea.toFixed(2)}㎡
            </span>
            <b>{formatPrice(q.wallCost)}</b>
          </p>
          {q.ceilingCost > 0 && (
            <p>
              <span>
                {q.ceiling.name} 천장 {q.floorArea.toFixed(2)}㎡
              </span>
              <b>{formatPrice(q.ceilingCost)}</b>
            </p>
          )}
          <small>문과 창 {q.openingArea.toFixed(2)}㎡ 차감</small>
        </details>
      ))}
      <small>재료비는 예제 단가 기준이며 시공비는 별도예요.</small>
    </section>
  )
}

export function HouseFinishEstimate({
  floors,
}: {
  floors: ReturnType<typeof floorEntries>
}) {
  const costs = floors.flatMap(({ floor, room }) =>
    room?.rooms.length
      ? [
          {
            id: floor.id,
            name: floor.name,
            total: room.rooms.reduce(
              (sum, label) => sum + roomQuote(room, label).total,
              0
            ),
          },
        ]
      : []
  )
  if (!costs.length) return null
  return (
    <section className="finish-estimate" aria-label="집 전체 마감재 견적">
      <header>
        <h2>집 전체 마감재 견적</h2>
        <strong>
          {formatPrice(costs.reduce((sum, cost) => sum + cost.total, 0))}
        </strong>
      </header>
      <dl className="floor-finish-costs">
        {costs.map((cost) => (
          <div key={cost.id}>
            <dt>{cost.name}</dt>
            <dd>{formatPrice(cost.total)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
