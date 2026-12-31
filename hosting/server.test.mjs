// The web app's own server: pages, headers, the key proxy, and no way out of the site folder.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'

const listening = (s) => new Promise((done) => (s.listening ? done() : s.once('listening', done)))
let site, server, api

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'recallcheck-server-'))
  writeFileSync(join(dir, 'index.html'), '<div id="app"></div>')
  api = createServer((req, res) => res.writeHead(req.url === '/jwks.json' ? 200 : 404).end('{"keys":[]}')).listen(0, '127.0.0.1')
  await listening(api)
  Object.assign(process.env, { SITE_DIR: dir, PORT: '0', PUBLIC_API_URL: `http://127.0.0.1:${api.address().port}/` })
  ;({ server } = await import('./server.mjs'))
  await listening(server)
  site = `http://127.0.0.1:${server.address().port}`
})
afterAll(() => (server.close(), api.close()))

it('serves the app on any page address, with the security headers', async () => {
  const res = await fetch(`${site}/recall/sample`)
  expect(res.status).toBe(200)
  expect(await res.text()).toContain('id="app"')
  expect(res.headers.get('x-frame-options')).toBe('DENY')
})
it('passes the public keys on from the API', async () => {
  expect(await (await fetch(`${site}/.well-known/jwks.json`)).json()).toEqual({ keys: [] })
})
it('refuses a missing file, a write, and a path outside the site', async () => {
  expect((await fetch(`${site}/assets/none.js`)).status).toBe(404)
  expect((await fetch(site, { method: 'POST' })).status).toBe(405)
  expect((await fetch(`${site}/..%2f..%2fetc%2fpasswd`)).status).toBe(400)
})
