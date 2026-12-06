import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
export default defineNuxtPlugin(app => {
  app.vueApp.use(createVuetify({components,directives,theme:{defaultTheme:'nabu',themes:{nabu:{dark:true,colors:{background:'#101522',surface:'#1B2335',primary:'#B6F36A',secondary:'#A4ADE0',error:'#FFA2A2'}}}},defaults:{VCard:{rounded:'xl',elevation:0},VBtn:{rounded:'lg'}}}))
})
