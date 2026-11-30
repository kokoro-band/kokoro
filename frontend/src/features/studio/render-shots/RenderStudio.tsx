import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react"
import { Camera, ImageIcon, Images, X } from "lucide-react"
import { LightingControls } from "./LightingControls"
import { captureShot } from "./capture"
import { isServerMode } from "../project-api"
import { loadGallery, storeShot } from "./gallery-storage"
import { ShotGallery } from "./ShotGallery"
import { BlobImage } from "./BlobImage"
import {
  cameraNames,
  imageDimensions,
  type ShotSettings,
  type CameraMode,
  type ReadCamera,
  type Shot,
} from "./types"
import { activeFloorId, floorList } from "../floors"
import type { Project, RoomLabel, ViewMode } from "../types"
import "./render-studio.css"

export function RenderStudio({
  project,
  focusRoom,
  cameraRef,
  onClose,
  initialRoom,
  editorMode,
  editorFurniture,
}: {
  project: Project
  focusRoom: RoomLabel | null
  initialRoom: number
  editorMode: ViewMode
  editorFurniture: Project["furniture"]
  cameraRef: RefObject<ReadCamera | null>
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const job = useRef<AbortController | null>(null)
  const [tab, setTab] = useState<"capture" | "gallery">("capture")
  const [settings, setSettings] = useState<ShotSettings>({
    camera:
      editorMode === "2d" ? "plan" : editorMode === "3d" ? "editor" : "iso",
    planRoom: focusRoom ? project.room?.rooms.indexOf(focusRoom) : -1,
    resolution: 1280,
    ratio: "16:9",
    room: Math.max(0, initialRoom),
    quality: "standard",
    time: "day",
  })
  const renderProject = useMemo(
    () =>
      settings.camera === "editor"
        ? { ...project, furniture: editorFurniture }
        : project,
    [settings.camera, project, editorFurniture]
  )
  const [preview, setPreview] = useState<{
    settings: ShotSettings
    image?: Blob
  }>()
  const previewBusy = preview?.settings !== settings
  const [progress, setProgress] = useState<number | null>(null)
  const [gallery, setGallery] = useState<{
    shots: Shot[]
    covers: Set<string>
  }>({ shots: [], covers: new Set() })
  const [galleryError, setGalleryError] = useState(""),
    [galleryBusy, setGalleryBusy] = useState(false)
  const [error, setError] = useState(""),
    [status, setStatus] = useState("")
  const [retry, setRetry] = useState(0)
  const [width, height] = imageDimensions(settings)
  const plan = settings.camera === "plan"
  const floors = floorList(project)
  const floor =
    floors.find((item) => item.id === activeFloorId(project)) ?? floors[0]
  const isInterior = settings.camera === "eye" || settings.camera === "panorama"
  const update = <K extends keyof ShotSettings>(
    key: K,
    value: ShotSettings[K]
  ) => {
    setError("")
    setStatus("")
    setSettings((prev) =>
      key === "time"
        ? { ...prev, [key]: value, lighting: undefined }
        : { ...prev, [key]: value }
    )
  }
  const active = useRef(true)
  const galleryRequest = useRef(0)
  const refresh = useCallback(async () => {
    const request = ++galleryRequest.current
    const current = () => active.current && galleryRequest.current === request
    setGalleryBusy(true)
    setGalleryError("")
    try {
      const next = await loadGallery(project.id)
      if (current()) setGallery(next)
    } catch {
      if (current())
        setGalleryError(
          "갤러리를 열지 못했어요. 브라우저 저장 공간을 확인해 주세요."
        )
    } finally {
      if (current()) setGalleryBusy(false)
    }
  }, [project.id])
  useEffect(function mountStudio() {
    const node = dialog.current!
    node.showModal()
    active.current = true
    return () => {
      active.current = false
      job.current?.abort()
      node.close()
    }
  }, [])
  useEffect(
    function recheckServerGallery() {
      if (!isServerMode || tab !== "gallery") return
      const recheck = () => {
        void refresh()
      }
      const resetSession = () => {
        setGallery({ shots: [], covers: new Set() })
        recheck()
      }
      // Another tab can change the session while this gallery is open.
      window.addEventListener("storage", resetSession)
      window.addEventListener("focus", recheck)
      return () => {
        window.removeEventListener("storage", resetSession)
        window.removeEventListener("focus", recheck)
      }
    },
    [tab, refresh]
  )
  useEffect(
    function renderPreview() {
      if (tab !== "capture") return
      const controller = new AbortController()
      // Coalesce slider input before creating a new WebGL preview.
      const timer = window.setTimeout(() => {
        void captureShot(
          renderProject,
          { ...settings, resolution: 480, quality: "standard" },
          cameraRef.current?.(),
          focusRoom,
          controller.signal,
          () => {}
        )
          .then((result) => {
            if (!controller.signal.aborted)
              setPreview({ settings, image: result.image })
          })
          .catch(() => {
            if (!controller.signal.aborted) setPreview({ settings })
          })
      }, 120)
      return () => {
        controller.abort()
        window.clearTimeout(timer)
      }
    },
    [renderProject, settings, focusRoom, cameraRef, tab, retry]
  )
  async function capture() {
    if (job.current) return
    const controller = new AbortController()
    job.current = controller
    setProgress(0)
    setError("")
    setStatus("")
    let saving = false
    try {
      const result = await captureShot(
        renderProject,
        settings,
        cameraRef.current?.(),
        focusRoom,
        controller.signal,
        setProgress
      )
      saving = true
      setProgress(96)
      const roomName = isInterior
        ? project.room?.rooms[settings.room]?.name
        : undefined
      const name = plan
        ? `${floor.name} ${project.room?.rooms[settings.planRoom ?? -1]?.name ?? "전체"} ${cameraNames.plan}`
        : (roomName ? roomName + " " : "") + cameraNames[settings.camera]
      await storeShot(
        {
          id: crypto.randomUUID(),
          projectId: project.id,
          projectName: project.name,
          name,
          createdAt: Date.now(),
          width: result.width,
          height: result.height,
          panorama: settings.camera === "panorama",
          thumbnail: result.thumbnail,
        },
        result.image,
        controller.signal
      )
      if (active.current) {
        setGallery({ shots: [], covers: new Set() })
        setTab("gallery")
        void refresh()
        setStatus("렌더샷을 저장했어요.")
      }
    } catch (e) {
      if (!active.current) return
      if (controller.signal.aborted) setStatus("촬영을 취소했어요.")
      else
        setError(
          saving
            ? "렌더샷을 저장하지 못했어요. 브라우저 저장 공간을 확인하고 다시 촬영해 주세요."
            : e instanceof Error && /[가-힣]/.test(e.message)
              ? e.message
              : "이미지를 만들지 못했어요. 해상도를 낮춰 다시 촬영해 주세요."
        )
    } finally {
      job.current = null
      if (active.current) setProgress(null)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="render-studio"
      aria-labelledby="render-studio-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="shot-head">
        <div>
          <span>{project.name}</span>
          <h2 id="render-studio-title">렌더 스튜디오</h2>
        </div>
        <button
          className="shot-close"
          aria-label="렌더 스튜디오 닫기"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <nav className="shot-tabs" aria-label="렌더 스튜디오 메뉴">
        {(
          [
            ["capture", "촬영", Camera],
            ["gallery", "갤러리", Images],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            disabled={progress !== null}
            onClick={() => {
              setTab(id)
              if (id === "gallery") {
                setGallery({ shots: [], covers: new Set() })
                void refresh()
              }
              setStatus("")
              setError("")
            }}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </nav>
      {tab === "capture" ? (
        <div className="shot-layout">
          <div className="shot-preview">
            <div className="shot-image-area">
              {!previewBusy && preview?.image ? (
                <BlobImage
                  image={preview.image}
                  alt={cameraNames[settings.camera] + " 미리보기"}
                />
              ) : (
                <div className="shot-empty">
                  <ImageIcon size={32} />
                  <span>
                    {previewBusy
                      ? "미리보기를 준비하고 있어요."
                      : "미리보기를 표시할 수 없어요."}
                  </span>
                  {!previewBusy && (
                    <button
                      className="shot-button"
                      onClick={() => {
                        setPreview(undefined)
                        setRetry((n) => n + 1)
                      }}
                    >
                      미리보기 다시 열기
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="shot-caption">
              <strong>{cameraNames[settings.camera]}</strong>
              <span>
                {width} × {height} PNG
              </span>
            </div>
          </div>
          <form
            className="shot-settings"
            onSubmit={(e) => {
              e.preventDefault()
              void capture()
            }}
          >
            <fieldset disabled={progress !== null}>
              <label>
                카메라
                <select
                  aria-label="카메라"
                  value={settings.camera}
                  onChange={(e) =>
                    update("camera", e.target.value as CameraMode)
                  }
                >
                  {Object.entries(cameraNames).map(([id, name]) => (
                    <option
                      key={id}
                      value={id}
                      disabled={id === "editor" && editorMode !== "3d"}
                    >
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {plan && (
                <label>
                  배치도 범위
                  <select
                    aria-label="배치도 범위"
                    value={settings.planRoom ?? -1}
                    onChange={(event) =>
                      update("planRoom", Number(event.currentTarget.value))
                    }
                  >
                    <option value={-1}>{floor.name} 전체</option>
                    {project.room?.rooms.map((room, index) => (
                      <option key={index} value={index}>
                        {room.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {isInterior && Boolean(project.room?.rooms.length) && (
                <label>
                  촬영할 방
                  <select
                    aria-label="촬영할 방"
                    value={settings.room}
                    onChange={(e) => update("room", Number(e.target.value))}
                  >
                    {project.room!.rooms.map((r, i) => (
                      <option key={i} value={i}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="shot-field-pair">
                <label>
                  화면 비율
                  <select
                    aria-label="화면 비율"
                    disabled={settings.camera === "panorama"}
                    value={
                      settings.camera === "panorama" ? "2:1" : settings.ratio
                    }
                    onChange={(e) => update("ratio", e.target.value)}
                  >
                    {(settings.camera === "panorama"
                      ? ["2:1"]
                      : ["16:9", "9:16", "4:3", "3:4", "1:1"]
                    ).map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <label>
                  해상도
                  <select
                    aria-label="해상도"
                    value={settings.resolution}
                    onChange={(e) =>
                      update("resolution", Number(e.target.value))
                    }
                  >
                    <option value={1280}>기본 (1280px)</option>
                    <option value={2048}>2K (2048px)</option>
                    <option value={3840}>4K (3840px)</option>
                  </select>
                </label>
              </div>
              <div className="shot-field-pair">
                <label>
                  품질
                  <select
                    aria-label="품질"
                    value={settings.quality}
                    onChange={(e) =>
                      update(
                        "quality",
                        e.target.value as ShotSettings["quality"]
                      )
                    }
                  >
                    <option value="standard">표준</option>
                    <option value="high">고화질</option>
                  </select>
                </label>
                {!plan && (
                  <label>
                    시간대
                    <select
                      aria-label="시간대"
                      value={settings.time}
                      onChange={(e) =>
                        update("time", e.target.value as ShotSettings["time"])
                      }
                    >
                      <option value="morning">아침</option>
                      <option value="day">낮</option>
                      <option value="sunset">해질녘</option>
                    </select>
                  </label>
                )}
              </div>
              {!plan && (
                <LightingControls
                  settings={settings}
                  onChange={(lighting) => update("lighting", lighting)}
                />
              )}
            </fieldset>
            {progress === null ? (
              <button className="shot-primary" type="submit">
                <Camera size={17} />
                촬영하기
              </button>
            ) : (
              <div className="shot-progress">
                <label>
                  촬영 중 {progress}% <progress value={progress} max={100} />
                </label>
                <button
                  className="shot-button"
                  type="button"
                  onClick={() => job.current?.abort()}
                >
                  촬영 취소
                </button>
              </div>
            )}
            {error && <p role="alert">{error}</p>}
          </form>
        </div>
      ) : (
        <>
          {galleryBusy && <p className="shot-empty">갤러리를 여는 중…</p>}
          {galleryError && (
            <div className="shot-empty">
              <p role="alert">{galleryError}</p>
              <button className="shot-button" onClick={() => void refresh()}>
                다시 시도
              </button>
            </div>
          )}
          {!galleryError && (!galleryBusy || gallery.shots.length > 0) && (
            <div hidden={galleryBusy}>
              <ShotGallery
                shots={gallery.shots}
                covers={gallery.covers}
                projectId={project.id}
                projectName={project.name}
                refresh={refresh}
              />
            </div>
          )}
        </>
      )}
      {status && (
        <div className="shot-notice" role="status">
          {status}
        </div>
      )}
    </dialog>
  )
}
