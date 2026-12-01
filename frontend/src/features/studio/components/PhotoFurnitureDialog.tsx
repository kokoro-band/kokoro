import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"
import { IconXmarkLine } from "@karrotmarket/react-monochrome-icon"
import {
  ActionButton,
  ContentDialog,
  Icon,
  ResponsivePair,
} from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectRoot,
  SelectTrigger,
} from "seed-design/ui/select"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import { Type } from "@/components/kokoro/Type"
import {
  boxFromDrag,
  makeCustomFurniture,
  maxSideCm,
  measurePhoto,
  minSideCm,
  type MeasuredSize,
  type PhotoBox,
} from "@/features/studio/photo-measure"
import { furnitureCategories, type Furniture } from "@/features/studio/types"

import { rankPhotoFurnitureModels } from "../photo-furniture-model"
import { photoSizeReference } from "../photo-size-reference"
import {
  detectPhoto,
  usePhotoCandidates,
  type DetectPhoto,
} from "../use-photo-candidates"
import { PhotoCandidates, PhotoCandidateOutlines } from "./PhotoCandidates"
import { MeterField } from "./MeterField"
import { PhotoAppearancePicker } from "./PhotoAppearancePicker"

const sides = [
  ["width", "가로"],
  ["depth", "깊이"],
  ["height", "높이"],
] as const
type Side = (typeof sides)[number][0]

type Step = "pick" | "box" | "measuring" | "result"

function validSide(value: number | null) {
  return value !== null && value >= minSideCm && value <= maxSideCm
}

const photoTips = [
  "가구 위에 올려 둔 물건은 치워 주세요.",
  "바닥이 같이 보이게 찍어 주세요.",
  "정면보다 모서리 쪽에서, 가구 전체가 들어오게 찍어 주세요.",
  "자동으로 재려면 촬영한 원본 사진을 골라 주세요.",
]

/**
 * 휴대폰으로 찍은 가구 사진으로 크기를 재서 가구를 추가합니다.
 * 고른 파일은 그대로 측정 서버로 보내고, 측정값은 사용자가 고친 뒤 추가합니다.
 */
export function PhotoFurnitureDialog({
  open,
  onOpenChange,
  onAdd,
  measure = measurePhoto,
  detect = detectPhoto,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (item: Furniture) => boolean
  detect?: DetectPhoto
  measure?: typeof measurePhoto
}) {
  const [step, setStep] = useState<Step>("pick")
  const [photo, setPhoto] = useState<File | null>(null)
  const candidates = usePhotoCandidates(open ? photo : null, detect)
  const [preview, setPreview] = useState<string | null>(null)
  const [imageRatio, setImageRatio] = useState<number | null>(null)
  const [box, setBox] = useState<PhotoBox | null>(null)
  const [drag, setDrag] = useState<{
    start: [number, number]
    end: [number, number]
    frame: DOMRect
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [measured, setMeasured] = useState<MeasuredSize | null>(null)
  const [horizontalSwapped, setHorizontalSwapped] = useState(false)
  const [edits, setEdits] = useState<Partial<Record<Side, number | null>>>({})
  const [name, setName] = useState("내 가구")
  const [chosenCategory, setChosenCategory] = useState<
    Furniture["category"] | null
  >(null)
  const suggestedCategory = candidates?.find(
    (candidate) => candidate.box === box
  )?.category
  const category = chosenCategory ?? suggestedCategory ?? "기타"
  const reference = measured ? null : photoSizeReference(category)
  const initialSize = measured
    ? {
        width: Math.round(
          horizontalSwapped ? measured.depthCm : measured.widthCm
        ),
        depth: Math.round(
          horizontalSwapped ? measured.widthCm : measured.depthCm
        ),
        height: Math.round(measured.heightCm),
      }
    : reference
  function dimension(side: Side) {
    return side in edits ? (edits[side] ?? null) : (initialSize?.[side] ?? null)
  }
  const validSize = sides.every(([side]) => validSide(dimension(side)))
  const invalidDimension = sides.some(([side]) =>
    side in edits || initialSize ? !validSide(dimension(side)) : false
  )
  const widthCm = dimension("width")
  const depthCm = dimension("depth")
  const heightCm = dimension("height")
  const [selectedModelId, setSelectedModelId] = useState<string>()
  const appearanceCandidates =
    validSize && widthCm !== null && depthCm !== null && heightCm !== null
      ? rankPhotoFurnitureModels(category, {
          width: Math.round(widthCm) / 100,
          depth: Math.round(depthCm) / 100,
          height: Math.round(heightCm) / 100,
        })
      : []
  const modelCatalogId = appearanceCandidates.find(
    (model) => model.id === selectedModelId
  )?.id
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const pending = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview]
  )
  useEffect(() => () => pending.current?.abort(), [])

  function reset() {
    pending.current?.abort()
    pending.current = null
    setStep("pick")
    setPhoto(null)
    setPreview(null)
    setImageRatio(null)
    setSelectedModelId(undefined)
    setBox(null)
    setDrag(null)
    setError(null)
    setMeasured(null)
    setEdits({})
    setName("내 가구")
    setChosenCategory(null)
  }

  function close(next: boolean) {
    if (!next) reset()
    onOpenChange(next)
  }

  function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    setBox(null)
    setMeasured(null)
    setEdits({})
    setImageRatio(null)
    setSelectedModelId(undefined)
    setChosenCategory(null)
    setDrag(null)
    setPhoto(file)
    setPreview(URL.createObjectURL(file))
    setStep("box")
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    pick(event.currentTarget.files?.[0])
    event.currentTarget.value = ""
  }

  function enterManually() {
    pending.current?.abort()
    pending.current = null
    setMeasured(null)
    setError(null)
    setStep("result")
  }

  const point = (event: ReactPointerEvent): [number, number] => [
    event.clientX,
    event.clientY,
  ]
  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const frame = imageRef.current?.getBoundingClientRect()
    if (step !== "box" || !frame) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setDrag({ start: point(event), end: point(event), frame })
  }
  function moveDrag(event: ReactPointerEvent) {
    if (drag) setDrag({ ...drag, end: point(event) })
  }
  function endDrag(event: ReactPointerEvent) {
    if (!drag) return
    const next = boxFromDrag(drag.start, point(event), drag.frame)
    setDrag(null)
    setBox(next)
    setError(
      next ? null : "가구 전체를 감싸도록 사진 위를 끌어서 상자를 그려 주세요."
    )
  }

  async function run() {
    if (!photo || !box) return
    const controller = new AbortController()
    pending.current = controller
    setStep("measuring")
    setError(null)
    try {
      const result = await measure(photo, box, { signal: controller.signal })
      if (controller.signal.aborted) return
      setMeasured(result)
      setHorizontalSwapped(false)
      setEdits({})
      setStep("result")
    } catch (caught) {
      if (controller.signal.aborted) return
      setError(
        caught instanceof Error
          ? caught.message
          : "측정하지 못했어요. 다시 시도해 주세요."
      )
      setStep("box")
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  function swapHorizontalDimensions() {
    setHorizontalSwapped((current) => !current)
    setEdits(({ width, depth, ...other }) => ({
      ...other,
      ...(depth === undefined ? {} : { width: depth }),
      ...(width === undefined ? {} : { depth: width }),
    }))
    setError(null)
  }

  function add() {
    const widthCm = dimension("width")
    const depthCm = dimension("depth")
    const heightCm = dimension("height")
    if (!validSize || widthCm === null || depthCm === null || heightCm === null)
      return
    try {
      const placed = onAdd(
        makeCustomFurniture({
          name,
          category,
          modelCatalogId,
          widthCm,
          depthCm,
          heightCm,
        })
      )
      if (placed) close(false)
      else
        setError(
          "가구를 놓지 못했어요. 방 안의 빈 공간과 가구 치수를 확인해 주세요."
        )
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  const shownBox = (() => {
    if (!drag) return box
    const { frame } = drag
    const [x0, y0] = drag.start
    const [x1, y1] = drag.end
    const unit = (value: number) => Math.min(1, Math.max(0, value))
    return [
      unit((Math.min(x0, x1) - frame.left) / frame.width),
      unit((Math.min(y0, y1) - frame.top) / frame.height),
      unit((Math.max(x0, x1) - frame.left) / frame.width),
      unit((Math.max(y0, y1) - frame.top) / frame.height),
    ] as PhotoBox
  })()

  const pickButton = (
    <ActionButton
      variant={photo ? "neutralWeak" : "neutralSolid"}
      size="medium"
      disabled={step === "measuring"}
      onClick={() => fileRef.current?.click()}
    >
      {photo ? "다른 사진 고르기" : "사진 고르기"}
    </ActionButton>
  )

  return (
    <ContentDialog.Root open={open} onOpenChange={close}>
      <ContentDialog.Backdrop />
      <ContentDialog.Positioner>
        <ContentDialog.Content className="photo-furniture-dialog">
          <ContentDialog.Header>
            <ContentDialog.Title>사진으로 가구 추가</ContentDialog.Title>
            <ContentDialog.Description>
              {step === "result"
                ? measured
                  ? "사진으로 추정한 치수예요. 촬영 조건에 따라 ±10%보다 차이가 클 수 있어요."
                  : "가구 종류를 골라 예시 치수로 시작하거나 직접 잰 치수를 입력해 주세요."
                : step === "pick"
                  ? "가구 전체와 바닥이 보이는 사진을 골라 주세요."
                  : "사진 위를 끌어서 가구 전체를 감싸는 상자를 그려 주세요."}
            </ContentDialog.Description>
            <ContentDialog.CloseButton aria-label="닫기">
              <Icon svg={<IconXmarkLine />} size="x5" />
            </ContentDialog.CloseButton>
          </ContentDialog.Header>
          <ContentDialog.Body className="photo-furniture-body">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              aria-label="가구 사진 파일"
              onChange={chooseFile}
            />
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              aria-label="가구 촬영 파일"
              onChange={chooseFile}
            />
            {step === "pick" && (
              <ul className="photo-tips">
                {photoTips.map((tip) => (
                  <li key={tip}>
                    <Type variant="description">{tip}</Type>
                  </li>
                ))}
              </ul>
            )}
            {preview && step !== "result" && (
              <div
                className="photo-frame"
                data-drawing={step === "box" || undefined}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={() => setDrag(null)}
              >
                <img
                  ref={imageRef}
                  src={preview}
                  alt="고른 가구 사진"
                  draggable={false}
                  onLoad={({ currentTarget }) => {
                    if (currentTarget.naturalHeight)
                      setImageRatio(
                        currentTarget.naturalWidth / currentTarget.naturalHeight
                      )
                  }}
                />
                {step === "box" && !box && !drag && (
                  <PhotoCandidateOutlines candidates={candidates} />
                )}
                {shownBox && (
                  <span
                    className="photo-box"
                    aria-hidden="true"
                    style={{
                      left: `${shownBox[0] * 100}%`,
                      top: `${shownBox[1] * 100}%`,
                      width: `${(shownBox[2] - shownBox[0]) * 100}%`,
                      height: `${(shownBox[3] - shownBox[1]) * 100}%`,
                    }}
                  />
                )}
              </div>
            )}
            {step === "box" && (
              <PhotoCandidates
                candidates={candidates}
                box={box}
                onChoose={(candidate) => {
                  setBox(candidate.box)
                  setError(null)
                }}
              />
            )}
            {step === "measuring" && (
              <Type variant="description" as="p" role="status">
                크기를 재고 있어요. 10초쯤 걸려요.
              </Type>
            )}
            {step === "result" && (
              <div className="photo-result">
                {measured && !measured.floorFound && (
                  <Callout
                    tone="warning"
                    description="바닥이 잘 보이지 않아 높이가 덜 정확할 수 있어요."
                  />
                )}
                <TextField
                  label="이름"
                  size="medium"
                  value={name}
                  onValueChange={({ value }) => setName(value)}
                >
                  <TextFieldInput maxLength={200} />
                </TextField>
                <SelectRoot
                  label="종류"
                  size="medium"
                  value={[category]}
                  onValueChange={([value]) => {
                    if (value) {
                      setChosenCategory(value as Furniture["category"])
                      if (value !== category) setSelectedModelId(undefined)
                    }
                  }}
                >
                  <SelectTrigger />
                  <SelectContent>
                    <SelectGroup>
                      {furnitureCategories.map((entry) => (
                        <SelectItem key={entry} value={entry} label={entry} />
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </SelectRoot>
                {reference && (
                  <Type variant="description" as="p">
                    카탈로그의 ‘{reference.name}’ 치수를 참고했어요.
                  </Type>
                )}
                {measured && (
                  <>
                    <Type variant="description" as="p">
                      사진에서는 바닥의 긴 변을 가로로 보고 짧은 변을 깊이로
                      재요. 가구 정면을 기준으로 순서가 다르면 두 값을 바꿔
                      주세요.
                    </Type>
                    <ActionButton
                      size="small"
                      variant="neutralWeak"
                      disabled={
                        dimension("width") === null ||
                        dimension("depth") === null
                      }
                      onClick={swapHorizontalDimensions}
                    >
                      가로와 깊이 바꾸기
                    </ActionButton>
                  </>
                )}
                <div className="photo-size-fields">
                  {sides.map(([key, label]) => (
                    <div key={key}>
                      <MeterField
                        key={key === "height" ? key : String(horizontalSwapped)}
                        label={label}
                        value={dimension(key)}
                        min={minSideCm}
                        max={maxSideCm}
                        suffix="cm"
                        step={1}
                        precision={0}
                        onDraftChange={(value) => {
                          setError(null)
                          setEdits((current) => ({ ...current, [key]: value }))
                        }}
                      />
                      <Type as="span" variant="description">
                        {key in edits || !initialSize
                          ? "직접 입력"
                          : measured
                            ? "사진 추정"
                            : "카탈로그 예시"}
                      </Type>
                    </div>
                  ))}
                </div>
                <PhotoAppearancePicker
                  source={
                    preview && box && imageRatio
                      ? { url: preview, box, imageRatio }
                      : undefined
                  }
                  candidates={appearanceCandidates}
                  selectedId={modelCatalogId}
                  onSelect={setSelectedModelId}
                />
                {invalidDimension && (
                  <Type as="p" variant="description" role="status">
                    각 치수는 {minSideCm}~{maxSideCm}cm로 입력해 주세요.
                  </Type>
                )}
              </div>
            )}
            {error && <Callout tone="critical" description={error} />}
            {photo && step !== "result" && (
              <ActionButton
                size="small"
                variant="neutralWeak"
                disabled={!box}
                onClick={enterManually}
              >
                종류와 치수 입력
              </ActionButton>
            )}
          </ContentDialog.Body>
          <ContentDialog.Footer>
            {step === "result" ? (
              <ResponsivePair gap="x2">
                <ActionButton
                  variant="neutralWeak"
                  size="medium"
                  onClick={() => {
                    setError(null)
                    setStep("box")
                  }}
                >
                  다시 재기
                </ActionButton>
                <ActionButton
                  variant="neutralSolid"
                  size="medium"
                  disabled={!validSize || !name.trim()}
                  onClick={add}
                >
                  추가하기
                </ActionButton>
              </ResponsivePair>
            ) : photo ? (
              <ResponsivePair gap="x2">
                {pickButton}
                <ActionButton
                  variant="neutralSolid"
                  size="medium"
                  disabled={!box}
                  loading={step === "measuring"}
                  onClick={() => void run()}
                >
                  크기 재기
                </ActionButton>
              </ResponsivePair>
            ) : (
              <div className="photo-entry-actions">
                <ActionButton
                  className="photo-camera"
                  variant="neutralWeak"
                  size="medium"
                  onClick={() => cameraRef.current?.click()}
                >
                  사진 찍기
                </ActionButton>
                {pickButton}
              </div>
            )}
          </ContentDialog.Footer>
        </ContentDialog.Content>
      </ContentDialog.Positioner>
    </ContentDialog.Root>
  )
}
