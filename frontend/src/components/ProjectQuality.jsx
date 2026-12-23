import { useEffect, useState } from 'react'
import { IconCheck } from '@tabler/icons-react'
import ProjectReport from './ProjectReport.jsx'
import {
  AskCard,
  DetailPanel,
  FactRows,
  ListRow,
  MasterDetail,
  Progress,
  SkippedNote
} from './JourneyParts.jsx'
import {
  Bar,
  BTN_OUTLINE,
  BTN_PRIMARY,
  CARD,
  EmptyNote,
  ErrorBox,
  Loading,
  Spinner,
  VerdictBox,
  fmt,
  percent,
  plural
} from './ProjectParts.jsx'
import { checkOf, findingsOf, whyOf } from '../qualityJourney.jsx'

// Project ki quality ka shuruaati haal. useProjects.jsx har project ke liye isi shakal ka haal rakhta hai.
export const EMPTY_QUALITY = { phase: 'idle', order: [], rows: {}, limit: 20, stopped: false }

const noop = () => {}

const rowsText = (q) => fmt(q.rows) + (q.rows === 1 ? ' row' : ' rows') + (q.sampled ? ' · sample' : '')

// Natija aane ke baad agar user Check qadam par wapas aaye
function CheckedCard({ checked, total, onCheck }) {
  return (
    <div className={CARD + ' px-4 py-4 flex items-center gap-3 max-w-xl'}>
      <span className="w-10 h-10 shrink-0 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
        <IconCheck size={20} stroke={2.2} />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#0B3B34]">Quality was checked</p>
        <p className="text-sm text-[#4C6B64] mt-0.5">
          {checked} of {total} {total === 1 ? 'table' : 'tables'} checked
        </p>
      </div>
      <button onClick={onCheck} className={BTN_OUTLINE + ' ml-auto'}>
        Check again
      </button>
    </div>
  )
}

// Daayen taraf: chuni hui table ki tafseel
function TableDetailPanel({ name, entry, result, running, onOpenTable }) {
  const openButton = (
    <button onClick={() => onOpenTable(name)} className={BTN_OUTLINE}>
      Open table →
    </button>
  )

  if (result) {
    const q = result.q
    const f = result.findings
    return (
      <DetailPanel
        title={name}
        subtitle={rowsText(q) + ' · ' + fmt(q.column_count) + ' columns'}
        right={openButton}
      >
        {f.length === 0 ? (
          <p className="text-sm text-[#0B4F43]">No problems found in this table.</p>
        ) : (
          <div className="space-y-5 divide-y divide-[#E3EEEA]">
            {f.map((item, i) => (
              <div key={item.id} className={i === 0 ? '' : 'pt-5'}>
                <p className="text-sm font-medium text-[#0B3B34] mb-3">{item.title}</p>
                <FactRows
                  rows={[
                    { label: 'What we found', value: item.detail },
                    { label: 'Why it matters', value: whyOf(item.id) },
                    { label: 'What to check', value: checkOf(item.id) }
                  ]}
                />
              </div>
            ))}
          </div>
        )}
      </DetailPanel>
    )
  }

  let text = running ? 'Waiting for its turn.' : 'This table was not checked.'
  let tone = 'text-[#4C6B64]'
  if (entry && entry.status === 'running') {
    text = 'Checking this table now...'
  }
  if (entry && entry.status === 'error') {
    text = entry.message || 'Could not check this table.'
    tone = 'text-red-800'
  }

  return (
    <DetailPanel title={name} right={openButton}>
      <p className={'text-sm ' + tone}>{text}</p>
    </DetailPanel>
  )
}

function ProjectQuality({ project, tables, state, onCheck, onSkip, onStop, onOpenTable, onRetryTables }) {
  const q = state || EMPTY_QUALITY
  const phase = q.phase
  const running = phase === 'running'
  const finished = phase === 'done'

  // Pehle se natija ya chalta hua kaam ho to seedha Results par
  const [pick, setPick] = useState(() => (phase === 'running' || phase === 'done' ? 1 : 0))
  const [pickName, setPickName] = useState(null)

  // Check shuru hote hi Results qadam par chale jaate hain
  useEffect(() => {
    if (phase === 'running') setPick(1)
  }, [phase])

  const list = tables && Array.isArray(tables.tables) ? tables.tables : []

  if (!tables || tables.status === 'idle' || tables.status === 'loading') {
    return <Loading text="Loading tables..." />
  }
  if (tables.status === 'error') {
    return <ErrorBox message={tables.message || 'Could not load tables.'} onRetry={onRetryTables} />
  }
  if (list.length === 0) {
    return <EmptyNote text="There are no tables in this project yet. Use Load data to create one." />
  }

  // Kaun sa qadam dikhana hai
  let step
  if (phase === 'idle' || phase === 'skipped') step = 0
  else if (running) step = 1
  else step = pick

  const order = q.order || []
  const rows = q.rows || {}

  const doneCount = order.filter((n) => rows[n] && (rows[n].status === 'ready' || rows[n].status === 'error')).length
  const results = order
    .filter((n) => rows[n] && rows[n].status === 'ready' && rows[n].data)
    .map((n) => ({ name: n, q: rows[n].data, findings: findingsOf(rows[n].data) }))
  const flagged = results.filter((r) => r.findings.length > 0)
  const failed = order.filter((n) => rows[n] && rows[n].status === 'error')
  const totalRows = results.reduce((sum, r) => sum + (r.q.rows || 0), 0)
  const totalProblems = flagged.reduce((sum, r) => sum + r.findings.length, 0)
  const sampled = results.some((r) => r.q.sampled)

  const chosenName =
    pickName && order.includes(pickName) ? pickName : flagged.length > 0 ? flagged[0].name : order[0] || null
  const chosenEntry = chosenName ? rows[chosenName] : null
  const chosenResult = results.find((r) => r.name === chosenName) || null

  const askText =
    list.length > q.limit
      ? 'Checks the first ' + q.limit + ' of ' + list.length + ' tables. Large tables are sampled automatically.'
      : 'Checks every table in this project. Large tables are sampled automatically.'

  // Qadam 1: Check
  let body = null
  if (step === 0) {
    if (phase === 'skipped') {
      body = <SkippedNote onCheck={onCheck} />
    } else if (finished) {
      body = <CheckedCard checked={doneCount} total={list.length} onCheck={onCheck} />
    } else {
      body = (
        <AskCard
          title={'Check data quality for ' + project.schema + '?'}
          text={askText}
          onCheck={onCheck}
          onSkip={onSkip}
        />
      )
    }
  }

  // Qadam 2: Results
  if (step === 1) {
    let verdict = null
    if (finished) {
      if (results.length === 0) {
        verdict = <VerdictBox tone="warn" title="No table could be checked" lines={[]} pill="" />
      } else if (flagged.length === 0 && failed.length === 0) {
        verdict = (
          <VerdictBox
            tone="good"
            title="No problems found"
            lines={[plural(results.length, 'table', 'tables') + ' checked']}
            pill={results.length + ' checked'}
          />
        )
      } else {
        const title =
          flagged.length === 0
            ? 'Some tables could not be checked'
            : flagged.length === 1
            ? '1 table to look at'
            : flagged.length + ' tables to look at'
        const lines = flagged
          .slice(0, 3)
          .map((r) => r.name + ': ' + plural(r.findings.length, 'thing', 'things') + ' to look at')
        if (flagged.length > 3) lines.push('and ' + (flagged.length - 3) + ' more')
        if (failed.length > 0) lines.push(plural(failed.length, 'table', 'tables') + ' could not be checked')
        verdict = <VerdictBox tone="warn" title={title} lines={lines} pill={results.length + ' checked'} />
      }
    }

    const problemClass = totalProblems > 0 ? 'text-sm font-medium text-[#9A5B0B]' : 'text-sm text-[#0B3B34]'

    const listRows = order.map((name) => {
      const e = rows[name]
      let pill = running ? 'Waiting' : 'Not checked'
      let tone = 'wait'
      let meta = ''
      if (e && e.status === 'ready' && e.data) {
        const f = findingsOf(e.data)
        meta = rowsText(e.data)
        pill = f.length > 0 ? f.length + ' to look at' : 'No problems'
        tone = f.length > 0 ? 'warn' : 'ok'
      } else if (e && e.status === 'running') {
        pill = 'Checking'
        tone = 'run'
      } else if (e && e.status === 'error') {
        pill = 'Could not check'
        tone = 'err'
        meta = e.message || ''
      }
      return (
        <ListRow
          key={name}
          title={name}
          meta={meta}
          pill={pill}
          tone={tone}
          selected={chosenName === name}
          onClick={() => setPickName(name)}
        />
      )
    })

    body = (
      <div className="space-y-5">
        {running && (
          <div className={CARD + ' px-4 py-4 max-w-3xl'}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Spinner />
                <p className="text-sm text-[#0B3B34]">
                  Checking tables... {doneCount} of {order.length}
                </p>
              </div>
              <button onClick={onStop} className={BTN_OUTLINE}>
                Stop
              </button>
            </div>
            <Bar value={percent(doneCount, order.length)} />
          </div>
        )}

        {verdict}

        {finished && q.stopped && (
          <p className="text-sm text-[#4C6B64]">
            Stopped after {doneCount} of {order.length} tables.
          </p>
        )}

        {finished && results.length > 0 && (
          <div className={CARD + ' px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-1'}>
            <span className="text-sm text-[#0B3B34]">
              {results.length} of {list.length} {list.length === 1 ? 'table' : 'tables'} checked
            </span>
            <span className="text-sm text-[#0B3B34]">{fmt(totalRows)} rows</span>
            <span className={problemClass}>{plural(totalProblems, 'problem', 'problems')}</span>
          </div>
        )}

        <MasterDetail
          title="Tables"
          count={order.length}
          list={listRows}
          detail={
            chosenName ? (
              <TableDetailPanel
                name={chosenName}
                entry={chosenEntry}
                result={chosenResult}
                running={running}
                onOpenTable={onOpenTable}
              />
            ) : null
          }
        />

        <div className="space-y-1">
          {list.length > order.length && !q.stopped && (
            <p className="text-xs text-[#4C6B64]">
              Checked the first {order.length} of {list.length} tables.
            </p>
          )}
          {sampled && (
            <p className="text-xs text-[#4C6B64]">
              Large tables were sampled. Open a table to run a full scan for exact duplicates.
            </p>
          )}
        </div>
      </div>
    )
  }

  // Qadam 3: Report
  if (step === 2) {
    body = (
      <ProjectReport
        project={project}
        tables={list}
        rows={rows}
        order={order}
        stopped={Boolean(q.stopped)}
        onBack={() => setPick(1)}
      />
    )
  }

  return (
    <div className="space-y-5">
      <Progress step={step} ready={finished} onGo={setPick} />

      {body}

      {step === 0 && finished && (
        <div className="flex gap-2">
          <button onClick={() => setPick(1)} className={BTN_PRIMARY}>
            See results →
          </button>
        </div>
      )}

      {step === 1 && finished && (
        <div className="flex items-center gap-2">
          <button onClick={() => setPick(0)} className={BTN_OUTLINE}>
            ← Back
          </button>
          <button onClick={() => setPick(2)} className={BTN_PRIMARY}>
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

export default ProjectQuality