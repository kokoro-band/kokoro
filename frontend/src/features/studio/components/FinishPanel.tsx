import { RadioGroupField, RadioSelectBox } from "@seed-design/react"
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectRoot,
  SelectTrigger,
} from "seed-design/ui/select"

import { Type } from "@/components/kokoro/Type"
import { finishCatalog } from "@/features/studio/finish-data"
import { formatPrice } from "@/features/studio/format"
import type { FinishItem, FinishKind, RoomLabel } from "@/features/studio/types"

const houseScope = "house"
const kinds = [
  { kind: "floor", label: "바닥" },
  { kind: "wall", label: "벽" },
] as const

function scopeValue(
  rooms: RoomLabel[],
  target: number | null,
  kind: FinishKind
) {
  const scoped = target === null ? rooms : [rooms[target]]
  const values = new Set(scoped.map((entry) => entry?.finish?.[kind] ?? ""))
  return values.size === 1 ? [...values][0] : ""
}

function Swatch({ item }: { item: FinishItem }) {
  return (
    <span
      aria-hidden
      className="finish-swatch"
      data-pattern={item.pattern?.type ?? "solid"}
      style={{ backgroundColor: item.color }}
    />
  )
}

export function FinishPanel({
  rooms,
  roomIndex,
  disabled = false,
  onChange,
  onScopeChange,
}: {
  rooms: RoomLabel[]
  roomIndex: number | null
  disabled?: boolean
  onChange: (
    target: number | null,
    kind: FinishKind,
    finishId: string | null
  ) => void
  onScopeChange: (index: number | null) => void
}) {
  const target =
    roomIndex !== null && roomIndex < rooms.length ? roomIndex : null

  return (
    <div className="panel-body finish-panel">
      <SelectRoot
        label="적용 범위"
        value={[target === null ? houseScope : String(target)]}
        onValueChange={([value]) =>
          onScopeChange(!value || value === houseScope ? null : Number(value))
        }
        size="medium"
        hiddenSelectProps={{ "aria-label": "마감재 적용 범위" }}
      >
        <SelectTrigger />
        <SelectContent>
          <SelectGroup>
            <SelectItem value={houseScope} label="집 전체" />
            {rooms.map((entry, index) => (
              <SelectItem
                key={`${entry.name}-${index}`}
                value={String(index)}
                label={entry.name}
              />
            ))}
          </SelectGroup>
        </SelectContent>
      </SelectRoot>
      <Type variant="caption" as="p" className="finish-note">
        가격은 1㎡당 예시 가격이에요. 실제 시공 견적과 다를 수 있어요.
      </Type>
      {kinds.map(({ kind, label }) => (
        <RadioGroupField.Root
          key={kind}
          className="finish-group"
          value={scopeValue(rooms, target, kind)}
          disabled={disabled}
          onValueChange={(value) => onChange(target, kind, value || null)}
        >
          <RadioGroupField.Header>
            <RadioGroupField.Label>{label} 마감재</RadioGroupField.Label>
          </RadioGroupField.Header>
          <RadioSelectBox.Group columns={1} className="finish-grid">
            <RadioSelectBox.Item value="">
              <RadioSelectBox.HiddenInput aria-label={`${label} 기본 마감`} />
              <RadioSelectBox.Trigger>
                <RadioSelectBox.Content>
                  <span
                    aria-hidden
                    className="finish-swatch"
                    data-pattern="none"
                  />
                  <RadioSelectBox.Body>
                    <RadioSelectBox.Label>기본 마감</RadioSelectBox.Label>
                    <RadioSelectBox.Description>
                      견적 제외
                    </RadioSelectBox.Description>{" "}
                  </RadioSelectBox.Body>
                </RadioSelectBox.Content>
              </RadioSelectBox.Trigger>
            </RadioSelectBox.Item>
            {finishCatalog
              .filter((item) => item.kind === kind)
              .map((item) => (
                <RadioSelectBox.Item key={item.id} value={item.id}>
                  <RadioSelectBox.HiddenInput
                    aria-label={`${item.name}, 1㎡당 예시 ${formatPrice(item.price)}`}
                  />
                  <RadioSelectBox.Trigger>
                    <RadioSelectBox.Content>
                      <Swatch item={item} />
                      <RadioSelectBox.Body>
                        <RadioSelectBox.Label>{item.name}</RadioSelectBox.Label>
                        <RadioSelectBox.Description>
                          ㎡당 {formatPrice(item.price)}
                        </RadioSelectBox.Description>{" "}
                      </RadioSelectBox.Body>
                    </RadioSelectBox.Content>
                  </RadioSelectBox.Trigger>
                </RadioSelectBox.Item>
              ))}
          </RadioSelectBox.Group>
        </RadioGroupField.Root>
      ))}
    </div>
  )
}
