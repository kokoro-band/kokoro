import starter from "../../../../docs/contracts/starter-home.json"
import { parseStoredRoom } from "./project-validation"

export const sampleRoom = parseStoredRoom(starter.room)
