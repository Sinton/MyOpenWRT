<script setup>
import { Button, Icon, Input, Switch, Tag } from '@myopenwrt/ui'
import { protocolName } from '@/domain/network/configuration.js'

defineProps({
  rows: { type: Array, required: true },
  issues: { type: Array, required: true },
  disabled: Boolean,
  placeholder: String
})
const emit = defineEmits(['edit', 'remove'])
</script>
<template>
  <div class="visual-list" role="region" aria-label="待导入转发规则列表">
    <div class="visual-header" aria-hidden="true">
      <span>启用</span><span>规则名称</span><span>协议</span><span>外部端口</span><span/>
      <span>目标设备 IP</span><span>内部端口</span><span/>
    </div>
    <div v-for="(row, index) in rows" :key="row.id" class="visual-row">
      <Switch :label="'启用 '+row.name" :checked="row.enabled" :disabled="disabled" @toggle="emit('edit',index,{enabled:$event})"/>
      <Input :model-value="row.name" control-size="middle" :aria-label="'第 '+(index+1)+' 条名称'"
        :aria-invalid="!!issues[index].name" :disabled="disabled" @update:model-value="emit('edit',index,{name:$event.trim()})"/>
      <Tag :tone="row.enabled ? 'info':'neutral'">{{protocolName(row.proto)}}</Tag>
      <div class="mapping">
        <span class="external" title="外部端口">{{row.external}}</span>
        <Icon name="ArrowRight" :size="15"/>
        <Input :model-value="row.address" control-size="middle" inputmode="decimal" :aria-invalid="!!issues[index].address"
          :aria-label="row.name+' 目标设备 IP'" :placeholder="placeholder" :disabled="disabled"
          @update:model-value="emit('edit',index,{address:$event.trim()})"/>
        <Input :model-value="row.internal" control-size="middle" inputmode="numeric" maxlength="5"
          :aria-label="row.name+' 内部端口'" :aria-invalid="!!issues[index].internal" :disabled="disabled"
          @update:model-value="emit('edit',index,{internal:$event.trim()})"/>
      </div>
      <Button variant="icon" control-size="middle" class="remove" icon="Trash2" :size="15"
        :label="'移除 '+row.name" :disabled="disabled" @click="emit('remove',index)"/>
      <small v-if="issues[index].name || issues[index].internal" class="row-error">
        {{issues[index].name || issues[index].internal}}
      </small>
    </div>
  </div>
</template>
<style scoped>
.mapping {display:contents}
.visual-list {border:1px solid var(--line);border-radius:var(--radius-md);font-size:var(--text-label);font-variant-numeric:tabular-nums}
.visual-row,.visual-header {display:grid;grid-template-columns:var(--switch-width) minmax(0,1fr) 94px 64px 16px minmax(146px,.9fr) 76px var(--control-middle);align-items:center;gap:var(--space-2);padding:var(--space-2) var(--space-3)}
.visual-header {position:sticky;top:-2px;z-index:1;background:var(--pale);color:var(--secondary);font-size:var(--text-caption);border-radius:var(--radius-md) var(--radius-md) 0 0}
.visual-row {border-top:1px solid var(--line)}
.visual-row :deep(.demo),.visual-row svg {justify-self:start}
.visual-row svg {color:var(--muted)}
.visual-row input {padding-inline:var(--space-2);scroll-margin-block:var(--space-7)}
.row-error {grid-column:1/-1;color:var(--danger)}
.remove:hover {color:var(--danger)}
@media(max-width:740px) {
  .visual-header {display:none}
  .visual-row {grid-template-columns:var(--switch-width) minmax(0,1fr) auto var(--control-middle);gap:var(--space-2) var(--space-1);padding:var(--space-2)}
  .visual-header+.visual-row {border-top:0}
  .remove {grid-column:4;grid-row:1}
  .mapping {display:grid;grid-column:1/-1;grid-template-columns:40px 16px minmax(0,1fr) 56px;align-items:center;gap:var(--space-1)}
  .visual-row input {font-size:var(--text-caption);padding-inline:var(--space-1)}
}
</style>
