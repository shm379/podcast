<script setup>
import { viewModes } from '../../shared/caption-view.mjs'
const { mode } = useCaptionView()
const { t } = useLanguage()
</script>
<template>
  <div class="view-picker" role="group" :aria-label="t('captionsFull')">
    <button
      v-for="[key, label] in viewModes"
      :key="key"
      type="button"
      :aria-pressed="mode === key"
      @click="mode = key"
    >
      {{ t(label) }}
    </button>
  </div>
</template>
<style>
.view-picker {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  border-radius: 14px;
  background: #8884;
}
.view-picker button {
  padding: 4px 12px;
  border-radius: 11px;
  font-size: 0.86rem;
  min-height: 32px;
}
.view-picker button[aria-pressed='true'] {
  background: #f8f7fb;
  color: #101014;
}
</style>
