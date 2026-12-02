import {
  IconBellLine,
  IconCheckmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import {
  ActionButton,
  Icon,
  NotificationBadge,
  NotificationBadgePositioner,
} from "@seed-design/react"
import {
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "seed-design/ui/menu"

import { formatRelativeTime } from "@/features/home/components/relative-time"
import { navigate } from "@/lib/hash-route"

import { markAllActivityRead, useActivityLog } from "../activity-log"

const shownEntries = 20

export function ActivityBell() {
  const { entries, unread } = useActivityLog()
  const label = unread ? `알림, 읽지 않은 알림 ${unread}개` : "알림"

  return (
    <MenuRoot size="small" placement="bottom-end">
      <MenuTrigger asChild>
        <ActionButton
          type="button"
          variant="ghost"
          size="small"
          layout="iconOnly"
          className="activity-bell"
          aria-label={label}
          title="알림"
        >
          <Icon svg={<IconBellLine />} />
          {unread > 0 && (
            <NotificationBadgePositioner attach="icon">
              <NotificationBadge size="large" aria-hidden="true">
                {unread > 99 ? "99+" : unread}
              </NotificationBadge>
            </NotificationBadgePositioner>
          )}
        </ActionButton>
      </MenuTrigger>
      <MenuContent className="activity-menu">
        <MenuGroup>
          <MenuGroupLabel>이 브라우저의 알림</MenuGroupLabel>
          {entries.length === 0 ? (
            <MenuItem
              disabled
              label="아직 알림이 없어요."
              description="프로젝트를 만들거나 정리하면 여기에 남아요."
            />
          ) : (
            entries.slice(0, shownEntries).map((entry) => (
              <MenuItem
                key={entry.id}
                className="activity-item"
                data-unread={entry.read ? undefined : "true"}
                label={entry.message}
                description={formatRelativeTime(entry.at)}
                disabled={!entry.projectId || entry.kind === "delete"}
                onClick={() => {
                  if (entry.projectId)
                    navigate({ name: "project", projectId: entry.projectId })
                }}
              />
            ))
          )}
        </MenuGroup>
        {unread > 0 && (
          <MenuGroup>
            <MenuItem
              label="모두 읽음"
              prefixIcon={<IconCheckmarkLine />}
              onClick={markAllActivityRead}
            />
          </MenuGroup>
        )}
      </MenuContent>
    </MenuRoot>
  )
}
