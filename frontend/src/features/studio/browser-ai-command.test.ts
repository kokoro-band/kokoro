// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vite-plus/test"
import {
  groundBrowserIntent,
  parseBrowserIntent,
  resolveRequestedRotation,
} from "./browser-ai-intent"
import { isWebGpuAvailable } from "./browser-ai"
import { proposeBrowserIntent } from "./browser-ai-command"
import { sampleProject } from "./data"
import { roomForFurniture } from "./house-navigation"
import { confirmCommand } from "./project-api"

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

it("rejects invalid model output before creating a proposal or changing storage", () => {
  for (const raw of [
    "not JSON",
    '{"action":"ADD","catalogId":"invented","placement":"CENTER"}',
    '{"action":"ADD","catalogId":"chair-shell","placement":"OUTSIDE"}',
    '{"action":"CLEAR","catalogId":"sofa-cloud"}',
  ])
    expect(() => parseBrowserIntent(raw)).toThrow()
  expect(localStorage.length).toBe(0)
})

it("uses the user's explicit angle when the small model returns a different number", () => {
  const raw =
    '<think>\n</think>\n{"action":"ROTATE","catalogId":"chair-shell","placement":"CENTER","rotation":0}'
  const intent = resolveRequestedRotation(
    parseBrowserIntent(raw),
    "의자를 90도 회전해줘"
  )
  expect(intent.rotation).toBe(90)
})

it("binds explicit target and anchor instead of trusting invented model IDs", () => {
  const project = structuredClone(sampleProject)
  const message = "소파 옆에 화분을 놓아줘"
  const modelIntent = parseBrowserIntent(
    '{"action":"ADD","catalogId":"sofa-cloud","placement":"NEAR_TARGET","rotation":90,"anchorCatalogId":"sofa-moss"}'
  )
  const intent = groundBrowserIntent(project, message, modelIntent)
  expect(intent).toMatchObject({
    catalogId: "plant-olive",
    anchorCatalogId: "sofa-cloud",
    placement: "NEAR_TARGET",
    rotation: null,
  })
  const response = proposeBrowserIntent(project, intent)
  expect(response.proposedCommands[0]).toMatchObject({
    type: "ADD",
    catalogId: "plant-olive",
  })
  expect(project.furniture).toEqual(sampleProject.furniture)
  const command = response.proposedCommands[0]
  const proposed = {
    ...project.furniture[0],
    x: command.x!,
    z: command.z!,
  }
  expect(roomForFurniture(project.room!.rooms, proposed)).toBe(
    roomForFurniture(project.room!.rooms, project.furniture[0])
  )
  expect(
    Math.hypot(
      proposed.x - project.furniture[0].x,
      proposed.z - project.furniture[0].z
    )
  ).toBeLessThan(2.5)
})

it("corrects the observed small-model action and string angle before proposing", () => {
  const project = structuredClone(sampleProject)
  const intent = groundBrowserIntent(
    project,
    "소파 옆에 화분을 놓아줘",
    parseBrowserIntent(
      '{"action":"MOVE","catalogId":"sofa-cloud","placement":"LEFT","rotation":"90","anchorCatalogId":"sofa-cloud"}'
    )
  )
  expect(intent).toMatchObject({
    action: "ADD",
    catalogId: "plant-olive",
    placement: "NEAR_TARGET",
    anchorCatalogId: "sofa-cloud",
    rotation: null,
  })
  expect(
    proposeBrowserIntent(project, intent).proposedCommands[0]
  ).toMatchObject({
    type: "ADD",
    catalogId: "plant-olive",
  })
})

it("keeps an explicit window placement when the model chooses another place", () => {
  const project = structuredClone(sampleProject)
  project.furniture = project.furniture.filter(
    (piece) => piece.category !== "의자" || piece.catalogId === "chair-shell"
  )
  const intent = groundBrowserIntent(
    project,
    "창가에 의자를 옮겨줘",
    parseBrowserIntent(
      '{"action":"MOVE","catalogId":"chair-sand","placement":"LEFT"}'
    )
  )
  expect(intent).toMatchObject({
    action: "MOVE",
    catalogId: "chair-shell",
    placement: "NEAR_WINDOW",
  })
})

it("previews a browser AI addition and saves only after confirmation", async () => {
  const project = { ...structuredClone(sampleProject), furniture: [] }
  const intent = parseBrowserIntent(
    '{"action":"ADD","catalogId":"chair-shell","placement":"CENTER"}'
  )
  const response = proposeBrowserIntent(project, intent)
  expect(response.requiresConfirmation).toBe(true)
  expect(response.project.furniture).toEqual([])
  expect(response.proposedCommands[0]).toMatchObject({
    type: "ADD",
    catalogId: "chair-shell",
  })
  expect(localStorage.length).toBe(0)
  const saved = await confirmCommand(project, response.proposalId!)
  expect(saved.project.furniture).toHaveLength(1)
  expect(saved.project.furniture[0].catalogId).toBe("chair-shell")
})

it("asks the user to choose among matching existing furniture", () => {
  const one = { ...sampleProject.furniture[2], id: "chair-a" }
  const two = { ...one, id: "chair-b", x: one.x + 1 }
  const project = { ...structuredClone(sampleProject), furniture: [one, two] }
  const intent = parseBrowserIntent(
    '{"action":"REMOVE","catalogId":"chair-shell"}'
  )
  const response = proposeBrowserIntent(project, intent)
  expect(response.candidates.map((item) => item.furnitureId)).toEqual([
    "chair-a",
    "chair-b",
  ])
  expect(response.project.furniture).toEqual(project.furniture)
  expect(localStorage.length).toBe(0)
})

it("keeps furniture unchanged for unsupported or missing targets", () => {
  const project = structuredClone(sampleProject)
  expect(() =>
    proposeBrowserIntent(
      project,
      parseBrowserIntent('{"action":"UNSUPPORTED"}')
    )
  ).toThrow()
  expect(() =>
    proposeBrowserIntent(
      project,
      parseBrowserIntent('{"action":"REMOVE","catalogId":"chair-sand"}')
    )
  ).toThrow()
  expect(project.furniture).toEqual(sampleProject.furniture)
  expect(localStorage.length).toBe(0)
})

it("keeps browser AI changes inside the focused room", async () => {
  const { buildRoomModel } = await import("./room-builder")
  const { makeFurniture } = await import("./project-api")
  const room = buildRoomModel({
    rooms: [
      { id: "a", name: "거실", x: 0, z: 0, width: 4.8, depth: 6.9 },
      { id: "b", name: "침실", x: 4.8, z: 0, width: 4.8, depth: 6.9 },
    ],
    wallHeight: 2.4,
  })
  const sofa = makeFurniture("sofa-cloud", 2, 4)
  const chair = makeFurniture("chair-shell", 3.5, 1.7)
  const project = {
    ...structuredClone(sampleProject),
    dimensions: { width: 9.6, depth: 6.9, height: 2.4 },
    room,
    furniture: [sofa, chair],
  }
  const focus = room.rooms[1].polygon
  const move = {
    action: "MOVE" as const,
    catalogId: "chair-shell",
    placement: "CENTER" as const,
    rotation: null,
    anchorCatalogId: null,
  }
  expect(() => proposeBrowserIntent(project, move, focus)).toThrow("이 방에서")
  const clear = { ...move, action: "CLEAR" as const, catalogId: null }
  expect(() => proposeBrowserIntent(project, clear, focus)).toThrow(
    "비울 가구가 없어요"
  )
  const mine = makeFurniture("chair-shell", 7, 3)
  const proposal = proposeBrowserIntent(
    { ...project, furniture: [sofa, chair, mine] },
    clear,
    focus
  )
  expect(proposal.proposedCommands).toEqual([
    { type: "REMOVE", furnitureId: mine.id },
  ])
})

it.each([
  ["missing", undefined],
  ["no-adapter", { requestAdapter: async () => null }],
  [
    "throws",
    {
      requestAdapter: async () => {
        throw new Error("blocked")
      },
    },
  ],
])("reports WebGPU unavailable when %s", async (_mode, gpu) => {
  const previous = Object.getOwnPropertyDescriptor(navigator, "gpu")
  Object.defineProperty(navigator, "gpu", { value: gpu, configurable: true })
  try {
    expect(await isWebGpuAvailable()).toBe(false)
  } finally {
    if (previous) Object.defineProperty(navigator, "gpu", previous)
    else Reflect.deleteProperty(navigator, "gpu")
  }
})

it("keeps locked furniture when browser AI rotates or clears the room", async () => {
  const project = structuredClone(sampleProject)
  const locked = {
    ...project.furniture.find((item) => item.catalogId === "chair-shell")!,
    locked: true,
  }
  const other = project.furniture[0]
  project.furniture = [locked, other]
  const rotate = {
    action: "ROTATE" as const,
    catalogId: locked.catalogId,
    rotation: 90,
    placement: null,
    anchorCatalogId: null,
  }
  expect(() => proposeBrowserIntent(project, rotate)).toThrow("잠금")
  const proposal = proposeBrowserIntent(project, {
    ...rotate,
    action: "CLEAR",
    catalogId: null,
    rotation: null,
  })
  expect(proposal.proposedCommands).toEqual([
    { type: "REMOVE", furnitureId: other.id },
  ])
  const confirmed = await confirmCommand(project, proposal.proposalId!)
  expect(confirmed.project.furniture).toEqual([locked])
})
