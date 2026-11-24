import type { DesignTemplate } from "../home/types"

export function templatePreviewKey(template: DesignTemplate) {
  return `orbit-v1:${template.id}`
}
