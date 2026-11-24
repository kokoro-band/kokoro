import { describe, expect, it } from "vite-plus/test"
import { sampleProject } from "./data"
import { finishRoom } from "./finish-fixture.test-data"
import { parseStoredProject } from "./project-validation"

describe("finish persistence", () => {
  it("preserves known IDs and leaves legacy room labels unchanged", () => {
    expect(
      parseStoredProject({ ...sampleProject, room: finishRoom }).room
    ).toEqual(finishRoom)
    expect(parseStoredProject(sampleProject).room).toEqual(sampleProject.room)
  })

  it.each(["missing-id", "sage-paint", 3])(
    "rejects invalid floor finish %s",
    (floor) => {
      const room = structuredClone(finishRoom)
      const rooms = [{ ...room.rooms[0], finish: { floor } }]
      expect(() =>
        parseStoredProject({ ...sampleProject, room: { ...room, rooms } })
      ).toThrow()
    }
  )
})
