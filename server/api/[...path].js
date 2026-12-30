import { readFileSync, readdirSync } from 'node:fs'
import { makeApi } from '../../lib/api.mjs'
const api = makeApi(async (name) =>
  name === 'thumbs'
    ? readdirSync('web-public/thumbs').map((f) => parseInt(f))
    : JSON.parse(readFileSync('data/' + name + '.json')),
)
export default defineEventHandler(async (event) =>
  sendWebResponse(event, await api(toWebRequest(event), process.env)),
)
