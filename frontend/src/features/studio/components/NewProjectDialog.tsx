import { useState, type SubmitEvent } from "react"
import { IconXmarkLine } from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Dialog, Icon, ResponsivePair } from "@seed-design/react"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"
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

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || error) return
    if (await onSubmit(name)) {
      setName("")
      onOpenChange(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content className="new-project-dialog">
          <form onSubmit={(event) => void submit(event)}>
            <Dialog.Header>
              <Dialog.Title>새 프로젝트</Dialog.Title>
              <Dialog.Description>
                이름을 정하면 바로 집 구조를 잡을 수 있어요.
              </Dialog.Description>
              <Dialog.CloseButton aria-label="닫기">
                <Icon svg={<IconXmarkLine />} size="x5" />
              </Dialog.CloseButton>
            </Dialog.Header>
            <Dialog.Body>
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
            </Dialog.Body>
            <Dialog.Footer>
              <ResponsivePair gap="x2">
                <Dialog.Action asChild>
                  <ActionButton
                    type="button"
                    variant="neutralWeak"
                    size="medium"
                  >
                    취소
                  </ActionButton>
                </Dialog.Action>
                <ActionButton
                  type="submit"
                  variant="brandSolid"
                  size="medium"
                  disabled={busy || Boolean(error)}
                  loading={busy}
                >
                  만들기
                </ActionButton>
              </ResponsivePair>
            </Dialog.Footer>
          </form>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  )
}
