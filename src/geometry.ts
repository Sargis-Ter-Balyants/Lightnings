export interface Point {
  x: number
  y: number
}
export interface Bounds extends Point {
  width: number
  height: number
}
export const TAU = Math.PI * 2

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

export function mix(from: number, to: number, ratio: number) {
  return from + (to - from) * ratio
}

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function pointInCircle(point: Point, center: Point, radius: number) {
  return (point.x - center.x) ** 2 + (point.y - center.y) ** 2 <= radius ** 2
}

export function polar(center: Point, angle: number, radius: number): Point {
  return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius }
}

export function reflectedAxis(
  position: number,
  velocity: number,
  seconds: number,
  min: number,
  max: number,
) {
  const span = max - min
  if (span <= 0) return { position: (min + max) / 2, velocity }
  const offset = position - min + velocity * seconds
  const cycle = span * 2
  const phase = ((offset % cycle) + cycle) % cycle
  if (phase === 0) return { position: min, velocity: Math.abs(velocity) }
  if (phase === span) return { position: max, velocity: -Math.abs(velocity) }
  return phase < span
    ? { position: min + phase, velocity }
    : { position: min + cycle - phase, velocity: -velocity }
}

export function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
