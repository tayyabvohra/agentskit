import { useRef, useState } from 'react'
import { fetchPreview, fetchQuality, fetchTableDetails } from './api.jsx'

// "Check all tables" ek baar mein itni tables check karta hai
export const CHECK_LIMIT = 20

const IDLE = { status: 'idle', data: null, message: '' }
const LOADING = { status: 'loading', data: null, message: '' }
const NO_BATCH = { project: '', queue: [], total: 0, done: 0, running: false, stopped: false }

export const keyOf = (t) => t.catalog + '.' + t.schema + '.' + t.table

const put = (setter, key, value) => setter((m) => ({ ...m, [key]: value }))

const without = (map, prefix) => {
  const next = {}
  Object.keys(map).forEach((k) => {
    if (!k.startsWith(prefix)) next[k] = map[k]
  })
  return next
}

// Har table ki quality, details aur preview. Natija table ke naam se yaad rehta hai,
// is liye ek table se doosri par jaane par bhi wapas aane par wahi natija milta hai.
export default function useTableData(conn) {
  const [selected, setSelected] = useState(null)
  const [tab, setTab] = useState('quality')
  const [quality, setQuality] = useState({})
  const [details, setDetails] = useState({})
  const [preview, setPreview] = useState({})
  const [scanning, setScanning] = useState({})
  const [scanError, setScanError] = useState({})
  const [batch, setBatch] = useState(NO_BATCH)

  // epoch badalte hi purane (adhoore) kaam ka natija ignore ho jata hai
  const epoch = useRef(0)
  const tokens = useRef({})
  const batchRun = useRef(0)

  // ---------------- Quality ----------------

  // Ek quality call. Agar beech mein naya call ya reset aa jaye to null wapas deta hai.
  const runQuality = async (t, mode) => {
    const key = keyOf(t)
    const mine = epoch.current
    const token = (tokens.current[key] || 0) + 1
    tokens.current[key] = token
    const data = await fetchQuality(conn, t.catalog, t.schema, t.table, mode)
    if (mine !== epoch.current || tokens.current[key] !== token) return null
    return data
  }

  const checkQuality = async (t) => {
    const key = keyOf(t)
    put(setQuality, key, LOADING)
    put(setScanError, key, '')
    const data = await runQuality(t, 'auto')
    if (!data) return
    put(
      setQuality,
      key,
      data.ok
        ? { status: 'ready', data, message: '' }
        : { status: 'error', data: null, message: data.message || 'Could not check data quality.' }
    )
  }

  const skipQuality = (t) => put(setQuality, keyOf(t), { status: 'skipped', data: null, message: '' })

  const fullScan = async (t) => {
    const key = keyOf(t)
    put(setScanning, key, true)
    put(setScanError, key, '')
    const data = await runQuality(t, 'full')
    put(setScanning, key, false)
    if (!data) return
    if (data.ok) {
      put(setQuality, key, { status: 'ready', data, message: '' })
    } else {
      put(setScanError, key, data.message || 'Full scan failed.')
    }
  }

  // Project ki tables ek ek karke, aur har table ka natija usi waqt aata hai
  const checkAll = async (project, names) => {
    const list = names.slice(0, CHECK_LIMIT)
    if (list.length === 0) return

    const mine = epoch.current
    const run = batchRun.current + 1
    batchRun.current = run
    const alive = () => mine === epoch.current && batchRun.current === run

    setBatch({ project: project.name, queue: list, total: list.length, done: 0, running: true, stopped: false })

    for (let i = 0; i < list.length; i += 1) {
      if (!alive()) return
      await checkQuality({ catalog: project.catalog, schema: project.schema, table: list[i] })
      if (!alive()) return
      setBatch((b) => ({ ...b, done: i + 1 }))
    }
    setBatch((b) => ({ ...b, running: false }))
  }

  // Stop: jo table chal rahi hai wo khatam hone dete hain, aage ki nahi chalti
  const stopAll = () => {
    batchRun.current += 1
    setBatch((b) => ({ ...b, running: false, stopped: true }))
  }

  // ---------------- Details aur Preview ----------------

  const loadDetails = async (t, force = false) => {
    const key = keyOf(t)
    const cur = details[key]
    if (!force && cur && (cur.status === 'ready' || cur.status === 'loading')) return
    const mine = epoch.current
    put(setDetails, key, LOADING)
    const data = await fetchTableDetails(conn, t.catalog, t.schema, t.table)
    if (mine !== epoch.current) return
    put(
      setDetails,
      key,
      data.ok
        ? { status: 'ready', data, message: '' }
        : { status: 'error', data: null, message: data.message || 'Could not load table details.' }
    )
  }

  const loadPreview = async (t, force = false) => {
    const key = keyOf(t)
    const cur = preview[key]
    if (!force && cur && (cur.status === 'ready' || cur.status === 'loading')) return
    const mine = epoch.current
    put(setPreview, key, LOADING)
    const data = await fetchPreview(conn, t.catalog, t.schema, t.table)
    if (mine !== epoch.current) return
    put(
      setPreview,
      key,
      data.ok
        ? { status: 'ready', data, message: '' }
        : { status: 'error', data: null, message: data.message || 'Could not load the preview.' }
    )
  }

  // ---------------- Table kholna ----------------

  // known: chat mein user ke "Yes" par nikla hua natija, agar ho
  const openTable = (t, known = null) => {
    setSelected(t)
    setTab('quality')
    if (known) put(setQuality, keyOf(t), { status: 'ready', data: known, message: '' })
    loadDetails(t)
  }

  const clearSelection = () => setSelected(null)

  const changeTab = (id) => {
    setTab(id)
    if (id === 'preview' && selected) loadPreview(selected)
  }

  const retry = (which) => {
    if (!selected) return
    if (which === 'quality') checkQuality(selected)
    if (which === 'details') loadDetails(selected, true)
    if (which === 'preview') loadPreview(selected, true)
  }

  // ---------------- Naya data aane par, ya workspace badalne par ----------------

  // Is project mein naya data load hua: iski purani quality, details aur preview ab bharose ki nahi
  const forgetProject = (catalog, schema) => {
    const prefix = catalog + '.' + schema + '.'
    Object.keys(tokens.current).forEach((k) => {
      if (k.startsWith(prefix)) tokens.current[k] += 1
    })
    setQuality((m) => without(m, prefix))
    setDetails((m) => without(m, prefix))
    setPreview((m) => without(m, prefix))
    setScanning((m) => without(m, prefix))
    setScanError((m) => without(m, prefix))

    if (selected && selected.catalog === catalog && selected.schema === schema) {
      loadDetails(selected, true)
      if (tab === 'preview') loadPreview(selected, true)
    }
  }

  // Naya workspace ya token: sab saaf
  const reset = () => {
    epoch.current += 1
    batchRun.current += 1
    tokens.current = {}
    setSelected(null)
    setTab('quality')
    setQuality({})
    setDetails({})
    setPreview({})
    setScanning({})
    setScanError({})
    setBatch(NO_BATCH)
  }

  return {
    selected,
    tab,
    quality,
    details,
    preview,
    scanning,
    scanError,
    batch,
    openTable,
    clearSelection,
    changeTab,
    retry,
    checkQuality,
    skipQuality,
    fullScan,
    checkAll,
    stopAll,
    forgetProject,
    reset
  }
}

export { IDLE }