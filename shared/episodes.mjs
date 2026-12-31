// Feeds and the API are newest first. Undated episodes stay last either way.
export function orderEpisodes(episodes, order = 'oldest') {
  const newest = [...episodes].sort((a, b) => b.date - a.date)
  if (order === 'newest') return newest
  const oldest = newest.reverse()
  return [...oldest.filter((e) => e.date), ...oldest.filter((e) => !e.date)]
}
