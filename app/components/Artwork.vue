<script setup>
import { AudioLines } from 'lucide-vue-next'
const props = defineProps({ show: { type: Object, required: true } })
const missing = ref(false)
watch(
  () => props.show.cover,
  () => (missing.value = false),
)
</script>
<template>
  <span class="artwork" :style="{ '--h': show.id % 360 }">
    <img
      v-if="show.cover && !missing"
      :src="show.cover"
      alt=""
      referrerpolicy="no-referrer"
      loading="lazy"
      @error="missing = true"
    />
    <template v-else
      ><AudioLines /><span>{{ show.title.slice(0, 18) }}</span></template
    >
  </span>
</template>
