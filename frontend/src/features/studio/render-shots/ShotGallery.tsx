import { useEffect, useRef, useState } from "react"
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImageIcon,
  Share2,
  Star,
  Trash2,
} from "lucide-react"
import { chooseCover, deleteShot, loadImage } from "./gallery-storage"
import { Portfolio } from "./Portfolio"
import { Panorama } from "./Panorama"
import type { Shot } from "./types"
import { BlobImage } from "./BlobImage"

function Tile({
  shot,
  cover,
  open,
}: {
  shot: Shot
  cover: boolean
  open: () => void
}) {
  return (
    <button
      type="button"
      className="shot-tile"
      aria-label={shot.name + " 열기"}
      onClick={open}
    >
      <span className="shot-tile-photo">
        <BlobImage image={shot.thumbnail} alt="" />
        {cover && (
          <span className="shot-cover">
            <Star size={13} fill="currentColor" /> 대표 이미지
          </span>
        )}
      </span>
      <strong>{shot.name}</strong>
      <small>
        {shot.projectName} ({shot.width} × {shot.height})
      </small>
    </button>
  )
}
export function ShotGallery({
  shots,
  covers,
  projectId,
  projectName,
  refresh,
}: {
  shots: Shot[]
  covers: Set<string>
  projectId: string
  projectName: string
  refresh: () => Promise<void>
}) {
  const [composing, setComposing] = useState(false)
  const [filter, setFilter] = useState<string | null>(projectId)
  const [selected, setSelected] = useState<string | null>(null)
  const [blob, setBlob] = useState<{ id: string; url: string }>()
  const [error, setError] = useState("")
  const [removing, setRemoving] = useState(false),
    [busy, setBusy] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const projects = new Map([
    [projectId, projectName],
    ...shots.map((s) => [s.projectId, s.projectName] as [string, string]),
  ])
  const filtered = shots.filter((s) => !filter || s.projectId === filter)
  const index = filtered.findIndex((s) => s.id === selected),
    shot = filtered[index]
  const url = blob?.id === selected ? blob.url : undefined
  const loading = !url && !error
  const navigate = (id: string | null) => {
    setError("")
    setRemoving(false)
    setBlob(undefined)
    setSelected(id)
  }
  useEffect(
    function readSelectedImage() {
      if (!selected) return
      stageRef.current?.focus()
      let active = true
      let address: string | undefined
      void loadImage(selected, projectId)
        .then((image) => {
          if (!active) return
          address = URL.createObjectURL(image)
          setBlob({ id: selected, url: address })
        })
        .catch(() => {
          if (active)
            setError("이미지를 열지 못했어요. 갤러리에서 다시 선택해 주세요.")
        })

      return () => {
        active = false
        if (address) URL.revokeObjectURL(address)
      }
    },
    [selected, projectId]
  )
  async function change(action: () => Promise<void>, close = false) {
    setBusy(true)
    setError("")
    try {
      await action()
      await refresh()
      if (mounted.current && close) navigate(null)
    } catch {
      if (mounted.current)
        setError(
          "갤러리를 변경하지 못했어요. 저장 공간을 확인하고 다시 시도해 주세요."
        )
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  const projectShots = shots.filter((item) => item.projectId === projectId)
  if (composing && projectShots.length)
    return (
      <Portfolio
        key={projectId}
        projectId={projectId}
        name={projectName}
        shots={projectShots}
        close={() => setComposing(false)}
      />
    )
  if (shot)
    return (
      <section
        className="shot-viewer"
        onKeyDown={(e) => {
          if (busy || removing || e.altKey || e.metaKey || e.ctrlKey) return
          if (e.key === "ArrowLeft" && index > 0) {
            e.preventDefault()
            navigate(filtered[index - 1].id)
          }
          if (e.key === "ArrowRight" && index + 1 < filtered.length) {
            e.preventDefault()
            navigate(filtered[index + 1].id)
          }
        }}
      >
        <div className="shot-viewer-top">
          <button className="shot-text-button" onClick={() => navigate(null)}>
            <ChevronLeft size={18} />
            갤러리로 돌아가기
          </button>
          <span>
            {index + 1} / {filtered.length}
          </span>
        </div>
        <div
          ref={stageRef}
          className="shot-stage"
          tabIndex={0}
          aria-label={shot.name + " 크게 보기"}
        >
          {url &&
            (shot.panorama ? (
              <Panorama key={url} url={url} name={shot.name} />
            ) : (
              <img src={url} alt={shot.name} />
            ))}
          {loading && <span role="status">이미지를 여는 중…</span>}
          {index > 0 && (
            <button
              className="shot-prev"
              aria-label="이전 이미지"
              onClick={() => navigate(filtered[index - 1].id)}
            >
              <ChevronLeft />
            </button>
          )}
          {index + 1 < filtered.length && (
            <button
              className="shot-next"
              aria-label="다음 이미지"
              onClick={() => navigate(filtered[index + 1].id)}
            >
              <ChevronRight />
            </button>
          )}
        </div>
        {shot.panorama && <small>파노라마를 끌거나 방향키로 둘러보세요.</small>}
        <div className="shot-viewer-bottom">
          <div>
            <h3>{shot.name}</h3>
            <small>
              {shot.projectName} ({shot.width} × {shot.height})
            </small>
          </div>
          <div className="shot-buttons">
            {url && (
              <a
                className="shot-button"
                href={url}
                download={shot.projectName + "-" + shot.name + ".png"}
              >
                <Download size={16} />
                PNG 다운로드
              </a>
            )}
            <button
              disabled={busy || covers.has(shot.id)}
              className="shot-button"
              onClick={() => void change(() => chooseCover(shot.id, projectId))}
            >
              <Star size={16} />
              {covers.has(shot.id) ? "대표 이미지" : "대표 이미지로 지정"}
            </button>
            <button
              className="shot-button"
              aria-label="이미지 삭제"
              disabled={busy}
              onClick={() => setRemoving(true)}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
        {removing && (
          <div className="shot-delete" role="group" aria-label="삭제 확인">
            <span>이 렌더샷을 삭제할까요?</span>
            <button
              className="shot-button"
              disabled={busy}
              onClick={() => setRemoving(false)}
            >
              취소
            </button>
            <button
              className="shot-button"
              disabled={busy}
              onClick={() =>
                void change(() => deleteShot(shot.id, projectId), true)
              }
            >
              삭제 확인
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    )
  return (
    <section className="shot-gallery">
      <div className="shot-gallery-head">
        <h3>
          렌더샷 <span>{filtered.length}</span>
        </h3>
        <div className="shot-buttons">
          {filter === projectId && projectShots.length > 0 && (
            <button
              type="button"
              className="shot-button"
              onClick={() => setComposing(true)}
            >
              <Share2 size={16} />
              포트폴리오 만들기
            </button>
          )}
          <label>
            프로젝트{" "}
            <select
              aria-label="프로젝트"
              value={filter ?? ""}
              onChange={(e) => setFilter(e.target.value || null)}
            >
              <option value="">모든 프로젝트</option>
              {[...projects].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {filtered.length ? (
        <div className="shot-grid">
          {filtered.map((s) => (
            <Tile
              key={s.id}
              shot={s}
              cover={covers.has(s.id)}
              open={() => navigate(s.id)}
            />
          ))}
        </div>
      ) : (
        <div className="shot-empty">
          <ImageIcon size={28} />
          <p>촬영한 렌더샷이 없어요.</p>
          <small>촬영한 이미지를 이 브라우저에서 다시 볼 수 있어요.</small>
        </div>
      )}
    </section>
  )
}
