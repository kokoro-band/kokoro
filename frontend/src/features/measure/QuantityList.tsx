import { Type } from "@/components/kokoro/Type"

export function QuantityList({
  values,
}: {
  values: [label: string, value: string][]
}) {
  return (
    <dl className="stat-list">
      {values.map(([label, value]) => (
        <div key={label}>
          <Type variant="description" as="dt">
            {label}
          </Type>
          <Type variant="label" as="dd" numeric>
            {value}
          </Type>
        </div>
      ))}
    </dl>
  )
}
