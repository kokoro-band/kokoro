import { ActionButton } from "@seed-design/react"
import { useEffect, useState, type KeyboardEvent } from "react"

import { ResultSection } from "seed-design/ui/result-section"
import { SelectField } from "@/components/kokoro/SelectField"
import { Type } from "@/components/kokoro/Type"
import { errorMessage } from "@/lib/error-message"
import { PanoramaViewer } from "./PanoramaViewer"
import { RenderModal } from "./RenderModal"
import { resolutionKeys, resolutionLabel } from "./render-math"
import {
  renderStore,
  type RenderRecord,
  type RenderStore,
} from "./render-store"
import { useObjectUrl } from "./use-object-url"

const formatDate = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" })

function RenderThumbnail({
  entry,
  store,
}: {
  entry: RenderRecord
  store: RenderStore
}) {
  const [thumbnail, setThumbnail] = useState<Blob | null>(null)
  useEffect(() => {
    let active = true
    store
      .getRenderThumbnail(entry.id)
      .then((blob) => {
        if (active) setThumbnail(blob)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [entry.id, store])
  const url = useObjectUrl(thumbnail)
  return (
    <span className="render-gallery-thumbnail">
      {url && <img src={url} alt="" loading="lazy" />}
    </span>
  )
}

function Lightbox({
  entry,
  store,
  covers,
  onClose,
  onStep,
}: {
  entry: RenderRecord
  store: RenderStore
  covers: Map<string, string | null>
  onClose: () => void
  onStep: (delta: number) => void
}) {
  const [image, setImage] = useState<{ id: string; blob: Blob } | null>(null)
  const [pending, setPending] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState("")
  const url = useObjectUrl(image?.id === entry.id ? image.blob : null)
  const cover = covers.get(entry.projectId) === entry.id
  useEffect(() => {
    let active = true
    store
      .getRenderBlob(entry.id)
      .then((blob) => {
        if (!active) return
        if (blob) setImage({ id: entry.id, blob })
        else setError("렌더샷을 찾지 못했어요.")
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason, "렌더샷을 열지 못했어요."))
      })
    return () => {
      active = false
    }
  }, [entry.id, store])

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || confirmDelete || pending) return
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      onClose()
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault()
      onStep(event.key === "ArrowLeft" ? -1 : 1)
    }
  }

  async function update(work: () => Promise<void>, close = false) {
    setError("")
    setPending(true)
    try {
      await work()
      if (close) onClose()
    } catch (reason) {
      setError(errorMessage(reason, "변경을 저장하지 못했어요."))
    } finally {
      setPending(false)
      setConfirmDelete(false)
    }
  }

  return (
    <>
      <RenderModal
        title={entry.viewLabel}
        label="렌더샷 보기"
        onClose={onClose}
        onKeyDown={navigate}
        className="render-lightbox"
      >
        {url &&
          (entry.kind === "panorama" ? (
            <PanoramaViewer key={entry.id} url={url} label={entry.viewLabel} />
          ) : (
            <img className="render-result" src={url} alt={entry.viewLabel} />
          ))}
        <p>
          {entry.projectName} · {entry.width} × {entry.height} ·{" "}
          {formatDate.format(new Date(entry.createdAt))}
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="render-options">
          <ActionButton
            size="small"
            variant="ghost"
            aria-label="이전 렌더샷"
            onClick={() => onStep(-1)}
          >
            이전
          </ActionButton>
          <ActionButton
            size="small"
            variant="ghost"
            aria-label="다음 렌더샷"
            onClick={() => onStep(1)}
          >
            다음
          </ActionButton>
          {url && (
            <ActionButton asChild size="small" variant="neutralWeak">
              <a
                href={url}
                download={`${entry.projectName}-${entry.viewLabel}.png`}
              >
                다운로드
              </a>
            </ActionButton>
          )}
          <ActionButton
            size="small"
            variant="neutralWeak"
            disabled={cover || pending}
            onClick={() =>
              void update(() => store.setCover(entry.projectId, entry.id))
            }
          >
            {cover ? "대표 이미지" : "대표 이미지로 설정"}
          </ActionButton>
          <ActionButton
            size="small"
            variant="neutralWeak"
            disabled={pending}
            onClick={() => setConfirmDelete(true)}
          >
            삭제
          </ActionButton>
        </div>
      </RenderModal>
      {confirmDelete && (
        <RenderModal
          title="렌더샷을 삭제할까요?"
          description={entry.viewLabel}
          onClose={() => setConfirmDelete(false)}
        >
          <div className="render-options">
            <ActionButton
              variant="neutralWeak"
              size="medium"
              onClick={() => setConfirmDelete(false)}
            >
              취소
            </ActionButton>
            <ActionButton
              variant="criticalSolid"
              size="medium"
              disabled={pending}
              onClick={() =>
                void update(() => store.deleteRender(entry.id), true)
              }
            >
              렌더샷 삭제
            </ActionButton>
          </div>
        </RenderModal>
      )}
    </>
  )
}

export function RenderGallery({
  projectId,
  store = renderStore,
  onClose,
}: {
  projectId?: string
  store?: RenderStore
  onClose?: () => void
}) {
  const [records, setRecords] = useState<RenderRecord[] | null>(null)
  const [covers, setCovers] = useState(new Map<string, string | null>())
  const [error, setError] = useState("")
  const [projectFilter, setProjectFilter] = useState("all")
  const [kindFilter, setKindFilter] = useState("all")
  const [resolutionFilter, setResolutionFilter] = useState("all")
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    let revision = 0
    async function refresh() {
      const current = ++revision
      try {
        const entries = await store.listRenders({ projectId })
        const ids = [...new Set(entries.map((entry) => entry.projectId))]
        const nextCovers = new Map(
          await Promise.all(
            ids.map(async (id) => [id, await store.getCover(id)] as const)
          )
        )
        if (current !== revision) return
        setRecords(entries)
        setCovers(nextCovers)
        setError("")
      } catch (reason) {
        if (current === revision)
          setError(errorMessage(reason, "갤러리를 열지 못했어요."))
      }
    }
    const unsubscribe = store.subscribe(() => void refresh())
    void refresh()
    return () => {
      revision++
      unsubscribe()
    }
  }, [projectId, store])

  const projects = new Map<string, string>()
  for (const entry of records ?? []) {
    if (!projects.has(entry.projectId))
      projects.set(entry.projectId, entry.projectName)
  }
  const activeProject = projects.has(projectFilter) ? projectFilter : "all"
  const visible = (records ?? []).filter(
    (entry) =>
      (activeProject === "all" || activeProject === entry.projectId) &&
      (kindFilter === "all" || kindFilter === entry.kind) &&
      (resolutionFilter === "all" || resolutionFilter === entry.resolution)
  )
  const selected = visible.findIndex((entry) => entry.id === selectedId)
  const active = visible[selected]
  const closeLightbox = () => setSelectedId(null)
  function step(delta: number) {
    setSelectedId(
      visible[(selected + visible.length + delta) % visible.length]?.id ?? null
    )
  }

  const hasRecords = Boolean(records?.length)
  const grid = (
    <div className="render-gallery">
      {hasRecords && (
        <div className="render-gallery-filters">
          {!projectId && (
            <SelectField
              label="프로젝트"
              showLabel={false}
              value={activeProject}
              options={[
                { value: "all", label: "모든 프로젝트" },
                ...[...projects].map(([value, label]) => ({ value, label })),
              ]}
              onValueChange={setProjectFilter}
            />
          )}
          <SelectField
            label="렌더샷 종류"
            showLabel={false}
            value={kindFilter}
            options={[
              { value: "all", label: "모든 렌더샷" },
              { value: "still", label: "스틸" },
              { value: "panorama", label: "파노라마" },
            ]}
            onValueChange={setKindFilter}
          />
          <SelectField
            label="화질"
            showLabel={false}
            value={resolutionFilter}
            options={[
              { value: "all", label: "모든 화질" },
              ...resolutionKeys.map((resolution) => ({
                value: resolution,
                label: resolutionLabel(
                  resolution,
                  kindFilter === "panorama" ? "panorama" : "still"
                ),
              })),
            ]}
            onValueChange={setResolutionFilter}
          />
        </div>
      )}
      {error ? (
        <p role="alert">{error}</p>
      ) : records === null ? (
        <p role="status">갤러리를 불러오고 있어요.</p>
      ) : (
        <>
          {hasRecords && (
            <Type as="p" variant="caption" role="status" numeric>
              {visible.length}개의 이미지 · 최신순
            </Type>
          )}
          {visible.length ? (
            <ul className="render-gallery-grid">
              {visible.map((entry) => (
                <li key={entry.id}>
                  <ActionButton
                    variant="ghost"
                    size="medium"
                    className="render-gallery-card"
                    aria-label={`${entry.viewLabel} 열기`}
                    onClick={() => setSelectedId(entry.id)}
                  >
                    <RenderThumbnail entry={entry} store={store} />
                    <span className="render-gallery-card-label">
                      {entry.viewLabel}
                    </span>
                    {!projectId && (
                      <Type
                        variant="caption"
                        as="span"
                        className="render-gallery-meta"
                      >
                        {entry.projectName}
                      </Type>
                    )}
                    {covers.get(entry.projectId) === entry.id && (
                      <Type
                        variant="caption"
                        as="span"
                        className="render-gallery-meta"
                      >
                        대표 이미지
                      </Type>
                    )}
                  </ActionButton>
                </li>
              ))}
            </ul>
          ) : (
            <ResultSection
              className="empty-state"
              title={
                records.length
                  ? "이 조건에 맞는 렌더 이미지가 없어요"
                  : "아직 렌더 이미지가 없어요"
              }
              description={
                records.length
                  ? "필터를 바꾸면 다른 렌더샷을 볼 수 있어요."
                  : "프로젝트의 배치 화면에서 앱 바의 렌더샷을 누르면 사진처럼 찍은 이미지가 여기 모여요."
              }
              primaryActionProps={
                records.length || projectId
                  ? undefined
                  : {
                      children: "프로젝트 열기",
                      onClick: () => {
                        window.location.hash = "#/projects"
                      },
                    }
              }
            />
          )}
        </>
      )}
    </div>
  )
  return (
    <>
      {onClose ? (
        <RenderModal title="갤러리" onClose={onClose}>
          {grid}
        </RenderModal>
      ) : (
        grid
      )}
      {active && (
        <Lightbox
          entry={active}
          store={store}
          covers={covers}
          onClose={closeLightbox}
          onStep={step}
        />
      )}
    </>
  )
}
