import { useState } from "react"
import {
  TabsContent,
  TabsList,
  TabsRoot,
  TabsTrigger,
} from "seed-design/ui/tabs"

import type { Project } from "@/features/studio/types"

import { EstimateDocument } from "./EstimateDocument"
import { SpecificationDocument } from "./SpecificationDocument"

const tabs = ["estimate", "specification"] as const
type SummaryTab = (typeof tabs)[number]

function isSummaryTab(value: string): value is SummaryTab {
  return tabs.some((tab) => tab === value)
}

export function SummaryTabs(props: {
  project: Project
  onEnterRoom: (index: number) => void
  onStartArranging: () => void
  onOpenStructure: () => void
}) {
  const [tab, setTab] = useState<SummaryTab>("estimate")
  const [includeVat, setIncludeVat] = useState(false)

  return (
    <TabsRoot
      className="summary-tabs"
      value={tab}
      onValueChange={(value) => {
        if (isSummaryTab(value)) setTab(value)
      }}
      size="medium"
      triggerLayout="hug"
    >
      <div className="summary-tabs-bar">
        <TabsList aria-label="내역 문서">
          <TabsTrigger value="estimate">견적서</TabsTrigger>
          <TabsTrigger value="specification">시방서</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="estimate" className="doc-panel">
        <EstimateDocument
          project={props.project}
          includeVat={includeVat}
          onIncludeVatChange={setIncludeVat}
          onEnterRoom={props.onEnterRoom}
          onStartArranging={props.onStartArranging}
          onOpenStructure={props.onOpenStructure}
        />
      </TabsContent>
      <TabsContent value="specification" className="doc-panel">
        <SpecificationDocument project={props.project} />
      </TabsContent>
    </TabsRoot>
  )
}
