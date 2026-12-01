import { env, pipeline, RawImage } from "@huggingface/transformers"
import { candidateThreshold, furnitureCandidates } from "./photo-candidates"

async function readDetectionImage(photo: File) {
  const bitmap = await createImageBitmap(photo)
  try {
    // The pinned image processor uses at most 1,333 pixels on the long side.
    const scale = Math.min(1, 1333 / Math.max(bitmap.width, bitmap.height))
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale))
    )
    const context = canvas.getContext("2d")
    if (!context) throw new Error("사진을 읽을 수 없어요.")
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return RawImage.fromCanvas(canvas)
  } finally {
    bitmap.close()
  }
}

self.onmessage = async ({ data: photo }: MessageEvent<File>) => {
  try {
    env.allowLocalModels = false
    if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1
    const detect = await pipeline("object-detection", "Xenova/yolos-tiny", {
      revision: "4c9a10a995f309a4183e74e0f5e9963418e7462d",
      dtype: "q8",
      device: "wasm",
    })
    const image = await readDetectionImage(photo)
    const rows = await detect(image, {
      percentage: true,
      threshold: candidateThreshold,
    })
    self.postMessage(furnitureCandidates(rows))
  } catch {
    self.postMessage(null)
  }
}
