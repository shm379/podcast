import { XMLParser } from 'fast-xml-parser'
const MAX_BYTES = 24 * 1024 * 1024
const MAX_ITEM_BYTES = 2 * 1024 * 1024
const MAX_EPISODES = 2500
const simple = (value) =>
  String(value?.['#text'] ?? (typeof value === 'string' || typeof value === 'number' ? value : ''))
    .replace(/<[^>]{1,400}>/g, ' ')
    .replace(/&#(\d{1,7});/g, (_, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : ''))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;|\s+/g, ' ')
    .trim()
const entities = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' }
const decoded = (text) =>
  text
    .replace(/&#x([\da-f]{1,6});/gi, (_, n) => '&#' + parseInt(n, 16) + ';')
    .replace(/&#(\d{1,7});/g, (_, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : ''))
    .replace(/&([a-z]{2,6});/gi, (all, name) => entities[name.toLowerCase()] ?? all)
    .replace(/&amp;/g, '&')
// What the publisher wrote about an episode, as one short plain text. Feeds put it in any of these.
const notesLength = 480
// Lines that hosting services add to every episode.
const hosted =
  /Hosted on Acast\..*?information\.|Learn more about your ad choices\.?( Visit)?( \S*adchoices\S*)?|See (omnystudio\.com|acast\.com|art19\.com|pcm\.adswizz\.com)\S*.*?(information|choices|notice)[^.]*\.?|Privacy & Opt-Out:|Advertising Inquiries:|Support this podcast:?|Hosted by Simplecast.*?advertising\.|Distributed by .*?adswizz\.com for information about.*?advertising\./gi
export function episodeNotes(item, title = '') {
  let best = ''
  for (const name of ['description', 'itunes:summary', 'content:encoded', 'itunes:subtitle']) {
    const value = [item[name]].flat()[0]
    const raw = value?.['#text'] ?? (typeof value === 'string' ? value : '')
    const text = decoded(decoded(raw.slice(0, 20000)).replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]{1,2000}>/g, ' '))
      // Links cannot be followed here, and lists of them say nothing about the episode.
      .replace(/(?:https?:\/\/|www\.)\S+/gi, ' ')
      .replace(/[\s\u200b-\u200f\u2060\ufeff]+/g, ' ')
      .replace(hosted, '')
      .trim()
    if (text.length > best.length && text !== title) best = text
  }
  if (best.length < 30) return ''
  return shorten(best, notesLength)
}
const shorten = (text, most) => (text.length > most ? text.slice(0, most).replace(/\s+\S*$/, '') + ' …' : text)
export function secureUrl(url) {
  try {
    const u = new URL(url)
    if (
      !['http:', 'https:'].includes(u.protocol) ||
      u.port ||
      u.username ||
      u.password ||
      !/[.][a-z]{2,}$/.test(u.hostname) ||
      u.hostname.endsWith('.local')
    )
      return ''
    u.protocol = 'https:'
    return u.href
  } catch {
    return ''
  }
}
export function duration(value) {
  const parts = simple(value).split(':')
  if (parts.length > 3 || parts.some((v) => !/^\d+(\.\d+)?$/.test(v))) return 0
  return Math.round(parts.reduce((s, n) => s * 60 + Number(n), 0))
}
// Takes a feed piece by piece, so a whole archive never sits in memory.
export function feedReader(max = MAX_EPISODES) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    processEntities: false,
    ignoreDeclaration: true,
    trimValues: true,
  })
  const seen = new Set()
  let episodes = [],
    rest = '',
    full = false
  function add(part) {
    if (part.length > 250000) return
    try {
      const { item } = parser.parse(part)
      const enclosure = [item.enclosure]
        .flat()
        .find(
          (e) =>
            e?.['@_url'] &&
            (!e['@_type'] || e['@_type'].startsWith('audio/') || e['@_type'] === 'application/octet-stream'),
        )
      const audio = secureUrl(enclosure?.['@_url']?.replace(/&amp;/g, '&'))
      const title = simple(item.title).slice(0, 190)
      if (!audio || !title || seen.has(audio)) return
      seen.add(audio)
      const notes = episodeNotes(item, title)
      episodes.push({
        title,
        audio,
        seconds: duration(item['itunes:duration']),
        date: Math.floor(Date.parse(simple(item.pubDate)) / 1000) || 0,
        ...(notes && { notes }),
      })
    } catch {}
  }
  return {
    // Returns false once nothing more should be read.
    push(text) {
      if (full) return false
      rest += text
      // Only parse complete items, including in long or truncated archives. No DTDs.
      if (/<!ENTITY\s/i.test(rest)) {
        episodes = []
        rest = ''
        full = true
        return false
      }
      const open = /<item[\s>]/gi,
        close = /<\/item>/gi
      let end = 0
      while (close.exec(rest)) {
        if (episodes.length >= max) {
          full = true
          break
        }
        open.lastIndex = end
        const start = open.exec(rest)?.index ?? Infinity
        end = close.lastIndex
        if (start < end) add(rest.slice(start, end))
      }
      rest = rest.slice(end)
      if (rest.length > MAX_ITEM_BYTES) full = true
      return !full
    },
    get episodes() {
      const sorted = [...episodes].sort((a, b) => b.date - a.date)
      // In a long archive the older notes get shorter, so the whole list stays quick to load.
      return sorted.map((e, i) => (i < 400 || !(e.notes?.length > 200) ? e : { ...e, notes: shorten(e.notes, 180) }))
    },
    // True when a limit cut the archive short.
    get full() {
      return full
    },
  }
}
export function parseFeed(input, max) {
  if (typeof input !== 'string') return []
  const feed = feedReader(max)
  feed.push(input)
  return feed.episodes
}
// Fixed publisher hosts only. Never proxy a URL from the query, feed or a redirect.
const origins = new Set(
  'feeds.acast.com feed.podbean.com anchor.fm rss.castbox.fm www.spreaker.com media.rss.com shenoto.net feeds.buzzsprout.com rss.buzzsprout.com feeds.transistor.fm feeds.redcircle.com tehranpodcast.ir www.radiofarda.com feeds.feedburner.com feed.dotcast.org api.rabt.host feeds.simplecast.com feeds.soundcloud.com cloud.mave.digital feeds.megaphone.fm feeds.libsyn.com www.omnycontent.com feeds.captivate.fm rss.art19.com feeds.captivate.fm rss.podbean.com podcast.mashreghnews.ir feeds.fireside.fm feeds.podcastle.ai www.podbean.com feeds.spotify.com api.castbox.fm feeds.cdn.podcasts.apple.com podcasts.files.bbci.co.uk www.ximalaya.com feeds.audiomeans.fr feeds.soundon.fm audioboom.com feeds.ivoox.com feed.xyzfm.space sbs-ondemand.streamguys1.com rss.podplaystudio.com feed.ausha.co feed.firstory.me feed.pod.space feeds.npr.org rss.wbur.org feeds.publicradio.org feeds.nytimes.com feeds.washingtonpost.com feeds.libsyn.com feeds.buzzsprout.com feeds.omny.fm rss.acast.com podcasts.apple.com'.split(
    ' ',
  ),
)
// Resolves to the episodes and whether they reach back to the first one in the feed.
export async function fetchEpisodes(row, request = fetch) {
  const none = { items: [], complete: false }
  const signal = AbortSignal.timeout(15000)
  let url = row[7]
  for (let hops = 0; hops < 4; hops++) {
    const u = new URL(url)
    if (u.protocol !== 'https:' || u.port || u.username || u.password || !origins.has(u.hostname)) return none
    const response = await request(u.href, {
      redirect: 'manual',
      signal,
      headers: {
        accept: 'application/rss+xml, application/xml, text/xml, text/plain',
        'User-Agent': 'NabuCast/1.0 (+https://github.com/shm379/podcast)',
      },
    })
    if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
      url = new URL(response.headers.get('location'), u).href
      await response.body?.cancel()
      continue
    }
    if (
      !response.ok ||
      !response.body ||
      /^(audio|video|image)\//i.test(response.headers.get('content-type') || '')
    ) {
      await response.body?.cancel()
      return none
    }
    const reader = response.body.getReader(),
      decoder = new TextDecoder(),
      feed = feedReader()
    let total = 0,
      complete = false
    try {
      while (total < MAX_BYTES) {
        const { value, done } = await reader.read()
        if (done) {
          complete = !feed.full
          break
        }
        total += value.byteLength
        if (!feed.push(decoder.decode(value, { stream: true }))) break
      }
    } catch {
      // A slow or broken archive still gives the episodes read so far.
    } finally {
      await reader.cancel().catch(() => {})
    }
    return { items: feed.episodes, complete }
  }
  return none
}
