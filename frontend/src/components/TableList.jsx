import { useState } from 'react'
import { ListRow } from './JourneyParts.jsx'
import { CARD, EmptyNote, ErrorBox, Loading } from './ProjectParts.jsx'
import { findingsOf } from '../qualityJourney.jsx'
import { CHECK_LIMIT, keyOf } from '../useTableData.jsx'

const SEARCH_FROM = 8

const INPUT =
  'w-full text-sm text-[#0B3B34] placeholder-[#6F8C85] bg-white border border-[#D3E5DF] rounded-lg px-3 py-1.5 focus:outline-none focus:border-[#0F766E]'

const LINK = 'text-xs text-[#0F766E] hover:text-[#0B4F43] transition whitespace-nowrap'

// Har table ke saath uski quality ka chhota nishan
function statusOf(entry, waiting) {
  const s = entry ? entry.status : 'idle'
  if (s === 'loading') return { pill: 'Checking', tone: 'run' }
  if (s === 'error') return { pill: 'Failed', tone: 'err' }
  if (s === 'ready' && entry.data) {
    const n = findingsOf(entry.data).length
    return n === 0 ? { pill: 'OK', tone: 'ok' } : { pill: n + ' to look at', tone: 'warn' }
  }
  if (waiting) return { pill: 'Waiting', tone: 'wait' }
  return { pill: '–', tone: 'note' }
}

const kindOf = (type) => {
  const t = (type || '').toUpperCase()
  if (t.includes('VIEW')) return 'View'
  if (t.includes('STREAMING')) return 'Streaming table'
  return ''
}

// Baayen taraf: project ki tables aur har ek ki quality ka haal
function TableList({ project, tables, quality, batch, selected, onSelect, onCheckAll, onStop, onRetryTables }) {
  const [query, setQuery] = useState('')

  if (!tables || tables.status === 'idle' || tables.status === 'loading') {
    return <Loading text="Loading tables..." />
  }
  if (tables.status === 'error') {
    return <ErrorBox message={tables.message || 'Could not load tables.'} onRetry={onRetryTables} />
  }

  const list = Array.isArray(tables.tables) ? tables.tables : []
  if (list.length === 0) {
    return <EmptyNote text="There are no tables in this project yet. Use Load data to create one." />
  }

  const mine = batch.project === project.name
  const running = mine && batch.running
  const stopped = mine && batch.stopped && !batch.running

  const q = query.trim().toLowerCase()
  const shown = q ? list.filter((t) => t.name.toLowerCase().includes(q)) : list

  const rows = shown.map((t) => {
    const key = keyOf({ catalog: project.catalog, schema: project.schema, table: t.name })
    const idx = running ? batch.queue.indexOf(t.name) : -1
    const waiting = idx > batch.done
    const st = statusOf(quality[key], waiting)
    const isSelected =
      Boolean(selected) &&
      selected.catalog === project.catalog &&
      selected.schema === project.schema &&
      selected.table === t.name
    return (
      <ListRow
        key={t.name}
        title={t.name}
        meta={kindOf(t.type)}
        pill={st.pill}
        tone={st.tone}
        selected={isSelected}
        onClick={() => onSelect(t.name)}
      />
    )
  })

  return (
    <div className={CARD + ' overflow-hidden'}>
      <div className="px-4 py-3 border-b border-[#E3EEEA] flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-[#0B3B34]">Tables · {list.length}</p>
        {running ? (
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#4C6B64] tabular-nums">
              Checking {Math.min(batch.done + 1, batch.total)} of {batch.total}
            </span>
            <button onClick={onStop} className={LINK}>
              Stop
            </button>
          </div>
        ) : (
          <button onClick={onCheckAll} className={LINK}>
            Check all
          </button>
        )}
      </div>

      {stopped && (
        <p className="px-4 py-2 text-xs text-[#4C6B64] border-b border-[#E3EEEA]">
          Stopped after {batch.done} of {batch.total}.
        </p>
      )}

      {list.length > CHECK_LIMIT && !running && !stopped && (
        <p className="px-4 py-2 text-xs text-[#4C6B64] border-b border-[#E3EEEA]">
          Check all covers the first {CHECK_LIMIT} tables.
        </p>
      )}

      {list.length > SEARCH_FROM && (
        <div className="px-3 py-2 border-b border-[#E3EEEA]">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tables"
            className={INPUT}
          />
        </div>
      )}

      <div className="divide-y divide-[#E3EEEA] max-h-[calc(100vh-16rem)] overflow-y-auto">
        {rows}
        {q && shown.length === 0 && <p className="px-4 py-3 text-sm text-[#4C6B64]">No match.</p>}
      </div>

      {tables.capped && (
        <p className="px-4 py-2 text-xs text-[#4C6B64] border-t border-[#E3EEEA]">
          Showing the first {list.length} tables.
        </p>
      )}
    </div>
  )
}

export default TableList