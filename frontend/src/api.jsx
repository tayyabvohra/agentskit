import { cleanQuality } from './qualityJourney.jsx'

const ORIGIN = 'http://127.0.0.1:8000/agents/'

// Har agent ka apna raasta aur apne headers. conn.tech: 'databricks' (default) ya 'gcp'.
// Databricks: conn.host = workspace URL, conn.token = access token.
// GCP: conn.host = project id, conn.token = service account key (JSON text).
const techOf = (conn) => (conn && conn.tech === 'gcp' ? 'gcp' : 'databricks')
const baseOf = (conn) => ORIGIN + techOf(conn)
const isGcp = (conn) => techOf(conn) === 'gcp'

// Key mein naye lines hoti hain jo header mein nahi ja sakti, is liye base64 (pehle UTF-8 bytes)
const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return btoa(binary)
}

const authHeaders = (conn) =>
  isGcp(conn)
    ? { 'x-gcp-project': String(conn.host || '').trim(), 'x-gcp-key': toBase64(conn.token || '') }
    : { 'x-databricks-host': conn.host, 'x-databricks-token': conn.token }

// Sirf pehchan wala header (token ya key nahi). Saved natije aur jawab ke liye.
const hostHeaders = (conn) =>
  isGcp(conn) ? { 'x-gcp-project': String(conn.host || '').trim() } : { 'x-databricks-host': conn.host }

const parse = async (res) => {
  if (res.status === 404) {
    return { ok: false, message: 'Endpoint not found. Restart the backend server.' }
  }
  try {
    const data = await res.json()
    if (!res.ok) {
      const detail = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail)
      return { ok: false, message: 'Server error: ' + detail }
    }
    return data
  } catch {
    return { ok: false, message: 'Server error ' + res.status }
  }
}

const unreachable = { ok: false, message: 'Backend not reachable.' }

// Purana chat flow (sirf Databricks)
export const callAgent = async (task, fullDetail, context) => {
  const response = await fetch(ORIGIN + 'databricks/task', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      task,
      workspace_url: 'test',
      token: 'test',
      conversation_context: context,
      full_detail: fullDetail
    })
  })
  return response.json()
}

export const connectWorkspace = async (conn) => {
  const res = await fetch(baseOf(conn) + '/connect', {
    method: 'POST',
    headers: authHeaders(conn)
  })
  return parse(res)
}

export const fetchSchemas = async (conn, catalog) => {
  const res = await fetch(baseOf(conn) + '/schemas?catalog=' + encodeURIComponent(catalog), {
    headers: authHeaders(conn)
  })
  return parse(res)
}

// Source ka poora path jo server ko jata hai. Upload ke baad server ka diya path, GCS ke liye bucket + path.
export const sourcePathOf = (source) => {
  if (source.connectionType === 'Upload from PC') return source.uploadedPath
  if (source.connectionType === 'Google Cloud Storage') {
    const bucket = (source.gcsBucket || '').trim()
    const path = (source.gcsPath || '').trim().replace(/^\/+/, '')
    return bucket && path ? 'gs://' + bucket + '/' + path : ''
  }
  return source.sourcePath
}

export const testVolumePath = async (conn, connectionType, path) => {
  const res = await fetch(baseOf(conn) + '/test-connection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(conn) },
    body: JSON.stringify({ connection_type: connectionType, path })
  })
  return parse(res)
}

// options (sirf GCP): { fileFormat, hasHeader, delimiter, location }. BigQuery ko file load karte waqt
// hi format chahiye, is liye upload ke saath jata hai. Databricks ko ye nahi bhejte.
export const uploadFile = async (conn, file, catalog, schema, options = {}) => {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('catalog', catalog)
  formData.append('schema_name', schema)
  if (isGcp(conn)) {
    formData.append('file_format', options.fileFormat || 'CSV')
    formData.append('has_header', options.hasHeader === false ? 'false' : 'true')
    formData.append('delimiter', options.delimiter || 'Comma (,)')
    formData.append('location', options.location || '')
  }
  const res = await fetch(baseOf(conn) + '/upload', {
    method: 'POST',
    headers: authHeaders(conn),
    body: formData
  })
  return parse(res)
}

const loadBody = (conn, task, source, destination) => {
  const body = {
    task,
    connection_type: source.connectionType,
    path: sourcePathOf(source),
    file_format: source.fileFormat,
    has_header: source.hasHeader,
    delimiter: source.delimiter,
    catalog: destination.catalog,
    schema_name: destination.schema,
    table: destination.tableName,
    write_mode: destination.writeMode,
    merge_key: destination.mergeKey
  }
  // Naya dataset banana ho to uska region (sirf GCP)
  if (isGcp(conn)) body.location = destination.region || ''
  return JSON.stringify(body)
}

// Purana one-shot load (abhi bhi chalta hai, sirf Databricks)
export const runLoad = async (conn, task, source, destination) => {
  const res = await fetch(baseOf(conn) + '/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(conn) },
    body: loadBody(conn, task, source, destination)
  })
  return parse(res)
}

// Load ko stages mein chalata hai. Har event par onEvent(event) chalta hai,
// aur aakhir mein final "done" event wapas milta hai.
export const runLoadStream = async (conn, task, source, destination, onEvent) => {
  let res
  try {
    res = await fetch(baseOf(conn) + '/run-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(conn) },
      body: loadBody(conn, task, source, destination)
    })
  } catch {
    return { type: 'done', ok: false, message: 'Backend not reachable.' }
  }

  if (res.status === 404) {
    return { type: 'done', ok: false, message: 'Endpoint not found. Restart the backend server.' }
  }
  if (!res.ok || !res.body) {
    return { type: 'done', ok: false, message: 'Server error ' + res.status }
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let last = null

  const handleLine = (line) => {
    if (!line.trim()) return
    try {
      const event = JSON.parse(line)
      if (event.type === 'done') last = event
      onEvent(event)
    } catch {
      // adhoori line ignore
    }
  }

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() // aakhri adhoori line agle chunk ke saath judegi
    lines.forEach(handleLine)
  }
  handleLine(buffer)

  return last || { type: 'done', ok: false, message: 'The connection closed before the load finished.' }
}

// Table ki data quality. mode: 'auto' | 'sample' | 'full'
// Natija agent ke apne columns (jaise Databricks ka _rescued_data) se saaf karke wapas aata hai.
export const fetchQuality = async (conn, catalog, schema, table, mode = 'auto') => {
  try {
    const res = await fetch(baseOf(conn) + '/quality', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(conn) },
      body: JSON.stringify({ catalog, schema_name: schema, table, mode })
    })
    const data = await parse(res)
    return data && data.ok ? cleanQuality(data) : data
  } catch {
    return unreachable
  }
}

// Quality check kitna data padhega (sirf GCP, kyunke BigQuery padhe hue data par paisa leta hai).
// Jawab: { ok, bytes, limit_bytes, will_sample, over_limit, rows }. bytes null ho to andaza nahi laga.
// Databricks par kuch nahi poochta, aur bytes null wapas deta hai.
export const fetchQualitySize = async (conn, catalog, schema, table, mode = 'auto') => {
  if (!isGcp(conn)) return { ok: true, bytes: null }
  try {
    const res = await fetch(baseOf(conn) + '/quality-size', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(conn) },
      body: JSON.stringify({ catalog, schema_name: schema, table, mode })
    })
    return await parse(res)
  } catch {
    return unreachable
  }
}

// Table ki pehli kuch rows
export const fetchPreview = async (conn, catalog, schema, table) => {
  try {
    const res = await fetch(baseOf(conn) + '/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(conn) },
      body: JSON.stringify({ catalog, schema_name: schema, table })
    })
    return await parse(res)
  } catch {
    return unreachable
  }
}

// Workspace (ya project) ke saare projects (catalog.schema)
export const fetchProjects = async (conn) => {
  try {
    const res = await fetch(baseOf(conn) + '/projects', { headers: authHeaders(conn) })
    return await parse(res)
  } catch {
    return unreachable
  }
}

// Ek project ki tables
export const fetchTables = async (conn, catalog, schema) => {
  try {
    const url =
      baseOf(conn) +
      '/tables?catalog=' +
      encodeURIComponent(catalog) +
      '&schema_name=' +
      encodeURIComponent(schema)
    const res = await fetch(url, { headers: authHeaders(conn) })
    return await parse(res)
  } catch {
    return unreachable
  }
}

// Project ki metadata aur governance (GCP ke liye abhi nahi hai, aur screen ise nahi chalati)
export const fetchProjectDetails = async (conn, catalog, schema) => {
  if (isGcp(conn)) return { ok: false, message: 'Project details are not available for this agent yet.' }
  try {
    const res = await fetch(baseOf(conn) + '/project-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(conn) },
      body: JSON.stringify({ catalog, schema_name: schema })
    })
    return await parse(res)
  } catch {
    return unreachable
  }
}

// Table ki metadata aur governance
export const fetchTableDetails = async (conn, catalog, schema, table) => {
  try {
    const res = await fetch(baseOf(conn) + '/table-details', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(conn) },
      body: JSON.stringify({ catalog, schema_name: schema, table })
    })
    return await parse(res)
  } catch {
    return unreachable
  }
}

// Pehle se save kiye hue natije (quality aur details). Agent ko call nahi, token ya key bhi nahi bhejta.
// Jawab: { ok, quality, details }, jo nahi mila wo null.
export const fetchSaved = async (conn, catalog, schema, table) => {
  try {
    const res = await fetch(baseOf(conn) + '/saved', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...hostHeaders(conn) },
      body: JSON.stringify({ catalog, schema_name: schema, table })
    })
    const data = await parse(res)
    if (!data || !data.ok) return data
    return { ...data, quality: data.quality ? cleanQuality(data.quality) : null }
  } catch {
    return unreachable
  }
}

// Compliance sawalon ke tumhare saved jawab: { ok, org, table }. Token ya key nahi bhejta.
// Har jawab: { "framework.control": { answer, answered_at } }
export const fetchAnswers = async (conn, catalog, schema, table) => {
  try {
    const res = await fetch(baseOf(conn) + '/answers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...hostHeaders(conn) },
      body: JSON.stringify({ catalog, schema_name: schema, table })
    })
    return await parse(res)
  } catch {
    return unreachable
  }
}

// Ek jawab save karta hai. answer: 'yes' | 'no' | 'na' | '' (khali = jawab hatao)
// scope: 'org' (poori company) ya 'table' (tab target bhi chahiye)
export const saveAnswer = async (conn, framework, control, scope, target, answer) => {
  try {
    const t = target || {}
    const res = await fetch(baseOf(conn) + '/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...hostHeaders(conn) },
      body: JSON.stringify({
        framework,
        control,
        scope,
        catalog: t.catalog || '',
        schema_name: t.schema || '',
        table: t.table || '',
        answer
      })
    })
    return await parse(res)
  } catch {
    return unreachable
  }
}