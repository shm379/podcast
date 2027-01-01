<script setup>
import {
  MoonStar,
  Route,
  Fingerprint,
  Leaf,
  Landmark,
  Orbit,
  BriefcaseBusiness,
  BookOpen,
  Clapperboard,
  ToyBrick,
  Trophy,
  Cpu,
  Smile,
  MessagesSquare,
  Lightbulb,
  Headphones,
} from 'lucide-vue-next'
import { genreName, listTitle } from '../../shared/lists.mjs'
const icons = {
  MoonStar,
  Route,
  Fingerprint,
  Leaf,
  Landmark,
  Orbit,
  BriefcaseBusiness,
  BookOpen,
  Clapperboard,
  ToyBrick,
  Trophy,
  Cpu,
  Smile,
  MessagesSquare,
  Lightbulb,
  Headphones,
}
defineProps({ items: Array })
const { lang, t, num } = useLanguage()
</script>
<template>
  <div class="collections">
    <a v-for="l in items" :href="'#/list/' + l.slug" :key="l.slug" :class="['collection', l.color]">
      <component :is="icons[l.icon]" :stroke-width="1.45" />
      <strong>{{ l.genre ? genreName(l.genre, lang) : listTitle(l, lang) }}</strong>
      <small>{{ t('podcasts', { n: num(l.size ?? l.ids.length) }) }}</small>
    </a>
  </div>
</template>
