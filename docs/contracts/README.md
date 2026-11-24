# Shared Web-Server Contracts

The JSON files in this directory (`furniture-catalog.json`, `local-layout-intent.schema.json`, `fixtures/*.json`) are read directly by the frontend build and backend resources/tests. Both `frontend/` and `backend/` source builds require `docs/contracts/` at the repo root.

## Room coordinate system (`RoomModel` v2)

Shared fixture: `fixtures/room-v2.json`.

- Every point is an `[x, z]` numeric pair in meters (`m`). In top-down floor view, `+x` is right, `+z` is down, and `y` is height above the floor (`y = 0`).
- **Origin difference:** Persisted coordinates use the top-left corner of `bounds` as `(0, 0)`. Only the Three.js 3D scene translates the center of `bounds` to world origin.
- **Furniture coordinates:** Stored as center `x`, `z` (meters) and `rotation` (degrees clockwise from top-down, `0` faces `+z`). Footprint dimensions come from `catalogId`, not the item payload.
- Invalid rooms return `400` with `code: INVALID_ROOM` and `violations`, leaving stored state unchanged.

## Furniture catalog and GLB scaling

- The frontend bundles [the shared catalog](furniture-catalog.json). At startup the backend reads its packaged copy and syncs it into `furniture_catalog` and `furniture_source_assets` for `GET /api/furniture-catalog`. The catalog includes placement examples and products with manufacturer specifications. Items with `commerce` include the brand, article number, manufacturer page and height in meters. `priceObservedOn` records the date of the manufacturer's displayed price, and `offers` link to retailer pages matched by article number. The API marks the catalog `mixed` and distinguishes `manufacturer` dimensions and `retail-snapshot` prices from `example` values in each item's provenance. The prices are snapshots in KRW. Rendered height for example furniture is for display.
- Keep `modelUrl` under `/models/`. The loader applies `VITE_BASE_PATH`, centers X and Z, aligns the floor to Y = 0 and sizes the model to the catalog footprint. It scales height by the smaller horizontal scale factor. The selectable placeholder keeps the same footprint during loading and after a failure.
- Blender exports a GLB facing +Z and a WebP thumbnail for each catalog ID. From the repo root with Blender 4.5 LTS, these commands regenerate the collection and render the overhead images for the 2D plan.

```bash
blender -b --factory-startup -P tools/blender/furniture.py -- --output /tmp/kokoro-models
blender -b --factory-startup -P tools/blender/plan_images.py -- docs/contracts/furniture-catalog.json /tmp/kokoro-models
```

Copy the GLBs and their `thumbnails/`, `plan/` and `surfaces/` directories into `frontend/public/models/`. The GLBs reference the shared surface textures by relative path. Update the deployed GLB checksum in the catalog when the file changes. For the original eight entries, `modelAsset` and `modelSha256` record the Kenney Furniture Kit 2.0 source name and checksum. `publishedModelSha256` records the deployed GLB checksum. Entries with `provenance.kind` set to `kokoro-blender` use `modelAsset` and `modelSha256` for the deployed GLB name and checksum. [Source and license](../../frontend/public/models/LICENSE.txt)

The web tests read every GLB and thumbnail and check model dimensions, floor alignment and fallback behavior. The server tests compare the shipped models with the catalog checksums. Run both suites after changing an asset. [Web model tests](../../frontend/src/features/studio/furniture-models.test.ts) and [server registry tests](../../backend/src/test/java/com/kokoro/room/FurnitureRegistryTest.java).

## Projects and floors

- **Project list and copies:** `GET /projects` returns only the caller's projects, newest `updatedAt` first. `PATCH /projects/{id}` renames (optional `expectedRevision`, `409` when stale). `POST /projects/{id}/duplicate` returns `201` with a new id, revision `0`, an `EMPTY` floor plan, and the source's room, furniture, and floors. An omitted name appends ` 사본` and trims to 1024 UTF-16 units. Missing or foreign projects return `404`.
- **Floors (`PUT /projects/{id}/floors`):** Saves every floor in one revision. The first entry describes `Project.room` and `Project.furniture` and must not carry its own. 1 to 20 floors with unique ids, non-blank names, and bounded `elevation`/`height`. Single-floor responses omit `floors`. `POST /layout/commands` and `/layout/intents` take an optional `floorId` (unknown ids return `400`); proposals store their floor, so `confirm` still takes only `proposalId`. All floors share one `revision`.
- **Furniture fields:** `locked: true` makes AI commands and intents reject changes to that item. `variantId` stores a catalog `variants[].id` color choice. Catalog entries may add optional `height`, `placement` (`floor`, `wall`, `ceiling`), `tags`, and `variants`.

## Manual vs AI placement validation

- **Manual save (`PUT /projects/{id}/layout`):** Permits draft states. Out-of-bounds, wall-intersecting, or overlapping placements still save with `200`, and the frontend displays warnings. Unknown `catalogId`, duplicate `id`, non-finite numbers, and limit violations return `400`.
- **AI placement (`POST /layout/commands`, `POST /layout/intents`):** Validated strictly. Any failure applies nothing and returns `400` with one of `OUTSIDE_ROOM`, `WALL_COLLISION`, `DOOR_CLEARANCE`, `FURNITURE_OVERLAP`, `NO_ANCHOR`, or `NO_VALID_PLACEMENT`. Door clearance is `0.8m` on both sides of the opening. In `/layout/intents`, unanchored `ADD` searches for the nearest free slot if the default spot is occupied (returning `NO_VALID_PLACEMENT` only when none fits).
- **Local AI intent (`local-layout-intent.schema.json`):** Models emit intent only and cannot supply `x`, `z`, or other undeclared fields. The server owns coordinate resolution (including relative placement to doors/windows) and persistence.
- **Fractional rotation:** Manual saves and API responses round-trip 64-bit floating-point degrees without clamping or rounding (`fixtures/furniture-rotation.json`). Rule commands and `/layout/intents` accept integer rotation degrees only.

## Photo-measured furniture (`custom-box`)

- `custom-box` is a reserved `catalogId` that is not in the catalog. Furniture measured from a photo uses it with category `기타` and its own `size` `{"width", "depth", "height"}` in meters.
- `size` is required for `custom-box` and rejected for every other item. Each side must be finite and between `0.05m` and `5m`. Room bounds, wall, door clearance and overlap checks use this size.

## Project names and copies

- `GET /projects` lists the current user's projects in descending order of last modification.
- `PATCH /projects/{id}` accepts `name` and an optional `expectedRevision`. Success returns `200` and the renamed project with an incremented revision. A stale revision returns `409` and leaves the name unchanged.
- `POST /projects/{id}/duplicate` returns `201` and an independent project with the original room dimensions, structure and furniture. The copy starts at revision 0 with an `EMPTY` floor plan. Existing uploaded files and analysis jobs stay with the original. Omitting `name` uses the original name with the suffix ` 사본`, shortening the original part when needed.
- Both writes return `404` for unavailable projects and `400` for supplied names that contain only whitespace or exceed 1024 UTF-16 code units.

## Proposal confirmation and optimistic locking (`revision`)

- Destructive commands (such as clear-all) and all `/layout/intents` proposals return `requiresConfirmation: true`, `proposalId`, `expiresAt` (5 minutes), and `proposedCommands` without mutating the project. Apply only via `POST /projects/{id}/layout/commands/confirm` with `proposalId`.
- A layout intent request contains either ordered `intents` or `reject`, never both. Rejection is `{ "version": 1, "reject": { "reason": "..." } }`, with a nonblank Korean reason of at most 200 characters. The browser rejects the request when a proposed `ADD` names an item outside the catalog.
- A valid `reject` returns HTTP 200 with the reason in `reply` and `requiresConfirmation: false`. It leaves `proposalId`, `proposedCommands` and `candidates` empty. It creates no proposal and leaves the project unchanged.
- Re-confirming an already-applied proposal returns the current project idempotently without re-running commands or incrementing `revision`.
- **Optimistic locking:** Project responses include integer `revision` (starts at `0`). Writes with a stale `expectedRevision`, or confirmations whose project `revision` changed since proposal creation, return `409 Conflict`.
- **Server lock order:** Lock the project row first, then floor-plan job or proposal rows (`project -> job/proposal`).
- **Client 409 handling:** Serialize saves and floor-plan status polls through a queue. Never auto-retry `409`; preserve the draft and let the user inspect latest, discard draft for server state, merge-reapply local changes, or defer.

## Uploads, input boundaries, and local storage recovery

Shared fixtures: `fixtures/input-boundaries.json`, `fixtures/furniture-input-boundaries.json`.

- **Server floor-plan upload (`POST /projects/{id}/floor-plan`):** Accepts `.pdf`, `.png`, `.jpg`/`.jpeg` only when extension, MIME, and file magic bytes all match. Limits: `1B..15MiB` file, `16MiB` total multipart request (embedded Tomcat swallows up to `17MiB` on rejection so `413` reaches the client), and `<= 16,000,000` pixels from image headers. Concurrent uploads return `409`; interrupted jobs mark `FAILED` (`PROCESSING_INTERRUPTED`) on server restart. `DELETE /projects/{id}` (`204`) cleans up all uploaded files and queues failed file deletions in `floor_plan_file_cleanup`.
- **Browser image import (client-only):** Still PNG, JPEG, and WebP only (rejects APNG and animated WebP). Enforce `15MiB` and `16,000,000` pixels from headers before decoding, then downscale the long edge to `<= 1200px`.
- **Name length split:** Because browser and Java 17 Unicode versions count graphemes differently, the browser enforces `80` graphemes (and `1024` UTF-16 units) while the server enforces only the `1024` UTF-16 unit ceiling.
- **Local storage (`kokoro-remodel-project-v1`):** Never auto-delete or overwrite corrupted JSON on load. Fall back to a safe example while keeping the raw value intact until the user saves an edit. Out-of-bounds furniture and unknown catalog IDs are not treated as corruption.
