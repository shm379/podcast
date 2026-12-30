export default defineNuxtConfig({
  ssr: false,
  compatibilityDate: '2025-09-01',
  devtools: { enabled: false },
  dir: { public: 'web-public' },
  app: {
    head: {
      title: 'موج‌کست | پادکست فارسی',
      htmlAttrs: { lang: 'fa', dir: 'rtl' },
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
      meta: [
        { name: 'theme-color', content: '#111115' },
        {
          name: 'description',
          content: 'جست‌وجو، پخش و دنبال کردن پادکست‌های فارسی با فهرست‌های موضوعی موج‌کست.',
        },
      ],
      link: [{ rel: 'icon', href: '/mark.svg', type: 'image/svg+xml' }],
      script: [{ src: 'https://telegram.org/js/telegram-web-app.js?62', defer: true }],
    },
  },
  css: ['@fontsource-variable/vazirmatn', '~/assets/main.css'],
  sourcemap: { client: false, server: false },
  nitro: { prerender: { routes: ['/'], crawlLinks: false } },
})
