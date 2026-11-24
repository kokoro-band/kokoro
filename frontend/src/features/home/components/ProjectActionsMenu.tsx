import { useState } from "react"
import {
  IconArrowDownHorizlineLine,
  IconArrowUpRightLine,
  IconArrowUturnLeftLine,
  IconDocumentTrayLine,
  IconDot3VerticalLine,
  IconPencilLine,
  IconSquare2StackedLine,
  IconStarFill,
  IconStarLine,
  IconTrashcanLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon } from "@seed-design/react"
import {
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "seed-design/ui/menu"

import type { ProjectSummary } from "../types"
import { useWorkspace } from "../workspace-queries"
import { ConfirmDialog } from "./ConfirmDialog"
import { MoveToFolderDialog } from "./MoveToFolderDialog"
import { quotedObject } from "./project-labels"
import { RenameDialog } from "./RenameDialog"
import { useWorkspaceFeedback } from "./use-workspace-feedback"

type Dialog = "rename" | "move" | "delete" | null

export function ProjectActionsMenu({ project }: { project: ProjectSummary }) {
  const feedback = useWorkspaceFeedback()
  const { actions, attempt } = feedback
  const folders = useWorkspace().data?.folders ?? []
  const [dialog, setDialog] = useState<Dialog>(null)
  const trashed = project.meta.trashedAt !== null
  const close = (open: boolean) => {
    if (!open) setDialog(null)
  }

  return (
    <>
      <MenuRoot size="small" placement="bottom-end">
        <MenuTrigger asChild>
          <ActionButton
            variant="ghost"
            size="small"
            layout="iconOnly"
            className="project-card-control"
            aria-label={`${project.name} 메뉴`}
          >
            <Icon svg={<IconDot3VerticalLine />} />
          </ActionButton>
        </MenuTrigger>
        <MenuContent>
          {trashed ? (
            <MenuGroup>
              <MenuItem
                label="복구"
                prefixIcon={<IconArrowUturnLeftLine />}
                onClick={() =>
                  void attempt(
                    () => actions.restoreProject(project.id),
                    `${quotedObject(project.name)} 복구했어요.`
                  )
                }
              />
              <MenuItem
                label="영구 삭제"
                prefixIcon={<IconTrashcanLine />}
                onClick={() => setDialog("delete")}
              />
            </MenuGroup>
          ) : (
            <>
              <MenuGroup>
                <MenuItem
                  label="열기"
                  prefixIcon={<IconArrowUpRightLine />}
                  onClick={() => actions.openProject(project.id)}
                />
                <MenuItem
                  label="이름 바꾸기"
                  prefixIcon={<IconPencilLine />}
                  onClick={() => setDialog("rename")}
                />
                <MenuItem
                  label="복제"
                  prefixIcon={<IconSquare2StackedLine />}
                  onClick={() =>
                    void attempt(async () => {
                      const copy = await actions.duplicateProject(project.id)
                      feedback.notify(
                        `${quotedObject(copy.name)} 만들었어요.`,
                        "positive"
                      )
                    })
                  }
                />
                <MenuItem
                  label="폴더로 이동"
                  prefixIcon={<IconDocumentTrayLine />}
                  onClick={() => setDialog("move")}
                />
                <MenuItem
                  label={
                    project.meta.bookmarked
                      ? "즐겨찾기에서 빼기"
                      : "즐겨찾기에 추가"
                  }
                  prefixIcon={
                    project.meta.bookmarked ? (
                      <IconStarFill />
                    ) : (
                      <IconStarLine />
                    )
                  }
                  onClick={() =>
                    void attempt(() =>
                      actions.setBookmarked(
                        project.id,
                        !project.meta.bookmarked
                      )
                    )
                  }
                />
                <MenuItem
                  label="JSON 내보내기"
                  prefixIcon={<IconArrowDownHorizlineLine />}
                  onClick={() =>
                    void attempt(() => actions.exportProject(project.id))
                  }
                />
              </MenuGroup>
              <MenuGroup>
                <MenuItem
                  label="휴지통으로 이동"
                  prefixIcon={<IconTrashcanLine />}
                  onClick={() =>
                    void feedback.trash(
                      [project.id],
                      `${quotedObject(project.name)} 휴지통으로 옮겼어요.`
                    )
                  }
                />
              </MenuGroup>
            </>
          )}
        </MenuContent>
      </MenuRoot>
      <RenameDialog
        open={dialog === "rename"}
        onOpenChange={close}
        kind="project"
        title="이름 바꾸기"
        initialName={project.name}
        submitLabel="바꾸기"
        onSubmit={(name) => actions.renameProject(project.id, name)}
      />
      <MoveToFolderDialog
        open={dialog === "move"}
        onOpenChange={close}
        folders={folders}
        currentFolderId={project.meta.folderId}
        description={`${quotedObject(project.name)} 담을 폴더를 골라 주세요.`}
        onSubmit={(folderId) => actions.moveToFolder(project.id, folderId)}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={close}
        title={`${quotedObject(project.name)} 영구 삭제할까요?`}
        description="영구 삭제한 프로젝트는 되돌릴 수 없어요."
        confirmLabel="영구 삭제"
        destructive
        onConfirm={() => actions.deletePermanently(project.id)}
      />
    </>
  )
}
