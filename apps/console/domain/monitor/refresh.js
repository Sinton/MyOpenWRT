export const SAMPLE_SECONDS = 4
export const SECOND_MS = 1000
export const resourceRefreshOptions = [SAMPLE_SECONDS, 12, 24, 60].map(value => ({
  label: `${value} 秒`,
  value
}))
