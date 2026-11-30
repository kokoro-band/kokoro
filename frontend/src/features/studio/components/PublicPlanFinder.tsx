import { useState } from "react"
import { ActionButton } from "@seed-design/react"
import { Type } from "@/components/kokoro/Type"
import {
  publicFloorPlans,
  publicPlanName,
  publicPlanSource,
  type PublicFloorPlan,
  type PlanOrientation,
} from "../public-floor-plans"

function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s-]+/g, "")
    .replace(/경기도/g, "경기")
    .replace(/(부산|인천)(?:광역시|시)/g, "$1")
}

export function PublicPlanFinder({
  onChoose,
}: {
  onChoose: (plan: PublicFloorPlan) => void
}) {
  const [query, setQuery] = useState("")
  const [area, setArea] = useState("all")
  const words = query.trim().split(/\s+/).map(normalize)
  const matches = publicFloorPlans.filter((plan) => {
    if (
      (area === "small" && plan.areaM2 >= 50) ||
      (area === "medium" && (plan.areaM2 < 50 || plan.areaM2 >= 60)) ||
      (area === "large" && plan.areaM2 < 60)
    )
      return false
    const text = normalize(
      `${publicPlanName(plan)} ${plan.complex.block} ${plan.complex.address} ${plan.complex.formerAddress ?? ""} ${plan.areaM2}㎡`
    )
    return words.every((word) => text.includes(word))
  })
  return (
    <section className="public-plan-finder" aria-label="공개 도면 찾기">
      <div className="public-plan-filters">
        <label>
          <Type variant="label">단지명, 주소, 주택형</Type>
          <input
            type="search"
            aria-label="단지명, 주소, 주택형 검색"
            placeholder="예: 오부자로 99"
            autoFocus
            value={query}
            maxLength={100}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
        <label>
          <Type variant="label">전용면적</Type>
          <select
            aria-label="전용면적"
            value={area}
            onChange={(event) => setArea(event.currentTarget.value)}
          >
            <option value="all">전체 면적</option>
            <option value="small">50㎡ 미만</option>
            <option value="medium">50㎡ 이상 60㎡ 미만</option>
            <option value="large">60㎡ 이상</option>
          </select>
        </label>
      </div>
      <Type variant="caption" role="status">
        {matches.length
          ? `검색된 도면 ${matches.length}개`
          : "등록된 도면이 없어요"}
      </Type>
      {matches.length ? (
        <ul>
          {matches.map((plan) => (
            <li key={plan.imageUrl}>
              <button
                type="button"
                aria-label={publicPlanName(plan)}
                onClick={() => onChoose(plan)}
              >
                <img src={plan.imageUrl} alt="" loading="lazy" />
                <span>
                  <Type variant="label">{publicPlanName(plan)}</Type>
                  <Type variant="caption">전용 {plan.areaM2}㎡</Type>
                  <Type variant="caption">{plan.complex.address}</Type>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ActionButton
          size="small"
          variant="neutralWeak"
          onClick={() => {
            setQuery("")
            setArea("all")
          }}
        >
          전체 도면 보기
        </ActionButton>
      )}
      <a
        href={publicPlanSource}
        className="public-plan-source"
        target="_blank"
        rel="noreferrer"
      >
        한국토지주택공사 평면도 출처
      </a>
    </section>
  )
}

export function PublicPlanOrientation({
  orientation,
  onChange,
}: {
  orientation: PlanOrientation
  onChange: (next: PlanOrientation) => void
}) {
  return (
    <div
      className="public-plan-orientation"
      role="group"
      aria-label="도면 방향"
    >
      {(
        [
          ["horizontal", "좌우 반전"],
          ["vertical", "상하 반전"],
        ] as const
      ).map(([axis, label]) => (
        <ActionButton
          key={axis}
          size="medium"
          variant={orientation[axis] ? "neutralSolid" : "neutralWeak"}
          aria-pressed={orientation[axis]}
          onClick={() =>
            onChange({ ...orientation, [axis]: !orientation[axis] })
          }
        >
          {label}
        </ActionButton>
      ))}
    </div>
  )
}
