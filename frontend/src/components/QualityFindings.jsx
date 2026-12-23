import { useState } from 'react'
import { IconChevronDown } from '@tabler/icons-react'
import { CARD } from './ProjectParts.jsx'
import { checkOf, whyOf } from '../qualityJourney.jsx'

function Row({ label, children }) {
  return (
    <>
      <dt className="text-xs text-[#4C6B64] pt-0.5">{label}</dt>
      <dd className="text-sm text-[#0B3B34] leading-relaxed">{children}</dd>
    </>
  )
}

// Ek masla. Band hone par sirf naam, kholne par uski poori tafseel.
function Finding({ finding, open, onToggle }) {
  const note = finding.id === 'outliers'
  const pill = note
    ? 'shrink-0 text-xs text-[#4C6B64] bg-[#EEF2F1] rounded-full px-2.5 py-0.5'
    : 'shrink-0 text-xs text-[#7A4A08] bg-[#FBE3BC] rounded-full px-2.5 py-0.5'
  const arrow = open
    ? 'text-[#4C6B64] shrink-0 transition-transform rotate-180'
    : 'text-[#4C6B64] shrink-0 transition-transform'

  return (
    <div className={CARD + ' overflow-hidden'}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[#F2F8F6] transition"
      >
        <span className="text-sm font-medium text-[#0B3B34] flex-1 min-w-0 truncate">{finding.title}</span>
        <span className={pill}>{note ? 'Note' : 'To look at'}</span>
        <IconChevronDown size={16} stroke={1.8} className={arrow} />
      </button>

      {open && (
        <div className="px-4 pb-4 pt-3 border-t border-[#E3EEEA]">
          <dl className="grid grid-cols-[110px_1fr] gap-x-4 gap-y-3">
            <Row label="What we found">{finding.detail}</Row>
            <Row label="Why it matters">{whyOf(finding.id)}</Row>
            <Row label="What to check">{checkOf(finding.id)}</Row>
          </dl>
        </div>
      )}
    </div>
  )
}

function QualityFindings({ findings, defaultOpen = true }) {
  const list = findings || []
  const [openIds, setOpenIds] = useState(() => (defaultOpen && list.length > 0 ? [list[0].id] : []))

  if (list.length === 0) return null

  const toggle = (id) =>
    setOpenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  return (
    <div>
      <p className="text-sm font-medium text-[#0B3B34] mb-2">Findings ({list.length})</p>
      <div className="space-y-2">
        {list.map((f) => (
          <Finding key={f.id} finding={f} open={openIds.includes(f.id)} onToggle={() => toggle(f.id)} />
        ))}
      </div>
    </div>
  )
}

export default QualityFindings