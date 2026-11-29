import { useMemo } from "react"
import { startFinishDrag } from "../finish-drag"
import { floorTextureUrl } from "../floor-patterns"
import { formatPrice } from "../format"
import {
  finishCatalog,
  finishId,
  roomQuote,
  type Surface,
} from "../room-finishes"
import type { RoomModel } from "../types"
import "./room-finishes.css"

export function FinishPalette({
  model,
  index,
  onSelect,
  draggable,
}: {
  model: RoomModel
  index: number | null
  draggable: boolean
  onSelect: (index: number | null, surface: Surface, id: string) => void
}) {
  const targets = index === null ? model.rooms : [model.rooms[index]]
  return (
    <div className="panel-body finish-palette">
      <h3>
        {index === null
          ? "집 전체에 적용"
          : `${model.rooms[index].name}에 적용`}
      </h3>
      {draggable && (
        <p className="finish-drag-help">
          바닥재는 방 바닥에 끌어 놓으세요. 3D에서 안쪽 벽면에 놓으면 그 방의 벽
          전체에 적용돼요.
        </p>
      )}
      {(["floorFinish", "wallFinish"] as const).map((surface) => (
        <fieldset key={surface}>
          <legend>{surface === "floorFinish" ? "바닥재" : "벽 마감재"}</legend>
          {Object.entries(finishCatalog[surface]).map(([id, finish]) => {
            const selected = targets.every(
              (room) => finishId(room, surface) === id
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
                aria-label={finish.name}
                aria-pressed={selected}
                onClick={() => onSelect(index, surface, id)}
              >
                <span
                  aria-hidden="true"
                  className={"finish-swatch finish-" + id}
                  style={{
                    backgroundColor: finish.color,
                    backgroundImage:
                      surface === "floorFinish"
                        ? `url(${floorTextureUrl(id)})`
                        : undefined,
                  }}
                />
                <span>
                  {finish.name}
                  <small>㎡당 {formatPrice(finish.price)}</small>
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

export function FinishEstimate({ model }: { model: RoomModel }) {
  const quotes = useMemo(
    () => model.rooms.map((room) => roomQuote(model, room)),
    [model]
  )
  return (
    <section className="finish-estimate" aria-label="마감재 예제 견적">
      <header>
        <h2>마감재 예제 견적</h2>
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
              {q.floor.name} · 바닥 {q.floorArea.toFixed(2)}㎡
            </span>
            <b>{formatPrice(q.floorCost)}</b>
          </p>
          <p>
            <span>
              {q.wall.name} · 벽 {q.wallArea.toFixed(2)}㎡
            </span>
            <b>{formatPrice(q.wallCost)}</b>
          </p>
          <small>문과 창 {q.openingArea.toFixed(2)}㎡ 차감</small>
        </details>
      ))}
      <small>재료비는 예제 단가 기준이며 시공비는 별도예요.</small>
    </section>
  )
}
