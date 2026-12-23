import { IconCheck, IconShieldCheck } from '@tabler/icons-react'
import QualityView, { Spinner } from './QualityView.jsx'
import PreviewTable from './PreviewTable.jsx'
import { ScanLine } from '../QualitySize.jsx'

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'
const CARD = 'bg-white border border-[#D3E5DF] rounded-2xl rounded-bl-sm ' + SHADOW
const BTN =
  'text-sm text-[#0F766E] border border-[#0F766E] px-4 py-1.5 rounded-full hover:bg-[#E3F2EE] transition disabled:opacity-40 disabled:hover:bg-transparent'
const BTN_PRIMARY =
  'flex items-center gap-1.5 text-sm font-medium text-white bg-[#0F5E55] hover:bg-[#0B4F43] rounded-full px-5 py-2 transition'
const CHIPS = ['Empty values', 'Duplicates', 'Wrong types', 'Extreme values', 'Freshness']
const noop = () => {}

// Load ke baad: pehle user se poochta hai, phir hi quality check chalta hai
function AskCard({ msg, onYes, onNo }) {
  const t = msg.target || {}
  const name = [t.catalog, t.schema, t.table].filter(Boolean).join('.')

  if (msg.status === 'skipped') {
    return (
      <div className={CARD + ' px-4 py-3 max-w-lg'}>
        <p className="text-sm text-[#0B3B34]">Okay. You can check it anytime.</p>
        <button onClick={() => onYes(msg)} className={BTN + ' mt-3'}>
          Check quality
        </button>
      </div>
    )
  }

  return (
    <div className={CARD + ' px-4 py-4 max-w-lg'}>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 shrink-0 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
          <IconShieldCheck size={21} stroke={1.6} />
        </span>
        <div className="min-w-0">
          <p className="text-base font-medium text-[#0B3B34]">Check the data quality?</p>
          {name && <p className="text-xs text-[#4C6B64] mt-0.5 break-all">{name}</p>}
          <p className="text-sm text-[#4C6B64] mt-1">
            Reads the table once. Large tables are sampled automatically.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mt-3">
        {CHIPS.map((c) => (
          <span key={c} className="text-xs text-[#0B4F43] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">
            {c}
          </span>
        ))}
      </div>

      <ScanLine target={msg.target} className="mt-3" />

      <div className="flex flex-wrap gap-2 mt-4">
        <button onClick={() => onYes(msg)} className={BTN_PRIMARY}>
          <IconCheck size={16} stroke={2.2} />
          Yes, check now
        </button>
        <button onClick={() => onNo(msg)} className={BTN}>
          Not now
        </button>
      </div>
    </div>
  )
}

function QualityCard({ msg, onPreview, onLoadAnother, onFullScan, onOpenTable }) {
  if (msg.status === 'loading') {
    return (
      <div className={CARD + ' px-4 py-3 w-full flex items-start gap-3'}>
        <Spinner />
        <div>
          <p className="text-sm text-[#0B3B34]">Checking data quality...</p>
          <p className="text-xs text-[#4C6B64] mt-0.5">Large tables are sampled automatically.</p>
        </div>
      </div>
    )
  }

  if (msg.status === 'error') {
    return (
      <div className={CARD + ' px-4 py-3 w-full'}>
        <p className="text-sm text-red-800">
          {(msg.content && msg.content.message) || 'Could not check data quality.'}
        </p>
        <button onClick={onLoadAnother} className={BTN + ' mt-3'}>
          Load another file
        </button>
      </div>
    )
  }

  // Agar backend purana ho to bhi card crash na kare
  const q = { checks: [], columns: [], issues: [], ...msg.content }

  return (
    <div className={CARD + ' w-full overflow-hidden'}>
      <div className="px-4 py-3 border-b border-[#E3EEEA]">
        <p className="text-sm font-medium text-[#0B3B34]">Data quality</p>
        <p className="text-xs text-[#4C6B64] mt-0.5 break-all">{q.table}</p>
      </div>

      <div className="px-4 py-4 bg-[#F2F8F6]">
        <QualityView
          q={q}
          onFullScan={() => onFullScan && onFullScan(msg)}
          scanning={Boolean(msg.scanning)}
          scanError={msg.scanError || ''}
        />
      </div>

      <div className="px-4 py-3 border-t border-[#E3EEEA] flex flex-wrap gap-2">
        <button onClick={onPreview} disabled={msg.previewRequested} className={BTN}>
          Preview rows
        </button>
        {onOpenTable && (
          <button onClick={() => onOpenTable(msg)} className={BTN}>
            Open in Projects
          </button>
        )}
        <button onClick={onLoadAnother} className={BTN}>
          Load another file
        </button>
      </div>
    </div>
  )
}

function PreviewCard({ msg }) {
  if (msg.status === 'loading') {
    return (
      <div className={CARD + ' px-4 py-3 w-full flex items-center gap-3'}>
        <Spinner />
        <p className="text-sm text-[#0B3B34]">Loading rows...</p>
      </div>
    )
  }

  if (msg.status === 'error') {
    return (
      <div className={CARD + ' px-4 py-3 w-full'}>
        <p className="text-sm text-red-800">
          {(msg.content && msg.content.message) || 'Could not load the preview.'}
        </p>
      </div>
    )
  }

  const { columns, rows } = msg.content

  return (
    <div className={CARD + ' w-full overflow-hidden'}>
      <div className="px-4 py-3 border-b border-[#E3EEEA] flex items-center justify-between">
        <p className="text-sm font-medium text-[#0B3B34]">Preview</p>
        <p className="text-sm text-[#4C6B64]">
          {rows.length === 0 ? 'No rows' : 'First ' + rows.length + (rows.length === 1 ? ' row' : ' rows')}
        </p>
      </div>
      <PreviewTable columns={columns} rows={rows} />
    </div>
  )
}

function MessageBubble({
  msg,
  onOpenSetup,
  onPreview,
  onLoadAnother,
  onFullScan,
  onOpenTable,
  onAskYes = noop,
  onAskNo = noop
}) {
  if (msg.type === 'user-task' || msg.type === 'user-answer') {
    return (
      <div className="bg-[#0F5E55] text-white text-sm rounded-2xl rounded-br-sm px-4 py-3 ml-auto max-w-md w-fit shadow-[0_1px_2px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.12)]">
        {msg.content}
      </div>
    )
  }

  if (msg.type === 'agent-setup') {
    return (
      <div className={CARD + ' px-4 py-3 max-w-lg'}>
        <p className="text-sm text-[#0B3B34]">Tell me where your data is and where to save it.</p>
        <button onClick={onOpenSetup} className={BTN + ' mt-3'}>
          Set up
        </button>
      </div>
    )
  }

  if (msg.type === 'agent-result') {
    const r = msg.content
    return (
      <div className={CARD + ' px-4 py-3 max-w-lg'}>
        <p className={r.ok ? 'text-sm font-medium text-[#0F766E]' : 'text-sm font-medium text-red-800'}>
          {r.message || 'Something went wrong. Check the backend terminal.'}
        </p>
        {r.ok && (
          <p className="text-xs text-[#4C6B64] mt-1.5">
            {r.table} · {r.rows} rows
          </p>
        )}
      </div>
    )
  }

  if (msg.type === 'agent-ask') {
    return <AskCard msg={msg} onYes={onAskYes} onNo={onAskNo} />
  }

  if (msg.type === 'agent-quality') {
    return (
      <QualityCard
        msg={msg}
        onPreview={onPreview}
        onLoadAnother={onLoadAnother}
        onFullScan={onFullScan}
        onOpenTable={onOpenTable}
      />
    )
  }

  if (msg.type === 'agent-preview') {
    return <PreviewCard msg={msg} />
  }

  return null
}

export default MessageBubble