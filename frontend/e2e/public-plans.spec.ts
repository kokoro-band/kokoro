import { expect, type Page } from "@playwright/test"
import {
  expectPersistedProject,
  projectResponse,
  savedResponse,
  suite,
} from "./helpers"
import { field, prepare, read } from "./upload-helpers"
import { apiURL } from "../playwright.config"

const importDialog = (page: Page) =>
  page.getByRole("dialog", { name: "도면 이미지로 시작" })

async function selectPlan(
  page: Page,
  query = "만덕동 818 51",
  name = "부산만덕5 e편한세상 금정산 51형",
  area?: string
) {
  await page.getByRole("button", { name: "새로 시작", exact: true }).click()
  await page.getByRole("menuitem", { name: /^공개 도면 찾기/ }).click()
  const finder = page.getByRole("dialog", { name: "공개 도면 찾기" })
  await expect(finder.getByRole("searchbox")).toBeFocused()
  await finder.getByRole("searchbox").fill(query)
  if (area)
    await finder.getByRole("combobox", { name: "전용면적" }).selectOption(area)
  await finder.getByRole("button", { name, exact: true }).click()
  const dialog = importDialog(page)
  await expect(
    dialog.getByRole("button", { name: "이 배치로 시작" })
  ).toBeEnabled()
  return dialog
}

async function previewPixels(page: Page, horizontal = false, vertical = false) {
  return importDialog(page)
    .locator("canvas")
    .evaluate(
      (source, axes) => {
        if (!(source instanceof HTMLCanvasElement))
          throw new Error("미리보기 캔버스가 없어요.")
        const sample = document.createElement("canvas")
        sample.width = sample.height = 64
        const ctx = sample.getContext("2d")!
        ctx.setTransform(
          axes.horizontal ? -1 : 1,
          0,
          0,
          axes.vertical ? -1 : 1,
          axes.horizontal ? 64 : 0,
          axes.vertical ? 64 : 0
        )
        ctx.drawImage(source, 0, 0, 64, 64)
        return [...ctx.getImageData(0, 0, 64, 64).data]
      },
      { horizontal, vertical }
    )
}

function meanDifference(first: number[], second: number[]) {
  return (
    first.reduce((sum, value, i) => sum + Math.abs(value - second[i]), 0) /
    first.length
  )
}

suite(
  "@narrow mirrors official housing plans in preview and saved geometry",
  async ({ page, request, projectIds }, info) => {
    const furnished = await prepare(
      page,
      info.project.name === "narrow",
      projectIds
    )
    const room = furnished.room!
    const response = await request.put(
      apiURL + "/projects/" + furnished.id + "/room",
      {
        data: {
          expectedRevision: furnished.revision,
          room: {
            ...room,
            openings: [
              {
                id: "existing-door",
                wallId: room.walls[0].id,
                type: "door",
                from: 0.3,
                to: 1.2,
                bottom: 0,
                top: 2.1,
              },
              {
                id: "existing-window",
                wallId: room.walls[1].id,
                type: "window",
                from: 0.3,
                to: 1.3,
                bottom: 0.9,
                top: 2.1,
              },
            ],
          },
        },
      }
    )
    expect(response.ok()).toBe(true)
    const initial = await read(request, furnished.id)
    expect(initial.room!.openings.map((item) => item.type)).toEqual([
      "door",
      "window",
    ])
    await page.reload()
    await page.getByRole("button", { name: "구조", exact: true }).click()
    await field(page, "이름", "내 미저장 거실")
    const dialog = await selectPlan(page)
    const flipX = dialog.getByRole("button", { name: "좌우 반전" })
    const flipY = dialog.getByRole("button", { name: "상하 반전" })
    const start = dialog.getByRole("button", { name: "이 배치로 시작" })
    await expect(
      dialog.getByRole("link", { name: "LH 평면도 원본" })
    ).toHaveAttribute(
      "href",
      "https://www.data.go.kr/data/15037046/fileData.do"
    )
    await expect(dialog).toContainText("전용 51.5837㎡")
    await info.attach("공개 도면 원본 미리보기", {
      body: await dialog.screenshot(),
      contentType: "image/png",
    })
    const originalPixels = await previewPixels(page)
    await flipX.focus()
    await flipX.press("Space")
    await expect(flipX).toHaveAttribute("aria-pressed", "true")
    expect(
      meanDifference(originalPixels, await previewPixels(page))
    ).toBeGreaterThan(5)
    expect(
      meanDifference(originalPixels, await previewPixels(page, true))
    ).toBeLessThan(2)
    await flipX.click()
    expect(await previewPixels(page)).toEqual(originalPixels)
    await flipY.click()
    expect(
      meanDifference(originalPixels, await previewPixels(page, false, true))
    ).toBeLessThan(2)
    await dialog.getByRole("button", { name: "닫기" }).click()
    await expect(
      page.getByRole("textbox", { name: "이름", exact: true })
    ).toHaveValue("내 미저장 거실")
    expectPersistedProject(await read(request, initial.id), initial)

    await selectPlan(page)
    await flipY.click()
    await page.reload()
    await expect(dialog).toHaveCount(0)
    expectPersistedProject(await read(request, initial.id), initial)

    async function apply() {
      await start.click()
      const saving = savedResponse(page, "/projects/" + initial.id + "/room")
      await page.getByRole("button", { name: "구조 저장", exact: true }).click()
      const saved = await projectResponse(await saving)
      expectPersistedProject(await read(request, initial.id), saved)
      return saved.room!
    }
    await page.getByRole("button", { name: "구조", exact: true }).click()
    await selectPlan(page)
    const original = await apply()
    expect(original.rooms.length).toBeGreaterThan(1)
    await page.getByRole("button", { name: "구조", exact: true }).click()
    await selectPlan(page)
    await flipX.click()
    await flipY.click()
    expect(
      meanDifference(originalPixels, await previewPixels(page, true, true))
    ).toBeLessThan(2)
    await info.attach("공개 도면 양축 반전 미리보기", {
      body: await dialog.screenshot(),
      contentType: "image/png",
    })
    const mirrored = await apply()
    expect(mirrored.bounds).toEqual(original.bounds)
    const { width, depth } = original.bounds
    const reflected = (point: [number, number]) => [
      Number((width - point[0]).toFixed(2)),
      Number((depth - point[1]).toFixed(2)),
    ]
    for (const [i, room] of original.rooms.entries()) {
      expect(mirrored.rooms[i].name).toBe(room.name)
      expect(mirrored.rooms[i].polygon.map((p) => p.join(",")).sort()).toEqual(
        room.polygon.map((p) => reflected(p).join(",")).sort()
      )
    }
    const segments = (walls: typeof original.walls, flip: boolean) =>
      walls
        .map((wall) =>
          [wall.a, wall.b]
            .map((p) => (flip ? reflected(p) : p).join(","))
            .sort()
            .join("|")
        )
        .sort()
    expect(segments(mirrored.walls, false)).toEqual(
      segments(original.walls, true)
    )
    await page.reload()
    expect((await read(request, initial.id)).room).toEqual(mirrored)
  }
)

suite(
  "finds and applies verified capital-area plans while preserving the original until save @narrow",
  async ({ page, request, projectIds }, info) => {
    const initial = await prepare(
      page,
      info.project.name === "narrow",
      projectIds
    )
    const plans = [
      ["오부자로99", "고양지축 A-1블록 신혼희망타운 46A형", "small", "46.98"],
      [
        "고양 지축 55a",
        "고양지축 A-1블록 신혼희망타운 55A형",
        "medium",
        "55.76",
      ],
      [
        "인천시서구 봉오재1로49",
        "인천가정 루원시티루에블리 49A형 (4층 이상)",
        "small",
        "49.99",
      ],
    ]
    for (const [query, name, area, meters] of plans) {
      const dialog = await selectPlan(page, query, name, area)
      await expect(dialog).toContainText(`전용 ${meters}㎡`)
      await expect(dialog).toContainText(/원본과 대조한 공간 (7|9|11)곳/)
      await dialog.getByRole("button", { name: "닫기" }).click()
      await expect(
        page.getByRole("textbox", { name: "이름", exact: true })
      ).toHaveValue("내 미저장 거실")
    }
    const galmae = await selectPlan(
      page,
      "구리 갈매 6단지",
      "구리갈매 6단지 74A형",
      "large"
    )
    await expect(galmae).toContainText("전용 74.95㎡")
    await galmae.getByRole("button", { name: "이 배치로 시작" }).click()
    expectPersistedProject(await read(request, initial.id), initial)
    const saved = savedResponse(page, "/projects/" + initial.id + "/room")
    await page.getByRole("button", { name: "구조 저장", exact: true }).click()
    const project = await projectResponse(await saved)
    expect(project.room!.rooms.map((room) => room.name)).toEqual(
      expect.arrayContaining([
        "침실 1",
        "침실 2",
        "침실 3",
        "부부욕실",
        "공용욕실",
        "주방/식당",
      ])
    )
    expect(
      project.room!.openings.filter((opening) => opening.type === "door")
    ).toHaveLength(7)
    expect(
      project.room!.openings.filter((opening) => opening.type === "window")
    ).toHaveLength(4)
    expect(
      project
        .room!.rooms.filter((r) => r.floorFinish === "stone")
        .map((r) => r.name)
        .sort()
    ).toEqual(["공용욕실", "부부욕실", "현관"])
    await page.reload()
    expect((await read(request, initial.id)).room).toEqual(project.room)
  }
)

suite(
  "@narrow opens the chosen public plan as a separate unfurnished home",
  async ({ page, request, projectIds }, info) => {
    const furnished = await prepare(
      page,
      info.project.name === "narrow",
      projectIds
    )
    const height = furnished.room!.wallHeight
    const floors = await request.put(
      apiURL + `/projects/${furnished.id}/floors`,
      {
        data: {
          expectedRevision: furnished.revision,
          room: furnished.room,
          furniture: furnished.furniture,
          floors: [
            { id: "floor-1", name: "1층", elevation: 0, height },
            {
              id: "floor-2",
              name: "2층",
              elevation: height,
              height,
              room: furnished.room,
              furniture: [],
            },
          ],
        },
      }
    )
    expect(floors.ok()).toBe(true)
    const source = await read(request, furnished.id)
    await page.reload()
    await page.getByRole("button", { name: "구조", exact: true }).click()
    await field(page, "이름", "보존할 구조 초안")
    const name = "구리갈매 6단지 74A형"
    const open = async () => {
      const dialog = await selectPlan(page, "갈매", name)
      await dialog
        .getByRole("combobox", { name: "도면 적용 위치" })
        .selectOption("new")
      return dialog
    }

    let dialog = await open()
    await dialog.getByRole("button", { name: "닫기" }).click()
    await expect(
      page.getByRole("textbox", { name: "이름", exact: true })
    ).toHaveValue("보존할 구조 초안")
    expectPersistedProject(await read(request, source.id), source)
    dialog = await open()
    page.on("dialog", (confirmation) => confirmation.accept())
    const save = dialog.getByRole("button", { name: "새 프로젝트로 저장" })
    const url = apiURL + "/projects"
    await page.route(url, (route) => route.fulfill({ status: 503, body: "" }), {
      times: 1,
    })
    await save.click()
    await expect(dialog.getByRole("alert")).toBeVisible()
    expectPersistedProject(await read(request, source.id), source)
    const response = savedResponse(page, "/projects", "POST")
    await save.click()
    const created = await response
    expect(created.ok()).toBe(true)
    const project = await created.json()
    projectIds.push(project.id)
    expect(project.id).not.toBe(source.id)
    expect(project.name).toBe(name)
    expect(project.furniture).toEqual([])
    expect(project.room.rooms).toHaveLength(11)
    expect(project.room.openings).toHaveLength(11)
    expect(project.room.openings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "door" }),
        expect.objectContaining({ type: "window" }),
      ])
    )
    expectPersistedProject(await read(request, project.id), project)
    await page.reload()
    await expect(
      page.getByRole("button", { name: name + " 프로젝트 메뉴" })
    ).toBeVisible()
    expectPersistedProject(await read(request, source.id), source)
  }
)

for (const [name, roomCount, tiles, doors, windows] of [
  ["고양지축 A-1블록 신혼희망타운 46A형", 9, ["욕실", "현관"], 4, 2],
  [
    "고양지축 A-1블록 신혼희망타운 55A형",
    11,
    ["공용욕실", "부부욕실", "현관"],
    6,
    5,
  ],
  ["인천가정 루원시티루에블리 49A형 (4층 이상)", 7, ["공용욕실", "현관"], 4, 3],
  [
    "부산기장 웨이브리즈 55A형",
    13,
    ["공용욕실", "다용도실", "부부욕실", "현관"],
    9,
    7,
  ],
  [
    "부산기장 웨이브리즈 59A형",
    13,
    ["공용욕실", "다용도실", "부부욕실", "현관"],
    9,
    7,
  ],
  ["부산만덕5 e편한세상 금정산 39형", 5, ["욕실", "현관"], 3, 2],
  ["부산만덕5 e편한세상 금정산 51형", 6, ["욕실", "현관"], 4, 3],
] as const) {
  suite(
    `@narrow saves the ${name} interior and reopens it in 3D`,
    async ({ page, request, projectIds }, info) => {
      const initial = await prepare(
        page,
        info.project.name === "narrow",
        projectIds
      )
      const dialog = await selectPlan(page, name.split(" ")[0], name)
      await expect(dialog).toContainText(`원본과 대조한 공간 ${roomCount}곳`)
      if (info.project.name === "narrow")
        await dialog.getByRole("button", { name: "좌우 반전" }).click()
      await dialog.getByRole("button", { name: "이 배치로 시작" }).click()
      expectPersistedProject(await read(request, initial.id), initial)
      const saved = savedResponse(page, "/projects/" + initial.id + "/room")
      await page.getByRole("button", { name: "구조 저장", exact: true }).click()
      const project = await projectResponse(await saved)
      expect(
        project
          .room!.rooms.filter((r) => r.floorFinish === "stone")
          .map((r) => r.name)
          .sort()
      ).toEqual(tiles)
      expect(project.room!.rooms).toHaveLength(roomCount)
      expect(project.room!.rooms.some((r) => r.name === "알파룸")).toBe(
        name === "고양지축 A-1블록 신혼희망타운 55A형"
      )
      expect(
        project.room!.openings.filter((o) => o.type === "door")
      ).toHaveLength(doors)
      expect(
        project.room!.openings.filter((o) => o.type === "window")
      ).toHaveLength(windows)
      await page.reload()
      await expect(
        page.getByRole("radio", { name: "3D", exact: true })
      ).toBeChecked()
      expectPersistedProject(await read(request, initial.id), project)
    }
  )
}
