// Turns a translated line into the plain Persian text a Persian voice can read: the voice knows
// Persian letters and six punctuation marks only, so digits, symbols and Latin words are spelled out.
// Letter names and several brand spellings follow the tables of AliTaheriMotlagh/cilla-tts (MIT).
const ones =
  'صفر یک دو سه چهار پنج شش هفت هشت نه ده یازده دوازده سیزده چهارده پانزده شانزده هفده هجده نوزده'.split(' ')
const tens = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود']
const hundreds = ['', 'صد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد']
const scales = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون']
const fractions = ['', 'دهم', 'صدم', 'هزارم']
function belowThousand(n) {
  const parts = [hundreds[Math.floor(n / 100)]]
  const rest = n % 100
  if (rest < 20) parts.push(rest ? ones[rest] : '')
  else parts.push(tens[Math.floor(rest / 10)], rest % 10 ? ones[rest % 10] : '')
  return parts.filter(Boolean).join(' و ')
}
export function numberWords(value) {
  const [whole, fraction = ''] = value.replace(/,/g, '').split('.')
  let words
  // Codes and phone numbers are read digit by digit.
  if (whole.length > 15 || /^0\d/.test(whole)) words = [...whole].map((d) => ones[d]).join(' ')
  else if (Number(whole) === 0) words = ones[0]
  else {
    const groups = []
    for (let n = Number(whole), scale = 0; n > 0; n = Math.floor(n / 1000), scale++) {
      const part = n % 1000
      if (!part) continue
      groups.unshift(
        scale === 1 && part === 1 ? scales[1] : (belowThousand(part) + ' ' + scales[scale]).trim(),
      )
    }
    words = groups.join(' و ')
  }
  const digits = fraction.replace(/0+$/, '')
  if (!digits) return words
  return (
    words +
    ' ممیز ' +
    (digits.length < 4
      ? numberWords(String(Number(digits))) + ' ' + fractions[digits.length]
      : [...digits].map((d) => ones[d]).join(' '))
  )
}
const letters = Object.fromEntries(
  'a ای b بی c سی d دی e ای f اف g جی h اچ i آی j جی k کی l ال m ام n ان o او p پی q کیو r آر s اس t تی u یو v وی w دابلیو x اکس y وای z زد'
    .match(/\w \S+/g)
    .map((pair) => pair.split(' ')),
)
const names = Object.fromEntries(
  `google گوگل|youtube یوتیوب|instagram اینستاگرام|telegram تلگرام|whatsapp واتس‌اپ|facebook فیسبوک|twitter توییتر|tiktok تیک‌تاک|spotify اسپاتیفای|netflix نتفلیکس|amazon آمازون|apple اپل|iphone آیفون|android اندروید|microsoft مایکروسافت|windows ویندوز|openai اوپن‌ای‌آی|chatgpt چت‌جی‌پی‌تی|claude کلود|podcast پادکست|email ایمیل|online آنلاین|internet اینترنت|covid کووید|nasa ناسا|tesla تسلا|uber اوبر|bbc بی‌بی‌سی`
    .split('|')
    .map((pair) => pair.split(' ')),
)
// A rough letter-to-sound spelling for names the table lacks. Translations rarely keep Latin words.
const sounds = [
  [/^x/, 'ز'],
  [/^s(?=[bcdfgkmnpqtvz])/, 'اس'],
  [/tion\b/g, 'شن'],
  [/sch|sh/g, 'ش'],
  [/ch|tch/g, 'چ'],
  [/ph/g, 'ف'],
  [/th/g, 'ت'],
  [/ck|qu?|c(?![eiy])/g, 'ک'],
  [/c/g, 'س'],
  [/oo|ou|ow/g, 'و'],
  [/ee|ea|ie|ey|ay|ai|y/g, 'ی'],
  [/^a/, 'آ'],
  [/^[eiu]/, 'ا'],
  [/^o/, 'او'],
  [/a/g, 'ا'],
  [/o|u/g, 'و'],
  [/i/g, 'ی'],
  [/e\b/g, ''],
  [/e/g, ''],
  [/x/g, 'کس'],
  [/b+/g, 'ب'],
  [/d+/g, 'د'],
  [/f+/g, 'ف'],
  [/g+/g, 'گ'],
  [/h/g, 'ه'],
  [/j/g, 'ج'],
  [/k+/g, 'ک'],
  [/l+/g, 'ل'],
  [/m+/g, 'م'],
  [/n+/g, 'ن'],
  [/p+/g, 'پ'],
  [/r+/g, 'ر'],
  [/s+/g, 'س'],
  [/t+/g, 'ت'],
  [/v|w/g, 'و'],
  [/z+/g, 'ز'],
]
function latinWord(word) {
  const key = word.toLowerCase().replace(/['’]s$|['’]/g, '')
  if (names[key]) return names[key]
  if ((/^[A-Z]{2,5}$/.test(word) && word.length < 6) || !/[aeiouy]/.test(key) || key.length === 1)
    return [...key].map((c) => letters[c]).join('‌')
  return sounds.reduce((out, [from, to]) => out.replace(from, to), key)
}
const endings = { com: 'کام', org: 'اورگ', net: 'نت', edu: 'ای‌دی‌یو' }
const symbols = { '%': 'درصد', '٪': 'درصد', '&': 'و', '+': 'به‌اضافه', '=': 'مساوی', '@': 'ات' }
const money = { $: 'دلار', '€': 'یورو', '£': 'پوند' }
const number = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`

export function speechText(line) {
  let text = line
    .normalize('NFKC')
    .replace(/[\u200b\u200d-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad\u064b-\u065f\u0670ـء]/g, '')
    .replace(/[يىۍې]/g, 'ی')
    .replace(/[كڪ]/g, 'ک')
    .replace(/[ةۀۂ]/g, 'ه')
    .replace(/[أإٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0)
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/٫/g, '.')
    .replace(/٬/g, ',')
  // Sound notes such as [Music] or (laughs) are not speech.
  text = text.replace(/\[[^\]]*\]|♪/g, ' ')
  text = text
    .replace(
      new RegExp(`([$€£])\\s?(${number})(\\s*(?:هزار|میلیون|میلیارد|تریلیون))?`, 'g'),
      (_, sign, n, scale = '') => ` ${n}${scale} ${money[sign]} `,
    )
    // Site addresses: every dot is read, and the common endings as people say them.
    .replace(/(?<=[A-Za-z0-9])\.(?=[A-Za-z]{2})/g, ' دات ')
    .replace(/(?<=دات )(?:com|org|net|edu)\b/gi, (s) => endings[s.toLowerCase()])
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) =>
      Number(m) ? `${Number(h)} و ${Number(m)} دقیقه` : `${Number(h)}`,
    )
    .replace(/(^|\s)-(?=\d)/g, '$1منفی ')
    .replace(new RegExp(number, 'g'), (n) => ` ${numberWords(n)} `)
    .replace(/[%٪&+=@$€£]/g, (s) => ` ${symbols[s] || money[s]} `)
    .replace(/[\u00c0-\u024f]/g, (c) => c.normalize('NFKD').replace(/[^A-Za-z]/g, ''))
    .replace(/[A-Za-z]+(?:['’][A-Za-z]+)*/g, (w) => ` ${latinWord(w)} `)
    .replace(/,/g, '،')
    .replace(/\?/g, '؟')
    .replace(/;/g, '؛')
    .replace(/…/g, '.')
    .replace(/[^آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهیئ‌ .،؛؟!:]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ‌|‌ /g, ' ')
    .replace(/ (?=[.،؛؟!:])/g, '')
    .replace(/([.،؛؟!:])[.،؛؟!:]+/g, '$1')
    .replace(/([.،؛؟!:])(?=[^\s])/g, '$1 ')
    .replace(/^[\s.،؛؟!:‌]+|[\s،؛:‌]+$/g, '')
  return /[آ-ی]/.test(text) ? text : ''
}
