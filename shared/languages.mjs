const names = new Map()
const isoNames = {
  aii: 'Assyrian Neo-Aramaic',
  ast: 'Asturian',
  bdv: 'Bodo Parja',
  bfa: 'Bari',
  bfw: 'Bondo',
  bfz: 'Mahasu Pahari',
  bgg: 'Bugun',
  bhd: 'Bhadrawahi',
  bhi: 'Bhilali',
  bho: 'Bhojpuri',
  ceb: 'Cebuano',
  ckb: 'Central Kurdish',
  cmn: 'Mandarin Chinese',
  cnh: 'Hakha Chin',
  crw: 'Chrau',
  din: 'Dinka',
  dnv: 'Danu',
  dub: 'Dubli',
  dyo: 'Jola-Fonyi',
  fil: 'Filipino',
  fit: 'Tornedalen Finnish',
  fon: 'Fon',
  fuf: 'Pular',
  gas: 'Adiwasi Garasia',
  gaz: 'West Central Oromo',
  gbk: 'Gaddi',
  gok: 'Gowli',
  gsw: 'Swiss German',
  haw: 'Hawaiian',
  hil: 'Hiligaynon',
  hmv: 'Hmong Dô',
  hne: 'Chhattisgarhi',
  hot: 'Hote',
  juy: 'Juray',
  kab: 'Kabyle',
  kea: 'Kabuverdianu',
  kha: 'Khasi',
  kok: 'Konkani (macrolanguage)',
  ktv: 'Eastern Katu',
  luo: 'Luo (Kenya and Tanzania)',
  mad: 'Madurese',
  mai: 'Maithili',
  mos: 'Mossi',
  mtq: 'Muong',
  nan: 'Min Nan Chinese',
  nds: 'Low German',
  nkn: 'Nkangala',
  noi: 'Noiri',
  nso: 'Pedi',
  pdt: 'Plautdietsch',
  peg: 'Pengo',
  rhg: 'Rohingya',
  rmy: 'Vlax Romani',
  rom: 'Romany',
  sco: 'Scots',
  tet: 'Tetum',
  thl: 'Dangaura Tharu',
  umb: 'Umbundu',
  unx: 'Munda',
  vls: 'Vlaams',
  yue: 'Yue Chinese',
}
function display(code, type, locale) {
  if (!code) return ''
  const key = type + ':' + locale
  try {
    if (!names.has(key)) names.set(key, new Intl.DisplayNames([locale], { type, fallback: 'none' }))
    return names.get(key).of(code) || ''
  } catch {
    return ''
  }
}
export function languageName(code, native = false, locale = 'en') {
  if (!code) return ''
  const name = display(code, 'language', locale) || display(code, 'language', 'en') || isoNames[code] || code
  const own = native && display(code, 'language', code)
  return own && own !== name ? name + ' · ' + own : name
}
export const marketName = (code, locale = 'en') =>
  display(code.toUpperCase(), 'region', locale) || code.toUpperCase()
export const popularLanguages = ['en', 'ar', 'es', 'fr', 'de', 'tr', 'ja', 'zh', 'ru', 'hi', 'ko', 'pt', 'it']
export const sortedLanguages = (counts, locale = 'en') =>
  Object.keys(counts || {}).sort((a, b) =>
    languageName(a, false, locale).localeCompare(languageName(b, false, locale), locale),
  )
