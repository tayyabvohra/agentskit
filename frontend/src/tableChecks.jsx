import regulations from './frameworks/regulations.json'
import { SYSTEM_COLUMNS, findingsOf } from './qualityJourney.jsx'

// Yeh file sirf checks ka dimagh hai: koi screen nahi, koi AI call nahi.
// Table ki maloomat (naam, permissions, tags) aur regulations.json ko milakar natija nikalti hai.

export const REGULATIONS = regulations

const asText = (v) => (v === null || v === undefined ? '' : String(v))

/* ---------- Personal data (sirf column ke naam se) ---------- */

const splitWords = (name) =>
  asText(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

const NAME_PARTS = ['first', 'last', 'full', 'middle', 'sur', 'customer', 'employee', 'patient', 'client', 'person', 'member', 'student']

const PERSONAL_RULES = [
  { kind: 'Email', test: (w) => w.includes('email') || w.includes('mail') },
  {
    kind: 'Phone',
    test: (w) => ['phone', 'mobile', 'tel', 'telephone', 'msisdn', 'whatsapp', 'cell'].some((x) => w.includes(x))
  },
  {
    kind: 'ID number',
    test: (w) =>
      ['cnic', 'nic', 'iqama', 'nid', 'ssn', 'passport', 'nationalid', 'emiratesid'].some((x) => w.includes(x)) ||
      (w.includes('national') && w.includes('id'))
  },
  { kind: 'Bank or card', test: (w) => ['iban', 'card', 'cvv'].some((x) => w.includes(x)) },
  { kind: 'Birth date', test: (w) => ['dob', 'birth', 'birthday', 'birthdate'].some((x) => w.includes(x)) },
  { kind: 'Address', test: (w) => ['address', 'street', 'postcode', 'zip', 'postal'].some((x) => w.includes(x)) },
  {
    kind: 'Name',
    test: (w) =>
      ['firstname', 'lastname', 'fullname', 'surname', 'middlename'].some((x) => w.includes(x)) ||
      (w.includes('name') && NAME_PARTS.some((x) => w.includes(x)))
  }
]

export const personalColumns = (columns) => {
  const found = []
  columns.forEach((c) => {
    const words = splitWords(c.name)
    const rule = PERSONAL_RULES.find((r) => r.test(words))
    if (rule) found.push({ name: c.name, kind: rule.kind })
  })
  return found
}

/* ---------- Chhote natije jo kai jagah kaam aate hain ---------- */

// Databricks: account users, users. Google Cloud: All users, All authenticated users.
const BROAD_PRINCIPALS = ['account users', 'all account users', 'users', 'all users', 'all authenticated users']

// Google Cloud: dataset sab ko khuli ijazat de to backend yeh jumla findings mein likhta hai
const DATASET_OPEN = /^The dataset gives access to /i
const SENSITIVITY_WORDS = ['sensitiv', 'classif', 'pii', 'confidential', 'personal']

const tagsOf = (data) => data.tags || []

const tagsWithWords = (data, words) =>
  tagsOf(data).filter((t) => {
    const name = asText(t.name).toLowerCase()
    return words.some((w) => name.includes(w))
  })

const tagText = (list) => list.map((t) => t.name + (t.value ? ' = ' + t.value : '')).join(', ')

const personalResult = (data) => {
  const personal = personalColumns(data.columns || [])
  if (personal.length === 0) {
    return { status: 'ok', text: 'No column name looks like personal data. The data itself is not read.' }
  }
  return {
    status: 'look',
    text: personal.length + (personal.length === 1 ? ' column name looks' : ' column names look') + ' like personal data.',
    chips: personal.map((p) => p.name + ' · ' + p.kind)
  }
}

const accessResult = (data) => {
  const grants = data.grants || []
  const broad = grants.filter((g) => BROAD_PRINCIPALS.includes(asText(g.principal).trim().toLowerCase()))
  const open = (data.findings || []).map(asText).filter((f) => DATASET_OPEN.test(f))
  if (broad.length > 0 || open.length > 0) {
    const lines = broad.map(
      (g) => g.principal + (g.privileges && g.privileges.length ? ' can ' + g.privileges.join(', ') : ' has access') + '.'
    )
    return { status: 'look', text: lines.concat(open).join(' ') }
  }
  if (grants.length === 0) {
    return {
      status: 'hand',
      text: 'Nothing is set directly on this table. Check the permissions of its schema or dataset, and the catalog or project above it.'
    }
  }
  return { status: 'ok', text: 'No wide access found.' }
}

const ownerResult = (data) => {
  const owner = data.details && data.details.owner
  return owner ? { status: 'ok', text: owner } : { status: 'look', text: 'No owner is shown for this table.' }
}

/* ---------- Security tab ---------- */

export const securityChecks = (data) => {
  const d = data.details || {}
  const rows = []

  rows.push({ id: 'personal', title: 'Possible personal data', ...personalResult(data) })
  rows.push({ id: 'access', title: 'Access is limited', ...accessResult(data) })

  const tagged = tagsWithWords(data, SENSITIVITY_WORDS)
  const hasPersonal = personalColumns(data.columns || []).length > 0
  if (tagged.length > 0) {
    rows.push({ id: 'tag', title: 'Sensitivity tag', status: 'ok', text: tagText(tagged) })
  } else if (hasPersonal) {
    rows.push({ id: 'tag', title: 'Sensitivity tag', status: 'look', text: 'No tag marks this table as sensitive.' })
  } else {
    rows.push({ id: 'tag', title: 'Sensitivity tag', status: 'ok', text: 'No tag, and no personal-looking columns.' })
  }

  rows.push({ id: 'owner', title: 'Owner assigned', ...ownerResult(data) })

  if (d.type === 'EXTERNAL' || d.location) {
    rows.push({
      id: 'external',
      title: 'Files kept in your own storage',
      status: 'hand',
      text: 'Access to the files is also set in your cloud storage. Check it there.'
    })
  }

  return rows
}

/* ---------- Regulations aur governance ke checks ---------- */

const DESCRIBED_OK_SHARE = 0.8

const parseWhen = (v) => {
  if (v === null || v === undefined || v === '') return NaN
  if (typeof v === 'number') return v
  const s = String(v).trim()
  if (/^\d{10,13}$/.test(s)) return Number(s.length <= 10 ? s + '000' : s)
  // Backend ka format: 2026-12-10 10:00 UTC
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/)
  if (m && /(UTC|Z)$/i.test(s)) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))
  return Date.parse(s)
}

const agoText = (days) => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago')

const CLEAR_NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u
const EMPTY_NAME = /^(col|column|field|unnamed|_c)[\s_-]*\d+$/i

const CHECKERS = {
  personal: (data) => personalResult(data),

  access: (data) => accessResult(data),

  owner: (data) => ownerResult(data),

  tabledesc: (data) =>
    data.details && data.details.comment
      ? { status: 'ok', text: 'This table has a description.' }
      : { status: 'look', text: 'No description for this table.' },

  described: (data) => {
    const columns = data.columns || []
    const total = columns.length
    if (total === 0) return { status: 'hand', text: 'No columns were found.' }
    const described = columns.filter((c) => c.comment).length
    const text = described + ' of ' + total + (total === 1 ? ' column has' : ' columns have') + ' a description.'
    return { status: described / total >= DESCRIBED_OK_SHARE ? 'ok' : 'look', text }
  },

  classified: (data, quality, control) => {
    const tagged = tagsWithWords(data, SENSITIVITY_WORDS)
    if (tagged.length > 0) return { status: 'ok', text: tagText(tagged) }
    const levels = control.levels && control.levels.length ? ' Levels: ' + control.levels.join(', ') + '.' : ''
    return { status: 'look', text: 'No classification tag.' + levels }
  },

  tag: (data, quality, control) => {
    const tagged = tagsWithWords(data, control.words || [])
    if (tagged.length > 0) return { status: 'ok', text: tagText(tagged) }
    return { status: 'look', text: control.missing || 'No matching tag.' }
  },

  fresh: (data, quality, control) => {
    const limit = control.days || 90
    const when = parseWhen(data.details && data.details.updated_at)
    if (Number.isNaN(when)) return { status: 'hand', text: 'The last update time is not shown for this table.' }
    const days = Math.floor((Date.now() - when) / 86400000)
    return days > limit
      ? { status: 'look', text: 'Last updated ' + agoText(days) + '. Older than ' + limit + ' days.' }
      : { status: 'ok', text: 'Last updated ' + agoText(days) + '.' }
  },

  naming: (data) => {
    const bad = (data.columns || [])
      .map((c) => asText(c.name))
      .filter((n) => {
        if (!n || SYSTEM_COLUMNS.includes(n)) return false
        if (EMPTY_NAME.test(n)) return true
        return !n.startsWith('_') && !CLEAR_NAME.test(n)
      })
    if (bad.length === 0) return { status: 'ok', text: 'All column names look clear.' }
    const shown = bad.slice(0, 8)
    if (bad.length > shown.length) shown.push('+' + (bad.length - shown.length) + ' more')
    return {
      status: 'look',
      text: bad.length + (bad.length === 1 ? ' column name looks' : ' column names look') + ' unclear or use spaces or symbols.',
      chips: shown
    }
  },

  quality: (data, quality) => {
    const s = quality ? quality.status : 'idle'
    if (s === 'ready' && quality.data) {
      const n = findingsOf(quality.data).length
      return n === 0
        ? { status: 'ok', text: 'No problems found in the last check.' }
        : { status: 'look', text: n + (n === 1 ? ' thing' : ' things') + ' to look at in the last check.' }
    }
    if (s === 'skipped') return { status: 'hand', text: 'Skipped. Open the Quality tab when you want to check.' }
    if (s === 'loading') return { status: 'hand', text: 'Checking now.' }
    if (s === 'error') return { status: 'hand', text: 'The last check failed. Try again in the Quality tab.' }
    return { status: 'hand', text: 'Not checked yet. Open the Quality tab to check.' }
  },

  hand: (data, quality, control) => ({ status: 'hand', text: control.ask || 'Check this by hand.' })
}

/* ---------- Jawab (yes / no / na) aur tayyari ka hisaab ---------- */

// Jo jawab save ho sakte hain
export const ANSWER_VALUES = ['yes', 'no', 'na']

// Jawab se natija: yes = poora, no = poora nahi, na = lagu nahi (hisaab mein nahi ginte)
const ANSWER_STATE = { yes: 'met', no: 'notmet', na: 'na' }

// Purani screen status (ok / look / hand) maangti hai, is liye har state ka status bhi dete hain
const STATE_STATUS = { met: 'ok', notmet: 'look', open: 'hand', unknown: 'hand', na: 'hand' }

// answers = { org: { 'framework.control': { answer, answered_at } }, table: { ... } }
// org ke jawab poori company ke liye hain, table ke jawab sirf is table ke liye.
const savedAnswer = (answers, control, key) => {
  const bucket = answers && (control.scope === 'table' ? answers.table : answers.org)
  const item = bucket && typeof bucket === 'object' ? bucket[key] : null
  return item && ANSWER_VALUES.includes(item.answer) ? item : null
}

const evaluateControl = (framework, control, data, quality, answers) => {
  const key = framework.id + '.' + control.id
  const asks = Boolean(control.ask) && (control.scope === 'org' || control.scope === 'table')
  const base = {
    id: control.id,
    key,
    title: control.title,
    why: control.why || '',
    group: control.group || 'Checks',
    scope: asks ? control.scope : '',
    ask: asks ? control.ask : '',
    answer: '',
    answeredAt: ''
  }

  // Seedha sawal: table se kuch nahi dikhta, sirf user ka jawab
  if (control.check === 'answer') {
    if (!asks) {
      return { ...base, state: 'unknown', status: 'hand', text: 'This question is not set up.', canAnswer: false }
    }
    const saved = savedAnswer(answers, control, key)
    const state = saved ? ANSWER_STATE[saved.answer] : 'open'
    return {
      ...base,
      state,
      status: STATE_STATUS[state],
      text: '',
      answer: saved ? saved.answer : '',
      answeredAt: saved ? saved.answered_at || '' : '',
      canAnswer: true
    }
  }

  // Table se judge hone wala check
  const run = CHECKERS[control.check] || CHECKERS.hand
  const auto = run(data, quality, control)

  // Sirf ek hint: dikhate hain, hisaab mein nahi ginte
  if (control.info) {
    return { ...base, ...auto, state: 'info', canAnswer: false }
  }

  let state = auto.status === 'ok' ? 'met' : auto.status === 'look' ? 'notmet' : 'unknown'
  let answer = ''
  let answeredAt = ''

  // Table saboot de to bas; warna user se poochte hain
  if (asks && state !== 'met') {
    const saved = savedAnswer(answers, control, key)
    state = saved ? ANSWER_STATE[saved.answer] : 'open'
    answer = saved ? saved.answer : ''
    answeredAt = saved ? saved.answered_at || '' : ''
  }

  return {
    ...base,
    ...auto,
    state,
    status: STATE_STATUS[state],
    answer,
    answeredAt,
    canAnswer: asks && auto.status !== 'ok'
  }
}

export const evaluateFramework = (framework, data, quality, answers) => {
  const rows = framework.controls.map((control) => evaluateControl(framework, control, data, quality, answers))

  const inState = (list, s) => list.filter((r) => r.state === s).length
  const counted = rows.filter((r) => r.state !== 'info' && r.state !== 'na')
  const met = inState(counted, 'met')
  const notmet = inState(counted, 'notmet')
  const open = inState(counted, 'open')
  const unknown = inState(counted, 'unknown')
  const total = counted.length
  const byStatus = (s) => rows.filter((r) => r.status === s).length

  // Groups: pehli baar aane ki tarteeb mein
  const order = []
  const groups = {}
  rows.forEach((r) => {
    if (!groups[r.group]) {
      groups[r.group] = { title: r.group, rows: [], met: 0, total: 0 }
      order.push(r.group)
    }
    const g = groups[r.group]
    g.rows.push(r)
    if (r.state !== 'info' && r.state !== 'na') {
      g.total += 1
      if (r.state === 'met') g.met += 1
    }
  })

  return {
    rows,
    groups: order.map((title) => groups[title]),
    counts: {
      // Purani screen ke liye
      look: byStatus('look'),
      ok: byStatus('ok'),
      hand: byStatus('hand'),
      // Nayi screen ke liye
      met,
      notmet,
      open,
      unknown,
      waiting: open + unknown,
      na: inState(rows, 'na'),
      total
    },
    readiness: { met, total, percent: total ? Math.round((met / total) * 100) : 0 }
  }
}