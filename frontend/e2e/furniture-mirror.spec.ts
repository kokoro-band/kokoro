import { expect } from "@playwright/test"
import {
  addFurniture,
  createRoom,
  openFurniture,
  projectResponse,
  reloadProject,
  savedResponse,
  suite,
} from "./helpers"

suite(
  "@narrow mirrors a rotated sink and reopens its saved orientation",
  async ({ page, projectIds }, info) => {
    const mobile = info.project.name === "narrow"
    const project = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, mobile)
    const placed = await projectResponse(
      await addFurniture(page, project.id, "컴팩트 일자 싱크대")
    )
    const path = `/projects/${project.id}/layout`
    const next = () => savedResponse(page, path)
    const rotation = next()
    await page.getByRole("slider", { name: "가구 방향" }).press("ArrowRight")
    const rotated = (await projectResponse(await rotation)).furniture[0]
    expect(rotated.rotation).toBe(placed.furniture[0].rotation + 15)
    const tools = page.getByRole("group", {
      name: mobile ? "가구 반전" : "선택 가구 도구",
    })
    const horizontal = tools.getByRole("button", {
      name: "좌우 반전",
      exact: true,
    })
    const depth = tools.getByRole("button", { name: "앞뒤 반전", exact: true })
    const first = next()
    if (mobile) await horizontal.click()
    else await horizontal.press("Space")
    expect((await projectResponse(await first)).furniture).toEqual([
      { ...rotated, flipX: true },
    ])
    const second = next()
    await depth.click()
    const saved = await projectResponse(await second)
    expect(saved.furniture).toEqual([{ ...rotated, flipX: true, flipZ: true }])
    await reloadProject(page, saved)
  }
)
