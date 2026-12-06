import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
const source=resolve('.output/public'), destination=resolve('public/app')
if (!existsSync(resolve(source,'index.html'))) throw new Error('Nuxt output missing')
rmSync(destination,{recursive:true,force:true})
mkdirSync(destination,{recursive:true})
cpSync(source,destination,{recursive:true})
console.log('Studio copied to public/app')
