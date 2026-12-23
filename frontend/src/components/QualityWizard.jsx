import { useEffect, useState } from 'react'
import { IconCheck } from '@tabler/icons-react'
import QualityReport from './QualityReport.jsx'
import {
  AskCard,
  ChecksCard,
  FactRows,
  GlanceCard,
  Pill,
  Progress,
  SkippedNote,
  ToggleRow
} from './JourneyParts.jsx'
import { BTN_OUTLINE, BTN_PRIMARY, CARD, ErrorBox, Loading, VerdictBox, fmt } from './ProjectParts.jsx'
import { checkOf, findingsOf, whyOf } from '../qualityJourney.jsx'

const noop = () => {}

// Natija aane ke baad agar user Check qadam par wapas aaye
function CheckedCard({ q, onCheck }) {
  const n = findingsOf(q).length
  const checked = q.scanned_rows !== undefined && q.scanned_rows !== null ? q.scanned_rows : q.rows
  const outcome = n === 0 ? 'no problems found' : n === 1 ? '1 thing to look at' : n + ' things to look at'
  return (
    <div className={CARD + ' px-4 py-4 flex items-center gap-3'}>
      <span className="w-10 h-10 shrink-0 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
        <IconCheck size={20} stroke={2.2} />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#0B3B34]">Quality was checked</p>
        <p className="text-sm text-[#4C6B64] mt-0.5">
          {fmt(checked)} {checked === 1 ? 'row' : 'rows'} checked · {outcome}
        </p>
      </div>
      <button onClick={onCheck} className={BTN_OUTLINE + ' ml-auto'}>
        Check again
      </button>
    </div>
  )
}

// Sample par chalne ka note aur "Run full scan" ka button
function SampleNote({ q, scanning, scanError, onFullScan }) {
  return (
    <div className={CARD + ' px-4 py-3'}>
      <p className="text-sm text-[#0B3B34]">
        Based on a random sample of {fmt(q.scanned_rows)} of {fmt(q.rows)} rows. Duplicate rows and exact unique
        counts need a full scan.
      </p>
      <div className="mt-3 flex items-center gap-3 flex-wrap">
        <button
          onClick={onFullScan}
          disabled={scanning}
          className="flex items-center gap-2 text-sm font-medium text-white bg-[#0F5E55] hover:bg-[#0B4F43] rounded-full px-4 py-1.5 transition disabled:opacity-60"
        >
          {scanning && <span className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />}
          {scanning ? 'Scanning all rows...' : 'Run full scan'}
        </button>
        <span className="text-xs text-[#4C6B64]">Can take a few minutes on large tables.</span>
      </div>
      {scanError && <p className="text-sm text-red-700 mt-3">{scanError}</p>}
    </div>
  )
}

// Masle wali halat: har masla apne naam, "What we found / Why it matters / What to check" ke saath,
// neeche baaki checks ek patti ke peeche band
function FindingsCard({ findings, checks }) {
  const [open, setOpen] = useState(false)

  const ids = findings.map((f) => f.id)
  const others = checks.filter((c) => !ids.includes(c.id))
  const allPass = others.length > 0 && others.every((c) => c.status === 'pass')
  const closedText =
    others.length + ' other ' + (others.length === 1 ? 'check' : 'checks') + (allPass ? ' passed' : '') + ' · Show'

  return (
    <div className="space-y-4">
      <div className={CARD + ' overflow-hidden'}>
        <div className="divide-y divide-[#E3EEEA]">
          {findings.map((f) => {
            const note = f.id === 'outliers'
            return (
              <div key={f.id} className="px-5 py-4">
                <div className="flex items-center gap-3 mb-3">
                  <h3 className="text-base font-medium text-[#0B3B34] min-w-0 flex-1">{f.title}</h3>
                  <Pill tone={note ? 'note' : 'warn'}>{note ? 'Note' : 'To look at'}</Pill>
                </div>
                <FactRows
                  rows={[
                    { label: 'What we found', value: f.detail },
                    { label: 'Why it matters', value: whyOf(f.id) },
                    { label: 'What to check', value: checkOf(f.id) }
                  ]}
                />
              </div>
            )
          })}
        </div>
        {others.length > 0 && (
          <ToggleRow
            open={open}
            onToggle={() => setOpen(!open)}
            closedText={closedText}
            openText="Hide all checks"
          />
        )}
      </div>

      {open && <ChecksCard checks={checks} />}
    </div>
  )
}

// Qadam 2: upar jawab, neeche baayen taraf checks ya masle, daayen taraf table ki ek nazar
function Results({ q, findings, scanning, scanError, onFullScan, onSeeColumns }) {
  const checks = q.checks || []
  const passed = q.summary ? q.summary.passed || 0 : 0
  const pill = passed > 0 ? passed + ' passed' : ''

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

  let left = null
  if (findings.length > 0) {
    left = <FindingsCard findings={findings} checks={checks} />
  } else if (checks.length > 0 && q.rows !== 0) {
    left = <ChecksCard checks={checks} />
  }

  const glance = <GlanceCard q={q} onSeeAll={onSeeColumns} />

  return (
    <div className="space-y-5">
      {q.sampled && <SampleNote q={q} scanning={scanning} scanError={scanError} onFullScan={onFullScan} />}

      {verdict}

      {left ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)] gap-4 items-start">
          <div className="min-w-0">{left}</div>
          <div className="min-w-0">{glance}</div>
        </div>
      ) : (
        glance
      )}
    </div>
  )
}

function QualityWizard({
  target,
  quality,
  scanning = false,
  scanError = '',
  onCheck = noop,
  onSkip = noop,
  onFullScan = noop
}) {
  const status = quality ? quality.status : 'idle'
  const ready = status === 'ready' && Boolean(quality && quality.data)
  const [pick, setPick] = useState(0)
  const [reportTab, setReportTab] = useState('overview')

  // Natija aate hi (ya doosri table kholne par) Results qadam par chale jaate hain
  useEffect(() => {
    if (ready) setPick(1)
  }, [ready, target.catalog, target.schema, target.table])

  // Natija na ho to hamesha pehla qadam
  const step = ready ? pick : 0
  const q = ready ? quality.data : null
  const findings = ready ? findingsOf(q) : []

  const openReport = (tab) => {
    setReportTab(tab)
    setPick(2)
  }

  let body = null
  if (step === 0) {
    if (status === 'loading') {
      body = <Loading text="Checking data quality..." />
    } else if (status === 'error') {
      body = <ErrorBox message={quality.message || 'Could not check data quality.'} onRetry={onCheck} />
    } else if (status === 'skipped') {
      body = <SkippedNote onCheck={onCheck} />
    } else if (ready) {
      body = <CheckedCard q={q} onCheck={onCheck} />
    } else {
      body = (
        <AskCard
          title={'Check data quality for ' + target.table + '?'}
          text="Reads the table once. Large tables are sampled automatically."
          target={target}
          onCheck={onCheck}
          onSkip={onSkip}
        />
      )
    }
  } else if (step === 1) {
    body = (
      <Results
        q={q}
        findings={findings}
        scanning={scanning}
        scanError={scanError}
        onFullScan={onFullScan}
        onSeeColumns={() => openReport('columns')}
      />
    )
  } else {
    body = <QualityReport target={target} q={q} initialTab={reportTab} onBack={() => setPick(1)} />
  }

  return (
    <div className="space-y-5">
      <Progress step={step} ready={ready} onGo={setPick} />

      {body}

      {step === 0 && ready && (
        <div className="flex gap-2">
          <button onClick={() => setPick(1)} className={BTN_PRIMARY}>
            See results →
          </button>
        </div>
      )}

      {step === 1 && (
        <div className="flex items-center gap-2">
          <button onClick={() => setPick(0)} className={BTN_OUTLINE}>
            ← Back
          </button>
          <button onClick={() => openReport('overview')} className={BTN_PRIMARY}>
            View full report →
          </button>
          <button
            onClick={onCheck}
            className="ml-auto text-sm text-[#0F766E] hover:text-[#0B4F43] underline underline-offset-2"
          >
            Check again
          </button>
        </div>
      )}
    </div>
  )
}

export default QualityWizard