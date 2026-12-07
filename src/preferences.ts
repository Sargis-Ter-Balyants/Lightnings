import { validateSettings } from './config.ts'
import type { Settings } from './config.ts'

const KEY = 'lightnings:settings:v1'

export function loadSettings() {
  try {
    return validateSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return validateSettings(null)
  }
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...settings, enhanced: undefined }))
  } catch {
    // Private storage and restricted embeds can still use all controls for the current session.
  }
}
