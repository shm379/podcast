import { makeApi } from '../lib/api.mjs'
import { files, records } from 'virtual:assets'

function unpack({ gzip, parts }) {
  const base64 = parts.join('')
  const bytes = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(base64)
    : Uint8Array.from(atob(base64), (v) => v.charCodeAt(0))
  return gzip ? new Response(bytes).body.pipeThrough(new DecompressionStream('gzip')) : bytes
}
const api = makeApi((name) => new Response(unpack(records[name])).json())
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/api/')) return api(request, env)
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('', { status: 405 })
    const file = files[pathname === '/' ? '/index.html' : pathname]
    if (!file) return new Response('Not found', { status: 404 })
    const cache =
      pathname.startsWith('/_nuxt/') && !pathname.endsWith('latest.json')
        ? 'public, max-age=31536000, immutable'
        : file.type.startsWith('text/html')
          ? 'no-cache'
          : 'public, max-age=86400'
    return new Response(request.method === 'HEAD' ? null : unpack(file), {
      headers: {
        'Content-Type': file.type,
        'Cache-Control': cache,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    })
  },
}
