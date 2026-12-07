import { BACKGROUNDS, MODES, PALETTES, QUALITY, SLIDERS } from './config.ts'
import type { Mode, Palette, Settings, Slider } from './config.ts'
import type { NodeName } from './simulation.ts'
import type { Point } from './geometry.ts'

export function element<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T
}

interface Actions {
  update: (settings: Partial<Settings>) => void
  selectPalette: (palette: Palette) => void
  lowIntensity: () => void
  restore: () => void
  togglePlay: () => void
  reset: () => void
  fullscreen: () => void
  modalChanged: () => void
}

export class Controls {
  readonly panel = element<HTMLElement>('controls')
  readonly area = element<HTMLDivElement>('interactive-area')
  readonly workspace = element<HTMLElement>('workspace')
  readonly canvas = element<HTMLCanvasElement>('field')
  readonly dialog = element<HTMLDialogElement>('effects-dialog')
  readonly nodes = {
    source: element<HTMLButtonElement>('source-node'),
    target: element<HTMLButtonElement>('target-node'),
  }
  private readonly fields = new Map<
    Slider,
    { input: HTMLInputElement; output: HTMLOutputElement }
  >()
  private readonly modes = new Map<Mode, HTMLButtonElement>()
  private readonly palettes = new Map<Palette, HTMLButtonElement>()
  private readonly play = element<HTMLButtonElement>('toggle-play')
  private readonly fullscreen = element<HTMLButtonElement>('fullscreen')
  private readonly toggle = element<HTMLButtonElement>('toggle-controls')
  private readonly background = element<HTMLSelectElement>('background')
  private readonly quality = element<HTMLSelectElement>('quality')
  private readonly motion = element<HTMLSelectElement>('motion')
  private readonly enhanced = element<HTMLButtonElement>('enhanced')

  constructor(actions: Actions, signal: AbortSignal) {
    const on = <K extends keyof HTMLElementEventMap>(
      target: HTMLElement,
      event: K,
      handler: (event: HTMLElementEventMap[K]) => void,
    ) => target.addEventListener(event, handler, { signal })

    for (const [mode, item] of Object.entries(MODES) as [Mode, (typeof MODES)[Mode]][]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'mode-button'
      button.innerHTML = `<svg aria-hidden="true"><use href="#i-${item.icon}"></use></svg><span>${item.name}</span>`
      on(button, 'click', () => actions.update({ mode }))
      element('modes').append(button)
      this.modes.set(mode, button)
    }

    for (const [palette, item] of Object.entries(PALETTES) as [
      Palette,
      (typeof PALETTES)[Palette],
    ][]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'swatch'
      button.title = item.name
      button.setAttribute('aria-label', item.name)
      button.style.setProperty('--swatch', `linear-gradient(135deg, ${item.colors.join(', ')})`)
      on(button, 'click', () => actions.selectPalette(palette))
      element('palettes').append(button)
      this.palettes.set(palette, button)
    }

    for (const key of Object.keys(SLIDERS) as Slider[]) {
      const wrapper = document.createElement('div')
      const label = document.createElement('label')
      const output = document.createElement('output')
      const input = document.createElement('input')
      const id = 'slider-' + key
      wrapper.className = 'slider'
      label.htmlFor = id
      label.textContent = SLIDERS[key]
      input.id = id
      input.type = 'range'
      input.min = '0'
      input.max = '100'
      output.htmlFor.add(id)
      // The range already exposes the current value to assistive technology.
      output.setAttribute('aria-hidden', 'true')
      on(input, 'input', () => actions.update({ [key]: input.valueAsNumber }))
      wrapper.append(label, output, input)
      const primary =
        key === 'intensity' || key === 'frequency' || key === 'branching' || key === 'glow'
      element(primary ? 'primary-sliders' : 'advanced-sliders').append(wrapper)
      this.fields.set(key, { input, output })
    }

    for (const [background, name] of Object.entries(BACKGROUNDS)) {
      this.background.add(new Option(name, background))
    }
    for (const [quality, item] of Object.entries(QUALITY)) {
      this.quality.add(new Option(item.name, quality))
    }
    on(this.background, 'change', () =>
      actions.update({ background: this.background.value as Settings['background'] }),
    )
    on(this.quality, 'change', () =>
      actions.update({ quality: this.quality.value as Settings['quality'] }),
    )
    on(this.motion, 'change', () =>
      actions.update({ motion: this.motion.value as Settings['motion'] }),
    )
    on(element('low-intensity'), 'click', actions.lowIntensity)
    on(element('restore'), 'click', actions.restore)
    on(this.play, 'click', actions.togglePlay)
    on(element('reset'), 'click', actions.reset)
    on(this.fullscreen, 'click', actions.fullscreen)
    const toggleControls = () => {
      const hide = !this.panel.hidden
      actions.update({ hidden: hide })
      if (hide) this.toggle.focus()
    }
    on(this.toggle, 'click', toggleControls)
    on(element('collapse-controls'), 'click', toggleControls)
    on(this.enhanced, 'click', () => {
      if (this.enhanced.getAttribute('aria-pressed') === 'true') {
        actions.update({ enhanced: false })
      } else {
        this.dialog.returnValue = 'cancel'
        this.dialog.showModal()
        actions.modalChanged()
      }
    })
    on(this.dialog, 'close', () => {
      if (this.dialog.returnValue === 'enable') actions.update({ enhanced: true })
      actions.modalChanged()
    })
  }

  update(settings: Settings) {
    const { mode, palette, background, quality, motion, hidden, enhanced } = settings
    this.workspace.dataset.mode = mode
    this.workspace.dataset.background = background
    this.workspace.dataset.controls = hidden ? 'hidden' : 'shown'
    element('mode-title').textContent = MODES[mode].name
    element('mode-description').textContent = MODES[mode].description
    element('palette-name').textContent = PALETTES[palette].name
    element('nodes').hidden = mode !== 'freeform'
    this.panel.hidden = hidden
    this.toggle.setAttribute('aria-expanded', String(!hidden))
    this.toggle.classList.toggle('active', !hidden)
    this.toggle.setAttribute('aria-label', hidden ? 'Show controls' : 'Hide controls')
    this.toggle.title = hidden ? 'Show controls (H)' : 'Hide controls (H)'
    this.background.value = background
    this.quality.value = quality
    this.motion.value = motion
    this.enhanced.setAttribute('aria-pressed', String(enhanced))
    this.enhanced.textContent = enhanced ? 'Disable enhanced effects' : 'Enable enhanced effects'
    for (const [key, button] of this.modes)
      button.setAttribute('aria-pressed', String(mode === key))
    for (const [key, button] of this.palettes)
      button.setAttribute('aria-pressed', String(palette === key))
    for (const [key, { input, output }] of this.fields) {
      const value = String(settings[key])
      input.value = value
      input.style.setProperty('--value', value + '%')
      output.value = value
    }
  }

  displayState(paused: boolean, reduced: boolean) {
    const playback = paused ? 'Resume' : 'Pause'
    const status = element('status')
    this.setIcon(this.play, paused ? 'play' : 'pause')
    this.play.querySelector('span')!.textContent = playback
    this.play.setAttribute('aria-label', playback)
    this.play.title = playback + ' (Space)'
    const mode = this.workspace.dataset.mode as Mode
    element('hint').textContent =
      reduced && mode !== 'freeform'
        ? 'Press the field to redirect the lightning.'
        : MODES[mode].hint
    status.dataset.state = paused ? 'paused' : reduced ? 'still' : 'live'
    status.querySelector('span')!.textContent = paused
      ? 'Paused'
      : reduced
        ? 'Reduced motion'
        : 'Live'
  }

  displayFullscreen(active: boolean) {
    this.setIcon(this.fullscreen, active ? 'exit' : 'fullscreen')
    const label = active ? 'Exit fullscreen' : 'Fullscreen'
    this.fullscreen.setAttribute('aria-label', label)
    this.fullscreen.title = label + ' (F)'
  }

  displayNodes(source: Point, target: Point, placement: NodeName | undefined) {
    for (const [key, point] of Object.entries({ source, target }) as [NodeName, Point][]) {
      const node = this.nodes[key]
      node.style.left = point.x + 'px'
      node.style.top = point.y + 'px'
      node.setAttribute('aria-pressed', String(key === placement))
    }
  }

  private setIcon(button: HTMLButtonElement, name: string) {
    button.querySelector('use')!.setAttribute('href', '#i-' + name)
  }
}
