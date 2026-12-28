const navigationKeys = ['ArrowDown','ArrowUp','Home','End']

export function moveFocus(event, items, current, activate) {
  if (event.isComposing || !navigationKeys.includes(event.key) || !items.length) { return }
  event.preventDefault()
  const index = items.indexOf(current)
  const last = items.length - 1
  const target = {
    Home: 0, End: last,
    ArrowUp: index <= 0 ? last : index - 1,
    ArrowDown: index === last ? 0 : index + 1
  }
  activate(items[target[event.key]])
}
