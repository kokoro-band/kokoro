import { useState, type ReactNode, type RefObject } from "react"
import { ActionButton } from "@seed-design/react"
import { Glasses } from "lucide-react"

import { Type } from "@/components/kokoro/Type"
import { roomAtPoint } from "../house-navigation"
import type { RoomLabel, RoomModel } from "../types"
import { hasSeenVrGuide, rememberVrGuide, type VrGuideMode } from "../vr-guide"

export function VrEntryCard({
  room,
  focusRoom,
  minimap,
  roomNameToggle,
  entryRef,
  guideMode,
  onReturn,
}: {
  room?: RoomModel
  focusRoom: RoomLabel | null
  minimap?: ReactNode
  roomNameToggle: ReactNode
  entryRef: RefObject<HTMLDivElement | null>
  guideMode: VrGuideMode | null
  onReturn: () => void
}) {
  const spawn = room?.spawn ?? [
    (room?.bounds.width ?? 0) / 2,
    (room?.bounds.depth ?? 0) / 2,
  ]
  const startRoom =
    focusRoom ??
    (room && room.rooms[roomAtPoint(room.rooms, spawn[0], spawn[1])])
  return (
    <div className="viewport-overlay vr-entry-overlay">
      <section className="vr-entry-card" aria-labelledby="vr-entry-title">
        <header>
          <Glasses size={24} strokeWidth={1.65} aria-hidden />
          <div>
            <Type variant="title" as="h2" id="vr-entry-title">
              VR 둘러보기
            </Type>
            <Type variant="description" as="p">
              {startRoom
                ? `${startRoom.name}에서 시작해요.`
                : "도면의 시작 위치에서 출발해요."}
            </Type>
          </div>
        </header>
        {minimap && (
          <details className="vr-start-room">
            <summary>시작할 방 바꾸기</summary>
            {minimap}
          </details>
        )}
        {roomNameToggle}
        {guideMode && <VrControls key={guideMode} mode={guideMode} />}
        <div ref={entryRef} className="vr-entry-slot" />
        <ActionButton variant="ghost" size="small" onClick={onReturn}>
          3D로 돌아가기
        </ActionButton>
      </section>
    </div>
  )
}

function VrControls({ mode }: { mode: VrGuideMode }) {
  const [open, setOpen] = useState(() => !hasSeenVrGuide(mode))
  return (
    <details className="vr-controller-guide" open={open}>
      <summary
        onClick={(event) => {
          event.preventDefault()
          if (open) rememberVrGuide(mode)
          setOpen(!open)
        }}
      >
        {mode === "headset" ? "컨트롤러 조작법" : "3D 걷기 조작법"}
      </summary>
      <dl>
        {mode === "headset" ? (
          <>
            <dt>트리거</dt>
            <dd>바닥을 눌러 이동하거나 문을 열고 닫아요.</dd>
            <dt>그립</dt>
            <dd>
              가구를 잡아 옮겨요. 트리거로도 잡을 수 있어요. 잡은 손의 스틱으로
              15°씩 돌려요.
            </dd>
            <dt>왼쪽 스틱</dt>
            <dd>바라보는 방향을 기준으로 걸어요.</dd>
            <dt>오른쪽 스틱</dt>
            <dd>시점을 좌우로 30° 돌려요.</dd>
          </>
        ) : (
          <>
            <dt>걷기</dt>
            <dd>방향키나 화면의 걷기 버튼으로 움직여요.</dd>
            <dt>둘러보기</dt>
            <dd>화면을 끌어 시선을 돌려요.</dd>
          </>
        )}
      </dl>
    </details>
  )
}
