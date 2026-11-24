import { describe, expect, it } from "vite-plus/test"
import { sampleProject } from "../studio/data"
import { constrainFurniturePose } from "../studio/furniture-motion"
import { sendCommand } from "../studio/project-api"
import {
  assertFurnitureWrite,
  parseStoredProject,
} from "../studio/project-validation"

const locked = { ...sampleProject.furniture[0], locked: true }
const project = { ...sampleProject, furniture: [locked] }

describe("locked furniture", () => {
  it("round-trips in project imports and rejects a non-boolean lock", () => {
    expect(parseStoredProject(project).furniture).toEqual([locked])
    expect(() =>
      assertFurnitureWrite([{ ...locked, locked: "true" }])
    ).toThrow()
  })

  it("does not preview a drag or turn", () => {
    expect(
      constrainFurniturePose(project, locked, {
        x: locked.x + 0.5,
        rotation: 90,
      })
    ).toBe(locked)
  })

  it.each(["소파를 삭제해", "소파를 이동해", "소파를 회전해", "전부 삭제해"])(
    "protects the pose and item from %s",
    async (command) => {
      const result = await sendCommand(project, command)
      expect(result.project.furniture).toEqual([locked])
      expect(result.commands).toEqual([])
      expect(result.requiresConfirmation).toBe(false)
    }
  )
})
