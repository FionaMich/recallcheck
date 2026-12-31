// Serves the built web app on Amplify Gen 3, where a static site can set no response headers and rewrite to no
// other host. This small server does both.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'

const root = resolve(process.env.SITE_DIR ?? join(import.meta.dirname, '../dist'))
const api = (process.env.PUBLIC_API_URL ?? '').replace(/\/+$/, '')

const HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
}
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream',
}

const isFile = (path) => stat(path).then((s) => s.isFile(), () => false)

export const server = createServer(async (req, res) => {
  const send = (status, headers, body) => res.writeHead(status, { ...HEADERS, ...headers }).end(req.method === 'HEAD' ? undefined : body)
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { allow: 'GET, HEAD' })
  let path
  try {
    path = decodeURIComponent(new URL(req.url, 'http://site').pathname)
  } catch {
    return send(400, {})
  }
  if (path === '/.well-known/jwks.json') {
    try {
      const keys = await fetch(`${api}/jwks.json`, { signal: AbortSignal.timeout(10_000) })
      if (!keys.ok) throw new Error(`public API ${keys.status}`)
      return send(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }, await keys.text())
    } catch (error) {
      console.error('jwks', error.message)
      return send(502, {})
    }
  }
  let file = resolve(join(root, path))
  if (path.includes('\0') || (file !== root && !file.startsWith(root + sep))) return send(400, {})
  if (!(await isFile(file))) {
    // The app's own pages have no file extension; a missing file with one stays a 404.
    if (extname(path)) return send(404, { 'content-type': 'text/plain' }, 'Not found')
    file = join(root, 'index.html')
  }
  res.writeHead(200, {
    ...HEADERS,
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    // Vite puts a content hash in every name under /assets.
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, s-maxage=31536000',
  })
  if (req.method === 'HEAD') return res.end()
  createReadStream(file).on('error', () => res.destroy()).pipe(res)
})

server.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1')
