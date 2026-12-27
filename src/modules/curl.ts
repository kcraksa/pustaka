import { METHODS, type Method } from './path'

/*
 * Membaca dan membuat perintah cURL. Semuanya jalan di browser: perintah yang ditempel
 * (biasanya berisi token dan data asli) tidak pernah dikirim ke server.
 */

type Json = Record<string, unknown>
const obj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)

/** Pecah perintah seperti shell. Mendukung "Copy as cURL" versi bash dan cmd. */
function words(src: string): string[] {
  let s = src.trim()
  if (/\^["\r\n]/.test(s)) s = s.replace(/\^\r?\n/g, ' ').replace(/\^(.)/g, '$1')
  const out: string[] = []
  let cur: string | undefined
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (/\s/.test(c)) { if (cur !== undefined) out.push(cur); cur = undefined; continue }
    cur ??= ''
    if (c === '\\') { i++; if (s[i] === '\r') i++; if (s[i] === '\n') { if (!cur) cur = undefined } else cur += s[i] ?? '' }
    else if (c === "'" ) { const end = s.indexOf("'", i + 1); if (end < 0) throw new Error('A quote mark is missing.'); cur += s.slice(i + 1, end); i = end }
    else if (c === '$' && s[i + 1] === "'") {
      for (i += 2; s[i] !== "'"; i++) {
        if (i >= s.length) throw new Error('A quote mark is missing.')
        if (s[i] !== '\\') { cur += s[i]; continue }
        const hex = s.slice(i + 1).match(/^(?:u([0-9a-f]{4})|x([0-9a-f]{2}))/i)
        if (hex) { cur += String.fromCharCode(parseInt(hex[1] ?? hex[2], 16)); i += hex[0].length } else { i++; cur += ({ n: '\n', r: '\r', t: '\t' } as Record<string, string>)[s[i]] ?? s[i] }
      }
    } else if (c === '"') {
      for (i++; s[i] !== '"'; i++) {
        if (i >= s.length) throw new Error('A quote mark is missing.')
        if (s[i] === '\\' && /["\\$`]/.test(s[i + 1] ?? '')) i++
        cur += s[i]
      }
    } else cur += c
  }
  if (cur !== undefined) out.push(cur)
  return out
}

/** Isi diganti jenisnya, supaya data asli tidak ikut tersimpan. */
export function shape(v: unknown): unknown {
  if (Array.isArray(v)) return v.length ? [shape(v[0])] : []
  if (obj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]))
  if (v === null) return 'null'
  return typeof v === 'string' ? (/^\d{4}-\d\d-\d\d/.test(v) ? 'date' : 'string') : typeof v
}
/** Bentuk JSON tanpa isinya; null bila teksnya bukan JSON. */
export function shapeText(text: string): string | null {
  try { return JSON.stringify(shape(JSON.parse(text)), null, 2) } catch { return null }
}

/** "/orders/123" -> "/orders/:id". Alamat email dan id panjang juga disamarkan. */
export function pathPattern(path: string): string {
  let n = 0
  return path.split('/').map((s) => (/^\d+$|^[0-9a-f]{24}$|^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$|@|%40/i.test(s) ? `:id${++n > 1 ? n : ''}` : s)).join('/')
}

const DATA = ['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '--json']
/** Pilihan curl yang diikuti nilai, tetapi tidak perlu dicatat. */
const SKIP = ['-b', '--cookie', '-c', '--cookie-jar', '-u', '--user', '-A', '--user-agent', '-e', '--referer', '-o', '--output', '-m', '--max-time', '--connect-timeout', '-x', '--proxy', '--resolve', '--cert', '--key', '--cacert', '-w', '--write-out', '--retry']
const VERB: Partial<Record<Method, string>> = { GET: 'Get', POST: 'Create', PUT: 'Update', PATCH: 'Update', DELETE: 'Delete' }

export type ParsedCurl = { method: Method; path: string; label: string; request: string | null }
export function parseCurl(text: string): ParsedCurl {
  const w = words(text)
  if (!/^curl(\.exe)?$/i.test(w[0] ?? '')) throw new Error('The command must start with “curl”.')
  let method: string | undefined, url: string | undefined, asQuery = false
  const data: string[] = [], form: string[] = []
  for (let i = 1; i < w.length; i++) {
    const a = w[i]
    if (a === '-X' || a === '--request') method = w[++i]
    else if (/^-X./.test(a)) method = a.slice(2)
    else if (a === '-H' || a === '--header') i++ // header tidak dicatat: di sinilah token biasanya berada
    else if (DATA.includes(a)) data.push(w[++i] ?? '')
    else if (a === '-F' || a === '--form') form.push(w[++i] ?? '')
    else if (a === '-G' || a === '--get') asQuery = true
    else if (a === '-I' || a === '--head') method ??= 'HEAD'
    else if (a === '--url') url = w[++i]
    else if (SKIP.includes(a)) i++
    else if (!a.startsWith('-')) url ??= a
  }
  if (!url) throw new Error('There is no address in this command.')
  const [, raw, query = ''] = url.replace(/#.*$/, '').match(/^(?:[a-z]+:\/\/)?[^/?]*([^?]*)\??(.*)$/i)!
  const body = data.join('&')
  const m = (method ?? (form.length || (body && !asQuery) ? 'POST' : 'GET')).toUpperCase() as Method
  if (!METHODS.includes(m)) throw new Error(`Unknown method ${m}.`)
  const path = pathPattern(raw || '/')

  const names = new URLSearchParams([query, asQuery ? body : ''].filter(Boolean).join('&'))
  const parameters = [...new Set(names.keys())].map((name) => ({ name, in: 'query', type: /^-?\d+(\.\d+)?$/.test(names.get(name)!) ? 'number' : 'string' }))
  let sent: unknown
  if (form.length) sent = Object.fromEntries(form.map((f) => { const [k, v = ''] = f.split(/=(.*)/s); return [k, v.startsWith('@') ? 'file' : 'string'] }))
  else if (body && !asQuery) {
    try { sent = shape(JSON.parse(body)) } catch { sent = /^[^=&{<\s]+=/.test(body) ? Object.fromEntries([...new URLSearchParams(body).keys()].map((k) => [k, 'string'])) : 'string' }
  }
  const request = parameters.length ? { parameters, ...(sent !== undefined && { body: sent }) } : sent
  const last = path.split('/').filter((s) => s && !s.startsWith(':')).pop() ?? 'data'
  return { method: m, path, label: `${VERB[m] ?? m} ${last.replace(/[-_]+/g, ' ')}`.slice(0, 200), request: request === undefined ? null : JSON.stringify(request, null, 2) }
}

const KEYWORDS = new Set(['type', 'format', 'description', 'enum', 'nullable', 'default', 'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'title', 'readOnly', 'writeOnly', 'items', 'properties', 'required', 'additionalProperties', 'allOf', 'oneOf', 'anyOf', 'minItems', 'maxItems'])
const isSchema = (v: Json) => obj(v.properties) || Array.isArray(v.allOf ?? v.oneOf ?? v.anyOf) || (typeof v.type === 'string' && Object.keys(v).every((k) => KEYWORDS.has(k)) && ['object', 'array', 'string', 'number', 'integer', 'boolean'].includes(v.type))

/** Contoh isi dari catatan request: skema OpenAPI, atau bentuk ringkas {"qty": "number"}. */
export function example(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(example)
  if (obj(v)) {
    if (!isSchema(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, example(x)]))
    if (Array.isArray(v.enum)) return v.enum[0]
    if (Array.isArray(v.allOf)) return Object.assign({}, ...v.allOf.map(example))
    const one = v.oneOf ?? v.anyOf
    if (Array.isArray(one)) return example(one[0])
    if (obj(v.properties)) return Object.fromEntries(Object.entries(v.properties).map(([k, x]) => [k, example(x)]))
    if (v.type === 'array') return v.items ? [example(v.items)] : []
    return v.type === 'object' ? {} : example(v.format === 'date' || v.format === 'date-time' ? 'date' : v.type)
  }
  if (typeof v !== 'string') return v
  if (/^(number|integer|int|float|decimal)\b/i.test(v)) return 0
  if (/^bool/i.test(v)) return false
  if (/^date/i.test(v)) return '2026-01-31'
  if (v === 'null') return null
  return v.split('|')[0].trim()
}

export const pathParams = (path: string) => [...path.matchAll(/:(\w+)|\{([^}]+)\}|\[([^\]]+)\]/g)].map((m) => m[1] ?? m[2] ?? m[3])
const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

export function buildCurl(api: { method: string; path: string; request: string | null }, o: { base: string; params?: Record<string, string>; auth?: boolean }): string {
  const path = api.path.replace(/:(\w+)|\{([^}]+)\}|\[([^\]]+)\]/g, (_, a, b, c) => encodeURIComponent(o.params?.[a ?? b ?? c] || '1'))
  let body: unknown
  const query = new URLSearchParams(), headers: string[] = []
  try {
    const r = JSON.parse(api.request ?? 'null')
    const wrapped = obj(r) && (Array.isArray(r.parameters) || 'body' in r) && Object.keys(r).every((k) => k === 'parameters' || k === 'body')
    body = wrapped ? r.body : (r ?? undefined)
    if (wrapped && Array.isArray(r.parameters)) for (const p of r.parameters.filter(obj)) {
      const v = String(example(p.type ?? 'string'))
      if (p.in === 'query') query.set(String(p.name), v)
      if (p.in === 'header' && !/^authorization$/i.test(String(p.name))) headers.push(`${p.name}: ${v}`)
    }
  } catch { body = {} } // catatan request berupa teks bebas: isinya dilengkapi sendiri
  if ((api.method === 'GET' || api.method === 'HEAD') && body !== undefined) {
    if (obj(body)) for (const [k, v] of Object.entries(example(body) as Json)) query.set(k, String(v))
    body = undefined
  }
  const url = `${o.base.replace(/\/+$/, '')}${path}${query.size ? `?${query}` : ''}`
  return [
    api.method === 'HEAD' ? 'curl -I' : `curl -X ${api.method}`, quote(url),
    ...(o.auth ? ['-H "Authorization: Bearer $TOKEN"'] : []), ...headers.map((h) => `-H ${quote(h)}`),
    ...(body !== undefined ? [`-H 'Content-Type: application/json'`, `-d ${quote(JSON.stringify(example(body), null, 2))}`] : []),
  ].join(' \\\n  ').replace(/^(curl \S+(?: \S+)?) \\\n  /, '$1 ')
}
