import { fileURLToPath } from 'node:url'

export default defineNuxtConfig({
  srcDir: 'resources/nuxt/',
  dir: { public: fileURLToPath(new URL('./resources/nuxt/static/', import.meta.url)) },
  ssr: false,
  devtools: { enabled: false },
  app: { baseURL: '/app/', head: { title: 'NabuPodcast Studio', meta: [{name:'description',content:'Create, render and publish your podcasts.'}] } },
  css: ['vuetify/styles','@mdi/font/css/materialdesignicons.css'],
  build: { transpile: ['vuetify'] },
  vite: { ssr: { noExternal: ['vuetify'] } },
  nitro: { devProxy: { '/api': {target:'http://127.0.0.1:8000/api',changeOrigin:true}, '/feed': {target:'http://127.0.0.1:8000/feed',changeOrigin:true} } }
})
