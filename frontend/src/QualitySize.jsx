import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { IconChartBar } from '@tabler/icons-react'
import { fetchQualitySize } from './api.jsx'

// Quality check se pehle "kitna data padhega" ka andaza (sirf Google Cloud, kyunke BigQuery padhe hue data par paisa leta hai).
// Provider connection (token ya key samet) sirf memory mein rakhta hai. Screens ko props nahi pass karne parte:
// jahan bhi ScanLine lagao, wo khud andaza mangta aur dikhata hai. Databricks par kuch nahi dikhta.

const SizeContext = createContext(null)

const FRESH_MS = 60 * 1000 // itni der andaza dobara nahi maangte
const NONE = { status: 'none', size: null, message: '' }

export const keyOf = (t) => (t && t.catalog && t.schema && t.table ? t.catalog + '.' + t.schema + '.' + t.table : '')

// 2.3 GB, 10 GB, 512 MB. Bade number par decimal nahi, chhote par ek.
export const fmtBytes = (value) => {
  const n = Number(value)
  if (value === null || value === undefined || value === '' || !Number.isFinite(n) || n < 0) return ''
  if (n < 1024) return Math.round(n) + ' B'
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i += 1
  }
  const text = v >= 100 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, '')
  return text + ' ' + units[i]
}

// Andaze ka jumla teen hisson mein (beech ka hissa mota dikhta hai). Andaza na ho to null.
export const sizeParts = (size) => {
  if (!size || size.bytes === null || size.bytes === undefined) return null
  const bytes = Number(size.bytes)
  if (!Number.isFinite(bytes) || bytes < 0) return null
  if (bytes === 0) return { tone: 'info', before: 'This table has no rows, so nothing will be read.', strong: '', after: '' }

  const limitText = size.limit_bytes ? fmtBytes(size.limit_bytes) : ''
  const amount = fmtBytes(bytes)
  if (size.over_limit) {
    return {
      tone: 'warn',
      before: 'This would read about ',
      strong: amount,
      after: limitText
        ? ', more than the limit of ' + limitText + ' for each query, so the check cannot run on this table.'
        : ', more than the safety limit, so the check cannot run on this table.'
    }
  }
  const limit = limitText ? ' Each query is limited to ' + limitText + '.' : ''
  return {
    tone: 'info',
    before: 'This will read about ',
    strong: amount,
    after: (size.will_sample ? ' of data from a sample of the rows.' : ' of data.') + limit
  }
}

export function QualitySizeProvider({ conn, children }) {
  const tech = conn && conn.tech === 'gcp' ? 'gcp' : 'databricks'
  const host = conn && conn.host ? String(conn.host) : ''
  const token = conn && conn.token ? String(conn.token) : ''

  // Project, key ya agent badle to nayi khali cache (purane andaze apne aap chhoot jate hain)
  const value = useMemo(() => {
    const enabled = tech === 'gcp' && Boolean(host && token)
    return { enabled, conn: enabled ? { host, token, tech } : null, cache: new Map(), scope: tech + '|' + host }
  }, [tech, host, token])

  return <SizeContext.Provider value={value}>{children}</SizeContext.Provider>
}

// target = { catalog, schema, table }. Jawab: { status, size, message }.
// status: none (kuch dikhana nahi), loading, ready, error
export function useQualitySize(target) {
  const ctx = useContext(SizeContext)
  const key = keyOf(target)
  const catalog = target && target.catalog
  const schema = target && target.schema
  const table = target && target.table
  const [got, setGot] = useState({ id: '', status: 'idle', size: null, message: '' })

  const on = Boolean(ctx && ctx.enabled && key)
  const id = on ? ctx.scope + '|' + key : ''

  useEffect(() => {
    if (!on) return
    const hit = ctx.cache.get(id)
    if (hit && Date.now() - hit.at < FRESH_MS) {
      setGot({ id, status: hit.status, size: hit.size, message: hit.message })
      return
    }
    let cancelled = false
    setGot({ id, status: 'loading', size: null, message: '' })
    fetchQualitySize(ctx.conn, catalog, schema, table, 'auto')
      .then((res) => {
        if (cancelled) return
        const next =
          res && res.ok
            ? { status: 'ready', size: res, message: '' }
            : { status: 'error', size: null, message: (res && res.message) || '' }
        ctx.cache.set(id, { ...next, at: Date.now() })
        setGot({ id, ...next })
      })
      .catch(() => {
        if (!cancelled) setGot({ id, status: 'error', size: null, message: '' })
      })
    return () => {
      cancelled = true
    }
  }, [on, id, ctx, catalog, schema, table])

  if (!on) return NONE
  // Doosri table ka purana jawab kabhi nahi dikhate
  if (got.id !== id) return { status: 'loading', size: null, message: '' }
  return { status: got.status, size: got.size, message: got.message }
}

// "Yeh itna data padhega" ki ek line. Kuch dikhana na ho to kuch nahi banata.
export function ScanLine({ target, className = '' }) {
  const s = useQualitySize(target)
  if (s.status === 'none') return null

  const box =
    'flex items-start gap-2 rounded-[10px] border px-3 py-2 text-xs text-left ' + className + ' '
  if (s.status === 'loading') {
    return (
      <div className={box + 'border-[#D3E5DF] bg-white text-[#4C6B64]'}>
        <span className="mt-0.5 w-3 h-3 shrink-0 border-2 border-[#BFD9D2] border-t-[#0F766E] rounded-full animate-spin" />
        <span>Checking how much data it reads...</span>
      </div>
    )
  }
  if (s.status === 'error') {
    return s.message ? (
      <div className={box + 'border-[#F3D9A4] bg-[#FEF3DC] text-[#7A4A08]'}>
        <span>{s.message}</span>
      </div>
    ) : null
  }

  const parts = sizeParts(s.size)
  if (!parts) return null
  const warn = parts.tone === 'warn'
  return (
    <div className={box + (warn ? 'border-[#F3D9A4] bg-[#FEF3DC] text-[#7A4A08]' : 'border-[#D3E5DF] bg-white text-[#2F4F49]')}>
      <span className={'mt-0.5 shrink-0 ' + (warn ? 'text-[#9A5B0B]' : 'text-[#0F766E]')}>
        <IconChartBar size={14} stroke={1.8} />
      </span>
      <span>
        {parts.before}
        {parts.strong && <b className="font-semibold">{parts.strong}</b>}
        {parts.after}
      </span>
    </div>
  )
}