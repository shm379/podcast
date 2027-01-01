import { computed, ref, watch } from 'vue'
import { defaultLanguage, direction, isInterface, numberLocale } from '../../shared/interface.mjs'
import { translate } from '../../shared/messages.mjs'
import * as names from '../../shared/languages.mjs'

const KEY = 'nabucast:language',
  CAPTIONS = 'nabucast:captions'
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {}
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}
let shared
// The interface language: the one a link names (the bot adds ?lang=), the listener's choice, or English.
export function useLanguage() {
  if (shared) return shared
  const lang = ref(isInterface(read(KEY)) ? read(KEY) : defaultLanguage)
  function choose(code) {
    if (!isInterface(code)) return
    lang.value = code
    write(KEY, code)
    // Captions follow into the same language.
    write(CAPTIONS, { ...read(CAPTIONS), target: code })
  }
  const asked = new URL(location.href).searchParams.get('lang')
  if (isInterface(asked) && asked !== lang.value) choose(asked)
  watch(
    lang,
    (code) => {
      document.documentElement.lang = code
      document.documentElement.dir = direction(code)
    },
    { immediate: true },
  )
  const num = (n) => Number(n).toLocaleString(numberLocale(lang.value))
  shared = {
    lang,
    choose,
    rtl: computed(() => direction(lang.value) === 'rtl'),
    num,
    t: (key, values) => translate(lang.value, key, values),
    digits: (text) => text.replace(/[0-9]/g, (d) => num(d)),
    percent: (n) => (n ? num(n) + (lang.value === 'fa' ? '٪' : '%') : ''),
    languageName: (code, native) => names.languageName(code, native, lang.value),
    marketName: (code) => names.marketName(code, lang.value),
    sortedLanguages: (counts) => names.sortedLanguages(counts, lang.value),
  }
  return shared
}
