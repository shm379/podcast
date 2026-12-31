import { genres, lists } from '../shared/lists.mjs'
// Interface languages of the bot. Each user keeps one; the first guess is their Telegram language.
const names = {
  fa: 'فارسی',
  en: 'English',
  ar: 'العربية',
  tr: 'Türkçe',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  ru: 'Русский',
}
export const botLanguages = Object.keys(names)
const T = {
  fa: {
    locale: 'fa-IR',
    ask: 'به NabuCast خوش آمدی 🎧\n\nبرای شروع، شماره‌ات را با دکمهٔ پایین تأیید کن.',
    notYours: 'این شماره مال حساب خودت نیست. با دکمهٔ پایین شمارهٔ همین حساب تلگرام را بفرست.',
    share: '📱 تأیید شماره',
    welcome: (n, l) =>
      `به NabuCast خوش آمدی 🎧\n\nاز بین ${n} پادکست به ${l} زبان انتخاب کن یا اسم برنامه و سازنده‌اش را بنویس.\n\n🌐 تغییر زبان 👈 /language`,
    open: '🎧 باز کردن NabuCast',
    world: '🌍 پادکست‌های جهان',
    mine: 'پادکست‌های فارسی',
    lists: 'فهرست‌ها',
    genres: 'دسته‌بندی‌ها',
    library: 'کتابخانه',
    popular: 'پادکست‌های محبوب',
    whichLanguage: 'از کدام زبان شروع کنیم؟',
    all: 'همهٔ زبان‌ها و کشورها',
    picks: 'پیشنهادهای جهانی',
    whichGenre: 'چه موضوعی دوست داری؟',
    whichList: 'برای چه لحظه‌ای پادکست می‌خوای؟',
    listen: (t) => 'شنیدن ' + t,
    askQuery: 'نام یک پادکست یا سازنده را برایم بنویس.',
    found: (n, q) => `${n} نتیجه برای «${q}»`,
    none: 'چیزی پیدا نشد. نام کوتاه‌تری امتحان کن.',
    allResults: 'همهٔ نتایج',
    searchApp: 'جست‌وجو در NabuCast',
    episodes: (n) => n + ' قسمت',
    pick: 'زبان ربات را انتخاب کن:',
    set: 'زبان ربات فارسی شد ✅',
  },
  en: {
    locale: 'en',
    ask: 'Welcome to NabuCast 🎧\n\nTo start, confirm your number with the button below.',
    notYours: 'That number is not this account’s. Use the button below to send the number of this Telegram account.',
    share: '📱 Confirm my number',
    welcome: (n, l) =>
      `Welcome to NabuCast 🎧\n\nPick from ${n} podcasts in ${l} languages, or send me the name of a show or its creator.\n\n🌐 Change language 👉 /language`,
    open: '🎧 Open NabuCast',
    world: '🌍 Podcasts of the world',
    mine: 'Podcasts in English',
    lists: 'Collections',
    genres: 'Topics',
    library: 'Library',
    popular: 'Popular podcasts',
    whichLanguage: 'Which language shall we start with?',
    all: 'All languages and countries',
    picks: 'Picks from around the world',
    whichGenre: 'What are you in the mood for?',
    whichList: 'What moment do you need a podcast for?',
    listen: (t) => 'Listen to ' + t,
    askQuery: 'Send me the name of a podcast or its creator.',
    found: (n, q) => `${n} results for “${q}”`,
    none: 'Nothing found. Try a shorter name.',
    allResults: 'All results',
    searchApp: 'Search in NabuCast',
    episodes: (n) => n + ' episodes',
    pick: 'Choose the bot’s language:',
    set: 'The bot now speaks English ✅',
  },
  ar: {
    locale: 'ar',
    ask: 'مرحبًا بك في NabuCast 🎧\n\nللبدء، أكّد رقمك بالزر في الأسفل.',
    notYours: 'هذا الرقم ليس رقم حسابك. استخدم الزر في الأسفل لإرسال رقم حساب تيليجرام هذا.',
    share: '📱 تأكيد رقمي',
    welcome: (n, l) =>
      `مرحبًا بك في NabuCast 🎧\n\nاختر من بين ${n} بودكاست بـ ${l} لغة، أو اكتب اسم برنامج أو صانعه.\n\n🌐 تغيير اللغة 👈 /language`,
    open: '🎧 فتح NabuCast',
    world: '🌍 بودكاست العالم',
    mine: 'بودكاست بالعربية',
    lists: 'القوائم',
    genres: 'المواضيع',
    library: 'المكتبة',
    popular: 'الأكثر شعبية',
    whichLanguage: 'بأي لغة نبدأ؟',
    all: 'كل اللغات والبلدان',
    picks: 'اختيارات من العالم',
    whichGenre: 'أي موضوع تفضّل؟',
    whichList: 'لأي لحظة تريد بودكاست؟',
    listen: (t) => 'استمع إلى ' + t,
    askQuery: 'اكتب لي اسم بودكاست أو صانعه.',
    found: (n, q) => `${n} نتيجة لـ «${q}»`,
    none: 'لم أجد شيئًا. جرّب اسمًا أقصر.',
    allResults: 'كل النتائج',
    searchApp: 'ابحث في NabuCast',
    episodes: (n) => n + ' حلقة',
    pick: 'اختر لغة البوت:',
    set: 'لغة البوت الآن العربية ✅',
  },
  tr: {
    locale: 'tr',
    ask: 'NabuCast’e hoş geldin 🎧\n\nBaşlamak için aşağıdaki düğmeyle numaranı doğrula.',
    notYours: 'Bu numara bu hesaba ait değil. Aşağıdaki düğmeyle bu Telegram hesabının numarasını gönder.',
    share: '📱 Numaramı doğrula',
    welcome: (n, l) =>
      `NabuCast’e hoş geldin 🎧\n\n${l} dilde ${n} podcast arasından seç ya da bir programın veya yapımcısının adını yaz.\n\n🌐 Dili değiştir 👉 /language`,
    open: '🎧 NabuCast’i aç',
    world: '🌍 Dünya podcastleri',
    mine: 'Türkçe podcastler',
    lists: 'Listeler',
    genres: 'Konular',
    library: 'Kitaplık',
    popular: 'Popüler podcastler',
    whichLanguage: 'Hangi dille başlayalım?',
    all: 'Tüm diller ve ülkeler',
    picks: 'Dünyadan seçmeler',
    whichGenre: 'Hangi konuyu seversin?',
    whichList: 'Hangi an için podcast istiyorsun?',
    listen: (t) => t + ' dinle',
    askQuery: 'Bana bir podcastin ya da yapımcısının adını yaz.',
    found: (n, q) => `“${q}” için ${n} sonuç`,
    none: 'Bir şey bulunamadı. Daha kısa bir ad dene.',
    allResults: 'Tüm sonuçlar',
    searchApp: 'NabuCast’te ara',
    episodes: (n) => n + ' bölüm',
    pick: 'Botun dilini seç:',
    set: 'Bot artık Türkçe konuşuyor ✅',
  },
  es: {
    locale: 'es',
    ask: 'Te damos la bienvenida a NabuCast 🎧\n\nPara empezar, confirma tu número con el botón de abajo.',
    notYours: 'Ese número no es el de esta cuenta. Usa el botón de abajo para enviar el número de esta cuenta de Telegram.',
    share: '📱 Confirmar mi número',
    welcome: (n, l) =>
      `Te damos la bienvenida a NabuCast 🎧\n\nElige entre ${n} pódcast en ${l} idiomas o escríbeme el nombre de un programa o de su creador.\n\n🌐 Cambiar idioma 👉 /language`,
    open: '🎧 Abrir NabuCast',
    world: '🌍 Pódcast del mundo',
    mine: 'Pódcast en español',
    lists: 'Colecciones',
    genres: 'Temas',
    library: 'Biblioteca',
    popular: 'Pódcast populares',
    whichLanguage: '¿Con qué idioma empezamos?',
    all: 'Todos los idiomas y países',
    picks: 'Selección mundial',
    whichGenre: '¿Qué tema te apetece?',
    whichList: '¿Para qué momento quieres un pódcast?',
    listen: (t) => 'Escuchar ' + t,
    askQuery: 'Escríbeme el nombre de un pódcast o de su creador.',
    found: (n, q) => `${n} resultados para «${q}»`,
    none: 'No encontré nada. Prueba con un nombre más corto.',
    allResults: 'Todos los resultados',
    searchApp: 'Buscar en NabuCast',
    episodes: (n) => n + ' episodios',
    pick: 'Elige el idioma del bot:',
    set: 'El bot ahora habla español ✅',
  },
  fr: {
    locale: 'fr',
    ask: 'Bienvenue sur NabuCast 🎧\n\nPour commencer, confirmez votre numéro avec le bouton ci-dessous.',
    notYours: 'Ce numéro n’est pas celui de ce compte. Utilisez le bouton ci-dessous pour envoyer le numéro de ce compte Telegram.',
    share: '📱 Confirmer mon numéro',
    welcome: (n, l) =>
      `Bienvenue sur NabuCast 🎧\n\nChoisissez parmi ${n} podcasts en ${l} langues, ou envoyez-moi le nom d’une émission ou de son auteur.\n\n🌐 Changer de langue 👉 /language`,
    open: '🎧 Ouvrir NabuCast',
    world: '🌍 Podcasts du monde',
    mine: 'Podcasts en français',
    lists: 'Sélections',
    genres: 'Thèmes',
    library: 'Bibliothèque',
    popular: 'Podcasts populaires',
    whichLanguage: 'Par quelle langue commencer ?',
    all: 'Toutes les langues et tous les pays',
    picks: 'Sélection mondiale',
    whichGenre: 'Quel thème vous tente ?',
    whichList: 'Pour quel moment voulez-vous un podcast ?',
    listen: (t) => 'Écouter ' + t,
    askQuery: 'Envoyez-moi le nom d’un podcast ou de son auteur.',
    found: (n, q) => `${n} résultats pour « ${q} »`,
    none: 'Rien trouvé. Essayez un nom plus court.',
    allResults: 'Tous les résultats',
    searchApp: 'Chercher dans NabuCast',
    episodes: (n) => n + ' épisodes',
    pick: 'Choisissez la langue du bot :',
    set: 'Le bot parle maintenant français ✅',
  },
  de: {
    locale: 'de',
    ask: 'Willkommen bei NabuCast 🎧\n\nBestätige zum Start deine Nummer mit der Schaltfläche unten.',
    notYours: 'Diese Nummer gehört nicht zu diesem Konto. Sende mit der Schaltfläche unten die Nummer dieses Telegram-Kontos.',
    share: '📱 Meine Nummer bestätigen',
    welcome: (n, l) =>
      `Willkommen bei NabuCast 🎧\n\nWähle aus ${n} Podcasts in ${l} Sprachen oder schreib mir den Namen einer Sendung oder ihres Machers.\n\n🌐 Sprache ändern 👉 /language`,
    open: '🎧 NabuCast öffnen',
    world: '🌍 Podcasts der Welt',
    mine: 'Podcasts auf Deutsch',
    lists: 'Sammlungen',
    genres: 'Themen',
    library: 'Bibliothek',
    popular: 'Beliebte Podcasts',
    whichLanguage: 'Mit welcher Sprache fangen wir an?',
    all: 'Alle Sprachen und Länder',
    picks: 'Auswahl aus aller Welt',
    whichGenre: 'Welches Thema magst du?',
    whichList: 'Für welchen Moment suchst du einen Podcast?',
    listen: (t) => t + ' anhören',
    askQuery: 'Schreib mir den Namen eines Podcasts oder seines Machers.',
    found: (n, q) => `${n} Ergebnisse für „${q}“`,
    none: 'Nichts gefunden. Versuch einen kürzeren Namen.',
    allResults: 'Alle Ergebnisse',
    searchApp: 'In NabuCast suchen',
    episodes: (n) => n + ' Folgen',
    pick: 'Wähle die Sprache des Bots:',
    set: 'Der Bot spricht jetzt Deutsch ✅',
  },
  ru: {
    locale: 'ru',
    ask: 'Добро пожаловать в NabuCast 🎧\n\nЧтобы начать, подтвердите номер кнопкой ниже.',
    notYours: 'Это номер не этого аккаунта. Отправьте кнопкой ниже номер этого аккаунта Telegram.',
    share: '📱 Подтвердить номер',
    welcome: (n, l) =>
      `Добро пожаловать в NabuCast 🎧\n\nВыбирайте из ${n} подкастов на ${l} языках или напишите название шоу или имя автора.\n\n🌐 Сменить язык 👉 /language`,
    open: '🎧 Открыть NabuCast',
    world: '🌍 Подкасты мира',
    mine: 'Подкасты на русском',
    lists: 'Подборки',
    genres: 'Темы',
    library: 'Библиотека',
    popular: 'Популярные подкасты',
    whichLanguage: 'С какого языка начнём?',
    all: 'Все языки и страны',
    picks: 'Выбор со всего мира',
    whichGenre: 'Какая тема вам по душе?',
    whichList: 'Для какого момента нужен подкаст?',
    listen: (t) => 'Слушать ' + t,
    askQuery: 'Напишите название подкаста или имя автора.',
    found: (n, q) => `Результатов по запросу «${q}»: ${n}`,
    none: 'Ничего не нашлось. Попробуйте название короче.',
    allResults: 'Все результаты',
    searchApp: 'Искать в NabuCast',
    episodes: (n) => 'Выпусков: ' + n,
    pick: 'Выберите язык бота:',
    set: 'Бот теперь говорит по-русски ✅',
  },
}
// Topic names, in the order of the genre list.
const topics = {
  en: 'Stories|History|Mind & health|Books|Society & culture|Science & nature|True crime|Technology|Business|Film & TV|Sport|Comedy|Kids & family|Travel|Arts|Education|News & politics|Music|Languages|Faith|Leisure|Other topics',
  ar: 'قصص|تاريخ|النفس والصحة|كتب وأدب|مجتمع وثقافة|علوم وطبيعة|جريمة وغموض|تقنية|اقتصاد وأعمال|سينما وتلفزيون|رياضة|كوميديا|أطفال وعائلة|سفر|فنون|تعليم|أخبار وسياسة|موسيقى|لغات|دين وروحانيات|ترفيه|مواضيع أخرى',
  tr: 'Hikâyeler|Tarih|Psikoloji ve sağlık|Kitap ve edebiyat|Toplum ve kültür|Bilim ve doğa|Suç ve gizem|Teknoloji|Ekonomi ve iş|Sinema ve TV|Spor|Mizah|Çocuk ve aile|Seyahat|Sanat|Eğitim|Haber ve siyaset|Müzik|Diller|İnanç|Eğlence|Diğer konular',
  es: 'Historias|Historia|Mente y salud|Libros|Sociedad y cultura|Ciencia y naturaleza|Crimen y misterio|Tecnología|Economía y negocios|Cine y TV|Deporte|Humor|Niños y familia|Viajes|Arte|Educación|Noticias y política|Música|Idiomas|Fe|Ocio|Otros temas',
  fr: 'Récits|Histoire|Psychologie et santé|Livres|Société et culture|Science et nature|Crime et mystère|Technologie|Économie et affaires|Cinéma et télé|Sport|Humour|Enfants et famille|Voyage|Arts|Éducation|Actualité et politique|Musique|Langues|Spiritualité|Loisirs|Autres thèmes',
  de: 'Geschichten|Geschichte|Psychologie & Gesundheit|Bücher|Gesellschaft & Kultur|Wissenschaft & Natur|True Crime|Technik|Wirtschaft|Film & TV|Sport|Comedy|Kinder & Familie|Reisen|Kunst|Bildung|Nachrichten & Politik|Musik|Sprachen|Glaube|Freizeit|Weitere Themen',
  ru: 'Истории|История|Психология и здоровье|Книги|Общество и культура|Наука и природа|Криминал и тайны|Технологии|Экономика и бизнес|Кино и ТВ|Спорт|Юмор|Дети и семья|Путешествия|Искусство|Образование|Новости и политика|Музыка|Языки|Вера|Досуг|Другие темы',
}
const genreName = (id, lang) => topics[lang]?.split('|')[Object.keys(genres).indexOf(id)] || genres[id]

const person = (msg) =>
  msg?.chat?.type === 'private' && !msg.from?.is_bot && Number.isSafeInteger(msg.chat.id)
// The language a user asked for with a button of the /language keyboard.
export function pickedLanguage(update) {
  const msg = update?.message
  return (person(msg) && botLanguages.find((code) => names[code] === msg.text?.trim())) || null
}
// A saved choice wins, then the Telegram app language. Telegram sends none for some clients.
export function userLanguage(update, saved) {
  if (T[saved]) return saved
  const code = update?.message?.from?.language_code
  return typeof code !== 'string' ? 'fa' : T[code.slice(0, 2).toLowerCase()] ? code.slice(0, 2).toLowerCase() : 'en'
}
// The phone number of a contact the sender shared about themselves. Telegram sets user_id on a
// contact sent with the share button, so a forwarded or typed card of someone else never passes.
export function ownPhone(update) {
  const msg = update?.message
  const phone = msg?.contact?.phone_number
  return person(msg) &&
    Number.isSafeInteger(msg.from?.id) &&
    msg.contact?.user_id === msg.from.id &&
    typeof phone === 'string' &&
    /^\+?\d{7,15}$/.test(phone)
    ? phone.replace(/^\+?/, '+')
    : null
}
export function reply(update, directory, origin, verified = true, language) {
  const msg = update?.message
  if (!person(msg)) return null
  const picked = pickedLanguage(update)
  const lang = userLanguage(update, picked || language),
    t = T[lang]
  const send = (text, reply_markup) => ({ method: 'sendMessage', chat_id: msg.chat.id, text, reply_markup })
  // Before the number is confirmed, anything at all, a sticker included, gets the request.
  const said = msg.contact || picked ? '/start' : (msg.text ?? (verified ? null : ''))
  if (typeof said !== 'string') return null
  const [cmd, ...rest] = said.trim().split(/\s+/)
  const command = cmd.split('@')[0].toLowerCase()
  if (command === '/language' || command === '/lang') {
    const keys = botLanguages.map((code) => ({ text: names[code] }))
    return send(t.pick, {
      keyboard: [keys.slice(0, 2), keys.slice(2, 4), keys.slice(4, 6), keys.slice(6)],
      resize_keyboard: true,
      one_time_keyboard: true,
    })
  }
  if (!verified)
    return send((msg.contact ? t.notYours : t.ask) + '\n\n🌐 /language', {
      keyboard: [[{ text: t.share, request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true,
    })
  const num = (n) => Number(n).toLocaleString(t.locale)
  const button = ([text, path]) => ({
    text,
    web_app: {
      url: origin + '/?open=' + encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(path))),
    },
  })
  const persian = lang === 'fa'
  let text, rows
  if (['/start', '/help', '/home'].includes(command)) {
    text =
      (picked ? t.set + '\n\n' : '') +
      t.welcome(num(directory.home().total), num(Object.keys(directory.languages).length))
    rows = [
      [[t.open, persian ? '' : 'world/' + lang]],
      [
        [t.world, 'world'],
        [t.mine, 'world/' + lang],
      ],
      persian
        ? [
            [t.lists, 'lists'],
            [t.genres, 'genres'],
          ]
        : [[t.picks, 'list/worldwide']],
      persian
        ? [
            [t.popular, 'list/popular'],
            [t.library, 'library'],
          ]
        : [[t.library, 'library']],
    ]
  } else if (command === '/world') {
    text = t.whichLanguage
    const pairs = ['en', 'ar', 'es', 'fr', 'de', 'tr'].map((code) => [names[code], 'world/' + code])
    rows = [[[t.all, 'world']], pairs.slice(0, 2), pairs.slice(2, 4), pairs.slice(4), [[t.picks, 'list/worldwide']]]
  } else if (command === '/genres' || (command === '/lists' && persian)) {
    const entries =
      command === '/genres'
        ? Object.keys(genres).map((id) => [genreName(id, lang), 'genre/' + id])
        : lists.map((l) => [l.title, 'list/' + l.slug])
    text = command === '/genres' ? t.whichGenre : t.whichList
    rows = []
    for (let i = 0; i < entries.length; i += 2) rows.push(entries.slice(i, i + 2))
  } else if (command === '/random' || command === '/lists') {
    // The curated collections are Persian shows. Other languages draw from their own world chart.
    const pool = persian ? [] : directory.search({ language: lang, limit: 40 }).items
    const choices = lists[0].ids
    const show = pool.length
      ? pool[Math.floor(Math.random() * pool.length)]
      : directory.select([choices[Math.floor(Math.random() * choices.length)]])[0]
    text = card(show, lang, t, num)
    rows = [[[t.listen(show.title).slice(0, 60), 'show/' + show.id]]]
  } else {
    const q = (command === '/search' ? rest.join(' ') : said.trim()).slice(0, 90)
    const { total, items } = q ? directory.search({ query: q, limit: 6 }) : { total: 0, items: [] }
    text = !q ? t.askQuery : total ? t.found(num(total), q) + '\n\n' + card(items[0], lang, t, num) : t.none
    rows = items.map((s) => [[s.title.slice(0, 44) + ' · ' + genreName(s.genre, lang), 'show/' + s.id]])
    rows.push([[total ? t.allResults : t.searchApp, 'search/' + q]])
  }
  return send(text, { inline_keyboard: rows.map((row) => row.map(button)) })
}
// A short description of one show: who makes it, what it is about and how much there is.
function card(show, lang, t, num) {
  return [
    '🎙 ' + show.title,
    show.author && show.author !== show.title ? '👤 ' + show.author : '',
    '🏷 ' + genreName(show.genre, lang),
    show.count ? '🎧 ' + t.episodes(num(show.count)) : '',
  ]
    .filter(Boolean)
    .join('\n')
}
export async function webhookSecret(key) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mojcast/webhook:' + key))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
