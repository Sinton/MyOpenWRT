<script setup>
defineProps({
  variant: {
    type: String,
    default: 'lines',
    validator: value => ['block', 'lines', 'card', 'form', 'table', 'panel'].includes(value)
  },
  rows: { type: Number, default: 3 },
  animated: { type: Boolean, default: true },
  headless: { type: Boolean, default: false },
  label: { type: String, default: '正在加载' }
})
const lineWidths = ['92%', '76%', '84%', '62%', '88%']
const widthAt = index => lineWidths[index % lineWidths.length]
</script>
<template>
  <div class="skeleton" :class="[variant, { animated }]" role="status" aria-live="polite" aria-busy="true"
    :aria-label="$slots.default ? undefined : label">
    <span v-if="$slots.default" class="sr-only"><slot/></span>
    <span v-if="variant==='block'" class="bone block-bone" aria-hidden="true"/>
    <div v-else-if="variant==='panel'" class="panel-wrap" aria-hidden="true">
      <div v-if="!headless" class="row head-row">
        <span class="bone title-bone"/>
        <span class="bone pill-bone"/>
      </div>
      <div class="stage-box">
        <span class="bone node-bone"/>
        <span class="link-bone"/>
        <span class="bone node-bone main"/>
        <span class="link-bone"/>
        <span class="bone node-bone"/>
      </div>
      <div v-if="rows>0" class="metric-grid">
        <span v-for="n in Math.min(rows, 4)" :key="n" class="bone metric-bone"/>
      </div>
    </div>
    <div v-else-if="variant==='card'" class="card-wrap" aria-hidden="true">
      <div v-if="!headless" class="row head-row">
        <span class="bone title-bone"/>
        <span class="bone pill-bone"/>
      </div>
      <div v-for="n in rows" :key="n" class="row kv-row">
        <span class="bone key-bone" :style="{ width: n % 2 ? '32%' : '26%' }"/>
        <span class="bone val-bone" :style="{ width: widthAt(n) }"/>
      </div>
    </div>
    <div v-else-if="variant==='form'" class="form-wrap" aria-hidden="true">
      <div v-for="n in rows" :key="n" class="field-group">
        <span class="bone label-bone" :style="{ width: n % 2 ? '28%' : '36%' }"/>
        <span class="bone input-bone"/>
      </div>
      <span class="bone action-bone"/>
    </div>
    <div v-else-if="variant==='table'" class="table-wrap" aria-hidden="true">
      <div v-for="n in rows" :key="n" class="table-row">
        <span class="bone cell-time"/>
        <span class="bone cell-tag"/>
        <span class="bone cell-proc"/>
        <span class="bone cell-main" :style="{ width: widthAt(n - 1) }"/>
      </div>
    </div>
    <div v-else class="lines-wrap" aria-hidden="true">
      <span v-for="n in rows" :key="n" class="bone line-bone" :style="{ width: widthAt(n - 1) }"/>
    </div>
  </div>
</template>
<style scoped>
.skeleton {position:relative;display:block;width:100%;min-width:0}
.sr-only {position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.bone {display:block;border-radius:var(--radius-sm);background:var(--soft)}
.animated .bone {
  background:linear-gradient(90deg,var(--soft) 20%,var(--shine) 50%,var(--soft) 80%);
  background-size:220% 100%;
  animation:shimmer 1.6s ease-in-out infinite;
}
.block-bone {width:var(--skeleton-width,100%);height:var(--skeleton-height,var(--control-middle));border-radius:var(--radius-control)}
.lines-wrap,.card-wrap,.form-wrap,.panel-wrap {display:grid;gap:var(--space-3)}
.line-bone {height:13px}
.head-row {gap:var(--space-3);padding-bottom:var(--space-1)}
.title-bone {width:36%;max-width:160px;height:18px}
.pill-bone {width:68px;height:20px;border-radius:var(--radius-control)}
.kv-row {padding-block:var(--space-2);border-top:1px solid var(--line);gap:var(--space-4)}
.key-bone {height:13px;flex:none}
.val-bone {height:13px;max-width:48%;margin-left:auto}
.field-group {display:grid;gap:var(--space-2)}
.label-bone {height:12px}
.input-bone {width:100%;height:var(--control-middle);border-radius:var(--radius-control)}
.action-bone {width:100%;max-width:132px;height:var(--control-middle);border-radius:var(--radius-control);margin-top:var(--space-1)}
.table-wrap {border:1px solid var(--line);border-radius:var(--radius-control);overflow:hidden;background:var(--surface)}
.table-row {display:grid;grid-template-columns:84px 44px 76px minmax(0,1fr);align-items:center;gap:var(--space-2);padding:10px var(--space-3)}
.table-row+.table-row {border-top:1px solid var(--line)}
.cell-time,.cell-proc,.cell-main {height:12px}
.cell-tag {height:18px;border-radius:var(--radius-sm)}
.stage-box {display:grid;grid-template-columns:1fr minmax(24px,0.7fr) 1.15fr minmax(24px,0.7fr) 1fr;align-items:center;gap:var(--space-2);padding:var(--space-4) var(--space-3);border-radius:var(--radius-md);background:var(--pale);border:1px solid var(--line)}
.node-bone {height:68px;border-radius:var(--radius-md)}
.node-bone.main {height:80px}
.link-bone {display:block;height:2px;background:var(--line);border-radius:2px}
.metric-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:var(--space-3)}
.metric-bone {height:44px;border-radius:var(--radius-control)}
@keyframes shimmer {
  0% {background-position:100% 50%}
  100% {background-position:-100% 50%}
}
:global(.still .skeleton .bone) {animation:none;background:var(--soft)}
@media(max-width:560px) {
  .table-row {grid-template-columns:68px 40px minmax(0,1fr)}
  .cell-proc {display:none}
}
@media(prefers-reduced-motion:reduce) {
  .animated .bone {animation:none;background:var(--soft)}
}
</style>
