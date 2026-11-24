import { ContentDialog } from "@seed-design/react"
import type { KeyboardEventHandler, ReactNode } from "react"

import { Dialog, DialogHeader } from "@/components/kokoro/Dialog"

export function RenderModal({
  title,
  description,
  onClose,
  children,
  label,
  onKeyDown,
  className,
}: {
  title: string
  description?: string
  label?: string
  className?: string
  onClose: () => void
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>
  children: ReactNode
}) {
  return (
    <Dialog
      open
      size="large"
      onOpenChange={(open) => !open && onClose()}
      className={`render-modal ${className ?? ""}`}
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      <DialogHeader title={title} description={description} closable />
      <ContentDialog.Body className="render-modal-body">
        {children}
      </ContentDialog.Body>
    </Dialog>
  )
}
