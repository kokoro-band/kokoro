import { loadPortfolioShots } from "./gallery-storage"

function filename(name: string) {
  return (
    name
      .replace(/[<>:"/\\|?*]/g, "")
      .trim()
      .slice(0, 110) || "렌더샷"
  )
}

function readDataUrl(blob: Blob, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    signal.throwIfAborted()
    const reader = new FileReader()
    const abort = () => reader.abort()
    signal.addEventListener("abort", abort, { once: true })
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.onabort = () => reject(signal.reason)
    reader.onloadend = () => signal.removeEventListener("abort", abort)
    reader.readAsDataURL(blob)
  })
}

export async function preparePortfolio(
  projectId: string,
  name: string,
  ids: string[],
  signal: AbortSignal
) {
  const entries = await loadPortfolioShots(projectId, ids, signal)
  const files: File[] = []
  const html = document.implementation.createHTMLDocument(name + " 포트폴리오")
  html.documentElement.lang = "ko"
  const charset = html.createElement("meta")
  charset.setAttribute("charset", "utf-8")
  html.head.prepend(charset)
  const viewport = html.createElement("meta")
  viewport.name = "viewport"
  viewport.content = "width=device-width, initial-scale=1"
  const style = html.createElement("style")
  style.textContent = `
    * { box-sizing: border-box }
    html { color-scheme: light; background: #f7f8f5; color: #24372f; font: 16px/1.55 system-ui, sans-serif }
    body { max-width: 1000px; margin: auto; padding: clamp(20px, 6vw, 76px) }
    h1 { font-size: clamp(1.8rem, 5vw, 3.2rem); margin: 0 0 1.2em; overflow-wrap: anywhere }
    figure { margin: 0 0 2em; break-inside: avoid }
    img { display: block; width: 100%; height: auto; border-radius: 12px }
    figcaption { margin-top: .5em; font-weight: 600; overflow-wrap: anywhere }
    @media print { html { background: white } body { padding: 0 } }
  `
  html.head.append(viewport, style)
  const heading = html.createElement("h1")
  heading.textContent = name
  html.body.append(heading)
  for (const [index, { shot, image }] of entries.entries()) {
    const figure = html.createElement("figure")
    const photo = html.createElement("img")
    photo.src = await readDataUrl(image, signal)
    photo.alt = shot.name
    const caption = html.createElement("figcaption")
    caption.textContent = shot.name
    figure.append(photo, caption)
    html.body.append(figure)
    const prefix = String(index + 1).padStart(2, "0")
    files.push(
      new File([image], prefix + "-" + filename(shot.name) + ".png", {
        type: "image/png",
      })
    )
  }
  signal.throwIfAborted()
  const documentFile = new File(
    ["<!doctype html>\n", html.documentElement.outerHTML],
    filename(name) + "-포트폴리오.html",
    { type: "text/html;charset=utf-8" }
  )
  return { documentFile, files }
}
