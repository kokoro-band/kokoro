import { Badge } from "@seed-design/react"

import { PageHeader } from "@/components/kokoro/PageHeader"
import { Type } from "@/components/kokoro/Type"

import { updates, type UpdateTag } from "../updates"

const tagTone = {
  "새 기능": "brand",
  개선: "informative",
  수정: "neutral",
} as const satisfies Record<UpdateTag, string>

const dateFormat = new Intl.DateTimeFormat("ko", {
  year: "numeric",
  month: "long",
  day: "numeric",
})

export function UpdatesPage() {
  return (
    <div className="home-page updates-page">
      <PageHeader
        title="업데이트 소식"
        description="코코로에 새로 들어간 기능과 고친 문제를 최신순으로 알려 드려요."
      />
      <ol className="updates-list">
        {updates.map((entry) => (
          <li key={entry.id}>
            <article
              className="updates-entry"
              aria-labelledby={`update-${entry.id}`}
            >
              <div className="updates-entry-meta">
                <time dateTime={entry.date}>
                  <Type variant="caption" as="span">
                    {dateFormat.format(new Date(`${entry.date}T00:00:00`))}
                  </Type>
                </time>
                <div className="updates-tags">
                  {entry.tags.map((tag) => (
                    <Badge
                      key={tag}
                      tone={tagTone[tag]}
                      variant="weak"
                      size="medium"
                    >
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>
              <Type variant="title" as="h2" id={`update-${entry.id}`}>
                {entry.title}
              </Type>
              <ul className="guide-bullets">
                {entry.items.map((item) => (
                  <li key={item}>
                    <Type variant="body" as="span">
                      {item}
                    </Type>
                  </li>
                ))}
              </ul>
            </article>
          </li>
        ))}
      </ol>
    </div>
  )
}
