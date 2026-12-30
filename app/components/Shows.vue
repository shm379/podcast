<script setup>
import { Play, Headphones } from 'lucide-vue-next'
import { genres } from '../../shared/lists.mjs'
defineProps({ items: Array })
defineEmits(['play'])
</script>
<template>
  <div class="shows">
    <article v-for="s in items" :key="s.id" class="show-card">
      <a :href="'#/show/' + s.id" :title="s.title"
        ><Artwork :show="s" />
        <strong dir="auto">{{ s.title }}</strong>
        <small>{{ genres[s.genre] }} <b v-if="s.explicit" class="explicit">۱۸+</b></small>
      </a>
      <button
        v-if="s.genre !== 'music'"
        class="quick"
        :aria-label="'پخش ' + s.title"
        @click="$emit('play', s.id)"
      >
        <Play fill="currentColor" />
      </button>
    </article>
  </div>
</template>
