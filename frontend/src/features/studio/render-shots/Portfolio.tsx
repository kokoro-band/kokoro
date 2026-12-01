import { useEffect, useRef, useState } from "react"
import { ChevronLeft, Download, Share2 } from "lucide-react"
import { BlobImage } from "./BlobImage"
import { preparePortfolio } from "./prepare-portfolio"
import type { Shot } from "./types"

function DownloadPortfolio({ file }: { file: File }) {
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(
    function attachDownload() {
      const node = link.current!
      const url = URL.createObjectURL(file)
      node.href = url
      return () => {
        node.removeAttribute("href")
        URL.revokeObjectURL(url)
      }
    },
    [file]
  )
  return (
    <a className="shot-button" ref={link} download={file.name}>
      <Download size={16} />
      포트폴리오 다운로드
    </a>
  )
}

export function Portfolio({
  projectId,
  name,
  shots,
  close,
}: {
  projectId: string
  name: string
  shots: Shot[]
  close: () => void
}) {
  const [selected, setSelected] = useState<string[]>([])
  const [ready, setReady] =
    useState<Awaited<ReturnType<typeof preparePortfolio>>>()
  const [preparing, setPreparing] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const valid =
    selected.length > 0 &&
    selected.every((id) => shots.some((shot) => shot.id === id))
  function toggle(id: string) {
    setReady(undefined)
    setError("")
    setStatus("")
    setSelected((previous) =>
      previous.includes(id)
        ? previous.filter((value) => value !== id)
        : [...previous, id]
    )
  }
  async function prepare() {
    const controller = new AbortController()
    request.current?.abort()
    request.current = controller
    setPreparing(true)
    setError("")
    setStatus("")
    try {
      const result = await preparePortfolio(
        projectId,
        name,
        selected,
        controller.signal
      )
      if (!controller.signal.aborted) setReady(result)
    } catch {
      if (!controller.signal.aborted)
        setError(
          "사진을 불러오지 못했어요. 갤러리에서 사진을 다시 선택해 주세요."
        )
    } finally {
      if (!controller.signal.aborted) setPreparing(false)
    }
  }
  let supportsSharing = false
  if (
    ready &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  ) {
    try {
      supportsSharing = navigator.canShare({ files: ready.files })
    } catch {
      /* File sharing is optional on this device. */
    }
  }
  async function share() {
    if (!ready || sharing || !valid) return
    const signal = request.current?.signal
    setSharing(true)
    setStatus("")
    try {
      await navigator.share({ title: name, files: ready.files })
      if (!signal?.aborted) setStatus("사진을 공유했어요.")
    } catch (error) {
      if (!signal?.aborted)
        setStatus(
          error instanceof DOMException && error.name === "AbortError"
            ? "공유를 취소했어요."
            : "공유를 시작하지 못했어요. 파일을 내려받아 주세요."
        )
    } finally {
      if (!signal?.aborted) setSharing(false)
    }
  }
  return (
    <section className="shot-gallery shot-portfolio">
      <button type="button" className="shot-text-button" onClick={close}>
        <ChevronLeft size={18} />
        갤러리로 돌아가기
      </button>
      <h3>{name} 포트폴리오</h3>
      <p>사진을 보여주고 싶은 순서로 선택하세요.</p>
      <div className="shot-grid">
        {shots.map((shot) => {
          const index = selected.indexOf(shot.id)
          return (
            <button
              key={shot.id}
              type="button"
              className="shot-tile"
              aria-pressed={index !== -1}
              aria-label={shot.name}
              onClick={() => toggle(shot.id)}
              disabled={preparing || sharing}
            >
              <span className="shot-tile-photo">
                <BlobImage image={shot.thumbnail} alt="" />
                {index !== -1 && (
                  <span className="portfolio-order">{index + 1}</span>
                )}
              </span>
              <strong>{shot.name}</strong>
            </button>
          )
        })}
      </div>
      <div className="portfolio-actions">
        <span>{selected.length}장 선택</span>
        {ready && valid ? (
          <>
            {supportsSharing && (
              <button
                type="button"
                className="shot-primary"
                onClick={() => void share()}
                disabled={sharing}
              >
                <Share2 size={16} />
                기기로 공유
              </button>
            )}
            <DownloadPortfolio file={ready.documentFile} />
          </>
        ) : (
          <button
            type="button"
            className="shot-primary"
            disabled={!valid || preparing}
            onClick={() => void prepare()}
          >
            {preparing ? "사진을 준비하는 중…" : "선택한 사진 준비하기"}
          </button>
        )}
      </div>
      {ready && valid && !supportsSharing && (
        <p>이 브라우저에서는 파일을 내려받아 공유할 수 있어요.</p>
      )}
      {selected.length > 0 && !valid && (
        <p role="alert">
          선택한 사진이 삭제되었어요. 갤러리에서 사진을 다시 선택해 주세요.
        </p>
      )}
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
