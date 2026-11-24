import { useState } from "react"
import {
  IconSlider2HorizontalLine,
  IconXmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Chip, PrefixIcon } from "@seed-design/react"
import { ResultSection } from "seed-design/ui/result-section"

import { PageHeader } from "@/components/kokoro/PageHeader"
import { SearchField } from "@/components/kokoro/SearchField"
import { SelectField } from "@/components/kokoro/SelectField"
import { Type } from "@/components/kokoro/Type"
import { navigate, type Route } from "@/lib/hash-route"
import { designTemplates, searchTemplates, templateById } from "../templates"
import {
  emptyTemplateFilters,
  type TemplateFilters,
  type TemplateSort,
} from "../types"
import { TemplateCard } from "./TemplateCard"
import { TemplateDetailDialog } from "./TemplateDetailDialog"
import { SpaceTabs, TemplateFilterPanel } from "./TemplateFilterPanel"
import {
  activeFilters,
  templateSortOptions,
  withoutFilter,
  type SpaceFilter,
} from "./template-browse"

export function TemplatesPage({
  route,
}: {
  route: Extract<Route, { name: "templates" }>
}) {
  const [query, setQuery] = useState("")
  const [filters, setFilters] = useState<TemplateFilters>(emptyTemplateFilters)
  const [space, setSpace] = useState<SpaceFilter>("전체")
  const [sort, setSort] = useState<TemplateSort>("recommended")
  const [filtersOpen, setFiltersOpen] = useState(false)

  const results = searchTemplates(designTemplates, {
    query,
    filters,
    space,
    sort,
  })
  const active = activeFilters(filters)
  const detail = route.templateId ? templateById(route.templateId) : undefined

  function resetAll() {
    setQuery("")
    setFilters(emptyTemplateFilters)
    setSpace("전체")
  }

  return (
    <div className="home-page templates-page">
      <PageHeader
        title="템플릿"
        description="코코로가 고른 예시 구성이에요. 적용하면 새 프로젝트로 만들어요. 기존 프로젝트는 바뀌지 않아요."
      />
      <div className="templates-toolbar">
        <SearchField
          className="templates-search"
          label="템플릿 검색"
          placeholder="제목, 스타일, 가족형태로 검색"
          slashShortcut
          value={query}
          onValueChange={setQuery}
        />
        <ActionButton
          type="button"
          variant={active.length ? "neutralSolid" : "neutralWeak"}
          size="medium"
          aria-expanded={filtersOpen}
          aria-controls="template-filter-panel"
          aria-label={
            active.length ? `필터 ${active.length}개 적용됨` : undefined
          }
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <PrefixIcon svg={<IconSlider2HorizontalLine />} />
          {active.length ? `필터 ${active.length}` : "필터"}
        </ActionButton>
      </div>
      {filtersOpen && (
        <TemplateFilterPanel
          id="template-filter-panel"
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters(emptyTemplateFilters)}
        />
      )}
      {active.length > 0 && (
        <ul className="active-filters" aria-label="적용한 필터">
          {active.map(({ key, value }) => (
            <li key={`${key}-${value}`}>
              <Chip.Root
                type="button"
                variant="solid"
                size="small"
                aria-label={`${value} 필터 해제`}
                onClick={() => setFilters(withoutFilter(filters, key, value))}
              >
                <Chip.Label>{value}</Chip.Label>
                <Chip.SuffixIcon>
                  <IconXmarkLine />
                </Chip.SuffixIcon>
              </Chip.Root>
            </li>
          ))}
        </ul>
      )}
      <div className="templates-browse-bar">
        <SpaceTabs value={space} onChange={setSpace} />
        <SelectField
          label="정렬"
          showLabel={false}
          value={sort}
          options={templateSortOptions}
          onValueChange={setSort}
        />
      </div>
      <Type variant="caption" as="p" role="status" numeric>
        템플릿 {results.length}개
      </Type>
      <Type variant="title" as="h2" className="sr-only">
        템플릿 목록
      </Type>
      {results.length ? (
        <ul className="template-grid">
          {results.map((template) => (
            <li key={template.id}>
              <TemplateCard template={template} />
            </li>
          ))}
        </ul>
      ) : (
        <ResultSection
          className="empty-state"
          title="조건에 맞는 템플릿이 없어요"
          description="검색어를 줄이거나 필터를 풀어 보세요."
          primaryActionProps={{ children: "조건 초기화", onClick: resetAll }}
        />
      )}
      <TemplateDetailDialog
        template={detail}
        onClose={() =>
          navigate({ name: "templates", templateId: null }, { replace: true })
        }
      />
    </div>
  )
}
