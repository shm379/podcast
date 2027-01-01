// Interface languages of the site and the bot. English is the default everywhere.
export const interfaceLanguages = {
  en: 'English',
  fa: 'فارسی',
  ar: 'العربية',
  tr: 'Türkçe',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  ru: 'Русский',
}
export const defaultLanguage = 'en'
export const isInterface = (code) => typeof code === 'string' && Object.hasOwn(interfaceLanguages, code)
export const numberLocale = (lang) => (lang === 'fa' ? 'fa-IR' : lang)
export const direction = (lang) => (['fa', 'ar'].includes(lang) ? 'rtl' : 'ltr')
