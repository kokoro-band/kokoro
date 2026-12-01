import { useEffect, useState } from "react"
import type { PhotoCandidate } from "./photo-candidates"

export type DetectPhoto = (
  photo: File,
  signal: AbortSignal
) => Promise<PhotoCandidate[]>

export const detectPhoto: DetectPhoto = (photo, signal) =>
  new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(
      new URL("./photo-detection.worker.ts", import.meta.url),
      { type: "module" }
    )
    function close() {
      worker.terminate()
      signal.removeEventListener("abort", abort)
    }
    function abort() {
      close()
      reject(signal.reason)
    }
    signal.addEventListener("abort", abort, { once: true })
    worker.onmessage = ({ data }: MessageEvent<PhotoCandidate[] | null>) => {
      close()
      if (data) resolve(data)
      else reject(new Error("가구 후보를 찾지 못했어요."))
    }
    worker.onerror = () => {
      close()
      reject(new Error("가구 찾기를 시작하지 못했어요."))
    }
    worker.postMessage(photo)
  })

type Result = { photo: File; candidates: PhotoCandidate[] | null }

export function usePhotoCandidates(photo: File | null, detect: DetectPhoto) {
  const [result, setResult] = useState<Result | null>(null)
  useEffect(
    function detectSelectedPhoto() {
      if (!photo) return
      const controller = new AbortController()
      void detect(photo, controller.signal).then(
        (candidates) => {
          if (!controller.signal.aborted) setResult({ photo, candidates })
        },
        () => {
          if (!controller.signal.aborted) setResult({ photo, candidates: null })
        }
      )
      return () => controller.abort()
    },
    [photo, detect]
  )
  return result?.photo === photo ? result.candidates : undefined
}
