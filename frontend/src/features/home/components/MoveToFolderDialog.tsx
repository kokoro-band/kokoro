import { useState } from "react"
import {
  ActionButton,
  ContentDialog,
  RadioGroup,
  RadioGroupField,
} from "@seed-design/react"

import {
  Dialog,
  DialogActions,
  DialogError,
  DialogHeader,
} from "@/components/kokoro/Dialog"
import { Type } from "@/components/kokoro/Type"
import { useDialogTask } from "@/components/kokoro/use-dialog-task"

import type { WorkspaceFolder } from "../types"

const topLevel = "__top__"

export function MoveToFolderDialog({
  open,
  onOpenChange,
  folders,
  currentFolderId,
  description,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  folders: WorkspaceFolder[]
  currentFolderId: string | null
  description: string
  onSubmit: (folderId: string | null) => Promise<unknown>
}) {
  const initial = currentFolderId ?? topLevel
  const [value, setValue] = useState(initial)
  const task = useDialogTask(open, "옮기지 못했어요. 다시 시도해 주세요.", () =>
    setValue(initial)
  )

  const options = [
    { id: topLevel, name: "폴더 밖으로 꺼내기" },
    ...folders.map((folder) => ({ id: folder.id, name: folder.name })),
  ]

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      className="workspace-dialog"
    >
      <DialogHeader title="폴더로 이동" description={description} closable />
      <ContentDialog.Body>
        {folders.length === 0 && (
          <Type variant="description" as="p" className="move-dialog-empty">
            아직 폴더가 없어요. 프로젝트 목록의 새 폴더로 먼저 만들어 주세요.
          </Type>
        )}
        <RadioGroupField.Root
          value={value}
          onValueChange={setValue}
          aria-label="옮길 폴더"
        >
          <RadioGroup.Root className="move-dialog-options">
            {options.map((option) => (
              <RadioGroup.Item key={option.id} value={option.id} size="medium">
                <RadioGroup.ItemHiddenInput aria-label={option.name} />
                <RadioGroup.ItemControl>
                  <RadioGroup.ItemIndicator />
                </RadioGroup.ItemControl>
                <RadioGroup.ItemLabel>{option.name}</RadioGroup.ItemLabel>
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        </RadioGroupField.Root>
        {task.failure && <DialogError>{task.failure}</DialogError>}
      </ContentDialog.Body>
      <DialogActions>
        <ActionButton
          type="button"
          variant="brandSolid"
          size="medium"
          loading={task.busy}
          disabled={task.busy || value === initial}
          onClick={async () => {
            const folderId = value === topLevel ? null : value
            if (await task.run(() => onSubmit(folderId))) onOpenChange(false)
          }}
        >
          옮기기
        </ActionButton>
      </DialogActions>
    </Dialog>
  )
}
