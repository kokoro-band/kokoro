import { Type } from "@/components/kokoro/Type"
import {
  shortcutCombos,
  shortcutGroups,
  shortcuts,
  type ShortcutId,
} from "@/features/studio/shortcuts"

const shortcutIds = Object.keys(shortcuts) as ShortcutId[]

export function ShortcutTable() {
  return (
    <div className="guide-shortcuts">
      {shortcutGroups.map((group) => (
        <section
          key={group.id}
          className="shortcut-group"
          aria-labelledby={`guide-shortcut-group-${group.id}`}
        >
          <Type
            variant="heading"
            as="h3"
            id={`guide-shortcut-group-${group.id}`}
          >
            {group.label}
          </Type>
          <dl className="shortcut-list">
            {shortcutIds
              .filter((id) => shortcuts[id].group === group.id)
              .map((id) => (
                <div key={id} className="shortcut-row">
                  <Type variant="description" as="dt">
                    {shortcuts[id].label}
                  </Type>
                  <dd className="shortcut-keys">
                    {shortcutCombos(id).map((combo, index) => (
                      <span key={combo.join()} className="shortcut-combo">
                        {index > 0 && (
                          <Type variant="caption" aria-hidden="true">
                            /
                          </Type>
                        )}
                        {combo.map((key) => (
                          <kbd key={key} className="shortcut-key">
                            <Type variant="caption" color="fg.neutral">
                              {key}
                            </Type>
                          </kbd>
                        ))}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </div>
  )
}
