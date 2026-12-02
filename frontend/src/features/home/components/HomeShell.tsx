import { useState, useSyncExternalStore, type ReactNode } from "react"
import {
  IconBoxFlapLine,
  IconGearLine,
  IconQuestionmarkCircleLine,
  IconHorizline3VerticalLine,
  IconHouseLine,
  IconCameraLine,
  IconLightbulbDot5Line,
  IconPersonLine,
  IconPicture2StackedLine,
  IconPlusLine,
  IconSquare2StackedLine,
  IconSquareSplitedVerticalLeftLine,
  IconStarLine,
  IconTrashcanLine,
  IconXmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon, PrefixIcon, SidePanel } from "@seed-design/react"

import { Type } from "@/components/kokoro/Type"
import { useMediaQuery } from "@/lib/use-media-query"
import {
  authRequired,
  currentSession,
  logout,
  subscribeSession,
} from "@/lib/auth-session"
import { routeHref, type Route } from "@/lib/hash-route"
import { useWorkspace } from "../workspace-queries"
import { ActivityBell } from "@/features/activity/components/ActivityBell"
import { supportUrl } from "@/features/help/support"
import { useApplyMotionPreference } from "@/features/settings/preferences"

const collapsedKey = "kokoro-home-sidebar-collapsed"

function readCollapsed() {
  try {
    return localStorage.getItem(collapsedKey) === "true"
  } catch {
    return false
  }
}

function isActive(route: Route, target: Route) {
  if (route.name !== target.name) return false
  if (route.name === "projects" && target.name === "projects")
    return (
      route.scope === target.scope &&
      (route.scope !== "folder" || route.folderId === target.folderId)
    )
  return true
}

function NavLink({
  route,
  target,
  icon,
  label,
  count,
  countLabel,
  onNavigate,
}: {
  route: Route
  target: Route
  icon: ReactNode
  label: string
  count?: number
  countLabel?: string
  onNavigate: () => void
}) {
  return (
    <li>
      <a
        className="home-nav-link"
        href={routeHref(target)}
        aria-current={isActive(route, target) ? "page" : undefined}
        aria-label={count ? `${label}, ${countLabel}` : undefined}
        title={label}
        onClick={onNavigate}
      >
        <Icon svg={icon} size="x5" />
        <Type variant="label" as="span" className="home-nav-label">
          {label}
        </Type>
        {count ? (
          <Type
            variant="caption"
            as="span"
            numeric
            className="home-nav-count"
            aria-hidden="true"
          >
            {count}
          </Type>
        ) : null}
      </a>
    </li>
  )
}

/** A signed-in demo account leaves from the home menu as well as from a project. */
function SignOutItem() {
  const session = useSyncExternalStore(subscribeSession, currentSession)
  if (!authRequired || !session) return null
  return (
    <li>
      <button
        type="button"
        className="home-nav-link"
        title={`${session.username} 로그아웃`}
        onClick={logout}
      >
        <Icon svg={<IconPersonLine />} size="x5" />
        <Type variant="label" as="span" className="home-nav-label">
          로그아웃
        </Type>
      </button>
    </li>
  )
}

export function HomeShell({
  route,
  children,
}: {
  route: Route
  children: ReactNode
}) {
  const workspace = useWorkspace()
  const compact = useMediaQuery("(max-width: 820px)")
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [drawerOpen, setDrawerOpen] = useState(false)
  useApplyMotionPreference()

  const projects = workspace.data?.projects ?? []
  const trashCount = projects.filter((project) => project.meta.trashedAt).length
  const folders = workspace.data?.folders ?? []

  function toggleCollapsed() {
    const next = !collapsed
    setCollapsed(next)
    try {
      localStorage.setItem(collapsedKey, String(next))
    } catch {
      // The sidebar still toggles for this visit.
    }
  }

  const railOnly = collapsed && !compact
  const closeDrawer = () => setDrawerOpen(false)

  const sidebar = (
    <nav id="home-sidebar" className="home-sidebar" aria-label="홈 메뉴">
      <div className="home-sidebar-top">
        <a
          className="home-brand"
          href="#/"
          aria-label="코코로 홈"
          onClick={closeDrawer}
        >
          <img
            src={`${import.meta.env.BASE_URL}assets/pixel/kokoro-mark.svg`}
            alt=""
          />
          <Type variant="title" className="home-wordmark">
            kokoro
          </Type>
        </a>
        <div className="home-sidebar-tools">
          {!compact && <ActivityBell />}
          {compact ? (
            <ActionButton
              type="button"
              variant="ghost"
              size="small"
              layout="iconOnly"
              aria-label="메뉴 닫기"
              onClick={closeDrawer}
            >
              <Icon svg={<IconXmarkLine />} />
            </ActionButton>
          ) : (
            <ActionButton
              type="button"
              variant="ghost"
              size="small"
              layout="iconOnly"
              aria-label={collapsed ? "사이드바 펼치기" : "사이드바 접기"}
              aria-expanded={!collapsed}
              aria-controls="home-sidebar"
              onClick={toggleCollapsed}
            >
              <Icon svg={<IconSquareSplitedVerticalLeftLine />} />
            </ActionButton>
          )}
        </div>
      </div>
      <ActionButton
        asChild
        variant="neutralWeak"
        size="medium"
        layout={railOnly ? "iconOnly" : "withText"}
        className="home-create"
      >
        <a
          href={routeHref({ name: "home", create: "chooser" })}
          aria-label={railOnly ? "새 프로젝트" : undefined}
          onClick={closeDrawer}
        >
          {railOnly ? (
            <Icon svg={<IconPlusLine />} />
          ) : (
            <>
              <PrefixIcon svg={<IconPlusLine />} />
              새 프로젝트
            </>
          )}
        </a>
      </ActionButton>
      <ul className="home-nav-list">
        <NavLink
          route={route}
          target={{ name: "home" }}
          icon={<IconHouseLine />}
          label="시작하기"
          onNavigate={closeDrawer}
        />
        <NavLink
          route={route}
          target={{ name: "assistant", tab: "general" }}
          icon={<IconLightbulbDot5Line />}
          label="추천 도우미"
          onNavigate={closeDrawer}
        />
      </ul>
      <Type variant="caption" as="h2" className="home-nav-heading">
        프로젝트
      </Type>
      <ul className="home-nav-list">
        <NavLink
          route={route}
          target={{ name: "projects", scope: "all", folderId: null }}
          icon={<IconSquare2StackedLine />}
          label="전체 프로젝트"
          onNavigate={closeDrawer}
        />
        <NavLink
          route={route}
          target={{ name: "projects", scope: "bookmarks", folderId: null }}
          icon={<IconStarLine />}
          label="즐겨찾기"
          onNavigate={closeDrawer}
        />
        {folders.map((folder) => (
          <NavLink
            key={folder.id}
            route={route}
            target={{ name: "projects", scope: "folder", folderId: folder.id }}
            icon={<IconBoxFlapLine />}
            label={folder.name}
            onNavigate={closeDrawer}
          />
        ))}
        <NavLink
          route={route}
          target={{ name: "projects", scope: "trash", folderId: null }}
          icon={<IconTrashcanLine />}
          label="휴지통"
          count={trashCount}
          countLabel={`프로젝트 ${trashCount}개`}
          onNavigate={closeDrawer}
        />
      </ul>
      <Type variant="caption" as="h2" className="home-nav-heading">
        둘러보기
      </Type>
      <ul className="home-nav-list">
        <NavLink
          route={route}
          target={{ name: "templates", templateId: null }}
          icon={<IconPicture2StackedLine />}
          label="템플릿"
          onNavigate={closeDrawer}
        />
        <NavLink
          route={route}
          target={{ name: "gallery" }}
          icon={<IconCameraLine />}
          label="렌더 갤러리"
          onNavigate={closeDrawer}
        />
      </ul>
      <ul className="home-nav-list home-nav-footer">
        <NavLink
          route={route}
          target={{ name: "settings" }}
          icon={<IconGearLine />}
          label="설정"
          onNavigate={closeDrawer}
        />
        <li>
          <a
            className="home-nav-link"
            href={supportUrl}
            target="_blank"
            rel="noreferrer"
            title="문의하기"
          >
            <Icon svg={<IconQuestionmarkCircleLine />} size="x5" />
            <Type variant="label" as="span" className="home-nav-label">
              문의하기
            </Type>
          </a>
        </li>
        <SignOutItem />
      </ul>
    </nav>
  )

  return (
    <div
      className="home-shell"
      data-collapsed={railOnly ? "true" : "false"}
      data-compact={compact ? "true" : "false"}
    >
      <a
        className="home-skip-link"
        href="#home-main"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById("home-main")?.focus()
        }}
      >
        본문으로 건너뛰기
      </a>
      {compact ? (
        // SEED's modal side panel keeps focus inside the phone menu.
        <SidePanel.Root
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          direction="left"
        >
          <SidePanel.Backdrop />
          <SidePanel.Positioner>
            <SidePanel.Content className="home-drawer" aria-label="홈 메뉴">
              {sidebar}
            </SidePanel.Content>
          </SidePanel.Positioner>
        </SidePanel.Root>
      ) : (
        sidebar
      )}
      <div className="home-column">
        {compact && (
          <header className="home-header">
            <ActionButton
              type="button"
              variant="ghost"
              size="small"
              layout="iconOnly"
              aria-label="메뉴 열기"
              aria-expanded={drawerOpen}
              aria-controls="home-sidebar"
              onClick={() => setDrawerOpen(true)}
            >
              <Icon svg={<IconHorizline3VerticalLine />} />
            </ActionButton>
            <a className="home-brand" href="#/" aria-label="코코로 홈">
              <img
                src={`${import.meta.env.BASE_URL}assets/pixel/kokoro-mark.svg`}
                alt=""
              />
              <Type variant="title" className="home-wordmark">
                kokoro
              </Type>
            </a>
            <div className="home-header-actions">
              <ActivityBell />
            </div>
          </header>
        )}
        <main id="home-main" className="home-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  )
}
