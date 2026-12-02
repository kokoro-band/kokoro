export type CursorTool = "select" | "move" | "pan"
type Point = [x: number, z: number]
export type ScreenBox = {
  left: number
  top: number
  right: number
  bottom: number
}
export type SceneContext = {
  id: string | null
  clientX: number
  clientY: number
  point?: Point
}
const boxBetween = ([x, y]: Point, [otherX, otherY]: Point) => ({
  left: Math.min(x, otherX),
  top: Math.min(y, otherY),
  right: Math.max(x, otherX),
  bottom: Math.max(y, otherY),
})
export type SceneHit =
  | { kind?: "furniture"; id: string; center: Point }
  | { kind: "door"; id: string }

/** Owns pointer gestures before OrbitControls can handle their bubbling events. */
export function bindSceneInteraction({
  element,
  initialTool,
  pick,
  pointAt,
  onSelect,
  onMove,
  onCommit,
  onToggleDoor = () => {},
  onContext,
  onBox,
  canMove,
  onPickFloor = () => {},
  zoomCamera = () => {},
  panCamera,
  orbitCamera,
  setCameraEnabled,
  resetCameraGesture,
}: {
  element: HTMLElement
  initialTool: CursorTool
  pick: (event: MouseEvent) => SceneHit | null
  pointAt: (event: MouseEvent) => Point | null
  onSelect: (id: string | null, extend?: boolean, preserve?: boolean) => void
  onContext?: (context: SceneContext) => void
  onBox?: (box: ScreenBox | null, complete: boolean, extend: boolean) => void
  canMove?: (id: string) => boolean
  onMove: (id: string, point: Point) => boolean
  onCommit: () => void
  onToggleDoor?: (id: string) => void
  /** A click, not a drag, on floor that has no furniture or door on it. */
  onPickFloor?: (point: Point) => void
  /**
   * Scales the camera distance. The select and move tools keep the camera
   * controls off so a drag never pans, so their zoom gestures arrive here.
   */
  zoomCamera?: (factor: number) => void
  panCamera?: (dx: number, dy: number) => void
  orbitCamera?: (dx: number, dy: number) => void
  setCameraEnabled: (enabled: boolean) => void
  resetCameraGesture: () => void
}) {
  let tool = initialTool
  let gesture: {
    pointerId: number
    id: string
    start: [number, number]
    offset: Point
    moved: boolean
  } | null = null
  let doorGesture: {
    pointerId: number
    id: string
    start: Point
    cancelled: boolean
  } | null = null
  let floorGesture: {
    pointerId: number
    start: Point
    cancelled: boolean
  } | null = null
  // A Shift press on furniture adds it to the selection unless it turns into a pan.
  let modifierDrag: {
    pointer: number
    x: number
    y: number
    kind: "pan" | "orbit"
    start: Point
    select?: string
  } | null = null
  const cameraPointers = new Set<number>()
  // Fingers on empty floor. Two of them pinch; held furniture is never pinched.
  const touches = new Map<number, Point>()
  const window = element.ownerDocument.defaultView
  let press: { event: PointerEvent; timer: number } | null = null
  let heldPointer: number | null = null
  let rightDrag: { start: Point; dragged: boolean } | null = null

  function clearPress() {
    window?.clearTimeout(press?.timer)
    press = null
  }

  function openContext(event: MouseEvent) {
    const hit = pick(event)
    const id = hit && hit.kind !== "door" ? hit.id : null
    onContext?.({
      id,
      clientX: event.clientX,
      clientY: event.clientY,
      point: pointAt(event) ?? undefined,
    })
  }

  function context(event: MouseEvent) {
    if (!onContext) return
    stop(event)
    // macOS reports Ctrl+click as a right click; that press orbits instead.
    const orbiting =
      orbitCamera && (event.ctrlKey || modifierDrag?.kind === "orbit")
    if (!orbiting && !rightDrag?.dragged && heldPointer === null)
      openContext(event)
    rightDrag = null
  }

  function cursor() {
    element.style.cursor =
      gesture || modifierDrag || cameraPointers.size
        ? "grabbing"
        : tool === "pan"
          ? "grab"
          : tool === "move"
            ? "move"
            : "default"
  }

  function release(pointerId: number) {
    if (element.hasPointerCapture(pointerId))
      element.releasePointerCapture(pointerId)
  }

  // Cancellation preserves the last preview and commits it once, so undo can
  // restore the starting position even after blur or an unexpected capture loss.
  function finishFurniture() {
    const previous = gesture
    gesture = null
    if (previous) {
      release(previous.pointerId)
      if (previous.moved) onCommit()
    }
    cursor()
  }

  function finishDoor() {
    const previous = doorGesture
    doorGesture = null
    if (previous) release(previous.pointerId)
    cursor()
  }

  function finishModifierDrag() {
    if (!modifierDrag) return
    const id = modifierDrag.pointer
    modifierDrag = null
    release(id)
    cursor()
  }

  function finishCamera() {
    const pointers = [...cameraPointers]
    cameraPointers.clear()
    resetCameraGesture()
    pointers.forEach(release)
    cursor()
  }

  function stop(event: Event) {
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  function down(event: PointerEvent) {
    if (modifierDrag) {
      stop(event)
      return
    }
    // Control-click can arrive as a secondary button on macOS.
    const orbit =
      orbitCamera && event.ctrlKey && (event.button === 0 || event.button === 2)
    const pan =
      panCamera && (event.metaKey || event.shiftKey) && event.button === 0
    if (
      (orbit || pan) &&
      event.pointerType === "mouse" &&
      event.isPrimary &&
      !gesture &&
      !doorGesture &&
      !cameraPointers.size &&
      !touches.size
    ) {
      stop(event)
      floorGesture = null
      const hit =
        event.shiftKey && !event.metaKey && !orbit ? pick(event) : null
      modifierDrag = {
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        kind: orbit ? "orbit" : "pan",
        start: [event.clientX, event.clientY],
        select: hit && hit.kind !== "door" ? hit.id : undefined,
      }
      element.setPointerCapture(event.pointerId)
      cursor()
      return
    }
    clearPress()
    heldPointer = null
    if (event.button === 2)
      rightDrag = { start: [event.clientX, event.clientY], dragged: false }
    if (
      onContext &&
      window &&
      event.pointerType === "touch" &&
      event.isPrimary
    ) {
      press = {
        event,
        timer: window.setTimeout(() => {
          finish()
          heldPointer = event.pointerId
          openContext(event)
        }, 550),
      }
    }
    if (tool === "pan") {
      cameraPointers.add(event.pointerId)
      cursor()
      return
    }
    stop(event)
    // A second finger makes it a multi-touch gesture, never a click.
    if (!event.isPrimary) floorGesture = null
    if (event.pointerType === "touch") {
      if (event.isPrimary) touches.clear()
      if (!gesture && !doorGesture && touches.size < 2)
        touches.set(event.pointerId, [event.clientX, event.clientY])
    }
    if (gesture || doorGesture || event.button !== 0 || !event.isPrimary) return
    const hit = pick(event)
    if (hit && (hit.kind === "door" || tool === "move")) touches.clear()
    if (hit?.kind === "door") {
      doorGesture = {
        pointerId: event.pointerId,
        id: hit.id,
        start: [event.clientX, event.clientY],
        cancelled: false,
      }
      element.setPointerCapture(event.pointerId)
      element.style.cursor = "pointer"
      return
    }
    if (hit && event.shiftKey) {
      onSelect(hit.id, true)
      return
    }
    if (hit && tool === "move" && canMove) onSelect(hit.id, false, true)
    else if (hit || !onBox) onSelect(hit?.id ?? null)
    floorGesture = hit
      ? null
      : {
          pointerId: event.pointerId,
          start: [event.clientX, event.clientY],
          cancelled: false,
        }
    if (tool !== "move" || !hit || canMove?.(hit.id) === false) return
    const point = pointAt(event)
    if (!point) return
    gesture = {
      pointerId: event.pointerId,
      id: hit.id,
      start: [event.clientX, event.clientY],
      offset: [hit.center[0] - point[0], hit.center[1] - point[1]],
      moved: false,
    }
    element.setPointerCapture(event.pointerId)
    cursor()
  }

  function move(event: PointerEvent) {
    if (modifierDrag) {
      stop(event)
      if (modifierDrag.pointer === event.pointerId) {
        if (
          modifierDrag.kind === "orbit" &&
          (!event.ctrlKey || !event.buttons)
        ) {
          finishModifierDrag()
          return
        }
        const updateCamera =
          modifierDrag.kind === "orbit" ? orbitCamera : panCamera
        updateCamera?.(
          event.clientX - modifierDrag.x,
          event.clientY - modifierDrag.y
        )
        modifierDrag.x = event.clientX
        modifierDrag.y = event.clientY
        if (
          Math.hypot(
            event.clientX - modifierDrag.start[0],
            event.clientY - modifierDrag.start[1]
          ) >= 4
        )
          modifierDrag.select = undefined
      }
      return
    }
    const screen: Point = [event.clientX, event.clientY]
    if (
      press &&
      Math.hypot(
        screen[0] - press.event.clientX,
        screen[1] - press.event.clientY
      ) >= 5
    )
      clearPress()
    if (
      rightDrag &&
      event.buttons & 2 &&
      Math.hypot(
        screen[0] - rightDrag.start[0],
        screen[1] - rightDrag.start[1]
      ) >= 4
    )
      rightDrag.dragged = true
    if (tool === "pan") return
    stop(event)
    const touched = touches.get(event.pointerId)
    if (touched && touches.size === 2) {
      const [other] = [...touches].flatMap(([id, point]) =>
        id === event.pointerId ? [] : [point]
      )
      const before = Math.hypot(touched[0] - other[0], touched[1] - other[1])
      const after = Math.hypot(
        event.clientX - other[0],
        event.clientY - other[1]
      )
      touches.set(event.pointerId, [event.clientX, event.clientY])
      if (before > 0 && after > 0) zoomCamera(before / after)
      return
    }
    // A lone finger keeps its place current, so a pinch starts from there.
    if (touched) touches.set(event.pointerId, [event.clientX, event.clientY])
    if (doorGesture) {
      if (
        event.pointerId === doorGesture.pointerId &&
        Math.hypot(
          event.clientX - doorGesture.start[0],
          event.clientY - doorGesture.start[1]
        ) >= 3
      )
        doorGesture.cancelled = true
      return
    }
    if (
      floorGesture?.pointerId === event.pointerId &&
      Math.hypot(
        event.clientX - floorGesture.start[0],
        event.clientY - floorGesture.start[1]
      ) >= 3
    )
      floorGesture.cancelled = true
    if (
      onBox &&
      floorGesture?.cancelled &&
      floorGesture.pointerId === event.pointerId &&
      event.pointerType !== "touch" &&
      event.buttons & 1
    ) {
      if (!element.hasPointerCapture(event.pointerId))
        element.setPointerCapture(event.pointerId)
      onBox(boxBetween(floorGesture.start, screen), false, event.shiftKey)
      return
    }
    if (!gesture) {
      cursor()
      if (pick(event)?.kind === "door") element.style.cursor = "pointer"
      return
    }
    if (!gesture || gesture.pointerId !== event.pointerId) return
    if (
      !gesture.moved &&
      Math.hypot(
        event.clientX - gesture.start[0],
        event.clientY - gesture.start[1]
      ) < 3
    )
      return
    const point = pointAt(event)
    if (
      point &&
      onMove(gesture.id, [
        point[0] + gesture.offset[0],
        point[1] + gesture.offset[1],
      ])
    )
      gesture.moved = true
  }

  function up(event: PointerEvent) {
    if (modifierDrag) {
      stop(event)
      if (modifierDrag.pointer === event.pointerId) {
        const select = modifierDrag.select
        finishModifierDrag()
        if (select) onSelect(select, true)
      }
      return
    }
    clearPress()
    if (heldPointer === event.pointerId) {
      stop(event)
      return
    }
    if (tool === "pan") {
      cameraPointers.delete(event.pointerId)
      cursor()
      return
    }
    stop(event)
    touches.delete(event.pointerId)
    if (doorGesture?.pointerId === event.pointerId) {
      const previous = doorGesture
      const hit = pick(event)
      finishDoor()
      if (
        !previous.cancelled &&
        Math.hypot(
          event.clientX - previous.start[0],
          event.clientY - previous.start[1]
        ) < 3 &&
        hit?.kind === "door" &&
        hit.id === previous.id
      )
        onToggleDoor(previous.id)
      return
    }
    if (gesture?.pointerId === event.pointerId) finishFurniture()
    if (floorGesture?.pointerId === event.pointerId) {
      const previous = floorGesture
      floorGesture = null
      const point =
        !previous.cancelled &&
        Math.hypot(
          event.clientX - previous.start[0],
          event.clientY - previous.start[1]
        ) < 3
          ? pointAt(event)
          : null
      if (onBox && previous.cancelled && event.pointerType !== "touch") {
        onBox(
          boxBetween(previous.start, [event.clientX, event.clientY]),
          true,
          event.shiftKey
        )
        release(event.pointerId)
      } else if (point) {
        if (onBox && !event.shiftKey) onSelect(null)
        if (!event.shiftKey) onPickFloor(point)
      }
    }
  }

  function cancel(event: PointerEvent) {
    if (modifierDrag?.pointer === event.pointerId) finishModifierDrag()
    clearPress()
    if (floorGesture?.pointerId === event.pointerId) {
      floorGesture = null
      onBox?.(null, false, false)
    }
    touches.delete(event.pointerId)
    if (doorGesture?.pointerId === event.pointerId) finishDoor()
    if (gesture?.pointerId === event.pointerId) finishFurniture()
    if (cameraPointers.has(event.pointerId)) finishCamera()
  }

  function wheel(event: WheelEvent) {
    if (tool === "pan" || !event.deltaY) return
    stop(event)
    // Same step as OrbitControls, including the stronger trackpad pinch.
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1
    const amount =
      Math.abs(event.deltaY) * lines * (event.ctrlKey ? 10 : 1) * 0.01
    const scale = 0.95 ** amount
    zoomCamera(event.deltaY < 0 ? scale : 1 / scale)
  }

  function finish() {
    finishModifierDrag()
    clearPress()
    const floorPointer = floorGesture?.pointerId
    floorGesture = null
    if (floorPointer !== undefined) release(floorPointer)
    onBox?.(null, false, false)
    touches.clear()
    finishDoor()
    finishFurniture()
    finishCamera()
  }

  function escape(event: KeyboardEvent) {
    if (event.key === "Escape") finish()
  }

  function releaseControl(event: KeyboardEvent) {
    if (
      event.key === "Control" &&
      !event.ctrlKey &&
      modifierDrag?.kind === "orbit"
    )
      finishModifierDrag()
  }

  function contextMenu(event: MouseEvent) {
    if (event.ctrlKey || modifierDrag?.kind === "orbit") stop(event)
  }

  function setTool(next: CursorTool) {
    if (next === tool) return
    finish()
    tool = next
    setCameraEnabled(tool === "pan")
    cursor()
  }

  setCameraEnabled(tool === "pan")
  cursor()
  element.addEventListener("contextmenu", context, true)
  element.addEventListener("pointerdown", down, true)
  element.addEventListener("pointermove", move, true)
  element.addEventListener("pointerup", up, true)
  element.addEventListener("pointercancel", cancel, true)
  element.addEventListener("lostpointercapture", cancel)
  element.addEventListener("wheel", wheel, { capture: true, passive: false })
  window?.addEventListener("blur", finish)
  window?.addEventListener("keydown", escape)
  if (orbitCamera) {
    element.addEventListener("contextmenu", contextMenu, true)
    window?.addEventListener("keyup", releaseControl)
  }
  return {
    setTool,
    dispose() {
      element.removeEventListener("contextmenu", context, true)
      element.removeEventListener("pointerdown", down, true)
      element.removeEventListener("pointermove", move, true)
      element.removeEventListener("pointerup", up, true)
      element.removeEventListener("pointercancel", cancel, true)
      element.removeEventListener("lostpointercapture", cancel)
      element.removeEventListener("wheel", wheel, true)
      window?.removeEventListener("blur", finish)
      window?.removeEventListener("keydown", escape)
      if (orbitCamera) {
        element.removeEventListener("contextmenu", contextMenu, true)
        window?.removeEventListener("keyup", releaseControl)
      }
      finish()
      element.style.cursor = ""
    },
  }
}
