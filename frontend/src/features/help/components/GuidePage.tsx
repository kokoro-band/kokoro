import { useEffect, useMemo, useState } from "react"
import { ActionButton } from "@seed-design/react"

import { PageHeader } from "@/components/kokoro/PageHeader"
import { SearchField } from "@/components/kokoro/SearchField"
import { Type } from "@/components/kokoro/Type"
import { prefersLessMotion } from "@/features/settings/preferences"
import { shortcuts } from "@/features/studio/shortcuts"
import { routeHref } from "@/lib/hash-route"

import { supportUrl } from "../support"
import { guideSections, type GuideSection } from "../guide-sections"
import { ShortcutTable } from "./ShortcutTable"

function searchText(section: GuideSection) {
  return [
    section.title,
    section.summary,
    ...section.blocks.flatMap((block) => [
      block.heading ?? "",
      ...(block.paragraphs ?? []),
      ...(block.bullets ?? []),
    ]),
    ...(section.keywords ?? []),
    ...(section.showShortcuts
      ? Object.values(shortcuts).map((shortcut) => shortcut.label)
      : []),
  ]
    .join(" ")
    .toLocaleLowerCase("ko")
}

const indexed = guideSections.map((section) => ({
  section,
  text: searchText(section),
}))

export function GuidePage({ sectionId }: { sectionId: string | null }) {
  const [query, setQuery] = useState("")
  const sections = useMemo(() => {
    const words = query.trim().toLocaleLowerCase("ko").split(/\s+/)
    return indexed
      .filter(({ text }) => words.every((word) => text.includes(word)))
      .map(({ section }) => section)
  }, [query])

  useEffect(
    function scrollToLinkedSection() {
      if (!sectionId) return
      const target = document.getElementById(`guide-${sectionId}`)
      if (!target) return
      target.scrollIntoView({
        block: "start",
        behavior: prefersLessMotion() ? "auto" : "smooth",
      })
      target.focus({ preventScroll: true })
    },
    [sectionId]
  )

  return (
    <div className="home-page guide-page">
      <PageHeader
        title="사용 가이드"
        description="코코로에서 지금 할 수 있는 일과 아직 준비 중인 일을 정리했어요."
      />
      <SearchField
        className="guide-search"
        label="가이드 검색"
        placeholder="예: 백업, VR, 단축키"
        value={query}
        onValueChange={setQuery}
      />
      <div className="guide-layout">
        <nav className="guide-toc" aria-label="가이드 목차">
          <ul>
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={routeHref({ name: "guide", sectionId: section.id })}
                  aria-current={
                    section.id === sectionId ? "location" : undefined
                  }
                >
                  <Type variant="label" as="span">
                    {section.title}
                  </Type>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="guide-sections">
          {sections.length === 0 ? (
            <div className="guide-empty" role="status">
              <Type variant="heading" as="p">
                찾는 내용이 없어요
              </Type>
              <Type variant="description" as="p">
                다른 단어로 찾거나 아래 문의하기로 알려 주세요.
              </Type>
              <ActionButton asChild variant="neutralWeak" size="small">
                <a href={supportUrl} target="_blank" rel="noreferrer">
                  문의하기
                </a>
              </ActionButton>
            </div>
          ) : (
            sections.map((section) => (
              <GuideArticle key={section.id} section={section} />
            ))
          )}
        </div>
      </div>
    </div>
  )
}

function GuideArticle({ section }: { section: GuideSection }) {
  const headingId = `guide-${section.id}-title`
  return (
    <section
      id={`guide-${section.id}`}
      className="guide-section"
      aria-labelledby={headingId}
      tabIndex={-1}
    >
      <div className="guide-section-head">
        <Type variant="title" as="h2" id={headingId}>
          <a
            className="guide-anchor"
            href={routeHref({ name: "guide", sectionId: section.id })}
          >
            {section.title}
          </a>
        </Type>
        <Type variant="description" as="p">
          {section.summary}
        </Type>
      </div>
      {section.blocks.map((block, index) => (
        <div key={block.heading ?? index} className="guide-block">
          {block.heading && (
            <Type variant="heading" as="h3">
              {block.heading}
            </Type>
          )}
          {block.paragraphs?.map((paragraph) => (
            <Type key={paragraph} variant="body" as="p">
              {paragraph}
            </Type>
          ))}
          {block.bullets && (
            <ul className="guide-bullets">
              {block.bullets.map((bullet) => (
                <li key={bullet}>
                  <Type variant="body" as="span">
                    {bullet}
                  </Type>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {section.showShortcuts && <ShortcutTable />}
      {section.links && (
        <div className="guide-links">
          {section.links.map((link) => (
            <ActionButton
              key={link.label}
              asChild
              variant="neutralOutline"
              size="small"
            >
              <a href={routeHref(link.route)}>{link.label}</a>
            </ActionButton>
          ))}
        </div>
      )}
    </section>
  )
}
