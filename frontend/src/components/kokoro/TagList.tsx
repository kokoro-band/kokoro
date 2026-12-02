import { Badge } from "@seed-design/react"

export function TagList({
  label,
  tags,
  tone = "neutral",
}: {
  label: string
  tags: readonly string[]
  tone?: "neutral" | "brand"
}) {
  return (
    <ul className="tag-list" aria-label={label}>
      {tags.map((tag) => (
        <li key={tag}>
          <Badge
            size="large"
            variant={tone === "neutral" ? "outline" : "weak"}
            tone={tone}
          >
            {tag}
          </Badge>
        </li>
      ))}
    </ul>
  )
}
