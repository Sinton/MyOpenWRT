<script setup>
import { Icon } from './Icon.js'
defineProps({
  href:{type:String,required:true}, external:Boolean,
  variant:{type:String,default:'link',validator:value=>['link','primary','plain'].includes(value)},
  icon:{type:Boolean,default:true}
})
</script>
<template>
  <a :class="variant" :href="href" :target="external ? '_blank':undefined" :rel="external ? 'noopener noreferrer':undefined">
    <slot/><Icon v-if="external && icon" name="ExternalLink" :size="14"/>
  </a>
</template>
<style scoped>
a {text-decoration:none}
a:focus-visible {outline:2px solid var(--accent);outline-offset:var(--space-1)}
</style>
