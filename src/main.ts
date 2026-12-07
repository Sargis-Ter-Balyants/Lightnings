import { Animation } from './animation.ts'
import { DEFAULTS, LOW_INTENSITY, PRESETS } from './config.ts'
import type { Quality, Settings } from './config.ts'
import type { Bounds } from './geometry.ts'
import { Input } from './input.ts'
import { loadSettings, saveSettings } from './preferences.ts'
import { Renderer } from './renderer.ts'
import { Simulation } from './simulation.ts'
import { Controls, element } from './ui.ts'

const LEVELS: Quality[] = ['low', 'medium', 'high']
const query = new URLSearchParams(location.search)
const seedParam = query.get('seed')
const parsedSeed = Number(seedParam)
const seed =
  seedParam && Number.isInteger(parsedSeed)
    ? parsedSeed >>> 0
    : crypto.getRandomValues(new Uint32Array(1))[0]

function init() {
  const controller = new AbortController()
  const { signal } = controller
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
  let settings = loadSettings()
  let quality = settings.quality
  let paused = false
  let meanGap = 16.7
  let sampleMs = 0
  let lastAdaptation = 0
  let resizeQueued = true
  let viewport: Bounds | undefined
  let cssWidth = 0
  let cssHeight = 0

  const isReduced = () =>
    settings.motion === 'reduced' || (settings.motion === 'system' && motionPreference.matches)
  const sceneSettings = () =>
    isReduced()
      ? { ...settings, enhanced: false, intensity: Math.min(settings.intensity, 50) }
      : settings

  const ui = new Controls(
    {
      update,
      selectPalette: (palette) => update({ ...PRESETS[palette], palette }),
      lowIntensity: () => update(LOW_INTENSITY),
      restore: () => {
        update(DEFAULTS)
        reset()
      },
      togglePlay,
      reset,
      fullscreen: () => {
        void toggleFullscreen()
      },
      modalChanged: syncPlayback,
    },
    signal,
  )

  let renderer: Renderer
  try {
    renderer = new Renderer(ui.canvas)
  } catch {
    controller.abort()
    element('unsupported').hidden = false
    return
  }

  const simulation = new Simulation(sceneSettings(), seed, quality)
  const input = new Input(
    ui,
    {
      acceptsInput: () => !paused && !ui.dialog.open,
      allowsHover: () => !isReduced(),
      freeform: () => settings.mode === 'freeform',
      track: (point, pressed) => {
        simulation.movePointer(point)
        simulation.pointer.pressed = pressed
      },
      clear: () => {
        simulation.pointer.active = false
        simulation.pointer.pressed = false
      },
      burst: () => {
        if (!isReduced()) simulation.burst()
      },
      nearest: (point) => simulation.nearestNode(point),
      nodePosition: (node) => simulation[node],
      moveNode: (node, point) => simulation.moveNode(node, point),
      changed: () => {
        if (isReduced()) {
          if (simulation.pointer.pressed || settings.mode === 'freeform') {
            simulation.composeStill()
            render()
          }
        } else if (settings.mode === 'freeform') {
          syncNodes()
        }
      },
    },
    signal,
  )

  function syncNodes() {
    if (settings.mode === 'freeform')
      ui.displayNodes(simulation.source, simulation.target, input.placement)
  }

  function render() {
    renderer.draw(simulation)
    syncNodes()
  }

  function resize() {
    const width = ui.workspace.clientWidth
    const height = ui.workspace.clientHeight
    if (!width || !height) return
    const docked =
      !ui.panel.hidden && ui.panel.offsetLeft > width * 0.46 && ui.panel.offsetTop < height * 0.15
    const bottomDock = !ui.panel.hidden && !docked
    const frameWidth = docked ? ui.panel.offsetLeft - 15 : width
    const visibleHeight = bottomDock ? ui.panel.offsetTop : height
    const headerRoom = bottomDock
      ? Math.min(visibleHeight * 0.43, 91)
      : Math.min(height * 0.085, 76)
    const next = {
      x: 0,
      y: headerRoom,
      width: Math.max(1, frameWidth),
      height: Math.max(1, visibleHeight - headerRoom - 13),
    }
    if (
      !viewport ||
      Object.keys(next).some((key) => next[key as keyof Bounds] !== viewport![key as keyof Bounds])
    ) {
      simulation.resize(next)
      viewport = next
    }
    cssWidth = width
    cssHeight = height
    renderer.resize(width, height, quality)
  }

  const animation = new Animation(
    (seconds) => simulation.step(seconds),
    (gap) => {
      if (resizeQueued) resize()
      resizeQueued = false
      if (gap && gap < 220) {
        meanGap += (gap - meanGap) * 0.025
        sampleMs += gap
        lastAdaptation += gap
        const index = LEVELS.indexOf(quality)
        const ceiling = LEVELS.indexOf(settings.quality)
        if (sampleMs > 2400 && lastAdaptation > 6500 && meanGap > 23.5 && index > 0) {
          setQuality(LEVELS[index - 1])
        } else if (
          sampleMs > 10000 &&
          lastAdaptation > 14000 &&
          meanGap < 17.8 &&
          index < ceiling
        ) {
          setQuality(LEVELS[index + 1])
        }
      }
      render()
    },
  )

  function setQuality(next: Quality) {
    quality = next
    simulation.configure(sceneSettings(), next)
    if (cssWidth && cssHeight) renderer.resize(cssWidth, cssHeight, next)
    lastAdaptation = 0
  }

  function syncPlayback() {
    const reduced = isReduced()
    if (paused || document.hidden || reduced || ui.dialog.open) animation.stop()
    else animation.start()
    ui.displayState(paused, reduced)
  }

  function togglePlay() {
    paused = !paused
    if (paused) input.reset()
    syncNodes()
    syncPlayback()
  }

  function reset() {
    input.reset()
    simulation.reset()
    render()
  }

  function update(partial: Partial<Settings>) {
    const modeChanged = partial.mode !== undefined && partial.mode !== settings.mode
    const newQuality = partial.quality !== undefined && partial.quality !== settings.quality
    settings = { ...settings, ...partial }
    if (modeChanged) input.reset()
    if (newQuality) setQuality(settings.quality)
    else simulation.configure(sceneSettings(), quality)
    saveSettings(settings)
    ui.update(settings)
    resize()
    if (isReduced() || paused) simulation.composeStill()
    render()
    syncPlayback()
  }

  let fallbackFullscreen = false
  async function toggleFullscreen() {
    if (fallbackFullscreen) {
      fallbackFullscreen = false
      document.body.classList.remove('immersive')
    } else {
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else if (document.documentElement.requestFullscreen)
          await document.documentElement.requestFullscreen()
        else throw new Error('Fullscreen API is unavailable')
      } catch {
        fallbackFullscreen = true
        document.body.classList.add('immersive')
      }
    }
    ui.displayFullscreen(fallbackFullscreen || Boolean(document.fullscreenElement))
    queueResize()
  }

  function queueResize() {
    if (animation.active) {
      resizeQueued = true
    } else {
      resize()
      render()
    }
  }

  ui.update(settings)
  resize()
  render()
  syncPlayback()
  const observer = new ResizeObserver(queueResize)
  observer.observe(ui.workspace)
  observer.observe(ui.panel)
  window.addEventListener('resize', queueResize, { signal })
  document.addEventListener(
    'fullscreenchange',
    () => {
      ui.displayFullscreen(Boolean(document.fullscreenElement))
      queueResize()
    },
    { signal },
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) input.reset()
      syncPlayback()
    },
    { signal },
  )
  motionPreference.addEventListener(
    'change',
    () => {
      simulation.configure(sceneSettings(), quality)
      if (isReduced()) simulation.composeStill()
      render()
      syncPlayback()
    },
    { signal },
  )

  window.addEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.repeat ||
        ui.dialog.open
      )
        return
      if (event.key === 'Escape' && fallbackFullscreen) {
        void toggleFullscreen()
        return
      }
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('button,input,select,summary,textarea,[contenteditable]')
      )
        return
      switch (event.key.toLowerCase()) {
        case ' ':
          event.preventDefault()
          togglePlay()
          break
        case 'h':
          update({ hidden: !settings.hidden })
          break
        case 'r':
          reset()
          break
        case 'f':
          void toggleFullscreen()
          break
      }
    },
    { signal },
  )

  const destroy = () => {
    animation.stop()
    observer.disconnect()
    controller.abort()
    simulation.clearEntities()
  }
  window.addEventListener(
    'pagehide',
    (event) => {
      if (event.persisted) animation.stop()
      else destroy()
    },
    { signal },
  )
  window.addEventListener('pageshow', syncPlayback, { signal })
  if (import.meta.hot) import.meta.hot.dispose(destroy)

  if (query.get('diagnostics') === '1') {
    Object.assign(window, {
      lightningsDiagnostics: () => ({
        time: simulation.time,
        bolts: simulation.bolts.length,
        segments: simulation.segments,
        sparks: simulation.sparks.length,
        quality,
        running: animation.active,
        orb: { ...simulation.orb },
        target: { ...simulation.target },
        source: { ...simulation.source },
        pointer: { ...simulation.pointer },
        viewport: { ...simulation.view },
        backingPixels: ui.canvas.width * ui.canvas.height,
      }),
    })
  }
}

init()
