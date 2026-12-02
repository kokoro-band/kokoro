import { ActionButton, ContentDialog } from "@seed-design/react"

import {
  Dialog,
  DialogActions,
  DialogError,
  DialogHeader,
} from "@/components/kokoro/Dialog"
import { useDialogTask } from "@/components/kokoro/use-dialog-task"

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => Promise<unknown>
}) {
  const task = useDialogTask(open, "처리하지 못했어요. 다시 시도해 주세요.")

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      className="workspace-dialog"
      role="alertdialog"
    >
      <DialogHeader title={title} description={description} />
      {task.failure && (
        <ContentDialog.Body>
          <DialogError>{task.failure}</DialogError>
        </ContentDialog.Body>
      )}
      <DialogActions>
        <ActionButton
          type="button"
          variant={destructive ? "criticalSolid" : "brandSolid"}
          size="medium"
          loading={task.busy}
          disabled={task.busy}
          onClick={async () => {
            if (await task.run(onConfirm)) onOpenChange(false)
          }}
        >
          {confirmLabel}
        </ActionButton>
      </DialogActions>
    </Dialog>
  )
}
