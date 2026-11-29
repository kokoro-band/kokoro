import starter from "../../../../docs/contracts/starter-home.json"
import { parseRoomModel } from "./project-validation"

export const sampleRoom = parseRoomModel(starter.room)
