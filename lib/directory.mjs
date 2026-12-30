import { genres, lists, byList, normalize, featured } from '../shared/lists.mjs'
export function directory(rows, thumbs = [], world = []) {
  const cached = new Set(thumbs)
  const all = rows.concat(world)
  const byId = new Map(all.map((r) => [r[0], r]))
  const searchKeys = new Map(all.map((r) => [r[0], normalize(r[1] + ' ' + r[2])]))
  const counts = Object.fromEntries(Object.keys(genres).map((k) => [k, 0]))
  const languages = {},
    markets = {}
  for (const r of all) {
    counts[r[3]]++
    const lang = r[10] || 'fa'
    languages[lang] = (languages[lang] || 0) + 1
    for (const m of Object.keys(r[11] || {})) markets[m] = (markets[m] || 0) + 1
  }
  const card = ([id, title, author, genre, count, last, cover, feed, apple, explicit, language = 'fa']) => ({
    id,
    title,
    author,
    genre,
    count,
    last,
    language,
    cover: cached.has(id) ? '/thumbs/' + id + '.webp' : cover,
    explicit: !!explicit,
    link: apple ? 'https://podcasts.apple.com/podcast/id' + apple : 'https://podcastindex.org/podcast/' + id,
  })
  function select(ids) {
    return ids
      .map((id) => byId.get(Number(id)))
      .filter(Boolean)
      .map(card)
  }
  function search({
    query = '',
    genre = '',
    list = '',
    language = '',
    market = '',
    scope = '',
    page = 0,
    sort = 'popular',
    limit = 36,
  } = {}) {
    limit = Math.max(1, Math.min(48, Math.trunc(Number(limit)) || 36))
    const q = normalize(String(query).slice(0, 100))
    const global = scope === 'world' && !language && !market
    let results = list
      ? (byList(list)?.ids || []).map((id) => byId.get(id)).filter(Boolean)
      : global
        ? world
        : all
    if (q || genre || language || market) {
      results = results.filter(
        (r) =>
          (!genre || r[3] === genre) &&
          (!language || (r[10] || 'fa') === language) &&
          (!market || Number.isInteger(r[11]?.[market])) &&
          (!q || searchKeys.get(r[0]).includes(q)),
      )
    }
    if (sort === 'latest') results = [...results].sort((a, b) => b[5] - a[5])
    else if (sort === 'longest') results = [...results].sort((a, b) => b[4] - a[4])
    else if (market) results.sort((a, b) => a[11][market] - b[11][market])
    else if (q)
      results.sort(
        (a, b) => Number(searchKeys.get(b[0]).startsWith(q)) - Number(searchKeys.get(a[0]).startsWith(q)),
      )
    const offset = Math.max(0, Math.trunc(Number(page) || 0)) * limit
    return {
      total: results.length,
      items: results
        .slice(offset, offset + limit)
        .map((r) => ({ ...card(r), rank: market ? r[11][market] : undefined })),
    }
  }
  function home() {
    const ids = [...new Set([...featured.map((f) => f.id), ...lists.flatMap((l) => l.ids)])]
    return { total: all.length, counts, languages, markets, international: world.length, items: select(ids) }
  }
  return { byId, select, search, home, counts, languages, markets }
}
