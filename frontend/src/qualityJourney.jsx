// Quality ke safar ke liye saanjhe alfaaz aur report ka hisaab. Yahan koi UI nahi hai.

export const STEPS = ['Check', 'Results', 'Report']

export const GROUPS = ['Completeness', 'Uniqueness', 'Validity', 'Freshness']

// Databricks ke apne banaye hue columns, jo user ke data ka hissa nahi hain
export const SYSTEM_COLUMNS = ['_rescued_data']

const NULL_WARN_PERCENT = 20

// Har masle ka matlab: ye kyun zaroori hai
const WHY = {
  empty: 'There is nothing to check or report on yet.',
  nulls: 'Empty values break totals, joins and filters.',
  blanks: 'Blank text looks filled in but carries no information, and can hide missing data.',
  duplicates: 'Repeated rows double-count totals and inflate row counts.',
  constants: 'A column with one value in every row adds nothing, and may point to a broken source.',
  num_text: 'Numbers stored as text cannot be added up or sorted correctly.',
  date_text: 'Dates stored as text sort like words and break date filters.',
  outliers: 'Values far from the rest can be typing mistakes, or real exceptions worth knowing about.',
  future: 'Dates in the future are usually mistakes and distort reports about recent data.'
}

// Har masle par dekhna kya hai (koi fix nahi, sirf jaanch)
const CHECK = {
  empty: 'Load a file into this table.',
  nulls: 'Find out at the source why these values are missing.',
  blanks: 'Check whether the blank text should be empty values (NULL) or filled in.',
  duplicates: 'Check whether the same file was loaded more than once, or whether the source repeats rows.',
  constants: 'Check the source. A column with one value may not be needed.',
  num_text: 'Check why the numbers are stored as text, and whether the column should be a number type.',
  date_text: 'Check why the dates are stored as text, and whether the column should be a date type.',
  outliers: 'Look at the highest and lowest values and confirm they are real.',
  future: 'Check where those dates come from.'
}

const DEFAULT_WHY = 'This can make the data less reliable.'
const DEFAULT_CHECK = 'Review the details and decide whether it needs attention.'

export const whyOf = (id) => WHY[id] || DEFAULT_WHY
export const checkOf = (id) => CHECK[id] || DEFAULT_CHECK

// Backend se aaye natije se Databricks ke apne columns (jaise _rescued_data) hata deta hai,
// aur ginti aur "empty values" ka hisaab un ke baghair dobara banata hai.
// Agar backend ki quality.py pehle hi unhein nikaal chuki ho to kuch nahi badalta.
export function cleanQuality(q) {
  if (!q || !Array.isArray(q.columns)) return q
  if (!q.columns.some((c) => SYSTEM_COLUMNS.includes(c.name))) return q

  const columns = q.columns.filter((c) => !SYSTEM_COLUMNS.includes(c.name))
  const scanned = q.scanned_rows !== undefined && q.scanned_rows !== null ? q.scanned_rows : q.rows
  const heavy = columns.filter((c) => c.null_percent >= NULL_WARN_PERCENT)

  const checks = (q.checks || []).map((c) => {
    if (c.id !== 'nulls') return c
    if (heavy.length === 0) {
      return { ...c, status: 'pass', detail: 'No column is more than ' + NULL_WARN_PERCENT + '% empty.' }
    }
    const parts = heavy.slice(0, 3).map((h) =>
      h.nulls === scanned ? h.name + ' is completely empty' : h.name + ' is ' + h.null_percent + '% empty'
    )
    const extra = heavy.length - 3
    return { ...c, status: 'warn', detail: parts.join(', ') + (extra > 0 ? ' and ' + extra + ' more' : '') + '.' }
  })

  const count = (status) => checks.filter((c) => c.status === status).length

  return {
    ...q,
    columns,
    column_count: columns.length,
    checks,
    summary: checks.length
      ? { passed: count('pass'), warnings: count('warn'), info: count('info'), skipped: count('skipped') }
      : q.summary,
    issues: checks.length ? checks.filter((c) => c.status === 'warn').map((c) => c.detail) : q.issues
  }
}

// Natije se masle nikalta hai: warn wale checks, extreme values ka note, aur khali table
export function findingsOf(q) {
  if (!q) return []
  if (q.rows === 0) {
    return [{ id: 'empty', title: 'The table is empty', detail: 'There are no rows in this table yet.' }]
  }
  const checks = q.checks || []
  if (checks.length) {
    return checks
      .filter((c) => c.status === 'warn' || (c.id === 'outliers' && c.status === 'info'))
      .map((c) => ({ id: c.id, title: c.title, detail: c.detail }))
  }
  // Purane backend ke liye
  return (q.issues || []).map((s, i) => ({ id: 'issue-' + i, title: 'Issue', detail: s }))
}

const STATUS_WORD = { pass: 'OK', warn: 'Look', info: 'Note', skipped: 'Skipped' }
export const statusWord = (s) => STATUS_WORD[s] || s

const cell = (v) => String(v === null || v === undefined ? '' : v).replace(/\|/g, '\\|')

// Poori report ko Markdown text mein badalta hai (download ke liye)
export function reportMarkdown(target, q) {
  const name = target.catalog + '.' + target.schema + '.' + target.table
  const findings = findingsOf(q)
  const checks = q.checks || []
  const columns = q.columns || []
  const out = []

  out.push('# Data quality report: ' + name)
  out.push('')
  out.push('Generated: ' + new Date().toLocaleString())
  out.push('')

  out.push('## Summary')
  out.push('')
  out.push(
    findings.length === 0
      ? '- Result: no problems found'
      : '- Result: ' + findings.length + (findings.length === 1 ? ' thing' : ' things') + ' to look at'
  )
  out.push('- Rows: ' + q.rows + (q.sampled ? ' (checked a sample of ' + q.scanned_rows + ')' : ''))
  out.push('- Columns: ' + q.column_count)
  out.push(
    '- Duplicate rows: ' +
      (q.duplicates === null || q.duplicates === undefined ? 'not checked' : q.duplicates)
  )
  out.push('')

  if (findings.length > 0) {
    out.push('## Findings')
    out.push('')
    findings.forEach((f) => {
      out.push('### ' + f.title)
      out.push('')
      out.push(f.detail)
      out.push('')
      out.push('- Why it matters: ' + whyOf(f.id))
      out.push('- What to check: ' + checkOf(f.id))
      out.push('')
    })
  }

  if (columns.length > 0) {
    out.push('## Columns')
    out.push('')
    out.push('| Column | Type | Empty | Unique |')
    out.push('| --- | --- | --- | --- |')
    columns.forEach((c) => {
      const unique = c.distinct === null || c.distinct === undefined ? '' : c.distinct
      out.push('| ' + cell(c.name) + ' | ' + cell(c.type) + ' | ' + cell(c.null_percent) + '% | ' + cell(unique) + ' |')
    })
    out.push('')
  }

  if (checks.length > 0) {
    out.push('## All checks')
    out.push('')
    GROUPS.forEach((g) => {
      const items = checks.filter((c) => c.category === g)
      if (items.length === 0) return
      out.push('### ' + g)
      out.push('')
      items.forEach((c) => {
        out.push('- [' + statusWord(c.status) + '] ' + c.title + ': ' + c.detail)
      })
      out.push('')
    })
  }

  return out.join('\n')
}