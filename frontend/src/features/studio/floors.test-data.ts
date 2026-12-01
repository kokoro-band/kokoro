import { sampleProject } from "./data"
import { addFloor, canonicalProject, switchFloor } from "./floors"
import { makeFurniture } from "./project-api"

export function twoFloorProject() {
  const { project } = addFloor(structuredClone(sampleProject), {
    copyOutline: true,
    id: "floor-up",
  })
  const upper = switchFloor(project, "floor-up")
  return canonicalProject(
    switchFloor(
      { ...upper, furniture: [makeFurniture("chair-shell", 1, 1)] },
      "floor-1"
    )
  )
}
