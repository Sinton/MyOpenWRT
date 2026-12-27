const ID_BYTES = 16
const UUID_VERSION = 4
const VARIANT_MASK = 0x3f
const RFC_VARIANT = 0x80
const hex = values => Array.from(values,value=>value.toString(16).padStart(2,'0')).join('')
const randomBytes = () => crypto.getRandomValues(new Uint8Array(ID_BYTES))
export function requestId() {
  return hex(randomBytes())
}
// Web Crypto exposes getRandomValues on a LAN HTTP origin, even without randomUUID.
export function profileId() {
  if (crypto.randomUUID) { return crypto.randomUUID() }
  const bytes = randomBytes()
  bytes[6] = (bytes[6] & 0x0f) | (UUID_VERSION << 4)
  bytes[8] = (bytes[8] & VARIANT_MASK) | RFC_VARIANT
  const id = hex(bytes)
  return [id.slice(0,8),id.slice(8,12),id.slice(12,16),id.slice(16,20),id.slice(20)].join('-')
}
