import { useState } from "react"
import { ActionButton, ContentDialog } from "@seed-design/react"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import {
  Dialog,
  DialogActions,
  DialogForm,
  DialogHeader,
} from "@/components/kokoro/Dialog"
import { useDialogTask } from "@/components/kokoro/use-dialog-task"
import {
  maxProjectNameGraphemes,
  projectNameError,
} from "@/features/studio/input-limits"

import { folderNameError, maxFolderNameLength } from "./project-labels"

const kinds = {
  project: {
    label: "프로젝트 이름",
    placeholder: "예: 우리 집 거실",
    validate: (value: string) => projectNameError(value.trim()),
    maxGraphemeCount: maxProjectNameGraphemes,
  },
  folder: {
    label: "폴더 이름",
    placeholder: "예: 신혼집 후보",
    validate: folderNameError,
    maxGraphemeCount: maxFolderNameLength,
  },
}

export function RenameDialog({
  open,
  onOpenChange,
  kind,
  title,
  description,
  initialName = "",
  submitLabel,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: keyof typeof kinds
  title: string
  description?: string
  initialName?: string
  submitLabel: "바꾸기" | "만들기"
  onSubmit: (name: string) => Promise<unknown>
}) {
  const spec = kinds[kind]
  const [name, setName] = useState(initialName)
  const [touched, setTouched] = useState(false)
  const task = useDialogTask(
    open,
    "저장하지 못했어요. 다시 시도해 주세요.",
    () => {
      setName(initialName)
      setTouched(false)
    }
  )

  const error = spec.validate(name)
  const shown = task.failure ?? (touched ? error : null)

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      className="workspace-dialog"
    >
      <DialogForm
        onSubmit={async (event) => {
          event.preventDefault()
          setTouched(true)
          if (error) return
          if (await task.run(() => onSubmit(name.trim()))) onOpenChange(false)
        }}
      >
        <DialogHeader title={title} description={description} closable />
        <ContentDialog.Body>
          <TextField
            label={spec.label}
            size="medium"
            value={name}
            onValueChange={({ value }) => {
              setName(value)
              setTouched(true)
              task.clearFailure()
            }}
            maxGraphemeCount={spec.maxGraphemeCount}
            invalid={Boolean(shown)}
            errorMessage={shown ?? undefined}
            required
          >
            <TextFieldInput
              name={`${kind}-name`}
              placeholder={spec.placeholder}
              autoFocus
            />
          </TextField>
        </ContentDialog.Body>
        <DialogActions>
          <ActionButton
            type="submit"
            variant="brandSolid"
            size="medium"
            disabled={task.busy || Boolean(error)}
            loading={task.busy}
          >
            {submitLabel}
          </ActionButton>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
