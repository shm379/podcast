import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import worker from '../dist/server/index.js'

const port = Number(process.env.PORT || 3000)
const origin = process.env.PUBLIC_APP_URL || 'http://localhost:' + port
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
    const response = await worker.fetch(new Request(origin + req.url, options), process.env)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    if (response.body) Readable.fromWeb(response.body).pipe(res)
    else res.end()
  } catch {
    res.writeHead(500).end()
  }
}).listen(port, '0.0.0.0', () => console.log('NabuCast is running on port', port))
