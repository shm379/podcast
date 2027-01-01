import en from './i18n/en.mjs'
import fa from './i18n/fa.mjs'
import ar from './i18n/ar.mjs'
import tr from './i18n/tr.mjs'
import es from './i18n/es.mjs'
import fr from './i18n/fr.mjs'
import de from './i18n/de.mjs'
import ru from './i18n/ru.mjs'

export const messages = { en, fa, ar, tr, es, fr, de, ru }
// A text in the interface language, or in English where that language has none. {name} is filled in.
export function translate(lang, key, values = {}) {
  const text = messages[lang]?.[key] ?? en[key] ?? key
  return text.replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole)
}
