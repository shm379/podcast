import { XMLParser } from 'fast-xml-parser'
const MAX_BYTES = 4 * 1024 * 1024
const simple = (value) =>
  String(value?.['#text'] ?? (typeof value === 'string' || typeof value === 'number' ? value : ''))
    .replace(/<[^>]{1,400}>/g, ' ')
    .replace(/&#(\d{1,7});/g, (_, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : ''))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;|\s+/g, ' ')
    .trim()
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
export function parseFeed(input, max = 100) {
  // Only parse complete items, including in long or truncated archives. No DTDs.
  if (typeof input !== 'string' || /<!ENTITY\s/i.test(input)) return []
  const chunks = input.slice(0, MAX_BYTES).match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || []
  const parser = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    processEntities: false,
    ignoreDeclaration: true,
    trimValues: true,
  })
  const seen = new Set(),
    episodes = []
  for (const part of chunks.slice(0, Math.min(600, max + 30))) {
    if (part.length > 250000) continue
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
      if (!audio || !title || seen.has(audio)) continue
      seen.add(audio)
      episodes.push({
        title,
        audio,
        seconds: duration(item['itunes:duration']),
        date: Math.floor(Date.parse(simple(item.pubDate)) / 1000) || 0,
      })
    } catch {
      continue
    }
    if (episodes.length >= max) break
  }
  return episodes.sort((a, b) => b.date - a.date)
}
// Fixed publisher hosts only. Never proxy a URL from the query, feed or a redirect.
const origins = new Set(
  'feeds.acast.com feed.podbean.com anchor.fm rss.castbox.fm www.spreaker.com media.rss.com shenoto.net feeds.buzzsprout.com rss.buzzsprout.com feeds.transistor.fm feeds.redcircle.com tehranpodcast.ir www.radiofarda.com feeds.feedburner.com feed.dotcast.org api.rabt.host feeds.simplecast.com feeds.soundcloud.com cloud.mave.digital feeds.megaphone.fm feeds.libsyn.com www.omnycontent.com feeds.captivate.fm rss.art19.com feeds.captivate.fm rss.podbean.com podcast.mashreghnews.ir feeds.fireside.fm feeds.podcastle.ai www.podbean.com feeds.spotify.com api.castbox.fm feeds.cdn.podcasts.apple.com podcasts.files.bbci.co.uk www.ximalaya.com feeds.audiomeans.fr feeds.soundon.fm audioboom.com feeds.ivoox.com feed.xyzfm.space sbs-ondemand.streamguys1.com rss.podplaystudio.com feed.ausha.co feed.firstory.me feed.pod.space feeds.npr.org rss.wbur.org feeds.publicradio.org feeds.nytimes.com feeds.washingtonpost.com feeds.libsyn.com feeds.buzzsprout.com feeds.omny.fm rss.acast.com podcasts.apple.com'.split(
    ' ',
  ),
)
export async function fetchEpisodes(row, request = fetch) {
  const signal = AbortSignal.timeout(8000)
  let url = row[7]
  for (let hops = 0; hops < 4; hops++) {
    const u = new URL(url)
    if (u.protocol !== 'https:' || u.port || u.username || u.password || !origins.has(u.hostname)) return []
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
      return []
    }
    const reader = response.body.getReader(),
      decoder = new TextDecoder()
    let xml = '',
      total = 0
    try {
      while (total < MAX_BYTES) {
        const { value, done } = await reader.read()
        if (done) break
        xml += decoder.decode(value.subarray(0, MAX_BYTES - total), { stream: true })
        total += value.byteLength
        if (total > 300000 && xml.split('</item>').length > 100) break
      }
    } finally {
      await reader.cancel().catch(() => {})
    }
    return parseFeed(xml)
  }
  return []
}
