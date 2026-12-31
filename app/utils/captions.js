// Transcripts and translations stay on this device, one JSON entry per episode.
import { END } from '../../shared/captions.mjs'
const store = 'nabucast-text-1',
  limit = 300
export const captionsKey = ({ show, episode }) => show.id + ':' + episode.date + ':' + episode.title
const url = (key) => '/captions/' + encodeURIComponent(key)
const legacy = (key) => 'nabucast:transcript:' + key

export async function saveText(key, value) {
  try {
    const body = JSON.stringify(value)
    const cache = await caches.open(store)
    await cache.put(url(key), new Response(body))
    const keys = await cache.keys()
    for (const old of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(old)
    return true
  } catch {
    return false
  }
}
export async function loadText(key) {
  try {
    const item = await (await (await caches.open(store)).match(url(key)))?.json()
    if (Array.isArray(item?.cues) && Array.isArray(item.spans)) return item
  } catch {}
  // Text saved by hand in an earlier version. Its translation may have been corrected, so it is kept.
  try {
    const item = JSON.parse(localStorage.getItem(legacy(key)))
    if (!Array.isArray(item.cues) || !item.cues.length) return
    item.cues.forEach((cue, i) => {
      const text = item.translated?.[i]
      if (text) cue.tr = { [item.target]: { text, final: true, hand: true } }
    })
    return {
      source: item.source,
      cues: item.cues,
      spans: [[0, END]],
      fromFile: true,
      offset: Number(item.offset) || 0,
    }
  } catch {}
}
export async function removeText(key) {
  try {
    localStorage.removeItem(legacy(key))
    await (await caches.open(store)).delete(url(key))
  } catch {}
}
// Models would download at once for a listener whose browser asks sites to save data.
export async function heavyDownload() {
  if (!navigator.connection?.saveData) return false
  try {
    return !(await caches.keys()).some((name) => name.startsWith('nabucast-asr-'))
  } catch {
    return true
  }
}
// Asks the browser to keep models and texts when space runs low. Firefox would open a prompt.
let asked = false
export function keepStorage() {
  if (asked || /firefox/i.test(navigator.userAgent)) return
  asked = true
  navigator.storage?.persist?.().catch(() => {})
}
