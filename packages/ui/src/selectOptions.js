import { Fragment, Text } from 'vue'
import { controlSizeProp } from './controlSize.js'
import SelectOption from './SelectOption.vue'
import SelectOptGroup from './SelectOptGroup.vue'

export const selectProps = {
  label:{type:String,required:true}, options:Array, controlSize:controlSizeProp,
  disabled:Boolean, block:Boolean, searchable:Boolean, loading:Boolean,
  placeholder:{type:String,default:'请选择'}
}

function textOf(nodes) {
  return nodes.map(node => {
    if (node.type === Text) { return node.children }
    if (Array.isArray(node.children)) { return textOf(node.children) }
    return ''
  }).join('').trim()
}

// 仅解析声明式选项，保留 v-for 片段、数字值和自定义内容。
export function readSelectOptions(nodes = []) {
  return nodes.flatMap(node => {
    if (node.type === Fragment) { return readSelectOptions(node.children) }
    if (node.type !== SelectOption && node.type !== SelectOptGroup) { return [] }
    const { value, label, disabled } = node.props ?? {}
    const children = node.children?.default?.() ?? []
    const locked = disabled === '' || Boolean(disabled)
    if (node.type === SelectOptGroup) {
      return [{ label, disabled:locked, options:readSelectOptions(children) }]
    }
    const name = label ?? (textOf(children) || String(value))
    return [{ value, label:name, disabled:locked, content:children.length ? () => children : undefined }]
  })
}

export function filterOptions(options, search) {
  const query = search.trim().toLowerCase()
  const matches = item => String(item.label).toLowerCase().includes(query)
  return options.flatMap(item => {
    if (!Array.isArray(item.options)) { return matches(item) ? [item] : [] }
    const children = item.options.filter(matches)
    return children.length ? [{ ...item, options:children }] : []
  })
}
