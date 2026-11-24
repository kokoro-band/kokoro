import { randomUUID } from "node:crypto"
import { expect, test, type Page, type Response } from "@playwright/test"
import type { Project } from "../src/features/studio/types"
import { apiURL } from "../playwright.config"

export function savedResponse(page: Page, path: string, method = "PUT") {
  return page.waitForResponse(
    (response) =>
      response.url().endsWith(path) && response.request().method() === method
  )
}
export async function projectResponse(response: Response) {
  expect(response.status()).toBe(200)
  return (await response.json()) as Project
}
// Java's write response can contain nanoseconds, while PostgreSQL rounds to
// microseconds. Compare every persisted field exactly and allow only the
// resulting millisecond boundary difference in JavaScript's timestamp parser.
export function expectPersistedProject(actual: Project, expected: Project) {
  const { updatedAt, ...contents } = actual
  const { updatedAt: expectedUpdatedAt, ...expectedContents } = expected
  expect(contents).toEqual(expectedContents)
  expect(
    Math.abs(Date.parse(updatedAt) - Date.parse(expectedUpdatedAt))
  ).toBeLessThanOrEqual(1)
}
export async function createProject(page: Page, name: string) {
  const response = await page.request.post(`${apiURL}/projects`, {
    data: {
      name,
      roomType: "주택",
      dimensions: { width: 8, depth: 6, height: 2.4 },
    },
  })
  expect(response.status()).toBe(201)
  return (await response.json()) as Project
}
export function projectPath(projectId: string) {
  return `/#/project/${projectId}`
}
export async function createRoom(page: Page, remember: (id: string) => void) {
  const project = await createProject(page, `E2E ${randomUUID()}`)
  remember(project.id)
  await page.goto(projectPath(project.id))
  await page
    .getByRole("button", { name: "빈 집에서 그리기", exact: true })
    .click()
  const saved = savedResponse(page, `/projects/${project.id}/room`)
  await page
    .getByRole("button", { name: "이 구조로 시작", exact: true })
    .click()
  const room = await projectResponse(await saved)
  await expect(page.getByRole("banner")).toContainText("저장됨")
  return room
}
export async function openFurniture(page: Page, narrow: boolean) {
  if (narrow)
    await page.getByRole("button", { name: "방과 가구", exact: true }).click()
  await page
    .getByRole("button", { name: "거실 비어 있어요", exact: true })
    .click()
  if (narrow)
    await page.getByRole("button", { name: "가구 놓기", exact: true }).click()
}
export async function addFurniture(
  page: Page,
  projectId: string,
  name: string
) {
  const response = savedResponse(page, `/projects/${projectId}/layout`)
  await page
    .getByRole("button", { name: `${name} 거실에 놓기`, exact: true })
    .click()
  const saved = await response
  const selectionTools = page.getByRole("button", {
    name: "선택한 가구",
    exact: true,
  })
  if (saved.ok() && (await page.locator(".arrange-mobile").count()))
    await selectionTools.click()
  return saved
}
export async function reloadProject(page: Page, saved: Project) {
  const read = savedResponse(page, `/projects/${saved.id}`, "GET")
  await page.reload()
  const restored = await projectResponse(await read)
  expect(restored.id).toBe(saved.id)
  expect(restored.revision).toBe(saved.revision)
  expect(restored.furniture).toEqual(saved.furniture)
  expect(restored.room).toEqual(saved.room)
  await expect(
    page.getByRole("button", {
      name: `${saved.name} 프로젝트 메뉴`,
      exact: true,
    })
  ).toBeVisible()
}
export async function summary(page: Page, saved: Project, names: string[]) {
  await reloadProject(page, saved)
  await page.getByRole("button", { name: "내역", exact: true }).click()
  await expect(
    page.getByRole("heading", { name: "견적서", exact: true })
  ).toBeVisible()
  for (const name of names)
    await expect(page.getByRole("main")).toContainText(name)
  await expect(page.getByRole("banner")).toContainText("저장됨")
}

// Each test has a fresh browser context and explicitly owns only its created project.
export const suite = test.extend<{ projectIds: string[] }>({
  projectIds: async ({ request }, runTest) => {
    const ids: string[] = []
    try {
      await runTest(ids)
    } finally {
      for (const id of ids) {
        const response = await request.delete(`${apiURL}/projects/${id}`)
        expect([204, 404]).toContain(response.status())
      }
    }
  },
})
