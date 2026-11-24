import { useRef, useState, type ReactNode } from "react"
import {
  IconArrowUpBracketDownLine,
  IconCheckmarkCircleLine,
  IconDocumentTrayLine,
  IconGridLine,
  IconHorizline3VerticalLine,
  IconPencilLine,
  IconPlusLine,
  IconTrashcanLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, PrefixIcon, Skeleton } from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"
import { ResultSection } from "seed-design/ui/result-section"

import { ToolbarChoice } from "@/components/kokoro/ToolbarChoice"
import { FileInput } from "@/components/kokoro/FileInput"
import { PageHeader } from "@/components/kokoro/PageHeader"
import { SearchField } from "@/components/kokoro/SearchField"
import { SelectField } from "@/components/kokoro/SelectField"
import { Type } from "@/components/kokoro/Type"
import { navigate, routeHref, type Route } from "@/lib/hash-route"

import {
  projectSortLabels,
  type ProjectSort,
  type ProjectSummary,
  type WorkspaceFolder,
} from "../types"
import { useWorkspace } from "../workspace-queries"
import { sortProjects } from "../workspace-store"
import { ConfirmDialog } from "./ConfirmDialog"
import { MoveToFolderDialog } from "./MoveToFolderDialog"
import { ProjectCard } from "./ProjectCard"
import { quotedObject } from "./project-labels"
import { useWorkspaceFeedback } from "./use-workspace-feedback"
import { RenameDialog } from "./RenameDialog"

export type ProjectsRoute = Extract<Route, { name: "projects" }>
type View = "grid" | "list"

const viewKey = "kokoro-projects-view"
const allProjects: Route = { name: "projects", scope: "all", folderId: null }

function readView(): View {
  try {
    return localStorage.getItem(viewKey) === "list" ? "list" : "grid"
  } catch {
    return "grid"
  }
}

function storeView(view: View) {
  try {
    localStorage.setItem(viewKey, view)
  } catch {
    // The page works without storage.
  }
}

const sortOptions = (Object.keys(projectSortLabels) as ProjectSort[]).map(
  (value) => ({ value, label: projectSortLabels[value] })
)

export function ProjectsPage({ route }: { route: ProjectsRoute }) {
  return <ScopePage key={`${route.scope}:${route.folderId}`} route={route} />
}

type Dialog =
  | { kind: "create-folder" }
  | { kind: "rename-folder"; folder: WorkspaceFolder }
  | { kind: "delete-folder"; folder: WorkspaceFolder }
  | { kind: "move"; ids: string[] }
  | { kind: "delete"; ids: string[] }
  | { kind: "empty-trash"; ids: string[] }

function inScope(project: ProjectSummary, route: ProjectsRoute) {
  const { meta } = project
  if (route.scope === "trash") return meta.trashedAt !== null
  if (meta.trashedAt !== null) return false
  if (route.scope === "bookmarks") return meta.bookmarked
  if (route.scope === "folder") return meta.folderId === route.folderId
  return true
}

function ScopePage({ route }: { route: ProjectsRoute }) {
  const workspace = useWorkspace()
  const feedback = useWorkspaceFeedback()
  const { actions, attempt } = feedback
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<ProjectSort>("updated-desc")
  const [view, setViewState] = useState(readView)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const importRef = useRef<HTMLInputElement>(null)

  const trash = route.scope === "trash"
  const projects = workspace.data?.projects ?? []
  const folders = workspace.data?.folders ?? []
  const folder =
    route.scope === "folder"
      ? folders.find((item) => item.id === route.folderId)
      : undefined

  const scoped = projects.filter((project) => inScope(project, route))
  const needle = query.trim().toLocaleLowerCase("ko")
  const shown = sortProjects(
    needle
      ? scoped.filter((project) =>
          project.name.toLocaleLowerCase("ko").includes(needle)
        )
      : scoped,
    sort
  )
  const selectedIds = shown
    .filter((project) => selected.has(project.id))
    .map((project) => project.id)
  const allSelected = shown.length > 0 && selectedIds.length === shown.length
  const showCheckboxes = trash || selecting

  function setView(next: View) {
    setViewState(next)
    storeView(next)
  }

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function endSelection() {
    setSelecting(false)
    setSelected(new Set())
  }

  function closeDialog(open: boolean) {
    if (!open) setDialog(null)
  }

  async function importFile(file: File | undefined) {
    if (!file) return
    await attempt(async () => {
      const imported = await actions.importFile(file)
      feedback.notify(`${quotedObject(imported.name)} 가져왔어요.`, "positive")
    })
  }

  async function trashSelected() {
    const ids = selectedIds
    if (!ids.length) return
    const done = await feedback.trash(
      ids,
      ids.length > 1
        ? `프로젝트 ${ids.length}개를 휴지통으로 옮겼어요.`
        : "프로젝트 1개를 휴지통으로 옮겼어요."
    )
    if (done) endSelection()
  }

  async function restoreSelected() {
    const ids = selectedIds
    if (!ids.length) return
    const done = await attempt(
      () => feedback.each(ids, actions.restoreProject),
      `프로젝트 ${ids.length}개를 복구했어요.`
    )
    if (done) setSelected(new Set())
  }

  const title =
    route.scope === "all"
      ? "전체 프로젝트"
      : route.scope === "bookmarks"
        ? "즐겨찾기"
        : route.scope === "trash"
          ? "휴지통"
          : (folder?.name ?? "폴더")

  const missingFolder =
    route.scope === "folder" && workspace.isSuccess && !folder

  let body: ReactNode
  if (workspace.isPending) body = <LoadingGrid view={view} />
  else if (workspace.isError)
    body = (
      <ResultSection
        className="empty-state"
        size="medium"
        title="프로젝트를 불러오지 못했어요"
        description={workspace.error.message}
        primaryActionProps={{
          children: "다시 시도",
          onClick: () => void workspace.refetch(),
        }}
      />
    )
  else if (missingFolder)
    body = (
      <ResultSection
        className="empty-state"
        size="medium"
        title="폴더를 찾을 수 없어요"
        description="지워졌거나 다른 기기에서 만든 폴더예요."
        primaryActionProps={{
          children: "전체 프로젝트 보기",
          onClick: () => navigate(allProjects),
        }}
      />
    )
  else if (!shown.length)
    body = (
      <EmptyScope
        route={route}
        query={query.trim()}
        onClearQuery={() => setQuery("")}
      />
    )
  else
    body = (
      <ul
        className="project-collection"
        data-view={view}
        aria-label={`${title} 목록`}
      >
        {shown.map((project) => (
          <li key={project.id}>
            <ProjectCard
              project={project}
              view={view}
              selectable={showCheckboxes}
              selected={selected.has(project.id)}
              onSelectedChange={(on) => toggle(project.id, on)}
            />
          </li>
        ))}
      </ul>
    )

  const ready = workspace.isSuccess && !missingFolder
  const unreadable = workspace.data?.unreadable.length ?? 0

  return (
    <section className="projects-page" aria-labelledby="projects-title">
      <PageHeader
        title={title}
        titleId="projects-title"
        meta={ready && `프로젝트 ${shown.length}개`}
        actions={
          <>
            {folder && (
              <>
                <ActionButton
                  variant="ghost"
                  size="small"
                  onClick={() => setDialog({ kind: "rename-folder", folder })}
                >
                  <PrefixIcon svg={<IconPencilLine />} />
                  폴더 이름 바꾸기
                </ActionButton>
                <ActionButton
                  variant="ghost"
                  size="small"
                  onClick={() => setDialog({ kind: "delete-folder", folder })}
                >
                  <PrefixIcon svg={<IconTrashcanLine />} />
                  폴더 삭제
                </ActionButton>
              </>
            )}
            {trash ? (
              <ActionButton
                variant="neutralWeak"
                size="small"
                disabled={!scoped.length}
                onClick={() =>
                  setDialog({
                    kind: "empty-trash",
                    ids: scoped.map((project) => project.id),
                  })
                }
              >
                휴지통 비우기
              </ActionButton>
            ) : (
              <>
                <ActionButton
                  variant="neutralWeak"
                  size="small"
                  onClick={() => setDialog({ kind: "create-folder" })}
                >
                  <PrefixIcon svg={<IconDocumentTrayLine />} />새 폴더
                </ActionButton>
                <ActionButton
                  variant="neutralWeak"
                  size="small"
                  onClick={() => importRef.current?.click()}
                >
                  <PrefixIcon svg={<IconArrowUpBracketDownLine />} />
                  가져오기
                </ActionButton>
                <FileInput
                  inputRef={importRef}
                  accept="application/json,.json"
                  label="프로젝트 JSON 파일"
                  onFile={(file) => void importFile(file)}
                />
                <ActionButton
                  variant="brandSolid"
                  size="small"
                  onClick={() => navigate({ name: "home", create: "chooser" })}
                >
                  <PrefixIcon svg={<IconPlusLine />} />새 프로젝트
                </ActionButton>
              </>
            )}
          </>
        }
      />

      {trash && (
        <Type variant="description" as="p" className="projects-note">
          휴지통의 프로젝트는 직접 지우기 전까지 이 기기에 남아 있어요.
        </Type>
      )}

      {route.scope === "all" && unreadable > 0 && (
        <Callout
          tone="warning"
          description={`읽지 못한 프로젝트 ${unreadable}개는 원본을 그대로 두었어요.`}
        />
      )}

      {route.scope === "all" && folders.length > 0 && (
        <nav className="folder-links" aria-label="폴더">
          <ul>
            {folders.map((item) => {
              const count = projects.filter(
                (project) =>
                  project.meta.folderId === item.id &&
                  project.meta.trashedAt === null
              ).length
              return (
                <li key={item.id}>
                  <ActionButton asChild variant="neutralWeak" size="small">
                    <a
                      href={routeHref({
                        name: "projects",
                        scope: "folder",
                        folderId: item.id,
                      })}
                    >
                      <PrefixIcon svg={<IconDocumentTrayLine />} />
                      <span className="folder-link-name">{item.name}</span>
                      <span className="folder-link-count" aria-hidden="true">
                        {count}
                      </span>
                      <span className="sr-only">프로젝트 {count}개</span>
                    </a>
                  </ActionButton>
                </li>
              )
            })}
          </ul>
        </nav>
      )}

      {ready && scoped.length > 0 && (
        <div className="projects-toolbar">
          <SearchField
            label="프로젝트 검색"
            placeholder="프로젝트 검색"
            value={query}
            onValueChange={setQuery}
          />
          <div className="projects-toolbar-controls">
            <SelectField
              label="정렬"
              showLabel={false}
              value={sort}
              options={sortOptions}
              onValueChange={setSort}
            />
            <ToolbarChoice
              aria-label="보기 방식"
              value={view}
              onValueChange={setView}
              items={[
                { value: "grid", label: "격자", icon: <IconGridLine /> },
                {
                  value: "list",
                  label: "목록",
                  icon: <IconHorizline3VerticalLine />,
                },
              ]}
            />
            {!trash && !selecting && (
              <ActionButton
                variant="ghost"
                size="small"
                onClick={() => setSelecting(true)}
              >
                <PrefixIcon svg={<IconCheckmarkCircleLine />} />
                선택
              </ActionButton>
            )}
          </div>
        </div>
      )}

      {ready && showCheckboxes && shown.length > 0 && (
        <div
          className="projects-bulk-bar"
          role="toolbar"
          aria-label="선택한 프로젝트"
        >
          <Type variant="label" as="p" numeric aria-live="polite">
            선택 {selectedIds.length}개
          </Type>
          <div className="projects-bulk-actions">
            <ActionButton
              variant="ghost"
              size="small"
              onClick={() =>
                setSelected(
                  allSelected
                    ? new Set()
                    : new Set(shown.map((project) => project.id))
                )
              }
            >
              {allSelected ? "선택 해제" : "전체 선택"}
            </ActionButton>
            {trash ? (
              <>
                <ActionButton
                  variant="neutralWeak"
                  size="small"
                  disabled={!selectedIds.length}
                  onClick={() => void restoreSelected()}
                >
                  복구하기
                </ActionButton>
                <ActionButton
                  variant="criticalSolid"
                  size="small"
                  disabled={!selectedIds.length}
                  onClick={() =>
                    setDialog({ kind: "delete", ids: selectedIds })
                  }
                >
                  영구 삭제
                </ActionButton>
              </>
            ) : (
              <>
                <ActionButton
                  variant="neutralWeak"
                  size="small"
                  disabled={!selectedIds.length}
                  onClick={() => setDialog({ kind: "move", ids: selectedIds })}
                >
                  폴더로 이동
                </ActionButton>
                <ActionButton
                  variant="neutralWeak"
                  size="small"
                  disabled={!selectedIds.length}
                  onClick={() => void trashSelected()}
                >
                  휴지통으로 이동
                </ActionButton>
                <ActionButton
                  variant="ghost"
                  size="small"
                  onClick={endSelection}
                >
                  취소
                </ActionButton>
              </>
            )}
          </div>
        </div>
      )}

      {body}

      <RenameDialog
        open={dialog?.kind === "create-folder"}
        onOpenChange={closeDialog}
        kind="folder"
        title="새 폴더"
        description="프로젝트를 묶어 둘 폴더 이름을 정해 주세요."
        submitLabel="만들기"
        onSubmit={async (name) => {
          await actions.createFolder(name)
          feedback.notify(`${quotedObject(name)} 만들었어요.`, "positive")
        }}
      />
      <RenameDialog
        open={dialog?.kind === "rename-folder"}
        onOpenChange={closeDialog}
        kind="folder"
        title="폴더 이름 바꾸기"
        initialName={dialog?.kind === "rename-folder" ? dialog.folder.name : ""}
        submitLabel="바꾸기"
        onSubmit={(name) =>
          dialog?.kind === "rename-folder"
            ? actions.renameFolder(dialog.folder.id, name)
            : Promise.resolve()
        }
      />
      <ConfirmDialog
        open={dialog?.kind === "delete-folder"}
        onOpenChange={closeDialog}
        title={
          dialog?.kind === "delete-folder"
            ? `${quotedObject(dialog.folder.name)} 삭제할까요?`
            : ""
        }
        description="폴더 안의 프로젝트는 지우지 않아요. 전체 프로젝트로 꺼내 둘게요."
        confirmLabel="삭제"
        destructive
        onConfirm={async () => {
          if (dialog?.kind !== "delete-folder") return
          await actions.deleteFolder(dialog.folder.id)
          navigate(allProjects)
        }}
      />
      <MoveToFolderDialog
        open={dialog?.kind === "move"}
        onOpenChange={closeDialog}
        folders={folders}
        currentFolderId={null}
        description={`프로젝트 ${dialog?.kind === "move" ? dialog.ids.length : 0}개를 담을 폴더를 골라 주세요.`}
        onSubmit={async (folderId) => {
          if (dialog?.kind !== "move") return
          await feedback.each(dialog.ids, (id) =>
            actions.moveToFolder(id, folderId)
          )
          endSelection()
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onOpenChange={closeDialog}
        title={`프로젝트 ${dialog?.kind === "delete" ? dialog.ids.length : 0}개를 영구 삭제할까요?`}
        description="영구 삭제한 프로젝트는 되돌릴 수 없어요."
        confirmLabel="영구 삭제"
        destructive
        onConfirm={async () => {
          if (dialog?.kind !== "delete") return
          await feedback.each(dialog.ids, actions.deletePermanently)
          setSelected(new Set())
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === "empty-trash"}
        onOpenChange={closeDialog}
        title={`휴지통의 프로젝트 ${dialog?.kind === "empty-trash" ? dialog.ids.length : 0}개를 영구 삭제할까요?`}
        description="영구 삭제한 프로젝트는 되돌릴 수 없어요."
        confirmLabel="영구 삭제"
        destructive
        onConfirm={async () => {
          if (dialog?.kind === "empty-trash")
            await actions.emptyTrash(dialog.ids)
          setSelected(new Set())
        }}
      />
    </section>
  )
}

function EmptyScope({
  route,
  query,
  onClearQuery,
}: {
  route: ProjectsRoute
  query: string
  onClearQuery: () => void
}) {
  if (query)
    return (
      <ResultSection
        className="empty-state"
        size="medium"
        title="검색 결과가 없어요"
        description={`‘${query}’에 맞는 프로젝트가 없어요. 다른 이름으로 찾아보세요.`}
        primaryActionProps={{ children: "필터 지우기", onClick: onClearQuery }}
      />
    )
  const showAll = {
    children: "전체 프로젝트 보기",
    onClick: () => navigate(allProjects),
  }
  switch (route.scope) {
    case "all":
      return (
        <ResultSection
          className="empty-state"
          size="medium"
          title="아직 프로젝트가 없어요"
          description="도면이나 템플릿으로 첫 집을 만들어 보세요."
          primaryActionProps={{
            children: "새 프로젝트 시작",
            onClick: () => navigate({ name: "home", create: "chooser" }),
          }}
        />
      )
    case "bookmarks":
      return (
        <ResultSection
          className="empty-state"
          size="medium"
          title="즐겨찾기한 프로젝트가 없어요"
          description="카드의 별을 누르면 여기에 모아 볼 수 있어요."
          primaryActionProps={showAll}
        />
      )
    case "folder":
      return (
        <ResultSection
          className="empty-state"
          size="medium"
          title="폴더가 비어 있어요"
          description="프로젝트 메뉴의 폴더로 이동을 눌러 이 폴더에 담아 보세요."
          primaryActionProps={showAll}
        />
      )
    case "trash":
      return (
        <ResultSection
          className="empty-state"
          size="medium"
          title="휴지통이 비어 있어요"
          description="휴지통으로 옮긴 프로젝트는 여기에서 복구하거나 영구 삭제할 수 있어요."
        />
      )
  }
}

function LoadingGrid({ view }: { view: View }) {
  return (
    <ul
      className="project-collection"
      data-view={view}
      aria-busy="true"
      aria-label="프로젝트를 불러오는 중"
    >
      {[0, 1, 2, 3].map((index) => (
        <li key={index} className="project-skeleton">
          <Skeleton radius="8" width="full" height="full" />
        </li>
      ))}
    </ul>
  )
}
