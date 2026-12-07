const STEP = 1 / 60
const MAX_STEPS = 5

export class Animation {
  private frame: number | undefined
  private previous: number | undefined
  private accumulator = 0

  private readonly step: (seconds: number) => void
  private readonly render: (gap: number) => void

  constructor(step: (seconds: number) => void, render: (gap: number) => void) {
    this.step = step
    this.render = render
  }

  get active() {
    return this.frame !== undefined
  }

  start() {
    if (this.frame === undefined) this.frame = requestAnimationFrame(this.tick)
  }

  stop() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame)
    this.frame = undefined
    this.previous = undefined
    this.accumulator = 0
  }

  private tick = (timestamp: number) => {
    const previous = this.previous ?? timestamp
    const gap = timestamp - previous
    this.previous = timestamp
    this.accumulator = Math.min(this.accumulator + gap / 1000, STEP * MAX_STEPS)
    while (this.accumulator >= STEP) {
      this.step(STEP)
      this.accumulator -= STEP
    }
    // Queue before rendering so a render-triggered stop can cancel the pending frame.
    this.frame = requestAnimationFrame(this.tick)
    this.render(gap)
  }
}
