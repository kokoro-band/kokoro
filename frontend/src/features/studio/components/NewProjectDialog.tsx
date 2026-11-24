import { useState } from "react"
import { ActionButton, ContentDialog } from "@seed-design/react"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import {
  Dialog,
  DialogActions,
  DialogForm,
  DialogHeader,
} from "@/components/kokoro/Dialog"
import {
  maxProjectNameGraphemes,
  maxProjectNameLength,
  projectNameError,
} from "../input-limits"

export function NewProjectDialog({
  open,
  onOpenChange,
  busy,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  onSubmit: (name: string) => Promise<boolean>
}) {
  const [name, setName] = useState("")
  const error = projectNameError(name.trim())

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogForm
        onSubmit={async (event) => {
          event.preventDefault()
          if (busy || error) return
          if (await onSubmit(name)) {
            setName("")
            onOpenChange(false)
          }
        }}
      >
        <DialogHeader
          title="새 프로젝트"
          description="이름을 정하면 바로 집 구조를 잡을 수 있어요."
          closable
        />
        <ContentDialog.Body>
          <TextField
            label="프로젝트 이름"
            size="medium"
            value={name}
            onValueChange={({ value }) => setName(value)}
            maxGraphemeCount={maxProjectNameGraphemes}
            invalid={Boolean(name && error)}
            errorMessage={name ? error : undefined}
            required
          >
            <TextFieldInput
              name="project-name"
              maxLength={maxProjectNameLength}
              placeholder="예: 우리 집 거실"
              autoFocus
            />
          </TextField>
        </ContentDialog.Body>
        <DialogActions>
          <ActionButton
            type="submit"
            variant="brandSolid"
            size="medium"
            disabled={busy || Boolean(error)}
            loading={busy}
          >
            만들기
          </ActionButton>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
