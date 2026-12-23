import { useEffect, useRef, useState } from 'react'
import { fetchProjectDetails, fetchProjects, fetchQuality, fetchTables } from './api.jsx'

// Project ki Quality mein ek baar mein itni tables check hoti hain
const QUALITY_LIMIT = 20
const EMPTY_PROJECTS = { status: 'idle', list: [], message: '' }

const emptyQuality = () => ({ phase: 'idle', order: [], rows: {}, limit: QUALITY_LIMIT, stopped: false })

const withoutKey = (map, key) => {
  const next = { ...map }
  delete next[key]
  return next
}

// Projects, unki tables, aur project ke pages (Quality, Metadata, Governance) ka sara logic
export default function useProjects(conn, connected, sideTab) {
  const [projects, setProjects] = useState(EMPTY_PROJECTS)
  const [tablesMap, setTablesMap] = useState({}) // "catalog.schema" -> { status, tables, capped, message }
  const [selectedProject, setSelectedProject] = useState(null)
  const [projectTab, setProjectTab] = useState('quality') // quality | metadata | governance | security | flow
  const [projectQuality, setProjectQuality] = useState({}) // "catalog.schema" -> { phase, order, rows, limit, stopped }
  const [projectDetails, setProjectDetails] = useState({}) // "catalog.schema" -> { status, data, message }

  // epoch badalte hi purane (adhoore) kaam ka natija ignore ho jata hai
  const epoch = useRef(0)
  const tablesInflight = useRef({})
  const runTokens = useRef({})
  const stopFlags = useRef({})

  const patchQuality = (key, changes) =>
    setProjectQuality((m) => ({ ...m, [key]: { ...(m[key] || emptyQuality()), ...changes } }))

  const patchRow = (key, name, row) =>
    setProjectQuality((m) => {
      const q = m[key] || emptyQuality()
      return { ...m, [key]: { ...q, rows: { ...q.rows, [name]: row } } }
    })

  // ---------------- Projects ----------------

  const loadProjects = async () => {
    const myEpoch = epoch.current
    setProjects((p) => ({ ...p, status: 'loading', message: '' }))
    const data = await fetchProjects(conn)
    if (myEpoch !== epoch.current) return
    if (data.ok) {
      setProjects({ status: 'ready', list: data.projects || [], message: '' })
    } else {
      setProjects({ status: 'error', list: [], message: data.message || 'Could not load projects.' })
    }
  }

  // Projects tab khulte hi (aur connected hone par) list laata hai
  useEffect(() => {
    if (sideTab === 'projects' && connected && projects.status === 'idle') {
      loadProjects()
    }
  }, [sideTab, connected, projects.status])

  const loadTables = async (p, force = false) => {
    const key = p.name
    if (tablesInflight.current[key]) return
    const existing = tablesMap[key]
    if (!force && existing && existing.status !== 'error') return

    const myEpoch = epoch.current
    tablesInflight.current[key] = true
    setTablesMap((m) => ({ ...m, [key]: { status: 'loading', tables: [], capped: false, message: '' } }))
    const data = await fetchTables(conn, p.catalog, p.schema)
    tablesInflight.current[key] = false
    if (myEpoch !== epoch.current) return

    setTablesMap((m) => ({
      ...m,
      [key]: data.ok
        ? { status: 'ready', tables: data.tables || [], capped: Boolean(data.capped), message: '' }
        : { status: 'error', tables: [], capped: false, message: data.message || 'Could not load tables.' }
    }))
  }

  // Load ke baad sidebar ki list chup chaap refresh hoti hai, taake nayi table nazar aaye
  const refreshAfterLoad = async (t) => {
    const myEpoch = epoch.current
    const key = t.catalog + '.' + t.schema

    if (projects.status === 'ready') {
      const d = await fetchProjects(conn)
      if (myEpoch === epoch.current && d.ok) {
        setProjects({ status: 'ready', list: d.projects || [], message: '' })
      }
    }

    // Project ki metadata (kitni tables, kitni ki description) ab purani ho gayi
    setProjectDetails((m) => withoutKey(m, key))

    if (tablesMap[key]) {
      const d = await fetchTables(conn, t.catalog, t.schema)
      if (myEpoch === epoch.current && d.ok) {
        setTablesMap((m) => ({
          ...m,
          [key]: { status: 'ready', tables: d.tables || [], capped: Boolean(d.capped), message: '' }
        }))
      }
    }
  }

  // Naya workspace ya token: purana sab hata dete hain
  const resetProjects = () => {
    epoch.current += 1
    tablesInflight.current = {}
    runTokens.current = {}
    stopFlags.current = {}
    setProjects(EMPTY_PROJECTS)
    setTablesMap({})
    setSelectedProject(null)
    setProjectTab('quality')
    setProjectQuality({})
    setProjectDetails({})
  }

  // ---------------- Project ki Metadata aur Governance ----------------

  const ensureDetails = async (p, force = false) => {
    const key = p.name
    const existing = projectDetails[key]
    if (!force && existing && (existing.status === 'ready' || existing.status === 'loading')) return

    const myEpoch = epoch.current
    setProjectDetails((m) => ({ ...m, [key]: { status: 'loading', data: null, message: '' } }))
    const data = await fetchProjectDetails(conn, p.catalog, p.schema)
    if (myEpoch !== epoch.current) return

    setProjectDetails((m) => ({
      ...m,
      [key]: data.ok
        ? { status: 'ready', data, message: '' }
        : { status: 'error', data: null, message: data.message || 'Could not load project details.' }
    }))
  }

  const retryDetails = (p) => ensureDetails(p, true)
  const retryTables = (p) => loadTables(p, true)

  // ---------------- Project ki Quality ----------------

  // Tables ek ek karke check hoti hain, aur har row live badalti hai
  const checkProjectQuality = async (p) => {
    const key = p.name
    const entry = tablesMap[key]
    const list = entry && entry.status === 'ready' ? entry.tables : []
    const names = list.slice(0, QUALITY_LIMIT).map((t) => t.name)
    if (names.length === 0) return

    const myEpoch = epoch.current
    const token = (runTokens.current[key] || 0) + 1
    runTokens.current[key] = token
    stopFlags.current[key] = false

    setProjectQuality((m) => ({
      ...m,
      [key]: { phase: 'running', order: names, rows: {}, limit: QUALITY_LIMIT, stopped: false }
    }))

    const alive = () => myEpoch === epoch.current && runTokens.current[key] === token

    for (const name of names) {
      if (!alive() || stopFlags.current[key]) return

      patchRow(key, name, { status: 'running' })
      const data = await fetchQuality(conn, p.catalog, p.schema, name)
      if (!alive()) return

      patchRow(
        key,
        name,
        data.ok
          ? { status: 'ready', data }
          : { status: 'error', message: data.message || 'Could not check this table.' }
      )
    }

    if (alive() && !stopFlags.current[key]) patchQuality(key, { phase: 'done' })
  }

  const skipProjectQuality = (p) => patchQuality(p.name, { phase: 'skipped' })

  // Stop: jo table chal rahi hai wo khatam hone dete hain, aage ki nahi chalti
  const stopProjectQuality = (p) => {
    stopFlags.current[p.name] = true
    patchQuality(p.name, { phase: 'done', stopped: true })
  }

  // ---------------- Project ya uska page kholna ----------------

  const selectProject = (p) => {
    setSelectedProject(p)
    setProjectTab('quality')
    loadTables(p)
  }

  const openProjectTab = (p, tab) => {
    setSelectedProject(p)
    setProjectTab(tab)
    loadTables(p)
    if (tab === 'metadata' || tab === 'governance') ensureDetails(p)
  }

  return {
    projects,
    tablesMap,
    selectedProject,
    projectTab,
    projectQuality,
    projectDetails,
    loadProjects,
    loadTables,
    refreshAfterLoad,
    resetProjects,
    selectProject,
    openProjectTab,
    retryDetails,
    retryTables,
    checkProjectQuality,
    skipProjectQuality,
    stopProjectQuality
  }
}