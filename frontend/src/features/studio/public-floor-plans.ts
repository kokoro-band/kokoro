import type { PlanRect } from "./floor-plan"
import { round, type RoomDraft } from "./room-builder"
import gijang55A from "@/assets/public-plans/gijang-55a.webp"
import gijang59A from "@/assets/public-plans/gijang-59a.webp"
import mandeok39 from "@/assets/public-plans/mandeok-39.webp"
import mandeok51 from "@/assets/public-plans/mandeok-51.webp"

export const publicPlanSource =
  "https://www.data.go.kr/data/15037046/fileData.do"

const gijang = {
  name: "부산기장 웨이브리즈",
  block: "부산기장 A-2블록",
  address: "부산광역시 기장군 기장읍 대변로 43",
  source:
    "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=39&ccrCnntSysDsCd=02&mi=1027&panId=0000059284&srchUppAisTpCd=39&uppAisTpCd=39",
}

const mandeok = {
  name: "부산만덕5 e편한세상 금정산",
  block: "부산만덕5 2블록",
  address: "부산광역시 북구 만덕동 818 일원",
  source:
    "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=08&ccrCnntSysDsCd=02&mi=1027&panId=0000061163&srchUppAisTpCd=06&uppAisTpCd=06",
}

export const publicFloorPlans = [
  {
    complex: gijang,
    type: "55A",
    areaM2: 55.99,
    imageUrl: gijang55A,
    imageWidth: 850,
    imageHeight: 787,
  },
  {
    complex: gijang,
    type: "59A",
    areaM2: 59.99,
    imageUrl: gijang59A,
    imageWidth: 850,
    imageHeight: 770,
  },
  {
    complex: mandeok,
    type: "39",
    areaM2: 39.7393,
    imageUrl: mandeok39,
    imageWidth: 714,
    imageHeight: 1200,
  },
  {
    complex: mandeok,
    type: "51",
    areaM2: 51.5837,
    imageUrl: mandeok51,
    imageWidth: 954,
    imageHeight: 1200,
  },
]

export type PublicFloorPlan = (typeof publicFloorPlans)[number]

export function publicPlanName(plan: PublicFloorPlan) {
  return `${plan.complex.name} ${plan.type}형`
}

export type PlanOrientation = { horizontal: boolean; vertical: boolean }
export const originalOrientation: PlanOrientation = {
  horizontal: false,
  vertical: false,
}

export function orientPlanRect(
  rect: PlanRect,
  bounds: { width: number; height: number },
  orientation: PlanOrientation
) {
  return {
    ...rect,
    x: orientation.horizontal
      ? round(bounds.width - rect.x - rect.width)
      : rect.x,
    y: orientation.vertical
      ? round(bounds.height - rect.y - rect.height)
      : rect.y,
  }
}

// planToDraft fits the detected rectangles to the selected area with the origin at (0, 0).
export function orientDetectedRooms(
  draft: RoomDraft,
  orientation: PlanOrientation
): RoomDraft {
  if (!orientation.horizontal && !orientation.vertical) return draft
  const bounds = {
    width: Math.max(...draft.rooms.map((room) => room.x + room.width)),
    height: Math.max(...draft.rooms.map((room) => room.z + room.depth)),
  }
  return {
    ...draft,
    rooms: draft.rooms.map((room) => {
      const { x, y } = orientPlanRect(
        { x: room.x, y: room.z, width: room.width, height: room.depth },
        bounds,
        orientation
      )
      return { ...room, x, z: y }
    }),
  }
}
