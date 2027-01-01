<script setup>
import { Play, Pause, Bookmark, Check, ChevronDown, ScanSearch, Sparkles } from 'lucide-vue-next'
import { numberLocale } from '../../shared/interface.mjs'
const props = defineProps({
  episode: Object,
  show: Object,
  isPlaying: Boolean,
  starred: Boolean,
  from: Number,
  withCover: Boolean,
})
defineEmits(['play', 'save'])
const { lang, t, num } = useLanguage()
const { known, ready, prepare, find, inScope, toggleScope } = useInsights()
const open = ref(false)
const date = (seconds) =>
  new Date(1000 * seconds).toLocaleDateString(numberLocale(lang.value), { month: 'long', year: 'numeric', day: 'numeric' })
watch([known, lang, () => props.show?.id], () => prepare(props.show?.id), { immediate: true })
const insight = computed(() => find(props.show, props.episode))
const line = computed(() => insight.value?.summary.lead || props.episode.notes)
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
    <div v-if="line" class="about">
      <button class="about-line" :aria-expanded="open" @click="open = !open">
        <Sparkles v-if="insight" :aria-label="t('summary')" />
        <span v-if="!open" dir="auto">{{ line }}</span>
        <span v-else>{{ insight ? t('summary') : t('notes') }}</span>
        <ChevronDown :class="{ up: open }" />
      </button>
      <div v-if="open" class="about-text">
        <template v-if="insight">
          <p dir="auto">{{ insight.summary.lead }}</p>
          <ul v-if="insight.summary.points?.length">
            <li v-for="point in insight.summary.points" :key="point" dir="auto">{{ point }}</li>
          </ul>
          <p v-if="insight.summary.topics?.length" class="about-topics">
            <bdi v-for="topic in insight.summary.topics" :key="topic">{{ topic }}</bdi>
          </p>
          <small>{{ t('summaryNote') }}</small>
          <button
            v-if="ready"
            :aria-pressed="inScope(insight.id)"
            @click="toggleScope({ id: insight.id, kind: 'episode', name: episode.title })"
          >
            <Check v-if="inScope(insight.id)" /><ScanSearch v-else />{{
              inScope(insight.id) ? t('inScope') : t('inEpisode')
            }}
          </button>
          <h4 v-if="episode.notes">{{ t('notes') }}</h4>
        </template>
        <p v-if="episode.notes" class="about-notes" dir="auto">{{ episode.notes }}</p>
      </div>
    </div>
  </article>
</template>
