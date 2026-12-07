import type { NodeName } from './simulation.ts'
import type { Point } from './geometry.ts'
import type { Controls } from './ui.ts'

interface InputActions {
  acceptsInput: () => boolean
  allowsHover: () => boolean
  freeform: () => boolean
  track: (point: Point, pressed: boolean) => void
  clear: () => void
  burst: () => void
  nearest: (point: Point) => NodeName | undefined
  nodePosition: (node: NodeName) => Point
  moveNode: (node: NodeName, point: Point) => void
  changed: () => void
}

interface Drag {
  pointer: number
  node?: NodeName
  origin: Point
  offset?: Point
  moved: boolean
}

export class Input {
  placement: NodeName | undefined
  private drag: Drag | undefined

  private readonly ui: Controls
  private readonly actions: InputActions

  constructor(ui: Controls, actions: InputActions, signal: AbortSignal) {
    this.ui = ui
    this.actions = actions
    const { area, nodes } = ui
    area.addEventListener('pointermove', this.handleMove, { signal })
    area.addEventListener(
      'pointerleave',
      () => {
        if (!this.drag) actions.clear()
      },
      { signal },
    )
    area.addEventListener('pointerdown', this.handleDown, { signal })
    for (const key of ['source', 'target'] as const) {
      const node = nodes[key]
      node.addEventListener(
        'pointerdown',
        (event) => {
          if (!this.startDrag(event, key)) return
          const point = this.point(event)
          const origin = actions.nodePosition(key)
          this.drag!.offset = { x: origin.x - point.x, y: origin.y - point.y }
        },
        { signal },
      )
      node.addEventListener('pointermove', this.handleMove, { signal })
      node.addEventListener(
        'click',
        (event) => {
          if (event.detail !== 0) return
          this.select(key)
        },
        { signal },
      )
      node.addEventListener(
        'keydown',
        (event) => {
          if (!actions.acceptsInput()) return
          const directions: Record<string, Point> = {
            ArrowLeft: { x: -1, y: 0 },
            ArrowRight: { x: 1, y: 0 },
            ArrowUp: { x: 0, y: -1 },
            ArrowDown: { x: 0, y: 1 },
          }
          const direction = directions[event.key]
          if (!direction) return
          event.preventDefault()
          const origin = actions.nodePosition(key)
          const step = event.shiftKey ? 24 : 6
          actions.moveNode(key, {
            x: origin.x + step * direction.x,
            y: origin.y + step * direction.y,
          })
          actions.changed()
        },
        { signal },
      )
    }

    const captureTargets: HTMLElement[] = [area, nodes.source, nodes.target]
    for (const target of captureTargets) {
      target.addEventListener('pointerup', (event) => this.endDrag(event, false), { signal })
      target.addEventListener('pointercancel', (event) => this.endDrag(event, true), { signal })
      target.addEventListener('lostpointercapture', (event) => this.endDrag(event, true), {
        signal,
      })
    }
  }

  reset() {
    this.drag = undefined
    this.placement = undefined
    this.actions.clear()
  }

  private select(node: NodeName) {
    if (!this.actions.acceptsInput()) return
    this.placement = this.placement === node ? undefined : node
    this.actions.changed()
  }

  private point(event: PointerEvent) {
    const rect = this.ui.workspace.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  private startDrag(event: PointerEvent, node?: NodeName) {
    if (this.drag || !this.actions.acceptsInput() || !event.isPrimary || event.button !== 0)
      return false
    const element = event.currentTarget as HTMLElement
    element.setPointerCapture(event.pointerId)
    this.drag = { pointer: event.pointerId, node, origin: this.point(event), moved: false }
    return true
  }

  private handleDown = (event: PointerEvent) => {
    if (!this.startDrag(event)) return
    const point = this.point(event)
    if (this.actions.freeform()) {
      const node = this.placement ?? this.actions.nearest(point)
      if (node) {
        this.drag!.node = node
        this.drag!.moved = true
        this.placement = undefined
        this.actions.moveNode(node, point)
      }
    } else {
      this.actions.track(point, true)
      this.actions.burst()
    }
    this.actions.changed()
  }

  private handleMove = (event: PointerEvent) => {
    if (!this.actions.acceptsInput() || !event.isPrimary) return
    const point = this.point(event)
    const drag = this.drag
    if (drag && drag.pointer !== event.pointerId) return
    if (this.actions.freeform()) {
      if (!drag?.node) return
      if (!drag.moved && Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y) < 4) return
      drag.moved = true
      this.placement = undefined
      const { x, y } = drag.offset ?? { x: 0, y: 0 }
      this.actions.moveNode(drag.node, { x: point.x + x, y: point.y + y })
    } else {
      if (!this.actions.allowsHover() || (event.pointerType === 'touch' && !drag)) return
      this.actions.track(point, Boolean(drag))
    }
    this.actions.changed()
  }

  private endDrag(event: PointerEvent, cancelled: boolean) {
    const drag = this.drag
    if (!drag || drag.pointer !== event.pointerId) return
    this.drag = undefined
    const point = this.point(event)
    if (!cancelled && drag.node && !drag.moved) this.select(drag.node)
    if (cancelled || event.pointerType === 'touch') this.actions.clear()
    else if (!this.actions.freeform()) this.actions.track(point, false)
    this.actions.changed()
  }
}
