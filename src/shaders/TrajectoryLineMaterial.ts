import * as THREE from 'three'

/** Ribbon geometry extruded in the vertex shader from a polyline (world units). */
export class RibbonGeometry extends THREE.BufferGeometry {
  readonly capacity: number
  private ctr: Float32Array
  private nrm: Float32Array
  private side: Float32Array
  private tt: Float32Array
  private ww: Float32Array
  private count = 0

  constructor(capacity: number) {
    super()
    this.capacity = capacity
    this.ctr = new Float32Array(capacity * 2 * 2)
    this.nrm = new Float32Array(capacity * 2 * 2)
    this.side = new Float32Array(capacity * 2)
    this.tt = new Float32Array(capacity * 2)
    this.ww = new Float32Array(capacity * 2).fill(1)
    const idx: number[] = []
    for (let i = 0; i < capacity - 1; i++) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    for (let i = 0; i < capacity; i++) {
      this.side[i * 2] = -1
      this.side[i * 2 + 1] = 1
    }
    this.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capacity * 2 * 3), 3))
    this.setAttribute('aCenter', new THREE.BufferAttribute(this.ctr, 2).setUsage(THREE.DynamicDrawUsage))
    this.setAttribute('aNormal', new THREE.BufferAttribute(this.nrm, 2).setUsage(THREE.DynamicDrawUsage))
    this.setAttribute('aSide', new THREE.BufferAttribute(this.side, 1))
    this.setAttribute('aT', new THREE.BufferAttribute(this.tt, 1).setUsage(THREE.DynamicDrawUsage))
    this.setAttribute('aW', new THREE.BufferAttribute(this.ww, 1).setUsage(THREE.DynamicDrawUsage))
    this.setIndex(idx)
    this.setDrawRange(0, 0)
  }

  /**
   * Update the centreline; pts are world-space xy. Extra capacity is ignored. `widths` (optional, one multiplier per
   * point) lets a ribbon swell and taper along its length (the comet); omitted = constant width.
   */
  /**
   * `ts` (optional): the parameter (0..1) of each point. A displaced copy of a line (an emotion's path drawn over it) must
   * keep the BASE line's parameter, or every progress / start / fade mask lands off the node it was computed for.
   */
  setPoints(pts: ReadonlyArray<{ x: number; y: number }>, widths?: ArrayLike<number>, count = pts.length, ts?: ArrayLike<number>): void {
    const n = Math.min(count, pts.length, this.capacity)
    this.count = n
    let total = 0
    const cum: number[] = [0]
    for (let i = 1; i < n; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
      cum.push(total)
    }
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)]
      const b = pts[Math.min(n - 1, i + 1)]
      let tx = b.x - a.x
      let ty = b.y - a.y
      const l = Math.hypot(tx, ty) || 1
      tx /= l
      ty /= l
      const t = ts ? ts[i] : total > 0 ? cum[i] / total : 0
      for (let s = 0; s < 2; s++) {
        const k = i * 2 + s
        this.ctr[k * 2] = pts[i].x
        this.ctr[k * 2 + 1] = pts[i].y
        this.nrm[k * 2] = -ty
        this.nrm[k * 2 + 1] = tx
        this.tt[k] = t
        this.ww[k] = widths ? widths[i] : 1
      }
    }
    this.attributes.aCenter.needsUpdate = true
    this.attributes.aNormal.needsUpdate = true
    this.attributes.aT.needsUpdate = true
    this.attributes.aW.needsUpdate = true
    this.setDrawRange(0, Math.max(0, (n - 1) * 6))
    this.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1e5)
  }

  get pointCount(): number {
    return this.count
  }
}

const vert = /* glsl */ `
attribute vec2 aCenter; attribute vec2 aNormal; attribute float aSide; attribute float aT; attribute float aW;
uniform float uHalfWidth; uniform float uTaper;
// a shooting star's trail (uTail 0..1): widest at the head, thinning behind it over uTailLen of the line
uniform float uTail; uniform float uTailLen; uniform float uProgress;
varying float vSide; varying float vT;
void main(){
  float taper = mix(1.0, smoothstep(0.0, 0.12, aT) * 0.85 + 0.15, uTaper);
  float tail = exp(-max(0.0, uProgress - aT) / max(1e-4, uTailLen));
  taper *= mix(1.0, 0.6 + 0.7 * tail, uTail);
  vec2 p = aCenter + aNormal * aSide * uHalfWidth * taper * aW;
  vSide = aSide; vT = aT;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
}
`

/**
 * Soft core + halo along the ribbon. v = across-ribbon coordinate (-1..1).
 * uCoreFrac is the core half-width as a fraction of the ribbon half-width.
 */
const frag = /* glsl */ `
precision highp float;
varying float vSide; varying float vT;
uniform vec3 uColor; uniform vec3 uGlow; uniform float uOpacity; uniform float uCoreFrac; uniform float uHaloAmount;
uniform float uProgress; uniform float uStart; uniform float uTime; uniform float uShimmer; uniform float uHeadGlow;
// the part of the line before uFadeTo fades by uFadeK (an old relationship fading as a new connection forms)
uniform float uFadeTo; uniform float uFadeK;
uniform float uTail; uniform float uTailLen; uniform float uGlint;
// a thin chromatic fringe along the line, cool on one side and warm on the other (the GlowLab lines)
uniform float uFringe;
// a line that starts or ends away from the others fades in / out over this fraction of its length, never cut off
uniform float uFadeIn; uniform float uFadeOut;
void main(){
  float r = abs(vSide);
  float aa = 0.08;
  float core = 1.0 - smoothstep(uCoreFrac - aa, uCoreFrac + aa, r);
  float halo = exp(-pow(r * 2.1, 2.0)) * uHaloAmount;
  float endMask = uProgress >= 0.999 ? 1.0 : smoothstep(uProgress, uProgress - 0.015, vT);
  float startMask = uStart <= 0.001 ? 1.0 : smoothstep(uStart - 0.001, uStart + 0.02, vT);
  float fadeMask = 1.0 - uFadeK * (1.0 - smoothstep(uFadeTo - 0.03, uFadeTo, vT));
  float ends = smoothstep(0.0, max(1e-4, uFadeIn), vT) * (1.0 - smoothstep(1.0 - max(1e-4, uFadeOut), 1.0, vT));
  float mask = endMask * startMask * fadeMask * ends;
  float shimmer = 1.0 + uShimmer * 0.25 * sin(vT * 90.0 - uTime * 2.2);
  float head = uHeadGlow * exp(-pow((uProgress - vT) * 18.0, 2.0));
  // the trail of a shooting star: bright at the head, the older light dimmer (never gone: it is remembered), with
  // small glints along it like stars
  float tail = exp(-max(0.0, uProgress - vT) / max(1e-4, uTailLen));
  float trail = mix(1.0, 0.62 + 0.38 * tail, uTail);
  float glint = uGlint * pow(max(0.0, sin(vT * 517.0) * sin(vT * 293.0 + uTime * 0.9)), 40.0) * core;
  vec3 col = (uColor * core * shimmer + uGlow * (halo + head * (1.0 - r))) * trail + vec3(1.0) * glint;
  float edge = exp(-pow((r - uCoreFrac - 0.07) * 9.0, 2.0)) * uFringe * trail;
  col += edge * (vSide > 0.0 ? vec3(0.35, 0.55, 1.0) : vec3(1.0, 0.55, 0.35));
  float a = clamp((core + halo * 0.8 + edge * 0.6) * trail + head * 0.6 + glint, 0.0, 1.0) * mask * uOpacity;
  gl_FragColor = vec4(col * a, a);
  #include <colorspace_fragment>
}
`

export interface TrajectoryOptions {
  color?: string
  glow?: string
}

/** Glowing ribbon along a polyline; animatable draw progress and width. Premultiplied additive. */
export function createTrajectoryLineMaterial(opts: TrajectoryOptions = {}) {
  return new THREE.ShaderMaterial({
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
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(opts.color ?? '#dbebff') },
      uGlow: { value: new THREE.Color(opts.glow ?? opts.color ?? '#cfe3ff') },
      uOpacity: { value: 1 },
      uHalfWidth: { value: 6 },
      uCoreFrac: { value: 0.3 },
      uHaloAmount: { value: 0.5 },
      uProgress: { value: 1 },
      uStart: { value: 0 },
      uTaper: { value: 0 },
      uTime: { value: 0 },
      uShimmer: { value: 0 },
      uHeadGlow: { value: 0 },
      uFadeTo: { value: 0 },
      uFadeK: { value: 0 },
      uTail: { value: 0 },
      uTailLen: { value: 0.12 },
      uGlint: { value: 0 },
      uFringe: { value: 0 },
      uFadeIn: { value: 0 },
      uFadeOut: { value: 0 },
    },
  })
}
export type TrajectoryLineMaterial = ReturnType<typeof createTrajectoryLineMaterial>

/** Sample piecewise cubic beziers (graph.json format) into a polyline. */
export function sampleCubics(
  start: readonly [number, number],
  segments: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
  perSegment = 10,
): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [{ x: start[0], y: start[1] }]
  let p0 = start
  for (const seg of segments) {
    const [c1, c2, p3] = seg
    for (let i = 1; i <= perSegment; i++) {
      const t = i / perSegment
      const u = 1 - t
      out.push({
        x: u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0],
        y: u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1],
      })
    }
    p0 = p3
  }
  return out
}

/** Catmull-Rom resample of arbitrary control points to n evenly spaced-in-parameter points. */
export function sampleCatmull(ctrl: ReadonlyArray<{ x: number; y: number }>, n: number, tension = 0.5): Array<{ x: number; y: number }> {
  if (ctrl.length < 2) return ctrl.map((p) => ({ ...p }))
  const curve = new THREE.CatmullRomCurve3(ctrl.map((p) => new THREE.Vector3(p.x, p.y, 0)), false, 'catmullrom', tension)
  return curve.getPoints(n - 1).map((v) => ({ x: v.x, y: v.y }))
}
