import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import { buildRoomModel } from "../src/features/studio/room-builder"
import type { Project } from "../src/features/studio/types"
import {
  addFurniture,
  createRoom,
  openFurniture,
  projectResponse,
  reloadProject,
  savedResponse,
  suite,
} from "./helpers"

suite.use({ hasTouch: true })

suite(
  "the living room keeps its chair while a copy is placed in the kitchen @narrow",
  async ({ page, request, projectIds }, info) => {
    const mobile = info.project.name === "narrow"
    const empty = await createRoom(page, (id) => projectIds.push(id))
    const rooms = buildRoomModel({
      rooms: [
        { id: "living", name: "거실", x: 0, z: 0, width: 3, depth: 4 },
        { id: "kitchen", name: "주방", x: 3, z: 0, width: 3, depth: 4 },
      ],
      wallHeight: 2.4,
    })
    const setup = await request.put(
      apiURL + "/projects/" + empty.id + "/room",
      { data: { room: rooms, expectedRevision: empty.revision } }
    )
    expect(setup.ok()).toBe(true)
    await reloadProject(page, (await setup.json()) as Project)
    await openFurniture(page, mobile)
    const single = await projectResponse(
      await addFurniture(page, empty.id, "셸 체어")
    )
    const original = single.furniture[0]
    const trigger = page.getByRole("button", {
      name: "다른 방에 복사",
      exact: true,
    })
    const target = page.getByRole("menuitem", { name: "주방", exact: true })
    if (mobile) await trigger.tap()
    else {
      await trigger.focus()
      await trigger.press("ArrowDown")
    }
    await expect(target).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(target).toBeHidden()
    await expect(trigger).toBeFocused()
    const read = await request.get(apiURL + "/projects/" + empty.id)
    expect(await read.json()).toMatchObject({
      revision: single.revision,
      furniture: [original],
    })
    const path = "/projects/" + empty.id + "/layout"
    if (mobile) await trigger.tap()
    else await trigger.press("ArrowDown")
    const saving = savedResponse(page, path)
    if (mobile) await target.tap()
    else {
      await expect(target).toBeFocused()
      await target.press("Enter")
    }
    const copied = await projectResponse(await saving)
    await expect(trigger).toBeFocused({ timeout: 2000 })
    expect(copied.revision).toBe(single.revision! + 1)
    expect(copied.furniture).toHaveLength(2)
    expect(copied.furniture[0]).toEqual(original)
    const copy = copied.furniture[1]
    expect(copy.id).not.toBe(original.id)
    expect(copy.x).toBeGreaterThan(3)
    expect({ ...copy, id: original.id, x: original.x, z: original.z }).toEqual(
      original
    )
    await expect(
      page.getByRole("region", { name: "가구가 있는 방" })
    ).toContainText("주방")
    if (mobile)
      await page
        .locator(".mobile-sheet")
        .getByRole("button", { name: "닫기", exact: true })
        .tap()
    const undo = savedResponse(page, path)
    await page.getByRole("button", { name: "실행 취소", exact: true }).click()
    expect((await projectResponse(await undo)).furniture).toEqual([original])
    const redo = savedResponse(page, path)
    await page.getByRole("button", { name: "다시 실행", exact: true }).click()
    const restored = await projectResponse(await redo)
    expect(restored.furniture).toEqual(copied.furniture)
    await reloadProject(page, restored)
  }
)
