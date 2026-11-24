export async function makeThumbnail(png: Blob, maxSize = 400) {
  const image = await createImageBitmap(png)
  try {
    const scale = Math.min(1, maxSize / Math.max(image.width, image.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext("2d")
    if (!context) throw new Error("작은 미리보기 이미지를 만들지 못했어요.")
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error("작은 미리보기 이미지를 만들지 못했어요.")),
        "image/jpeg",
        0.84
      )
    })
  } finally {
    image.close()
  }
}
