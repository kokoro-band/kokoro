/** Kept free of Three.js so 2D finish pickers stay out of the 3D chunk. */
export function floorTextureUrl(id: string) {
  return `${import.meta.env.BASE_URL}models/finishes/${id}-floor.webp`
}
