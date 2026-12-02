import { IconCheckmarkFatFill } from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Checkbox, ScrollFog } from "@seed-design/react"
import {
  ChipTabsCarousel,
  ChipTabsList,
  ChipTabsRoot,
  ChipTabsTrigger,
} from "seed-design/ui/chip-tabs"

import { Type } from "@/components/kokoro/Type"
import type { TemplateFilters } from "../types"
import {
  filterGroups,
  spaceOptions,
  withFilter,
  withoutFilter,
  type SpaceFilter,
} from "./template-browse"

export function SpaceTabs({
  value,
  onChange,
}: {
  value: SpaceFilter
  onChange: (value: SpaceFilter) => void
}) {
  return (
    <ChipTabsRoot
      className="space-tabs"
      variant="neutralSolid"
      size="medium"
      value={value}
      onValueChange={(next) =>
        onChange(spaceOptions.find((entry) => entry === next) ?? "전체")
      }
    >
      <ChipTabsCarousel>
        <ScrollFog placement={["left", "right"]}>
          <ChipTabsList aria-label="공간" className="space-tabs-list">
            {spaceOptions.map((entry) => (
              <ChipTabsTrigger key={entry} value={entry}>
                {entry}
              </ChipTabsTrigger>
            ))}
          </ChipTabsList>
        </ScrollFog>
      </ChipTabsCarousel>
    </ChipTabsRoot>
  )
}

export function TemplateFilterPanel({
  id,
  filters,
  onChange,
  onReset,
}: {
  id: string
  filters: TemplateFilters
  onChange: (filters: TemplateFilters) => void
  onReset: () => void
}) {
  return (
    <section id={id} className="template-filter-panel" aria-label="템플릿 필터">
      <div className="template-filter-groups">
        {filterGroups.map(({ key, label, options }) => (
          <fieldset key={key} className="template-filter-group">
            <Type variant="label" as="legend">
              {label}
            </Type>
            {options.map((option: string) => {
              const selected: readonly string[] = filters[key]
              const checked = selected.includes(option)
              return (
                <Checkbox.Root
                  key={option}
                  size="medium"
                  variant="square"
                  checked={checked}
                  onCheckedChange={(next) =>
                    onChange(
                      next
                        ? withFilter(filters, key, option)
                        : withoutFilter(filters, key, option)
                    )
                  }
                >
                  <Checkbox.HiddenInput />
                  <Checkbox.Control>
                    <Checkbox.Indicator checked={<IconCheckmarkFatFill />} />
                  </Checkbox.Control>
                  <Checkbox.Label>{option}</Checkbox.Label>
                </Checkbox.Root>
              )
            })}
          </fieldset>
        ))}
      </div>
      <div className="template-filter-footer">
        <ActionButton
          type="button"
          variant="neutralWeak"
          size="small"
          onClick={onReset}
        >
          필터 초기화
        </ActionButton>
      </div>
    </section>
  )
}
