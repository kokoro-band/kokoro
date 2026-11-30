import { totalFurnitureCount } from "../floors"
import { useQuery } from "@tanstack/react-query"
import { useRef, useState } from "react"
import { ActionButton, ContentDialog, ResponsivePair } from "@seed-design/react"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"
import { maxProjectNameLength, projectNameError } from "../input-limits"
import { projectKeys } from "../project-queries"
import { listProjects } from "../project-api"
import type { Project } from "../types"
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
  onCopy,
  onClose,
}: {
  mode: ProjectManagerMode
  project: Project | null
  conflict: boolean
  onOpen: (id: string) => Promise<boolean>
  onRename: (name: string) => Promise<boolean>
  onCopy: (name: string) => Promise<boolean>
  onClose: () => void
}) {
  const [name, setName] = useState(
    mode === "rename" ? (project?.name ?? "") : ""
  )
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState("")
  const submitting = useRef(false)
  const projects = useQuery({
    queryKey: projectKeys.list,
    queryFn: listProjects,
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
        if (!open && !submitting.current) onClose()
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
              <ContentDialog.Title>{titles[mode]}</ContentDialog.Title>
              <ContentDialog.Description>
                {mode === "list"
                  ? "최근 수정한 프로젝트부터 표시해요."
                  : mode === "rename"
                    ? `현재 이름은 ‘${project?.name}’이에요.`
                    : "원래 방과 가구를 복사해 새 배치안에서 작업을 이어가요."}
              </ContentDialog.Description>
            </ContentDialog.Header>
            <ContentDialog.Body>
              {mode === "list" ? (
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
                    projects.data.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="managed-project"
                        aria-label={item.name + " 열기"}
                        disabled={busy || item.id === project?.id}
                        onClick={() => void submit(() => onOpen(item.id))}
                      >
                        <span>
                          <strong>{item.name}</strong>
                          <small>
                            {modifiedDate.format(new Date(item.updatedAt))} 수정
                            · 가구 {totalFurnitureCount(item)}개
                          </small>
                        </span>
                        {item.id === project?.id && <span>열려 있음</span>}
                      </button>
                    ))}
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
                  onClick={onClose}
                >
                  {mode === "list" ? "닫기" : "취소"}
                </ActionButton>
                {mode !== "list" && (
                  <ActionButton
                    type="submit"
                    variant="brandSolid"
                    size="medium"
                    loading={busy}
                    disabled={busy || Boolean(invalid) || conflict}
                  >
                    {mode === "rename" ? "변경 저장" : "사본 만들기"}
                  </ActionButton>
                )}
              </ResponsivePair>
            </ContentDialog.Footer>
          </form>
        </ContentDialog.Content>
      </ContentDialog.Positioner>
    </ContentDialog.Root>
  )
}
