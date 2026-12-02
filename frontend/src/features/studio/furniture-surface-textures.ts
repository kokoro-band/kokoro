import { LoaderUtils, type Texture } from "three"
import type {
  GLTFLoaderPlugin,
  GLTFParser,
} from "three/addons/loaders/GLTFLoader.js"

export function sharedFurnitureSurfaces() {
  const surfaceTextures = new Map<string, Promise<Texture>>()

  // glTF normally caches per file. These four original images have the same
  // repeat sampler and UV channel in every model, including in WebXR.
  return (parser: GLTFParser): GLTFLoaderPlugin => ({
    name: "Kokoro shared furniture surfaces",
    loadTexture(index) {
      const source = parser.json.textures?.[index]?.source
      const uri: unknown = parser.json.images?.[source]?.uri
      if (
        typeof uri !== "string" ||
        !/^surfaces\/(linen|wood)-(tone|normal)\.png$/.test(uri)
      )
        return null
      const key = LoaderUtils.resolveURL(uri, parser.options.path)
      const cached = surfaceTextures.get(key)
      if (cached) return cached
      const pending = parser.loadTexture(index).then(
        (texture) => {
          // Three returns null for an unavailable optional surface. The base PBR
          // material stays usable and another model can retry the request.
          if (!texture) surfaceTextures.delete(key)
          return texture
        },
        (error: unknown) => {
          surfaceTextures.delete(key)
          throw error
        }
      )
      surfaceTextures.set(key, pending)
      return pending
    },
  })
}
