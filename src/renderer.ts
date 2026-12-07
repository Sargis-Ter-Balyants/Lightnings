import { PALETTES, QUALITY } from './config.ts'
import type { Palette, Quality } from './config.ts'
import { clamp, mix, seededRandom, TAU } from './geometry.ts'
import type { Point } from './geometry.ts'
import type { Bolt, Simulation } from './simulation.ts'

const PIXEL_BUDGET = 3_850_000

export function resolution(width: number, height: number, dpr: number, quality: Quality) {
  return Math.min(
    dpr,
    QUALITY[quality].dpr,
    Math.sqrt(PIXEL_BUDGET / (width * height)),
    4096 / Math.max(width, height),
  )
}

function rgba(hex: string, alpha: number) {
  const color = Number.parseInt(hex.slice(1), 16)
  return `rgba(${color >> 16},${(color >> 8) & 255},${color & 255},${alpha})`
}

interface FieldParticle {
  x: number
  y: number
  size: number
  phase: number
  alpha: number
}

export class Renderer {
  private readonly context: CanvasRenderingContext2D
  private readonly dust: FieldParticle[] = []
  private readonly sprites = new Map<string, HTMLCanvasElement>()
  private width = 1
  private height = 1
  private ratio = 1

  private readonly canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D is unavailable')
    this.context = context
    const random = seededRandom(53749)
    for (let index = 0; index < 410; index++) {
      this.dust.push({
        x: random(),
        y: random(),
        size: mix(0.45, 1.65, random() ** 2),
        phase: random() * TAU,
        alpha: mix(0.16, 0.77, random() ** 2),
      })
    }
  }

  resize(width: number, height: number, quality: Quality) {
    const scale = resolution(width, height, window.devicePixelRatio || 1, quality)
    const pixelWidth = Math.max(1, Math.floor(width * scale))
    const pixelHeight = Math.max(1, Math.floor(height * scale))
    this.width = width
    this.height = height
    this.ratio = scale
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight
  }

  draw(simulation: Simulation) {
    const ctx = this.context
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    ctx.clearRect(0, 0, this.width, this.height)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    this.drawField(simulation)

    const { mode, palette, intensity, glow, enhanced } = simulation.settings
    const colors = PALETTES[palette]
    const energy = mix(0.25, enhanced ? 1.21 : 0.82, intensity / 100)
    const bloom = glow / 100
    ctx.globalCompositeOperation = 'lighter'

    if (mode === 'orb')
      this.drawOrbBase(simulation.orb, simulation.orbRadius, palette, energy, bloom)
    if (mode === 'plasma') this.drawGlobe(simulation, energy, bloom)
    if (mode === 'storm') {
      for (const bolt of simulation.bolts) {
        const opacity = this.envelope(bolt)
        this.halo(
          bolt.from,
          simulation.view.height * 0.39,
          bolt.color,
          opacity * bloom * energy * 0.32,
        )
        this.halo(
          bolt.to,
          simulation.view.width * 0.14,
          bolt.color,
          opacity * bloom * energy * 0.24,
        )
      }
    }

    if (mode === 'plasma') {
      ctx.save()
      ctx.beginPath()
      ctx.arc(simulation.center.x, simulation.center.y, simulation.globeRadius, 0, TAU)
      ctx.clip()
    }
    for (const bolt of simulation.bolts)
      this.drawBolt(bolt, colors.core, energy, bloom, QUALITY[simulation.quality].layers)
    this.drawSparks(simulation, energy)
    if (mode === 'plasma') ctx.restore()

    if (mode === 'orb') this.drawOrbDetail(simulation, energy, bloom)
    if (mode === 'plasma')
      this.drawNode(
        simulation.center,
        Math.max(13, simulation.globeRadius * 0.115),
        palette,
        energy,
        bloom,
      )
    if (mode === 'tesla') {
      this.drawElectrode(simulation.left, 1, simulation, energy, bloom)
      this.drawElectrode(simulation.right, -1, simulation, energy, bloom)
    }
    if (mode === 'freeform') {
      this.drawNode(simulation.source, 24, palette, energy, bloom)
      this.drawNode(simulation.target, 18, palette, energy, bloom)
      this.drawRing(simulation.target, 33, colors.colors[0], 0.42, true)
      this.drawRing(simulation.source, 39, colors.colors[1], 0.38, true)
    }

    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  private drawField(simulation: Simulation) {
    const ctx = this.context
    const { mode, palette, background, particles, glow } = simulation.settings
    const colors = PALETTES[palette].colors
    const point = mode === 'orb' ? simulation.orb : simulation.center
    const { width, height } = simulation.view
    ctx.globalCompositeOperation = 'lighter'
    if (background !== 'black' && mode !== 'storm') {
      this.halo(point, Math.min(width, height) * 0.73, colors[1], (0.16 * glow) / 100)
      this.halo(
        { x: point.x - width * 0.17, y: point.y + height * 0.2 },
        Math.min(width, height) * 0.52,
        colors[0],
        (0.09 * glow) / 100,
      )
      const radius = mode === 'plasma' ? simulation.globeRadius : Math.min(width, height) * 0.32
      this.drawRing(point, radius * 1.15, colors[1], 0.19)
      this.drawRing(point, radius * 1.31, colors[0], 0.165, true)
      this.drawRing(point, radius * 1.56, colors[1], 0.125)
      const orbit = new Path2D()
      orbit.ellipse(point.x, point.y, radius * 1.55, radius * 0.43, -0.28, 0, TAU)
      const inner = radius * 1.31
      for (let index = 0; index < 32; index++) {
        const angle = (index * TAU) / 32
        const outer = inner + (index % 4 === 0 ? 8 : 3)
        const x = Math.cos(angle)
        const y = Math.sin(angle)
        orbit.moveTo(point.x + x * inner, point.y + y * inner)
        orbit.lineTo(point.x + x * outer, point.y + y * outer)
      }
      ctx.strokeStyle = rgba(colors[0], 0.115)
      ctx.lineWidth = 0.8
      ctx.stroke(orbit)
    }
    const count = Math.round(
      ((simulation.quality === 'low' ? 190 : this.dust.length) * particles) / 100,
    )
    for (let index = 0; index < count; index++) {
      const star = this.dust[index]
      const x =
        (star.x * this.width + Math.sin(simulation.time * 0.17 + star.phase) * 6 + this.width) %
        this.width
      const y =
        (star.y * this.height + Math.sin(simulation.time * 0.13 + star.phase) * 5 + this.height) %
        this.height
      const opacity = star.alpha * (0.68 + Math.sin(simulation.time + star.phase) * 0.15)
      ctx.globalAlpha = opacity * (mode === 'storm' ? 0.35 : 0.67)
      ctx.fillStyle = index % 4 ? colors[index % colors.length] : '#e2ecff'
      ctx.fillRect(x, y, star.size, star.size)
      if (index % 19 === 0) {
        ctx.globalAlpha *= 0.24
        ctx.fillRect(x - 1.8, y + 0.35, 4.6, 0.65)
        ctx.fillRect(x + 0.35, y - 1.8, 0.65, 4.6)
      }
    }
    ctx.globalAlpha = 1
  }

  private drawRing(point: Point, radius: number, color: string, opacity: number, dashed = false) {
    const ctx = this.context
    ctx.beginPath()
    ctx.arc(point.x, point.y, radius, 0, TAU)
    ctx.setLineDash(dashed ? [2, 7] : [])
    ctx.strokeStyle = rgba(color, opacity)
    ctx.lineWidth = 0.8
    ctx.stroke()
    ctx.setLineDash([])
  }

  private glowSprite(color: string) {
    let canvas = this.sprites.get(color)
    if (canvas) return canvas
    canvas = document.createElement('canvas')
    canvas.width = canvas.height = 160
    const ctx = canvas.getContext('2d')!
    const fade = ctx.createRadialGradient(80, 80, 0, 80, 80, 80)
    fade.addColorStop(0, color)
    fade.addColorStop(0.18, rgba(color, 0.77))
    fade.addColorStop(0.48, rgba(color, 0.24))
    fade.addColorStop(1, rgba(color, 0))
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 160, 160)
    this.sprites.set(color, canvas)
    return canvas
  }

  private halo(point: Point, radius: number, color: string, opacity: number) {
    const ctx = this.context
    ctx.globalAlpha = clamp(opacity, 0, 1)
    ctx.drawImage(
      this.glowSprite(color),
      point.x - radius,
      point.y - radius,
      radius * 2,
      radius * 2,
    )
    ctx.globalAlpha = 1
  }

  private orbSprite(palette: Palette) {
    const id = 'orb-' + palette
    let canvas = this.sprites.get(id)
    if (canvas) return canvas
    canvas = document.createElement('canvas')
    canvas.width = canvas.height = 384
    const ctx = canvas.getContext('2d')!
    const theme = PALETTES[palette]
    const gradient = ctx.createRadialGradient(192, 192, 0, 192, 192, 192)
    gradient.addColorStop(0, rgba(theme.core, 0.95))
    gradient.addColorStop(0.041, rgba(theme.core, 0.83))
    gradient.addColorStop(0.125, rgba(theme.colors[0], 0.61))
    gradient.addColorStop(0.28, rgba(theme.colors[1], 0.36))
    gradient.addColorStop(0.55, rgba(theme.colors[1], 0.14))
    gradient.addColorStop(0.83, rgba(theme.colors[2], 0.13))
    gradient.addColorStop(0.91, rgba(theme.colors[1], 0.26))
    gradient.addColorStop(0.95, rgba(theme.colors[0], 0.32))
    gradient.addColorStop(0.97, rgba(theme.colors[2], 0.13))
    gradient.addColorStop(1, rgba(theme.colors[1], 0))
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 384, 384)
    this.sprites.set(id, canvas)
    return canvas
  }

  private drawOrbBase(
    point: Point,
    radius: number,
    palette: Palette,
    energy: number,
    bloom: number,
  ) {
    const ctx = this.context
    const colors = PALETTES[palette]
    this.halo(point, radius * 2.32, colors.colors[1], 0.42 * energy * bloom)
    this.halo(point, radius * 1.55, colors.colors[2], 0.34 * energy * bloom)
    ctx.globalAlpha = Math.min(1, energy * 1.17)
    ctx.drawImage(
      this.orbSprite(palette),
      point.x - radius,
      point.y - radius,
      radius * 2,
      radius * 2,
    )
    ctx.globalAlpha = 1
    this.drawRing(point, radius * 0.945, colors.colors[0], energy * 0.54)
    this.drawRing(point, radius * 0.985, colors.colors[2], energy * 0.25)
  }

  private drawOrbDetail(simulation: Simulation, energy: number, bloom: number) {
    const ctx = this.context
    const { orb, orbRadius: radius, time } = simulation
    const colors = PALETTES[simulation.settings.palette]
    const weave = simulation.quality === 'low' ? 11 : 20
    for (let line = 0; line < weave; line++) {
      const phase = (line * TAU) / weave
      const angle = phase + Math.sin(time * 0.18) * 0.35
      const directionX = Math.cos(angle)
      const directionY = Math.sin(angle)
      const lift = Math.sin(line * 6.07 + 0.7) * 0.85
      const span = radius * (0.42 + 0.51 * Math.abs(Math.cos(phase * 2.54)))
      ctx.beginPath()
      for (let step = 0; step <= 28; step++) {
        const t = step / 28
        const r = t * span
        const ripple =
          (Math.sin(t * 11 + phase * 4 + time * 1.15) * 0.23 +
            Math.sin(t * 26 + phase - time * 1.65) * 0.087 +
            Math.sin(t * 79 - phase * 5 + time * 0.9) * 0.026 +
            lift * t * 0.39) *
          radius *
          Math.sin(t * Math.PI * 0.93)
        ctx.lineTo(
          orb.x + directionX * r - directionY * ripple,
          orb.y + directionY * r + directionX * ripple,
        )
      }
      ctx.strokeStyle = rgba(
        colors.colors[line % colors.colors.length],
        energy * mix(0.17, 0.38, Math.abs(Math.sin(line * 2.13))),
      )
      ctx.lineWidth = line % 4 === 0 ? 1.35 : 0.65
      ctx.stroke()
    }
    this.halo(orb, radius * 0.24, colors.core, Math.min(0.85, energy * (0.48 + bloom * 0.63)))
    this.halo(orb, radius * 0.55, colors.colors[0], 0.48 * energy * bloom)
  }

  private drawGlobe(simulation: Simulation, energy: number, bloom: number) {
    const ctx = this.context
    const { center, globeRadius: radius } = simulation
    const theme = PALETTES[simulation.settings.palette]
    this.halo(center, radius * 1.15, theme.colors[1], 0.19 * energy * bloom)
    this.drawRing(center, radius, theme.colors[0], 0.59)
    this.drawRing(center, radius + 3, theme.colors[1], 0.3)
    ctx.beginPath()
    ctx.arc(center.x, center.y, radius - 1.5, 3.57, 5.15)
    ctx.strokeStyle = rgba(theme.core, 0.23)
    ctx.lineWidth = 2
    ctx.stroke()
  }

  private drawNode(point: Point, radius: number, palette: Palette, energy: number, bloom: number) {
    const theme = PALETTES[palette]
    const ctx = this.context
    this.halo(point, radius * 3.2, theme.colors[0], energy * bloom * 0.7)
    this.halo(point, radius, theme.core, energy * 0.88)
    this.drawRing(point, radius * 0.87, theme.colors[0], Math.min(0.8, energy + 0.12))
    ctx.beginPath()
    ctx.arc(point.x, point.y, radius * 0.26, 0, TAU)
    ctx.fillStyle = rgba(theme.core, 0.62 * energy)
    ctx.fill()
  }

  private drawElectrode(
    point: Point,
    direction: number,
    simulation: Simulation,
    energy: number,
    bloom: number,
  ) {
    const ctx = this.context
    const palette = simulation.settings.palette
    const colors = PALETTES[palette]
    const size = clamp(simulation.view.width / 16, 25, 65)
    const gradient = ctx.createLinearGradient(
      point.x,
      point.y,
      point.x - direction * size * 2,
      point.y,
    )
    gradient.addColorStop(0, rgba(colors.colors[0], 0.52))
    gradient.addColorStop(1, rgba(colors.colors[1], 0.04))
    ctx.fillStyle = gradient
    const tail = point.x - direction * size
    ctx.fillRect(Math.min(point.x, tail), point.y - 5, size, 10)
    for (let index = 1; index < 7; index++) {
      const x = point.x - ((index * size) / 7) * direction
      const radius = 9 + index * 2.7
      ctx.beginPath()
      ctx.ellipse(x, point.y, 3.2, radius, 0, 0, TAU)
      ctx.strokeStyle = rgba(colors.colors[0], 0.36 - index * 0.026)
      ctx.lineWidth = 1.2
      ctx.stroke()
    }
    this.drawNode(point, 15, palette, energy, bloom)
  }

  private envelope(bolt: Bolt) {
    const progress = bolt.age / bolt.life
    const rise = Math.sin((Math.min(progress / 0.15, 1) * Math.PI) / 2)
    const flicker = 0.9 + 0.1 * Math.sin(bolt.age * 25 + bolt.phase)
    return rise * (1 - progress) ** 1.35 * flicker
  }

  private drawBolt(bolt: Bolt, core: string, energy: number, bloom: number, layers: number) {
    const opacity = this.envelope(bolt) * energy
    if (opacity < 0.018) return
    const ctx = this.context
    const thick = new Path2D()
    const middle = new Path2D()
    const fine = new Path2D()
    const dx0 = bolt.from.x - bolt.start.x
    const dy0 = bolt.from.y - bolt.start.y
    const dx = bolt.to.x - bolt.end.x - dx0
    const dy = bolt.to.y - bolt.end.y - dy0

    for (const path of bolt.paths) {
      let previousX = 0
      let previousY = 0
      let previousPath: Path2D | undefined
      const last = path.points.length - 1
      for (let index = 0; index <= last; index++) {
        const point = path.points[index]
        const fade = path.width === 1 ? 1 - (index / last) * 0.32 : 1 - (index / last) * 0.77
        const weight = path.width * fade
        const batch = weight > 0.69 ? thick : weight > 0.34 ? middle : fine
        const x = point.x + dx0 + dx * point.t
        const y =
          point.y + dy0 + dy * point.t + (bolt.bend ? Math.sin(point.t * Math.PI) * bolt.bend : 0)
        if (index > 0) {
          if (batch !== previousPath) batch.moveTo(previousX, previousY)
          batch.lineTo(x, y)
        }
        previousX = x
        previousY = y
        previousPath = index > 0 ? batch : undefined
      }
    }

    if (layers >= 4 && bloom > 0.05) {
      ctx.strokeStyle = rgba(bolt.color, opacity * bloom * 0.095)
      ctx.lineWidth = bolt.width * mix(7, 15, bloom)
      ctx.stroke(thick)
      if (layers === 5) {
        ctx.strokeStyle = rgba(bolt.color, opacity * bloom * 0.078)
        ctx.lineWidth *= 1.6
        ctx.stroke(thick)
      }
    }

    ctx.strokeStyle = rgba(bolt.color, opacity * bloom * 0.31)
    ctx.lineWidth = bolt.width * mix(1.8, 4.5, bloom)
    ctx.stroke(thick)
    ctx.lineWidth *= 0.54
    ctx.stroke(middle)

    ctx.strokeStyle = rgba(bolt.color, opacity * 0.87)
    ctx.lineWidth = bolt.width * 1.25
    ctx.stroke(thick)
    ctx.lineWidth = bolt.width * 0.67
    ctx.stroke(middle)
    ctx.strokeStyle = rgba(bolt.color, opacity * 0.73)
    ctx.lineWidth = bolt.width * 0.41
    ctx.stroke(fine)

    ctx.strokeStyle = rgba(core, opacity * 0.86)
    ctx.lineWidth = Math.max(0.55, bolt.width * 0.54)
    ctx.stroke(thick)
    ctx.strokeStyle = rgba(core, opacity * 0.44)
    ctx.lineWidth = Math.max(0.45, bolt.width * 0.28)
    ctx.stroke(middle)
  }

  private drawSparks(simulation: Simulation, energy: number) {
    const ctx = this.context
    const groups = new Map<string, [Path2D, Path2D, Path2D]>()
    for (const spark of simulation.sparks) {
      const remaining = 1 - spark.age / spark.life
      let paths = groups.get(spark.color)
      if (!paths) {
        paths = [new Path2D(), new Path2D(), new Path2D()]
        groups.set(spark.color, paths)
      }
      const path = paths[Math.min(2, Math.floor(remaining * 3))]
      const radius = spark.size * mix(0.48, 1, remaining)
      path.moveTo(spark.x + radius, spark.y)
      path.arc(spark.x, spark.y, radius, 0, TAU)
    }
    for (const [color, paths] of groups) {
      for (const [index, path] of paths.entries()) {
        ctx.fillStyle = rgba(color, energy * (0.16 + index * 0.27))
        ctx.fill(path)
      }
    }
  }
}
