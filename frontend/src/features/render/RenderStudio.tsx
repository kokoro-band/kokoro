import {
  IconChevronDownLine,
  IconChevronRightLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, PrefixIcon } from "@seed-design/react"
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { Callout } from "seed-design/ui/callout"
import {
  TabsContent,
  TabsList,
  TabsRoot,
  TabsTrigger,
} from "seed-design/ui/tabs"

import { errorMessage } from "@/lib/error-message"
import { SelectField } from "@/components/kokoro/SelectField"
import { Type } from "@/components/kokoro/Type"

import type { Project } from "../studio/types"
import { CameraMinimap } from "./CameraMinimap"
import {
  RenderLighting,
  RenderNumber,
  RenderRange,
  RenderToggle,
} from "./RenderControls"
import { SavedCameraViews } from "./SavedCameraViews"
import { RenderModal } from "./RenderModal"
import { RenderPreview } from "./RenderPreview"
import { makeThumbnail } from "./render-image"
import {
  applyPreset,
  aspectRatios,
  defaultPose,
  defaultRenderSettings,
  keyAction,
  fovRange,
  maxCameraHeight,
  nearRange,
  movePose,
  normalizeYaw,
  presetLabels,
  renderDimensions,
  renderKind,
  studioResolutions,
  resolutionLabel,
  roomEyePose,
  viewKinds,
  viewLabels,
  type CameraPose,
  type MoveAction,
  type RenderSettings,
} from "./render-math"
import { renderShot } from "./render-shot"
import {
  renderStore,
  type RenderRecord,
  type RenderStore,
  type SavedView,
} from "./render-store"
import { useObjectUrl } from "./use-object-url"

const description =
  "이 기기에서 렌더링해요. 사진처럼 보이게 다듬은 미리보기이며 실제 시공 결과와 다를 수 있어요."
const controls: { action: MoveAction; label: string }[] = [
  { action: "forward", label: "앞으로 (W)" },
  { action: "back", label: "뒤로 (S)" },
  { action: "left", label: "왼쪽으로 (A)" },
  { action: "right", label: "오른쪽으로 (D)" },
  { action: "turnLeft", label: "왼쪽으로 돌기 (Q)" },
  { action: "turnRight", label: "오른쪽으로 돌기 (E)" },
  { action: "up", label: "위로 (R)" },
  { action: "down", label: "아래로 (F)" },
]

function roundMeters(value: number) {
  return Math.round(value * 100) / 100
}

function choices<T extends string>(
  items: readonly T[],
  value: T,
  label: (item: T) => string,
  set: (item: T) => void
) {
  return (
    <div className="render-segments">
      {items.map((item) => (
        <ActionButton
          key={item}
          size="small"
          variant={item === value ? "neutralSolid" : "neutralWeak"}
          aria-pressed={item === value}
          onClick={() => set(item)}
        >
          {label(item)}
        </ActionButton>
      ))}
    </div>
  )
}

const narrowLayout = "(max-width: 900px)"
function subscribeToLayout(listener: () => void) {
  const media = window.matchMedia(narrowLayout)
  media.addEventListener("change", listener)
  return () => media.removeEventListener("change", listener)
}

function isNarrowLayout() {
  return window.matchMedia(narrowLayout).matches
}

export function RenderStudio({
  project,
  currentPose,
  store = renderStore,
  onClose,
  onOpenGallery,
}: {
  project: Project
  currentPose?: CameraPose | null
  store?: RenderStore
  onClose: () => void
  onOpenGallery: () => void
}) {
  const [cameraChoice, setCameraChoice] = useState(
    currentPose ? "current" : "firstPerson"
  )
  const [roomIndex, setRoomIndex] = useState(0)
  const [moveOpen, setMoveOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [settings, setSettings] = useState<RenderSettings>(() => ({
    ...defaultRenderSettings(),
    pose: currentPose ?? defaultPose(project.room),
    currentCamera: Boolean(currentPose),
  }))
  const [views, setViews] = useState<SavedView[]>([])
  const [viewsPending, setViewsPending] = useState(true)
  const viewAction = useRef(false)
  const narrow = useSyncExternalStore(
    subscribeToLayout,
    isNarrowLayout,
    () => false
  )
  const [progress, setProgress] = useState<number | null>(null)
  const [confirmExit, setConfirmExit] = useState(false)
  const [result, setResult] = useState<{
    record: RenderRecord
    png: Blob
  } | null>(null)
  const [error, setError] = useState("")
  const [cover, setCover] = useState(false)
  const task = useRef<AbortController | null>(null)
  const displayedResult = result?.record.settings === settings ? result : null
  const resultUrl = useObjectUrl(displayedResult?.png ?? null)
  const kind = renderKind(settings.view)
  const busy = progress !== null

  useEffect(() => {
    let active = true
    store
      .listSavedViews(project.id)
      .then((items) => {
        if (active) setViews(items)
      })
      .catch((reason: unknown) => {
        if (active)
          setError(errorMessage(reason, "저장 뷰를 불러오지 못했어요."))
      })
      .finally(() => {
        if (active) setViewsPending(false)
      })
    return () => {
      active = false
    }
  }, [project.id, store])

  useEffect(() => () => task.current?.abort(), [])

  function change<K extends keyof RenderSettings>(
    key: K,
    value: RenderSettings[K]
  ) {
    setSettings((previous) => ({ ...previous, [key]: value }))
  }

  function setCamera(choice: string, index = roomIndex) {
    const rooms = project.room
    const roomView = choice.startsWith("room:")
    const nextIndex = roomView ? Number(choice.slice(5)) : index
    const view = viewKinds.find((item) => item === choice) ?? "firstPerson"
    setCameraChoice(choice)
    setRoomIndex(nextIndex)
    setSettings((previous) => ({
      ...previous,
      view,
      currentCamera: choice === "current",
      pose:
        choice === "current" && currentPose
          ? currentPose
          : (roomView || view === "panorama") && rooms
            ? roomEyePose(rooms, nextIndex)
            : defaultPose(rooms),
    }))
  }

  function changePose(patch: Partial<CameraPose>) {
    setSettings((previous) => ({
      ...previous,
      pose: { ...previous.pose, ...patch },
    }))
  }

  function changeLighting<K extends "sun" | "environment">(
    key: K,
    patch: Partial<RenderSettings[K]>
  ) {
    setSettings((previous) => ({
      ...previous,
      preset: "manual",
      [key]: { ...previous[key], ...patch },
    }))
  }

  function move(action: MoveAction) {
    setSettings((previous) => ({
      ...previous,
      pose: movePose(previous.pose, action, project.room),
    }))
  }

  function cancel() {
    task.current?.abort()
    task.current = null
    setProgress(null)
  }

  function requestClose() {
    if (task.current) setConfirmExit(true)
    else onClose()
  }

  const runViewAction = useCallback(async (work: () => Promise<void>) => {
    if (viewAction.current) return false
    viewAction.current = true
    setViewsPending(true)
    setError("")
    try {
      await work()
      return true
    } catch (reason) {
      setError(errorMessage(reason, "저장 뷰를 변경하지 못했어요."))
      return false
    } finally {
      viewAction.current = false
      setViewsPending(false)
    }
  }, [])

  const saveView = useCallback(() => {
    if (busy || viewsPending) return
    const camera = {
      view: settings.view,
      currentCamera: Boolean(settings.currentCamera),
    } satisfies NonNullable<SavedView["camera"]>
    void runViewAction(async () => {
      let number = views.length + 1
      while (views.some((view) => view.name === `뷰 ${number}`)) number++
      const saved = await store.saveView(
        project.id,
        `뷰 ${number}`,
        settings.pose,
        camera
      )
      setViews((previous) => [...previous, saved])
    })
  }, [busy, project.id, runViewAction, settings, store, views, viewsPending])

  function applyView(saved: SavedView) {
    const { view, currentCamera } = saved.camera ?? {
      view: "firstPerson",
      currentCamera: false,
    }
    setCameraChoice(currentCamera && currentPose ? "current" : view)
    setSettings((previous) => ({
      ...previous,
      view,
      currentCamera,
      pose: saved.pose,
    }))
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || confirmExit) return
      if (event.key === "Escape") {
        event.preventDefault()
        if (task.current) setConfirmExit(true)
        else onClose()
        return
      }
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input, select, textarea, [contenteditable]")
      )
        return
      if (
        !busy &&
        !event.altKey &&
        !event.shiftKey &&
        (event.ctrlKey || event.metaKey) &&
        event.code === "KeyC" &&
        window.getSelection()?.isCollapsed !== false
      ) {
        event.preventDefault()
        if (!event.repeat) saveView()
        return
      }
      if (
        busy ||
        settings.view !== "firstPerson" ||
        settings.currentCamera ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      const action = keyAction(event.code)
      if (!action) return
      event.preventDefault()
      setSettings((previous) => ({
        ...previous,
        pose: movePose(previous.pose, action, project.room),
      }))
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [
    busy,
    confirmExit,
    onClose,
    project.room,
    saveView,
    settings.currentCamera,
    settings.view,
  ])

  async function startRender() {
    if (task.current) return
    const controller = new AbortController()
    const { signal } = controller
    task.current = controller
    setProgress(0)
    setError("")
    setResult(null)
    setCover(false)
    try {
      const png = await renderShot(project, settings, {
        signal,
        onProgress: (fraction) => {
          if (!signal.aborted) setProgress(fraction)
        },
      })
      signal.throwIfAborted()
      const thumbnail = await makeThumbnail(png)
      signal.throwIfAborted()
      const roomName = project.room?.rooms[roomIndex]?.name
      const cameraLabel = settings.currentCamera
        ? "현재 화면"
        : cameraChoice.startsWith("room:") && roomName
          ? `${roomName} 눈높이`
          : viewLabels[settings.view]
      const record = await store.saveRender(
        {
          projectId: project.id,
          projectName: project.name,
          kind,
          resolution: settings.resolution,
          settings,
          ...renderDimensions(settings.resolution, settings.aspect, kind),
          cameraLabel,
          viewLabel: cameraLabel,
          timeOfDay: presetLabels[settings.preset],
          quality: settings.quality ?? "빠르게",
          png,
          thumbnail,
        },
        signal
      )
      if (!signal.aborted) setResult({ record, png })
    } catch (reason) {
      if (!signal.aborted)
        setError(errorMessage(reason, "렌더링을 마치지 못했어요."))
    } finally {
      if (task.current === controller) {
        task.current = null
        setProgress(null)
        setConfirmExit(false)
      }
    }
  }

  async function saveCover(id: string) {
    try {
      await store.setCover(project.id, id)
      setCover(true)
    } catch (reason) {
      setError(errorMessage(reason, "대표 이미지를 설정하지 못했어요."))
    }
  }

  const [aspectWidth, aspectHeight] = settings.aspect.split(":").map(Number)
  const adjustable =
    settings.view === "firstPerson" || settings.view === "panorama"
  const preview = (
    <div className="render-preview-stack">
      {resultUrl ? (
        <img className="render-result" src={resultUrl} alt="저장한 렌더샷" />
      ) : (
        <RenderPreview project={project} settings={settings} paused={busy} />
      )}
      {displayedResult && (
        <>
          <p role="status">저장됨 · 갤러리에 저장했어요</p>
          <div className="render-options">
            {resultUrl && (
              <ActionButton asChild variant="neutralWeak" size="small">
                <a href={resultUrl} download={`${project.name}-렌더샷.png`}>
                  다운로드
                </a>
              </ActionButton>
            )}
            <ActionButton
              variant="neutralWeak"
              size="small"
              disabled={cover}
              onClick={() => void saveCover(displayedResult.record.id)}
            >
              {cover ? "대표 이미지로 설정됨" : "대표 이미지로 설정"}
            </ActionButton>
            <ActionButton
              variant="neutralWeak"
              size="small"
              onClick={onOpenGallery}
            >
              갤러리에서 보기
            </ActionButton>
          </div>
        </>
      )}
    </div>
  )
  const lightingPanel = (
    <fieldset
      className="render-fields render-lighting-panel"
      aria-label="출력 및 조명"
      disabled={busy}
    >
      <SelectField
        label="뷰 선택"
        value={cameraChoice}
        options={[
          ...(currentPose ? [{ value: "current", label: "현재 화면" }] : []),
          ...viewKinds.map((view) => ({
            value: view,
            label:
              view === "panorama"
                ? "360° 파노라마"
                : view === "top"
                  ? "집 전체 위에서"
                  : viewLabels[view],
          })),
          ...(project.room?.rooms.map((room, index) => ({
            value: `room:${index}`,
            label: `${room.name} 눈높이`,
          })) ?? []),
        ]}
        onValueChange={(choice) => setCamera(choice)}
      />
      {kind === "panorama" && Boolean(project.room?.rooms.length) && (
        <SelectField
          label="파노라마 방"
          value={String(roomIndex)}
          options={
            project.room?.rooms.map((room, index) => ({
              value: String(index),
              label: room.name,
            })) ?? []
          }
          onValueChange={(index) => setCamera("panorama", Number(index))}
        />
      )}
      {kind === "still" ? (
        <fieldset className="render-section">
          <legend>화면 비율</legend>
          {choices(aspectRatios, settings.aspect, String, (aspect) =>
            change("aspect", aspect)
          )}
        </fieldset>
      ) : (
        <p>화면 비율 2:1</p>
      )}
      <RenderLighting
        part="presets"
        settings={settings}
        onPreset={(preset) =>
          setSettings((previous) => applyPreset(previous, preset))
        }
        onSun={(patch) => changeLighting("sun", patch)}
        onEnvironment={(patch) => changeLighting("environment", patch)}
      />
      <ActionButton
        variant="ghost"
        size="small"
        className="render-disclosure"
        aria-expanded={detailsOpen}
        aria-controls={detailsOpen ? "render-output-details" : undefined}
        onClick={() => setDetailsOpen((open) => !open)}
      >
        <PrefixIcon
          svg={detailsOpen ? <IconChevronDownLine /> : <IconChevronRightLine />}
        />
        세부 설정
      </ActionButton>
      {detailsOpen && (
        <div id="render-output-details" className="render-fields">
          <fieldset className="render-section">
            <legend>해상도</legend>
            {choices(
              studioResolutions,
              settings.resolution,
              (size) => resolutionLabel(size, kind),
              (resolution) => change("resolution", resolution)
            )}
            <Type variant="caption" numeric>
              {(({ width, height }) => `출력 크기 ${width} × ${height}`)(
                renderDimensions(settings.resolution, settings.aspect, kind)
              )}
            </Type>
          </fieldset>
          <fieldset className="render-section">
            <legend>품질</legend>
            {choices(
              ["빠르게", "고품질"] as const,
              settings.quality ?? "빠르게",
              String,
              (quality) => change("quality", quality)
            )}
          </fieldset>
          <fieldset className="render-section">
            <legend>자동 보정</legend>
            <RenderToggle
              label="자동 보정"
              checked={settings.autoTone}
              onChange={(value) => change("autoTone", value)}
            />
            <RenderToggle
              label="자동 초점"
              checked={settings.autoFocus && kind === "still"}
              disabled={kind === "panorama"}
              onChange={(value) => change("autoFocus", value)}
            />
            <RenderToggle
              label="자동 가구 조명"
              checked={settings.furnitureLighting}
              onChange={(value) => change("furnitureLighting", value)}
            />
          </fieldset>
          <RenderLighting
            part="details"
            settings={settings}
            onPreset={(preset) =>
              setSettings((previous) => applyPreset(previous, preset))
            }
            onSun={(patch) => changeLighting("sun", patch)}
            onEnvironment={(patch) => changeLighting("environment", patch)}
          />
        </div>
      )}
    </fieldset>
  )
  const cameraPanel = (
    <fieldset
      className="render-fields render-camera-panel"
      aria-label="카메라"
      disabled={busy}
    >
      {adjustable && (
        <>
          {project.room && (
            <CameraMinimap
              room={project.room}
              pose={settings.pose}
              aspect={kind === "panorama" ? 16 / 9 : aspectWidth / aspectHeight}
              disabled={busy}
              onPoseChange={changePose}
            />
          )}
          <fieldset className="render-section">
            <legend>
              <Type variant="heading">카메라 조정</Type>
            </legend>
            <div className="render-camera-height">
              <div className="render-fields">
                <RenderNumber
                  label="카메라 각도"
                  unit="°"
                  min={0}
                  max={360}
                  step={1}
                  value={Math.round(normalizeYaw(settings.pose.yaw) * 10) / 10}
                  onChange={(yaw) => changePose({ yaw: normalizeYaw(yaw) })}
                />
                <RenderNumber
                  label="카메라 높이"
                  unit="m"
                  min={0}
                  // The current editor camera may look down from above the ceiling.
                  max={Math.max(
                    maxCameraHeight,
                    roundMeters(settings.pose.height)
                  )}
                  step={0.01}
                  value={roundMeters(settings.pose.height)}
                  onChange={(height) => changePose({ height })}
                />
              </div>
              <RenderRange
                label="카메라 높이 조절"
                min={0}
                max={Math.max(
                  maxCameraHeight,
                  roundMeters(settings.pose.height)
                )}
                step={0.01}
                value={roundMeters(settings.pose.height)}
                onChange={(height) => changePose({ height })}
              />
            </div>
            {kind === "still" && (
              <>
                <RenderNumber
                  label="시야각"
                  unit="°"
                  min={fovRange.min}
                  max={fovRange.max}
                  step={1}
                  value={settings.pose.fov}
                  onChange={(fov) => changePose({ fov })}
                />
                <RenderRange
                  label="시야각 조절"
                  min={fovRange.min}
                  max={fovRange.max}
                  step={1}
                  value={settings.pose.fov}
                  onChange={(fov) => changePose({ fov })}
                />
              </>
            )}
            <ActionButton
              variant="ghost"
              size="small"
              className="render-disclosure"
              aria-expanded={moveOpen}
              aria-controls={moveOpen ? "render-move-controls" : undefined}
              onClick={() => setMoveOpen((open) => !open)}
            >
              <PrefixIcon
                svg={
                  moveOpen ? <IconChevronDownLine /> : <IconChevronRightLine />
                }
              />
              세부 조정
            </ActionButton>
            {moveOpen && (
              <div id="render-move-controls" className="render-fields">
                <RenderNumber
                  label="앞쪽 잘림 거리"
                  unit="m"
                  min={nearRange.min}
                  max={nearRange.max}
                  step={0.05}
                  value={settings.pose.near}
                  onChange={(near) => changePose({ near })}
                />
                <RenderRange
                  label="앞쪽 잘림 거리 조절"
                  min={nearRange.min}
                  max={nearRange.max}
                  step={0.05}
                  value={settings.pose.near}
                  onChange={(near) => changePose({ near })}
                />
                <Type variant="caption" as="p">
                  카메라 바로 앞의 벽이나 가구를 이 거리만큼 지우고 찍어요.
                </Type>
                <div className="render-move-grid">
                  {controls.map(({ action, label }) => (
                    <ActionButton
                      key={action}
                      size="small"
                      variant="neutralWeak"
                      onClick={() => move(action)}
                    >
                      {label}
                    </ActionButton>
                  ))}
                </div>
              </div>
            )}
          </fieldset>
        </>
      )}
      <SavedCameraViews
        views={views}
        pending={viewsPending}
        onSave={saveView}
        onApply={applyView}
        onRename={(view, name) =>
          runViewAction(async () => {
            const renamed = await store.renameView(view.id, name)
            setViews((previous) =>
              previous.map((item) => (item.id === renamed.id ? renamed : item))
            )
          })
        }
        onDelete={(view) =>
          runViewAction(async () => {
            await store.deleteView(view.id)
            setViews((previous) =>
              previous.filter((item) => item.id !== view.id)
            )
          })
        }
      />
    </fieldset>
  )

  return (
    <>
      <RenderModal
        title="렌더샷"
        description={description}
        onClose={requestClose}
        className="render-studio"
      >
        <div className="render-studio-layout">
          {preview}
          {narrow ? (
            <TabsRoot
              defaultValue="lighting"
              contentLayout="fill"
              className="render-panel-tabs"
            >
              <TabsList aria-label="렌더 스튜디오 설정">
                <TabsTrigger value="lighting">출력 및 조명</TabsTrigger>
                <TabsTrigger value="camera">카메라</TabsTrigger>
              </TabsList>
              <TabsContent value="lighting">{lightingPanel}</TabsContent>
              <TabsContent value="camera">{cameraPanel}</TabsContent>
            </TabsRoot>
          ) : (
            <>
              {lightingPanel}
              {cameraPanel}
            </>
          )}
          <div className="render-studio-actions">
            {error && (
              <div role="alert">
                <Callout tone="critical" description={error} />
              </div>
            )}
            <div className="render-options">
              {progress === null ? (
                <ActionButton
                  variant="brandSolid"
                  size="medium"
                  onClick={() => void startRender()}
                >
                  렌더링 시작
                </ActionButton>
              ) : (
                <>
                  <progress
                    max={1}
                    value={progress}
                    aria-label="렌더링 진행률"
                  />
                  <span role="status">{Math.round(progress * 100)}%</span>
                  <ActionButton
                    variant="neutralWeak"
                    size="medium"
                    onClick={cancel}
                  >
                    렌더링 취소
                  </ActionButton>
                </>
              )}
            </div>
          </div>
        </div>
      </RenderModal>
      {confirmExit && (
        <RenderModal
          title="렌더링을 멈추고 나갈까요?"
          onClose={() => setConfirmExit(false)}
        >
          <div className="render-options">
            <ActionButton
              variant="neutralWeak"
              size="medium"
              onClick={() => setConfirmExit(false)}
            >
              계속 렌더링
            </ActionButton>
            <ActionButton
              variant="brandSolid"
              size="medium"
              onClick={() => {
                cancel()
                onClose()
              }}
            >
              멈추고 나가기
            </ActionButton>
          </div>
        </RenderModal>
      )}
    </>
  )
}
