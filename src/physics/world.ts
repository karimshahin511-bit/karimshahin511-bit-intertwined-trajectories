/**
 * Small continuous physics for the experience (design-pixel space, y down like Figma).
 * Semi-implicit Euler bodies, spring-damper targets, softened inverse-square magnetic
 * fields, drag with fling carry-over, verlet ropes, fixed-timestep accumulator.
 */

export interface Vec2 {
  x: number
  y: number
}

export interface Body {
  id: string
  pos: Vec2
  vel: Vec2
  /** Accumulated force for this step (cleared each substep). */
  force: Vec2
  mass: number
  /** Collision/interaction radius (design px). */
  radius: number
  /** Linear drag coefficient (1/s). */
  drag: number
  /** If set, a spring-damper pulls the body toward target. */
  target: Vec2 | null
  stiffness: number
  damping: number
  /** Pinned bodies integrate nothing (still movable by hand). */
  pinned: boolean
  /** Hard cap on speed (px/s). */
  maxSpeed: number
  /** Multiplier of the pointer Proximity pull (default 1, 0 = ignores the pointer). */
  magnet?: number
  /** Takes part in soft collisions (default true). */
  collide?: boolean
}

export interface BodyInit {
  id: string
  x: number
  y: number
  mass?: number
  radius?: number
  drag?: number
  stiffness?: number
  damping?: number
  pinned?: boolean
  maxSpeed?: number
  magnet?: number
  collide?: boolean
}

export function createBody(init: BodyInit): Body {
  return {
    id: init.id,
    pos: { x: init.x, y: init.y },
    vel: { x: 0, y: 0 },
    force: { x: 0, y: 0 },
    mass: init.mass ?? 1,
    radius: init.radius ?? 60,
    drag: init.drag ?? 2.2,
    target: null,
    stiffness: init.stiffness ?? 40,
    damping: init.damping ?? 9,
    pinned: init.pinned ?? false,
    maxSpeed: init.maxSpeed ?? 2400,
    magnet: init.magnet ?? 1,
    collide: init.collide ?? true,
  }
}

export const len = (v: Vec2) => Math.hypot(v.x, v.y)

/** Spring-damper force toward target (critically damped when damping = 2*sqrt(k*m)). */
export function springForce(pos: Vec2, vel: Vec2, target: Vec2, k: number, c: number, out: Vec2 = { x: 0, y: 0 }): Vec2 {
  out.x = (target.x - pos.x) * k - vel.x * c
  out.y = (target.y - pos.y) * k - vel.y * c
  return out
}

export interface FieldOptions {
  /** Positive attracts, negative repels. */
  strength: number
  /** Plummer-style softening length (px) so force stays finite at r -> 0. */
  softening?: number
  /** Hard cap on force magnitude. */
  maxForce?: number
  /** Beyond this distance the field is zero (px). Infinity by default. */
  range?: number
}

/**
 * Force on `a` due to a point source at `b`: F = s * d / (r^2 + eps^2)^(3/2) (inverse-square, softened).
 * Magnitude clamped to maxForce. Returned vector points from a toward b when strength > 0.
 */
export function fieldForce(a: Vec2, b: Vec2, o: FieldOptions, out: Vec2 = { x: 0, y: 0 }): Vec2 {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const r2 = dx * dx + dy * dy
  const range = o.range ?? Infinity
  if (r2 > range * range) {
    out.x = 0
    out.y = 0
    return out
  }
  const eps = o.softening ?? 30
  const inv = o.strength / Math.pow(r2 + eps * eps, 1.5)
  let fx = dx * inv
  let fy = dy * inv
  const max = o.maxForce ?? Infinity
  const m = Math.hypot(fx, fy)
  if (m > max) {
    fx = (fx / m) * max
    fy = (fy / m) * max
  }
  out.x = fx
  out.y = fy
  return out
}

export interface FieldPair extends FieldOptions {
  a: Body
  b: Body
  /** If true, only `a` is moved (b acts as fixed source). */
  oneWay?: boolean
}

export interface Rope {
  /** Points from head (index 0) to tail. */
  points: Vec2[]
  prev: Vec2[]
  restLength: number
  stiffness: number
  damping: number
  gravity: Vec2
}

export function createRope(n: number, origin: Vec2, dir: Vec2, segment: number, opts: Partial<Pick<Rope, 'stiffness' | 'damping' | 'gravity'>> = {}): Rope {
  const points: Vec2[] = []
  const prev: Vec2[] = []
  for (let i = 0; i < n; i++) {
    const p = { x: origin.x + dir.x * segment * i, y: origin.y + dir.y * segment * i }
    points.push(p)
    prev.push({ ...p })
  }
  return { points, prev, restLength: segment, stiffness: opts.stiffness ?? 0.9, damping: opts.damping ?? 0.985, gravity: opts.gravity ?? { x: 0, y: 0 } }
}

/** Verlet integration + distance constraints; head point is pinned to `head`. */
export function stepRope(r: Rope, head: Vec2, dt: number, iterations = 4): void {
  const n = r.points.length
  if (n === 0) return
  const g = r.gravity
  for (let i = 1; i < n; i++) {
    const p = r.points[i]
    const q = r.prev[i]
    const vx = (p.x - q.x) * r.damping
    const vy = (p.y - q.y) * r.damping
    q.x = p.x
    q.y = p.y
    p.x += vx + g.x * dt * dt
    p.y += vy + g.y * dt * dt
  }
  r.points[0].x = head.x
  r.points[0].y = head.y
  r.prev[0].x = head.x
  r.prev[0].y = head.y
  for (let it = 0; it < iterations; it++) {
    r.points[0].x = head.x
    r.points[0].y = head.y
    for (let i = 0; i < n - 1; i++) {
      const a = r.points[i]
      const b = r.points[i + 1]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 1e-6
      const diff = ((d - r.restLength) / d) * r.stiffness
      if (i === 0) {
        b.x -= dx * diff
        b.y -= dy * diff
      } else {
        const hx = dx * diff * 0.5
        const hy = dy * diff * 0.5
        a.x += hx
        a.y += hy
        b.x -= hx
        b.y -= hy
      }
    }
  }
}

interface Sample {
  t: number
  x: number
  y: number
}

export interface ProximityField {
  enabled: boolean
  pos: Vec2
  strength: number
  range: number
}

export interface SoftCollisions {
  enabled: boolean
  /** Fraction of the summed radii that counts as contact (the characters are mostly halo). */
  scale: number
  /** Acceleration per px of overlap (1/s^2). */
  stiffness: number
  /** Normal relative-velocity damping (1/s). */
  damping: number
}

/** The two characters of the story: the Pet and the one it meets (the Other, later the Partner). */
const isPetId = (id: string) => id === 'pet'
const isCompanionId = (id: string) => id === 'other' || id === 'partner'

/**
 * Personal space (owner feedback: the two characters may share an orbit but never touch or overlap). A hard positional
 * constraint between the Pet and its companion, whatever the scene's targets, fields or a drag ask: closer than
 * `scale * (ra + rb)` they are moved apart along the line between them (a grabbed or pinned body stays put, the other
 * takes the whole correction) and their closing speed is removed. Returns the correction applied (px).
 */
export function keepApart(a: Body, b: Body, scale: number, fixedA = false, fixedB = false): number {
  const min = (a.radius + b.radius) * scale
  let dx = b.pos.x - a.pos.x
  let dy = b.pos.y - a.pos.y
  let d = Math.hypot(dx, dy)
  if (d >= min) return 0
  if (d < 1e-3) {
    dx = 1
    dy = 0
    d = 1e-3
  }
  const nx = dx / d
  const ny = dy / d
  const over = min - d
  const fa = fixedA || a.pinned
  const fb = fixedB || b.pinned
  if (fa && fb) return 0
  const wa = fa ? 0 : fb ? 1 : 0.5
  const wb = 1 - wa
  a.pos.x -= nx * over * wa
  a.pos.y -= ny * over * wa
  b.pos.x += nx * over * wb
  b.pos.y += ny * over * wb
  // no closing speed along the contact normal
  const rv = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny
  if (rv < 0) {
    if (!fa) {
      a.vel.x += nx * rv * wa
      a.vel.y += ny * rv * wa
    }
    if (!fb) {
      b.vel.x -= nx * rv * wb
      b.vel.y -= ny * rv * wb
    }
  }
  return over
}

/** Smooth 0..1 pull profile of the Proximity field: 0 at `range`, ~1 around a third of the range, soft near 0. */
export function proximityFalloff(d: number, range: number): number {
  if (d >= range) return 0
  const t = 1 - d / range
  const edge = Math.min(1, d / 48)
  return t * t * edge * edge * (3 - 2 * edge)
}

/** Accumulate the soft collision force between two bodies into their `force` (mass-weighted). Returns overlap px (0 when apart). */
export function softCollide(a: Body, b: Body, c: SoftCollisions, grabbedA = false, grabbedB = false): number {
  const dx = b.pos.x - a.pos.x
  const dy = b.pos.y - a.pos.y
  const min = (a.radius + b.radius) * c.scale
  const d2 = dx * dx + dy * dy
  if (d2 >= min * min) return 0
  const d = Math.sqrt(d2) || 1e-3
  const nx = dx / d
  const ny = dy / d
  const overlap = min - d
  const rv = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny
  // a damped contact spring along the normal (never attractive): bodies are eased apart and settle at the rim
  const mag = Math.max(0, overlap * c.stiffness - rv * c.damping)
  const m = Math.min(a.mass, b.mass)
  if (!grabbedA && !a.pinned) {
    a.force.x -= nx * mag * m
    a.force.y -= ny * mag * m
  }
  if (!grabbedB && !b.pinned) {
    b.force.x += nx * mag * m
    b.force.y += ny * mag * m
  }
  return overlap
}

export interface PhysicsOptions {
  /** Fixed step in seconds. */
  fixedDt?: number
  /** Max substeps per frame (avoids spiral of death). */
  maxSubsteps?: number
}

export class PhysicsWorld {
  bodies: Body[] = []
  fields: FieldPair[] = []
  ropes: { rope: Rope; head: Body }[] = []
  readonly fixedDt: number
  readonly maxSubsteps: number
  time = 0
  private acc = 0
  private grabbed: Body | null = null
  private grabOffset: Vec2 = { x: 0, y: 0 }
  private samples: Sample[] = []
  /** Pointer attractor/repeller (acts on all non-grabbed bodies if strength != 0). */
  pointer: { pos: Vec2; active: boolean } & FieldOptions = { pos: { x: 0, y: 0 }, active: false, strength: 0, softening: 60, maxForce: 2500, range: 420 }
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null = null
  /**
   * Proximity: a gentle magnetic field around the pointer. Bodies within `range` px are drawn toward it
   * (strength > 0) or away from it (< 0); the pull fades smoothly to zero at the range and near the pointer itself.
   * `strength` is the peak acceleration (px/s^2). Fed by PhysicsProvider from the live pointer.
   */
  proximity: ProximityField = { enabled: false, pos: { x: 0, y: 0 }, strength: 260, range: 200 }
  /**
   * Soft collisions: bodies closer than `scale * (ra + rb)` are pushed apart by a spring, never a hard stop,
   * with damping along the contact normal. A grabbed body pushes others but is never pushed itself.
   */
  collisions: SoftCollisions = { enabled: false, scale: 0.5, stiffness: 60, damping: 11 }
  /** Personal space between the Pet and its companion (see keepApart); always on. Multiple of the summed radii: a body's
   * radius is about its drawn body, so 1.3 leaves a visible gap of light between them in every scene. */
  personalSpace = { enabled: true, scale: 1.3 }
  /** True while a rewind is replaying history: the world (and step machines) must not advance. */
  rewinding = false
  /** Bodies a hook registered as draggable (cursor / hover feedback). */
  draggables = new Set<Body>()
  private tmp: Vec2 = { x: 0, y: 0 }

  constructor(opts: PhysicsOptions = {}) {
    this.fixedDt = opts.fixedDt ?? 1 / 120
    this.maxSubsteps = opts.maxSubsteps ?? 8
  }

  add(body: Body): Body {
    this.bodies.push(body)
    return body
  }

  remove(body: Body): void {
    this.bodies = this.bodies.filter((b) => b !== body)
    this.fields = this.fields.filter((f) => f.a !== body && f.b !== body)
    this.ropes = this.ropes.filter((r) => r.head !== body)
    if (this.grabbed === body) this.grabbed = null
  }

  addField(f: FieldPair): FieldPair {
    this.fields.push(f)
    return f
  }

  addRope(head: Body, rope: Rope): Rope {
    this.ropes.push({ rope, head })
    return rope
  }

  get isDragging(): boolean {
    return this.grabbed != null
  }

  /** Begin dragging a body; it follows the pointer exactly until release. */
  grab(body: Body, x: number, y: number, now = this.time): void {
    this.grabbed = body
    this.grabOffset = { x: body.pos.x - x, y: body.pos.y - y }
    body.vel.x = 0
    body.vel.y = 0
    this.samples = [{ t: now, x, y }]
  }

  dragTo(x: number, y: number, now = this.time): void {
    if (!this.grabbed) return
    this.samples.push({ t: now, x, y })
    while (this.samples.length > 2 && now - this.samples[0].t > 0.12) this.samples.shift()
    this.grabbed.pos.x = x + this.grabOffset.x
    this.grabbed.pos.y = y + this.grabOffset.y
  }

  /** Release and fling with the recent pointer velocity (velocity carry-over). */
  release(now = this.time): Vec2 {
    const b = this.grabbed
    this.grabbed = null
    const out = { x: 0, y: 0 }
    if (!b) return out
    const s = this.samples
    if (s.length >= 2) {
      const first = s[0]
      const last = s[s.length - 1]
      const dt = Math.max(1e-3, last.t - first.t)
      if (now - last.t < 0.12) {
        out.x = (last.x - first.x) / dt
        out.y = (last.y - first.y) / dt
      }
    }
    const m = Math.hypot(out.x, out.y)
    if (m > b.maxSpeed) {
      out.x = (out.x / m) * b.maxSpeed
      out.y = (out.y / m) * b.maxSpeed
    }
    b.vel.x = out.x
    b.vel.y = out.y
    this.samples = []
    return out
  }

  /** Advance by real frame time using the fixed-step accumulator. Returns substeps run. */
  step(frameDt: number): number {
    this.acc += Math.min(frameDt, 0.25)
    let n = 0
    while (this.acc >= this.fixedDt && n < this.maxSubsteps) {
      this.substep(this.fixedDt)
      this.acc -= this.fixedDt
      n++
    }
    if (n === this.maxSubsteps) this.acc = 0
    return n
  }

  /** Interpolation factor between last two fixed states (for render smoothing). */
  get alpha(): number {
    return this.acc / this.fixedDt
  }

  private substep(dt: number): void {
    this.time += dt
    for (const b of this.bodies) {
      b.force.x = 0
      b.force.y = 0
    }
    for (const b of this.bodies) {
      if (b.target && b !== this.grabbed) {
        springForce(b.pos, b.vel, b.target, b.stiffness * b.mass, b.damping * b.mass, this.tmp)
        b.force.x += this.tmp.x
        b.force.y += this.tmp.y
      }
    }
    for (const f of this.fields) {
      fieldForce(f.a.pos, f.b.pos, f, this.tmp)
      if (f.a !== this.grabbed) {
        f.a.force.x += this.tmp.x
        f.a.force.y += this.tmp.y
      }
      if (!f.oneWay && f.b !== this.grabbed) {
        f.b.force.x -= this.tmp.x
        f.b.force.y -= this.tmp.y
      }
    }
    if (this.pointer.active && this.pointer.strength !== 0) {
      for (const b of this.bodies) {
        if (b === this.grabbed) continue
        fieldForce(b.pos, this.pointer.pos, this.pointer, this.tmp)
        b.force.x += this.tmp.x
        b.force.y += this.tmp.y
      }
    }
    const px = this.proximity
    if (px.enabled && px.strength !== 0) {
      for (const b of this.bodies) {
        if (b === this.grabbed || b.pinned || !b.magnet) continue
        const dx = px.pos.x - b.pos.x
        const dy = px.pos.y - b.pos.y
        const d = Math.hypot(dx, dy)
        const f = proximityFalloff(d, px.range) * px.strength * b.magnet
        if (f === 0) continue
        b.force.x += (dx / d) * f * b.mass
        b.force.y += (dy / d) * f * b.mass
      }
    }
    if (this.collisions.enabled) {
      const bs = this.bodies
      for (let i = 0; i < bs.length; i++) {
        if (bs[i].collide === false) continue
        for (let j = i + 1; j < bs.length; j++) {
          if (bs[j].collide === false) continue
          softCollide(bs[i], bs[j], this.collisions, bs[i] === this.grabbed, bs[j] === this.grabbed)
        }
      }
    }
    for (const b of this.bodies) {
      if (b === this.grabbed || b.pinned) continue
      // semi-implicit Euler: v first, then x with the new v
      const ax = b.force.x / b.mass - b.vel.x * b.drag
      const ay = b.force.y / b.mass - b.vel.y * b.drag
      b.vel.x += ax * dt
      b.vel.y += ay * dt
      const sp = Math.hypot(b.vel.x, b.vel.y)
      if (sp > b.maxSpeed) {
        b.vel.x = (b.vel.x / sp) * b.maxSpeed
        b.vel.y = (b.vel.y / sp) * b.maxSpeed
      }
      b.pos.x += b.vel.x * dt
      b.pos.y += b.vel.y * dt
      if (this.bounds) {
        const bd = this.bounds
        if (b.pos.x < bd.minX) { b.pos.x = bd.minX; b.vel.x = Math.abs(b.vel.x) * 0.4 }
        if (b.pos.x > bd.maxX) { b.pos.x = bd.maxX; b.vel.x = -Math.abs(b.vel.x) * 0.4 }
        if (b.pos.y < bd.minY) { b.pos.y = bd.minY; b.vel.y = Math.abs(b.vel.y) * 0.4 }
        if (b.pos.y > bd.maxY) { b.pos.y = bd.maxY; b.vel.y = -Math.abs(b.vel.y) * 0.4 }
      }
    }
    if (this.personalSpace.enabled) {
      const pet = this.bodies.find((b) => isPetId(b.id))
      if (pet) for (const o of this.bodies) if (isCompanionId(o.id)) keepApart(pet, o, this.personalSpace.scale, pet === this.grabbed, o === this.grabbed)
    }
    for (const r of this.ropes) stepRope(r.rope, r.head.pos, dt)
  }

  dispose(): void {
    this.bodies = []
    this.fields = []
    this.ropes = []
    this.grabbed = null
    this.samples = []
    this.draggables.clear()
  }

  /** The body currently held by the pointer, if any. */
  get held(): Body | null {
    return this.grabbed
  }
}
