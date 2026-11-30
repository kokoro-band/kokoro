import { useState } from "react"
import {
  IconCheckmarkFatFill,
  IconChevronDownLine,
  IconChevronUpLine,
  IconXmarkLine,
  IconGearLine,
  IconPlusLine,
  IconTrashcanLine,
} from "@karrotmarket/react-monochrome-icon"
import {
  ActionButton,
  Checkbox,
  ContentDialog,
  Icon,
  PrefixIcon,
  SuffixIcon,
} from "@seed-design/react"
import {
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "seed-design/ui/menu"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import "./floors.css"
import { Type } from "@/components/kokoro/Type"
import {
  maxFloorHeight,
  maxFloorNameLength,
  minFloorHeight,
} from "@/features/studio/floors"
import { withObjectParticle } from "@/features/studio/format"
import type { ProjectFloor } from "@/features/studio/types"

import { MeterField } from "./MeterField"

type Props = {
  floors: ProjectFloor[]
  activeFloorId: string
  disabled?: boolean
  onSelect: (id: string) => void
  onAdd: (options: { copyOutline: boolean }) => void
  onRename: (id: string, name: string) => void
  onMove: (id: string, delta: -1 | 1) => void
  onHeightChange: (id: string, height: number) => void
  onDelete: (id: string) => void
}

function meters(value: number) {
  return `${Number(value.toFixed(2))} m`
}

export function FloorManager({
  floors,
  activeFloorId,
  disabled = false,
  onSelect,
  onAdd,
  onRename,
  onMove,
  onHeightChange,
  onDelete,
}: Props) {
  const [open, setOpen] = useState(false)
  const [copyOutline, setCopyOutline] = useState(false)
  const activeFloor = floors.find((floor) => floor.id === activeFloorId)

  return (
    <div className="floor-control">
      <MenuRoot size="small" placement="bottom-start">
        <MenuTrigger asChild>
          <ActionButton
            variant="ghost"
            size="small"
            className="floor-trigger"
            aria-label={`편집할 층: ${activeFloor?.name ?? ""}`}
            title={
              activeFloor
                ? `바닥 높이 ${meters(activeFloor.elevation)} · 층 높이 ${meters(activeFloor.height)}`
                : undefined
            }
            disabled={disabled}
          >
            <span className="floor-name">{activeFloor?.name}</span>
            <SuffixIcon svg={<IconChevronDownLine />} />
          </ActionButton>
        </MenuTrigger>
        <MenuContent aria-label="층">
          <MenuGroup>
            {floors.map((floor) => (
              <MenuItem
                key={floor.id}
                label={floor.name}
                description={`층 높이 ${meters(floor.height)}`}
                aria-current={floor.id === activeFloorId ? "true" : undefined}
                suffixIcon={
                  floor.id === activeFloorId ? (
                    <IconCheckmarkFatFill />
                  ) : undefined
                }
                onClick={() => {
                  if (floor.id !== activeFloorId) onSelect(floor.id)
                }}
              />
            ))}
          </MenuGroup>
          <MenuGroup>
            <MenuItem
              label="층 관리"
              description="층 추가, 이름, 순서, 높이"
              prefixIcon={<IconGearLine />}
              onClick={() => setOpen(true)}
            />
          </MenuGroup>
        </MenuContent>
      </MenuRoot>

      <ContentDialog.Root open={open} onOpenChange={setOpen}>
        <ContentDialog.Backdrop />
        <ContentDialog.Positioner>
          <ContentDialog.Content className="floor-dialog">
            <ContentDialog.Header>
              <ContentDialog.Title>층 관리</ContentDialog.Title>
              <ContentDialog.Description>
                층마다 방 구조와 가구를 따로 저장해요.
              </ContentDialog.Description>
              <ContentDialog.CloseButton aria-label="층 관리 닫기">
                <Icon svg={<IconXmarkLine />} size="x5" />
              </ContentDialog.CloseButton>
            </ContentDialog.Header>
            <ContentDialog.Body>
              <ol className="floor-list">
                {[...floors].reverse().map((floor) => {
                  const index = floors.indexOf(floor)
                  return (
                    <li key={floor.id} className="floor-row">
                      <FloorName
                        floor={floor}
                        disabled={disabled}
                        onRename={(name) => onRename(floor.id, name)}
                      />
                      <MeterField
                        key={`${floor.id}:${floor.height}`}
                        label="층 높이"
                        value={floor.height}
                        min={minFloorHeight}
                        max={maxFloorHeight}
                        step={0.1}
                        precision={3}
                        disabled={disabled}
                        onCommit={(height) => onHeightChange(floor.id, height)}
                      />
                      <Type variant="caption" numeric>
                        바닥 높이 {meters(floor.elevation)}
                      </Type>
                      <div className="floor-row-actions">
                        <ActionButton
                          variant="ghost"
                          size="small"
                          layout="iconOnly"
                          aria-label={`${floor.name} 위로`}
                          disabled={disabled || index === floors.length - 1}
                          onClick={() => onMove(floor.id, 1)}
                        >
                          <Icon svg={<IconChevronUpLine />} />
                        </ActionButton>
                        <ActionButton
                          variant="ghost"
                          size="small"
                          layout="iconOnly"
                          aria-label={`${floor.name} 아래로`}
                          disabled={disabled || index === 0}
                          onClick={() => onMove(floor.id, -1)}
                        >
                          <Icon svg={<IconChevronDownLine />} />
                        </ActionButton>
                        <ActionButton
                          variant="ghost"
                          size="small"
                          layout="iconOnly"
                          aria-label={`${floor.name} 삭제`}
                          disabled={disabled || floors.length === 1}
                          onClick={() => {
                            if (
                              window.confirm(
                                `${withObjectParticle(floor.name)} 지울까요? 이 층의 구조와 가구도 함께 지워지고 실행 취소 기록이 비워져요.`
                              )
                            )
                              onDelete(floor.id)
                          }}
                        >
                          <Icon svg={<IconTrashcanLine />} />
                        </ActionButton>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </ContentDialog.Body>
            <ContentDialog.Footer className="floor-dialog-footer">
              <Checkbox.Root
                size="medium"
                checked={copyOutline}
                onCheckedChange={(checked) => setCopyOutline(checked)}
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control size="medium" tone="brand">
                  <Checkbox.Indicator checked={<IconCheckmarkFatFill />} />
                </Checkbox.Control>
                <Checkbox.Label>지금 층의 방 구조 복사</Checkbox.Label>
              </Checkbox.Root>
              <ActionButton
                variant="neutralSolid"
                size="medium"
                disabled={disabled}
                onClick={() => onAdd({ copyOutline })}
              >
                <PrefixIcon svg={<IconPlusLine />} />층 추가
              </ActionButton>
            </ContentDialog.Footer>
          </ContentDialog.Content>
        </ContentDialog.Positioner>
      </ContentDialog.Root>
    </div>
  )
}

function FloorName({
  floor,
  disabled,
  onRename,
}: {
  floor: ProjectFloor
  disabled: boolean
  onRename: (name: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    if (draft.trim() && draft.trim() !== floor.name) onRename(draft)
  }
  return (
    <TextField
      label="이름"
      size="medium"
      disabled={disabled}
      value={draft ?? floor.name}
      onValueChange={({ value }) => setDraft(value)}
    >
      <TextFieldInput
        maxLength={maxFloorNameLength}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit()
          if (event.key === "Escape") setDraft(null)
        }}
      />
    </TextField>
  )
}
