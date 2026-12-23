import { Fragment } from 'react'
import { IconCheck, IconShieldCheck } from '@tabler/icons-react'
import { BTN_OUTLINE, BTN_PRIMARY, CARD, Spinner, fmt } from './ProjectParts.jsx'
import { GROUPS, STEPS } from '../qualityJourney.jsx'
import { ScanLine } from '../QualitySize.jsx'

const CHIPS = ['Empty values', 'Duplicates', 'Wrong types', 'Freshness']
const MINI_COLUMNS = 5

// Upar ki patti: abhi kaun sa qadam hai. Natija aane ke baad kisi bhi qadam par click kar sakte hain.
export function Progress({ step, ready, onGo }) {
  return (
    <div>
      <p className="text-xs text-[#4C6B64] mb-2">
        Step {step + 1} of {STEPS.length} · {STEPS[step]}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {STEPS.map((label, i) => {
          const active = i === step
          const done = i < step
          const bar = active ? 'bg-[#0F5E55]' : done ? 'bg-[#0F766E]' : 'bg-[#DCEBE6]'
          const text = active ? 'text-[#0B3B34] font-medium' : done ? 'text-[#2F4F49]' : 'text-[#6F8C85]'
          const clickable = ready && !active
          return (
            <button
              key={label}
              onClick={() => onGo(i)}
              disabled={!clickable}
              className={'text-left ' + (clickable ? 'cursor-pointer hover:opacity-80' : 'cursor-default')}
            >
              <span className={'block h-1 rounded-full ' + bar} />
              <span className={'block text-xs mt-1.5 ' + text}>{label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Pehle poochta hai, phir hi check chalta hai.
// target ({catalog, schema, table}) milne par (sirf GCP par) check se pehle data ka andaza dikhata hai.
export function AskCard({ title, text, target, onCheck, onSkip }) {
  return (
    <div className={CARD + ' px-6 py-10 flex flex-col items-center text-center max-w-xl mx-auto'}>
      <span className="w-12 h-12 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
        <IconShieldCheck size={24} stroke={1.6} />
      </span>
      <h2 className="text-base font-medium text-[#0B3B34] mt-4">{title}</h2>
      <p className="text-sm text-[#4C6B64] mt-1 max-w-sm">{text}</p>
      <div className="flex flex-wrap gap-1.5 justify-center mt-3 max-w-sm">
        {CHIPS.map((c) => (
          <span key={c} className="text-xs text-[#0B4F43] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">
            {c}
          </span>
        ))}
      </div>
      <ScanLine target={target} className="w-full max-w-sm mt-4" />
      <div className="flex flex-wrap gap-2 justify-center mt-5">
        <button onClick={onCheck} className={BTN_PRIMARY}>
          <IconCheck size={16} stroke={2.2} />
          Check quality
        </button>
        <button onClick={onSkip} className={BTN_OUTLINE}>
          Not now
        </button>
      </div>
    </div>
  )
}

export function SkippedNote({ onCheck }) {
  return (
    <div className={CARD + ' px-4 py-3 flex items-center justify-between gap-3'}>
      <p className="text-sm text-[#2F4F49]">Skipped. You can check it whenever you like.</p>
      <button onClick={onCheck} className={BTN_OUTLINE}>
        Check quality
      </button>
    </div>
  )
}

// Chhota pill: tone = warn | ok | note | run | wait | err
const PILL = {
  warn: 'text-[#7A4A08] bg-[#FBE3BC]',
  ok: 'text-[#0B4F43] bg-[#D9F2EA]',
  note: 'text-[#4C6B64] bg-[#EEF2F1]',
  run: 'text-[#4C6B64] bg-[#EEF2F1]',
  wait: 'text-[#4C6B64] bg-[#EEF2F1]',
  err: 'text-red-800 bg-red-50 border border-red-200'
}

export function Pill({ tone = 'note', children, title }) {
  const cls = 'shrink-0 inline-flex items-center gap-1.5 text-xs rounded-full px-2.5 py-0.5 ' + (PILL[tone] || PILL.note)
  return (
    <span className={cls} title={title || ''}>
      {tone === 'run' && <Spinner />}
      {children}
    </span>
  )
}

// List ki ek row: naam, chhoti maloomat, aur status ka pill
export function ListRow({ title, meta, pill, tone, selected, onClick }) {
  const cls =
    'w-full text-left px-4 py-3 flex items-center gap-3 transition ' +
    (selected ? 'bg-[#E3F2EE]' : 'hover:bg-[#F2F8F6]')
  return (
    <button onClick={onClick} className={cls}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[#0B3B34] truncate" title={title}>
          {title}
        </p>
        {meta && <p className="text-xs text-[#4C6B64] mt-0.5 truncate">{meta}</p>}
      </div>
      {pill && <Pill tone={tone}>{pill}</Pill>}
    </button>
  )
}

// Baayen taraf list, daayen taraf chuni hui cheez ki tafseel. Chhoti screen par ek ke neeche ek.
export function MasterDetail({ title, count, list, detail }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(260px,360px)_minmax(0,1fr)] gap-4 items-start">
      <div className={CARD + ' overflow-hidden'}>
        <div className="px-4 py-3 border-b border-[#E3EEEA] flex items-center justify-between">
          <p className="text-sm font-medium text-[#0B3B34]">{title}</p>
          {count !== undefined && <span className="text-xs text-[#4C6B64]">{count}</span>}
        </div>
        <div className="divide-y divide-[#E3EEEA] max-h-[34rem] overflow-y-auto">{list}</div>
      </div>
      <div className="min-w-0">{detail}</div>
    </div>
  )
}

// Daayen taraf ka card: upar naam, neeche tafseel
export function DetailPanel({ title, subtitle, right, children }) {
  return (
    <div className={CARD + ' overflow-hidden'}>
      <div className="px-5 py-4 border-b border-[#E3EEEA] flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-medium text-[#0B3B34] break-all">{title}</h3>
          {subtitle && <p className="text-xs text-[#4C6B64] mt-0.5">{subtitle}</p>}
        </div>
        {right}
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  )
}

// Label aur value ki qataar: "What we found", "Why it matters", waghera
export function FactRows({ rows }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-[130px_minmax(0,1fr)] gap-x-4 gap-y-3">
      {rows.map((r) => (
        <Fragment key={r.label}>
          <dt className="text-xs text-[#4C6B64] pt-0.5">{r.label}</dt>
          <dd className="text-sm text-[#0B3B34] leading-relaxed">{r.value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

const DOT_STYLES = {
  pass: 'bg-[#D9F2EA] text-[#0B4F43]',
  warn: 'bg-[#FBE3BC] text-[#7A4A08]',
  info: 'bg-[#E3ECEA] text-[#4C6B64]',
  skipped: 'bg-[#EEF2F1] text-[#8AA39C]'
}
const DOT_SYMBOLS = { pass: '✓', warn: '!', info: 'i', skipped: '–' }

function StatusDot({ status }) {
  const style = DOT_STYLES[status] || DOT_STYLES.info
  const symbol = DOT_SYMBOLS[status] || 'i'
  return (
    <span
      className={'mt-0.5 w-5 h-5 shrink-0 rounded-full text-xs font-medium flex items-center justify-center ' + style}
    >
      {symbol}
    </span>
  )
}

// "What we checked": saare checks, 4 groups mein, har ek ka nateeja ek line mein
export function ChecksCard({ checks, title = 'What we checked' }) {
  const list = checks || []
  if (list.length === 0) return null
  return (
    <div className={CARD + ' overflow-hidden'}>
      <div className="px-4 py-3 border-b border-[#E3EEEA]">
        <p className="text-sm font-medium text-[#0B3B34]">{title}</p>
      </div>
      <div className="divide-y divide-[#E3EEEA]">
        {GROUPS.map((g) => {
          const items = list.filter((c) => c.category === g)
          if (items.length === 0) return null
          return (
            <div key={g} className="px-4 py-3">
              <p className="text-xs font-medium text-[#4C6B64] mb-1">{g}</p>
              {items.map((c) => (
                <div key={c.id} className="flex items-start gap-3 py-1.5">
                  <StatusDot status={c.status} />
                  <div className="min-w-0">
                    <p className="text-sm text-[#0B3B34]">{c.title}</p>
                    <p
                      className={
                        c.status === 'warn' ? 'text-sm mt-0.5 text-[#9A5B0B]' : 'text-sm mt-0.5 text-[#4C6B64]'
                      }
                    >
                      {c.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Stat({ label, value, warn }) {
  const number = warn
    ? 'text-xl font-medium tabular-nums text-[#9A5B0B]'
    : 'text-xl font-medium tabular-nums text-[#0B3B34]'
  return (
    <div>
      <p className="text-xs text-[#4C6B64]">{label}</p>
      <p className={number}>{value}</p>
    </div>
  )
}

// Daayen taraf ka card: teen ginti aur columns ki chhoti list
export function GlanceCard({ q, onSeeAll }) {
  const columns = q.columns || []
  const shown = columns.slice(0, MINI_COLUMNS)
  const dupMissing = q.duplicates === null || q.duplicates === undefined
  const dupWarn = !dupMissing && q.duplicates > 0

  return (
    <div className={CARD + ' overflow-hidden'}>
      <div className="grid grid-cols-3 gap-3 px-4 py-4">
        <Stat label="Rows" value={fmt(q.rows)} />
        <Stat label="Columns" value={fmt(q.column_count)} />
        <Stat label="Duplicates" value={dupMissing ? '—' : fmt(q.duplicates)} warn={dupWarn} />
      </div>

      {shown.length > 0 && (
        <div className="border-t border-[#E3EEEA]">
          {shown.map((c) => {
            const warn = c.null_percent >= 20
            return (
              <div key={c.name} className="px-4 py-2.5 flex items-center gap-2 border-b border-[#E3EEEA] last:border-0">
                <span className="text-sm font-medium text-[#0B3B34] truncate" title={c.name}>
                  {c.name}
                </span>
                <span
                  className="shrink-0 max-w-[7rem] truncate text-[11px] text-[#4C6B64] bg-[#DCEBE6] rounded-full px-2 py-0.5"
                  title={c.type}
                >
                  {c.type}
                </span>
                <span
                  className={
                    warn
                      ? 'ml-auto shrink-0 text-xs tabular-nums font-medium text-[#9A5B0B]'
                      : 'ml-auto shrink-0 text-xs tabular-nums text-[#4C6B64]'
                  }
                >
                  {c.null_percent}% empty
                </span>
              </div>
            )
          })}
        </div>
      )}

      {columns.length > MINI_COLUMNS && onSeeAll && (
        <button
          onClick={onSeeAll}
          className="w-full text-left px-4 py-3 text-sm text-[#0F766E] hover:bg-[#F2F8F6] border-t border-[#E3EEEA] transition"
        >
          See all {columns.length} columns
        </button>
      )}
    </div>
  )
}

// Card ke neeche ki ek patti jo baaki cheezein kholti ya band karti hai
export function ToggleRow({ open, onToggle, closedText, openText }) {
  return (
    <button
      onClick={onToggle}
      aria-expanded={open}
      className="w-full text-left px-4 py-3 text-sm text-[#0F766E] hover:bg-[#F2F8F6] border-t border-[#E3EEEA] transition"
    >
      {open ? openText : closedText}
    </button>
  )
}