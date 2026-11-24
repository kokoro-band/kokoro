import { Vector2 } from "three"
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js"

export class LampBloomPass extends ShaderPass {
  constructor() {
    super({
      name: "LampBloom",
      uniforms: {
        tDiffuse: { value: null },
        pixel: { value: new Vector2(1, 1) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 pixel;
        varying vec2 vUv;

        vec3 sceneColor(vec2 uv) {
          vec3 color = texture2D(tDiffuse, uv).rgb;
          // Non-finite samples on some drivers must not spread across the image.
          if (any(isnan(color)) || any(isinf(color))) return vec3(0.0);
          return max(color, vec3(0.0));
        }

        vec3 highlight(vec2 offset) {
          vec3 color = sceneColor(vUv + pixel * offset);
          float brightness = dot(color, vec3(0.2126, 0.7152, 0.0722));
          return min(color, vec3(4.0)) * smoothstep(1.25, 2.0, brightness);
        }

        void main() {
          vec3 glow = vec3(0.0);
          for (int i = 0; i < 8; i++) {
            float angle = float(i) * 0.785398;
            vec2 direction = vec2(cos(angle), sin(angle));
            glow += highlight(direction * 4.0) * 0.012;
            glow += highlight(direction * 10.0) * 0.007;
          }
          gl_FragColor = vec4(sceneColor(vUv) + glow, 1.0);
        }
      `,
    })
  }

  override setSize(width: number, height: number) {
    this.uniforms.pixel.value.set(1 / width, 1 / height)
  }
}
