import { PALETTES, QUALITY } from './config.ts'
import type { Quality, Settings } from './config.ts'
import {
  clamp,
  distance,
  mix,
  pointInCircle,
  polar,
  reflectedAxis,
  seededRandom,
  TAU,
} from './geometry.ts'
import type { Bounds, Point } from './geometry.ts'
import { makeLightning } from './lightning.ts'
import type { LightningGeometry } from './lightning.ts'

export interface Bolt extends LightningGeometry {
  from: Point
  to: Point
  start: Point
  end: Point
  color: string
  age: number
  life: number
  width: number
  phase: number
  bend: number
}

export interface Spark extends Point {
  vx: number
  vy: number
  age: number
  life: number
  size: number
  color: string
}

export interface Pointer extends Point {
  active: boolean
  pressed: boolean
}
export type NodeName = 'source' | 'target'

export class Simulation {
  readonly bolts: Bolt[] = []
  readonly sparks: Spark[] = []
  readonly orb: Point = { x: 0, y: 0 }
  readonly source: Point = { x: 0, y: 0 }
  readonly target: Point = { x: 0, y: 0 }
  readonly left: Point = { x: 0, y: 0 }
  readonly right: Point = { x: 0, y: 0 }
  readonly pointer: Pointer = { x: 0, y: 0, active: false, pressed: false }
  readonly center: Point = { x: 0, y: 0 }
  view: Bounds = { x: 0, y: 0, width: 1, height: 1 }
  orbRadius = 1
  globeRadius = 1
  time = 0
  segments = 0
  private velocity = { x: 34, y: 22 }
  private drift = { x: 0, y: 0 }
  private credit = 0
  private cooldown = 0
  private random: () => number
  private initialized = false

  settings: Settings
  readonly seed: number
  quality: Quality

  constructor(settings: Settings, seed: number, quality: Quality) {
    this.settings = settings
    this.seed = seed
    this.quality = quality
    this.random = seededRandom(seed)
  }

  resize(view: Bounds) {
    const old = this.view
    this.view = view
    const { x, y, width, height } = view
    Object.assign(this.center, { x: x + width * 0.51, y: y + height * 0.53 })
    this.orbRadius = Math.max(8, Math.min(width * 0.157, height * 0.194, 151))
    this.globeRadius = Math.max(10, Math.min(width * 0.43, height * 0.385, 280))
    const span = Math.min(width * 0.31, height * 0.52)
    Object.assign(this.left, { x: this.center.x - span, y: this.center.y + height * 0.07 })
    Object.assign(this.right, { x: this.center.x + span, y: this.center.y - height * 0.075 })
    if (this.initialized) {
      for (const point of [this.source, this.target, this.orb, this.drift]) {
        point.x = x + ((point.x - old.x) / old.width) * width
        point.y = y + ((point.y - old.y) / old.height) * height
      }
      this.clearEntities()
      this.prime()
    } else {
      this.initialized = true
      this.reset()
    }
  }

  reset() {
    this.random = seededRandom(this.seed)
    this.time = 0
    this.credit = 0
    this.cooldown = 0
    this.velocity = { x: 34, y: 22 }
    this.pointer.active = false
    this.pointer.pressed = false
    Object.assign(this.drift, this.center)
    Object.assign(this.orb, this.center)
    Object.assign(this.source, {
      x: this.view.x + this.view.width * 0.24,
      y: this.view.y + this.view.height * 0.67,
    })
    Object.assign(this.target, {
      x: this.view.x + this.view.width * 0.77,
      y: this.view.y + this.view.height * 0.4,
    })
    this.clearEntities()
    this.prime()
  }

  clearEntities() {
    this.bolts.length = 0
    this.sparks.length = 0
    this.segments = 0
  }

  configure(settings: Settings, quality: Quality) {
    const modeChanged = this.settings.mode !== settings.mode
    const paletteChanged = this.settings.palette !== settings.palette
    const qualityChanged = this.quality !== quality
    this.settings = settings
    this.quality = quality
    if (modeChanged) this.reset()
    else if (paletteChanged || qualityChanged) {
      this.clearEntities()
      this.prime()
    }
  }

  nearestNode(point: Point, radius = 34): NodeName | undefined {
    const nearer =
      distance(point, this.source) <= distance(point, this.target) ? 'source' : 'target'
    return pointInCircle(point, this[nearer], radius) ? nearer : undefined
  }

  moveNode(node: NodeName, point: Point) {
    Object.assign(this[node], this.constrain(point, 17))
  }

  movePointer(point: Point) {
    Object.assign(this.pointer, point, { active: true })
  }

  burst() {
    if (this.cooldown > 0) return
    this.cooldown = this.settings.mode === 'storm' ? 0.46 : 0.24
    const quantity = this.settings.mode === 'storm' ? 1 : 3
    for (let index = 0; index < quantity; index++) this.spawn()
  }

  composeStill() {
    if (this.settings.mode === 'orb' && this.pointer.active) {
      Object.assign(this.orb, this.constrain(this.pointer, this.orbRadius * 0.89))
    }
    this.random = seededRandom(this.seed)
    this.clearEntities()
    this.prime()
  }

  step(seconds: number) {
    this.time += seconds
    this.cooldown = Math.max(0, this.cooldown - seconds)
    if (this.settings.mode === 'orb') this.updateOrb(seconds)

    for (let index = this.bolts.length - 1; index >= 0; index--) {
      const bolt = this.bolts[index]
      bolt.age += seconds
      if (bolt.age >= bolt.life) {
        this.segments -= bolt.segments
        this.bolts.splice(index, 1)
      }
    }

    for (let index = this.sparks.length - 1; index >= 0; index--) {
      const spark = this.sparks[index]
      spark.age += seconds
      if (spark.age >= spark.life) {
        this.sparks[index] = this.sparks[this.sparks.length - 1]
        this.sparks.pop()
        continue
      }
      spark.x += spark.vx * seconds
      spark.y += spark.vy * seconds
      spark.vy += 43 * seconds
    }

    const { mode, frequency, intensity } = this.settings
    const rate =
      mode === 'storm'
        ? mix(0.35, this.settings.enhanced ? 2.1 : 1.35, frequency / 100)
        : mix(2, 27, frequency / 100) * mix(0.54, 1.32, intensity / 100)
    this.credit += seconds * rate * (this.pointer.pressed && mode !== 'storm' ? 1.3 : 1)
    while (this.credit >= 1) {
      this.credit--
      this.spawn()
    }
  }

  private prime() {
    const count =
      this.settings.mode === 'storm' ? 1 : Math.round(mix(4, 15, this.settings.intensity / 100))
    for (let index = 0; index < count; index++) {
      this.spawn(mix(0.12, 0.59, index / count), index / count)
    }
  }

  private constrain(point: Point, radius: number): Point {
    const { x, y, width, height } = this.view
    const px = Math.min(radius, width / 2)
    const py = Math.min(radius, height / 2)
    return { x: clamp(point.x, x + px, x + width - px), y: clamp(point.y, y + py, y + height - py) }
  }

  private updateOrb(seconds: number) {
    const speed = this.settings.speed / 100
    const rangeX = this.view.width * 0.115
    const rangeY = this.view.height * 0.1
    const travel = seconds * speed * 2
    const x = reflectedAxis(
      this.drift.x,
      this.velocity.x,
      travel,
      this.center.x - rangeX,
      this.center.x + rangeX,
    )
    const y = reflectedAxis(
      this.drift.y,
      this.velocity.y,
      travel,
      this.center.y - rangeY,
      this.center.y + rangeY,
    )
    Object.assign(this.drift, { x: x.position, y: y.position })
    this.velocity = { x: x.velocity, y: y.velocity }
    const destination = this.pointer.active
      ? this.constrain(this.pointer, this.orbRadius * 0.89)
      : this.drift
    const ease = 1 - Math.exp(-seconds * (this.pointer.active ? mix(2.25, 7, speed) : 2.8))
    if (!pointInCircle(destination, this.orb, 0.1)) {
      this.orb.x = mix(this.orb.x, destination.x, ease)
      this.orb.y = mix(this.orb.y, destination.y, ease)
    }
  }

  private electrodes(fraction?: number) {
    const { mode } = this.settings
    const { x, y, width, height } = this.view
    const random = this.random
    const angle = (fraction ?? random()) * TAU
    if (mode === 'orb') {
      const vertical = Math.min(width, height) / height
      const outer = polar(this.orb, angle, this.orbRadius * mix(1.45, 3.05, random()))
      outer.y = this.orb.y + (outer.y - this.orb.y) * mix(0.95, 1.45, vertical)
      return { from: outer, to: this.orb, roughness: 0.24, bend: 0 }
    }

    if (mode === 'plasma') {
      const aimed = this.pointer.active && random() < 0.72
      const focus = Math.atan2(this.pointer.y - this.center.y, this.pointer.x - this.center.x)
      const rim = polar(
        this.center,
        aimed ? focus + (random() - 0.5) * 0.46 : angle,
        this.globeRadius * mix(0.89, 0.984, random()),
      )
      return { from: this.center, to: rim, roughness: 0.17, bend: 0 }
    }

    if (mode === 'storm') {
      const origin = fraction === undefined ? mix(0.22, 0.83, random()) : mix(0.51, 0.69, random())
      const strike = this.pointer.active
        ? clamp(this.pointer.x, x + width * 0.12, x + width * 0.89)
        : x + width * origin
      const from = {
        x: strike + (random() - 0.5) * width * 0.18,
        y: y + height * mix(0.1, 0.2, random()),
      }
      const to = { x: strike, y: y + height * mix(0.79, 0.91, random()) }
      return { from, to, roughness: 0.22, bend: 0 }
    }

    if (mode === 'tesla') {
      const bend = this.pointer.active
        ? clamp(this.pointer.y - this.center.y, -height * 0.32, height * 0.32)
        : Math.sin(this.time * 2 + angle) * height * 0.095
      return { from: this.left, to: this.right, roughness: 0.14, bend }
    }

    return { from: this.source, to: this.target, roughness: 0.19, bend: 0 }
  }

  private spawn(initialAge = 0, fraction?: number) {
    const limits = QUALITY[this.quality]
    const budget = limits.segments - this.segments
    if (budget < 12 || this.bolts.length >= limits.bolts) return

    const { from, to, roughness, bend } = this.electrodes(fraction)
    const { mode, branching, lifetime, thickness, palette } = this.settings
    const random = this.random
    const shape = makeLightning(from, to, random, {
      budget,
      roughness: roughness * mix(0.7, 1.2, random()),
      branching: clamp((branching / 100) * (mode === 'storm' ? 1.55 : 0.96), 0, 1),
      detail: this.quality === 'low' ? -1 : 0,
      branchReach: mode === 'storm' ? 1.9 : 1,
    })
    if (!shape.segments) return

    const colors = PALETTES[palette].colors
    const color = colors[Math.floor(random() * colors.length)]
    const life = mix(0.43, 1.42, lifetime / 100) * mix(0.75, 1.25, random())
    const width =
      mix(0.55, 2.8, thickness / 100) * mix(0.64, 1.35, random()) * (mode === 'storm' ? 1.45 : 1)
    this.bolts.push({
      ...shape,
      from,
      to,
      start: { ...from },
      end: { ...to },
      color,
      age: initialAge * life,
      life,
      width,
      phase: random() * TAU,
      bend,
    })
    this.segments += shape.segments
    const impact =
      mode === 'orb'
        ? polar(to, Math.atan2(from.y - to.y, from.x - to.x), this.orbRadius * 0.68)
        : to
    this.releaseSparks(impact, color)
  }

  private releaseSparks(origin: Point, color: string) {
    const density = this.settings.particles / 100
    const limit = Math.round(QUALITY[this.quality].particles * density)
    const count = Math.min(
      limit - this.sparks.length,
      Math.ceil(density * (this.settings.mode === 'storm' ? 35 : 12)),
    )
    for (let index = 0; index < count; index++) {
      const angle = this.random() * TAU
      const speed = mix(16, 110, this.random())
      const point = polar(origin, angle, this.random() * 13)
      this.sparks.push({
        ...point,
        color,
        age: this.random() * 0.13,
        life: mix(0.27, 1.3, this.random()),
        size: mix(0.35, 1.8, this.random()),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
      })
    }
  }
}
