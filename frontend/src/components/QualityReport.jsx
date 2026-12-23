import { useState } from 'react'
import { IconDownload } from '@tabler/icons-react'
import QualityFindings from './QualityFindings.jsx'
import { BTN_OUTLINE, BTN_PRIMARY, CARD, VerdictBox, fmt } from './ProjectParts.jsx'
import { GROUPS, findingsOf, reportMarkdown } from '../qualityJourney.jsx'

const NUMERIC = [
  'tinyint', 'smallint', 'int', 'bigint', 'float', 'double', 'decimal', 'byte', 'short', 'long',
  // Google Cloud (BigQuery)
  'int64', 'float64', 'numeric', 'bignumeric'
]
const DATED = ['date', 'timestamp', 'timestamp_ntz', 'datetime']
const TEXT = ['string', 'varchar', 'char']

const baseType = (t) => (t || '').split(/[(<\s]/)[0].toLowerCase()

// Column ke neeche ek chhoti line: kam se zyada, ya lambai
function statsText(c) {
  const s = c.stats || {}
  const b = baseType(c.type)
  if (NUMERIC.includes(b) && s.min != null && s.max != null) {
    const avg = s.mean != null ? ' · average ' + s.mean : ''
    return s.min + ' to ' + s.max + avg
  }
  if (DATED.includes(b) && s.min != null && s.max != null) {
    return s.min + ' to ' + s.max
  }
  if (TEXT.includes(b)) {
    const parts = []
    if (s.min_length != null && s.max_length != null) {
      parts.push('length ' + s.min_length + ' to ' + s.max_length)
    }
    if (s.blank) parts.push(fmt(s.blank) + ' blank')
    return parts.join(' · ')
  }
  return ''
}

const ICON_STYLES = {
  pass: 'bg-[#D9F2EA] text-[#0B4F43]',
  warn: 'bg-[#FBE3BC] text-[#7A4A08]',
  info: 'bg-[#E3ECEA] text-[#4C6B64]',
  skipped: 'bg-[#EEF2F1] text-[#8AA39C]'
}
const ICON_SYMBOLS = { pass: '✓', warn: '!', info: 'i', skipped: '–' }

function StatusIcon({ status }) {
  const style = ICON_STYLES[status] || ICON_STYLES.info
  const symbol = ICON_SYMBOLS[status] || 'i'
  return (
    <span
      className={'mt-0.5 w-5 h-5 shrink-0 rounded-full text-xs font-medium flex items-center justify-center ' + style}
    >
      {symbol}
    </span>
  )
}

function Tile({ label, value, note, warn }) {
  const number = warn
    ? 'text-2xl font-medium tabular-nums text-[#9A5B0B]'
    : 'text-2xl font-medium tabular-nums text-[#0B3B34]'
  return (
    <div className={CARD + ' px-4 py-3'}>
      <p className="text-xs text-[#4C6B64]">{label}</p>
      <p className={number}>{value}</p>
      {note && <p className="text-xs text-[#4C6B64] mt-0.5">{note}</p>}
    </div>
  )
}

// Report ke andar ke tabs: ek waqt mein ek hissa
function SubTabs({ tabs, current, onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onPick(t.id)}
          className={
            current === t.id
              ? 'text-sm font-medium text-white bg-[#0F5E55] rounded-full px-4 py-1.5 transition'
              : 'text-sm text-[#0B3B34] bg-white border border-[#D3E5DF] hover:bg-[#F2F8F6] rounded-full px-4 py-1.5 transition'
          }
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

// Overview: jawab, teen ginti, aur masle (agar hon)
function OverviewTab({ q, findings }) {
  const passed = q.summary ? q.summary.passed || 0 : 0
  const pill = passed > 0 ? passed + ' passed' : ''
  const dupMissing = q.duplicates === null || q.duplicates === undefined

  let verdict
  if (q.rows === 0) {
    verdict = <VerdictBox tone="warn" title="The table is empty." lines={[]} pill="" />
  } else if (findings.length === 0) {
    verdict = (
      <VerdictBox tone="good" title="No problems found" lines={passed > 0 ? ['All checks passed'] : []} pill={pill} />
    )
  } else {
    const title = findings.length === 1 ? '1 thing to look at' : findings.length + ' things to look at'
    verdict = <VerdictBox tone="warn" title={title} lines={[]} pill={pill} />
  }

  return (
    <div className="space-y-4">
      {q.sampled && (
        <p className="text-sm text-[#4C6B64]">
          Based on a random sample of {fmt(q.scanned_rows)} of {fmt(q.rows)} rows. Duplicate rows and exact unique
          counts need a full scan.
        </p>
      )}

      {verdict}

      <div className="grid grid-cols-3 gap-3">
        <Tile label="Rows" value={fmt(q.rows)} note={q.sampled ? 'Sample of ' + fmt(q.scanned_rows) : ''} />
        <Tile label="Columns" value={fmt(q.column_count)} />
        <Tile
          label="Duplicate rows"
          value={dupMissing ? '—' : fmt(q.duplicates)}
          note={dupMissing ? q.duplicates_note : ''}
          warn={!dupMissing && q.duplicates > 0}
        />
      </div>

      <QualityFindings findings={findings} defaultOpen />
    </div>
  )
}

// Columns: naam, type, kitna khali, kitne alag
function ColumnsTab({ q, columns }) {
  return (
    <div>
      <div className={CARD + ' overflow-hidden'}>
        <div className="grid grid-cols-12 gap-3 px-4 py-2.5 text-xs font-medium text-[#4C6B64] bg-[#F2F8F6] border-b border-[#D3E5DF]">
          <span className="col-span-4">Column</span>
          <span className="col-span-2">Type</span>
          <span className="col-span-4">Empty</span>
          <span className="col-span-2 text-right">Unique</span>
        </div>
        {columns.map((c) => {
          const warn = c.null_percent >= 20
          const extra = statsText(c)
          return (
            <div key={c.name} className="px-4 py-3 border-b border-[#E3EEEA] last:border-0">
              <div className="grid grid-cols-12 gap-3 items-center">
                <div className="col-span-4 flex items-center gap-1.5 min-w-0">
                  <span className="text-sm font-medium text-[#0B3B34] truncate" title={c.name}>
                    {c.name}
                  </span>
                  {c.is_key && (
                    <span className="text-[10px] font-medium text-[#0F766E] bg-[#E3F2EE] rounded px-1.5 py-0.5">
                      KEY
                    </span>
                  )}
                </div>
                <div className="col-span-2 min-w-0">
                  <span
                    className="inline-block max-w-full truncate text-[11px] text-[#4C6B64] bg-[#DCEBE6] rounded-full px-2.5 py-0.5"
                    title={c.type}
                  >
                    {c.type}
                  </span>
                </div>
                <div className="col-span-4">
                  <p
                    className={
                      warn
                        ? 'text-sm tabular-nums font-medium text-[#9A5B0B]'
                        : 'text-sm tabular-nums text-[#0B3B34]'
                    }
                  >
                    {c.null_percent}% empty
                  </p>
                  <div className="mt-1 h-1.5 w-full rounded-full bg-[#DCEBE6] overflow-hidden">
                    <div
                      className={warn ? 'h-full rounded-full bg-[#D98A1C]' : 'h-full rounded-full bg-[#0F766E]'}
                      style={{ width: Math.min(100, c.null_percent) + '%' }}
                    />
                  </div>
                </div>
                <span className="col-span-2 text-right text-sm text-[#0B3B34] tabular-nums">
                  {c.distinct === null || c.distinct === undefined ? '—' : fmt(c.distinct)}
                </span>
              </div>
              {extra && (
                <p className="text-xs text-[#4C6B64] mt-1.5 truncate" title={extra}>
                  {extra}
                </p>
              )}
            </div>
          )
        })}
      </div>
      <div className="mt-2 space-y-1">
        {q.exact_distinct === false && (
          <p className="text-xs text-[#4C6B64]">Unique counts are approximate on large tables.</p>
        )}
        {q.columns_capped && <p className="text-xs text-[#4C6B64]">Showing the first 200 columns only.</p>}
      </div>
    </div>
  )
}

// All checks: saare checks, 4 groups mein
function ChecksTab({ checks }) {
  return (
    <div className="space-y-4">
      {GROUPS.map((g) => {
        const items = checks.filter((c) => c.category === g)
        if (items.length === 0) return null
        return (
          <div key={g}>
            <p className="text-xs font-medium text-[#4C6B64] mb-1.5">{g}</p>
            <div className={CARD + ' divide-y divide-[#E3EEEA]'}>
              {items.map((c) => (
                <div key={c.id} className="flex items-start gap-3 px-4 py-3">
                  <StatusIcon status={c.status} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0B3B34]">{c.title}</p>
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
          </div>
        )
      })}
    </div>
  )
}

function QualityReport({ target, q, initialTab = 'overview', onBack }) {
  // Report banne ka waqt ek baar tay ho jata hai, dobara draw hone par nahi badalta
  const [generated] = useState(() => new Date())
  const [tab, setTab] = useState(initialTab)

  if (!q) return null

  const name = target.catalog + '.' + target.schema + '.' + target.table
  const findings = findingsOf(q)
  const columns = q.columns || []
  const checks = q.checks || []

  const tabs = [{ id: 'overview', label: 'Overview' }]
  if (columns.length > 0) tabs.push({ id: 'columns', label: 'Columns (' + columns.length + ')' })
  if (checks.length > 0) tabs.push({ id: 'checks', label: 'All checks (' + checks.length + ')' })
  const current = tabs.some((t) => t.id === tab) ? tab : 'overview'

  const download = () => {
    const text = reportMarkdown(target, q)
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'quality-report-' + target.table + '-' + generated.toISOString().slice(0, 10) + '.md'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      {/* Naam, waqt, aur Download hamesha upar */}
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-medium text-[#0B3B34]">Full report</h3>
          <p className="text-xs text-[#4C6B64] mt-0.5 break-all">{name}</p>
          <p className="text-xs text-[#4C6B64] mt-0.5">Generated {generated.toLocaleString()}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onBack && (
            <button onClick={onBack} className={BTN_OUTLINE}>
              Back to results
            </button>
          )}
          <button onClick={download} className={BTN_PRIMARY}>
            <IconDownload size={16} stroke={2} />
            Download report
          </button>
        </div>
      </div>

      <SubTabs tabs={tabs} current={current} onPick={setTab} />

      {current === 'overview' && <OverviewTab q={q} findings={findings} />}
      {current === 'columns' && <ColumnsTab q={q} columns={columns} />}
      {current === 'checks' && <ChecksTab checks={checks} />}
    </div>
  )
}

export default QualityReport