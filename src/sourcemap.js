// Tiny, dependency-free source-map lookup so "called from" shows
// app/page.tsx:8 instead of .next/dev/server/chunks/xyz.js:75.
// Supports regular and sectioned (Turbopack) v3 maps. Node runtime only.

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const B64_MAP = new Map([...B64].map((ch, i) => [ch, i]))

let fs
function getFs() {
  if (fs !== undefined) return fs
  try {
    fs = globalThis.process?.getBuiltinModule?.('node:fs') || null
  } catch {
    fs = null
  }
  return fs
}

/** @type {Map<string, {mtime:number, map:any}>} */
const cache = new Map()

function loadMap(file) {
  const f = getFs()
  if (!f) return null
  try {
    const mtime = f.statSync(file).mtimeMs
    const hit = cache.get(file)
    if (hit && hit.mtime === mtime) return hit.map
    let map = null
    const mapFile = file + '.map'
    if (f.existsSync(mapFile)) {
      map = JSON.parse(f.readFileSync(mapFile, 'utf8'))
    } else {
      const src = f.readFileSync(file, 'utf8')
      const m = src.match(/\/\/# sourceMappingURL=data:application\/json[^,]*base64,([A-Za-z0-9+/=]+)\s*$/)
      if (m) map = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'))
    }
    if (cache.size > 50) cache.clear() // parsed maps can be large
    cache.set(file, { mtime, map })
    return map
  } catch {
    return null
  }
}

function decodeVlq(str, i) {
  let result = 0
  let shift = 0
  let cont
  do {
    const digit = B64_MAP.get(str[i++])
    if (digit === undefined) return [0, i]
    cont = digit & 32
    result += (digit & 31) << shift
    shift += 5
  } while (cont)
  const neg = result & 1
  result >>>= 1
  return [neg ? -result : result, i]
}

/** line/column are 0-based here. */
function lookupPlain(map, line, column) {
  if (!map?.mappings) return null
  // Lazily decode and memoise per-line segments.
  if (!map.__lines) {
    const lines = []
    let src = 0
    let sLine = 0
    let sCol = 0
    for (const lineStr of map.mappings.split(';')) {
      const segs = []
      let gCol = 0
      if (lineStr) {
        for (const segStr of lineStr.split(',')) {
          if (!segStr) continue
          let i = 0
          let v
          ;[v, i] = decodeVlq(segStr, i)
          gCol += v
          if (i < segStr.length) {
            ;[v, i] = decodeVlq(segStr, i)
            src += v
            ;[v, i] = decodeVlq(segStr, i)
            sLine += v
            ;[v, i] = decodeVlq(segStr, i)
            sCol += v
            segs.push([gCol, src, sLine, sCol])
          }
        }
      }
      lines.push(segs)
    }
    Object.defineProperty(map, '__lines', { value: lines })
  }
  const segs = map.__lines[line]
  if (!segs || !segs.length) return null
  let best = null
  for (const s of segs) {
    if (s[0] <= column) best = s
    else break
  }
  best ||= segs[0]
  let source = map.sources?.[best[1]]
  if (source == null) return null
  if (map.sourceRoot) source = map.sourceRoot.replace(/\/?$/, '/') + source
  return { source, line: best[2] + 1, column: best[3] + 1 }
}

function lookup(map, line, column) {
  if (map.sections) {
    let chosen = null
    for (const sec of map.sections) {
      const { line: l, column: c } = sec.offset
      if (l < line || (l === line && c <= column)) chosen = sec
      else break
    }
    if (!chosen?.map) return null
    const { line: l, column: c } = chosen.offset
    return lookup(chosen.map, line - l, line === l ? column - c : column)
  }
  return lookupPlain(map, line, column)
}

/** Clean bundler prefixes from a source path. */
export function cleanSource(source) {
  return source
    .replace(/^turbopack:\/\/\/?(\[project\]\/)?/, '')
    .replace(/^webpack:\/\/(_N_E\/)?(\([^)]*\)\/)?\.?\/?/, '')
    .replace(/^webpack-internal:\/\/\/(\([^)]*\)\/)?\.?\/?/, '')
    .replace(/^file:\/\//, '')
    .replace(/\?.*$/, '')
}

/**
 * @param {string} file absolute path of the compiled chunk
 * @param {number} line 1-based
 * @param {number} column 1-based
 */
export function mapPosition(file, line, column) {
  const map = loadMap(file)
  if (!map) return null
  try {
    const pos = lookup(map, line - 1, column - 1)
    if (!pos) return null
    return { ...pos, source: cleanSource(pos.source) }
  } catch {
    return null
  }
}
