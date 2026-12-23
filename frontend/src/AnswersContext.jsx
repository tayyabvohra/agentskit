import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAnswers, saveAnswer } from './api.jsx'

// Compliance sawalon ke jawab: ek jagah se load aur save, taake screens ko props na pass karne parein.
// Company-wide (org) jawab sab tables par lagte hain, table ke jawab sirf us table par.
// Sirf host (ya GCP project) aur agent ka naam server ko jata hai, token ya key kabhi nahi.

const AnswersContext = createContext(null)

const VALUES = ['yes', 'no', 'na']
const NONE = {}

const tableKey = (t) => (t && t.catalog && t.schema && t.table ? t.catalog + '.' + t.schema + '.' + t.table : '')

// scope = agent + host, jaise 'gcp|my-project'. Agent ya host badle to purane jawab bhool jate hain.
const fresh = (scope) => ({ scope, org: {}, tables: {}, status: {}, errors: {}, saveError: '' })

// Server se naya hisaab aaye to un jawabon ko na chhedo jo load shuru hone ke baad badle hain
// (ya abhi save ho rahe hain), kyunke server ka hisaab un se purana ho sakta hai
const keepNewer = (fromServer, local, touched, pending, since, scopeId) => {
  const next = { ...fromServer }
  touched.forEach((seq, id) => {
    if (!id.startsWith(scopeId + '|')) return
    if (seq > since || pending.has(id)) {
      const key = id.slice(scopeId.length + 1)
      if (local[key]) next[key] = local[key]
      else delete next[key]
    }
  })
  return next
}

export function AnswersProvider({ conn, children }) {
  const host = conn && conn.host ? conn.host : ''
  const tech = conn && conn.tech === 'gcp' ? 'gcp' : 'databricks'
  const scope = host ? tech + '|' + host : ''
  // Server ko sirf itna jata hai
  const apiConn = useMemo(() => ({ host, tech }), [host, tech])
  const [store, setStore] = useState(() => fresh(scope))

  const hostRef = useRef(scope)
  const statusRef = useRef({}) // table key -> loading | ready | error
  const pendingRef = useRef(new Map()) // 'scope|framework.control' -> sabse naye save ka number (jo abhi chal raha hai)
  const touchedRef = useRef(new Map()) // 'scope|framework.control' -> aakhri save ka number
  const confirmedRef = useRef(new Map()) // aakhri jawab jo server ne qubool kiya
  const chainRef = useRef(new Map()) // ek hi sawal ke save ek ke baad ek chalte hain
  const tokenRef = useRef(0)

  // Workspace (ya agent) badla: purana sab bhool jao
  if (hostRef.current !== scope) {
    hostRef.current = scope
    statusRef.current = {}
    pendingRef.current = new Map()
    touchedRef.current = new Map()
    confirmedRef.current = new Map()
    chainRef.current = new Map()
  }

  const view = useMemo(() => (store.scope === scope ? store : fresh(scope)), [store, scope])
  const viewRef = useRef(view)
  viewRef.current = view

  const update = useCallback((forScope, change) => {
    if (hostRef.current !== forScope) return
    setStore((prev) => change(prev.scope === forScope ? prev : fresh(forScope)))
  }, [])

  // Is table ke aur company ke jawab server se laata hai (ek table ke liye ek hi baar)
  const load = useCallback(
    async (target, force = false) => {
      const key = tableKey(target)
      if (!scope || !key) return
      const state = statusRef.current[key]
      if (!force && (state === 'loading' || state === 'ready')) return
      statusRef.current[key] = 'loading'
      const since = tokenRef.current // is ke baad ke save load ke natije se nahi dabte
      update(scope, (s) => ({
        ...s,
        status: { ...s.status, [key]: 'loading' },
        errors: { ...s.errors, [key]: '' }
      }))

      const res = await fetchAnswers(apiConn, target.catalog, target.schema, target.table)
      if (hostRef.current !== scope) return

      if (!res || !res.ok) {
        statusRef.current[key] = 'error'
        update(scope, (s) => ({
          ...s,
          status: { ...s.status, [key]: 'error' },
          errors: { ...s.errors, [key]: (res && res.message) || 'The answers could not be loaded.' }
        }))
        return
      }

      statusRef.current[key] = 'ready'
      const org = res.org && typeof res.org === 'object' ? res.org : NONE
      const table = res.table && typeof res.table === 'object' ? res.table : NONE
      update(scope, (s) => ({
        ...s,
        org: keepNewer(org, s.org, touchedRef.current, pendingRef.current, since, 'org'),
        tables: {
          ...s.tables,
          [key]: keepNewer(table, s.tables[key] || NONE, touchedRef.current, pendingRef.current, since, key)
        },
        status: { ...s.status, [key]: 'ready' },
        errors: { ...s.errors, [key]: '' }
      }))
    },
    [scope, apiConn, update]
  )

  const setLocal = useCallback(
    (forScope, isTable, tkey, key, item) => {
      update(forScope, (s) => {
        const bucket = { ...(isTable ? s.tables[tkey] || NONE : s.org) }
        if (item) bucket[key] = item
        else delete bucket[key]
        return isTable ? { ...s, tables: { ...s.tables, [tkey]: bucket } } : { ...s, org: bucket }
      })
    },
    [update]
  )

  // Jawab save karta hai. value: 'yes' | 'no' | 'na' | '' (khali = jawab hatao)
  // Screen par jawab foran badalta hai; save na ho to purana jawab wapas aa jata hai.
  const save = useCallback(
    async (framework, control, scopeKind, target, value) => {
      if (!scope) return { ok: false, message: 'Not connected.' }
      const isTable = scopeKind === 'table'
      const tkey = tableKey(target)
      if (isTable && !tkey) return { ok: false, message: 'A table is needed for this answer.' }
      if (value !== '' && !VALUES.includes(value)) return { ok: false, message: 'The answer could not be saved.' }

      const key = framework + '.' + control
      const scopeId = isTable ? tkey : 'org'
      const id = scopeId + '|' + key

      // Pehle save se pehle ka jawab yaad rakho, taake na-kaami par wapas laa sakein
      if (!pendingRef.current.has(id)) {
        const bucket = isTable ? viewRef.current.tables[tkey] || NONE : viewRef.current.org
        confirmedRef.current.set(id, bucket[key] || null)
      }
      const token = ++tokenRef.current
      pendingRef.current.set(id, token)
      touchedRef.current.set(id, token)

      const optimistic = value ? { answer: value, answered_at: new Date().toISOString() } : null
      setLocal(scope, isTable, tkey, key, optimistic)
      update(scope, (s) => (s.saveError ? { ...s, saveError: '' } : s))

      const run = async () => {
        const res = await saveAnswer(apiConn, framework, control, scopeKind, target, value)
        if (hostRef.current !== scope) return res
        if (res && res.ok) {
          confirmedRef.current.set(id, value ? { answer: value, answered_at: res.answered_at || optimistic.answered_at } : null)
        }
        // Sirf sabse naya save screen ko chhoota hai
        if (pendingRef.current.get(id) === token) {
          pendingRef.current.delete(id)
          const final = confirmedRef.current.get(id) || null
          confirmedRef.current.delete(id)
          chainRef.current.delete(id)
          setLocal(scope, isTable, tkey, key, final)
          if (!res || !res.ok) {
            const message = (res && res.message) || 'The answer could not be saved.'
            update(scope, (s) => ({ ...s, saveError: message }))
          }
        }
        return res
      }

      const before = chainRef.current.get(id) || Promise.resolve()
      const tail = before.then(run, run)
      chainRef.current.set(id, tail)
      return tail
    },
    [scope, apiConn, setLocal, update]
  )

  const value = useMemo(() => ({ host: scope, ...view, load, save }), [scope, view, load, save])

  return <AnswersContext.Provider value={value}>{children}</AnswersContext.Provider>
}

// target = { catalog, schema, table }. Jawab: { answers: { org, table }, status, error, saveError, save, reload }
// status: idle (kuch nahi), loading, ready, error
export function useAnswers(target) {
  const ctx = useContext(AnswersContext)
  const catalog = target && target.catalog
  const schema = target && target.schema
  const table = target && target.table
  const tkey = tableKey({ catalog, schema, table })
  const load = ctx ? ctx.load : null

  useEffect(() => {
    if (load && tkey) load({ catalog, schema, table })
  }, [load, tkey, catalog, schema, table])

  return useMemo(() => {
    if (!ctx) {
      return {
        answers: { org: NONE, table: NONE },
        status: 'idle',
        error: '',
        saveError: '',
        save: async () => ({ ok: false, message: 'Answers are not available here.' }),
        reload: () => {}
      }
    }
    const t = { catalog, schema, table }
    return {
      answers: { org: ctx.org, table: (tkey && ctx.tables[tkey]) || NONE },
      status: !tkey || !ctx.host ? 'idle' : ctx.status[tkey] || 'loading',
      error: (tkey && ctx.errors[tkey]) || '',
      saveError: ctx.saveError,
      save: (framework, control, scope, value) => ctx.save(framework, control, scope, t, value),
      reload: () => ctx.load(t, true)
    }
  }, [ctx, tkey, catalog, schema, table])
}