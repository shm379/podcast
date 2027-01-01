<script setup>
import { Play, Pause, Bookmark } from 'lucide-vue-next'
import { numberLocale } from '../../shared/interface.mjs'
defineProps({
  episode: Object,
  show: Object,
  isPlaying: Boolean,
  starred: Boolean,
  from: Number,
  withCover: Boolean,
})
defineEmits(['play', 'save'])
const { lang, t, num } = useLanguage()
const date = (seconds) =>
  new Date(1000 * seconds).toLocaleDateString(numberLocale(lang.value), { month: 'long', year: 'numeric', day: 'numeric' })
</script>
<template>
  <article class="episode" :class="{ current: isPlaying }">
    <a v-if="withCover" :href="'#/show/' + show.id"><Artwork :show="show" /></a>
    <button class="episode-name" @click="$emit('play')">
      <strong dir="auto">{{ episode.title }}</strong>
      <small>
        <span v-if="withCover">{{ show.title }}</span>
        <span v-if="episode.date">{{ date(episode.date) }}</span>
        <span v-if="episode.seconds">{{ t('minutes', { n: num(Math.ceil(episode.seconds / 60)) }) }}</span>
        <span v-if="from >= 60">{{ t('resumeFrom', { n: num(Math.floor(from / 60)) }) }}</span>
      </small>
    </button>
    <button
      class="icon"
      :aria-label="starred ? t('unbookmark') : t('bookmark')"
      :aria-pressed="starred"
      @click="$emit('save')"
    >
      <Bookmark :fill="starred ? 'currentColor' : 'none'" />
    </button>
    <button class="episode-play" :aria-label="isPlaying ? t('pause') : t('play')" @click="$emit('play')">
      <component :is="isPlaying ? Pause : Play" fill="currentColor" />
    </button>
  </article>
</template>
