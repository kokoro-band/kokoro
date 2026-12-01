import { expect } from "@playwright/test"

import {
  createRoom,
  openFurniture,
  projectResponse,
  savedResponse,
  suite,
  summary,
} from "./helpers"

type CatalogPlacement = {
  id: string
  name: string
  category?: string
  dimensions: string
  description: string
}

for (const scenario of [
  {
    category: "설비",
    name: "three example fixtures",
    total: "₩1,298,000",
    items: [
      {
        id: "bath-compact-toilet",
        name: "소형 도기 변기",
        dimensions: "38 cm",
        description: "78cm",
      },
      {
        id: "kitchen-sink-unit",
        name: "컴팩트 일자 싱크대",
        dimensions: "88 cm",
        description: "114cm",
      },
      {
        id: "kitchen-fridge",
        name: "슬림 냉장고",
        dimensions: "59 cm",
        description: "172cm",
      },
    ],
  },
  {
    category: "설비",
    name: "the compact bathroom and induction fixtures",
    total: "₩1,387,000",
    items: [
      {
        id: "bath-slim-vanity",
        name: "슬림 서랍 세면대",
        dimensions: "55 cm",
        description: "98cm",
      },
      {
        id: "bath-glass-shower",
        name: "소형 유리 샤워부스",
        dimensions: "80 cm",
        description: "202cm",
      },
      {
        id: "kitchen-induction-base",
        name: "3구 인덕션 하부장",
        dimensions: "90 cm",
        description: "90cm",
      },
    ],
  },
  {
    category: "장식",
    name: "two woven rugs",
    total: "₩218,000",
    items: [
      {
        id: "rug-stripe",
        name: "직조 스트라이프 러그",
        dimensions: "200 cm",
        description: "200×140cm",
      },
      {
        id: "rug-round",
        name: "세이지 원형 러그",
        dimensions: "140 cm",
        description: "지름 140cm",
      },
    ],
  },
  {
    name: "three utility room laundry fixtures",
    total: "₩557,000",
    items: [
      {
        id: "laundry-drum-washer",
        name: "소형 드럼세탁기",
        dimensions: "54 cm",
        description: "80cm",
      },
      {
        id: "laundry-woven-basket",
        name: "직조 빨래 바구니",
        dimensions: "40 cm",
        description: "52cm",
      },
      {
        id: "laundry-drying-rack",
        name: "접이식 빨래 건조대",
        dimensions: "124 cm",
        description: "95cm",
      },
    ],
  },
  {
    name: "three air appliances",
    total: "₩1,067,000",
    items: [
      {
        id: "air-floor-ac",
        name: "스탠드 에어컨",
        dimensions: "42 cm",
        description: "174cm",
      },
      {
        id: "air-cylinder-purifier",
        name: "원통형 공기청정기",
        dimensions: "32 cm",
        description: "56cm",
      },
      {
        id: "air-pedestal-fan",
        name: "스탠드 선풍기",
        dimensions: "40 cm",
        description: "112cm",
      },
    ],
  },
  {
    name: "three entryway pieces",
    total: "₩297,000",
    items: [
      {
        id: "storage-entry-shoe-cabinet",
        name: "슬림 틸트 신발장",
        category: "수납",
        dimensions: "64 cm",
        description: "99cm",
      },
      {
        id: "chair-entry-shoe-bench",
        name: "신발 선반 벤치",
        category: "의자",
        dimensions: "76 cm",
        description: "46cm",
      },
      {
        id: "storage-entry-coat-rack",
        name: "가지형 자립 옷걸이",
        category: "수납",
        dimensions: "40 cm",
        description: "167cm",
      },
    ],
  },
  {
    name: "the single bedroom set",
    total: "₩577,000",
    items: [
      {
        id: "bed-single-storage",
        name: "수납형 싱글 침대",
        category: "침대",
        dimensions: "106 cm",
        description: "90cm",
      },
      {
        id: "table-reading-nightstand",
        name: "독서등 협탁",
        category: "테이블",
        dimensions: "40 cm",
        description: "104cm",
      },
      {
        id: "decor-standing-mirror",
        name: "자립형 전신 거울",
        category: "장식",
        dimensions: "50 cm",
        description: "166cm",
      },
    ],
  },
]) {
  suite(
    `@narrow installs ${scenario.name} and reopens their estimate`,
    async ({ page, projectIds }, info) => {
      const room = await createRoom(page, (id) => projectIds.push(id))
      const narrow = info.project.name === "narrow"
      await openFurniture(page, narrow)
      const fixtures: CatalogPlacement[] = scenario.items
      for (const [i, fixture] of fixtures.entries()) {
        await page
          .getByRole("tab", {
            name: fixture.category ?? scenario.category ?? "설비",
            exact: true,
          })
          .click()
        await page
          .getByRole("searchbox", { name: "가구 검색" })
          .fill(fixture.name)
        await page
          .getByRole("button", { name: `${fixture.name} 상세 보기` })
          .click()
        const detail = page.getByRole("region", {
          name: `${fixture.name} 상세`,
        })
        await expect(detail).toContainText(fixture.dimensions)
        await expect(detail).toContainText(fixture.description)
        await expect(detail).toContainText("예제 가격")
        await expect(
          detail.getByRole("link", { name: "제조사 규격" })
        ).toHaveCount(0)
        const writing = savedResponse(page, `/projects/${room.id}/layout`)
        await detail.getByRole("button", { name: "거실에 놓기" }).click()
        const saved = await projectResponse(await writing)
        expect(saved.furniture.map((item) => item.catalogId)).toEqual(
          fixtures.slice(0, i + 1).map((item) => item.id)
        )
        if (i < fixtures.length - 1) {
          if (narrow)
            await page
              .getByRole("button", { name: "가구 놓기", exact: true })
              .click()
          const back = page.getByRole("button", { name: "가구 목록으로" })
          if (await back.isVisible()) await back.click()
        } else {
          await summary(
            page,
            saved,
            fixtures.map((item) => item.name)
          )
          await expect(page.getByRole("main")).toContainText(scenario.total)
        }
      }
    }
  )
}
