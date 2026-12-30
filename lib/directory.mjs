import { genres, lists, byList, normalize, featured } from '../shared/lists.mjs'
export function directory(rows, thumbs = []) {
  const cached = new Set(thumbs)
  const byId = new Map(rows.map((r) => [r[0], r]))
  const searchKeys = rows.map((r) => normalize(r[1] + ' ' + r[2]))
  const counts = Object.fromEntries(Object.keys(genres).map((k) => [k, 0]))
  for (const r of rows) counts[r[3]]++
  const card = ([id, title, author, genre, count, last, cover, feed, apple, explicit]) => ({
    id,
    title,
    author,
    genre,
    count,
    last,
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
  function search({ query = '', genre = '', list = '', page = 0, sort = 'popular', limit = 36 } = {}) {
    limit = Math.max(1, Math.min(48, Math.trunc(Number(limit)) || 36))
    const q = normalize(String(query).slice(0, 100))
    let results = list ? (byList(list)?.ids || []).map((id) => byId.get(id)).filter(Boolean) : rows
    if (q || genre)
      results = results.filter(
        (r, i) =>
          (!genre || r[3] === genre) && (!q || (list ? normalize(r[1] + r[2]) : searchKeys[i]).includes(q)),
      )
    if (sort === 'latest') results = [...results].sort((a, b) => b[5] - a[5])
    else if (sort === 'longest') results = [...results].sort((a, b) => b[4] - a[4])
    else if (q)
      results = [...results].sort(
        (a, b) => Number(normalize(b[1]).startsWith(q)) - Number(normalize(a[1]).startsWith(q)),
      )
    const offset = Math.max(0, Math.floor(Number(page) || 0)) * limit
    return { total: results.length, items: results.slice(offset, offset + limit).map(card) }
  }
  function home() {
    const ids = [...new Set([...featured.map((f) => f.id), ...lists.flatMap((l) => l.ids)])]
    return { total: rows.length, counts, items: select(ids) }
  }
  return { byId, select, search, home, counts }
}
