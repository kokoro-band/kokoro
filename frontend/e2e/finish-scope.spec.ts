import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import {
  createRoom,
  projectResponse,
  reloadProject,
  savedResponse,
  suite,
} from "./helpers"

suite(
  "changes one finish across storeys in a single save and restores prices and furniture @narrow",
  async ({ page, request, projectIds }, info) => {
    const source = await createRoom(page, (id) => projectIds.push(id))
    const endpoint = "/projects/" + source.id + "/floors"
    const model = source.room!
    const chair = {
      id: "scope-chair",
      catalogId: "chair-shell",
      name: "셸 체어",
      category: "의자",
      color: "#4A665A",
      x: 1.2,
      z: 1.4,
      rotation: 0.4,
      locked: true,
    }
    const upper = {
      ...model,
      rooms: model.rooms.map((room) => ({
        ...room,
        finish: { floor: "walnut-plank" },
      })),
    }
    const seed = await request.put(apiURL + endpoint, {
      data: {
        expectedRevision: source.revision,
        room: model,
        furniture: [],
        floors: [
          { id: "ground", name: "1층", height: model.wallHeight, elevation: 0 },
          {
            id: "upper",
            name: "2층",
            height: model.wallHeight,
            elevation: model.wallHeight,
            room: upper,
            furniture: [chair],
          },
        ],
      },
    })
    expect(seed.status(), await seed.text()).toBe(200)
    const before = await seed.json()
    await reloadProject(page, before)
    const narrow = info.project.name === "narrow"
    const open = async () => {
      if (narrow)
        await page
          .getByRole("button", { name: /^(방과 가구|가구 놓기)$/ })
          .click()
    }
    await open()
    await page
      .getByRole("button", { name: "거실 비어 있어요", exact: true })
      .click()
    await open()
    await page.getByRole("tab", { name: "마감재" }).click()
    const scope = page.getByRole("combobox", { name: "마감 적용 범위" })
    await expect(scope).toHaveValue("room")
    await scope.selectOption("floor")
    await scope.selectOption("house")
    await scope.press("Escape")
    if (narrow) {
      await open()
      await page.getByRole("tab", { name: "마감재" }).click()
      await scope.selectOption("house")
    }
    const read = async () =>
      (await request.get(apiURL + "/projects/" + source.id)).json()
    expect((await read()).revision).toBe(before.revision)
    const sage = page.getByRole("button", {
      name: "세이지 페인트",
      exact: true,
    })
    await page.route(
      "**" + endpoint,
      (route) => route.fulfill({ status: 503, body: "temporary" }),
      { times: 1 }
    )
    const failing = savedResponse(page, endpoint)
    await sage.click()
    expect((await failing).status()).toBe(503)
    await expect(sage).toHaveAttribute("aria-pressed", "false")
    const rejected = await read()
    expect(rejected.revision).toBe(before.revision)
    expect(rejected.room).toEqual(before.room)
    expect(rejected.floors).toEqual(before.floors)
    const save = async (action: () => Promise<void>) => {
      const response = savedResponse(page, endpoint)
      await action()
      return projectResponse(await response)
    }
    const applied = await save(() => sage.click())
    expect(applied.revision).toBe(before.revision + 1)
    expect(applied.room!.rooms[0].wallFinish).toBe("sage")
    expect(applied.floors![1].room!.rooms[0]).toMatchObject({
      wallFinish: "sage",
      finish: { floor: "walnut-plank" },
    })
    expect(applied.floors![1].furniture).toEqual(before.floors[1].furniture)
    if (narrow)
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "닫기", exact: true })
        .click()
    const undo = page.getByRole("button", { name: "실행 취소", exact: true })
    const redo = page.getByRole("button", { name: "다시 실행", exact: true })
    const undone = await save(() => undo.click())
    expect(undone.room).toEqual(before.room)
    expect(undone.floors).toEqual(before.floors)
    const redone = await save(() => redo.click())
    expect(redone.room).toEqual(applied.room)
    expect(redone.floors).toEqual(applied.floors)
    await save(() => undo.click())
    await open()
    await page.getByRole("tab", { name: "마감재" }).click()
    await scope.selectOption("house")
    const walnut = page.getByRole("button", {
      name: "강마루 월넛 ㎡당 ₩92,000",
    })
    const priced = await save(() => walnut.click())
    expect(priced.room!.rooms[0]).toMatchObject({
      finish: { floor: "walnut-plank" },
      wallFinish: "linen",
    })
    expect(priced.floors).toEqual(before.floors)
    await reloadProject(page, priced)
    const reopened = await read()
    expect(reopened.floors).toEqual(priced.floors)
    await page.getByRole("button", { name: "내역", exact: true }).click()
    const polygon = model.rooms[0].polygon
    const doubleArea = polygon.reduce((sum, [x, z], i) => {
      const next = polygon[(i + 1) % polygon.length]
      return sum + x * next[1] - next[0] * z
    }, 0)
    const upperCost = (Math.round(Math.abs(doubleArea) * 50) / 100) * 92000
    const house = page.getByRole("region", { name: "집 전체 마감재 견적" })
    await expect(
      house.getByText("2층", { exact: true }).locator("..")
    ).toContainText("₩" + upperCost.toLocaleString("ko-KR"))
  }
)
