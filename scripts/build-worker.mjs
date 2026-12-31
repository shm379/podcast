import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { extname, resolve, join } from 'node:path'
import { build } from 'esbuild'

// Nuxt may set dist to a symlink pointing at .output/public after generate.
// Never put the server module or directory records inside the public tree.
const root = resolve('.output/public')
if (fs.lstatSync('dist', { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync('dist')
fs.mkdirSync('dist/server', { recursive: true })
const files = {},
  records = {}
const types = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8',
  '.wasm': 'application/wasm',
}
function pack(data, gzip = true) {
  const bytes = gzip ? gzipSync(data, { level: 9 }) : data
  return { gzip, parts: bytes.toString('base64').match(/.{1,131072}/g) }
}
for (const path of fs.readdirSync(root, { recursive: true })) {
  if (
    !/^(?:index\.html$|mark\.svg$|(?:images|thumbs|_nuxt)\/)/.test(path) ||
    !fs.statSync(join(root, path)).isFile()
  )
    continue
  const ext = extname(path)
  if (!types[ext]) throw Error('Unexpected static file ' + path)
  files['/' + path] = {
    type: types[ext],
    ...pack(fs.readFileSync(join(root, path)), !['.woff2', '.webp'].includes(ext)),
  }
}
if (!files['/index.html'] || !files['/images/sunset.webp']) throw Error('Missing Nuxt assets')
for (const name of ['catalog', 'world', 'episodes'])
  records[name] = pack(fs.readFileSync('data/' + name + '.json'))
records.thumbs = pack(
  Buffer.from(
    JSON.stringify(
      fs
        .readdirSync('web-public/thumbs')
        .filter((f) => f.endsWith('.webp'))
        .map((f) => parseInt(f)),
    ),
  ),
)
await build({
  entryPoints: ['worker/index.js'],
  outfile: 'dist/server/index.js',
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  plugins: [
    {
      name: 'assets',
      setup(b) {
        b.onResolve({ filter: /^virtual:assets$/ }, () => ({ path: 'assets', namespace: 'packed' }))
        b.onLoad({ filter: /.*/, namespace: 'packed' }, () => ({
          contents: 'export const files=' + JSON.stringify(files) + ',records=' + JSON.stringify(records),
        }))
      },
    },
  ],
})
console.log(
  'Packaged',
  Object.keys(files).length,
  'public assets. Worker bytes:',
  fs.statSync('dist/server/index.js').size,
)
