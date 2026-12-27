import { describe, expect, it } from 'vitest'
import { pageUrl } from '@/modules/capture'
import { buildCurl, parseCurl, pathPattern, shapeText } from '@/modules/curl'

describe('membaca cURL', () => {
  it('Chrome bash: token dan isi data tidak ikut', () => {
    const p = parseCurl(`curl 'https://api.x.test/v1/orders/123?page=2&q=budi' \\\n  -H 'authorization: Bearer rahasia' \\\n  -b 'sid=abc' \\\n  --data-raw $'{"name":"O\\'Neil","items":[{"qty":2}],"at":"2026-01-02T00:00:00Z","note":null}' \\\n  --compressed`)
    expect([p.method, p.path, p.label]).toEqual(['POST', '/v1/orders/:id', 'Create orders'])
    expect(JSON.parse(p.request!)).toEqual({ parameters: [{ name: 'page', in: 'query', type: 'number' }, { name: 'q', in: 'query', type: 'string' }], body: { name: 'string', items: [{ qty: 'number' }], at: 'date', note: 'null' } })
    expect(JSON.stringify(p)).not.toMatch(/rahasia|abc|budi|Neil/)
  })
  it('Chrome cmd, form, -G, dan perintah yang salah', () => {
    const cmd = parseCurl('curl ^"https://x.test/login^" ^\r\n  -X ^"PUT^" ^\r\n  --data-raw ^"^{^\\^"password^\\^":^\\^"abc^\\^"^}^"')
    expect([cmd.method, cmd.path, JSON.parse(cmd.request!)]).toEqual(['PUT', '/login', { password: 'string' }])
    expect(JSON.parse(parseCurl('curl x.test/up -F file=@a.png -F note=hai').request!)).toEqual({ file: 'file', note: 'string' })
    const get = parseCurl('curl -G https://x.test/orders -d status=open')
    expect([get.method, JSON.parse(get.request!).parameters[0].name]).toEqual(['GET', 'status'])
    for (const bad of ['wget x', 'curl', "curl 'https://x"]) expect(() => parseCurl(bad)).toThrow()
  })
  it('path dan response disamarkan', () => {
    expect(pathPattern('/users/budi@x.test/orders/3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90')).toBe('/users/:id/orders/:id2')
    expect(JSON.parse(shapeText('{"a":[1,2],"b":"Budi"}')!)).toEqual({ a: ['number'], b: 'string' })
    expect(shapeText('{salah')).toBeNull()
  })
})

describe('membuat cURL', () => {
  const o = { base: 'https://api.x.test/', auth: true }
  it('dari bentuk ringkas, skema OpenAPI, dan teks bebas', () => {
    const a = buildCurl({ method: 'POST', path: '/orders/:id/items', request: '{"qty":"number, 0 sampai 25","status":"pending | approved","type":"string"}' }, { ...o, params: { id: "7'8" } })
    expect(a).toContain(`curl -X POST 'https://api.x.test/orders/7'\\''8/items'`)
    expect(a).toContain('-H "Authorization: Bearer $TOKEN"')
    expect(JSON.parse(a.match(/-d '(.*)'$/s)![1])).toEqual({ qty: 0, status: 'pending', type: 'string' })
    const b = buildCurl({ method: 'POST', path: '/x', request: JSON.stringify({ parameters: [{ name: 'page', in: 'query', type: 'integer' }], body: { type: 'object', properties: { ids: { type: 'array', items: { type: 'integer' } }, on: { type: 'boolean' } } } }) }, o)
    expect(b).toContain('/x?page=0')
    expect(JSON.parse(b.match(/-d '(.*)'$/s)![1])).toEqual({ ids: [0], on: false })
    expect(buildCurl({ method: 'GET', path: '/x', request: 'lihat dokumen' }, { base: 'https://a' })).toBe("curl -X GET 'https://a/x'")
  })
})

describe('alamat yang boleh dipotret', () => {
  it('hanya origin staging yang didaftarkan', () => {
    const base = 'https://staging.x.test/app'
    expect(pageUrl(base, 'https://staging.x.test/orders/1?a=b')).toBe('https://staging.x.test/orders/1?a=b')
    for (const bad of ['https://staging.x.test.evil.test/', 'http://staging.x.test/', 'https://a:b@staging.x.test/', 'https://staging.x.test/orders/:id', 'https://staging.x.test/orders/{id}', 'file:///etc/passwd', '/orders', undefined]) expect(() => pageUrl(base, bad), String(bad)).toThrow()
    expect(() => pageUrl(null, base)).toThrow()
    for (const h of ['http://169.254.169.254', 'http://[::ffff:169.254.169.254]']) expect(() => pageUrl(h, `${h}/x`)).toThrow()
    expect(pageUrl('http://localhost:5173', 'http://localhost:5173/a', false)).toBeTruthy()
    for (const h of ['http://localhost:5173', 'http://127.0.0.1', 'http://2130706433']) expect(() => pageUrl(h, `${h}/a`, true)).toThrow()
  })
})
