import * as THREE from 'three'
import { createContourMaterial, createEyeMaterial } from '../shaders'
import { EYES } from '../motion/contour'
import { relational } from '../engine/relational'

export interface ContourPaint {
  /** Radius of the rest circle in world units (1 contour unit). */
  R: number
  /** Centre in the parent's space. */
  x: number
  y: number
  opacity: number
  /** Glass colours. */
  tint: string
  rim: string
  halo: string
  haloAmount: number
  time: number
  motion: number
  /** Eye pills: gaze -1..1 (y up), lid 0 (open)..1, squint 0..1.2 (eye height factor), open 0..1, eye colour opacity. */
  gx: number
  gy: number
  lid: number
  squint: number
  open: number
  eyeOpacity: number
  /** Shear along x per unit y (follow-through lean). */
  shear: number
  /** Mutual illumination: unit direction to the nearest other light (world, y up), strength 0..1 and its colour. */
  mutualX: number
  mutualY: number
  mutual: number
  mutualColor: string
}

export const defaultPaint = (): ContourPaint => ({
  R: 48, x: 0, y: 0, opacity: 1, tint: '#a9c7e8', rim: '#bcd3ee', halo: '#a9c7e8', haloAmount: 0.3, time: 0, motion: 1,
  gx: 0, gy: 0, lid: 0, squint: 1, open: 1, eyeOpacity: 1, shear: 0,
  mutualX: 0, mutualY: 0, mutual: 0, mutualColor: '#ffffff',
})

/** The original art's eyes sit a little right of the body centre (a neutral glance). */
const FACE_DX = 0.14
const HALO_W = 0.6
/** Inner rings as fractions of the outline (about the centroid); the first ones are close so the rim gradient is exact. */
const RINGS = [0.94, 0.8, 0.52]

/** Distance (contour units) from a point to the closed polyline of n points. */
function distToOutline(px: number, py: number, pts: ArrayLike<number>, n: number): number {
  let best = Infinity
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1
    const ax = pts[2 * i]
    const ay = pts[2 * i + 1]
    const bx = pts[2 * j] - ax
    const by = pts[2 * j + 1] - ay
    const l2 = bx * bx + by * by || 1e-9
    let t = ((px - ax) * bx + (py - ay) * by) / l2
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const dx = px - (ax + bx * t)
    const dy = py - (ay + by * t)
    const d = dx * dx + dy * dy
    if (d < best) best = d
  }
  return Math.sqrt(best)
}

/**
 * Draws a Pet contour: a triangulated mesh (centre, inner rings, outline, halo ring) with the glass material and two
 * separate pill-eye meshes. `aD` is the true distance inward from the outline (contour units; negative in the halo), so the
 * glass reads the same at any shape. Pure three; the React layer only owns lifetime. Points are in contour units (y up).
 */
export class ContourRenderer {
  readonly group = new THREE.Group()
  readonly body: THREE.Mesh
  readonly eyes: [THREE.Mesh, THREE.Mesh]
  readonly material = createContourMaterial()
  readonly eyeMat = createEyeMaterial()
  readonly n: number
  private pos: Float32Array
  private dist: Float32Array
  private p: Float32Array
  private geo = new THREE.BufferGeometry()
  private col = new THREE.Color()
  private static quad = new THREE.PlaneGeometry(1, 1)

  constructor(n: number, renderOrder = 10) {
    this.n = n
    const K = RINGS.length
    // vertex layout: 0 centre | rings 1..K (inner first = ring K) | outline | halo
    const V = (K + 2) * n + 1
    this.pos = new Float32Array(V * 3)
    this.dist = new Float32Array(V)
    this.p = new Float32Array(V * 2)
    const ringBase = (r: number) => 1 + r * n // r = 0 .. K (K = outline), K + 1 = halo
    const idx: number[] = []
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      idx.push(0, ringBase(0) + i, ringBase(0) + j)
      for (let r = 0; r <= K; r++) {
        const a = ringBase(r)
        const b = ringBase(r + 1)
        idx.push(a + i, b + i, b + j, a + i, b + j, a + j)
      }
    }
    this.geo.setIndex(idx)
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    this.geo.setAttribute('aD', new THREE.BufferAttribute(this.dist, 1).setUsage(THREE.DynamicDrawUsage))
    this.geo.setAttribute('aP', new THREE.BufferAttribute(this.p, 2).setUsage(THREE.DynamicDrawUsage))
    this.body = new THREE.Mesh(this.geo, this.material)
    this.body.frustumCulled = false
    this.body.renderOrder = renderOrder
    this.eyes = [new THREE.Mesh(ContourRenderer.quad, this.eyeMat), new THREE.Mesh(ContourRenderer.quad, this.eyeMat.clone())]
    for (const e of this.eyes) {
      e.renderOrder = renderOrder + 0.01
      e.frustumCulled = false
    }
    this.group.add(this.body, this.eyes[0], this.eyes[1])
  }

  /** Update from a contour (unit space, y up) and paint. Everything is written in the group's local space. */
  update(pts: ArrayLike<number>, o: ContourPaint): void {
    const n = this.n
    const { R, x, y, shear } = o
    let cx = 0
    let cy = 0
    for (let i = 0; i < n; i++) {
      cx += pts[2 * i]
      cy += pts[2 * i + 1]
    }
    cx /= n
    cy /= n
    const put = (v: number, px: number, py: number, d: number) => {
      // shear (lean) acts on the unit-space y, then scale to world
      const sx = px + shear * py
      this.pos[3 * v] = x + sx * R
      this.pos[3 * v + 1] = y + py * R
      this.pos[3 * v + 2] = 0
      this.p[2 * v] = px
      this.p[2 * v + 1] = py
      this.dist[v] = d
    }
    const K = RINGS.length
    put(0, cx, cy, distToOutline(cx, cy, pts, n))
    for (let r = 0; r < K; r++) {
      const f = RINGS[K - 1 - r]
      for (let i = 0; i < n; i++) {
        const qx = cx + (pts[2 * i] - cx) * f
        const qy = cy + (pts[2 * i + 1] - cy) * f
        put(1 + r * n + i, qx, qy, distToOutline(qx, qy, pts, n))
      }
    }
    for (let i = 0; i < n; i++) {
      const px = pts[2 * i]
      const py = pts[2 * i + 1]
      put(1 + K * n + i, px, py, 0)
      // halo ring: out along the blend of the edge normal and the radial direction
      const a = (i + n - 1) % n
      const b = (i + 1) % n
      let nx = pts[2 * b + 1] - pts[2 * a + 1]
      let ny = -(pts[2 * b] - pts[2 * a])
      const nl = Math.hypot(nx, ny) || 1
      nx /= nl
      ny /= nl
      let rx = px - cx
      let ry = py - cy
      const rl = Math.hypot(rx, ry) || 1
      rx /= rl
      ry /= rl
      let ox = nx + rx
      let oy = ny + ry
      const ol = Math.hypot(ox, oy) || 1
      ox /= ol
      oy /= ol
      put(1 + (K + 1) * n + i, px + ox * HALO_W, py + oy * HALO_W, -HALO_W)
    }
    this.geo.attributes.position.needsUpdate = true
    this.geo.attributes.aP.needsUpdate = true
    this.geo.attributes.aD.needsUpdate = true
    const u = this.material.uniforms
    u.uTint.value.set(o.tint)
    u.uRim.value.set(o.rim)
    u.uHalo.value.set(o.halo)
    u.uHaloAmount.value = o.haloAmount
    u.uOpacity.value = o.opacity
    u.uTime.value = o.time
    u.uMotion.value = o.motion
    u.uMutual.value.set(o.mutualX, o.mutualY, o.mutual)
    u.uMutualCol.value.set(o.mutualColor)
    // eyes: face anchored on the centroid; gaze shifts them (GlowLab: .3 R sideways, .16 R vertical), lid / squint set the height
    // The original eyes are always pills (7.6 x 16.5 in the 168 art). A blink may flatten them to a line, a squint narrows
    // them, but at rest and under emotion they never become dots: the pill keeps at least a 1.7 : 1 height to width.
    const openF = Math.max(0.04, o.open)
    const ew = EYES.hw * 2 * R * (1 + 0.1 * (1 - Math.min(1, o.squint)))
    const restH = EYES.hh * 2 * R * Math.min(1.15, Math.max(0.78, o.squint))
    const openH = Math.max(restH * openF, ew * 1.7 * Math.min(1, Math.max(0, (openF - 0.2) / 0.4)))
    const eh = Math.max(openH * (1 - o.lid * 0.96), ew * 0.22)
    const ey = (EYES.y + o.gy * 0.16) * R
    for (let k = 0; k < 2; k++) {
      const sx = k === 0 ? -1 : 1
      const ex = (sx * EYES.x + FACE_DX + o.gx * 0.3) * R
      const m = this.eyes[k]
      m.position.set(x + (cx * R) + ex + shear * ey, y + cy * R + ey, 0.01)
      const Q = 2.4 * Math.max(ew, eh) * 0.5 + ew
      m.scale.set(2 * Q, 2 * Q, 1)
      const mat = m.material as THREE.ShaderMaterial
      mat.uniforms.uHalf.value.set(ew / 2, eh / 2)
      mat.uniforms.uQ.value = Q
      // in Darkness the eyes dim with the individual light (they stay readable, never vanish)
      mat.uniforms.uOpacity.value = o.eyeOpacity * o.opacity * (0.3 + 0.7 * relational.individual)
      mat.uniforms.uColor.value.copy(this.col.set('#f4f8ff'))
    }
  }

  setVisible(v: boolean): void {
    this.group.visible = v
  }

  dispose(): void {
    this.geo.dispose()
    this.material.dispose()
    this.eyeMat.dispose()
    ;(this.eyes[1].material as THREE.Material).dispose()
  }
}
