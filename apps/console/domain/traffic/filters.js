import { portNames, ranges } from '../dashboard.js'

export const portOptions = portNames.map(value => ({ label: value, value }))
export const timeOptions = ranges.map(({ label, seconds }) => ({ label, value: seconds }))
// The preview store selects its generated series by index.
export const previewTimeOptions = ranges.map(({ label }, value) => ({ label, value }))
