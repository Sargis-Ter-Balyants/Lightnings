import { clamp, distance, mix, polar } from './geometry.ts'
import type { Point } from './geometry.ts'

export interface Vertex extends Point {
  t: number
}
export interface BoltPath {
  points: Vertex[]
  width: number
}
export interface LightningGeometry {
  paths: BoltPath[]
  segments: number
}

interface ShapeOptions {
  budget: number
  roughness: number
  branching: number
  branchReach?: number
  detail: number
}

function displacedPath(
  start: Vertex,
  end: Vertex,
  depth: number,
  roughness: number,
  random: () => number,
) {
  const points: Vertex[] = [start]
  function subdivide(a: Vertex, b: Vertex, steps: number, amplitude: number) {
    if (steps === 0) {
      points.push(b)
      return
    }
    const angle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2
    const displacement = (random() * 2 - 1) * amplitude
    const midpoint = polar({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, angle, displacement)
    const middle = { ...midpoint, t: (a.t + b.t) / 2 }
    subdivide(a, middle, steps - 1, amplitude * 0.54)
    subdivide(middle, b, steps - 1, amplitude * 0.54)
  }
  subdivide(start, end, depth, distance(start, end) * roughness)
  return points
}

export function makeLightning(
  start: Point,
  end: Point,
  random: () => number,
  options: ShapeOptions,
): LightningGeometry {
  const span = distance(start, end)
  if (span < 2 || options.budget < 1) return { paths: [], segments: 0 }

  const depth = clamp(Math.floor(Math.log2(span / 9)) + options.detail, 2, 6)
  const trunkDepth = Math.min(depth, Math.floor(Math.log2(options.budget)))
  const trunk = displacedPath(
    { ...start, t: 0 },
    { ...end, t: 1 },
    trunkDepth,
    options.roughness,
    random,
  )
  const paths: BoltPath[] = [{ points: trunk, width: 1 }]
  let segments = trunk.length - 1
  const forks = Math.min(Math.round(options.branching * 8), trunk.length - 2)
  const direction = Math.atan2(end.y - start.y, end.x - start.x)

  for (let index = 0; index < forks && options.budget - segments >= 4; index++) {
    const progress = (index + 0.55 + random() * 0.65) / (forks + 0.6)
    const origin = trunk[clamp(Math.round(progress * (trunk.length - 1)), 1, trunk.length - 2)]
    const spread = (0.34 + random() * 1.02) * (random() < 0.5 ? -1 : 1)
    const reach = options.branchReach ?? 1
    const length = Math.min(
      160 * reach,
      span * (0.07 + random() * 0.27) * reach * mix(1, 0.48, origin.t),
    )
    const tip = polar(origin, direction + spread, length)
    const forkDepth = Math.min(length > 37 && options.budget - segments >= 8 ? 3 : 2, trunkDepth)
    const branch = displacedPath(origin, { ...tip, t: origin.t }, forkDepth, 0.25, random)
    paths.push({ points: branch, width: mix(0.38, 0.68, random()) * mix(1, 0.63, origin.t) })
    segments += branch.length - 1

    if (
      options.branching > 0.55 &&
      length > 32 &&
      options.budget - segments >= 4 &&
      random() < 0.7
    ) {
      const joint = branch[Math.floor(branch.length / 2)]
      const twig = polar(joint, direction + spread * 1.75, length * 0.43)
      const points = displacedPath(joint, { ...twig, t: origin.t }, 2, 0.27, random)
      paths.push({ points, width: 0.23 })
      segments += points.length - 1
    }
  }
  return { paths, segments }
}
