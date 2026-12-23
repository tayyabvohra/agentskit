import { useState } from 'react'
import { IconDownload } from '@tabler/icons-react'
import { BTN_OUTLINE, BTN_PRIMARY, CARD, VerdictBox, fmt, plural } from './ProjectParts.jsx'
import { FactRows, Pill } from './JourneyParts.jsx'
import { checkOf, findingsOf, whyOf } from '../qualityJourney.jsx'

const rowsText = (q) => fmt(q.rows) + (q.rows === 1 ? ' row' : ' rows') + (q.sampled ? ' · sample' : '')

// Project ki checked tables ka hisaab. Screen aur download dono isi se banate hain.
function summarize(tables, rows, order) {
  const names = (tables || []).map((t) => t.name)
  const tried = order || []
  const checked = tried.filter((n) => rows[n] && rows[n].status === 'ready' && rows[n].data)
  const failed = tried.filter((n) => rows[n] && rows[n].status === 'error')
  const notChecked = names.filter((n) => !checked.includes(n) && !failed.includes(n))
  const results = checked.map((n) => ({ name: n, q: rows[n].data, findings: findingsOf(rows[n].data) }))
  const flagged = results.filter((r) => r.findings.length > 0)
  const clean = results.filter((r) => r.findings.length === 0)
  const totalRows = results.reduce((sum, r) => sum + (r.q.rows || 0), 0)
  const totalProblems = flagged.reduce((sum, r) => sum + r.findings.length, 0)
  return { names, checked, failed, notChecked, results, flagged, clean, totalRows, totalProblems }
}

function resultLine(s) {
  if (s.checked.length === 0) return 'no table could be checked'
  if (s.flagged.length === 0 && s.failed.length === 0) return 'no problems found'
  if (s.flagged.length === 0) return 'some tables could not be checked'
  return plural(s.flagged.length, 'table', 'tables') + ' to look at'
}

// Poori report ko Markdown text mein badalta hai (download ke liye)
function projectMarkdown(project, rows, summary, stopped) {
  const s = summary
  const out = []

  out.push('# Data quality report: ' + project.name)
  out.push('')
  out.push('Generated: ' + new Date().toLocaleString())
  out.push('')
  out.push('## Summary')
  out.push('')
  out.push('- Result: ' + resultLine(s))
  out.push('- Tables checked: ' + s.checked.length + ' of ' + s.names.length)
  out.push('- Rows: ' + s.totalRows)
  out.push('- Problems: ' + s.totalProblems)
  if (stopped) out.push('- The check was stopped before all tables were done')
  out.push('')

  if (s.flagged.length > 0) {
    out.push('## Tables to look at')
    out.push('')
    s.flagged.forEach((r) => {
      out.push('### ' + r.name)
      out.push('')
      out.push('Rows: ' + rowsText(r.q))
      out.push('')
      r.findings.forEach((f) => {
        out.push('#### ' + f.title)
        out.push('')
        out.push(f.detail)
        out.push('')
        out.push('- Why it matters: ' + whyOf(f.id))
        out.push('- What to check: ' + checkOf(f.id))
        out.push('')
      })
    })
  }

  if (s.clean.length > 0) {
    out.push('## Tables with no problems')
    out.push('')
    s.clean.forEach((r) => out.push('- ' + r.name + ' (' + rowsText(r.q) + ')'))
    out.push('')
  }

  if (s.failed.length > 0) {
    out.push('## Tables that could not be checked')
    out.push('')
    s.failed.forEach((n) => out.push('- ' + n + ': ' + ((rows[n] && rows[n].message) || 'unknown error')))
    out.push('')
  }

  if (s.notChecked.length > 0) {
    out.push('## Tables not checked')
    out.push('')
    s.notChecked.forEach((n) => out.push('- ' + n))
    out.push('')
  }

  return out.join('\n')
}

function ProjectReport({ project, tables, rows, order, stopped = false, onBack }) {
  // Report banne ka waqt ek baar tay ho jata hai, dobara draw hone par nahi badalta
  const [generated] = useState(() => new Date())

  const map = rows || {}
  const s = summarize(tables, map, order)

  const download = () => {
    const text = projectMarkdown(project, map, s, stopped)
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'quality-report-' + project.schema + '-' + generated.toISOString().slice(0, 10) + '.md'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  // Jawab ka box
  let verdict
  if (s.checked.length === 0) {
    verdict = <VerdictBox tone="warn" title="No table could be checked" lines={[]} pill="" />
  } else if (s.flagged.length === 0 && s.failed.length === 0) {
    verdict = (
      <VerdictBox
        tone="good"
        title="No problems found"
        lines={[plural(s.checked.length, 'table', 'tables') + ' checked']}
        pill={s.checked.length + ' checked'}
      />
    )
  } else {
    const title =
      s.flagged.length === 0
        ? 'Some tables could not be checked'
        : s.flagged.length === 1
        ? '1 table to look at'
        : s.flagged.length + ' tables to look at'
    const lines = s.flagged
      .slice(0, 3)
      .map((r) => r.name + ': ' + plural(r.findings.length, 'thing', 'things') + ' to look at')
    if (s.flagged.length > 3) lines.push('and ' + (s.flagged.length - 3) + ' more')
    if (s.failed.length > 0) lines.push(plural(s.failed.length, 'table', 'tables') + ' could not be checked')
    verdict = <VerdictBox tone="warn" title={title} lines={lines} pill={s.checked.length + ' checked'} />
  }

  const problemClass =
    s.totalProblems > 0 ? 'text-sm font-medium text-[#9A5B0B]' : 'text-sm text-[#0B3B34]'

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Naam aur waqt */}
      <div>
        <h2 className="text-base font-medium text-[#0B3B34]">Full report</h2>
        <p className="text-xs text-[#4C6B64] mt-0.5 break-all">{project.name}</p>
        <p className="text-xs text-[#4C6B64] mt-0.5">Generated {generated.toLocaleString()}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button onClick={download} className={BTN_PRIMARY}>
          <IconDownload size={16} stroke={2} />
          Download report
        </button>
        {onBack && (
          <button onClick={onBack} className={BTN_OUTLINE}>
            Back to results
          </button>
        )}
      </div>

      {verdict}

      {stopped && (
        <p className="text-sm text-[#4C6B64]">The check was stopped before all tables were done.</p>
      )}

      <div className={CARD + ' px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-1'}>
        <span className="text-sm text-[#0B3B34]">
          {s.checked.length} of {s.names.length} {s.names.length === 1 ? 'table' : 'tables'} checked
        </span>
        <span className="text-sm text-[#0B3B34]">{fmt(s.totalRows)} rows</span>
        <span className={problemClass}>{plural(s.totalProblems, 'problem', 'problems')}</span>
      </div>

      {/* Masle wali tables, har masla poori tafseel ke saath */}
      {s.flagged.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm font-medium text-[#0B3B34]">Tables to look at ({s.flagged.length})</p>
          {s.flagged.map((r) => (
            <div key={r.name} className={CARD + ' overflow-hidden'}>
              <div className="px-5 py-3 border-b border-[#E3EEEA] flex items-center gap-3">
                <p className="text-sm font-medium text-[#0B3B34] flex-1 min-w-0 truncate" title={r.name}>
                  {r.name}
                </p>
                <span className="text-xs text-[#4C6B64] shrink-0">{rowsText(r.q)}</span>
                <Pill tone="warn">{r.findings.length + ' to look at'}</Pill>
              </div>
              <div className="divide-y divide-[#E3EEEA]">
                {r.findings.map((f) => (
                  <div key={f.id} className="px-5 py-4">
                    <p className="text-sm font-medium text-[#0B3B34] mb-3">{f.title}</p>
                    <FactRows
                      rows={[
                        { label: 'What we found', value: f.detail },
                        { label: 'Why it matters', value: whyOf(f.id) },
                        { label: 'What to check', value: checkOf(f.id) }
                      ]}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Jin tables mein masla nahi */}
      {s.clean.length > 0 && (
        <div>
          <p className="text-sm font-medium text-[#0B3B34] mb-2">No problems ({s.clean.length})</p>
          <div className={CARD + ' divide-y divide-[#E3EEEA] overflow-hidden'}>
            {s.clean.map((r) => (
              <div key={r.name} className="px-5 py-3 flex items-center gap-3">
                <p className="text-sm font-medium text-[#0B3B34] flex-1 min-w-0 truncate" title={r.name}>
                  {r.name}
                </p>
                <span className="text-xs text-[#4C6B64] shrink-0">{rowsText(r.q)}</span>
                <Pill tone="ok">No problems</Pill>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Jo tables check nahi ho sakin */}
      {s.failed.length > 0 && (
        <div>
          <p className="text-sm font-medium text-[#0B3B34] mb-2">Could not be checked ({s.failed.length})</p>
          <div className={CARD + ' divide-y divide-[#E3EEEA] overflow-hidden'}>
            {s.failed.map((n) => (
              <div key={n} className="px-5 py-3">
                <p className="text-sm font-medium text-[#0B3B34] break-all">{n}</p>
                <p className="text-xs text-red-800 mt-0.5">
                  {(map[n] && map[n].message) || 'Could not check this table.'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Jo tables check hi nahi hui (Stop ke baad ya 20 se zyada) */}
      {s.notChecked.length > 0 && (
        <p className="text-xs text-[#4C6B64]">
          Not checked ({s.notChecked.length}):{' '}
          {s.notChecked.slice(0, 8).join(', ') + (s.notChecked.length > 8 ? ' and more' : '')}
        </p>
      )}
    </div>
  )
}

export default ProjectReport