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

export const wipePhrase = "모두 지우기"

export function WipeDataDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => Promise<unknown>
}) {
  const [phrase, setPhrase] = useState("")
  const task = useDialogTask(open, "지우지 못했어요. 다시 시도해 주세요.", () =>
    setPhrase("")
  )
  const matches = phrase.trim() === wipePhrase

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      className="workspace-dialog"
      role="alertdialog"
    >
      <DialogForm
        onSubmit={async (event) => {
          event.preventDefault()
          if (!matches) return
          if (await task.run(onConfirm)) onOpenChange(false)
        }}
      >
        <DialogHeader
          title="모든 로컬 데이터를 지울까요?"
          description="이 브라우저에 저장한 프로젝트와 폴더와 설정과 알림을 모두 지워요. 되돌릴 수 없으니 먼저 전체 백업을 내려받아 두세요."
        />
        <ContentDialog.Body>
          <TextField
            label="확인 문구"
            size="medium"
            value={phrase}
            onValueChange={({ value }) => setPhrase(value)}
            description={`계속하려면 "${wipePhrase}"를 입력해 주세요.`}
            invalid={Boolean(task.failure)}
            errorMessage={task.failure ?? undefined}
          >
            <TextFieldInput
              name="wipe-confirmation"
              autoComplete="off"
              placeholder={wipePhrase}
            />
          </TextField>
        </ContentDialog.Body>
        <DialogActions>
          <ActionButton
            type="submit"
            variant="criticalSolid"
            size="medium"
            disabled={!matches || task.busy}
            loading={task.busy}
          >
            지우기
          </ActionButton>
        </DialogActions>
      </DialogForm>
    </Dialog>
  )
}
