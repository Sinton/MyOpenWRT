import { computed, onScopeDispose, reactive } from 'vue'

export const JobState = Object.freeze({ WAITING:'排队中', TESTING:'测速中', UPDATING:'正在更新…' })

// The CGI serializes subscription writes and owns a single probe process.
export function createProxyQueue() {
  const nodes = reactive(new Map())
  const profiles = reactive(new Map())
  const pending = computed(()=>nodes.size>0 || profiles.size>0)
  let tail = Promise.resolve()
  let disposed = false
  onScopeDispose(()=>{
    disposed = true
    nodes.clear()
    profiles.clear()
  })
  function enqueue(rows,keys,run) {
    for (const id of keys) { rows.set(id,JobState.WAITING) }
    const remaining = new Set(keys)
    function finish(id) {
      if (remaining.delete(id)) { rows.delete(id) }
    }
    const current = tail.then(async()=>{
      if (disposed) { return }
      try { await run(finish) }
      finally {
        for (const id of remaining) { rows.delete(id) }
      }
    })
    tail = current.catch(error=>{ reportError(error) })
    return current
  }
  return {nodes,profiles,pending,enqueue}
}
