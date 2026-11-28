// Terminal output for one finished fetch.

const useColor =
  typeof process !== 'undefined' &&
  !process.env.NO_COLOR &&
  (process.env.FORCE_COLOR || process.stdout?.isTTY)

const c = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s))
const dim = c('2')
const bold = c('1')
const red = c('31')
const green = c('32')
const yellow = c('33')
const cyan = c('36')
const magenta = c('35')

function statusColor(status) {
  if (status >= 500) return red
  if (status >= 400) return yellow
  if (status >= 300) return cyan
  return green
}

function indent(text, prefix) {
  return text
    .split('\n')
    .map((l) => prefix + l)
    .join('\n')
}

function prettyBody(body, max) {
  if (!body) return null
  if (body.kind === 'formdata') {
    return body.fields
      .map((f) => (f.fileName !== undefined ? `${f.name}=<file ${f.fileName}, ${f.size} bytes>` : `${f.name}=${f.value}`))
      .join('\n')
  }
  if (body.text === undefined) {
    return dim(`<${body.kind}${body.size ? `, ${body.size} bytes` : ''}>`)
  }
  let text = body.text
  if (body.kind === 'json' && !body.truncated) {
    try {
      text = JSON.stringify(JSON.parse(text), null, 2)
    } catch {}
  }
  if (text.length > max) {
    text = text.slice(0, max) + dim(`\n… (${text.length - max} more chars — see dashboard)`)
  } else if (body.truncated) {
    text += dim('\n… (truncated)')
  }
  return text
}

/**
 * @param {import('./types').FetchEntry} e
 * @param {{mode: 'full' | 'summary' | 'curl', maxBody: number}} opts
 */
export function printEntry(e, { mode, maxBody }) {
  const bar = dim('│ ')
  const status = e.error
    ? red(bold(`✖ ${e.error.name}: ${e.error.message}${e.error.cause ? ` (${e.error.cause})` : ''}`))
    : statusColor(e.response.status)(bold(`${e.response.status} ${e.response.statusText || ''}`.trim()))
  const head = `${dim('┌')} ${magenta('fetch')} ${bold(e.request.method)} ${e.request.url}  ${status}  ${dim(`${e.duration}ms`)}`

  const lines = [head]
  if (e.source) lines.push(bar + dim(`from ${e.source}`))
  if (e.servedFrom === 'next-cache') lines.push(bar + cyan('⚡ served by the Next.js cache — no network request was made'))
  if (e.nextOptions) lines.push(bar + dim(`next: ${JSON.stringify(e.nextOptions)}`))
  for (const w of e.warnings || []) lines.push(bar + yellow(`⚠ ${w}`))

  if (mode === 'full') {
    const reqH = Object.entries(e.request.headers)
    if (reqH.length) {
      lines.push(bar + cyan('Request headers'))
      for (const [k, v] of reqH) lines.push(bar + `  ${dim(k + ':')} ${v}`)
    }
    const reqBody = prettyBody(e.request.body, maxBody)
    if (reqBody) {
      lines.push(bar + cyan('Request body'))
      lines.push(indent(reqBody, bar + '  '))
    }
    if (e.response) {
      const resH = Object.entries(e.response.headers)
      if (resH.length) {
        lines.push(bar + cyan('Response headers'))
        for (const [k, v] of resH) lines.push(bar + `  ${dim(k + ':')} ${v}`)
      }
      const resBody = prettyBody(e.response.body, maxBody)
      if (resBody) {
        lines.push(bar + cyan('Response body'))
        lines.push(indent(resBody, bar + '  '))
      }
    }
  }
  if (mode === 'full' || mode === 'curl') {
    lines.push(bar + cyan('cURL'))
    lines.push(indent(e.curl, bar + '  '))
  }
  lines.push(dim('└'))
  console.log(lines.join('\n'))
}
