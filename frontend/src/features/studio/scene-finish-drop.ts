import * as THREE from "three"
import { draggedFinish, type ApplyFinish } from "./finish-drag"
import { roomAtPoint } from "./house-navigation"
import { roomWallFaces, type Surface } from "./room-finishes"
import type { RoomModel } from "./types"

type FinishTarget = { index: number; surface: Surface }

export function createFinishPicker(
  model: RoomModel,
  room: THREE.Group,
  furniture: THREE.Group
) {
  const floor = room.getObjectByName("room-floor")
  const faces = model.rooms.flatMap((label, index) =>
    roomWallFaces(model, label).map((face) => ({ ...face, index }))
  )
  return (ray: THREE.Raycaster): FinishTarget | null => {
    // Furniture and window or door meshes occlude the target. Labels and drafting lines do not.
    const meshes: THREE.Mesh[] = []
    const collect = (object: THREE.Object3D) => {
      if (object instanceof THREE.Mesh) meshes.push(object)
    }
    room.traverseVisible(collect)
    furniture.traverseVisible(collect)
    const hit = ray.intersectObjects(meshes, false)[0]
    if (!hit?.face) return null
    const x = hit.point.x + model.bounds.width / 2
    const z = hit.point.z + model.bounds.depth / 2
    if (hit.object.userData.finishCeiling) {
      const index = roomAtPoint(model.rooms, x, z)
      return index < 0 ? null : { index, surface: "ceilingFinish" }
    }
    const normal = hit.face.normal
    if (hit.object === floor && normal.z > 0.99) {
      const index = roomAtPoint(model.rooms, x, z)
      return index < 0 ? null : { index, surface: "floorFinish" }
    }
    // Structural wall boxes use local X along the wall and local Z towards either room.
    const wall = hit.object.userData.finishWall as
      | RoomModel["walls"][number]
      | undefined
    if (!wall || Math.abs(normal.z) < 0.99) return null
    const dx = wall.b[0] - wall.a[0]
    const dz = wall.b[1] - wall.a[1]
    const along =
      ((x - wall.a[0]) * dx + (z - wall.a[1]) * dz) / Math.hypot(dx, dz)
    const face = faces.find(
      (candidate) =>
        candidate.wall === wall &&
        candidate.side === Math.sign(normal.z) &&
        along >= candidate.from &&
        along <= candidate.to
    )
    return face ? { index: face.index, surface: "wallFinish" } : null
  }
}

export function bindFinishDrop(
  canvas: HTMLCanvasElement,
  model: RoomModel,
  pick: (event: DragEvent) => FinishTarget | null,
  apply: ApplyFinish
) {
  const hint = canvas.ownerDocument.createElement("span")
  hint.className = "catalog-drop-hint"
  hint.setAttribute("role", "status")
  hint.hidden = true
  canvas.after(hint)
  function clear() {
    hint.hidden = true
  }

  function handle(event: DragEvent) {
    const transfer = event.dataTransfer
    if (!transfer) return
    const dropping = event.type === "drop"
    const finish = draggedFinish(transfer, dropping)
    if (!finish) {
      clear()
      return
    }
    event.preventDefault()
    const target = pick(event)
    const allowed = target?.surface === finish.surface
    transfer.dropEffect = allowed ? "copy" : "none"
    if (dropping) {
      clear()
      if (target && allowed) apply(target.index, finish.surface, finish.id)
      return
    }
    const surface = {
      floorFinish: "바닥",
      wallFinish: "벽 전체",
      ceilingFinish: "천장",
    }[finish.surface]
    const message =
      target && allowed
        ? `${model.rooms[target.index].name} ${surface}에 ${finish.name} 적용`
        : finish.surface === "floorFinish"
          ? "방 바닥에 놓으세요"
          : finish.surface === "ceilingFinish"
            ? "눈높이 보기에서 천장에 놓으세요"
            : "3D에서 방 안쪽 벽면에 놓으세요"
    if (hint.textContent !== message) hint.textContent = message
    hint.hidden = false
  }
  canvas.addEventListener("dragover", handle)
  canvas.addEventListener("drop", handle)
  canvas.addEventListener("dragleave", clear)
  canvas.ownerDocument.addEventListener("dragend", clear)
  return () => {
    canvas.removeEventListener("dragover", handle)
    canvas.removeEventListener("drop", handle)
    canvas.removeEventListener("dragleave", clear)
    canvas.ownerDocument.removeEventListener("dragend", clear)
    hint.remove()
  }
}
