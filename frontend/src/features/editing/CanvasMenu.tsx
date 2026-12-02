import type { RefObject } from "react"
import {
  MenuAnchor,
  MenuContent,
  MenuItem,
  MenuRoot,
} from "seed-design/ui/menu"
import { shortcutText, type ShortcutId } from "../studio/shortcuts"
import type { SceneContext } from "../studio/scene-interaction"
import type { Furniture, Point2 } from "../studio/types"
import { alignActions, type SelectionAction } from "./furniture-edits"

export type CanvasMenuTarget = SceneContext & { alignment?: boolean }

const actionItems = [
  { action: "duplicate", label: "복제", shortcut: "duplicate" },
  { action: "copy", label: "복사", shortcut: "copyFurniture" },
  { action: "wall", label: "벽에 붙이기", shortcut: "wallFurniture" },
  { action: "roomCenter", label: "방 가운데로", shortcut: "centerFurniture" },
  { action: "rotate", label: "회전 90°", shortcut: "rotate" },
  { action: "delete", label: "삭제", shortcut: "deleteFurniture" },
] as const

export function CanvasMenu({
  target,
  items,
  canPaste,
  canUngroup,
  onAction,
  onAdd,
  onClose,
  container,
}: {
  target: CanvasMenuTarget
  items: Furniture[]
  canPaste: boolean
  canUngroup: boolean
  onAction?: (
    action: SelectionAction,
    point?: Point2,
    targetId?: string
  ) => void
  onAdd?: (point?: Point2) => void
  onClose: (restore: boolean) => void
  container: RefObject<HTMLElement | null>
}) {
  const movable = items.filter((item) => !item.locked).length
  const locked = !movable
  const labelWithHint = (label: string, shortcut: ShortcutId) => (
    <span className="canvas-menu-row">
      <span>{label}</span>
      <kbd>{shortcutText(shortcut)}</kbd>
    </span>
  )
  const lockedTarget = items.find((item) => item.id === target.id)?.locked
  const isSingleAction = (action: SelectionAction) =>
    action === "wall" || action === "roomCenter"
  const run = (action: SelectionAction) =>
    onAction?.(
      action,
      target.point,
      isSingleAction(action) ? (target.id ?? undefined) : undefined
    )

  return (
    <MenuRoot
      open
      size="small"
      placement="bottom-start"
      strategy="fixed"
      onOpenChange={(open, details) => {
        if (!open)
          onClose(
            details?.reason === "escapeKeyDown" ||
              details?.reason === "itemClick"
          )
      }}
    >
      <MenuAnchor
        className="canvas-menu-anchor"
        style={{ left: target.clientX, top: target.clientY }}
      />
      <MenuContent aria-label="캔버스 메뉴" positionerContainer={container}>
        {!target.alignment && (
          <>
            {target.id &&
              actionItems
                .slice(0, 2)
                .map(({ action, label, shortcut }) => (
                  <MenuItem
                    key={action}
                    label={labelWithHint(label, shortcut)}
                    onClick={() => run(action)}
                  />
                ))}
            <MenuItem
              label={labelWithHint("붙여넣기", "pasteFurniture")}
              disabled={!canPaste}
              onClick={() => run("paste")}
            />
            {target.id ? (
              <>
                <MenuItem
                  label={labelWithHint(
                    locked ? "잠금 해제" : "잠금",
                    "lockFurniture"
                  )}
                  onClick={() => run(locked ? "unlock" : "lock")}
                />
                {actionItems.slice(2).map(({ action, label, shortcut }) => (
                  <MenuItem
                    key={action}
                    label={labelWithHint(label, shortcut)}
                    disabled={isSingleAction(action) ? lockedTarget : locked}
                    onClick={() => run(action)}
                  />
                ))}
              </>
            ) : (
              <MenuItem
                label="여기에 가구 추가"
                onClick={() => onAdd?.(target.point)}
              />
            )}
          </>
        )}
        {!target.alignment && target.id && items.length > 1 && (
          <MenuItem
            label={labelWithHint("그룹 만들기", "groupFurniture")}
            onClick={() => run("group")}
          />
        )}
        {!target.alignment && target.id && canUngroup && (
          <MenuItem
            label={labelWithHint("그룹 해제", "ungroupFurniture")}
            onClick={() => run("ungroup")}
          />
        )}
        {(target.alignment || (target.id && movable > 1)) &&
          alignActions.map(({ id, label }) => (
            <MenuItem
              key={id}
              label={label}
              disabled={movable < (id === "distribute" ? 3 : 2)}
              onClick={() => run(id)}
            />
          ))}
      </MenuContent>
    </MenuRoot>
  )
}
