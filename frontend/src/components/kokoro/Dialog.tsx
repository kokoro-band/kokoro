import type { ComponentProps, FormHTMLAttributes, ReactNode } from "react"
import { IconXmarkLine } from "@karrotmarket/react-monochrome-icon"
import {
  ActionButton,
  ContentDialog,
  Icon,
  ResponsivePair,
} from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"

type ContentProps = ComponentProps<typeof ContentDialog.Content>

export function Dialog({
  children,
  className,
  role,
  onKeyDown,
  "aria-label": ariaLabel,
  ...root
}: Omit<ComponentProps<typeof ContentDialog.Root>, "children"> &
  Pick<ContentProps, "className" | "role" | "onKeyDown" | "aria-label"> & {
    children: ReactNode
  }) {
  return (
    <ContentDialog.Root {...root}>
      <ContentDialog.Backdrop />
      <ContentDialog.Positioner>
        <ContentDialog.Content
          className={className}
          role={role}
          onKeyDown={onKeyDown}
          aria-label={ariaLabel}
        >
          {children}
        </ContentDialog.Content>
      </ContentDialog.Positioner>
    </ContentDialog.Root>
  )
}

export function DialogHeader({
  title,
  description,
  closable = false,
}: {
  title: ReactNode
  description?: ReactNode
  closable?: boolean
}) {
  return (
    <ContentDialog.Header>
      <ContentDialog.Title>{title}</ContentDialog.Title>
      {description && (
        <ContentDialog.Description>{description}</ContentDialog.Description>
      )}
      {closable && (
        <ContentDialog.CloseButton type="button" aria-label="닫기">
          <Icon svg={<IconXmarkLine />} size="x5" />
        </ContentDialog.CloseButton>
      )}
    </ContentDialog.Header>
  )
}

export function DialogActions({
  children,
  cancelLabel = "취소",
}: {
  children: ReactNode
  cancelLabel?: string
}) {
  return (
    <ContentDialog.Footer>
      <ResponsivePair gap="x2">
        <ContentDialog.Action asChild>
          <ActionButton type="button" variant="neutralWeak" size="medium">
            {cancelLabel}
          </ActionButton>
        </ContentDialog.Action>
        {children}
      </ResponsivePair>
    </ContentDialog.Footer>
  )
}

export function DialogForm(
  props: Omit<FormHTMLAttributes<HTMLFormElement>, "className">
) {
  return <form noValidate {...props} className="dialog-form" />
}

export function DialogError({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="dialog-error">
      <Callout tone="critical" description={children} />
    </div>
  )
}
