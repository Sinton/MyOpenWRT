const tokenName = /^[a-z][a-z0-9-]*$/
const reference = /var\(--([a-z][a-z0-9-]*)\)/g

function declarations(values) {
  return Object.entries(values).map(([key, value]) => {
    if (!tokenName.test(key) || typeof value !== 'string' || !value.trim() || /[;{}]/.test(value)) {
      throw new Error('Invalid design token ' + key)
    }
    return '--' + key + ':' + value + ';'
  }).join('\n')
}

function checkReferences(values) {
  const complete = new Set()
  const path = new Set()
  function visit(name) {
    if (complete.has(name)) { return }
    if (!Object.hasOwn(values,name)) { throw new Error('Missing design token ' + name) }
    if (path.has(name)) { throw new Error('Circular design token ' + name) }
    path.add(name)
    for (const [,key] of values[name].matchAll(reference)) { visit(key) }
    path.delete(name)
    complete.add(name)
  }
  for (const key of Object.keys(values)) { visit(key) }
}

export function tokensToCss({foundation,layout,controls,themes,responsive,catalog}) {
  const base = {}
  for (const group of [...Object.values(foundation),layout,controls,themes.light]) {
    for (const [key,value] of Object.entries(group)) {
      if (Object.hasOwn(base,key)) { throw new Error('Duplicate design token ' + key) }
      base[key] = value
    }
  }
  const rules = [
    '.shell {color-scheme:light;' + declarations(base) + '}',
    '.shell.dark {color-scheme:dark;' + declarations(themes.dark) + '}'
  ]
  checkReferences(base)
  checkReferences({...base,...themes.dark})
  for (const key of [...Object.keys(catalog.colors), ...Object.values(catalog.textStyles)]) {
    if (!Object.hasOwn(base,key)) { throw new Error('Unknown gallery token ' + key) }
  }
  for (const [query,overrides] of Object.entries(responsive)) {
    if (/[;{}]/.test(query) || Object.keys(overrides).some(key => !Object.hasOwn(layout,key))) {
      throw new Error('Invalid responsive layout ' + query)
    }
    rules.push('@media ' + query + '{.shell {' + declarations(overrides) + '}}')
    checkReferences({...base,...overrides})
    checkReferences({...base,...themes.dark,...overrides})
  }
  return rules.join('\n')
}
