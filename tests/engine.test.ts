import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Animation } from '../src/animation.ts'
import { DEFAULTS, MODES, QUALITY, validateSettings } from '../src/config.ts'
import type { Mode, Quality } from '../src/config.ts'
import { distance, pointInCircle, reflectedAxis, seededRandom } from '../src/geometry.ts'
import { makeLightning } from '../src/lightning.ts'
import { resolution } from '../src/renderer.ts'
import { Simulation } from '../src/simulation.ts'

const frame = { x: 0, y: 0, width: 840, height: 840 }
const orb = () => {
  const sim = new Simulation({ ...DEFAULTS }, 143, 'medium')
  sim.resize(frame)
  return sim
}

test('circle hits use Euclidean distance, including the boundary', () => {
  const center = { x: 0, y: 0 }
  assert.equal(distance(center, { x: 3, y: 4 }), 5)
  assert.equal(pointInCircle({ x: 3, y: 4 }, center, 5), true)
  assert.equal(pointInCircle({ x: 3, y: 10 }, center, 5), false)
  assert.equal(pointInCircle({ x: 10, y: 3 }, center, 5), false)
})

test('each reflected axis works independently, including multiple crossings', () => {
  assert.deepEqual(reflectedAxis(90, 25, 1, 0, 100), { position: 85, velocity: -25 })
  assert.deepEqual(reflectedAxis(12, -25, 1, 0, 100), { position: 13, velocity: 25 })
  assert.deepEqual(reflectedAxis(90, 25, 9, 0, 100), { position: 85, velocity: -25 })
  assert.deepEqual(reflectedAxis(100, 25, 0, 0, 100), { position: 100, velocity: -25 })
  assert.equal(reflectedAxis(5, 120, 1, 8, 12).position, 11)
})

test('midpoint displacement is seeded, anchored, branched and budgeted', () => {
  const start = { x: 20, y: 50 }
  const end = { x: 210, y: 170 }
  const options = { budget: 58, roughness: 0.3, branching: 0.96, detail: 0 }
  const shape = makeLightning(start, end, seededRandom(2026), options)
  assert.deepEqual(shape, makeLightning(start, end, seededRandom(2026), options))
  assert.notDeepEqual(shape, makeLightning(start, end, seededRandom(2027), options))
  const trunk = shape.paths[0].points
  assert.deepEqual(trunk[0], { ...start, t: 0 })
  assert.deepEqual(trunk.at(-1), { ...end, t: 1 })
  assert.ok(shape.paths.length > 1)
  assert.ok(shape.paths.slice(1).every((path) => path.width < 1))
  assert.equal(
    shape.segments,
    shape.paths.reduce((sum, path) => sum + path.points.length - 1, 0),
  )
  assert.ok(shape.segments <= options.budget)
  assert.deepEqual(makeLightning(start, start, seededRandom(1), options), {
    paths: [],
    segments: 0,
  })
  for (let budget = 0; budget < 130; budget++) {
    assert.ok(
      makeLightning(start, end, seededRandom(budget), { ...options, budget }).segments <= budget,
    )
  }
})

test('bolts and sparks expire, and reset recreates seeded geometry', () => {
  const sim = orb()
  const initial = structuredClone(sim.bolts)
  const original = sim.bolts[0]
  const spark = sim.sparks[0]
  for (let index = 0; index < 150; index++) sim.step(1 / 60)
  assert.ok(!sim.bolts.includes(original))
  assert.ok(!sim.sparks.includes(spark))
  sim.reset()
  assert.equal(sim.time, 0)
  assert.deepEqual(sim.bolts, initial)
})

test('the orb tracks an attracted point and existing bolts track the moving electrode', () => {
  const sim = orb()
  const start = { ...sim.orb }
  const electrode = sim.bolts[0].to
  const point = { x: 615, y: 290 }
  sim.movePointer(point)
  for (let frame = 0; frame < 24; frame++) sim.step(1 / 60)
  assert.equal(electrode, sim.orb)
  assert.ok(distance(sim.orb, point) < distance(start, point) * 0.35)
})

test('resize preserves normalized Freeform placement and resets old geometry', () => {
  const sim = orb()
  sim.configure({ ...DEFAULTS, mode: 'freeform' }, 'medium')
  sim.moveNode('source', { x: 210, y: 420 })
  sim.resize({ x: 20, y: 80, width: 400, height: 500 })
  assert.deepEqual(sim.source, { x: 120, y: 330 })
  assert.equal(sim.nearestNode({ x: 123, y: 330 }), 'source')
  assert.equal(sim.nearestNode({ x: 123, y: 400 }), undefined)
  assert.deepEqual(sim.bolts[0].start, sim.source)
})

test('configuration clamps finite numbers, validates enums and resets enhanced opt-in', () => {
  const input = {
    mode: 'toString',
    palette: '__proto__',
    quality: 'high',
    enhanced: true,
    hidden: true,
    intensity: -8,
    frequency: 116,
    glow: 22.6,
    branching: Infinity,
    thickness: '93',
    background: 'storm',
    motion: 'reduced',
  }
  const result = validateSettings(input)
  assert.deepEqual(result, {
    ...DEFAULTS,
    quality: 'high',
    hidden: true,
    intensity: 0,
    frequency: 100,
    glow: 23,
    background: 'storm',
    motion: 'reduced',
  })
  assert.deepEqual(validateSettings(null), DEFAULTS)
})

test('every mode and quality obeys bolt, segment and spark ceilings under stress', () => {
  for (const mode of Object.keys(MODES) as Mode[]) {
    for (const quality of Object.keys(QUALITY) as Quality[]) {
      const sim = new Simulation(
        {
          ...DEFAULTS,
          quality,
          mode,
          intensity: 100,
          frequency: 100,
          branching: 100,
          particles: 100,
          lifetime: 100,
          enhanced: true,
        },
        29,
        quality,
      )
      sim.resize(frame)
      const limits = QUALITY[quality]
      for (let frame = 0; frame < 1800; frame++) {
        sim.burst()
        sim.step(1 / 60)
        assert.ok(sim.bolts.length <= limits.bolts)
        assert.ok(sim.sparks.length <= limits.particles)
        assert.ok(sim.segments <= limits.segments)
        assert.equal(
          sim.segments,
          sim.bolts.reduce((sum, bolt) => sum + bolt.segments, 0),
        )
      }
    }
  }
})

test('canvas scale respects quality, total pixels and dimension limits', () => {
  assert.equal(resolution(1920, 1080, 2, 'low'), 1)
  const scale = resolution(3840, 2160, 3, 'high')
  assert.ok(3840 * 2160 * scale ** 2 < 3_850_001)
  assert.ok(10000 * resolution(10000, 100, 3, 'high') <= 4096)
})

test('the RAF loop is frame-rate independent, bounded and idempotent', () => {
  const callbacks = new Map<number, FrameRequestCallback>()
  const originalRaf = globalThis.requestAnimationFrame
  const originalCancel = globalThis.cancelAnimationFrame
  let id = 0
  globalThis.requestAnimationFrame = (callback) => {
    callbacks.set(++id, callback)
    return id
  }
  globalThis.cancelAnimationFrame = (value) => {
    callbacks.delete(value)
  }
  const frameAt = (time: number) => {
    const entry = callbacks.entries().next().value!
    callbacks.delete(entry[0])
    entry[1](time)
  }
  try {
    const run = (hz: number) => {
      const sim = orb()
      const loop = new Animation(
        (seconds) => sim.step(seconds),
        () => {},
      )
      loop.start()
      loop.start()
      assert.equal(callbacks.size, 1)
      for (let index = 0; index <= hz * 5; index++) frameAt((index * 1000) / hz)
      loop.stop()
      assert.equal(callbacks.size, 0)
      return sim
    }
    const slow = run(30)
    const fast = run(144)
    assert.ok(Math.abs(slow.time - fast.time) <= 1 / 60 + 1e-9)
    assert.ok(distance(slow.orb, fast.orb) < 0.7)

    let steps = 0
    const loop = new Animation(
      () => steps++,
      () => {},
    )
    loop.start()
    frameAt(0)
    frameAt(2000)
    assert.equal(steps, 5)
    loop.stop()
    loop.start()
    frameAt(10000)
    assert.equal(steps, 5)
    loop.stop()
  } finally {
    globalThis.requestAnimationFrame = originalRaf
    globalThis.cancelAnimationFrame = originalCancel
  }
})
