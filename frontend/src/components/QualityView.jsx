import { useState } from 'react'
import { IconAlertTriangle, IconCheck, IconColumns3, IconCopy, IconListNumbers } from '@tabler/icons-react'

const fmt = (n) => (typeof n === 'number' ? n.toLocaleString() : n)

const GROUPS = ['Completeness', 'Uniqueness', 'Validity', 'Freshness']
const NUMERIC = [
  'tinyint', 'smallint', 'int', 'bigint', 'float', 'double', 'decimal', 'byte', 'short', 'long',
  // Google Cloud (BigQuery)
  'int64', 'float64', 'numeric', 'bignumeric'
]
const DATED = ['date', 'timestamp', 'timestamp_ntz', 'datetime']
const TEXT = ['string', 'varchar', 'char']

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'
const SHADOW_HOVER = 'hover:shadow-[0_2px_4px_rgba(0,0,0,0.06),0_10px_24px_rgba(0,0,0,0.12)]'
const SHADOW_STRONG = 'shadow-[0_1px_2px_rgba(0,0,0,0.12),0_6px_16px_rgba(0,0,0,0.16)]'
const CARD = 'rounded-xl border border-[#D3E5DF] bg-white ' + SHADOW
const TILE = CARD + ' transition duration-200 hover:-translate-y-0.5 ' + SHADOW_HOVER

const baseType = (t) => (t || '').split(/[(<\s]/)[0].toLowerCase()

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

function Spinner() {
  return <span className="w-4 h-4 shrink-0 border-2 border-[#BFD9D2] border-t-[#0F766E] rounded-full animate-spin" />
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

function Tile({ icon, label, value, note, warn }) {
  const numberClass = warn
    ? 'text-2xl font-medium tabular-nums text-[#9A5B0B]'
    : 'text-2xl font-medium tabular-nums text-[#0B3B34]'
  return (
    <div className={TILE + ' px-4 py-3 flex items-center gap-3'}>
      <span className="w-9 h-9 shrink-0 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs text-[#4C6B64]">{label}</p>
        <p className={numberClass}>{value}</p>
        {note && <p className="text-xs text-[#4C6B64] mt-0.5">{note}</p>}
      </div>
    </div>
  )
}

function VerdictBox({ tone, title, lines, pill }) {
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

// Sabse upar ka ek jawab: masla hai ya nahi
function Verdict({ rows, warnings, passed }) {
  const pill = passed > 0 ? passed + ' passed' : ''

  if (rows === 0) {
    return <VerdictBox tone="warn" title="The table is empty." lines={[]} pill="" />
  }

  if (warnings.length === 0) {
    return (
      <VerdictBox
        tone="good"
        title="No problems found"
        lines={passed > 0 ? ['All checks passed'] : []}
        pill={pill}
      />
    )
  }

  const title = warnings.length === 1 ? '1 thing to look at' : warnings.length + ' things to look at'
  const lines = warnings.map((w) => (w.title ? w.title + ': ' + w.detail : w.detail))
  return <VerdictBox tone="warn" title={title} lines={lines} pill={pill} />
}

function QualityView({ q, onFullScan, scanning = false, scanError = '' }) {
  const [showChecks, setShowChecks] = useState(false)

  const checks = q.checks || []
  const columns = q.columns || []
  const dupMissing = q.duplicates === null || q.duplicates === undefined
  const summary = q.summary || { passed: 0 }

  // Purane backend ke liye: checks na hon to issues ki list use hoti hai
  const warnings = checks.length
    ? checks.filter((c) => c.status === 'warn').map((c) => ({ title: c.title, detail: c.detail }))
    : (q.issues || []).map((s) => ({ title: '', detail: s }))

  return (
    <div className="space-y-5">
      {/* Bade table par sample ka saaf note */}
      {q.sampled && (
        <div className={CARD + ' px-4 py-3'}>
          <p className="text-sm text-[#0B3B34]">
            Based on a random sample of {fmt(q.scanned_rows)} of {fmt(q.rows)} rows. Duplicate rows and exact
            unique counts need a full scan.
          </p>
          <div className="mt-3 flex items-center gap-3 flex-wrap">
            <button
              onClick={onFullScan}
              disabled={scanning}
              className="flex items-center gap-2 text-sm font-medium text-white bg-[#0F5E55] hover:bg-[#0B4F43] rounded-full px-4 py-1.5 transition disabled:opacity-60"
            >
              {scanning && (
                <span className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              )}
              {scanning ? 'Scanning all rows...' : 'Run full scan'}
            </button>
            <span className="text-xs text-[#4C6B64]">Can take a few minutes on large tables.</span>
          </div>
          {scanError && <p className="text-sm text-red-700 mt-3">{scanError}</p>}
        </div>
      )}

      {/* Ek jawab */}
      <Verdict rows={q.rows} warnings={warnings} passed={summary.passed || 0} />

      {/* Teen tiles */}
      <div className="grid grid-cols-3 gap-3">
        <Tile
          icon={<IconListNumbers size={18} stroke={1.8} />}
          label="Rows"
          value={fmt(q.rows)}
          note={q.sampled ? 'Sample of ' + fmt(q.scanned_rows) : ''}
        />
        <Tile icon={<IconColumns3 size={18} stroke={1.8} />} label="Columns" value={fmt(q.column_count)} />
        <Tile
          icon={<IconCopy size={18} stroke={1.8} />}
          label="Duplicate rows"
          value={dupMissing ? '—' : fmt(q.duplicates)}
          note={dupMissing ? q.duplicates_note : ''}
          warn={!dupMissing && q.duplicates > 0}
        />
      </div>

      {/* Columns */}
      {columns.length > 0 && (
        <div>
          <p className="text-sm font-medium text-[#0B3B34] mb-2">Columns ({columns.length})</p>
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
        </div>
      )}

      {/* Saare checks, band rehte hain */}
      {checks.length > 0 && (
        <div>
          <button
            onClick={() => setShowChecks((s) => !s)}
            className="text-sm text-[#0F766E] hover:text-[#0B4F43] underline underline-offset-2"
          >
            {showChecks ? 'Hide all checks' : 'Show all ' + checks.length + ' checks'}
          </button>

          {showChecks && (
            <div className="mt-3 space-y-4">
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
                                c.status === 'warn'
                                  ? 'text-sm mt-0.5 text-[#9A5B0B]'
                                  : 'text-sm mt-0.5 text-[#4C6B64]'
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
          )}
        </div>
      )}

      {/* Chhote notes */}
      <div className="space-y-1">
        {!q.exact_distinct && (
          <p className="text-xs text-[#4C6B64]">Unique counts are approximate on large tables.</p>
        )}
        {q.columns_capped && <p className="text-xs text-[#4C6B64]">Showing the first 200 columns only.</p>}
      </div>
    </div>
  )
}

export { Spinner }
export default QualityView