import * as THREE from 'three'
import { createContourMaterial, createEyeMaterial } from '../shaders'
import { EYES } from '../motion/contour'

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
}

export const defaultPaint = (): ContourPaint => ({
  R: 48, x: 0, y: 0, opacity: 1, tint: '#a9c7e8', rim: '#bcd3ee', halo: '#a9c7e8', haloAmount: 0.3, time: 0, motion: 1,
  gx: 0, gy: 0, lid: 0, squint: 1, open: 1, eyeOpacity: 1, shear: 0,
})

const HALO_W = 0.55
const INNER = 0.5

/**
 * Draws a Pet contour: a triangulated mesh (centre, inner ring, outline, halo ring) with the glass material and two
 * separate pill-eye meshes. Pure three; the React layer only owns lifetime. Points are in contour units (y up).
 */
export class ContourRenderer {
  readonly group = new THREE.Group()
  readonly body: THREE.Mesh
  readonly eyes: [THREE.Mesh, THREE.Mesh]
  readonly material = createContourMaterial()
  readonly eyeMat = createEyeMaterial()
  readonly n: number
  private pos: Float32Array
  private rn: Float32Array
  private p: Float32Array
  private geo = new THREE.BufferGeometry()
  private col = new THREE.Color()
  private static quad = new THREE.PlaneGeometry(1, 1)

  constructor(n: number, renderOrder = 10) {
    this.n = n
    const V = 3 * n + 1
    this.pos = new Float32Array(V * 3)
    this.rn = new Float32Array(V)
    this.p = new Float32Array(V * 2)
    this.rn[0] = 0
    for (let i = 0; i < n; i++) {
      this.rn[1 + i] = INNER
      this.rn[1 + n + i] = 1
      this.rn[1 + 2 * n + i] = 1 + HALO_W
    }
    const idx: number[] = []
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      idx.push(0, 1 + i, 1 + j)
      idx.push(1 + i, 1 + n + i, 1 + n + j, 1 + i, 1 + n + j, 1 + j)
      idx.push(1 + n + i, 1 + 2 * n + i, 1 + 2 * n + j, 1 + n + i, 1 + 2 * n + j, 1 + n + j)
    }
    this.geo.setIndex(idx)
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    this.geo.setAttribute('aRn', new THREE.BufferAttribute(this.rn, 1))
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
    const put = (v: number, px: number, py: number) => {
      // shear (lean) acts on the unit-space y, then scale to world
      const sx = px + shear * py
      this.pos[3 * v] = x + sx * R
      this.pos[3 * v + 1] = y + py * R
      this.pos[3 * v + 2] = 0
      this.p[2 * v] = px
      this.p[2 * v + 1] = py
    }
    put(0, cx, cy)
    for (let i = 0; i < n; i++) {
      const px = pts[2 * i]
      const py = pts[2 * i + 1]
      put(1 + i, cx + (px - cx) * INNER, cy + (py - cy) * INNER)
      put(1 + n + i, px, py)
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
      put(1 + 2 * n + i, px + ox * HALO_W, py + oy * HALO_W)
    }
    this.geo.attributes.position.needsUpdate = true
    this.geo.attributes.aP.needsUpdate = true
    const u = this.material.uniforms
    u.uTint.value.set(o.tint)
    u.uRim.value.set(o.rim)
    u.uHalo.value.set(o.halo)
    u.uHaloAmount.value = o.haloAmount
    u.uOpacity.value = o.opacity
    u.uTime.value = o.time
    u.uMotion.value = o.motion
    // eyes: face anchored on the centroid; gaze shifts them (GlowLab: .3 R sideways, .16 R vertical), lid / squint set the height
    const open = Math.max(0.04, o.open * (1 - o.lid * 0.92) * Math.min(1.15, o.squint))
    const ew = EYES.hw * 2 * R * (1 + 0.15 * (1 - Math.min(1, o.squint)))
    const eh = EYES.hh * 2 * R * open
    const ey = (EYES.y + o.gy * 0.16) * R
    for (let k = 0; k < 2; k++) {
      const sx = k === 0 ? -1 : 1
      const ex = (sx * EYES.x + o.gx * 0.3) * R
      const m = this.eyes[k]
      m.position.set(x + (cx * R) + ex + shear * ey, y + cy * R + ey, 0.01)
      const hh = Math.max(eh, ew * 0.25)
      m.scale.set(4 * (ew / 2), 4 * (hh / 2), 1)
      const mat = m.material as THREE.ShaderMaterial
      mat.uniforms.uHalf.value.set(ew / 2, hh / 2)
      mat.uniforms.uOpacity.value = o.eyeOpacity * o.opacity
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
