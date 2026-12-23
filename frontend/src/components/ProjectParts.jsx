import { IconAlertTriangle, IconCheck } from '@tabler/icons-react'

export const TYPE_LABELS = {
  MANAGED: 'Managed',
  EXTERNAL: 'External',
  VIEW: 'View',
  MATERIALIZED_VIEW: 'Materialized view',
  STREAMING_TABLE: 'Streaming table'
}

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'
export const SHADOW_STRONG = 'shadow-[0_1px_2px_rgba(0,0,0,0.12),0_6px_16px_rgba(0,0,0,0.16)]'
export const CARD = 'rounded-xl border border-[#D3E5DF] bg-white ' + SHADOW
export const BTN_PRIMARY =
  'flex items-center gap-1.5 text-sm font-medium text-white bg-[#0F5E55] hover:bg-[#0B4F43] rounded-full px-5 py-2 transition'
export const BTN_OUTLINE =
  'text-sm text-[#0F766E] border border-[#0F766E] bg-white hover:bg-[#E3F2EE] rounded-full px-4 py-1.5 transition whitespace-nowrap'

export const fmt = (n) => (typeof n === 'number' ? n.toLocaleString() : n)
export const typeLabel = (t) => TYPE_LABELS[t] || (t ? t.replace(/_/g, ' ').toLowerCase() : '')
export const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many)
export const percent = (a, b) => (b ? Math.round((a * 100) / b) : 0)

// "2026-10-24 10:30 UTC" aur "name@email.com" ko ek line mein jodta hai
export const stamp = (when, who) => {
  if (!when) return ''
  if (!who) return when
  return when + ' by ' + who
}

// Ek table ki quality se masle ki lines
export const warningsOf = (q) => {
  if (!q) return []
  const checks = q.checks || []
  if (checks.length) {
    return checks.filter((c) => c.status === 'warn').map((c) => c.title + ': ' + c.detail)
  }
  return q.issues || []
}

export function Spinner() {
  return <span className="w-4 h-4 shrink-0 border-2 border-[#BFD9D2] border-t-[#0F766E] rounded-full animate-spin" />
}

export function Loading({ text }) {
  return (
    <div className={CARD + ' px-5 py-5 flex items-center gap-3'}>
      <Spinner />
      <p className="text-sm text-[#0B3B34]">{text}</p>
    </div>
  )
}

export function ErrorBox({ message, onRetry }) {
  return (
    <div className="rounded-xl bg-red-50 border border-red-300 px-4 py-3">
      <p className="text-sm text-red-900">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-3 text-sm text-[#0B3B34] border border-[#0F766E] bg-white px-4 py-1.5 rounded-full hover:bg-[#E3F2EE] transition"
        >
          Try again
        </button>
      )}
    </div>
  )
}

export function EmptyNote({ text }) {
  return (
    <div className={CARD + ' px-5 py-5'}>
      <p className="text-sm text-[#4C6B64]">{text}</p>
    </div>
  )
}

export function Section({ title, children }) {
  return (
    <div>
      <p className="text-sm font-medium text-[#0B3B34] mb-2">{title}</p>
      {children}
    </div>
  )
}

export function Row({ label, value }) {
  return (
    <div className="flex items-start justify-between gap-6 px-4 py-2.5">
      <span className="text-sm text-[#4C6B64] shrink-0">{label}</span>
      <span className="text-sm text-[#0B3B34] text-right break-all">{value || '—'}</span>
    </div>
  )
}

export function Tags({ tags }) {
  if (!tags || tags.length === 0) {
    return <p className="text-sm text-[#4C6B64]">No tags.</p>
  }
  return (
    <div className="flex flex-wrap gap-2">
      {tags.map((t, i) => (
        <span key={i} className="text-sm text-[#0B3B34] bg-[#E3F2EE] rounded-full px-3 py-1">
          {t.value ? t.name + ': ' + t.value : t.name}
        </span>
      ))}
    </div>
  )
}

export function Notes({ notes }) {
  if (!notes || notes.length === 0) return null
  return (
    <div className={CARD + ' px-4 py-3 space-y-1'}>
      {notes.map((n, i) => (
        <p key={i} className="text-sm text-[#4C6B64]">{n}</p>
      ))}
    </div>
  )
}

// Gehra teal (sab theek) ya gehra amber (masle) wala jawab ka box
export function VerdictBox({ tone, title, lines, pill }) {
  const good = tone === 'good'
  const box =
    (good ? 'bg-[#0F5E55] ' : 'bg-[#9A5B0B] ') + 'rounded-xl px-4 py-3.5 flex items-center gap-3 ' + SHADOW_STRONG
  const sub = good ? 'text-sm mt-0.5 text-[#BFE6DC]' : 'text-sm mt-1 text-[#FBE3BC]'
  return (
    <div className={box}>
      <span className="w-9 h-9 shrink-0 rounded-full bg-white/20 text-white flex items-center justify-center">
        {good ? <IconCheck size={20} stroke={2.2} /> : <IconAlertTriangle size={20} stroke={2} />}
      </span>
      <div className="min-w-0">
        <p className="text-base font-medium text-white">{title}</p>
        {lines.map((l, i) => (
          <p key={i} className={sub}>{l}</p>
        ))}
      </div>
      {pill && (
        <span className="ml-auto shrink-0 text-xs text-white bg-white/15 rounded-full px-3 py-1">{pill}</span>
      )}
    </div>
  )
}

export function GovBox({ findings }) {
  if (findings.length === 0) {
    return (
      <VerdictBox tone="good" title="No problems found" lines={['Nothing to fix in what could be read.']} pill="" />
    )
  }
  const title = findings.length === 1 ? '1 thing to look at' : findings.length + ' things to look at'
  return <VerdictBox tone="warn" title={title} lines={findings} pill="" />
}

export function Bar({ value }) {
  return (
    <div className="mt-2 h-1.5 w-full rounded-full bg-[#DCEBE6] overflow-hidden">
      <div className="h-full rounded-full bg-[#0F766E]" style={{ width: value + '%' }} />
    </div>
  )
}