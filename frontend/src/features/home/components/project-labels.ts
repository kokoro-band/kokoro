import { withObjectParticle } from "@/features/studio/format"

import type { ProjectOrigin, ProjectSummary } from "../types"

export function originLabel(origin: ProjectOrigin) {
  switch (origin.kind) {
    case "template":
      return `템플릿 · ${origin.label}`
    case "planType":
      return `평면 유형 · ${origin.label}`
    case "ai":
      return `한 문장 추천 · ${origin.label}`
    case "duplicate":
      return "사본"
    case "import":
      return "가져옴"
    case "sample":
      return "예제"
    case "blank":
    case "legacy":
      return null
  }
}

export function areaText(project: ProjectSummary) {
  const { areaPyeong } = project.stats
  return areaPyeong === null ? "구조 없음" : `${areaPyeong.toFixed(1)}평`
}

export function statsLine(project: ProjectSummary) {
  const { areaPyeong, roomCount, furnitureCount, floorCount } = project.stats
  return [
    floorCount > 1 ? `${floorCount}개 층` : null,
    areaText(project),
    areaPyeong === null ? null : `공간 ${roomCount}개`,
    `가구 ${furnitureCount}개`,
  ]
    .filter(Boolean)
    .join(" · ")
}

/** "‘우리 집’을" with the particle chosen by the name, not the closing quote. */
export function quotedObject(name: string) {
  return `‘${name}’${withObjectParticle(name).slice(name.length)}`
}

export const maxFolderNameLength = 40

export function folderNameError(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return "폴더 이름을 입력해 주세요."
  if (trimmed.length > maxFolderNameLength)
    return `폴더 이름은 ${maxFolderNameLength}자 이내로 입력해 주세요.`
  return null
}
