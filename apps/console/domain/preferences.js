import { RateUnit } from './monitor/rates.js'

export const THEME_STORAGE_KEY = 'myopenwrt.theme'
export const MOTION_STORAGE_KEY = 'myopenwrt.reduceMotion'

export const ThemeMode = Object.freeze({
  DARK: 'dark',
  LIGHT: 'light'
})

export function readDarkPreference(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(THEME_STORAGE_KEY) !== ThemeMode.LIGHT
  } catch {
    return true
  }
}

export function writeDarkPreference(dark, storage = globalThis.localStorage) {
  try {
    storage?.setItem(THEME_STORAGE_KEY, dark ? ThemeMode.DARK : ThemeMode.LIGHT)
  } catch {
    // Ignore restricted storage environments (sandboxed iframes or private mode).
  }
}

export function readReducedMotionPreference(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(MOTION_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function writeReducedMotionPreference(reduced, storage = globalThis.localStorage) {
  try {
    if (reduced) {
      storage?.setItem(MOTION_STORAGE_KEY, '1')
    } else {
      storage?.removeItem(MOTION_STORAGE_KEY)
    }
  } catch {
    // Ignore restricted storage environments.
  }
}

const RATE_KEY = 'myopenwrt.rateUnit'
export function readRatePreference() {
  try {
    if (globalThis.localStorage?.getItem(RATE_KEY) === RateUnit.BITS) { return RateUnit.BITS }
  } catch {
    // Storage is optional in private browsing.
  }
  return RateUnit.BYTES
}

export function writeRatePreference(value) {
  try {
    globalThis.localStorage?.setItem(RATE_KEY, value)
  } catch {
    // Keep the in-memory preference when storage is restricted.
  }
}
