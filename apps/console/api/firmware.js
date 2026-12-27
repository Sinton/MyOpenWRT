const DIRECTORY = '../cgi-bin/my-openwrt/'
export const TELEMETRY_ACCEPT = 'application/vnd.myopenwrt.telemetry+json'
export const UNAUTHORIZED = 401
export const FORBIDDEN = 403
const TIMEOUT_MS = 10000
const methods = Object.freeze({ session:'GET', login:'POST', logout:'POST', status:'GET', usage:'GET', logs:'GET' })

export function firmwareRequest(route, { signal, credentials, query = '' } = {}) {
  const headers = { Accept: TELEMETRY_ACCEPT }
  if (credentials) { headers['Content-Type'] = 'application/json' }
  return fetch(DIRECTORY + route + query, {
    method: methods[route], headers, body: credentials && JSON.stringify(credentials),
    mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
    signal: signal ?? AbortSignal.timeout(TIMEOUT_MS)
  })
}
