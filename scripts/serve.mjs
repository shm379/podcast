import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import worker from '../dist/server/index.js'

const port = Number(process.env.PORT || 3000)
const origin = process.env.PUBLIC_APP_URL || 'http://localhost:' + port
// Bot users, Telegram id to phone number and language, kept in one private file when a path is set.
// With a key the file is encrypted. Keep the key somewhere else than the file.
const file = process.env.NABUCAST_USERS_FILE
const key = process.env.NABUCAST_USERS_KEY && Buffer.from(process.env.NABUCAST_USERS_KEY, 'base64')
if (key && key.length !== 32) throw Error('NABUCAST_USERS_KEY must be 32 bytes in base64')
function seal(text) {
  if (!key) return text
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return 'v1:' + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}
function unseal(saved) {
  if (!saved.startsWith('v1:')) return saved
  if (!key) throw Error('The user file is encrypted. Set NABUCAST_USERS_KEY')
  const bytes = Buffer.from(saved.slice(3), 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)).setAuthTag(bytes.subarray(12, 28))
  return decipher.update(bytes.subarray(28), undefined, 'utf8') + decipher.final('utf8')
}
const users = new Map(file && existsSync(file) ? Object.entries(JSON.parse(unseal(readFileSync(file, 'utf8')))) : [])
function save() {
  writeFileSync(file + '.tmp', seal(JSON.stringify(Object.fromEntries(users))), { mode: 0o600 })
  renameSync(file + '.tmp', file)
}
// A file from before the key was set is encrypted at once.
if (key && users.size) save()
const env = {
  ...process.env,
  ...(file && {
    NABUCAST_USERS: {
      get: async (id) => users.get(id),
      async put(id, value) {
        users.set(id, value)
        save()
      },
      async delete(id) {
        if (users.delete(id)) save()
      },
    },
  }),
}
createServer(async (req, res) => {
  try {
    const options = { method: req.method, headers: req.headers }
    if (!['GET', 'HEAD'].includes(req.method)) {
      const chunks = []
      let bytes = 0
      for await (const chunk of req) {
        if ((bytes += chunk.length) > 65536) {
          res.writeHead(413).end()
          return
        }
        chunks.push(chunk)
      }
      options.body = Buffer.concat(chunks)
    }
    const response = await worker.fetch(new Request(origin + req.url, options), env)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    if (response.body) Readable.fromWeb(response.body).pipe(res)
    else res.end()
  } catch {
    res.writeHead(500).end()
  }
}).listen(port, '0.0.0.0', () => console.log('NabuCast is running on port', port))
