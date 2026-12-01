import { ActionButton } from "@seed-design/react"
import { Type } from "@/components/kokoro/Type"
import type { PhotoCandidate } from "../photo-candidates"
import type { PhotoBox } from "../photo-measure"

export function PhotoCandidateOutlines({
  candidates,
}: {
  candidates?: PhotoCandidate[] | null
}) {
  return candidates?.map(({ box }, i) => (
    <span
      key={i}
      aria-hidden
      className="photo-candidate-outline"
      style={{
        left: box[0] * 100 + "%",
        top: box[1] * 100 + "%",
        width: (box[2] - box[0]) * 100 + "%",
        height: (box[3] - box[1]) * 100 + "%",
      }}
    >
      <b>{i + 1}</b>
    </span>
  ))
}

export function PhotoCandidates({
  candidates,
  box,
  onChoose,
}: {
  candidates: PhotoCandidate[] | undefined | null
  box: PhotoBox | null
  onChoose: (candidate: PhotoCandidate) => void
}) {
  if (!candidates?.length) {
    const message =
      candidates === undefined
        ? "이 기기에서 가구를 찾고 있어요. 기다리지 않고 직접 영역을 그려도 돼요."
        : candidates === null
          ? "자동 찾기를 사용할 수 없어요. 직접 영역을 그려 주세요."
          : "찾은 가구가 없어요. 직접 영역을 그려 주세요."
    return (
      <Type as="p" role="status" variant="description">
        {message}
      </Type>
    )
  }
  return (
    <div
      role="group"
      aria-label="사진에서 찾은 가구"
      className="photo-candidates"
    >
      <Type as="p" variant="label">
        사진에서 찾은 가구
      </Type>
      <div>
        {candidates.map((candidate, i) => (
          <ActionButton
            key={i}
            size="small"
            variant={box === candidate.box ? "neutralSolid" : "neutralWeak"}
            aria-pressed={box === candidate.box}
            onClick={() => onChoose(candidate)}
          >
            {i + 1} {candidate.label}
          </ActionButton>
        ))}
      </div>
    </div>
  )
}
