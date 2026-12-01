# Shared Web-Server Contracts

The JSON files in this directory (`furniture-catalog.json`, `local-layout-intent.schema.json`, `fixtures/*.json`) are read directly by the frontend build and backend resources/tests. Both `frontend/` and `backend/` source builds require `docs/contracts/` at the repo root.

## Room coordinate system (`RoomModel` v2)

Shared fixture: `fixtures/room-v2.json`.

- Every point is an `[x, z]` numeric pair in meters (`m`). In top-down floor view, `+x` is right, `+z` is down, and `y` is height above the floor (`y = 0`).
- **Origin difference:** Persisted coordinates use the top-left corner of `bounds` as `(0, 0)`. Only the Three.js 3D scene translates the center of `bounds` to world origin.
- **Furniture coordinates:** Stored as center `x`, `z` (meters) and `rotation` (degrees clockwise from top-down, `0` faces `+z`). Catalog items use the width and depth registered under their `catalogId`. Furniture measured from a photo uses the reserved ID `custom-box`. Its saved `size` supplies width, depth and height in meters. Each must be finite and between 0.05 and 5 inclusive. Catalog items omit `size`. The 2D footprint, 3D and VR shape, wall clearance and collision checks use the same dimensions. A `custom-box` can also send `modelCatalogId` for an available model in the same category. This field changes the appearance while keeping the saved size and custom furniture identity. The API rejects invalid model references on writes and omits retired references on reads so an older layout can still show its default appearance.
- Invalid rooms return `400` with `code: INVALID_ROOM` and `violations`, leaving stored state unchanged.

## Floors in one project

The project's top-level `room` and `furniture` hold its first floor. A project saved before floor editing has no `floors` array and opens as one floor. In a multi-floor project the first array entry contains the first floor's stable ID, name, elevation and height. Each later entry also holds that floor's room and furniture. Coordinates are local to each floor and elevations are in meters.

Send the complete ordered floor list to `PUT /api/projects/{id}/floors` when adding, renaming or reordering floors. Layout, room and command requests accept an optional `floorId`. Omitting it targets the first floor. A command proposal keeps its target through confirmation. All floors of a home share one project revision. API responses and exported files always keep the first floor at the top level, regardless of the floor selected on screen.

## Furniture catalog and GLB scaling

- The frontend bundles [the shared catalog](furniture-catalog.json). At startup the backend reads its packaged copy and syncs it into `furniture_catalog` and `furniture_source_assets` for `GET /api/furniture-catalog`. Example items use illustrative prices and dimensions, including the compact toilet and sink in the fixtures category. The two KALLAX shelving colours, POÄNG armchair and LACK, HOL and GLADOM tables carry the manufacturer article number, assembled measurements, dated price and verified retailer links in `commerce`. The collection reports `mixed`. Use each item's provenance to interpret its price and dimensions.
- Keep `modelUrl` under `/models/`. The loader applies `VITE_BASE_PATH`, centers X and Z, aligns the floor to Y = 0 and sizes the model to the catalog footprint. It scales height by the smaller horizontal scale factor. The selectable placeholder keeps the same footprint during loading and after a failure.
- Blender exports a GLB facing +Z and a WebP thumbnail for each catalog ID. From the repo root with Blender 4.5 LTS, run the command below. Omit the IDs to regenerate the whole collection.

```bash
blender -b --factory-startup -P tools/blender/furniture.py -- --output /tmp/kokoro-models bed-linen storage-open
```

Copy the GLBs and their `thumbnails/`, `plan/` and `surfaces/` directories into `frontend/public/models/`. Original cloth and wood materials reference four shared PNGs in `surfaces/`. Keep that directory beside the GLBs when opening them in another viewer. For entries with `provenance.kind` set to `kokoro-blender`, update the shipped GLB's SHA-256 in the catalog. The original eight entries retain the source filenames and checksums from the Kenney kit. Their `provenance.publishedModelSha256` records the SHA-256 of the current shipped GLB and must be updated when that file changes. [Source and license](../../frontend/public/models/LICENSE.txt)

The web tests read every GLB and thumbnail and check model dimensions, floor alignment and fallback behavior. The server tests compare the shipped Kokoro models with the catalog checksums. Run both suites after changing an asset. [Web model tests](../../frontend/src/features/studio/furniture-models.test.ts) and [server registry tests](../../backend/src/test/java/com/kokoro/room/FurnitureRegistryTest.java).

## Manual vs AI placement validation

- **Manual save (`PUT /projects/{id}/layout`):** Permits draft states. Out-of-bounds, wall-intersecting, or overlapping placements still save with `200`, and the frontend displays warnings. Unknown `catalogId`, duplicate `id`, non-finite numbers, and limit violations return `400`.
- **AI placement (`POST /layout/commands`, `POST /layout/intents`):** Validated strictly. Any failure applies nothing and returns `400` with one of `OUTSIDE_ROOM`, `WALL_COLLISION`, `DOOR_CLEARANCE`, `FURNITURE_OVERLAP`, `NO_ANCHOR`, or `NO_VALID_PLACEMENT`. Door clearance is `0.8m` on both sides of the opening. In `/layout/intents`, unanchored `ADD` searches for the nearest free slot if the default spot is occupied (returning `NO_VALID_PLACEMENT` only when none fits).
- **Local AI intent (`local-layout-intent.schema.json`):** Models emit intent only and cannot supply `x`, `z`, or other undeclared fields. The reply must include exactly one of `intents` and `reject`. A rejection carries a nonblank `reason` of at most 200 characters. When an ADD names a missing catalog item, the client converts the entire response to a rejection. The server returns the reason with HTTP 200 and creates no proposal. The server owns coordinate resolution (including relative placement to doors/windows) and persistence.
- **Fractional rotation:** Manual saves and API responses round-trip 64-bit floating-point degrees without clamping or rounding (`fixtures/furniture-rotation.json`). Rule commands and `/layout/intents` accept integer rotation degrees only.

## Proposal confirmation and optimistic locking (`revision`)

- Destructive commands (such as clear-all) and all `/layout/intents` proposals return `requiresConfirmation: true`, `proposalId`, `expiresAt` (5 minutes), and `proposedCommands` without mutating the project. Apply only via `POST /projects/{id}/layout/commands/confirm` with `proposalId`.
- Re-confirming an already-applied proposal returns the current project idempotently without re-running commands or incrementing `revision`.
- **Optimistic locking:** Project responses include integer `revision` (starts at `0`). Writes with a stale `expectedRevision`, or confirmations whose project `revision` changed since proposal creation, return `409 Conflict`.
- **Server lock order:** Lock the project row first, then floor-plan job or proposal rows (`project -> job/proposal`).
- **Client 409 handling:** Serialize saves and floor-plan status polls through a queue. Never auto-retry `409`; preserve the draft and let the user inspect latest, discard draft for server state, merge-reapply local changes, or defer.

## Project creation, names and copies

`GET /projects` returns the current owner's projects in descending update order. To rename a project, send `name` and its `expectedRevision` to `PATCH /projects/{id}`. A successful rename increments the revision. A stale revision returns 409.

`POST /projects` accepts an optional `room` in the same format as a structure save. The server validates the room before creating the project. A new project starts with an empty furniture list. Omitting the room creates a blank project.

`POST /projects/{id}/duplicate` saves a separate project with the current room, its finishes and the furniture layout. The request may include a new name. The copy starts at revision zero and does not reference the original floor plan upload or generation job.

## Uploads, input boundaries, and local storage recovery

Shared fixtures: `fixtures/input-boundaries.json`, `fixtures/furniture-input-boundaries.json`.

- **Server floor-plan upload (`POST /projects/{id}/floor-plan`):** Accepts `.pdf`, `.png`, `.jpg`/`.jpeg` only when extension, MIME, and file magic bytes all match. Limits: `1B..15MiB` file, `16MiB` total multipart request (embedded Tomcat swallows up to `17MiB` on rejection so `413` reaches the client), and `<= 16,000,000` pixels from image headers. Concurrent uploads return `409`; interrupted jobs mark `FAILED` (`PROCESSING_INTERRUPTED`) on server restart. `DELETE /projects/{id}` (`204`) cleans up all uploaded files and queues failed file deletions in `floor_plan_file_cleanup`.
- **Browser image import (client-only):** Still PNG, JPEG, and WebP only (rejects APNG and animated WebP). Enforce `15MiB` and `16,000,000` pixels from headers before decoding, then downscale the long edge to `<= 1200px`.
- **Name length split:** Because browser and Java 17 Unicode versions count graphemes differently, the browser enforces `80` graphemes (and `1024` UTF-16 units) while the server enforces only the `1024` UTF-16 unit ceiling.
- **Local storage (`kokoro-remodel-project-v1`):** Never auto-delete or overwrite corrupted JSON on load. Fall back to a safe example while keeping the raw value intact until the user saves an edit. Out-of-bounds furniture and unknown catalog IDs are not treated as corruption.
