import { useId, useRef, type KeyboardEvent, type PointerEvent } from "react"

import { Type } from "@/components/kokoro/Type"
import type { Point2, RoomModel } from "../studio/types"
import {
  clampToHouse,
  moveStep,
  normalizeYaw,
  poseForward,
  yawToward,
  type CameraPose,
} from "./render-math"

const width = 280
const height = 170
const cx = width / 2
const cy = height / 2

const arrowSteps: Record<string, Point2> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
}

export function CameraMinimap({
  room,
  pose,
  aspect,
  disabled,
  onPoseChange,
}: {
  room: RoomModel
  pose: CameraPose
  aspect: number
  disabled: boolean
  onPoseChange: (patch: Partial<CameraPose>) => void
}) {
  const hintId = useId()
  const drag = useRef<{ id: number; offset: Point2 | null } | null>(null)
  const halfWidth = room.bounds.width / 2
  const halfDepth = room.bounds.depth / 2
  const scale = Math.min(
    (width - 36) / room.bounds.width,
    (height - 36) / room.bounds.depth
  )
  const px = cx + pose.x * scale
  const py = cy + pose.z * scale

  function plot(points: Point2[]) {
    return points
      .map(
        ([x, z]) =>
          `${cx + (x - halfWidth) * scale},${cy + (z - halfDepth) * scale}`
      )
      .join(" ")
  }

  function position(x: number, z: number) {
    const [nextX, nextZ] = clampToHouse(room, x, z)
    onPoseChange({ x: Number(nextX.toFixed(3)), z: Number(nextZ.toFixed(3)) })
  }

  function point(event: PointerEvent<SVGSVGElement>): Point2 {
    const rect = event.currentTarget.getBoundingClientRect()
    return [
      ((event.clientX - rect.left) * width) / rect.width,
      ((event.clientY - rect.top) * height) / rect.height,
    ]
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (disabled || event.button !== 0 || drag.current) return
    const [x, y] = point(event)
    drag.current = {
      id: event.pointerId,
      offset: Math.hypot(x - px, y - py) <= 13 ? [px - x, py - y] : null,
    }
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    if (disabled || drag.current?.id !== event.pointerId) return
    const [x, y] = point(event)
    const { offset } = drag.current
    if (offset) {
      position((x + offset[0] - cx) / scale, (y + offset[1] - cy) / scale)
    } else if (Math.hypot(x - px, y - py) >= 2) {
      onPoseChange({ yaw: yawToward(px, py, x, y) })
    }
  }

  function stop(event: PointerEvent<SVGSVGElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null
  }

  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    const step = arrowSteps[event.key]
    if (disabled || !step || event.altKey || event.ctrlKey || event.metaKey)
      return
    event.preventDefault()
    const [x, z] = step
    if (event.shiftKey) {
      onPoseChange({ yaw: normalizeYaw(pose.yaw + (x || -z) * moveStep.turn) })
    } else {
      position(pose.x + x * moveStep.distance, pose.z + z * moveStep.distance)
    }
  }

  const halfFov =
    (Math.atan(Math.tan((pose.fov * Math.PI) / 360) * aspect) * 180) / Math.PI
  const [lx, lz] = poseForward(pose.yaw - halfFov)
  const [rx, rz] = poseForward(pose.yaw + halfFov)
  const cone = `M ${px} ${py} L ${px + lx * 43} ${py + lz * 43} A 43 43 0 0 1 ${px + rx * 43} ${py + rz * 43} Z`

  return (
    <div className="render-camera-plan">
      <svg
        className="render-camera-map"
        role="group"
        aria-label="카메라 미니맵"
        aria-describedby={hintId}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        onKeyDown={keyboard}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
      >
        <polygon className="render-map-outline" points={plot(room.outline)} />
        {room.rooms.map((area, index) => (
          <polygon
            key={index}
            className="render-map-room"
            points={plot(area.polygon)}
          />
        ))}
        <path className="render-camera-cone" d={cone} />
        <circle className="render-camera-dot" cx={px} cy={py} r={6} />
      </svg>
      <Type as="p" variant="caption" id={hintId}>
        점을 끌어 이동하고 주변을 끌어 회전해요. 화살표로 이동하고 Shift와
        화살표로 회전할 수 있어요.
      </Type>
    </div>
  )
}
