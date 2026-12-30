<script setup>
import { Play, Pause, Bookmark } from 'lucide-vue-next'
import { fa } from '../../shared/lists.mjs'
defineProps({
  episode: Object,
  show: Object,
  isPlaying: Boolean,
  starred: Boolean,
  from: Number,
  withCover: Boolean,
})
defineEmits(['play', 'save'])
const date = (t) =>
  new Date(1000 * t).toLocaleDateString('fa-IR', { month: 'long', year: 'numeric', day: 'numeric' })
</script>
<template>
  <article class="episode" :class="{ current: isPlaying }">
    <a v-if="withCover" :href="'#/show/' + show.id"><Artwork :show="show" /></a>
    <button class="episode-name" @click="$emit('play')">
      <strong dir="auto">{{ episode.title }}</strong>
      <small>
        <span v-if="withCover">{{ show.title }}</span>
        <span v-if="episode.date">{{ date(episode.date) }}</span>
        <span v-if="episode.seconds">{{ fa(Math.ceil(episode.seconds / 60)) }} دقیقه</span>
        <span v-if="from">ادامه از دقیقهٔ {{ fa(Math.floor(from / 60)) }}</span>
      </small>
    </button>
    <button
      class="icon"
      :aria-label="starred ? 'حذف نشان' : 'نشان کردن'"
      :aria-pressed="starred"
      @click="$emit('save')"
    >
      <Bookmark :fill="starred ? 'currentColor' : 'none'" />
    </button>
    <button class="episode-play" :aria-label="isPlaying ? 'مکث' : 'پخش'" @click="$emit('play')">
      <component :is="isPlaying ? Pause : Play" fill="currentColor" />
    </button>
  </article>
</template>
