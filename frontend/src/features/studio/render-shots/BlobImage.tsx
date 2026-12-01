import { useEffect, useRef } from "react"

export function BlobImage({ image, alt }: { image: Blob; alt: string }) {
  const element = useRef<HTMLImageElement>(null)
  useEffect(
    function attachImage() {
      const node = element.current
      if (!node) return
      const url = URL.createObjectURL(image)
      node.src = url
      return () => {
        node.removeAttribute("src")
        URL.revokeObjectURL(url)
      }
    },
    [image]
  )
  return <img ref={element} alt={alt} />
}
