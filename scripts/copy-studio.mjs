import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { resolve, relative, sep } from 'node:path'

const source = resolve('.output/public')
const destination = resolve('public/app')
const htmlPath = resolve(source, 'index.html')
if (!existsSync(htmlPath)) throw new Error('Nuxt output missing')

// Reject Laravel's front controller, rewrite files and recursive output.
function verify(directory) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, item.name)
    const rel = relative(source, path).split(sep).join('/')
    if (item.isSymbolicLink() || /\.php[0-9]*$/i.test(item.name) || item.name === '.htaccess' || rel === 'app') {
      throw new Error('Unexpected server-side or recursive artifact: ' + rel)
    }
    if (item.isDirectory()) verify(path)
  }
}
verify(source)
const html = readFileSync(htmlPath, 'utf8')
if (!html.includes('NabuPodcast Studio')) throw new Error('Studio HTML missing')
const assets = [...new Set(Array.from(html.matchAll(/["'](\/app\/_nuxt\/[^"' ]+)/g), match => match[1]))]
if (!assets.length) throw new Error('Nuxt asset references missing')
for (const asset of assets) {
  const path = resolve(source, asset.slice('/app/'.length))
  if (!path.startsWith(source + sep) || !existsSync(path) || !statSync(path).isFile()) {
    throw new Error('Missing or invalid frontend asset: ' + asset)
  }
}
rmSync(destination, { recursive: true, force: true })
mkdirSync(destination, { recursive: true })
cpSync(source, destination, { recursive: true, filter: path => !path.split(sep).some(part => part === '.gitkeep') })
console.log('Studio copied to public/app; verified HTML, assets and no PHP/rewrite files')
