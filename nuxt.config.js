export default defineNuxtConfig({
  ssr: false,
  compatibilityDate: '2025-09-01',
  devtools: { enabled: false },
  dir: { public: 'web-public' },
  app: {
    head: {
      title: 'NabuCast | پادکست‌های ایران و جهان',
      htmlAttrs: { lang: 'fa', dir: 'rtl' },
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
      meta: [
        { property: 'og:site_name', content: 'NabuCast' },
        { property: 'og:title', content: 'NabuCast | پادکست‌های ایران و جهان' },
        { property: 'og:url', content: 'https://cast.nabuxai.com/' },
        { name: 'theme-color', content: '#111115' },
        {
          name: 'description',
          content:
            'جست‌وجو، پخش و دنبال کردن پادکست‌های فارسی و بین‌المللی با متن هم‌زمان و زیرنویس ترجمه‌شده.',
        },
      ],
      link: [
        { rel: 'canonical', href: 'https://cast.nabuxai.com/' },
        { rel: 'icon', href: '/mark.svg', type: 'image/svg+xml' },
      ],
      script: [{ src: 'https://telegram.org/js/telegram-web-app.js?62', defer: true }],
    },
  },
  css: ['@fontsource-variable/vazirmatn', '~/assets/main.css'],
  sourcemap: { client: false, server: false },
  // The voice engine finds its .wasm next to its own file, which pre-bundling for development would move.
  vite: { optimizeDeps: { exclude: ['phonon-tts'] } },
  nitro: { prerender: { routes: ['/'], crawlLinks: false } },
})
