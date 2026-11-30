import { useEffect, useRef, type RefObject } from "react"
import * as THREE from "three"
import { defaultWalkLens, type WalkLens } from "../editing/camera-math"
import { createDesktopCamera, type WalkPose } from "../editing/desktop-camera"
import {
  walkingSurface,
  walkSpawn,
  type DesktopCamera,
} from "../editing/camera-math"
import { overviewLabelLayout } from "./overview-labels"
import { followSelection } from "./selection-tools"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"

import { bindFinishDrop, createFinishPicker } from "./scene-finish-drop"
import type { ApplyFinish } from "./finish-drag"
import { bindCatalogDrop } from "./scene-catalog-drop"
import type { CatalogPlacement } from "./catalog-drag"
import {
  makeFurnitureModel,
  placeFurnitureModel,
  disposeGroup,
} from "./scene-models"
import type { ReadCamera } from "./render-shots/types"
import { containsPoint, roomAtPoint, roomCenter } from "./house-navigation"
import { upgradeFurnitureModel } from "./furniture-models"
import { upgradePlanFurniture } from "./plan-furniture-image"
import {
  animateDoors,
  setManualDoorStates,
  buildRoomGroup,
  updateFocusedRoomWalls,
  buildDimensionRoom,
  updatePlanLabels,
  createWalkableTest,
  roomSpawnPoint,
  walkerRadius,
  type DoorState,
} from "./room-geometry"
import { fitPlanCamera } from "./plan-view"
import { panPlanAtEdge } from "./plan-drag-pan"
import { loadRoomMaps } from "./floor-patterns"
import { overviewOffset } from "./overview-camera"
import { mountPlanDimensions } from "./plan-dimensions"
import { viewForward } from "./keyboard-nudge"
import type { Furniture, Point2, RoomLabel, RoomModel, ViewMode } from "./types"
import { mountVrEntry } from "./vr-entry"
import type { VrGuideMode } from "./vr-guide"
import { furnitureModelKey, planFurnitureSync } from "./scene-furniture-sync"
import { holdStep, startHold, type Hold } from "./vr-grab"
import { createVrLocomotion, type VrHand } from "./vr-locomotion"
import {
  bindSceneInteraction,
  type CursorTool,
  type SceneHit,
} from "./scene-interaction"

type Bounds = { width: number; depth: number }
export type ViewportCameraTools = {
  step: (forward: 1 | -1) => void
  zoom: (factor: number) => void
  fit: () => void
}

const referenceRoomWidth = 5.8

const sceneColors = {
  background: "#F2F3F6",
  ambientSky: "#FFFFFF",
  ambientGround: "#D9DCE3",
  sunlight: "#FFF8F0",
  selection: "#FF6F0F",
} as const

const studioColors = {
  background: "#ECF0F1",
  ambientSky: "#FFFCF5",
  ambientGround: "#CFCCC6",
  sunlight: "#FFF5E9",
} as const

type SceneRuntime = {
  desktop: ReturnType<typeof createDesktopCamera> | null
  measures?: ReturnType<typeof mountPlanDimensions>
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  furnitureGroup: THREE.Group
  bounds: Bounds
  setOverviewRoomNames: (visible: boolean) => void
  setInteriorRoomNames: (visible: boolean) => void
  refreshPlanLabels: (furniture: Furniture[]) => void
  interaction: ReturnType<typeof bindSceneInteraction> | null
  doors: DoorState[]
  doorHighlights: Map<string, THREE.BoxHelper>
  /** Built furniture models by id, with the key of the look they were built for. */
  models: Map<string, { group: THREE.Group; key: string }>
  outline: THREE.BoxHelper | null
}

type Props = {
  walkLens?: WalkLens
  onWalkFovChange?: (fov: number) => void
  walkScope: string
  cameraMode?: DesktopCamera
  onVrGuideMode: (mode: VrGuideMode | null) => void
  onWalkInstead: () => void
  onWalkUnavailable?: () => void
  onDropFinish?: ApplyFinish
  catalogPlacement?: CatalogPlacement
  showOverviewRoomNames?: boolean
  showInteriorRoomNames?: boolean
  showDimensions?: boolean
  onCameraTools?: (tools: ViewportCameraTools | null) => void
  paused?: boolean
  cameraRef?: RefObject<ReadCamera | null>
  selectionToolsRef?: RefObject<HTMLDivElement | null>
  furniture: Furniture[]
  selectedId: string | null
  mode: ViewMode
  tool: CursorTool
  dimensions: Bounds & { height: number }
  room?: RoomModel
  focusRoom?: RoomLabel | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, z: number) => boolean
  onMoveEnd: () => void
  /** Wall-limits a pose without saving it. Used every frame of a VR grab. */
  onConstrainPose: (
    item: Furniture,
    update: Partial<Pick<Furniture, "x" | "z" | "rotation">>
  ) => Furniture
  /** Applies the pose of a released VR grab as a preview for onMoveEnd. */
  onPlace: (
    id: string,
    pose: Pick<Furniture, "x" | "z" | "rotation">
  ) => boolean
  doorStates: Record<string, boolean>
  highlightedDoorId: string | null
  onDoorChange: (id: string, open: boolean) => void
  /** 집 전체를 볼 때 빈 바닥을 누르면 그 방으로 들어갑니다. */
  onEnterRoom?: (index: number) => void
  /** 화면 위쪽이 가리키는 평면도 방향을 여기에 적어 둡니다. 방향키 이동에 씁니다. */
  viewForwardRef?: RefObject<Point2>
  /** VR 진입 버튼을 넣을 DOM 위치. 없으면 렌더러 위에 둡니다. */
  xrEntryContainer?: RefObject<HTMLElement | null>
}

function setDoorHighlight(
  highlights: Map<string, THREE.BoxHelper>,
  id: string | null
) {
  for (const [doorId, helper] of highlights) helper.visible = doorId === id
}

export function RoomScene({
  walkScope,
  paused = false,
  walkLens = defaultWalkLens,
  onWalkFovChange,
  cameraMode = "orbit",
  onVrGuideMode,
  onWalkInstead,
  onWalkUnavailable,
  cameraRef,
  selectionToolsRef,
  furniture,
  selectedId,
  mode,
  tool,
  room,
  dimensions: {
    width: projectWidth,
    depth: projectDepth,
    height: projectHeight,
  },
  focusRoom,
  onSelect,
  onMove,
  onMoveEnd,
  onConstrainPose,
  onPlace,
  doorStates,
  highlightedDoorId,
  onDoorChange,
  onEnterRoom,
  viewForwardRef,
  xrEntryContainer,
  catalogPlacement,
  onDropFinish,
  showOverviewRoomNames = true,
  showInteriorRoomNames = false,
  showDimensions = true,
  onCameraTools,
}: Props) {
  const walking = mode === "3d" && cameraMode === "walk"
  const pausedRef = useRef(paused)
  useEffect(
    function pauseEditorBehindRenderStudio() {
      pausedRef.current = paused
    },
    [paused]
  )
  const hostRef = useRef<HTMLDivElement>(null)
  const runtimeRef = useRef<SceneRuntime | null>(null)
  const savedWalk = useRef<{ scope: string; pose: WalkPose } | null>(null)
  const overviewRoomNamesRef = useRef(showOverviewRoomNames)
  useEffect(
    function updateOverviewRoomNames() {
      overviewRoomNamesRef.current = showOverviewRoomNames
      runtimeRef.current?.setOverviewRoomNames(showOverviewRoomNames)
    },
    [showOverviewRoomNames]
  )
  const interiorRoomNamesRef = useRef(showInteriorRoomNames)
  useEffect(
    function updateInteriorRoomNames() {
      interiorRoomNamesRef.current = showInteriorRoomNames
      runtimeRef.current?.setInteriorRoomNames(showInteriorRoomNames)
    },
    [showInteriorRoomNames]
  )
  const dimensionsVisibleRef = useRef(showDimensions)
  useEffect(
    function updatePlanMeasurements() {
      dimensionsVisibleRef.current = showDimensions
      runtimeRef.current?.measures?.show(showDimensions)
    },
    [showDimensions]
  )
  const doorAnglesRef = useRef(new Map<string, number>())
  // A VR grab reads the saved pose without restarting the renderer.
  const furnitureRef = useRef(furniture)
  useEffect(
    function rememberFurniture() {
      furnitureRef.current = furniture
    },
    [furniture]
  )

  // The handler changes on every render; a ref keeps the renderer alive.
  const enterRoomRef = useRef(onEnterRoom)
  const finishRef = useRef(onDropFinish)
  const canDropFinish = Boolean(onDropFinish)
  const catalogPlacementRef = useRef(catalogPlacement)
  useEffect(function rememberEnterRoom() {
    enterRoomRef.current = onEnterRoom
    finishRef.current = onDropFinish
    catalogPlacementRef.current = catalogPlacement
  })

  useEffect(
    function initializeRoomRenderer() {
      const host = hostRef.current
      if (!host) return
      const showFinishes = mode !== "2d"
      const shellMode = walking ? "vr" : mode
      const overview = mode === "3d" && !focusRoom && !walking
      const lighting = showFinishes ? studioColors : sceneColors

      let renderer: THREE.WebGLRenderer
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
      } catch {
        const errorMessage = document.createElement("p")
        errorMessage.className = "renderer-error"
        errorMessage.textContent =
          "이 브라우저에서 3D 렌더러를 시작하지 못했습니다. 다른 브라우저에서 다시 열어 주세요."
        const errorHost =
          mode === "vr" ? (xrEntryContainer?.current ?? host) : host
        if (errorHost !== host) errorMessage.className = "vr-entry-status"
        errorMessage.setAttribute("role", "status")
        errorHost.replaceChildren(errorMessage)
        return () => errorMessage.remove()
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      renderer.shadowMap.enabled = showFinishes
      renderer.shadowMap.type = THREE.PCFShadowMap
      renderer.xr.enabled = mode === "vr"
      renderer.setClearColor(mode === "2d" ? "#F7F8F8" : lighting.background, 1)
      if (showFinishes) renderer.toneMapping = THREE.ACESFilmicToneMapping
      host.appendChild(renderer.domElement)

      const bounds: Bounds = room?.bounds ?? {
        width: projectWidth,
        depth: projectDepth,
      }
      const scale = Math.max(bounds.width, bounds.depth) / referenceRoomWidth
      const focusXs = focusRoom?.polygon.map(([x]) => x)
      const focusZs = focusRoom?.polygon.map(([, z]) => z)
      const focusWidth = focusXs
        ? Math.max(...focusXs) - Math.min(...focusXs)
        : bounds.width
      const focusDepth = focusZs
        ? Math.max(...focusZs) - Math.min(...focusZs)
        : bounds.depth
      const focusCenter: Point2 | null =
        mode === "2d" && focusXs && focusZs
          ? [
              Math.min(...focusXs) + focusWidth / 2,
              Math.min(...focusZs) + focusDepth / 2,
            ]
          : focusRoom
            ? roomCenter(focusRoom)
            : null
      const focusScale = Math.max(
        0.85,
        Math.max(focusWidth, focusDepth, 2) / referenceRoomWidth
      )
      const centerX = focusCenter ? focusCenter[0] - bounds.width / 2 : 0
      const centerZ = focusCenter ? focusCenter[1] - bounds.depth / 2 : 0
      const viewportFit =
        host.clientWidth <= 480 ? 1.18 : host.clientWidth <= 820 ? 1.08 : 1

      const scene = new THREE.Scene()
      const drawingGrid = mode === "2d" ? new THREE.Group() : null
      if (drawingGrid) {
        // The drawing grid lies below the opaque floor and moves with the plan.
        const extent =
          Math.ceil((Math.max(bounds.width, bounds.depth, 12) * 4) / 2) * 2
        for (const [step, color] of [
          [0.5, 0xe4e8e8],
          [1, 0xd5dddd],
        ] as const) {
          const grid = new THREE.GridHelper(extent, extent / step, color, color)
          grid.position.set(
            -bounds.width / 2,
            step === 1 ? -0.28 : -0.3,
            -bounds.depth / 2
          )
          drawingGrid.add(grid)
        }
        scene.add(drawingGrid)
      }
      const camera =
        mode === "2d"
          ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100 * scale)
          : new THREE.PerspectiveCamera(40, 1, 0.1, 100 * scale)
      if (camera instanceof THREE.OrthographicCamera) {
        camera.up.set(0, 0, -1)
        camera.position.set(centerX, 10 * scale, centerZ)
      } else
        camera.position.set(
          centerX + 5 * focusScale * viewportFit,
          11 * focusScale * viewportFit,
          centerZ + 7 * focusScale * viewportFit
        )
      const controls = new OrbitControls(camera, renderer.domElement)
      controls.target.set(centerX, overview ? 0.48 : 0.25, centerZ)
      // An editor must stop with the pointer. Inertia must not resume after
      // changing from furniture editing back to camera movement.
      controls.enableDamping = false
      if (mode !== "vr") {
        controls.mouseButtons.LEFT = THREE.MOUSE.PAN
        controls.mouseButtons.RIGHT =
          mode === "2d" ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE
        controls.touches.ONE = THREE.TOUCH.PAN
      }
      controls.maxPolarAngle = mode === "2d" ? Math.PI / 2 : Math.PI / 2.15
      controls.minZoom = 0.45
      controls.maxZoom = 8
      controls.minDistance = Math.max(2, 4 * focusScale)
      controls.maxDistance = 16 * scale
      controls.enableRotate = mode !== "2d"
      controls.update()
      const initialTarget = controls.target.clone()
      const initialPosition = camera.position.clone()
      // Arrow keys move furniture the way the view is turned.
      const reportViewForward = () => {
        if (!viewForwardRef) return
        viewForwardRef.current = viewForward(
          controls.target.x - camera.position.x,
          controls.target.z - camera.position.z
        )
      }
      controls.addEventListener("change", reportViewForward)
      reportViewForward()

      const ambient = new THREE.HemisphereLight(
        lighting.ambientSky,
        lighting.ambientGround,
        showFinishes ? 1.9 : 2.4
      )
      scene.add(ambient)
      const sun = new THREE.DirectionalLight(
        lighting.sunlight,
        showFinishes ? 2.2 : 3
      )
      sun.position.set(-3, showFinishes ? 10.5 : 7, -4)
      sun.castShadow = true
      sun.shadow.mapSize.set(2048, 2048)
      sun.shadow.camera.left = -7 * scale
      sun.shadow.camera.right = 7 * scale
      sun.shadow.camera.top = 7 * scale
      sun.shadow.camera.bottom = -7 * scale
      if (showFinishes) {
        sun.shadow.normalBias = 0.013
        sun.shadow.radius = 3
      }
      scene.add(sun)

      const floorMaps = loadRoomMaps(
        room ?? undefined,
        shellMode,
        renderer.capabilities.getMaxAnisotropy()
      )
      let roomGroup: THREE.Group
      if (room) {
        roomGroup = buildRoomGroup(room, shellMode, doorAnglesRef.current, {
          overview,
          focusRoom,
          floorMaps,
        })
        if (overview) {
          const extent = Math.max(bounds.width, bounds.depth) * 4
          const shadow = new THREE.Mesh(
            new THREE.PlaneGeometry(extent, extent),
            new THREE.ShadowMaterial({ opacity: 0.12 })
          )
          shadow.rotation.x = -Math.PI / 2
          shadow.position.y = -0.135
          shadow.receiveShadow = true
          roomGroup.add(shadow)
        }
      } else {
        roomGroup = buildDimensionRoom(
          shellMode,
          {
            ...bounds,
            height: projectHeight,
          },
          floorMaps.get("oak")
        )
      }
      function setOverviewRoomNames(visible: boolean) {
        for (const label of roomGroup.children) {
          // The projected label layout owns sprite visibility when badges overlap.
          if (
            label instanceof THREE.Sprite &&
            label.userData.overviewRoomArea !== undefined
          )
            label.material.visible = visible
        }
      }
      setOverviewRoomNames(overviewRoomNamesRef.current)
      const interiorRoomNames = roomGroup.children.filter(
        (node) => node.userData.interiorRoomName !== undefined
      )
      function setInteriorRoomNames(visible: boolean) {
        for (const label of interiorRoomNames) label.visible = visible
      }
      setInteriorRoomNames(interiorRoomNamesRef.current)
      scene.add(roomGroup)
      const updateOverviewLabels =
        overview && camera instanceof THREE.PerspectiveCamera
          ? overviewLabelLayout(roomGroup, camera)
          : undefined
      const updateCut = () => updateFocusedRoomWalls(roomGroup, camera.position)
      if (mode === "3d" && focusRoom) {
        updateCut()
        controls.addEventListener("change", updateCut)
      }
      const measures =
        camera instanceof THREE.OrthographicCamera && room
          ? mountPlanDimensions(
              host,
              camera,
              room,
              focusRoom,
              roomGroup.children.filter(
                (object): object is THREE.Sprite =>
                  object instanceof THREE.Sprite &&
                  Boolean(object.userData.planRoom)
              )
            )
          : undefined
      measures?.show(dimensionsVisibleRef.current)
      const doors = (roomGroup.userData.doors as DoorState[] | undefined) ?? []
      const doorHighlights = new Map<string, THREE.BoxHelper>()
      for (const door of doors) {
        const helper = new THREE.BoxHelper(door.local, sceneColors.selection)
        helper.material.depthTest = false
        helper.renderOrder = 10
        helper.visible = false
        scene.add(helper)
        doorHighlights.set(door.id, helper)
      }

      const furnitureGroup = new THREE.Group()
      scene.add(furnitureGroup)

      const raycaster = new THREE.Raycaster()
      const pointer = new THREE.Vector2()
      const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
      const hitPoint = new THREE.Vector3()

      function identifyFurniture(object: THREE.Object3D): string | null {
        let current: THREE.Object3D | null = object
        while (current) {
          if (current.userData.furnitureId)
            return current.userData.furnitureId as string
          current = current.parent
        }
        return null
      }

      function setPointerRay(event: MouseEvent) {
        const bounds = renderer.domElement.getBoundingClientRect()
        pointer.set(
          ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
          -((event.clientY - bounds.top) / bounds.height) * 2 + 1
        )
        raycaster.setFromCamera(pointer, camera)
      }

      function pickScene(): SceneHit | null {
        // Selection BoxHelpers are not furniture and must not mask a model hit.
        const hit = raycaster
          .intersectObjects(
            [...furnitureGroup.children, ...doors.map((door) => door.local)],
            true
          )
          .find(
            (entry) =>
              identifyFurniture(entry.object) || identifyDoor(entry.object)
          )
        const doorId = hit ? identifyDoor(hit.object) : null
        if (doorId) return { kind: "door", id: doorId }
        const id = hit ? identifyFurniture(hit.object) : null
        const model = furnitureGroup.children.find(
          (entry) => entry.userData.furnitureId === id
        )
        return id && model
          ? {
              id,
              center: [model.position.x, model.position.z] as [number, number],
            }
          : null
      }

      function identifyDoor(object: THREE.Object3D): string | null {
        let current: THREE.Object3D | null = object
        while (current) {
          if (current.userData.doorId) return current.userData.doorId as string
          current = current.parent
        }
        return null
      }

      function toggleDoor(id: string) {
        const door = doors.find((entry) => entry.id === id)
        if (door)
          onDoorChange(id, !(door.manualOpen ?? door.openTarget !== null))
      }

      function pointAt(event: MouseEvent): [number, number] | null {
        setPointerRay(event)
        return raycaster.ray.intersectPlane(floorPlane, hitPoint)
          ? [hitPoint.x, hitPoint.z]
          : null
      }

      const placementGrid = roomGroup.getObjectByName("placement-grid")
      let viewportWidth = 0
      let viewportHeight = 0
      let labeledFurniture: Furniture[] | undefined
      let labelPixelSize = 0
      function refreshPlanLabels(items: Furniture[]) {
        if (
          !(camera instanceof THREE.OrthographicCamera) ||
          !room ||
          !viewportHeight ||
          placementGrid?.visible
        )
          return false
        const pixelSize =
          (camera.top - camera.bottom) / (camera.zoom * viewportHeight)
        if (items === labeledFurniture && pixelSize === labelPixelSize)
          return false
        updatePlanLabels(roomGroup, room, items, pixelSize)
        labeledFurniture = items
        labelPixelSize = pixelSize
        measures?.update()
        return true
      }
      function refreshPlanProjection() {
        if (!refreshPlanLabels(furnitureRef.current)) measures?.update()
      }
      if (measures) controls.addEventListener("change", refreshPlanProjection)
      let disposeFinishDrop: (() => void) | undefined
      if (room && mode !== "vr" && canDropFinish) {
        const pick = createFinishPicker(room, roomGroup, furnitureGroup)
        disposeFinishDrop = bindFinishDrop(
          renderer.domElement,
          room,
          (event) => {
            setPointerRay(event)
            return pick(raycaster)
          },
          (index, surface, id) => finishRef.current?.(index, surface, id)
        )
      }
      const disposeCatalogDrop =
        mode !== "vr" && !walking
          ? bindCatalogDrop(
              renderer.domElement,
              scene,
              bounds,
              pointAt,
              () => catalogPlacementRef.current
            )
          : undefined
      const spawn = focusCenter
        ? new THREE.Vector3(centerX, 0, centerZ)
        : room
          ? roomSpawnPoint(room)
          : new THREE.Vector3()
      const floor = room
        ? createWalkableTest(room, doors)
        : (x: number, z: number) =>
            Math.abs(x) <= bounds.width / 2 - walkerRadius &&
            Math.abs(z) <= bounds.depth / 2 - walkerRadius
      const walkable = walkingSurface(
        floor,
        bounds,
        () => furnitureRef.current,
        walkerRadius
      )
      const startRoom =
        focusRoom ??
        (room &&
          room.rooms[
            roomAtPoint(
              room.rooms,
              spawn.x + bounds.width / 2,
              spawn.z + bounds.depth / 2
            )
          ])
      function findSpawn() {
        return walkSpawn(
          [spawn.x, spawn.z],
          (x, z) =>
            (!startRoom ||
              containsPoint(
                startRoom.polygon,
                x + bounds.width / 2,
                z + bounds.depth / 2
              )) &&
            walkable(x, z),
          focusWidth,
          focusDepth
        )
      }
      const previousWalk = savedWalk.current
      savedWalk.current = null
      const desktop =
        mode === "3d" && camera instanceof THREE.PerspectiveCamera
          ? createDesktopCamera({
              initialWalkPose:
                walking && previousWalk?.scope === walkScope
                  ? previousWalk.pose
                  : undefined,
              camera,
              controls,
              canvas: renderer.domElement,
              viewport: host.parentElement ?? host,
              center: [centerX, centerZ],
              findSpawn,
              scope: {
                width: focusWidth,
                depth: focusDepth,
                height: room?.wallHeight ?? projectHeight,
              },
              walkable,
              restoreOrbit: () => fitEditorCamera(false),
              onNoSpace: () => onWalkUnavailable?.(),
              onWalkFovChange,
            })
          : null
      function zoomCamera(factor: number) {
        if (desktop?.isWalking() || desktop?.isTop()) {
          desktop.zoom(factor)
          return
        }
        if (camera instanceof THREE.OrthographicCamera) {
          camera.zoom = THREE.MathUtils.clamp(
            camera.zoom / factor,
            controls.minZoom,
            controls.maxZoom
          )
          camera.updateProjectionMatrix()
          refreshPlanProjection()
          return
        }
        const offset = camera.position.clone().sub(controls.target)
        offset.setLength(
          THREE.MathUtils.clamp(
            offset.length() * factor,
            controls.minDistance,
            controls.maxDistance
          )
        )
        camera.position.copy(controls.target).add(offset)
      }
      const interaction =
        mode === "vr" || walking
          ? null
          : bindSceneInteraction({
              element: renderer.domElement,
              // The synchronization effect below applies the current tool, including
              // when a new room renderer is mounted. Tool changes never recreate it.
              initialTool: "move",
              pick(event) {
                setPointerRay(event)
                return pickScene()
              },
              pointAt,
              panAtEdge:
                camera instanceof THREE.OrthographicCamera
                  ? (pointer, seconds) => {
                      const panned = panPlanAtEdge(
                        camera,
                        controls.target,
                        bounds,
                        renderer.domElement.getBoundingClientRect(),
                        pointer,
                        seconds
                      )
                      if (panned) measures?.update()
                      return panned
                    }
                  : undefined,
              onSelect(id) {
                if (id) host.focus({ preventScroll: true })
                onSelect(id)
              },
              onToggleDoor: toggleDoor,
              onPickFloor([x, z]) {
                if (focusRoom || !room) return
                const index = roomAtPoint(
                  room.rooms,
                  x + bounds.width / 2,
                  z + bounds.depth / 2
                )
                if (index >= 0) enterRoomRef.current?.(index)
              },
              onMove(id, [x, z]) {
                const moved = onMove(
                  id,
                  x + bounds.width / 2,
                  z + bounds.depth / 2
                )
                if (placementGrid && moved) placementGrid.visible = true
                return moved
              },
              onCommit() {
                if (placementGrid) placementGrid.visible = false
                refreshPlanLabels(furnitureRef.current)
                onMoveEnd()
              },
              zoomCamera,
              panCamera: (dx, dy) => controls.pan(dx, dy),
              setCameraEnabled(enabled) {
                if (desktop) desktop.enablePan(enabled)
                else controls.enabled = enabled
              },
              resetCameraGesture() {
                controls.disconnect()
                controls.connect(renderer.domElement)
              },
            })
      const runtime: SceneRuntime = {
        desktop,
        measures,
        renderer,
        scene,
        furnitureGroup,
        bounds,
        setOverviewRoomNames,
        setInteriorRoomNames,
        refreshPlanLabels,
        interaction,
        doors,
        doorHighlights,
        models: new Map(),
        outline: null,
      }
      runtimeRef.current = runtime

      let disposeVrEntry: (() => void) | undefined
      let locomotion: ReturnType<typeof createVrLocomotion> | null = null
      // A grab moves only the 3D model each frame, limited by the walls, and
      // saves once on release. Updating React state per frame stuttered on Quest.
      let grab: { item: Furniture; hold: Hold; changed: boolean } | null = null
      function floorPoint(ray: THREE.Ray): [number, number] | null {
        return ray.intersectPlane(floorPlane, hitPoint)
          ? [hitPoint.x, hitPoint.z]
          : null
      }
      function showPose(item: Furniture) {
        const model = runtime.models.get(item.id)
        if (!model) return
        placeFurnitureModel(model.group, item, bounds)
        if (runtime.outline?.object === model.group) runtime.outline.update()
      }
      function grabInVr(ray: THREE.Ray, hand: VrHand) {
        const hit = hand.target
        if (hit?.kind === "door") {
          toggleDoor(hit.id)
          hand.pulse(0.25, 20)
          return true
        }
        if (hit?.kind !== "furniture") return false
        const item = furnitureRef.current.find((entry) => entry.id === hit.id)
        const model = runtime.models.get(hit.id)
        if (!item || !model) return false
        onSelect(item.id)
        if (item.locked) return true
        const center: [number, number] = [
          model.group.position.x,
          model.group.position.z,
        ]
        grab = {
          item,
          hold: startHold(
            item.id,
            center,
            floorPoint(ray) ?? center,
            item.rotation
          ),
          changed: false,
        }
        hand.pulse(0.5, 40)
        return true
      }
      function holdInVr(hand: VrHand, deltaSeconds: number) {
        if (!grab) return
        if (
          furnitureRef.current.find((item) => item.id === grab?.item.id)?.locked
        ) {
          cancelInVr()
          return
        }
        const step = holdStep(
          grab.hold,
          hand.target?.kind === "floor"
            ? [hand.target.point.x, hand.target.point.z]
            : null,
          hand.stickX,
          grab.item.rotation,
          deltaSeconds
        )
        grab.hold = step.held
        const update: Partial<Pick<Furniture, "x" | "z" | "rotation">> = {}
        if (step.move) {
          update.x = step.move[0] + bounds.width / 2
          update.z = step.move[1] + bounds.depth / 2
        }
        if (step.rotate !== undefined) update.rotation = step.rotate
        if (update.x === undefined && update.rotation === undefined) return
        const previous = grab.item
        const next = onConstrainPose(previous, update)
        if (
          next.x === previous.x &&
          next.z === previous.z &&
          next.rotation === previous.rotation
        )
          return
        grab.item = next
        grab.changed = true
        showPose(next)
        if (next.rotation !== previous.rotation) hand.pulse(0.25, 20)
      }
      function placeInVr(_ray: THREE.Ray, hand: VrHand) {
        if (!grab) return false
        const { item, changed } = grab
        grab = null
        if (changed) {
          const pose = { x: item.x, z: item.z, rotation: item.rotation }
          onPlace(item.id, pose)
          onMoveEnd()
        }
        hand.pulse(0.4, 30)
        return true
      }
      function cancelInVr() {
        if (!grab) return
        const saved = furnitureRef.current.find(
          (entry) => entry.id === grab?.item.id
        )
        grab = null
        if (saved) showPose(saved)
      }
      if (mode === "vr" && camera instanceof THREE.PerspectiveCamera) {
        const vrSpawn = new THREE.Vector3()
        disposeVrEntry = mountVrEntry(
          xrEntryContainer?.current ?? host,
          renderer.xr,
          () => {
            const point = findSpawn()
            if (!point) return false
            vrSpawn.set(point[0], 0, point[1])
            return true
          },
          onWalkInstead,
          onVrGuideMode
        )
        locomotion = createVrLocomotion({
          roomGroup,
          furnitureGroup,
          renderer,
          scene,
          camera,
          spawn: vrSpawn,
          isWalkable: walkable,
          onSelectStart: grabInVr,
          onSelectEnd: placeInVr,
          onHold: holdInVr,
          onCancel: cancelInVr,
        })
      }

      function fitPerspective(
        camera: THREE.PerspectiveCamera,
        outline: Point2[]
      ) {
        const offset = overviewOffset(
          camera,
          controls.target,
          outline,
          bounds,
          room?.wallHeight ?? projectHeight,
          overview
            ? initialPosition.clone().sub(initialTarget)
            : camera.position.clone().sub(controls.target),
          overview
        )
        const distance = offset.length()
        controls.maxDistance = Math.max(controls.maxDistance, distance * 1.5)
        camera.far = Math.max(
          camera.far,
          distance +
            Math.hypot(
              bounds.width,
              bounds.depth,
              room?.wallHeight ?? projectHeight
            )
        )
        camera.position.copy(controls.target).add(offset)
        controls.update()
      }
      const positionTools = followSelection()
      let fittedPosition: THREE.Vector3 | undefined
      if (
        cameraRef &&
        mode === "3d" &&
        camera instanceof THREE.PerspectiveCamera
      ) {
        cameraRef.current = () => ({
          position: camera.position.toArray(),
          quaternion: camera.quaternion.toArray(),
          fov: camera.fov,
          interior: walking,
          doorAngles: new Map(doors.map((door) => [door.id, door.angle])),
        })
      }
      const resizeRoomRenderer = () => {
        const width = host.clientWidth
        const height = host.clientHeight
        viewportWidth = width
        viewportHeight = height
        renderer.setSize(width, height)
        const aspect = Math.max(width, 1) / Math.max(height, 1)
        if (camera instanceof THREE.OrthographicCamera)
          fitPlanCamera(camera, focusWidth, focusDepth, aspect)
        else {
          camera.aspect = aspect
          // Keep fitting on rotation until the user pans, orbits or zooms the view.
          if (desktop?.isTop()) desktop.fit()
          else if (
            overview &&
            room &&
            width &&
            height &&
            (!fittedPosition ||
              camera.position.distanceToSquared(fittedPosition) < 1e-8)
          ) {
            fitPerspective(camera, room.outline)
            fittedPosition = camera.position.clone()
          }
          camera.updateProjectionMatrix()
        }
        refreshPlanProjection()
      }
      const observer = new ResizeObserver(resizeRoomRenderer)
      if (camera instanceof THREE.OrthographicCamera) resizeRoomRenderer()
      observer.observe(host)
      function fitEditorCamera(fitFocus = true) {
        controls.target.copy(initialTarget)
        camera.position.copy(initialPosition)
        camera.zoom = 1
        controls.update()
        if (
          camera instanceof THREE.PerspectiveCamera &&
          (overview || fitFocus)
        ) {
          const outline = focusRoom?.polygon ??
            room?.outline ?? [
              [0, 0],
              [bounds.width, 0],
              [bounds.width, bounds.depth],
              [0, bounds.depth],
            ]
          fitPerspective(camera, outline)
          fittedPosition = camera.position.clone()
        }
        camera.updateProjectionMatrix()
        refreshPlanProjection()
      }
      if (mode !== "vr") {
        onCameraTools?.({
          step: (forward) => desktop?.step(forward),
          zoom(factor) {
            zoomCamera(factor)
            if (!desktop?.isWalking()) controls.update()
            measures?.update()
          },
          fit() {
            if (desktop?.isWalking() || desktop?.isTop()) desktop.fit()
            else fitEditorCamera()
          },
        })
      }
      const doorClock = new THREE.Clock()
      const headPosition = new THREE.Vector3()
      renderer.setAnimationLoop(function renderRoomFrame() {
        if (pausedRef.current && !renderer.xr.isPresenting) return
        const deltaSeconds = Math.min(doorClock.getDelta(), 0.1)
        interaction?.advanceDrag(deltaSeconds)
        if (renderer.xr.isPresenting) {
          locomotion?.update()
          camera.getWorldPosition(headPosition)
        } else if (desktop?.isWalking()) {
          desktop.update(deltaSeconds)
        } else if (controls.enabled) {
          controls.update()
        }
        animateDoors(
          doors,
          renderer.xr.isPresenting ? headPosition : null,
          deltaSeconds
        )
        for (const helper of doorHighlights.values()) {
          if (helper.visible) helper.update()
        }
        updateOverviewLabels?.(viewportWidth, viewportHeight)
        renderer.render(scene, camera)
        const toolbar = selectionToolsRef?.current
        if (toolbar)
          positionTools(
            toolbar,
            runtime.outline,
            camera,
            viewportWidth,
            viewportHeight
          )
      })

      return function disposeRoomRenderer() {
        const pose = desktop?.walkPose()
        savedWalk.current = pose ? { scope: walkScope, pose } : null
        doorAnglesRef.current = new Map(
          doors.map((door) => [door.id, door.angle])
        )
        if (cameraRef) cameraRef.current = null
        observer.disconnect()
        renderer.setAnimationLoop(null)
        desktop?.dispose()
        interaction?.dispose()
        disposeCatalogDrop?.()
        disposeFinishDrop?.()
        onCameraTools?.(null)
        if (measures)
          controls.removeEventListener("change", refreshPlanProjection)
        measures?.dispose()
        locomotion?.dispose()
        controls.removeEventListener("change", updateCut)
        controls.dispose()
        drawingGrid?.children.forEach((grid) => {
          if (grid instanceof THREE.GridHelper) grid.dispose()
        })
        disposeGroup(roomGroup)
        for (const texture of floorMaps.values()) texture.dispose()
        disposeGroup(furnitureGroup)
        for (const helper of doorHighlights.values()) {
          helper.geometry.dispose()
          helper.material.dispose()
        }
        disposeVrEntry?.()
        renderer.dispose()
        renderer.forceContextLoss()
        renderer.domElement.remove()
        runtimeRef.current = null
      }
    },
    [
      cameraRef,
      onWalkInstead,
      onVrGuideMode,
      onWalkUnavailable,
      onWalkFovChange,
      canDropFinish,
      walkScope,
      mode,
      walking,
      room,
      projectWidth,
      projectDepth,
      projectHeight,
      selectionToolsRef,
      focusRoom,
      onMove,
      onMoveEnd,
      onConstrainPose,
      onPlace,
      onSelect,
      onDoorChange,
      viewForwardRef,
      xrEntryContainer,
      onCameraTools,
    ]
  )

  useEffect(
    function synchronizeDoorStates() {
      setManualDoorStates(runtimeRef.current?.doors ?? [], doorStates)
    },
    [
      doorStates,
      mode,
      walking,
      room,
      projectWidth,
      projectDepth,
      projectHeight,
      focusRoom,
      onMove,
      onMoveEnd,
      onConstrainPose,
      onPlace,
      onSelect,
      onDoorChange,
      xrEntryContainer,
    ]
  )

  useEffect(
    function synchronizeDoorHighlight() {
      const highlights = runtimeRef.current?.doorHighlights
      if (highlights) setDoorHighlight(highlights, highlightedDoorId)
    },
    [
      highlightedDoorId,
      mode,
      walking,
      room,
      projectWidth,
      projectDepth,
      projectHeight,
      focusRoom,
      onMove,
      onMoveEnd,
      onConstrainPose,
      onPlace,
      onSelect,
      onDoorChange,
      xrEntryContainer,
    ]
  )

  useEffect(
    function synchronizeCursorTool() {
      runtimeRef.current?.desktop?.setWalkLens(walkLens)
      runtimeRef.current?.desktop?.setView(cameraMode)
      runtimeRef.current?.interaction?.setTool(tool)
    },
    [
      tool,
      cameraMode,
      walkLens,
      mode,
      walking,
      room,
      projectWidth,
      projectDepth,
      projectHeight,
      focusRoom,
      onMove,
      onMoveEnd,
      onConstrainPose,
      onPlace,
      onSelect,
      onDoorChange,
      xrEntryContainer,
    ]
  )

  useEffect(
    function synchronizeFurnitureModels() {
      const runtime = runtimeRef.current
      if (!runtime) return
      const { models, furnitureGroup, bounds } = runtime
      runtime.refreshPlanLabels(furniture)

      function removeOutline() {
        if (!runtime?.outline) return
        furnitureGroup.remove(runtime.outline)
        runtime.outline.geometry.dispose()
        runtime.outline.material.dispose()
        runtime.outline = null
      }
      function removeModel(id: string) {
        const model = models.get(id)
        if (!model) return
        if (runtime?.outline?.object === model.group) removeOutline()
        furnitureGroup.remove(model.group)
        disposeGroup(model.group)
        models.delete(id)
      }

      // Drags and VR grabs only change poses. Rebuilding every model on each
      // frame made held furniture stutter, so unchanged models are moved.
      const plan = planFurnitureSync(
        new Map([...models].map(([id, model]) => [id, model.key])),
        furniture
      )
      plan.remove.forEach(removeModel)
      for (const item of plan.rebuild) {
        removeModel(item.id)
        const { group, catalogItem } = makeFurnitureModel(item, bounds, mode)
        models.set(item.id, { group, key: furnitureModelKey(item) })
        furnitureGroup.add(group)
        if (!catalogItem) continue
        const upgrade =
          mode === "2d" ? upgradePlanFurniture : upgradeFurnitureModel
        void upgrade(
          group,
          catalogItem,
          () => group.parent === furnitureGroup,
          disposeGroup,
          () => runtime.outline?.update()
        )
      }
      for (const item of plan.place) {
        const model = models.get(item.id)
        if (model) placeFurnitureModel(model.group, item, bounds)
      }

      const selected = selectedId ? models.get(selectedId)?.group : undefined
      if (runtime.outline && runtime.outline.object !== selected)
        removeOutline()
      if (selected && !runtime.outline) {
        runtime.outline = new THREE.BoxHelper(selected, sceneColors.selection)
        furnitureGroup.add(runtime.outline)
      }
      runtime.outline?.update()
    },
    [
      furniture,
      selectedId,
      mode,
      walking,
      room,
      projectWidth,
      projectDepth,
      projectHeight,
      focusRoom,
      onMove,
      onMoveEnd,
      onConstrainPose,
      onPlace,
      onSelect,
      onDoorChange,
      xrEntryContainer,
    ]
  )

  return (
    <div
      ref={hostRef}
      className="room-renderer"
      role="region"
      tabIndex={mode === "vr" || walking ? undefined : -1}
      aria-label={
        mode === "2d"
          ? "가구를 드래그할 수 있는 2D 평면도"
          : walking
            ? "눈높이로 걷는 3D 실내"
            : "가구를 드래그할 수 있는 3D 방 편집기"
      }
    />
  )
}
