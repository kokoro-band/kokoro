import process from "node:process"
import { expect, test } from "@playwright/test"
import type { Shot } from "../src/features/studio/render-shots/types"

interface Gallery {
  storeShot(shot: Shot, image: Blob, signal: AbortSignal): Promise<void>
  loadGallery(
    projectId: string
  ): Promise<{ shots: Shot[]; covers: Set<string> }>
  loadPortfolioShots(
    current: string,
    ids: string[]
  ): Promise<{ shot: Shot; image: Blob }[]>
  loadImage(id: string, projectId: string): Promise<Blob>
  chooseCover(id: string, projectId: string): Promise<void>
  deleteShot(id: string, projectId: string): Promise<void>
}

test("the current server session controls stored thumbnails, originals, cover changes and deletions", async ({
  page,
}) => {
  test.skip(!process.env.KOKORO_E2E_API, "Requires the server-mode Vite app.")
  let projects = ["first", "second"]
  let unavailable = false
  await page.route("**/api/projects", (route) =>
    route.fulfill({
      status: unavailable ? 503 : 200,
      json: projects.map((id) => ({ id })),
    })
  )
  await page.route("**/api/projects/*", (route) => {
    const id = new URL(route.request().url()).pathname.split("/").pop()!
    return route.fulfill(
      projects.includes(id)
        ? { json: { id, revision: 0 } }
        : { status: 404, json: {} }
    )
  })
  // Use a separate empty browser page on the studio origin to exercise its real IndexedDB.
  await page.route("**/gallery-storage-test", (route) =>
    route.fulfill({ contentType: "text/html", body: "<main></main>" })
  )
  await page.goto("/gallery-storage-test")
  const modulePath = "/src/features/studio/render-shots/gallery-storage.ts"
  await page.evaluate(async (path) => {
    const gallery: Gallery = await import(path)
    const canvas = document.createElement("canvas")
    const image = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!))
    )
    for (const [createdAt, projectId] of ["first", "second"].entries()) {
      await gallery.storeShot(
        {
          id: "shot-" + projectId,
          projectId,
          projectName: projectId,
          name: "촬영",
          createdAt,
          width: 1,
          height: 1,
          panorama: false,
          thumbnail: image,
        },
        image,
        new AbortController().signal
      )
    }
  }, modulePath)
  const read = () =>
    page.evaluate(async (path) => {
      const gallery: Gallery = await import(path)
      const { shots, covers } = await gallery.loadGallery("second")
      return {
        projects: shots.map((shot) => shot.projectId),
        covers: [...covers].sort(),
      }
    }, modulePath)
  expect((await read()).projects).toEqual(["second", "first"])
  const portfolio = await page.evaluate(async (path) => {
    const gallery: Gallery = await import(path)
    const [selected, foreign] = await Promise.allSettled([
      gallery.loadPortfolioShots("second", ["shot-second"]),
      gallery.loadPortfolioShots("second", ["shot-first"]),
    ])
    return [
      selected.status === "fulfilled" &&
        selected.value.map((entry) => entry.shot.id),
      foreign.status,
    ]
  }, modulePath)
  expect(portfolio).toEqual([["shot-second"], "rejected"])
  projects = ["second"]
  expect(await read()).toEqual({
    projects: ["second"],
    covers: ["shot-second"],
  })
  const denied = await page.evaluate(async (path) => {
    const gallery: Gallery = await import(path)
    return (
      await Promise.allSettled([
        gallery.loadPortfolioShots("first", ["shot-first"]),
        gallery.loadImage("shot-first", "second"),
        gallery.chooseCover("shot-first", "second"),
        gallery.deleteShot("shot-first", "second"),
      ])
    ).map((result) => result.status)
  }, modulePath)
  expect(denied).toEqual(["rejected", "rejected", "rejected", "rejected"])
  unavailable = true
  expect((await read()).projects).toEqual(["second"])
  projects = []
  expect(await read()).toEqual({ projects: [], covers: [] })
})
