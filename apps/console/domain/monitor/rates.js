const BITS_PER_BYTE = 8
const MEGA = 1_000_000
const KILO = 1_000
export const RateUnit = Object.freeze({ BITS: 'Mbps', BYTES: 'MB/s' })
export const rateOptions = Object.values(RateUnit).map(value => ({ label: value, value }))
export const rateFactor = unit => unit === RateUnit.BYTES ? BITS_PER_BYTE : 1

export function displayRate(mbps, unit) {
  if (!Number.isFinite(mbps) || mbps < 0) { return null }
  const value = mbps / rateFactor(unit)
  if (value > 0 && value < 0.01) { return '<0.01' }
  const digits = value >= 10 ? 1 : 2
  return Number(value.toFixed(digits))
}

export function chartScale(maximum, unit) {
  const bytes = unit === RateUnit.BYTES
  const factor = rateFactor(unit)
  if (maximum >= MEGA * factor) { return { scale: MEGA * factor, unit } }
  if (maximum >= KILO * factor) { return { scale: KILO * factor, unit: bytes ? 'kB/s' : 'kbps' } }
  return { scale: factor, unit: bytes ? 'B/s' : 'bps' }
}
