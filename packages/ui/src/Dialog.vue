<script setup>
import { computed, ref, watchPostEffect, useId } from 'vue'
import Button from './Button.vue'
import ActionBar from './ActionBar.vue'

const props = defineProps({
  title:String, busy:Boolean,
  open:{type:Boolean,default:undefined},
  maskClosable:{type:Boolean,default:true}
})
const emit = defineEmits(['dismiss','update:open'])
const titleId = useId()
const modal = ref(null)
const visible = computed(()=>props.open ?? Boolean(props.title))
watchPostEffect(() => {
  if (!modal.value) { return }
  if (visible.value && !modal.value.open) { modal.value.showModal() }
  if (!visible.value && modal.value.open) { modal.value.close() }
})
function dismiss() {
  if (props.busy) { return }
  emit('update:open',false)
  emit('dismiss')
}
</script>
<template>
  <dialog ref="modal" :aria-labelledby="titleId" :aria-busy="busy || undefined"
    @cancel.prevent="dismiss" @click.self="maskClosable && dismiss()">
    <div v-if="visible" class="modal-content">
      <div class="row modal-top">
        <h2 :id="titleId">{{title}}</h2>
        <Button variant="icon" icon="X" label="关闭" :disabled="busy" @click="dismiss"/>
      </div>
      <slot :close="dismiss"/>
      <ActionBar v-if="$slots.footer"><slot name="footer" :close="dismiss"/></ActionBar>
    </div>
  </dialog>
</template>
