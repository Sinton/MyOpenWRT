<script setup>
import { computed, nextTick, ref } from 'vue'
import { Alert, Button, FilterChip, Icon, Input, Modal, Segmented, Tag } from '@myopenwrt/ui'
import { Operation, ruleIssues, validTargetIp } from '@/domain/network/configuration.js'
import { applyTargetAddress, unmatchedForwards, finalizeForwardsDraft, ImportMode, importModes,
  MAX_IMPORT_BYTES, mergeForwards, parseForwardsDraft, sampleForwards } from '@/domain/network/forwards.js'
import { subnet } from '@/domain/network/management.js'
import ForwardImportRows from './ForwardImportRows.vue'

const props = defineProps({
  settings: { type: Object, required: true },
  devices: { type: Array, default: () => [] },
  busy: Boolean,
  reviewing: Boolean
})
const emit = defineEmits(['dismiss', 'review'])
const Source = Object.freeze({ FILE: 'file', TEXT: 'text' })
const sources = [
  { label: '选择文件', value: Source.FILE },
  { label: '粘贴文本', value: Source.TEXT }
]
const DEVICE_LIMIT = 4
const source = ref(Source.FILE)
const fileInput = ref(null)
const editor = ref(null)
const mode = ref(ImportMode.MERGE)
const rows = ref([])
const batchIp = ref('')
const previousTargets = ref(null)
const keepExternalPort = ref(false)
const rawText = ref('')
const sourceLabel = ref('')
const error = ref('')
const reading = ref(false)
const dragging = ref(false)
const locked = computed(() => props.busy || reading.value)
const lan = computed(() => props.settings.snapshot.lan)
const existing = computed(() => props.settings.snapshot.forwards)
const lanPrefix = computed(() => subnet(lan.value))
const deviceChoices = computed(() => props.devices
  .filter(item => validTargetIp(item.ip, lan.value))
  .slice(0, DEVICE_LIMIT)
  .map(item => ({
    ip: item.ip,
    label: item.name ? item.name + ' (' + item.ip + ')' : item.ip
  }))
)
const defaultTarget = computed(() => deviceChoices.value[0]?.ip || (lanPrefix.value + '100'))
const hasDistinctInternal = computed(() => keepExternalPort.value || rows.value.some(row =>
  row.internal !== row.external || row.originalInternal !== row.external))
const issues = computed(() => rows.value.map(row => ruleIssues(row, lan.value)))
const invalidIpCount = computed(() => issues.value.filter(issue => issue.address).length)
const invalidCount = computed(() => issues.value.filter(issue => Object.keys(issue).length).length)
const replacing = computed(() => mode.value === ImportMode.REPLACE)
const unmatched = computed(() => unmatchedForwards(existing.value, rows.value, mode.value).length)
const impact = computed(() => {
  if (replacing.value) {
    return '将删除 ' + unmatched.value + ' 条未匹配的现有规则'
  }
  return '外部端口相同且协议重叠时替换，保留其余 ' + unmatched.value + ' 条'
})

function hydrateRows(drafts, label) {
  rows.value = drafts.map((item, id) => ({ ...item, id }))
  sourceLabel.value = label
  error.value = ''
  keepExternalPort.value = false
  previousTargets.value = null
  batchIp.value = ''
  if (invalidIpCount.value && deviceChoices.value.length === 1) {
    batchIp.value = deviceChoices.value[0].ip
  }
  nextTick(() => editor.value?.scrollTo(0, 0))
}

function loadSample() {
  hydrateRows(sampleForwards(lan.value, defaultTarget.value), '示例规则')
}

function resetAll() {
  hydrateRows([], '')
  rawText.value = ''
  mode.value = ImportMode.MERGE
}

function selectFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  readFile(file)
}

function dropFile(event) {
  dragging.value = false
  if (locked.value) { return }
  const files = event.dataTransfer.files
  if (files.length !== 1) {
    error.value = '请一次拖入一个配置文件。'
    return
  }
  readFile(files[0])
}

async function readFile(file) {
  if (!file || locked.value) { return }
  reading.value = true
  error.value = ''
  try {
    if (file.size > MAX_IMPORT_BYTES) {
      throw new Error('配置文件不能超过 80 KiB。')
    }
    hydrateRows(parseForwardsDraft(await file.text()), file.name)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '无法解析配置文件。'
  } finally {
    reading.value = false
  }
}

function parsePasted() {
  if (locked.value) { return }
  try {
    hydrateRows(parseForwardsDraft(rawText.value), '粘贴文本')
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '无法解析粘贴内容。'
  }
}

function applyBatchIp(ip) {
  error.value = ''
  if (!validTargetIp(ip, lan.value)) {
    error.value = '请输入 ' + lanPrefix.value + '1～254 中的设备地址，不能使用本机地址 ' + lan.value + '。'
    return
  }
  batchIp.value = ip
  if (rows.value.every(row => row.address === ip)) { return }
  previousTargets.value = new Map(rows.value.map(row => [row.id, row.address]))
  rows.value = applyTargetAddress(rows.value, ip, keepExternalPort.value)
}

function undoTargets() {
  rows.value = rows.value.map(row => ({ ...row, address: previousTargets.value.get(row.id) }))
  previousTargets.value = null
  error.value = ''
}

function toggleKeepExternal(checked) {
  keepExternalPort.value = checked
  rows.value = rows.value.map(row => ({
    ...row,
    previousInternal: checked ? row.internal : undefined,
    internal: checked ? row.external : row.previousInternal
  }))
  error.value = ''
}

function editRow(index, patch) {
  if (Object.hasOwn(patch, 'address')) { previousTargets.value = null }
  if (Object.hasOwn(patch, 'internal') && patch.internal !== rows.value[index].external) {
    keepExternalPort.value = false
  }
  Object.assign(rows.value[index], patch)
  error.value = ''
}

function removeRow(index) {
  rows.value.splice(index, 1)
  error.value = ''
  if (!rows.value.length) { resetAll() }
}

function locateIssue() {
  const input = editor.value?.querySelector('input[aria-invalid="true"]')
  input?.focus({ preventScroll: true })
  input?.scrollIntoView({ block: 'center' })
}

function submit() {
  if (locked.value || !rows.value.length) { return }
  error.value = ''
  try {
    const incoming = finalizeForwardsDraft(rows.value, lan.value)
    const forwards = mergeForwards(existing.value, incoming, mode.value, props.settings.limit)
    emit('review', props.settings, { kind: Operation.FORWARDS, forwards })
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '无法校验转发规则。'
    locateIssue()
  }
}
</script>
<template>
  <Modal title="导入端口转发配置" class="forward-import-modal" :class="{editing:rows.length}"
    :open="!reviewing" :mask-closable="!rows.length && !rawText" :busy="locked" @dismiss="emit('dismiss')">
    <input ref="fileInput" hidden type="file" accept=".json,.txt,.csv,application/json,text/plain,text/csv"
      aria-label="转发规则配置文件" @change="selectFile">
    <div ref="editor" class="import-body" @input="error=''">
      <template v-if="!rows.length">
        <Segmented v-model="source" inline label="规则来源" :options="sources" :disabled="locked"
          @update:model-value="error=''"/>
        <Button v-if="source===Source.FILE" variant="plain" class="upload-box" :class="{dragging}"
          label="选择配置文件" :disabled="locked" @click="fileInput.click()"
          @dragover.prevent="dragging=true" @dragleave="dragging=false" @drop.prevent="dropFile">
          <Icon name="FileUp" :size="30"/>
          <strong>{{reading ? '正在读取…' : '点击选择或拖入配置文件'}}</strong>
          <small>JSON、TXT、CSV · 最大 80 KiB</small>
        </Button>
        <div v-else class="paste-box">
          <small>可直接粘贴小米路由器的端口转发表，或每行填写一条规则</small>
          <Input v-model="rawText" multiline rows="6" aria-label="规则文本" :disabled="locked"
            :placeholder="'名称 协议 外部端口 目标 IP 内部端口\nNAS TCP 8443 '+defaultTarget+' 443'"/>
        </div>
      </template>

      <template v-else>
        <div class="summary">
          <Icon name="FileText" :size="16"/>
          <span :title="sourceLabel">{{sourceLabel}}</span>
          <Tag tone="info">{{rows.length}} 条规则</Tag>
          <Button variant="link" :disabled="locked" @click="fileInput.click()">重新选择文件</Button>
          <Button variant="link" :disabled="locked" @click="resetAll">清空</Button>
        </div>
        <div class="mode-row">
          <Segmented v-model="mode" inline control-size="small" label="导入方式" :options="importModes"
            :disabled="locked" @update:model-value="error=''"/>
          <small v-if="existing.length" role="status" :class="{warning:replacing && unmatched}">{{impact}}</small>
        </div>
        <div class="batch-panel">
          <form class="batch-controls" @submit.prevent="applyBatchIp(batchIp)">
            <strong>批量修改目标 IP</strong>
            <Input v-model.trim="batchIp" control-size="middle" aria-label="批量目标设备 IP" inputmode="decimal"
              :placeholder="defaultTarget" :disabled="locked"/>
            <Button type="submit" control-size="middle" :disabled="locked || !batchIp">替换全部 IP</Button>
            <Button v-if="previousTargets" variant="link" :disabled="locked" @click="undoTargets">撤销替换</Button>
            <FilterChip v-if="hasDistinctInternal" :model-value="keepExternalPort" :disabled="locked"
              aria-label="保持内外同端口（转发至下级路由器）" @update:model-value="toggleKeepExternal">
              <Icon v-if="keepExternalPort" name="Check" :size="14"/>内外端口相同
            </FilterChip>
          </form>
          <div v-if="deviceChoices.length" class="devices">
            <small>一键替换为</small>
            <Button v-for="dev in deviceChoices" :key="dev.ip" :label="dev.label" variant="link" :disabled="locked"
              @click="applyBatchIp(dev.ip)">{{dev.label}}</Button>
          </div>
        </div>
        <Button v-if="invalidCount" variant="plain" class="issue" :disabled="locked" @click="locateIssue">
          <Icon name="CircleAlert" :size="15"/>
          <span v-if="invalidIpCount">{{invalidIpCount}} 条目标 IP 待替换</span>
          <span v-else>{{invalidCount}} 条规则待修正</span>
          <span v-if="invalidIpCount" class="network-hint">当前网段 {{lanPrefix}}0/24</span>
          <span class="locate">定位</span>
        </Button>
        <ForwardImportRows :rows="rows" :issues="issues" :disabled="locked"
          :placeholder="defaultTarget" @edit="editRow" @remove="removeRow"/>
      </template>
    </div>
    <Alert v-if="error" class="import-error" type="error">{{error}}</Alert>
    <template #footer>
      <Button v-if="!rows.length" class="sample" variant="link" :disabled="locked" @click="loadSample">载入示例</Button>
      <Button :disabled="locked" @click="emit('dismiss')">取消</Button>
      <Button v-if="rows.length" variant="primary" :disabled="locked" @click="submit">预览并校验 ({{rows.length}})</Button>
      <Button v-else-if="source===Source.TEXT" variant="primary" :disabled="locked || !rawText.trim()" @click="parsePasted">解析规则</Button>
    </template>
  </Modal>
</template>
<style scoped>
.forward-import-modal {--dialog-width:540px;max-height:92dvh;overflow:hidden}
.forward-import-modal.editing {--dialog-width:840px}
.forward-import-modal :deep(.modal-content) {display:flex;flex-direction:column;max-height:calc(92dvh - 2px)}
.forward-import-modal :deep(.actions) {margin-top:var(--space-4)}
.import-body,.paste-box,.batch-panel {display:grid;gap:var(--space-3);grid-template-columns:minmax(0,1fr)}
.import-body {overflow:auto;overscroll-behavior:contain;min-height:0;grid-auto-rows:max-content;padding:2px}
.upload-box {display:grid;justify-items:center;gap:var(--space-2);padding:var(--space-7) var(--space-3);border:1px dashed var(--line);border-radius:var(--radius-md);background:var(--pale);color:var(--accent)}
.upload-box:hover,.upload-box.dragging {background:var(--wash);border-color:var(--accent)}
.upload-box>* {pointer-events:none}
.upload-box strong {color:var(--ink);font-size:var(--text-body)}
.paste-box textarea {line-height:1.7;font-size:var(--text-label)}
.sample {margin-right:auto}
.summary,.mode-row,.batch-controls,.devices,.issue {display:flex;align-items:center;gap:var(--space-2);flex-wrap:wrap;font-size:var(--text-label)}
.summary {color:var(--secondary);flex-wrap:nowrap}
.summary span:first-of-type {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.summary :deep(.demo) {margin-right:auto}
.summary button,.summary svg {flex:none}
.mode-row,.devices {column-gap:var(--space-4)}
.mode-row .segments {min-width:208px}
.warning,.issue {color:var(--warning)}
.batch-panel {padding:var(--space-3);border-radius:var(--radius-control);background:var(--pale);border:1px solid var(--line)}
.batch-controls strong {font-weight:var(--weight-medium);margin-right:var(--space-2)}
.batch-controls input {width:158px}
.batch-controls button[aria-pressed] {margin-left:auto}
.devices button {overflow-wrap:anywhere;max-width:100%;text-align:left}
.issue {width:100%;text-align:left;background:var(--warning-soft);border-radius:var(--radius-control);padding:var(--space-2) var(--space-3)}
.network-hint {font-size:var(--text-caption)}
.locate {margin-left:auto;font-weight:var(--weight-bold)}
.import-error {margin-top:var(--space-2);overflow:auto;max-height:18dvh;overflow-wrap:anywhere}
@media(max-width:700px) {
  .forward-import-modal {--pad:var(--space-3)}
  .import-body {gap:var(--space-2)}
  .summary,.batch-controls {font-size:var(--text-caption)}
  .summary svg {display:none}
  .network-hint {order:1;flex-basis:100%}
  .mode-row .segments {width:100%}
  .batch-controls {display:grid;grid-template-columns:minmax(0,1fr) auto}
  .batch-controls strong {grid-column:1;grid-row:1;margin:0}
  .batch-controls button[aria-pressed] {grid-column:2;grid-row:1}
  .batch-controls input {width:100%;padding-inline:var(--space-1)}
  .batch-controls button[type=submit] {padding-inline:var(--space-2)}
  .batch-controls button.link {grid-column:1/-1;justify-self:start}
  .devices {gap:var(--space-2)}
  .devices small {display:none}
  .devices button::before {content:"替换为 ";color:var(--secondary)}
}
</style>
