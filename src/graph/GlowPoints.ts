import * as THREE from 'three'

const vert = /* glsl */ `
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
uniform float uPx;
varying float vAlpha; varying vec3 vColor;
void main(){
  vAlpha = aAlpha; vColor = aColor;
  gl_PointSize = max(1.0, aSize * uPx);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
const frag = /* glsl */ `
precision highp float;
varying float vAlpha; varying vec3 vColor;
uniform float uSoft;
// 1: a four-point star (a bright heart, two thin crossed rays fading out), as the GlowLab nodes
uniform float uStar;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  float a = (1.0 - smoothstep(1.0 - uSoft, 1.0, r)) * vAlpha;
  if (uStar > 0.5) {
    vec2 q = abs(c) * 2.0;
    float rays = exp(-q.x * 34.0) * (1.0 - q.y) + exp(-q.y * 34.0) * (1.0 - q.x);
    float heart = exp(-r * r * 60.0);
    a = clamp(rays * 0.9 + heart, 0.0, 1.0) * (1.0 - smoothstep(0.85, 1.0, r)) * vAlpha;
  }
  gl_FragColor = vec4(vColor * a, a);
  #include <colorspace_fragment>
}
`

/** A batch of radial glow dots (premultiplied additive-ish). Size in symbol units, scaled by uPx. */
export class GlowPoints {
  readonly points: THREE.Points
  readonly material: THREE.ShaderMaterial
  private pos: Float32Array
  private size: Float32Array
  private alpha: Float32Array
  private color: Float32Array
  private tmp = new THREE.Color()
  readonly count: number

  constructor(count: number, soft: number, star = false) {
    this.count = count
    this.pos = new Float32Array(count * 3)
    this.size = new Float32Array(count)
    this.alpha = new Float32Array(count)
    this.color = new Float32Array(count * 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage))
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uPx: { value: 1 }, uSoft: { value: soft }, uStar: { value: star ? 1 : 0 } },
    })
    this.points = new THREE.Points(g, this.material)
    this.points.frustumCulled = false
  }

  /** x,y in symbol units (y down; flipped here). */
  set(i: number, x: number, y: number, size: number, alpha: number, color: string | THREE.Color): void {
    this.pos[i * 3] = x
    this.pos[i * 3 + 1] = -y
    this.pos[i * 3 + 2] = 0
    this.size[i] = size
    this.alpha[i] = alpha
    const c = typeof color === 'string' ? this.tmp.set(color) : color
    this.color[i * 3] = c.r
    this.color[i * 3 + 1] = c.g
    this.color[i * 3 + 2] = c.b
  }

  commit(pxScale: number): void {
    const a = this.points.geometry.attributes
    a.position.needsUpdate = true
    a.aSize.needsUpdate = true
    a.aAlpha.needsUpdate = true
    a.aColor.needsUpdate = true
    this.material.uniforms.uPx.value = pxScale
  }

  dispose(): void {
    this.points.geometry.dispose()
    this.material.dispose()
  }
}
