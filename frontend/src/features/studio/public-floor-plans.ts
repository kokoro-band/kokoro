import type { PlanRect } from "./floor-plan"
import {
  buildRoomModel,
  oppositeSide,
  round,
  wallId,
  type RoomDraft,
} from "./room-builder"
import { galmae74Trace, type TracedFloorPlan } from "./traced-floor-plan"
import { jichuk46Trace, jichuk55Trace } from "./jichuk-floor-plans"
import { gajeong49Trace } from "./gajeong-floor-plans"
import { gijang55Trace, gijang59Trace } from "./gijang-floor-plans"
import { mandeok39Trace, mandeok51Trace } from "./mandeok-floor-plans"
import type { Point2 } from "./types"
import gijang55A from "@/assets/public-plans/gijang-55a.webp"
import gijang59A from "@/assets/public-plans/gijang-59a.webp"
import mandeok39 from "@/assets/public-plans/mandeok-39.webp"
import mandeok51 from "@/assets/public-plans/mandeok-51.webp"
import gajeong49A from "@/assets/public-plans/gajeong8-49a.webp"
import galmae74A from "@/assets/public-plans/galmae-74a.webp"
import jichuk46A from "@/assets/public-plans/jichuk-46a.webp"
import jichuk55A from "@/assets/public-plans/jichuk-55a.webp"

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

const jichuk = {
  name: "고양지축 A-1블록 신혼희망타운",
  block: "고양지축 A-1블록",
  address: "경기도 고양시 덕양구 오부자로 99 (지축동)",
  source:
    "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=42&ccrCnntSysDsCd=03&mi=1026&panId=2015122300013839&uppAisTpCd=39",
}

const galmae = {
  name: "구리갈매 6단지",
  block: "구리갈매 S1블록",
  address: "경기도 구리시 갈매중앙로 25 (갈매동)",
  source:
    "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=08&ccrCnntSysDsCd=02&mi=1026&panId=0000060714&uppAisTpCd=06",
}

const gajeong = {
  name: "인천가정 루원시티루에블리",
  block: "인천가정 8블록",
  address: "인천광역시 서해구 봉오재1로 49 (신현동)",
  formerAddress: "인천광역시 서구 봉오재1로 49",
  source:
    "https://apply.lh.or.kr/lhapply/apply/wt/wrtanc/selectWrtancInfo.do?aisTpCd=08&ccrCnntSysDsCd=02&mi=1026&panId=0000060604&uppAisTpCd=06",
}

export type PublicFloorPlan = {
  complex: {
    name: string
    block: string
    address: string
    formerAddress?: string
    source: string
  }
  type: string
  floors?: string
  areaM2: number
  imageUrl: string
  trace?: TracedFloorPlan
}

export const publicFloorPlans: PublicFloorPlan[] = [
  {
    complex: gajeong,
    type: "49A",
    floors: "4층 이상",
    areaM2: 49.99,
    imageUrl: gajeong49A,
    trace: gajeong49Trace,
  },
  {
    complex: jichuk,
    type: "46A",
    areaM2: 46.98,
    imageUrl: jichuk46A,
    trace: jichuk46Trace,
  },
  {
    complex: jichuk,
    type: "55A",
    areaM2: 55.76,
    imageUrl: jichuk55A,
    trace: jichuk55Trace,
  },
  {
    complex: galmae,
    type: "74A",
    areaM2: 74.95,
    imageUrl: galmae74A,
    trace: galmae74Trace,
  },
  {
    complex: gijang,
    type: "55A",
    areaM2: 55.99,
    imageUrl: gijang55A,
    trace: gijang55Trace,
  },
  {
    complex: gijang,
    type: "59A",
    areaM2: 59.99,
    imageUrl: gijang59A,
    trace: gijang59Trace,
  },
  {
    complex: mandeok,
    type: "39",
    areaM2: 39.7393,
    imageUrl: mandeok39,
    trace: mandeok39Trace,
  },
  {
    complex: mandeok,
    type: "51",
    areaM2: 51.5837,
    imageUrl: mandeok51,
    trace: mandeok51Trace,
  },
]

export function publicPlanName(plan: PublicFloorPlan) {
  const name = `${plan.complex.name} ${plan.type}형`
  return plan.floors ? `${name} (${plan.floors})` : name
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
  const mirror = (p: Point2): Point2 => [
    orientation.horizontal ? round(bounds.width - p[0]) : p[0],
    orientation.vertical ? round(bounds.height - p[1]) : p[1],
  ]
  const flipped: RoomDraft = {
    ...draft,
    rooms: draft.rooms.map((room) => {
      const { x, y } = orientPlanRect(
        { x: room.x, y: room.z, width: room.width, height: room.depth },
        bounds,
        orientation
      )
      const openSides = room.openSides?.map((side) => {
        const flip =
          side === "east" || side === "west"
            ? orientation.horizontal
            : orientation.vertical
        return flip ? oppositeSide[side] : side
      })
      const flippedRoom = { ...room, x, z: y, ...(openSides && { openSides }) }
      if (room.notch) {
        const north = room.notch.corner.startsWith("n") !== orientation.vertical
        const west = room.notch.corner.endsWith("w") !== orientation.horizontal
        flippedRoom.notch = {
          ...room.notch,
          corner: north ? (west ? "nw" : "ne") : west ? "sw" : "se",
        }
      }
      return flippedRoom
    }),
  }
  if (!draft.initialOpenings?.length) return flipped
  // Referencing the reflected start and end keeps opening offsets on the same end of each wall.
  const walls = new Map(
    buildRoomModel(draft).walls.map((wall) => [
      wall.id,
      wallId({ a: mirror(wall.a), b: mirror(wall.b) }),
    ])
  )
  flipped.initialOpenings = draft.initialOpenings.flatMap((opening) => {
    const reflected = walls.get(opening.wallId)
    return reflected ? [{ ...opening, wallId: reflected }] : []
  })
  return flipped
}
