import { useEffect, useRef, useState } from "react"
import {
  IconPictureLine,
  IconXmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import {
  ActionButton,
  ContentDialog,
  Icon,
  PrefixIcon,
} from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"
import { ProgressCircle } from "seed-design/ui/progress-circle"

import { Type } from "@/components/kokoro/Type"
import {
  analyzeFloorPlan,
  diagnosePlan,
  planToDraft,
  toGrayscale,
  type PlanRect,
  type PlanWarning,
} from "@/features/studio/floor-plan"
import {
  buildRoomModel,
  clampArea,
  roomPolygon,
  squareMetersPerPyeong,
  round,
  type RoomDraft,
} from "@/features/studio/room-builder"
import {
  checkPlanImageSize,
  PlanImageError,
  validatePlanImage,
} from "@/features/studio/plan-image"

import {
  orientDetectedRooms,
  orientPlanRect,
  originalOrientation,
  publicPlanName,
  publicPlanSource,
  type PublicFloorPlan,
} from "../public-floor-plans"
import type { RoomModel } from "../types"
import { traceFloorPlan } from "../traced-floor-plan"
import { PublicPlanFinder, PublicPlanOrientation } from "./PublicPlanFinder"
import { MeterField } from "./MeterField"

type Crop = PlanRect

type Source = {
  canvas: HTMLCanvasElement
  width: number
  height: number
  name: string
  publicPlan?: PublicFloorPlan
}

type Found = {
  draft: RoomDraft
  regions: PlanRect[]
  crop: Crop
  traced?: boolean
}

type Status = "empty" | "loading" | "ready" | "analyzing" | "found" | "failed"

const maxSide = 1200
const maxBytes = 15 * 1024 * 1024
const acceptedTypes = ["image/png", "image/jpeg", "image/webp"]
const imageReadError = "이미지를 읽지 못했어요. 다른 파일을 골라 주세요."

type ImportWork = {
  generation: number
  timer: number | null
  controller: AbortController | null
}

function cancelImportWork(work: ImportWork) {
  work.generation += 1
  if (work.timer !== null) window.clearTimeout(work.timer)
  work.timer = null
  work.controller?.abort()
  work.controller = null
}

const warningText: Record<PlanWarning, { title: string; description: string }> =
  {
    small: {
      title: "이미지가 작아요",
      description:
        "가로 800px 이상인 도면이면 방을 더 정확하게 찾을 수 있어요.",
    },
    colorful: {
      title: "컬러 도면이에요",
      description:
        "흑백 선 도면이 가장 잘 읽혀요. 컬러 도면은 방이 잘못 나뉠 수 있어요.",
    },
  }

function cssColor(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim()
  return value || fallback
}

function loadImage(
  input: File | PublicFloorPlan,
  signal: AbortSignal
): Promise<Source> {
  return new Promise((resolve, reject) => {
    const isPublicPlan = "imageUrl" in input
    const url = isPublicPlan ? input.imageUrl : URL.createObjectURL(input)
    const name = isPublicPlan ? publicPlanName(input) : input.name
    const image = new Image()
    function cleanup() {
      image.onload = null
      image.onerror = null
      signal.removeEventListener("abort", abort)
      if (!isPublicPlan) URL.revokeObjectURL(url)
    }
    function abort() {
      cleanup()
      image.src = ""
      reject(new DOMException("Image load cancelled", "AbortError"))
    }
    image.onload = () => {
      cleanup()
      try {
        checkPlanImageSize(image.naturalWidth, image.naturalHeight)
        const ratio = Math.min(1, maxSide / Math.max(image.width, image.height))
        const width = Math.max(1, Math.round(image.width * ratio))
        const height = Math.max(1, Math.round(image.height * ratio))
        const canvas = document.createElement("canvas")
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext("2d")
        if (!context) throw new Error(imageReadError)
        context.fillStyle = "#fff"
        context.fillRect(0, 0, width, height)
        context.drawImage(image, 0, 0, width, height)
        resolve({
          canvas,
          width,
          height,
          name,
          publicPlan: isPublicPlan ? input : undefined,
        })
      } catch {
        reject(new Error(imageReadError))
      }
    }
    image.onerror = () => {
      cleanup()
      reject(new Error(imageReadError))
    }
    signal.addEventListener("abort", abort, { once: true })
    image.src = url
  })
}

function pixelsOf(source: Source, crop: Crop) {
  const context = source.canvas.getContext("2d")
  if (!context) return null
  return context.getImageData(crop.x, crop.y, crop.width, crop.height)
}

function fullCrop(source: Source): Crop {
  return { x: 0, y: 0, width: source.width, height: source.height }
}

export function PlanImport({
  initialArea,
  startInFinder = false,
  onImport,
  onCreateProject,
  onDrawBlank,
  onClose,
}: {
  initialArea: number
  startInFinder?: boolean
  onImport: (draft: RoomDraft, areaPyeong: number) => void
  onCreateProject?: (name: string, room: RoomModel) => Promise<boolean>
  /** 도면을 읽지 못했을 때 도면 없이 빈 집에서 그리기 */
  onDrawBlank: () => void
  onClose: () => void
}) {
  const [destination, setDestination] = useState<"current" | "new">("current")
  const [savingProject, setSavingProject] = useState(false)
  const [saveStopped, setSaveStopped] = useState(false)
  const [orientation, setOrientation] = useState(originalOrientation)
  const [source, setSource] = useState<Source | null>(null)
  const [crop, setCrop] = useState<Crop | null>(null)
  const [area, setArea] = useState(initialArea)
  const [status, setStatus] = useState<Status>("empty")
  const [warnings, setWarnings] = useState<PlanWarning[]>([])
  const [found, setFound] = useState<Found | null>(null)
  const [error, setError] = useState("")
  const [finderOpen, setFinderOpen] = useState(startInFinder)
  const finderButton = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const areaRef = useRef(initialArea)
  const workRef = useRef<ImportWork>({
    generation: 0,
    timer: null,
    controller: null,
  })
  const validationRef = useRef<AbortController | null>(null)

  useEffect(function manageImportLifetime() {
    const work = workRef.current
    return function cancelPendingImport() {
      validationRef.current?.abort()
      validationRef.current = null
      cancelImportWork(work)
    }
  }, [])

  useEffect(
    function drawPlanPreview() {
      const canvas = canvasRef.current
      if (!canvas || !source) return
      canvas.width = source.width
      canvas.height = source.height
      const context = canvas.getContext("2d")
      if (!context) return
      const { horizontal, vertical } = orientation
      context.setTransform(
        horizontal ? -1 : 1,
        0,
        0,
        vertical ? -1 : 1,
        horizontal ? source.width : 0,
        vertical ? source.height : 0
      )
      context.drawImage(source.canvas, 0, 0)
      context.setTransform(1, 0, 0, 1, 0, 0)
      const brand = cssColor("--seed-color-stroke-brand-solid", "#ff6f0f")
      const brandWeak = cssColor("--seed-color-bg-brand-weak", "#fff5f0")
      const scrim = cssColor("--seed-color-bg-overlay", "rgba(0,0,0,0.5)")
      const ink = cssColor("--seed-color-fg-neutral", "#1a1c20")

      if (crop) {
        const visible = orientPlanRect(crop, source, orientation)
        context.fillStyle = scrim
        context.fillRect(0, 0, source.width, visible.y)
        context.fillRect(
          0,
          visible.y + visible.height,
          source.width,
          source.height - visible.y - visible.height
        )
        context.fillRect(0, visible.y, visible.x, visible.height)
        context.fillRect(
          visible.x + visible.width,
          visible.y,
          source.width - visible.x - visible.width,
          visible.height
        )
        context.strokeStyle = brand
        context.lineWidth = 2
        context.strokeRect(visible.x, visible.y, visible.width, visible.height)
      }

      if (found) {
        context.lineWidth = 2
        context.font = `700 14px ${getComputedStyle(document.body).fontFamily}`
        found.regions.forEach((rect, index) => {
          const { x, y } = orientPlanRect(
            {
              ...rect,
              x: found.crop.x + rect.x,
              y: found.crop.y + rect.y,
            },
            source,
            orientation
          )
          context.globalAlpha = found.traced ? 0.18 : 0.6
          context.fillStyle = brandWeak
          const room = found.draft.rooms[index]
          if (room?.notch) {
            context.beginPath()
            roomPolygon(room).forEach(([px, pz], i) => {
              const u = (px - room.x) / room.width,
                v = (pz - room.z) / room.depth
              const dx = x + (orientation.horizontal ? 1 - u : u) * rect.width
              const dy = y + (orientation.vertical ? 1 - v : v) * rect.height
              if (i === 0) context.moveTo(dx, dy)
              else context.lineTo(dx, dy)
            })
            context.closePath()
            context.fill()
          } else context.fillRect(x, y, rect.width, rect.height)
          context.globalAlpha = 1
          context.strokeStyle = brand
          if (room?.notch) context.stroke()
          else context.strokeRect(x, y, rect.width, rect.height)
          context.fillStyle = ink
          if (!found.traced) context.fillText(String(index + 1), x + 6, y + 18)
        })
      }
    },
    [source, crop, found, orientation]
  )

  function findRooms(
    target: Source,
    region: Crop,
    areaPyeong: number,
    fullImage: boolean
  ) {
    const work = workRef.current
    cancelImportWork(work)
    const generation = work.generation
    setStatus("analyzing")
    setError("")
    setFound(null)
    work.timer = window.setTimeout(() => {
      work.timer = null
      if (generation !== work.generation) return
      try {
        if (fullImage && target.publicPlan?.trace) {
          setFound({
            ...traceFloorPlan(target.publicPlan.trace, target, areaPyeong),
            traced: true,
            crop: region,
          })
          setStatus("found")
          return
        }
        const pixels = pixelsOf(target, region)
        if (!pixels) throw new Error(imageReadError)
        const { gray, alpha } = toGrayscale(
          pixels.data,
          region.width,
          region.height
        )
        const analysis = analyzeFloorPlan(
          gray,
          alpha,
          region.width,
          region.height
        )
        const draft = planToDraft(analysis, areaPyeong)
        if (!draft.rooms.length) {
          setStatus("failed")
          setError(
            "방을 찾지 못했어요. 도면 부분만 끌어서 고른 뒤 다시 찾아 보세요."
          )
          return
        }
        setFound({
          draft,
          regions: analysis.regions.map((r) => r.rect),
          crop: region,
        })
        setStatus("found")
      } catch {
        setStatus("failed")
        setError(imageReadError)
      }
    }, 30)
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return
    validationRef.current?.abort()
    validationRef.current = null
    if (!acceptedTypes.includes(file.type)) {
      setError("PNG, JPG, WebP 이미지만 읽을 수 있어요.")
      return
    }
    if (file.size > maxBytes) {
      setError("15MiB 이하의 이미지를 골라 주세요.")
      return
    }
    // A pending decode is not a committed preview. Do not let its continuation
    // start analysis after the user has selected a replacement.
    if (workRef.current.controller) {
      cancelImportWork(workRef.current)
      setStatus("empty")
    }
    const validation = new AbortController()
    validationRef.current = validation
    setError("")
    try {
      await validatePlanImage(file, validation.signal)
    } catch (error) {
      if (validationRef.current !== validation || validation.signal.aborted)
        return
      validationRef.current = null
      setError(error instanceof PlanImageError ? error.message : imageReadError)
      return
    }
    if (validationRef.current !== validation || validation.signal.aborted)
      return
    validationRef.current = null
    await readPreview(file)
  }

  function leaveFinder() {
    setFinderOpen(false)
    requestAnimationFrame(() => finderButton.current?.focus())
  }

  async function readPreview(input: File | PublicFloorPlan) {
    setDestination("current")
    setSaveStopped(false)
    const work = workRef.current
    cancelImportWork(work)
    const generation = work.generation
    const controller = new AbortController()
    work.controller = controller
    dragRef.current = null
    setError("")
    setFound(null)
    setCrop(null)
    setOrientation(originalOrientation)
    setSource(null)
    setWarnings([])
    setStatus("loading")
    try {
      const next = await loadImage(input, controller.signal)
      if (generation !== work.generation) return
      work.controller = null
      const pixels = pixelsOf(next, fullCrop(next))
      setWarnings(
        pixels ? diagnosePlan(pixels.data, next.width, next.height) : []
      )
      if (next.publicPlan) {
        areaRef.current = round(
          next.publicPlan.areaM2 / squareMetersPerPyeong,
          1
        )
        setArea(areaRef.current)
      }
      setSource(next)
      findRooms(next, fullCrop(next), clampArea(areaRef.current), true)
    } catch {
      if (generation !== work.generation) return
      work.controller = null
      setSource(null)
      setStatus("empty")
      setError(imageReadError)
    }
  }

  function pointToImage(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget
    const box = canvas.getBoundingClientRect()
    const x = Math.round(
      ((event.clientX - box.left) / box.width) * canvas.width
    )
    const y = Math.round(
      ((event.clientY - box.top) / box.height) * canvas.height
    )
    return {
      x: orientation.horizontal ? canvas.width - x : x,
      y: orientation.vertical ? canvas.height - y : y,
    }
  }

  function startCrop(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!source || status === "analyzing") return
    dragRef.current = pointToImage(event)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveCrop(event: React.PointerEvent<HTMLCanvasElement>) {
    const start = dragRef.current
    if (!start || !source) return
    const now = pointToImage(event)
    const x = Math.max(0, Math.min(start.x, now.x))
    const y = Math.max(0, Math.min(start.y, now.y))
    setCrop({
      x,
      y,
      width: Math.min(source.width - x, Math.abs(now.x - start.x)),
      height: Math.min(source.height - y, Math.abs(now.y - start.y)),
    })
    if (found) {
      setFound(null)
      setStatus("ready")
    }
  }

  function endCrop() {
    dragRef.current = null
    setCrop((current) =>
      current && (current.width < 40 || current.height < 40) ? null : current
    )
  }

  const newProject =
    source?.publicPlan && onCreateProject && destination === "new"
  async function applyPlan() {
    if (!found || savingProject) return
    const draft = orientDetectedRooms(found.draft, orientation)
    if (!newProject) {
      onImport(draft, clampArea(area))
      return
    }
    setSavingProject(true)
    setSaveStopped(false)
    try {
      const created = await onCreateProject(source.name, buildRoomModel(draft))
      if (!created) setSaveStopped(true)
    } finally {
      setSavingProject(false)
    }
  }

  const traced = found?.traced
  const busy = status === "loading" || status === "analyzing"
  const statusText =
    status === "loading"
      ? "도면을 불러오고 있어요"
      : status === "analyzing"
        ? "방을 찾고 있어요"
        : found
          ? traced
            ? `원본과 대조한 공간 ${found.draft.rooms.length}곳`
            : `방 ${found.draft.rooms.length}개를 찾았어요`
          : source
            ? crop
              ? `고른 영역 ${crop.width} × ${crop.height}px`
              : `${source.name} · ${source.width} × ${source.height}px`
            : ""

  return (
    <ContentDialog.Root
      open
      size="large"
      onOpenChange={(open) => {
        if (!open && !savingProject) {
          validationRef.current?.abort()
          validationRef.current = null
          cancelImportWork(workRef.current)
          onClose()
        }
      }}
    >
      <ContentDialog.Backdrop />
      <ContentDialog.Positioner>
        <ContentDialog.Content
          className="plan-import"
          onFocus={(event) => {
            if (finderOpen && event.target === event.currentTarget) {
              event.currentTarget
                .querySelector<HTMLInputElement>('input[type="search"]')
                ?.focus()
            }
          }}
        >
          <ContentDialog.Header>
            <ContentDialog.Title>
              {finderOpen ? "공개 도면 찾기" : "도면 이미지로 시작"}
            </ContentDialog.Title>
            <ContentDialog.Description>
              {finderOpen
                ? "단지명이나 주소로 LH 평면도를 찾아 방 배치 초안을 만들어요."
                : "도면을 읽어 방 배치 초안을 만들어요. 초안은 구조에서 바로 고칠 수 있어요."}
            </ContentDialog.Description>
            <ContentDialog.CloseButton
              aria-label="닫기"
              disabled={savingProject}
            >
              <Icon svg={<IconXmarkLine />} size="x5" />
            </ContentDialog.CloseButton>
          </ContentDialog.Header>
          <ContentDialog.Body
            className="plan-import-body"
            inert={savingProject}
          >
            {finderOpen && (
              <PublicPlanFinder
                onChoose={(plan) => {
                  validationRef.current?.abort()
                  validationRef.current = null
                  leaveFinder()
                  void readPreview(plan)
                }}
              />
            )}
            <div className="plan-import-stage" hidden={finderOpen}>
              {source ? (
                <canvas
                  ref={canvasRef}
                  aria-label="도면 미리보기. 끌어서 도면 영역만 고를 수 있어요."
                  onPointerDown={startCrop}
                  onPointerMove={moveCrop}
                  onPointerUp={endCrop}
                  onPointerCancel={endCrop}
                />
              ) : (
                <button
                  type="button"
                  className="plan-import-drop"
                  onClick={() => fileRef.current?.click()}
                  disabled={busy}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault()
                    void chooseFile(event.dataTransfer.files[0])
                  }}
                >
                  <Icon svg={<IconPictureLine />} size="x8" />
                  <Type variant="label">
                    {status === "loading"
                      ? "도면을 불러오고 있어요"
                      : "도면 이미지를 고르거나 여기에 끌어다 놓으세요"}
                  </Type>
                  <Type variant="caption">
                    PNG, JPG, WebP 정지 이미지. 15MiB 이하. 1600만 픽셀 이하.
                  </Type>
                </button>
              )}
              {busy && source && (
                <div className="plan-import-busy">
                  <div className="loading-row">
                    <ProgressCircle size="24" />
                    <Type variant="label">{statusText}</Type>
                  </div>
                </div>
              )}
            </div>

            <div className="plan-import-side" hidden={finderOpen}>
              <ActionButton
                ref={finderButton}
                size="medium"
                variant="neutralWeak"
                aria-expanded={finderOpen}
                onClick={() => setFinderOpen(true)}
              >
                공개 도면 찾기
              </ActionButton>
              {source?.publicPlan && !finderOpen && (
                <div className="public-plan-credit">
                  <Type variant="label">{source.name}</Type>
                  <Type variant="caption">
                    전용 {source.publicPlan.areaM2}㎡
                  </Type>
                  {onCreateProject && (
                    <label className="public-plan-destination">
                      <Type variant="label">도면 적용 위치</Type>
                      <select
                        value={destination}
                        onChange={(event) => {
                          setDestination(
                            event.currentTarget.value === "new"
                              ? "new"
                              : "current"
                          )
                          setSaveStopped(false)
                        }}
                      >
                        <option value="current">
                          현재 층 (기존 가구 유지)
                        </option>
                        <option value="new">
                          새 프로젝트 (가구 없이 시작)
                        </option>
                      </select>
                    </label>
                  )}
                  {traced && (
                    <Type variant="caption">
                      {source.publicPlan.trace?.note ??
                        "발코니와 대피공간을 제외한 가구 배치용 초안이에요."}{" "}
                      방 크기와 문 위치는 구조에서 조정할 수 있어요.
                    </Type>
                  )}
                  <PublicPlanOrientation
                    orientation={orientation}
                    onChange={setOrientation}
                  />
                  <a href={publicPlanSource} target="_blank" rel="noreferrer">
                    LH 평면도 원본
                  </a>
                  <a
                    href={source.publicPlan.complex.source}
                    target="_blank"
                    rel="noreferrer"
                  >
                    단지 정보
                  </a>
                </div>
              )}
              <ActionButton
                variant="neutralWeak"
                size="medium"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
              >
                <PrefixIcon svg={<IconPictureLine />} />
                {source ? "다른 이미지 고르기" : "도면 이미지 고르기"}
              </ActionButton>
              <input
                ref={fileRef}
                className="sr-only"
                type="file"
                accept={acceptedTypes.join(",")}
                tabIndex={-1}
                onChange={(event) => {
                  void chooseFile(event.target.files?.[0])
                  event.target.value = ""
                }}
              />
              <MeterField
                label="전용면적"
                value={area}
                min={5}
                max={100}
                step={1}
                suffix="평"
                onCommit={(next) => {
                  areaRef.current = next
                  setArea(next)
                  if (source && status !== "loading") {
                    cancelImportWork(workRef.current)
                    setFound(null)
                    setStatus("ready")
                    setError("")
                  }
                }}
              />
              <Type variant="caption" as="p">
                도면 전체를 이 넓이에 맞춰 키우거나 줄여요. 34평형 아파트의
                전용면적은 약 25평이에요.
              </Type>

              {error && <Callout tone="critical" description={error} />}
              {!traced &&
                warnings.map((warning) => (
                  <Callout
                    key={warning}
                    tone="warning"
                    title={warningText[warning].title}
                    description={warningText[warning].description}
                  />
                ))}

              <div className="plan-import-guide">
                <Type variant="heading" as="h3">
                  잘 읽히는 도면
                </Type>
                <ul>
                  <li>
                    <Type variant="description">
                      벽이 검게 칠해진 흑백 선 도면
                    </Type>
                  </li>
                  <li>
                    <Type variant="description">도면 한 장만 담긴 이미지</Type>
                  </li>
                  <li>
                    <Type variant="description">
                      분양 안내처럼 다른 그림이 함께 있으면 도면 부분만 끌어서
                      골라 주세요
                    </Type>
                  </li>
                </ul>
              </div>
            </div>
          </ContentDialog.Body>
          {finderOpen ? (
            <ContentDialog.Footer>
              <ActionButton
                size="medium"
                variant="neutralWeak"
                onClick={leaveFinder}
              >
                {source ? "도면 미리보기로" : "파일 가져오기로"}
              </ActionButton>
            </ContentDialog.Footer>
          ) : (
            <ContentDialog.Footer className="plan-import-footer">
              <Type
                variant="caption"
                aria-live="polite"
                className="plan-import-status"
                title={statusText || undefined}
              >
                {statusText}
              </Type>
              {saveStopped && (
                <Type variant="caption" role="alert">
                  새 프로젝트를 저장하지 않았어요. 다시 저장하거나 닫을 수
                  있어요.
                </Type>
              )}
              <div className="plan-import-actions">
                {status === "failed" && (
                  <ActionButton
                    variant="neutralWeak"
                    size="medium"
                    onClick={onDrawBlank}
                  >
                    빈 집에서 그리기
                  </ActionButton>
                )}
                {source && (status === "ready" || status === "failed") && (
                  <ActionButton
                    variant="neutralWeak"
                    size="medium"
                    disabled={savingProject}
                    onClick={() =>
                      findRooms(
                        source,
                        crop ?? fullCrop(source),
                        clampArea(area),
                        crop === null
                      )
                    }
                  >
                    {crop ? "고른 영역에서 찾기" : "다시 찾기"}
                  </ActionButton>
                )}
                <ActionButton
                  variant="brandSolid"
                  size="medium"
                  disabled={!found || savingProject}
                  loading={savingProject}
                  onClick={() => void applyPlan()}
                >
                  {newProject ? "새 프로젝트로 저장" : "이 배치로 시작"}
                </ActionButton>
              </div>
            </ContentDialog.Footer>
          )}
        </ContentDialog.Content>
      </ContentDialog.Positioner>
    </ContentDialog.Root>
  )
}
