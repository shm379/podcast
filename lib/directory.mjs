import { genres, lists, listsFor, byList, normalize, featured, topicList } from '../shared/lists.mjs'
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
  // The shows of one topic in one language, in the order of the charts.
  const ofTopic = ({ language, genre }) =>
    all.filter((r) => r[3] === genre && (r[10] || 'fa') === language && !r[9]).slice(0, 30)
  function playlists(language) {
    const sizes = {}
    for (const r of all) if ((r[10] || 'fa') === language && !r[9]) sizes[r[3]] = (sizes[r[3]] || 0) + 1
    return Object.keys(genres)
      .filter((genre) => sizes[genre] >= 4 && genre !== 'other')
      .map((genre) => [genre, sizes[genre]])
      .map(([genre, size]) => ({ slug: language + '-' + genre, size: Math.min(30, size) }))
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
    prefer = '',
  } = {}) {
    limit = Math.max(1, Math.min(48, Math.trunc(Number(limit)) || 36))
    const q = normalize(String(query).slice(0, 100))
    const global = scope === 'world' && !language && !market
    const topic = topicList(list)
    let results = topic
      ? ofTopic(topic)
      : list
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
    else if (q || prefer) {
      // Shows in the listener's language first, then those whose name begins with the query.
      const weight = (r) =>
        2 * Number(!!prefer && (r[10] || 'fa') === prefer) + Number(!!q && searchKeys.get(r[0]).startsWith(q))
      results = [...results].sort((a, b) => weight(b) - weight(a))
    }
    const offset = Math.max(0, Math.trunc(Number(page) || 0)) * limit
    return {
      total: results.length,
      items: results
        .slice(offset, offset + limit)
        .map((r) => ({ ...card(r), rank: market ? r[11][market] : undefined })),
    }
  }
  // What the home page needs. Persian shows its own collections; any other language opens with the
  // top of its charts and counts only its own shows per topic.
  function home(lang = 'fa') {
    const own = lang === 'fa' ? [] : all.filter((r) => (r[10] || 'fa') === lang)
    // A recitation is not something to put machine captions under, so none is suggested.
    const suited = own.filter(
      (r) => !r[9] && r[6] && !['music', 'belief'].includes(r[3]) && !/quran|قران/.test(normalize(r[1])),
    )
    const picks = suited.filter((r) => r[3] !== 'news').slice(0, 3)
    const popular = suited.filter((r) => !picks.includes(r)).slice(0, 9)
    const perTopic = lang === 'fa' ? counts : Object.fromEntries(Object.keys(genres).map((k) => [k, 0]))
    for (const r of own) perTopic[r[3]]++
    const shown = lang === 'fa' ? lists : listsFor(lang)
    const ids = new Set([
      ...(lang === 'fa' ? featured.map((f) => f.id) : [...picks, ...popular].map((r) => r[0])),
      ...shown.flatMap((l) => l.ids),
    ])
    return {
      total: all.length,
      counts: perTopic,
      languages,
      markets,
      international: world.length,
      picks: picks.map((r) => r[0]),
      popular: popular.map((r) => r[0]),
      playlists: playlists(lang),
      items: select([...ids]),
    }
  }
  return { byId, select, search, home, counts, languages, markets }
}
