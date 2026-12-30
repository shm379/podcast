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
import { fa } from '../../shared/lists.mjs'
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
</script>
<template>
  <div class="collections">
    <a v-for="l in items" :href="'#/list/' + l.slug" :key="l.slug" :class="['collection', l.color]">
      <component :is="icons[l.icon]" :stroke-width="1.45" />
      <strong>{{ l.title }}</strong>
      <small>{{ fa(l.ids.length) }} پادکست</small>
    </a>
  </div>
</template>
