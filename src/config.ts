export const MODES = {
  orb: {
    name: 'Energy Orb',
    icon: 'orb',
    description: 'A moving sphere pulls branching lightning out of the surrounding field.',
    hint: 'Move your pointer to draw the orb. Press for a burst.',
  },
  plasma: {
    name: 'Plasma Globe',
    icon: 'plasma',
    description: 'Electric filaments follow your touch along the inside of a charged glass sphere.',
    hint: 'Touch or move your pointer across the globe.',
  },
  storm: {
    name: 'Thunderstorm',
    icon: 'storm',
    description: 'Forked lightning descends through a dark field of storm clouds.',
    hint: 'Move to guide nearby strikes. Press to call one down.',
  },
  tesla: {
    name: 'Tesla Arc',
    icon: 'tesla',
    description: 'Two electrodes sustain a restless bridge of electric arcs.',
    hint: 'Move across the field to bend the arc.',
  },
  freeform: {
    name: 'Freeform',
    icon: 'freeform',
    description: 'Place a source and a target to shape your own electrical discharge.',
    hint: 'Select a node to place it, or drag either node.',
  },
} as const

export type Mode = keyof typeof MODES

export const PALETTES = {
  electric: { name: 'Electric Blue', colors: ['#59caff', '#687aff', '#a38dff'], core: '#eaf9ff' },
  violet: { name: 'Violet Storm', colors: ['#b48aff', '#795cf1', '#d089ff'], core: '#f3eaff' },
  crimson: { name: 'Crimson Energy', colors: ['#ff718e', '#ff445f', '#ff9d78'], core: '#fff2e8' },
  emerald: { name: 'Emerald Plasma', colors: ['#5af1b5', '#36cda0', '#54cfed'], core: '#e8fff8' },
  golden: { name: 'Golden Arc', colors: ['#ffd071', '#ff9952', '#fff0a3'], core: '#fff7dd' },
  rainbow: {
    name: 'Rainbow',
    colors: ['#ff82ca', '#8fa6ff', '#6dfad5', '#ffd58c'],
    core: '#fff1fa',
  },
} as const

export type Palette = keyof typeof PALETTES

export const BACKGROUNDS = {
  midnight: 'Midnight',
  deep: 'Deep Space',
  storm: 'Storm Clouds',
  black: 'Blackout',
} as const

export const QUALITY = {
  low: { name: 'Low', dpr: 1, segments: 540, bolts: 14, particles: 100, layers: 3 },
  medium: { name: 'Medium', dpr: 1.5, segments: 1100, bolts: 23, particles: 220, layers: 4 },
  high: { name: 'High', dpr: 2, segments: 1650, bolts: 30, particles: 340, layers: 5 },
} as const

export const SLIDERS = {
  intensity: 'Intensity',
  frequency: 'Frequency',
  branching: 'Branching',
  thickness: 'Thickness',
  glow: 'Glow',
  lifetime: 'Lifetime',
  speed: 'Movement speed',
  particles: 'Particle density',
} as const

export type Slider = keyof typeof SLIDERS
export type Quality = keyof typeof QUALITY
export type Background = keyof typeof BACKGROUNDS
export type Motion = 'system' | 'reduced' | 'full'
export type Settings = Record<Slider, number> & {
  mode: Mode
  palette: Palette
  quality: Quality
  background: Background
  motion: Motion
  enhanced: boolean
  hidden: boolean
}

export const DEFAULTS: Settings = {
  intensity: 58,
  frequency: 49,
  branching: 59,
  thickness: 46,
  glow: 64,
  lifetime: 60,
  speed: 45,
  particles: 51,
  mode: 'orb',
  palette: 'electric',
  quality: 'medium',
  background: 'midnight',
  motion: 'system',
  enhanced: false,
  hidden: false,
}

export const PRESETS: Record<Palette, Partial<Settings>> = {
  electric: {
    intensity: 58,
    frequency: 49,
    branching: 59,
    glow: 64,
    thickness: 46,
    lifetime: 60,
    speed: 45,
    particles: 51,
  },
  violet: {
    intensity: 62,
    frequency: 47,
    branching: 79,
    glow: 75,
    thickness: 43,
    lifetime: 65,
    speed: 36,
    particles: 43,
  },
  crimson: {
    intensity: 66,
    frequency: 65,
    branching: 51,
    glow: 68,
    thickness: 62,
    lifetime: 49,
    speed: 59,
    particles: 64,
  },
  emerald: {
    intensity: 51,
    frequency: 57,
    branching: 67,
    glow: 73,
    thickness: 40,
    lifetime: 66,
    speed: 40,
    particles: 48,
  },
  golden: {
    intensity: 57,
    frequency: 45,
    branching: 45,
    glow: 58,
    thickness: 68,
    lifetime: 72,
    speed: 31,
    particles: 67,
  },
  rainbow: {
    intensity: 54,
    frequency: 57,
    branching: 71,
    glow: 58,
    thickness: 40,
    lifetime: 62,
    speed: 48,
    particles: 55,
  },
}

export const LOW_INTENSITY: Partial<Settings> = {
  intensity: 19,
  frequency: 20,
  branching: 28,
  thickness: 30,
  glow: 23,
  lifetime: 73,
  speed: 19,
  particles: 16,
  enhanced: false,
}

const isKey = <T extends object>(record: T, value: unknown): value is keyof T =>
  typeof value === 'string' && Object.hasOwn(record, value)

export function validateSettings(input: unknown): Settings {
  const settings = { ...DEFAULTS }
  if (typeof input !== 'object' || input === null) return settings
  const data = input as Record<string, unknown>
  for (const key of Object.keys(SLIDERS) as Slider[]) {
    const value = data[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      settings[key] = Math.round(Math.max(0, Math.min(value, 100)))
    }
  }
  if (isKey(MODES, data.mode)) settings.mode = data.mode
  if (isKey(PALETTES, data.palette)) settings.palette = data.palette
  if (isKey(QUALITY, data.quality)) settings.quality = data.quality
  if (isKey(BACKGROUNDS, data.background)) settings.background = data.background
  if (data.motion === 'system' || data.motion === 'reduced' || data.motion === 'full') {
    settings.motion = data.motion
  }
  if (typeof data.hidden === 'boolean') settings.hidden = data.hidden
  // High-intensity effects require a new acknowledgement for each visit.
  return settings
}
