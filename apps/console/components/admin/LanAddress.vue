<script setup>
import { computed, ref } from 'vue'
import { Button, Disclosure, FormItem, Input } from '@myopenwrt/ui'
import { Operation, lanError } from '@/domain/network/configuration.js'
import { device } from '@/domain/dashboard.js'

const props = defineProps({settings:{type:Object,required:true},busy:Boolean})
const emit = defineEmits(['review'])
const snapshot = props.settings.snapshot
const address = ref(snapshot.lan)
const error = computed(()=>lanError(address.value,snapshot))
function preview() {
  if (props.busy || error.value || address.value===snapshot.lan) { return }
  emit('review',props.settings,{kind:Operation.LAN,address:address.value})
}
</script>
<template>
  <Disclosure label="修改管理地址" :summary="snapshot.lan+'/24'" :disabled="busy">
    <form @submit.prevent="preview">
      <FormItem label="新 LAN 地址" :error="error" v-slot="{control}">
        <Input v-bind="control" v-model.trim="address" :disabled="busy" inputmode="decimal" autocomplete="off">
          <template #suffix>/24</template>
        </Input>
      </FormItem>
      <div class="row controls">
        <Button v-if="snapshot.lan!==device.lan" variant="link" :disabled="busy" @click="address=device.lan">使用 {{device.lan}}</Button>
        <Button variant="primary" :disabled="busy || !!error || address===snapshot.lan" type="submit">预览切换</Button>
      </div>
    </form>
  </Disclosure>
</template>
<style scoped>
form {padding-block:var(--space-2) var(--space-4)}
.controls {margin-top:var(--space-3);gap:var(--space-2);flex-wrap:wrap}
.controls > :last-child {margin-left:auto}
</style>
