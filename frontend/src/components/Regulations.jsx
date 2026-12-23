import { useState } from 'react'
import { CARD } from './ProjectParts.jsx'
import { REGULATIONS, evaluateFramework } from '../tableChecks.jsx'
import { useAnswers } from '../AnswersContext.jsx'

const STATUS = {
  look: { pill: 'Look', tone: 'bg-[#FBE3BC] text-[#7A4A08]', dot: '!' },
  ok: { pill: 'OK', tone: 'bg-[#D9F2EA] text-[#0B4F43]', dot: '✓' },
  hand: { pill: 'By hand', tone: 'bg-[#EEF2F1] text-[#4C6B64]', dot: 'i' }
}

// Gintiyon wala card aur neeche checks ki list. Security tab isi ko istemal karta hai.
export function CheckList({ rows, counts }) {
  return (
    <div className="space-y-4">
      <div className={CARD + ' px-4 py-3 flex items-center gap-x-5 gap-y-1 flex-wrap text-sm text-[#0B3B34]'}>
        <span>
          <span className="font-medium text-[#9A5B0B]">{counts.look}</span> to look at
        </span>
        <span>
          <span className="font-medium">{counts.ok}</span> look fine
        </span>
        <span>
          <span className="font-medium">{counts.hand}</span> check by hand
        </span>
      </div>

      <div className={CARD + ' divide-y divide-[#E3EEEA]'}>
        {rows.map((r) => {
          const s = STATUS[r.status] || STATUS.hand
          return (
            <div key={r.id} className="flex gap-3 px-4 py-3">
              <span
                className={
                  'mt-0.5 w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[11px] font-medium ' +
                  s.tone
                }
              >
                {s.dot}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[#0B3B34]" title={r.why || undefined}>
                  {r.title}
                </p>
                <p className="text-sm text-[#4C6B64] break-words">{r.text}</p>
                {r.chips && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {r.chips.map((c) => (
                      <span key={c} className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded px-2 py-0.5">
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <span className={'self-start text-[11px] rounded-full px-2.5 py-0.5 whitespace-nowrap ' + s.tone}>
                {s.pill}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- Tayyari ki checklist ---------- */

// Har state ka rang, nishan aur lafz
const STATE = {
  met: { label: 'Met', tone: 'bg-[#D9F2EA] text-[#0B4F43]', dot: '✓' },
  notmet: { label: 'Not met', tone: 'bg-[#FBE3BC] text-[#7A4A08]', dot: '!' },
  open: { label: 'Waiting', tone: 'bg-[#EEF2F1] text-[#4C6B64]', dot: '?' },
  unknown: { label: 'Not known yet', tone: 'bg-[#EEF2F1] text-[#4C6B64]', dot: 'i' },
  na: { label: 'N/A', tone: 'bg-[#EEF2F1] text-[#4C6B64]', dot: '–' },
  info: { label: 'Hint', tone: 'bg-[#EEF2F1] text-[#4C6B64]', dot: 'i' }
}

const ANSWERS = [
  { value: 'yes', label: 'Yes', on: 'bg-[#0F5E55] text-white border-[#0F5E55]' },
  { value: 'no', label: 'No', on: 'bg-[#9A5B0B] text-white border-[#9A5B0B]' },
  { value: 'na', label: 'N/A', on: 'bg-[#4C6B64] text-white border-[#4C6B64]' }
]

const ANSWER_LABEL = { yes: 'Yes', no: 'No', na: 'N/A' }

const niceDate = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function Readiness({ counts, readiness }) {
  const total = readiness.total
  const metWidth = total ? (counts.met / total) * 100 : 0
  const notmetWidth = total ? (counts.notmet / total) * 100 : 0

  return (
    <div className={CARD + ' px-4 py-4 space-y-3'}>
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <p className="text-sm text-[#0B3B34]">
          <span className="text-xl font-medium">{counts.met}</span> of {total} met
        </p>
        <p className="text-sm text-[#4C6B64]">{readiness.percent}% ready</p>
      </div>

      <div className="h-2 rounded-full bg-[#E3EEEA] overflow-hidden flex" role="img" aria-label={readiness.percent + ' percent ready'}>
        <div className="h-full bg-[#0F766E]" style={{ width: metWidth + '%' }} />
        <div className="h-full bg-[#E0A84E]" style={{ width: notmetWidth + '%' }} />
      </div>

      <p className="text-sm text-[#4C6B64]">
        {counts.met} met · {counts.notmet} not met · {counts.open} waiting for your answer
        {counts.unknown > 0 ? ' · ' + counts.unknown + ' not known yet' : ''}
        {counts.na > 0 ? ' · ' + counts.na + ' N/A' : ''}
      </p>

      <p className="text-xs text-[#4C6B64]">A guide to what is ready and what still needs work. Not a certificate.</p>
    </div>
  )
}

function AnswerRow({ row, disabled, onPick }) {
  const s = STATE[row.state] || STATE.unknown
  const date = row.answer ? niceDate(row.answeredAt) : ''

  return (
    <div className="flex gap-3 px-4 py-3">
      <span
        className={
          'mt-0.5 w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[11px] font-medium ' + s.tone
        }
      >
        {s.dot}
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[#0B3B34]" title={row.why || undefined}>
          {row.title}
        </p>
        {row.text && <p className="text-sm text-[#4C6B64] break-words">{row.text}</p>}
        {row.chips && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {row.chips.map((c) => (
              <span key={c} className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded px-2 py-0.5">
                {c}
              </span>
            ))}
          </div>
        )}

        {row.canAnswer && (
          <div className="mt-2 space-y-2">
            <p className="text-sm text-[#0B3B34] break-words">{row.ask}</p>
            <div className="flex items-center gap-2 flex-wrap">
              {ANSWERS.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={row.answer === a.value}
                  title={row.answer === a.value ? 'Click again to clear this answer' : undefined}
                  onClick={() => onPick(row, a.value)}
                  className={
                    'text-xs px-3 py-1 rounded-full border transition disabled:opacity-50 disabled:cursor-not-allowed ' +
                    (row.answer === a.value
                      ? a.on
                      : 'bg-white text-[#0B3B34] border-[#D3E5DF] hover:border-[#0F766E]')
                  }
                >
                  {a.label}
                </button>
              ))}
              <span className="text-[11px] text-[#4C6B64] bg-[#EEF2F1] rounded-full px-2.5 py-0.5">
                {row.scope === 'org' ? 'All tables · answer once' : 'This table only'}
              </span>
            </div>
            {row.answer && (
              <p className="text-xs text-[#4C6B64]">
                You answered {ANSWER_LABEL[row.answer]}
                {date ? ' · ' + date : ''}
              </p>
            )}
          </div>
        )}
      </div>

      <span className={'self-start text-[11px] rounded-full px-2.5 py-0.5 whitespace-nowrap ' + s.tone}>{s.label}</span>
    </div>
  )
}

const CHIP = 'text-xs px-3 py-1 rounded-full border transition'

// Governance tab ka "Regulations" hissa: qanoon chuno, tayyari ki checklist dekho aur sawalon ke jawab do.
// target = { catalog, schema, table }
function Regulations({ data, quality, target }) {
  const frameworks = REGULATIONS.frameworks
  const [pick, setPick] = useState(frameworks[0].id)
  const framework = frameworks.find((f) => f.id === pick) || frameworks[0]

  const { answers, status, error, saveError, save, reload } = useAnswers(target)
  const result = evaluateFramework(framework, data, quality, answers)

  // Jawab load hone se pehle buttons band: warna purane jawab par galti se likh dete
  const ready = status === 'ready'

  const onPick = (row, value) => {
    // Wahi jawab dobara dabane se jawab hat jata hai
    save(framework.id, row.id, row.scope, row.answer === value ? '' : value)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {frameworks.map((f) => (
          <button
            key={f.id}
            onClick={() => setPick(f.id)}
            className={
              f.id === framework.id
                ? CHIP + ' bg-[#0F5E55] text-white border-[#0F5E55]'
                : CHIP + ' bg-white text-[#0B3B34] border-[#D3E5DF] hover:border-[#0F766E]'
            }
          >
            {f.name}
          </button>
        ))}
      </div>

      <div className="text-sm text-[#4C6B64] space-y-0.5">
        <p>
          <span className="text-[#0B3B34]">{framework.law}</span>
          {framework.regulator ? ' · ' + framework.regulator : ''}
        </p>
        <p>{framework.appliesTo}</p>
      </div>

      <Readiness counts={result.counts} readiness={result.readiness} />

      {status === 'loading' && <p className="text-xs text-[#4C6B64]">Loading your saved answers…</p>}
      {status === 'error' && (
        <p className="text-sm text-[#9A5B0B]">
          Your saved answers could not be loaded. {error}{' '}
          <button type="button" onClick={reload} className="underline hover:no-underline">
            Try again
          </button>
        </p>
      )}
      {saveError && <p className="text-sm text-[#9A5B0B]">{saveError}</p>}

      {result.groups.map((g) => (
        <div key={g.title} className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h4 className="text-sm font-medium text-[#0B3B34]">{g.title}</h4>
            {g.total > 0 && (
              <span className="text-xs text-[#4C6B64]">
                {g.met} of {g.total} met
              </span>
            )}
          </div>
          <div className={CARD + ' divide-y divide-[#E3EEEA]'}>
            {g.rows.map((r) => (
              <AnswerRow key={r.key} row={r} disabled={!ready} onPick={onPick} />
            ))}
          </div>
        </div>
      ))}

      <p className="text-xs text-[#4C6B64]">
        {REGULATIONS.note} Last reviewed {REGULATIONS.checked}. Sources: {REGULATIONS.sources.join(', ')}.
      </p>
    </div>
  )
}

export default Regulations