const SECRET_QUERY_RE = /((?:token|password|passwd|secret|api_key|auth_token|key)=)[^&\s"']+/gi
const NON_SGR_ESCAPE_RE = /\u001b\[[0-9;?]*[ -/]*[A-Za-ln-z@~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g
const CSI_SGR_TOKEN_RE = /\u001b\[([0-9;]*)m/g
const ORPHAN_SGR_TOKEN_RE = /\[((?:0|[12]|22|39|49|[349][0-7]|10[0-7]|38;5;\d{1,3}|38;2;\d{1,3};\d{1,3};\d{1,3})(?:;(?:0|[12]|22|39|49|[349][0-7]|10[0-7]|38;5;\d{1,3}|38;2;\d{1,3};\d{1,3};\d{1,3}))*)m/g
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001a\u001c-\u001f\u007f]/g
const ESC_CHAR_RE = /\u001b/g

const FG_PALETTE = Object.freeze({
  30: 'ansi-muted', 90: 'ansi-muted',
  31: 'ansi-red', 91: 'ansi-red',
  32: 'ansi-green', 92: 'ansi-green',
  33: 'ansi-yellow', 93: 'ansi-yellow',
  34: 'ansi-blue', 94: 'ansi-blue',
  35: 'ansi-magenta', 95: 'ansi-magenta',
  36: 'ansi-cyan', 96: 'ansi-cyan',
  37: '', 97: ''
})

const BG_PALETTE = Object.freeze({
  41: 'ansi-bg-red', 101: 'ansi-bg-red',
  42: 'ansi-bg-green', 102: 'ansi-bg-green',
  43: 'ansi-bg-yellow', 103: 'ansi-bg-yellow',
  44: 'ansi-bg-blue', 104: 'ansi-bg-blue'
})

function classifyRgbHue(red, green, blue) {
  const peak = Math.max(red, green, blue)
  const floor = Math.min(red, green, blue)
  if (peak - floor <= 1) {
    return 'ansi-muted'
  }
  if (red >= green && red >= blue) {
    if (green - floor > (red - floor) * 0.55) { return 'ansi-yellow' }
    if (blue - floor > (red - floor) * 0.55) { return 'ansi-magenta' }
    return 'ansi-red'
  }
  if (green >= red && green >= blue) {
    if (blue - floor > (green - floor) * 0.55) { return 'ansi-cyan' }
    if (red - floor > (green - floor) * 0.65) { return 'ansi-yellow' }
    return 'ansi-green'
  }
  if (red - floor > (blue - floor) * 0.55) { return 'ansi-magenta' }
  if (green - floor > (blue - floor) * 0.55) { return 'ansi-cyan' }
  return 'ansi-blue'
}

function mapXterm256(index) {
  if (index < 8) { return FG_PALETTE[30 + index] ?? '' }
  if (index < 16) { return FG_PALETTE[82 + index] ?? '' }
  if (index >= 232) { return 'ansi-muted' }
  const cube = index - 16
  const red = Math.floor(cube / 36)
  const green = Math.floor((cube % 36) / 6)
  const blue = cube % 6
  return classifyRgbHue(red, green, blue)
}

function applySgrCodes(state, rawParams) {
  const codes = rawParams ? rawParams.split(';').map(part => Number(part || 0)) : [0]
  let idx = 0
  while (idx < codes.length) {
    const code = codes[idx]
    if (code === 0) {
      state.fg = ''
      state.bg = ''
      state.bold = false
      state.dim = false
    } else if (code === 1) {
      state.bold = true
    } else if (code === 2) {
      state.dim = true
    } else if (code === 22) {
      state.bold = false
      state.dim = false
    } else if (code === 39) {
      state.fg = ''
    } else if (code === 49) {
      state.bg = ''
    } else if (Object.hasOwn(FG_PALETTE, code)) {
      state.fg = FG_PALETTE[code]
    } else if (Object.hasOwn(BG_PALETTE, code)) {
      state.bg = BG_PALETTE[code]
    } else if (code === 38 && codes[idx + 1] === 5 && Number.isInteger(codes[idx + 2])) {
      state.fg = mapXterm256(codes[idx + 2])
      idx += 2
    } else if (code === 38 && codes[idx + 1] === 2 && idx + 4 < codes.length) {
      state.fg = classifyRgbHue(
        Math.round(codes[idx + 2] / 51),
        Math.round(codes[idx + 3] / 51),
        Math.round(codes[idx + 4] / 51)
      )
      idx += 4
    }
    idx += 1
  }
}

export function redactSecretsOnly(value) {
  if (typeof value !== 'string' || !value) {
    return ''
  }
  return value.replace(SECRET_QUERY_RE, '$1***')
}

export function parseAnsiSegments(value) {
  if (typeof value !== 'string' || !value) {
    return []
  }
  const safe = redactSecretsOnly(value)
    .replace(NON_SGR_ESCAPE_RE, '')
    .replace(CONTROL_CHARS_RE, '')
  const hasEsc = safe.includes('\u001b[')
  const hasOrphan = !hasEsc && safe.includes('[0m')
  if (!hasEsc && !hasOrphan) {
    const clean = safe.replace(ESC_CHAR_RE, '')
    return clean ? [{ text: clean, cls: '' }] : []
  }
  const matcher = hasEsc ? CSI_SGR_TOKEN_RE : ORPHAN_SGR_TOKEN_RE
  matcher.lastIndex = 0
  const state = { fg: '', bg: '', bold: false, dim: false }
  const segments = []
  let cursor = 0
  let match = matcher.exec(safe)
  function pushChunk(chunk) {
    const text = chunk.replace(ESC_CHAR_RE, '')
    if (!text) { return }
    const cls = [state.fg, state.bg, state.bold ? 'ansi-bold' : '', state.dim ? 'ansi-dim' : '']
      .filter(Boolean)
      .join(' ')
    const prev = segments.at(-1)
    if (prev && prev.cls === cls) {
      prev.text += text
    } else {
      segments.push({ text, cls })
    }
  }
  while (match !== null) {
    if (match.index > cursor) {
      pushChunk(safe.slice(cursor, match.index))
    }
    applySgrCodes(state, match[1])
    cursor = match.index + match[0].length
    match = matcher.exec(safe)
  }
  if (cursor < safe.length) {
    pushChunk(safe.slice(cursor))
  }
  return segments
}

export function stripTerminalCodes(value) {
  return parseAnsiSegments(value).map(segment => segment.text).join('')
}

export function redactLogText(value) {
  if (typeof value !== 'string' || !value) {
    return ''
  }
  return stripTerminalCodes(value)
}
