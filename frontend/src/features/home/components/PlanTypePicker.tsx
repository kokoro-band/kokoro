import { useMemo, useState, type FormEvent } from "react"
import {
  ActionButton,
  ContentDialog,
  RadioGroup,
  RadioGroupField,
} from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "seed-design/ui/segmented-control"
import { ToggleButton } from "seed-design/ui/toggle-button"

import { Dialog, DialogForm, DialogHeader } from "@/components/kokoro/Dialog"
import { Type } from "@/components/kokoro/Type"
import { roomArea } from "@/features/studio/house-navigation"
import { projectNameError } from "@/features/studio/input-limits"
import type { RoomModel } from "@/features/studio/types"
import { PlanThumbnail } from "../PlanThumbnail"
import {
  formatArea,
  planTypeById,
  planTypeRoom,
  planTypes,
} from "../plan-types"
import type { PlanType, PlanVariant } from "../types"
import { ProjectNameField } from "./ProjectNameField"
import { useStartProject } from "./use-start-project"

const variantLabels: Record<PlanVariant, string> = {
  basic: "기본형",
  expanded: "확장형",
}

const groups = [...new Set(planTypes.map((plan) => plan.propertyType))].map(
  (propertyType) => ({
    propertyType,
    plans: planTypes.filter((plan) => plan.propertyType === propertyType),
  })
)

const defaultPlanId = "apartment-84a"

function planLabel(plan: PlanType, variant: PlanVariant) {
  const base = plan.propertyType === "아파트" ? plan.code : plan.name
  return `${base} ${variantLabels[variant]}`
}

function totalArea(room: RoomModel) {
  return (
    Math.round(
      room.rooms.reduce((sum, entry) => sum + roomArea(entry), 0) * 10
    ) / 10
  )
}

function balconyArea(room: RoomModel) {
  const area = room.rooms
    .filter((entry) => entry.name === "발코니")
    .reduce((sum, entry) => sum + roomArea(entry), 0)
  return Math.round(area * 10) / 10
}

function AreaRow({ label, children }: { label: string; children: string }) {
  return (
    <tr>
      <th scope="row">
        <Type variant="caption">{label}</Type>
      </th>
      <td>
        <Type variant="label" numeric>
          {children}
        </Type>
      </td>
    </tr>
  )
}

function areaText(squareMeters: number) {
  return `${squareMeters}㎡ · ${formatArea(squareMeters).pyeong}평`
}

export function PlanTypePicker({
  open,
  initialPlanTypeId,
  onClose,
}: {
  open: boolean
  initialPlanTypeId?: string
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="large"
      className="home-dialog plan-picker"
    >
      {open && (
        <PlanPickerBody
          key={initialPlanTypeId ?? ""}
          initialPlanTypeId={initialPlanTypeId}
        />
      )}
    </Dialog>
  )
}

function PlanPickerBody({
  initialPlanTypeId,
}: {
  initialPlanTypeId: string | undefined
}) {
  const [planId, setPlanId] = useState(
    initialPlanTypeId && planTypeById(initialPlanTypeId)
      ? initialPlanTypeId
      : defaultPlanId
  )
  const [variant, setVariant] = useState<PlanVariant>("expanded")
  const [mirrorX, setMirrorX] = useState(false)
  const [mirrorZ, setMirrorZ] = useState(false)
  const [typedName, setTypedName] = useState<string | null>(null)
  const { busy, start } = useStartProject()

  const plan = planTypeById(planId) ?? planTypes[0]
  const label = planLabel(plan, variant)
  const name = typedName ?? label
  const error = projectNameError(name)

  const { room, interior, balcony } = useMemo(() => {
    const transformed = planTypeRoom(plan, { variant, mirrorX, mirrorZ })
    const basic = planTypeRoom(plan, {
      variant: "basic",
      mirrorX: false,
      mirrorZ: false,
    })
    const balcony = balconyArea(basic)
    const total = totalArea(transformed)
    return {
      room: transformed,
      balcony,
      interior:
        variant === "expanded"
          ? total
          : Math.round((total - balcony) * 10) / 10,
    }
  }, [plan, variant, mirrorX, mirrorZ])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (error) return
    void start({
      name: name.trim(),
      room: planTypeRoom(plan, { variant, mirrorX, mirrorZ }),
      furniture: [],
      origin: { kind: "planType", planTypeId: plan.id, label },
    })
  }

  return (
    <DialogForm onSubmit={submit}>
      <DialogHeader
        title="평면 유형으로 시작"
        description="고른 평면으로 새 프로젝트를 만들어요. 기존 프로젝트는 바뀌지 않아요."
        closable
      />
      <ContentDialog.Body className="plan-picker-body">
        <RadioGroupField.Root
          value={plan.id}
          onValueChange={setPlanId}
          aria-label="평면 유형"
        >
          <RadioGroup.Root className="plan-picker-list">
            {groups.map(({ propertyType, plans }) => (
              <fieldset key={propertyType} className="plan-picker-group">
                <Type variant="label" as="legend">
                  {propertyType}
                </Type>
                {plans.map((entry) => (
                  <RadioGroup.Item
                    key={entry.id}
                    value={entry.id}
                    size="medium"
                    className="plan-option"
                  >
                    <RadioGroup.ItemHiddenInput name="plan-type" />
                    <RadioGroup.ItemControl>
                      <RadioGroup.ItemIndicator />
                    </RadioGroup.ItemControl>
                    <span className="plan-option-text">
                      <Type variant="label" as="span">
                        {entry.propertyType === "아파트"
                          ? `${entry.code} · ${entry.name}`
                          : entry.name}
                      </Type>
                      <Type variant="caption" as="span">
                        방 {entry.roomCount} · 욕실 {entry.bathroomCount}개 ·
                        전용 {entry.exclusiveSquareMeters}㎡
                      </Type>
                    </span>
                  </RadioGroup.Item>
                ))}
              </fieldset>
            ))}
          </RadioGroup.Root>
        </RadioGroupField.Root>
        <div className="plan-picker-detail">
          <div className="plan-picker-preview">
            <PlanThumbnail room={room} furniture={[]} title={`${label} 평면`} />
          </div>
          <Type variant="description" as="p">
            {plan.description}
          </Type>
          <div className="plan-picker-controls">
            <SegmentedControl
              aria-label="발코니 확장"
              value={variant}
              onValueChange={(value) =>
                setVariant(value === "basic" ? "basic" : "expanded")
              }
            >
              <SegmentedControlItem value="basic">기본형</SegmentedControlItem>
              <SegmentedControlItem value="expanded">
                확장형
              </SegmentedControlItem>
            </SegmentedControl>
            <div
              className="plan-picker-mirror"
              role="group"
              aria-label="평면 반전"
            >
              <ToggleButton
                asChild
                variant="neutralWeak"
                size="small"
                pressed={mirrorX}
                onPressedChange={setMirrorX}
              >
                {/* SEED Toggle has no type, so it would submit the form. */}
                <button type="button">좌우 반전</button>
              </ToggleButton>
              <ToggleButton
                asChild
                variant="neutralWeak"
                size="small"
                pressed={mirrorZ}
                onPressedChange={setMirrorZ}
              >
                {/* SEED Toggle has no type, so it would submit the form. */}
                <button type="button">상하 반전</button>
              </ToggleButton>
            </div>
          </div>
          <table className="plan-area-table">
            <caption className="sr-only">{label} 면적</caption>
            <tbody>
              <AreaRow label="전용 면적">
                {areaText(plan.exclusiveSquareMeters)}
              </AreaRow>
              <AreaRow label="공급 면적">
                {areaText(plan.supplySquareMeters)}
              </AreaRow>
              <AreaRow label="실내 면적">{areaText(interior)}</AreaRow>
              <AreaRow label="발코니">
                {balcony === 0
                  ? "없음"
                  : variant === "expanded"
                    ? `${balcony}㎡ 확장해 실내에 포함`
                    : `${balcony}㎡ 별도`}
              </AreaRow>
            </tbody>
          </table>
          <Callout
            tone="neutral"
            description="대표 평면 유형이에요. 실제 집과 다를 수 있으니 구조 화면에서 치수를 맞춰 주세요."
          />
          <ProjectNameField value={name} onChange={setTypedName} />
        </div>
      </ContentDialog.Body>
      <ContentDialog.Footer>
        <ActionButton
          type="submit"
          variant="brandSolid"
          size="medium"
          disabled={busy || Boolean(error)}
          loading={busy}
        >
          이 평면으로 시작하기
        </ActionButton>
      </ContentDialog.Footer>
    </DialogForm>
  )
}
