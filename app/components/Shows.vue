<script setup>
import { Play } from 'lucide-vue-next'
import { genreName } from '../../shared/lists.mjs'
defineProps({ items: Array })
defineEmits(['play'])
const { lang, t, num, languageName } = useLanguage()
</script>
<template>
  <div class="shows">
    <article v-for="s in items" :key="s.id" class="show-card">
      <a :href="'#/show/' + s.id" :title="s.title"
        ><Artwork :show="s" /><span v-if="s.rank" class="rank">#{{ num(s.rank) }}</span>
        <strong dir="auto">{{ s.title }}</strong>
        <small
          >{{ s.language && s.language !== lang ? languageName(s.language) + ' · ' : ''
          }}{{ genreName(s.genre, lang) }} <b v-if="s.explicit" class="explicit">{{ t('adult') }}</b></small
        >
      </a>
      <button
        v-if="s.genre !== 'music'"
        class="quick"
        :aria-label="t('playShow', { title: s.title })"
        @click="$emit('play', s.id)"
      >
        <Play fill="currentColor" />
      </button>
    </article>
  </div>
</template>
