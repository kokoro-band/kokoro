import { floorEntries, totalFurnitureCount } from "../floors"
import { useQuery } from "@tanstack/react-query"
import { useRef, useState } from "react"
import { ActionButton, ContentDialog, ResponsivePair } from "@seed-design/react"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"
import { maxProjectNameLength, projectNameError } from "../input-limits"
import { projectKeys } from "../project-queries"
import { listProjects } from "../project-api"
import { listLocalProjects } from "../local-project-store"
import type { Project } from "../types"
import { roomOutlineDrawing } from "../house-navigation"
import { RoomOutlineThumb } from "./RoomOutlineThumb"
import "./project-manager.css"

export type ProjectManagerMode = "list" | "rename" | "copy"
const titles = { list: "내 프로젝트", rename: "이름 변경", copy: "사본 만들기" }
const modifiedDate = new Intl.DateTimeFormat("ko-KR", {
  month: "short",
  day: "numeric",
  year: "numeric",
})

export function ProjectManagerDialog({
  mode,
  project,
  conflict,
  onOpen,
  onRename,
  onCreate,
  onDelete,
  onCopy,
  onClose,
}: {
  mode: ProjectManagerMode
  project: Project | null
  conflict: boolean
  onOpen: (id: string) => Promise<boolean>
  onRename: (name: string) => Promise<boolean>
  onCreate?: () => void
  onDelete?: (id: string) => Promise<boolean>
  onCopy: (name: string) => Promise<boolean>
  onClose: () => void
}) {
  const [name, setName] = useState(
    mode === "rename" ? (project?.name ?? "") : ""
  )
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<Project | null>(null)
  const [failure, setFailure] = useState("")
  const submitting = useRef(false)
  const projects = useQuery({
    queryKey: projectKeys.list,
    queryFn: onDelete ? listLocalProjects : listProjects,
    enabled: mode === "list",
    staleTime: 0,
    retry: false,
  })
  const trimmed = name.trim()
  const invalid =
    mode === "copy" && name === "" ? null : projectNameError(trimmed)
  async function submit(action: () => Promise<boolean>, close = true) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setFailure("")
    try {
      if ((await action()) && close) onClose()
    } catch (error) {
      setFailure(
        error instanceof Error
          ? error.message
          : "요청을 마치지 못했어요. 다시 시도해 주세요."
      )
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }
  return (
    <ContentDialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !submitting.current) {
          if (deleting) {
            setDeleting(null)
            setFailure("")
          } else onClose()
        }
      }}
    >
      <ContentDialog.Backdrop />
      <ContentDialog.Positioner>
        <ContentDialog.Content className="project-manager">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (mode === "list" || invalid || conflict) return
              void submit(() =>
                mode === "rename" ? onRename(trimmed) : onCopy(trimmed)
              )
            }}
          >
            <ContentDialog.Header>
              <ContentDialog.Title>
                {deleting ? "프로젝트 삭제" : titles[mode]}
              </ContentDialog.Title>
              <ContentDialog.Description>
                {deleting
                  ? `‘${deleting.name}’의 도면과 가구 배치를 이 기기에서 삭제할까요?`
                  : mode === "list"
                    ? onDelete
                      ? "이 기기에 저장한 집을 최근 수정한 순서로 표시해요."
                      : "최근 수정한 프로젝트부터 표시해요."
                    : mode === "rename"
                      ? `현재 이름은 ‘${project?.name}’이에요.`
                      : "원래 방과 가구를 복사해 새 배치안에서 작업을 이어가요."}
              </ContentDialog.Description>
            </ContentDialog.Header>
            <ContentDialog.Body>
              {deleting ? null : mode === "list" ? (
                <div className="managed-projects">
                  {projects.isPending && (
                    <p role="status">목록을 불러오고 있어요.</p>
                  )}
                  {projects.isError && (
                    <div role="alert">
                      <p>{projects.error.message}</p>
                      <ActionButton
                        type="button"
                        variant="neutralWeak"
                        size="small"
                        onClick={() => void projects.refetch()}
                      >
                        목록 다시 불러오기
                      </ActionButton>
                    </div>
                  )}
                  {projects.isSuccess && projects.data.length === 0 && (
                    <p>저장한 프로젝트가 없어요.</p>
                  )}
                  {projects.isSuccess &&
                    projects.data.map((item) => {
                      const previewRoom = floorEntries(item).find(
                        (floor) => floor.room
                      )?.room
                      return (
                        <div className="managed-project-row" key={item.id}>
                          <button
                            type="button"
                            className="managed-project"
                            aria-label={item.name + " 열기"}
                            aria-description={
                              previewRoom
                                ? undefined
                                : "아직 집 구조를 그리지 않았어요."
                            }
                            disabled={busy || item.id === project?.id}
                            onClick={() => void submit(() => onOpen(item.id))}
                          >
                            <RoomOutlineThumb
                              drawing={
                                previewRoom && roomOutlineDrawing(previewRoom)
                              }
                            />
                            <span className="managed-project-name">
                              <span className="managed-project-title">
                                <strong title={item.name}>{item.name}</strong>
                                {item.id === project?.id && (
                                  <span className="managed-project-status">
                                    열려 있음
                                  </span>
                                )}
                              </span>
                              <small>
                                {modifiedDate.format(new Date(item.updatedAt))}{" "}
                                수정 · 가구 {totalFurnitureCount(item)}개
                              </small>
                            </span>
                          </button>
                          {onDelete && (
                            <ActionButton
                              type="button"
                              size="small"
                              variant="ghost"
                              color="fg.critical"
                              aria-label={item.name + " 삭제"}
                              disabled={busy}
                              onClick={() => {
                                setFailure("")
                                setDeleting(item)
                              }}
                            >
                              삭제
                            </ActionButton>
                          )}
                        </div>
                      )
                    })}
                </div>
              ) : (
                <TextField
                  label={
                    mode === "rename" ? "프로젝트 이름" : "사본 이름 (선택)"
                  }
                  value={name}
                  onValueChange={({ value }) => {
                    setName(value)
                    setFailure("")
                  }}
                  invalid={Boolean(name && invalid)}
                  errorMessage={name ? invalid : undefined}
                >
                  <TextFieldInput
                    autoFocus
                    disabled={busy}
                    maxLength={maxProjectNameLength}
                    placeholder={
                      mode === "copy" ? `${project?.name} 사본` : undefined
                    }
                  />
                </TextField>
              )}
              {failure && (
                <p className="project-manager-error" role="alert">
                  {failure}
                </p>
              )}
              {mode !== "list" && conflict && project && (
                <div className="project-manager-conflict">
                  <p>
                    서버 내용이 바뀌었어요. 최신 내용을 확인한 뒤 다시 저장해
                    주세요.
                  </p>
                  <ActionButton
                    type="button"
                    size="small"
                    variant="neutralWeak"
                    disabled={busy}
                    onClick={() => void submit(() => onOpen(project.id), false)}
                  >
                    최신 프로젝트 불러오기
                  </ActionButton>
                </div>
              )}
            </ContentDialog.Body>
            <ContentDialog.Footer>
              <ResponsivePair gap="x2">
                <ActionButton
                  type="button"
                  size="medium"
                  variant="neutralWeak"
                  disabled={busy}
                  onClick={() => {
                    if (deleting) {
                      setDeleting(null)
                      setFailure("")
                    } else onClose()
                  }}
                >
                  {mode === "list" && !deleting ? "닫기" : "취소"}
                </ActionButton>
                {deleting && onDelete ? (
                  <ActionButton
                    type="button"
                    size="medium"
                    variant="criticalSolid"
                    loading={busy}
                    onClick={() =>
                      void submit(async () => {
                        if (!(await onDelete(deleting.id))) return false
                        setDeleting(null)
                        return true
                      }, false)
                    }
                  >
                    삭제 확인
                  </ActionButton>
                ) : mode === "list" && onCreate ? (
                  <ActionButton
                    type="button"
                    size="medium"
                    variant="brandSolid"
                    disabled={busy}
                    onClick={onCreate}
                  >
                    새 프로젝트
                  </ActionButton>
                ) : (
                  mode !== "list" && (
                    <ActionButton
                      type="submit"
                      variant="brandSolid"
                      size="medium"
                      loading={busy}
                      disabled={busy || Boolean(invalid) || conflict}
                    >
                      {mode === "rename" ? "변경 저장" : "사본 만들기"}
                    </ActionButton>
                  )
                )}
              </ResponsivePair>
            </ContentDialog.Footer>
          </form>
        </ContentDialog.Content>
      </ContentDialog.Positioner>
    </ContentDialog.Root>
  )
}
