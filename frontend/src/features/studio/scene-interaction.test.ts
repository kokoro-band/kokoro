// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { PerspectiveCamera, MOUSE, TOUCH } from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"

import {
  bindSceneInteraction,
  type CursorTool,
  type SceneHit,
  type ScreenBox,
} from "./scene-interaction"

const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  document.body.replaceChildren()
})

function setup(
  tool: CursorTool = "move",
  onBox?: (box: ScreenBox | null, complete: boolean, extend: boolean) => void,
  orbitEnabled = true
) {
  const element = document.createElement("canvas")
  document.body.append(element)
  Object.defineProperties(element, {
    clientWidth: { value: 600 },
    clientHeight: { value: 400 },
  })
  const captures = new Set<number>()
  element.setPointerCapture = (id) => {
    captures.add(id)
  }
  element.hasPointerCapture = (id) => captures.has(id)
  element.releasePointerCapture = (id) => {
    captures.delete(id)
  }
  const camera = new PerspectiveCamera(40, 1.5, 0.1, 100)
  camera.position.set(2, 10, 11)
  // Match production registration order: OrbitControls binds first, then our
  // capture listener must prevent it from starting a competing gesture.
  const controls = new OrbitControls(camera, element)
  controls.enableDamping = false
  controls.enableRotate = orbitEnabled
  controls.target.set(2, 0, 1)
  controls.update()
  controls.mouseButtons.LEFT = MOUSE.PAN
  controls.mouseButtons.RIGHT = MOUSE.ROTATE
  controls.touches.ONE = TOUCH.PAN
  const pick = vi.fn<() => SceneHit | null>(() => ({
    id: "chair",
    center: [0, 0] as [number, number],
  }))
  const onSelect = vi.fn()
  const onMove = vi.fn(() => true)
  const onCommit = vi.fn()
  const onToggleDoor = vi.fn()
  const orbitCamera = orbitEnabled
    ? (dx: number, dy: number) => {
        controls.rotateLeft((2 * Math.PI * dx) / element.clientHeight)
        controls.rotateUp((2 * Math.PI * dy) / element.clientHeight)
      }
    : undefined
  const onContext = vi.fn()
  const canMove = vi.fn(() => true)
  const interaction = bindSceneInteraction({
    orbitCamera,
    element,
    initialTool: tool,
    pick,
    pointAt: (event) => [event.clientX / 10, event.clientY / 10],
    onSelect,
    onMove,
    onCommit,
    onToggleDoor,
    panCamera: (dx, dy) => controls.pan(dx, dy),
    onContext,
    onBox,
    canMove,
    setCameraEnabled: (enabled) => {
      controls.enabled = enabled
    },
    resetCameraGesture: () => {
      controls.disconnect()
      controls.connect(element)
    },
  })
  cleanups.push(() => {
    interaction.dispose()
    controls.dispose()
  })
  const pointer = (
    type: string,
    x = 100,
    y = 100,
    options: PointerEventInit = {}
  ) => {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      isPrimary: true,
      clientX: x,
      clientY: y,
      ...options,
    })
    element.dispatchEvent(event)
    return event
  }
  const position = () => [
    ...camera.position.toArray(),
    ...camera.quaternion.toArray(),
    ...controls.target.toArray(),
  ]
  return {
    onToggleDoor,
    onContext,
    canMove,
    element,
    captures,
    camera,
    controls,
    interaction,
    pointer,
    pick,
    onSelect,
    onMove,
    onCommit,
    position,
  }
}

describe("scene gesture ownership", () => {
  it.each(["select", "move", "pan"] as const)(
    "orbits both camera axes around the existing target with Ctrl in %s mode",
    (tool) => {
      const s = setup(tool)
      const target = s.controls.target.clone()
      const radius = s.camera.position.distanceTo(target)
      const azimuth = s.controls.getAzimuthalAngle()
      const polar = s.controls.getPolarAngle()
      s.pointer("pointerdown", 100, 100, { ctrlKey: true })
      s.pointer("pointermove", 120, 110, { ctrlKey: true })
      s.pointer("pointerup", 120, 110, { ctrlKey: true })

      expect(s.controls.getAzimuthalAngle()).toBeLessThan(azimuth)
      expect(s.controls.getPolarAngle()).toBeLessThan(polar)
      expect(s.controls.target).toEqual(target)
      expect(s.camera.position.distanceTo(target)).toBeCloseTo(radius)
      expect(s.pick).not.toHaveBeenCalled()
      expect(s.onSelect).not.toHaveBeenCalled()
      expect(s.onMove).not.toHaveBeenCalled()
      expect(s.onCommit).not.toHaveBeenCalled()
      expect(s.captures.size).toBe(0)

      const lastPose = s.position()
      s.pointer("pointerdown")
      s.pointer("pointermove", 125, 110)
      s.pointer("pointerup", 125, 110)
      if (tool === "pan") {
        expect(s.controls.target).not.toEqual(target)
        expect(s.onSelect).not.toHaveBeenCalled()
      } else {
        // A move-mode press also marks the start of a drag.
        expect(s.onSelect).toHaveBeenCalledExactlyOnceWith(
          ...(tool === "move" ? (["chair", false, true] as const) : ["chair"])
        )
        expect(s.position()).toEqual(lastPose)
        expect(s.onCommit).toHaveBeenCalledTimes(tool === "move" ? 1 : 0)
      }
    }
  )

  it("orbits when macOS reports Ctrl+click as secondary and suppresses its menu", () => {
    const s = setup("move")
    const target = s.controls.target.clone()
    const pose = s.position()
    s.pointer("pointerdown", 100, 100, { ctrlKey: true, button: 2, buttons: 2 })
    expect(
      s.pointer("contextmenu", 100, 100, { button: 2 }).defaultPrevented
    ).toBe(true)
    s.pointer("pointermove", 120, 112, {
      ctrlKey: true,
      button: -1,
      buttons: 2,
    })
    s.pointer("pointerup", 120, 112, { ctrlKey: true, button: 2 })
    expect(s.position()).not.toEqual(pose)
    expect(s.controls.target).toEqual(target)
    expect(
      s.pointer("contextmenu", 120, 112, { ctrlKey: true, button: 2 })
        .defaultPrevented
    ).toBe(true)
    // A plain right-click after the orbit opens the canvas menu instead.
    expect(
      s.pointer("contextmenu", 120, 112, { button: 2 }).defaultPrevented
    ).toBe(true)
    expect(s.onContext).toHaveBeenCalledOnce()
    expect(s.onCommit).not.toHaveBeenCalled()
  })

  it.each([
    "pointercancel",
    "lostpointercapture",
    "blur",
    "Control",
    "no modifier",
  ] as const)(
    "stops Ctrl orbit on %s and resumes the selected tool on the next drag",
    (end) => {
      const s = setup("move")
      s.pointer("pointerdown", 100, 100, { ctrlKey: true })
      s.pointer("pointermove", 120, 110, { ctrlKey: true })
      const pose = s.position()
      if (end === "blur") window.dispatchEvent(new Event("blur"))
      else if (end === "Control")
        window.dispatchEvent(new KeyboardEvent("keyup", { key: end }))
      else if (end === "no modifier") s.pointer("pointermove", 140, 130)
      else s.pointer(end, 120, 110)
      s.pointer("pointermove", 160, 150, { ctrlKey: true })
      s.pointer("pointerup", 160, 150)
      expect(s.position()).toEqual(pose)
      expect(s.captures.size).toBe(0)
      expect(s.onMove).not.toHaveBeenCalled()
      expect(s.onCommit).not.toHaveBeenCalled()
      s.pointer("pointerdown")
      s.pointer("pointermove", 120, 115)
      s.pointer("pointerup", 120, 115)
      expect(s.onCommit).toHaveBeenCalledOnce()
    }
  )

  it("keeps ordinary furniture interaction when orbit is unavailable in 2D", () => {
    const s = setup("move", undefined, false)
    const pose = s.position()
    s.pointer("pointerdown", 100, 100, { ctrlKey: true })
    s.pointer("pointermove", 120, 110, { ctrlKey: true })
    s.pointer("pointerup", 120, 110, { ctrlKey: true })

    expect(s.position()).toEqual(pose)
    expect(s.onSelect).toHaveBeenCalledExactlyOnceWith("chair", false, true)
    expect(s.onCommit).toHaveBeenCalledOnce()
  })

  it.each([
    ["select", "metaKey"],
    ["move", "shiftKey"],
    ["pan", "shiftKey"],
  ] as const)(
    "temporarily pans from %s with %s without editing the picked chair",
    (tool, modifier) => {
      const s = setup(tool)
      const start = s.position()
      s.pointer("pointerdown", 100, 100, { [modifier]: true })
      s.pointer("pointermove", 155, 130)
      s.pointer("pointerup", 155, 130)
      expect(s.controls.target.length()).toBeGreaterThan(0)
      expect(s.camera.quaternion.toArray()).toEqual(start.slice(3, 7))
      expect(s.onMove).not.toHaveBeenCalled()
      expect(s.onSelect).not.toHaveBeenCalled()
      expect(s.onCommit).not.toHaveBeenCalled()
      expect(s.captures.size).toBe(0)
      expect(s.element.style.cursor).toBe(
        tool === "pan" ? "grab" : tool === "move" ? "move" : "default"
      )
      if (tool === "move") {
        s.pointer("pointerdown")
        s.pointer("pointermove", 140, 115)
        s.pointer("pointerup", 140, 115)
        expect(s.onCommit).toHaveBeenCalledOnce()
      }
    }
  )

  it.each(["pointercancel", "lostpointercapture", "blur", "Escape"] as const)(
    "releases a temporary pan on %s and leaves the chair editable",
    (method) => {
      const s = setup("move")
      s.pointer("pointerdown", 90, 60, { shiftKey: true })
      s.pointer("pointermove", 120, 60)
      const pose = s.position()
      if (method === "blur") window.dispatchEvent(new Event("blur"))
      else if (method === "Escape")
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      else s.pointer(method, 120, 60)
      s.pointer("pointermove", 190, 70)
      expect(s.position()).toEqual(pose)
      expect(s.captures.size).toBe(0)
      expect(s.onMove).not.toHaveBeenCalled()
      expect(s.onSelect).not.toHaveBeenCalled()
      s.pointer("pointerdown")
      s.pointer("pointermove", 125, 110)
      s.pointer("pointerup", 125, 110)
      expect(s.onCommit).toHaveBeenCalledOnce()
    }
  )

  it.each(["select", "move"] as const)(
    "toggles a door on release in %s mode without moving furniture or camera",
    (tool) => {
      const s = setup(tool)
      s.pick.mockReturnValue({ kind: "door", id: "door-1" })
      const before = s.position()
      s.pointer("pointerdown")
      expect(s.onToggleDoor).not.toHaveBeenCalled()
      s.pointer("pointerup")
      expect(s.onToggleDoor).toHaveBeenCalledExactlyOnceWith("door-1")
      expect(s.onMove).not.toHaveBeenCalled()
      expect(s.onSelect).not.toHaveBeenCalled()
      expect(s.onCommit).not.toHaveBeenCalled()
      expect(s.position()).toEqual(before)
      expect(s.captures.size).toBe(0)
    }
  )

  it("never toggles doors in pan mode or after a drag that returns to its start", () => {
    const s = setup("pan")
    s.pick.mockReturnValue({ kind: "door", id: "door-1" })
    s.pointer("pointerdown")
    s.pointer("pointerup")
    s.interaction.setTool("move")
    s.pointer("pointerdown")
    s.pointer("pointermove", 150, 150)
    s.pointer("pointermove", 100, 100)
    s.pointer("pointerup")
    expect(s.onToggleDoor).not.toHaveBeenCalled()
  })

  it.each(["pointercancel", "lostpointercapture", "blur", "Escape", "tool"])(
    "cancels a pending door click on %s",
    (reason) => {
      const s = setup()
      s.pick.mockReturnValue({ kind: "door", id: "door-1" })
      s.pointer("pointerdown")
      if (reason === "blur") window.dispatchEvent(new Event("blur"))
      else if (reason === "Escape")
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      else if (reason === "tool") s.interaction.setTool("select")
      else s.pointer(reason)
      s.pointer("pointerup")
      expect(s.onToggleDoor).not.toHaveBeenCalled()
      expect(s.captures.size).toBe(0)
    }
  )

  it("ignores another pointer and a release over a different door", () => {
    const s = setup()
    s.pick.mockReturnValue({ kind: "door", id: "door-1" })
    s.pointer("pointerdown")
    s.pointer("pointerup", 100, 100, { pointerId: 2, isPrimary: false })
    expect(s.onToggleDoor).not.toHaveBeenCalled()
    s.pick.mockReturnValue({ kind: "door", id: "door-2" })
    s.pointer("pointerup")
    expect(s.onToggleDoor).not.toHaveBeenCalled()
  })

  it("moves furniture with grip offset but never starts OrbitControls", () => {
    const s = setup()
    const before = s.position()
    s.pointer("pointerdown")
    s.pointer("pointermove", 101, 101)
    expect(s.onMove).not.toHaveBeenCalled()
    s.pointer("pointermove", 120, 130)
    expect(s.onMove).toHaveBeenCalledWith("chair", [2, 3])
    s.pointer("pointerup", 120, 130)
    s.controls.update()
    expect(s.position()).toEqual(before)
    expect(s.onCommit).toHaveBeenCalledTimes(1)
    expect(s.captures.size).toBe(0)
  })

  it("selects without moving furniture or camera", () => {
    const s = setup("select")
    const before = s.position()
    s.pointer("pointerdown")
    s.pointer("pointermove", 160, 140)
    s.pointer("pointerup")
    expect(s.onSelect).toHaveBeenCalledWith("chair")
    expect(s.onMove).not.toHaveBeenCalled()
    expect(s.onCommit).not.toHaveBeenCalled()
    expect(s.position()).toEqual(before)
  })

  it("does not move the camera when dragging empty space in furniture mode", () => {
    const s = setup()
    s.pick.mockReturnValue(null!)
    const before = s.position()
    s.pointer("pointerdown")
    s.pointer("pointermove", 170, 180)
    s.pointer("pointerup")
    expect(s.onSelect).toHaveBeenCalledWith(null)
    expect(s.onMove).not.toHaveBeenCalled()
    expect(s.position()).toEqual(before)
  })

  it("pans the real camera over furniture without selecting or moving it", () => {
    const s = setup("pan")
    const before = s.position()
    s.pointer("pointerdown")
    s.pointer("pointermove", 160, 140)
    s.pointer("pointerup", 160, 140)
    expect(s.position()).not.toEqual(before)
    expect(s.pick).not.toHaveBeenCalled()
    expect(s.onSelect).not.toHaveBeenCalled()
    expect(s.onMove).not.toHaveBeenCalled()
  })

  it("rotates with the right button only in camera mode", () => {
    const s = setup("pan")
    const before = s.camera.quaternion.clone()
    s.pointer("pointerdown", 100, 100, { button: 2, buttons: 2 })
    s.pointer("pointermove", 170, 150, { button: 2, buttons: 2 })
    s.pointer("pointerup", 170, 150, { button: 2 })
    expect(s.camera.quaternion.equals(before)).toBe(false)
    s.interaction.setTool("move")
    const after = s.position()
    s.pointer("pointerdown", 100, 100, { button: 2, buttons: 2 })
    s.pointer("pointermove", 170, 150, { button: 2, buttons: 2 })
    s.pointer("pointerup", 170, 150, { button: 2 })
    expect(s.position()).toEqual(after)
    expect(s.onMove).not.toHaveBeenCalled()
  })

  it.each(["blur", "pointercancel", "lostpointercapture"])(
    "releases camera captures on %s",
    (end) => {
      const s = setup("pan")
      s.pointer("pointerdown")
      s.pointer("pointermove", 130, 130)
      if (end === "blur") window.dispatchEvent(new Event("blur"))
      else s.pointer(end)
      expect(s.captures.size).toBe(0)
      const before = s.position()
      s.pointer("pointermove", 160, 160)
      expect(s.position()).toEqual(before)
      s.pointer("pointerdown", 160, 160)
      s.pointer("pointermove", 180, 180)
      expect(s.position()).not.toEqual(before)
    }
  )

  it("preserves the camera across a tool switch and does not resume an old drag", () => {
    const s = setup("pan")
    s.pointer("pointerdown")
    s.pointer("pointermove", 150, 150)
    const before = s.position()
    s.interaction.setTool("move")
    expect(s.captures.size).toBe(0)
    s.pointer("pointermove", 180, 180)
    s.interaction.setTool("pan")
    s.controls.update()
    s.pointer("pointermove", 210, 210)
    s.position().forEach((value, index) =>
      expect(value).toBeCloseTo(before[index], 10)
    )
    s.pointer("pointerdown", 210, 210)
    s.pointer("pointermove", 230, 230)
    expect(s.position()).not.toEqual(before)
  })

  it("ignores a second touch when moving furniture", () => {
    const s = setup()
    s.pointer("pointerdown", 100, 100, { pointerType: "touch" })
    s.pointer("pointerdown", 110, 110, {
      pointerType: "touch",
      pointerId: 2,
      isPrimary: false,
    })
    s.pointer("pointermove", 150, 150, { pointerId: 2, isPrimary: false })
    s.pointer("pointercancel", 150, 150, { pointerId: 2, isPrimary: false })
    s.pointer("pointerup", 150, 150, { pointerId: 2, isPrimary: false })
    expect(s.onMove).not.toHaveBeenCalled()
    expect(s.onCommit).not.toHaveBeenCalled()
    s.pointer("pointermove", 120, 120)
    s.pointer("pointerup")
    expect(s.onCommit).toHaveBeenCalledTimes(1)
  })

  it.each(["pointercancel", "lostpointercapture", "blur", "Escape", "switch"])(
    "finishes exactly once on %s and accepts the next gesture",
    (end) => {
      const s = setup()
      s.pointer("pointerdown")
      s.pointer("pointermove", 140, 140)
      if (end === "blur") window.dispatchEvent(new Event("blur"))
      else if (end === "Escape")
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      else if (end === "switch") s.interaction.setTool("select")
      else s.pointer(end)
      s.pointer("pointerup")
      expect(s.onCommit).toHaveBeenCalledTimes(1)
      expect(s.captures.size).toBe(0)
      s.interaction.setTool("move")
      s.pointer("pointerdown")
      s.pointer("pointermove", 160, 160)
      s.pointer("pointerup")
      expect(s.onCommit).toHaveBeenCalledTimes(2)
    }
  )

  it("does not commit a click or a rejected placement", () => {
    const s = setup()
    s.onMove.mockReturnValue(false)
    s.pointer("pointerdown")
    s.pointer("pointermove", 130, 130)
    s.pointer("pointerup")
    expect(s.onCommit).not.toHaveBeenCalled()
  })
})

it("picks a furniture context menu and cancels it after an orbit drag", () => {
  const scene = setup("pan")
  scene.element.dispatchEvent(
    new MouseEvent("contextmenu", { button: 2, clientX: 110, clientY: 120 })
  )
  expect(scene.onContext).toHaveBeenCalledExactlyOnceWith({
    id: "chair",
    point: [11, 12],
    clientX: 110,
    clientY: 120,
  })
  scene.pointer("pointerdown", 110, 120, { button: 2, buttons: 2 })
  scene.pointer("pointermove", 130, 150, { button: 2, buttons: 2 })
  scene.pointer("pointerup", 130, 150, { button: 2 })
  scene.element.dispatchEvent(
    new MouseEvent("contextmenu", { button: 2, clientX: 130, clientY: 150 })
  )
  expect(scene.onContext).toHaveBeenCalledTimes(1)
})

it("opens a touch menu on hold and cancels when the finger moves", () => {
  vi.useFakeTimers()
  try {
    const scene = setup()
    scene.pointer("pointerdown", 100, 100, { pointerType: "touch" })
    vi.advanceTimersByTime(550)
    scene.pointer("pointerup", 100, 100, { pointerType: "touch" })
    expect(scene.onContext).toHaveBeenCalledTimes(1)
    scene.pointer("pointerdown", 100, 100, { pointerType: "touch" })
    scene.pointer("pointermove", 120, 120, { pointerType: "touch" })
    vi.advanceTimersByTime(550)
    expect(scene.onContext).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

it("shift-selects, draws a floor selection box and refuses a locked drag", () => {
  const onBox = vi.fn()
  const scene = setup("move", onBox)
  scene.pointer("pointerdown", 100, 100, { shiftKey: true })
  scene.pointer("pointerup", 100, 100, { shiftKey: true })
  expect(scene.onSelect).toHaveBeenCalledWith("chair", true)
  scene.canMove.mockReturnValue(false)
  scene.pointer("pointerdown")
  scene.pointer("pointermove", 150, 170)
  expect(scene.onMove).not.toHaveBeenCalled()
  scene.pick.mockReturnValue(null)
  scene.pointer("pointerdown", 100, 100)
  scene.pointer("pointermove", 140, 150)
  scene.pointer("pointerup", 160, 180)
  expect(onBox).toHaveBeenLastCalledWith(
    { left: 100, top: 100, right: 160, bottom: 180 },
    true,
    false
  )
  expect(scene.captures.size).toBe(0)
})
