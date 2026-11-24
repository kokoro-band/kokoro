// @vitest-environment happy-dom
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test"

import { buildRoomModel } from "@/features/studio/room-builder"

import {
  createFolder,
  createWorkspaceProject,
  listWorkspace,
  renameProject,
  trashProject,
} from "../workspace-store"
import { projectSortLabels, type ProjectSort } from "../types"
import { ProjectsPage, type ProjectsRoute } from "./ProjectsPage"
import { flush, mount, storage, stubStorage } from "./projects-test-harness"

vi.hoisted(() => vi.stubEnv("VITE_API_MODE", "local"))
afterAll(() => vi.unstubAllEnvs())

const cleanups: (() => void)[] = []
beforeEach(() => {
  stubStorage()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(2026, 10, 1, 10))
  window.location.hash = ""
})
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  document.body.innerHTML = ""
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const all: ProjectsRoute = { name: "projects", scope: "all", folderId: null }
const bookmarks: ProjectsRoute = {
  name: "projects",
  scope: "bookmarks",
  folderId: null,
}
const trash: ProjectsRoute = {
  name: "projects",
  scope: "trash",
  folderId: null,
}

const room = buildRoomModel({
  rooms: [{ id: "living", name: "거실", x: 0, z: 0, width: 5, depth: 4 }],
  wallHeight: 2.4,
})

async function seedThree() {
  vi.setSystemTime(new Date(2026, 10, 1, 10))
  const a = await createWorkspaceProject({
    name: "가나 집",
    room,
    origin: { kind: "blank" },
  })
  vi.setSystemTime(new Date(2026, 10, 2, 10))
  const b = await createWorkspaceProject({
    name: "다라 집",
    origin: { kind: "blank" },
  })
  vi.setSystemTime(new Date(2026, 10, 3, 10))
  const c = await createWorkspaceProject({
    name: "마바 집",
    origin: { kind: "blank" },
  })
  vi.setSystemTime(new Date(2026, 10, 4, 10))
  await renameProject(a.id, "가나 집")
  vi.setSystemTime(new Date(2026, 10, 5, 10))
  return { a, b, c }
}

async function setup(route: ProjectsRoute) {
  const ui = mount(<ProjectsPage route={route} />)
  cleanups.push(ui.unmount)
  await flush()
  return {
    ...ui,
    show: (next: ProjectsRoute) => ui.rerender(<ProjectsPage route={next} />),
  }
}

async function chooseSort(
  ui: Awaited<ReturnType<typeof setup>>,
  sort: ProjectSort
) {
  await ui.click("정렬")
  await ui.click(projectSortLabels[sort])
}

describe("ProjectsPage", () => {
  it("filters by name ignoring case, counts results, and clears an empty search", async () => {
    await seedThree()
    await createWorkspaceProject({
      name: "Studio Loft",
      origin: { kind: "blank" },
    })
    const ui = await setup(all)
    expect(ui.text()).toContain("전체 프로젝트")
    expect(ui.text()).toContain("프로젝트 4개")

    await ui.type("프로젝트 검색", "loft")
    expect(ui.cardNames()).toEqual(["Studio Loft"])
    expect(ui.text()).toContain("프로젝트 1개")

    await ui.type("프로젝트 검색", "없는 이름")
    expect(ui.cardNames()).toEqual([])
    expect(ui.text()).toContain("‘없는 이름’에 맞는 프로젝트가 없어요")
    await ui.click("필터 지우기")
    expect(ui.cardNames()).toHaveLength(4)
  })

  it("orders projects by each of the six sorts, newest edit first by default", async () => {
    await seedThree()
    const ui = await setup(all)
    expect(ui.find("정렬")?.textContent).toContain("수정 최신순")
    expect(ui.cardNames()).toEqual(["가나 집", "마바 집", "다라 집"])
    const expected: Record<ProjectSort, string[]> = {
      "updated-desc": ["가나 집", "마바 집", "다라 집"],
      "updated-asc": ["다라 집", "마바 집", "가나 집"],
      "created-desc": ["마바 집", "다라 집", "가나 집"],
      "created-asc": ["가나 집", "다라 집", "마바 집"],
      "name-asc": ["가나 집", "다라 집", "마바 집"],
      "name-desc": ["마바 집", "다라 집", "가나 집"],
    }
    for (const sort of Object.keys(expected) as ProjectSort[]) {
      await chooseSort(ui, sort)
      expect(ui.cardNames(), sort).toEqual(expected[sort])
    }
  })

  it("remembers the list view on this device", async () => {
    await seedThree()
    const ui = await setup(all)
    expect(ui.container.querySelector('[data-view="grid"]')).not.toBeNull()
    await ui.click("목록")
    expect(storage.get("kokoro-projects-view")).toBe("list")
    expect(ui.container.querySelector('[data-view="list"]')).not.toBeNull()
    ui.unmount()
    cleanups.pop()

    const again = await setup(all)
    expect(again.container.querySelector('[data-view="list"]')).not.toBeNull()
    expect(again.find("목록")?.getAttribute("aria-checked")).toBe("true")
  })

  it("still renders when stored view access throws", async () => {
    await seedThree()
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => {
        if (key === "kokoro-projects-view") throw new Error("blocked")
        return storage.get(key) ?? null
      },
      setItem: (key: string, value: string) => {
        if (key === "kokoro-projects-view") throw new Error("blocked")
        storage.set(key, value)
      },
      removeItem: (key: string) => storage.delete(key),
    })
    const ui = await setup(all)
    await ui.click("목록")
    expect(ui.container.querySelector('[data-view="list"]')).not.toBeNull()
  })

  it("bookmarks a project and shows only bookmarks in that scope", async () => {
    await seedThree()
    const ui = await setup(all)
    const card = ui.card("다라 집")!
    const star = ui.find("즐겨찾기에 추가", card)!
    expect(star.getAttribute("aria-pressed")).toBe("false")
    await ui.click("즐겨찾기에 추가", card)
    expect(
      ui
        .find("즐겨찾기에서 빼기", ui.card("다라 집")!)
        ?.getAttribute("aria-pressed")
    ).toBe("true")

    await ui.show(bookmarks)
    expect(ui.text()).toContain("즐겨찾기")
    expect(ui.cardNames()).toEqual(["다라 집"])
  })

  it("explains an empty bookmarks scope", async () => {
    await seedThree()
    const ui = await setup(bookmarks)
    expect(ui.text()).toContain("즐겨찾기한 프로젝트가 없어요")
  })

  it("renames a project from its menu with inline validation", async () => {
    await seedThree()
    const ui = await setup(all)
    await ui.click("마바 집 메뉴")
    await ui.click("이름 바꾸기")
    await ui.type("프로젝트 이름", "  ")
    expect(ui.dialog()?.textContent).toContain("프로젝트 이름을 입력해 주세요.")
    expect(ui.find("바꾸기", ui.dialog()!)?.hasAttribute("disabled")).toBe(true)
    await ui.type("프로젝트 이름", "새 이름 집")
    await ui.click("바꾸기", ui.dialog()!)
    expect(ui.cardNames()).toContain("새 이름 집")
    expect(ui.cardNames()).not.toContain("마바 집")
  })

  it("duplicates a project as a 사본", async () => {
    await seedThree()
    const ui = await setup(all)
    await ui.click("가나 집 메뉴")
    await ui.click("복제")
    expect(ui.cardNames()).toContain("가나 집 사본")
    expect(ui.card("가나 집 사본")?.textContent).toContain("사본")
  })

  it("creates a folder, moves a project into it, and lists it in the folder scope", async () => {
    await seedThree()
    const ui = await setup(all)
    await ui.click("새 폴더")
    await ui.type("폴더 이름", "거실 모음")
    await ui.click("만들기", ui.dialog()!)

    await ui.click("다라 집 메뉴")
    await ui.click("폴더로 이동")
    await ui.click("거실 모음", ui.dialog()!)
    await ui.click("옮기기", ui.dialog()!)

    const { folders } = await listWorkspace()
    const folder = folders.find((item) => item.name === "거실 모음")!
    const link = ui.container.querySelector<HTMLAnchorElement>(
      `a[href="#/projects/folders/${folder.id}"]`
    )
    expect(link?.textContent).toContain("거실 모음")
    expect(link?.textContent).toContain("1")

    await ui.show({ name: "projects", scope: "folder", folderId: folder.id })
    expect(ui.container.querySelector("h1")?.textContent).toBe("거실 모음")
    expect(ui.cardNames()).toEqual(["다라 집"])
  })

  it("renames and deletes a folder from the folder scope, keeping its projects", async () => {
    const { b } = await seedThree()
    const folder = await createFolder("서재")
    const { moveProjectToFolder } = await import("../workspace-store")
    await moveProjectToFolder(b.id, folder.id)
    const ui = await setup({
      name: "projects",
      scope: "folder",
      folderId: folder.id,
    })
    await ui.click("폴더 이름 바꾸기")
    await ui.type("폴더 이름", "")
    expect(ui.dialog()?.textContent).toContain("폴더 이름을 입력해 주세요.")
    await ui.type("폴더 이름", "작업실")
    await ui.click("바꾸기", ui.dialog()!)
    expect(ui.container.querySelector("h1")?.textContent).toBe("작업실")

    await ui.click("폴더 삭제")
    expect(ui.dialog()?.textContent).toContain("프로젝트는 지우지 않아요")
    await ui.click("삭제", ui.dialog()!)
    expect(window.location.hash).toBe("#/projects")
    expect(
      (await listWorkspace()).projects.find((p) => p.id === b.id)?.meta.folderId
    ).toBeNull()
  })

  it("moves a project to trash and restores it from the snackbar", async () => {
    await seedThree()
    const ui = await setup(all)
    await ui.click("다라 집 메뉴")
    await ui.click("휴지통으로 이동")
    expect(ui.cardNames()).not.toContain("다라 집")
    expect(ui.text()).toContain("휴지통으로 옮겼어요")
    await ui.click("되돌리기")
    expect(ui.cardNames()).toContain("다라 집")
  })

  it("selects every trashed project and restores them", async () => {
    const { a, b } = await seedThree()
    await trashProject(a.id)
    await trashProject(b.id)
    const ui = await setup(trash)
    expect(ui.text()).toContain(
      "휴지통의 프로젝트는 직접 지우기 전까지 이 기기에 남아 있어요."
    )
    expect(ui.card("가나 집")?.textContent).toContain("휴지통으로 옮긴 날")
    expect(ui.card("가나 집")?.querySelector("a[href]")).toBeNull()
    await ui.click("전체 선택")
    expect(ui.text()).toContain("선택 2개")
    await ui.click("복구하기")
    expect(ui.cardNames()).toEqual([])
    expect(ui.text()).toContain("휴지통이 비어 있어요")
    expect(
      (await listWorkspace()).projects.every((p) => p.meta.trashedAt === null)
    ).toBe(true)
  })

  it("asks before deleting trashed projects forever", async () => {
    const { a, b } = await seedThree()
    await trashProject(a.id)
    await trashProject(b.id)
    const ui = await setup(trash)
    await ui.click("전체 선택")
    await ui.click("영구 삭제")
    expect(ui.dialog()?.textContent).toContain("프로젝트 2개")
    await ui.click("취소", ui.dialog()!)
    expect(ui.cardNames()).toHaveLength(2)

    await ui.click("영구 삭제")
    await ui.click("영구 삭제", ui.dialog()!)
    expect(ui.text()).toContain("휴지통이 비어 있어요")
    expect((await listWorkspace()).projects.map((p) => p.name)).toEqual([
      "마바 집",
    ])
  })

  it("empties the trash after confirmation", async () => {
    const { a } = await seedThree()
    await trashProject(a.id)
    const ui = await setup(trash)
    await ui.click("휴지통 비우기")
    await ui.click("영구 삭제", ui.dialog()!)
    expect(ui.text()).toContain("휴지통이 비어 있어요")
  })

  it("moves several selected projects to trash at once and can undo", async () => {
    await seedThree()
    const ui = await setup(all)
    await ui.click("선택")
    await ui.click("가나 집 선택")
    await ui.click("마바 집 선택")
    expect(ui.text()).toContain("선택 2개")
    await ui.click("휴지통으로 이동")
    expect(ui.cardNames()).toEqual(["다라 집"])
    expect(ui.text()).toContain("프로젝트 2개를 휴지통으로 옮겼어요")
    await ui.click("되돌리기")
    expect(ui.cardNames()).toHaveLength(3)
  })

  it("starts a new project from the empty workspace", async () => {
    const ui = await setup(all)
    expect(ui.text()).toContain("아직 프로젝트가 없어요")
    await ui.click("새 프로젝트 시작")
    expect(window.location.hash).toBe("#/new")
  })

  it("links each card to its project so it can open in a new tab", async () => {
    const { a } = await seedThree()
    const ui = await setup(all)
    const link = ui.card("가나 집")?.querySelector("a[href]")
    expect(link?.getAttribute("href")).toBe(`#/project/${a.id}`)
  })

  it("mentions projects it could not read without blocking the list", async () => {
    await seedThree()
    const index = JSON.parse(storage.get("kokoro-workspace-v1")!)
    index.projects.push({ ...index.projects[0], id: "broken-one" })
    storage.set("kokoro-workspace-v1", JSON.stringify(index))
    const ui = await setup(all)
    expect(ui.text()).toContain(
      "읽지 못한 프로젝트 1개는 원본을 그대로 두었어요."
    )
    expect(ui.cardNames()).toHaveLength(3)
  })
})
