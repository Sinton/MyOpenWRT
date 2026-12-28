import { cgiFetch, FIRMWARE_CGI_ROOT, FORBIDDEN, TELEMETRY_ACCEPT, UNAUTHORIZED } from './client.js'

export { FORBIDDEN, TELEMETRY_ACCEPT, UNAUTHORIZED }

const TIMEOUT_MS = 10000
const methods = Object.freeze({
  session: 'GET',
  login: 'POST',
  logout: 'POST',
  status: 'GET',
  usage: 'GET',
  logs: 'GET'
})

export function firmwareRequest(route, { signal, credentials, query = '' } = {}) {
  return cgiFetch(FIRMWARE_CGI_ROOT + route + query, {
    method: methods[route],
    payload: credentials,
    signal,
    timeoutMs: TIMEOUT_MS
  })
}
