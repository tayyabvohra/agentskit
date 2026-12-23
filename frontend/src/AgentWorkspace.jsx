import { useState, useEffect, useRef } from 'react'
import { IconBox } from '@tabler/icons-react'
import Sidebar from './components/Sidebar.jsx'
import ChatArea from './components/ChatArea.jsx'
import SidePanel from './components/SidePanel.jsx'
import ConnectionForm from './components/ConnectionForm.jsx'
import SourceForm from './components/SourceForm.jsx'
import DestinationForm from './components/DestinationForm.jsx'
import ProjectPage from './components/ProjectPage.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import useProjects from './useProjects.jsx'
import useTableData from './useTableData.jsx'
import { AnswersProvider } from './AnswersContext.jsx'
import { QualitySizeProvider } from './QualitySize.jsx'
import { getAgent } from './agents.jsx'
import {
  connectWorkspace,
  fetchSchemas,
  testVolumePath,
  uploadFile,
  runLoadStream,
  fetchQuality,
  fetchPreview,
  sourcePathOf
} from './api.jsx'
import { initialSourceFor, initialDestinationFor } from './utils.jsx'

// Har agent ke apne lafz. Databricks ke lafz pehle jaise hi hain.
const WORDS = {
  databricks: {
    steps: ['Workspace', 'Source', 'Destination'],
    loadTitle: 'Load data into Databricks',
    connectTitle: 'Connect your workspace',
    connectFirst: 'Connect to your workspace first.',
    enterLogin: 'Enter the workspace URL and the access token.',
    uploading: 'Uploading file to Databricks',
    destination: 'Select a catalog and schema, and enter a table name.',
    emptyTitle: 'Connect your workspace'
  },
  gcp: {
    steps: ['Google Cloud', 'Source', 'Destination'],
    loadTitle: 'Load data into BigQuery',
    connectTitle: 'Connect Google Cloud',
    connectFirst: 'Connect to Google Cloud first.',
    enterLogin: 'Enter the project ID and the service account key.',
    uploading: 'Uploading file to Google Cloud',
    destination: 'Pick a dataset, and enter a table name.',
    emptyTitle: 'Connect Google Cloud'
  }
}

let nextId = 1
const newId = () => nextId++

// Ek agent ka poora kaam: chat, projects, aur load ka panel. Har agent ke liye alag copy chalti hai,
// is liye har agent ki apni connection, apni screen aur apni chat hoti hai.
//   tech          'databricks' | 'gcp'
//   active        false ho to screen chhup jati hai, lekin sab kuch yaad rehta hai
//   agents        sidebar ke agent cards: [{ id, status }]
//   onAgentChange sidebar mein kisi agent par click
//   onStatus      'off' | 'idle' | 'working' (main page ke cards ke liye)
function AgentWorkspace({ tech = 'databricks', active = true, agents = null, onAgentChange, onStatus }) {
  const isGcp = tech === 'gcp'
  const agent = getAgent(tech)
  const words = isGcp ? WORDS.gcp : WORDS.databricks
  const loadableTypes = agent.sourceTypes.filter((t) => t.loadable).map((t) => t.id)

  // ---- Chat state ----
  const [task, setTask] = useState('')
  const [inputValue, setInputValue] = useState('')
  const [messages, setMessages] = useState([])

  // Chat ka Preview button ko pata ho kaunsi table dikhani hai
  const lastTarget = useRef(null)
  const lastQualityId = useRef(null)

  // ---- Connection (token ya key sirf is tab ki memory mein rehti hai) ----
  // Databricks: host = workspace URL, token = access token. GCP: host = project ID, token = service account key.
  const [conn, setConn] = useState({ host: '', token: '', tech })
  const [connStatus, setConnStatus] = useState(null) // null | checking | connected | error
  const [connMessage, setConnMessage] = useState('')
  const [connUser, setConnUser] = useState('')
  const [catalogs, setCatalogs] = useState([])
  const [schemas, setSchemas] = useState([])
  const [schemasLoading, setSchemasLoading] = useState(false)
  const [schemasTick, setSchemasTick] = useState(0) // GCP: load ke baad datasets dobara mangwane ke liye

  const [sideTab, setSideTab] = useState('chat') // chat | projects
  const connected = connStatus === 'connected'

  // ---- Projects aur unki tables ----
  const px = useProjects(conn, connected, sideTab)

  // ---- Har table ki quality, details aur preview ----
  const td = useTableData(conn)

  // ---- Panel state ----
  const [panelOpen, setPanelOpen] = useState(false)
  const [panelMode, setPanelMode] = useState('load') // load = poora wizard, connect = sirf connection
  const [step, setStep] = useState(0) // 0 Connection, 1 Source, 2 Destination
  const [panelKey, setPanelKey] = useState(0)
  const [destKey, setDestKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [panelError, setPanelError] = useState('')
  const [progress, setProgress] = useState([]) // mukammal hue stages
  const [load, setLoad] = useState(null) // { percent, label, status, startedAt, endedAt }
  const [source, setSource] = useState(() => initialSourceFor(tech))
  const [destination, setDestination] = useState(() => initialDestinationFor(tech))
  const [testStatus, setTestStatus] = useState(null)
  const [testMessage, setTestMessage] = useState('')

  const updateSource = (changes) => setSource(prev => ({ ...prev, ...changes }))
  const updateDestination = (changes) => setDestination(prev => ({ ...prev, ...changes }))
  const resetTest = () => { setTestStatus(null); setTestMessage('') }
  const updateMessage = (id, changes) =>
    setMessages(prev => prev.map(m => (m.id === id ? { ...m, ...changes } : m)))

  // Agent ka haal main page ke cards ko batate hain
  const working = busy || messages.some((m) => m.type === 'agent-quality' && m.status === 'loading')
  const status = !connected ? 'off' : working ? 'working' : 'idle'
  useEffect(() => {
    if (onStatus) onStatus(status)
  }, [status])

  // Naya workspace ya token: purana projects aur table ka data hata dete hain
  const resetWorkspaceData = () => {
    px.resetProjects()
    td.reset()
  }

  // Destination ki catalog aur schema (GCP mein project aur dataset, aur naye dataset ka region) khali karna
  const clearTarget = () => updateDestination(isGcp ? { catalog: '', schema: '', region: '' } : { catalog: '', schema: '' })

  // URL ya token badalne par purana connection invalid ho jata hai
  const updateConn = (changes) => {
    setConn(prev => ({ ...prev, ...changes }))
    if (connStatus !== null) {
      setConnStatus(null)
      setConnMessage('')
      setConnUser('')
      setCatalogs([])
      setSchemas([])
      clearTarget()
      resetWorkspaceData()
    }
  }

  const connect = async () => {
    if (!conn.host.trim() || !conn.token.trim()) {
      setConnStatus('error')
      setConnMessage(words.enterLogin)
      return
    }
    setConnStatus('checking')
    setConnMessage('')
    try {
      const data = await connectWorkspace(conn)
      if (data.ok) {
        setConnStatus('connected')
        setConnUser(data.user || '')
        setCatalogs(data.catalogs || [])
        clearTarget()
        resetWorkspaceData()
        setPanelError('')
        if (panelMode === 'connect') {
          // sirf connect karna tha: thodi der "Connected" dikhne dete hain, phir panel band
          setTimeout(() => setPanelOpen(false), 700)
        } else {
          setStep(1) // load wizard mein connect hote hi Source step khul jata hai
        }
      } else {
        setConnStatus('error')
        setConnMessage(data.message || 'Could not connect.')
      }
    } catch {
      setConnStatus('error')
      setConnMessage('Backend not reachable.')
    }
  }

  // Catalog (GCP mein project) chunne par uske schemas (GCP mein datasets) laata hai
  useEffect(() => {
    if (!connected || !destination.catalog) {
      setSchemas([])
      return
    }
    let cancelled = false
    setSchemasLoading(true)
    fetchSchemas(conn, destination.catalog)
      .then((data) => {
        if (!cancelled) setSchemas(data.ok ? data.schemas : [])
      })
      .catch(() => {
        if (!cancelled) setSchemas([])
      })
      .finally(() => {
        if (!cancelled) setSchemasLoading(false)
      })
    return () => { cancelled = true }
  }, [destination.catalog, connected, schemasTick])

  // ---------------- Project aur table kholna ----------------

  // Table ka project dhoondhta hai (list abhi na aayi ho to naam se bana leta hai)
  const projectOf = (t) => {
    const name = t.catalog + '.' + t.schema
    return px.projects.list.find((p) => p.name === name) || { name, catalog: t.catalog, schema: t.schema }
  }

  // Table kholna: pehle uska project khulta hai, phir table. Quality yahan khud nahi chalti,
  // sirf wahi natija dikhta hai jo pehle se maloom ho (chat ya "Check all" se).
  const openTable = (t, known = null) => {
    const p = projectOf(t)
    if (!px.selectedProject || px.selectedProject.name !== p.name) px.selectProject(p)
    td.openTable(t, known)
  }

  // Sidebar se project kholna: table ki chuni hui halat hat jati hai
  const handleSelectProject = (p) => {
    td.clearSelection()
    px.selectProject(p)
  }

  // ---------------- Panel kholna ----------------

  // Poora load wizard (Connection, Source, Destination)
  const openPanel = () => {
    setPanelMode('load')
    setPanelError('')
    setProgress([])
    setLoad(null)
    resetTest()
    // purani file clear hoti hai, panelKey badalne se file input bhi khali ho jata hai
    setSource(prev => ({ ...prev, uploadedFile: null, uploadedPath: '' }))
    setPanelKey(k => k + 1)
    setStep(connected ? 1 : 0) // pehle se connected ho to seedha Source se shuru
    setPanelOpen(true)
  }

  // Sirf connect karne ka chhota panel (koi stepper nahi)
  const openConnectPanel = () => {
    setPanelMode('connect')
    setPanelError('')
    setProgress([])
    setLoad(null)
    setStep(0)
    setPanelOpen(true)
  }

  // ---------------- Chat ----------------

  const handleNewTask = () => {
    if (!inputValue.trim()) return
    const text = inputValue.trim()
    setInputValue('')
    setTask(text)
    setSource(initialSourceFor(tech))
    setDestination(initialDestinationFor(tech))
    setDestKey(k => k + 1)
    setMessages(prev => [
      ...prev,
      { id: newId(), type: 'user-task', content: text },
      { id: newId(), type: 'agent-setup' }
    ])
    openPanel()
  }

  const handleNewChat = () => {
    setMessages([])
    setTask('')
    setInputValue('')
    setPanelOpen(false)
    setPanelError('')
    setProgress([])
    setLoad(null)
    setSource(initialSourceFor(tech))
    setDestination(initialDestinationFor(tech))
    setDestKey(k => k + 1)
    setStep(0)
    lastTarget.current = null
    lastQualityId.current = null
  }

  // Source form ka optional test button
  const testConnection = async () => {
    if (!connected) {
      setTestStatus('error')
      setTestMessage(words.connectFirst)
      return
    }

    if (source.connectionType === 'Upload from PC') {
      if (!source.uploadedFile) {
        setTestStatus('error')
        setTestMessage('Choose a file first.')
        return
      }
      setTestStatus('success')
      setTestMessage('File selected. It will be uploaded in the last step.')
      return
    }

    // Asli test sirf ek source ka hai: Databricks mein UC Volume, Google Cloud mein Cloud Storage
    const testable = isGcp ? 'Google Cloud Storage' : 'UC Volume'
    if (source.connectionType !== testable) {
      setTestStatus('error')
      setTestMessage(isGcp ? 'Path check is only available for Google Cloud Storage.' : 'Real test is only available for UC Volume right now.')
      return
    }
    const path = sourcePathOf(source)
    if (!path.trim()) {
      setTestStatus('error')
      setTestMessage(isGcp ? 'Enter the bucket and the path first.' : 'Enter a path first.')
      return
    }
    setTestStatus('checking')
    setTestMessage('')
    try {
      const data = await testVolumePath(conn, source.connectionType, path)
      setTestStatus(data.ok ? 'success' : 'error')
      setTestMessage(data.message)
    } catch {
      setTestStatus('error')
      setTestMessage('Backend not reachable.')
    }
  }

  const validateSource = () => {
    if (!loadableTypes.includes(source.connectionType)) {
      return isGcp
        ? 'Only Upload from PC and Google Cloud Storage can be loaded right now.'
        : 'Only UC Volume and Upload from PC can be loaded right now.'
    }
    if (source.connectionType === 'Upload from PC' && !source.uploadedFile && !source.uploadedPath) {
      return 'Choose a file first.'
    }
    if (source.connectionType === 'UC Volume' && !source.sourcePath.trim()) {
      return 'Enter the volume path first.'
    }
    if (source.connectionType === 'Google Cloud Storage' && (!source.gcsBucket.trim() || !source.gcsPath.trim())) {
      return 'Enter the bucket and the path first.'
    }
    return ''
  }

  const validateDestination = () => {
    if (!destination.catalog || !destination.schema.trim() || !destination.tableName.trim()) {
      return words.destination
    }
    // Naya dataset (jo list mein nahi) banane ke liye region zaroori hai
    if (isGcp && !schemas.includes(destination.schema) && !destination.region) {
      return 'Choose where the new dataset will be stored.'
    }
    if (destination.writeMode === 'Merge/Upsert' && !destination.mergeKey.trim()) {
      return 'Enter the merge key column.'
    }
    return ''
  }

  // Chat ke card ke liye table ki quality nikalta hai (sirf user ke "Yes" ke baad)
  const checkQuality = async (id, target) => {
    const data = await fetchQuality(conn, target.catalog, target.schema, target.table)
    updateMessage(id, data.ok ? { status: 'ready', content: data } : { status: 'error', content: data })
  }

  // Load ke baad ke sawal par "Yes, check now" (ya "Not now" ke baad "Check quality")
  const handleAskYes = (msg) => {
    const target = msg.target
    // Sawal wala card quality card ban jata hai. Doosre quality cards ka Preview button band,
    // taake galat table na khule.
    setMessages(prev =>
      prev.map(m => {
        if (m.id === msg.id) {
          return {
            ...m,
            type: 'agent-quality',
            status: 'loading',
            content: null,
            previewRequested: false,
            scanning: false,
            scanError: ''
          }
        }
        if (m.type === 'agent-quality') return { ...m, previewRequested: true }
        return m
      })
    )
    lastTarget.current = target
    lastQualityId.current = msg.id
    checkQuality(msg.id, target)
  }

  const handleAskNo = (msg) => {
    updateMessage(msg.id, { status: 'skipped' })
  }

  // Chat ke quality card par "Run full scan"
  const handleChatFullScan = async (msg) => {
    updateMessage(msg.id, { scanning: true, scanError: '' })
    const t = msg.target
    const data = await fetchQuality(conn, t.catalog, t.schema, t.table, 'full')
    if (data.ok) {
      updateMessage(msg.id, { scanning: false, scanError: '', status: 'ready', content: data })
    } else {
      updateMessage(msg.id, { scanning: false, scanError: data.message || 'Full scan failed.' })
    }
  }

  // Chat ke quality card se seedha Projects mein table ka page kholta hai
  const openTableFromChat = (msg) => {
    setSideTab('projects')
    if (!connected) {
      openConnectPanel()
      return
    }
    openTable(msg.target, msg.status === 'ready' ? msg.content : null)
  }

  const handlePreview = async () => {
    const target = lastTarget.current
    if (!target) return
    if (lastQualityId.current) updateMessage(lastQualityId.current, { previewRequested: true })

    const id = newId()
    setMessages(prev => [...prev, { id, type: 'agent-preview', status: 'loading', content: null }])
    const data = await fetchPreview(conn, target.catalog, target.schema, target.table)
    updateMessage(id, data.ok ? { status: 'ready', content: data } : { status: 'error', content: data })
  }

  const handleLoadAnother = () => {
    openPanel()
  }

  const uploadAndSave = async () => {
    const problem = (!connected && words.connectFirst) || validateSource() || validateDestination()
    if (problem) {
      setPanelError(problem)
      return
    }
    setPanelError('')
    setProgress([])
    setBusy(true)
    setLoad({ percent: 2, label: 'Getting started', status: 'running', startedAt: Date.now(), endedAt: null })

    const target = {
      catalog: destination.catalog,
      schema: destination.schema,
      table: destination.tableName
    }

    // Har naye stage par pichla stage "mukammal" list mein chala jata hai
    let current = null
    const finishCurrent = () => {
      if (!current) return
      const finished = current
      setProgress(prev => [...prev, { label: finished, status: 'done' }])
    }
    const stage = (label, percent) => {
      finishCurrent()
      current = label
      setLoad(prev => ({ ...prev, label, percent, status: 'running' }))
    }
    const fail = (message) => {
      setLoad(prev => ({ ...prev, status: 'failed', endedAt: Date.now() }))
      setPanelError(message)
    }

    // Bar ke pehle hisse (0 se base tak) mein upload ya path check hota hai,
    // baaki hissa load ke stages ka hai.
    let base = 10

    try {
      let src = source

      if (src.connectionType === 'Upload from PC') {
        base = 20
        // Databricks mein ek baar upload hui file dobara nahi bhejte. Google Cloud mein file ka format,
        // dataset aur region upload ke waqt hi lagte hain, is liye har baar naya upload (chhota aur sasta).
        if ((isGcp && src.uploadedFile) || !src.uploadedPath) {
          stage(words.uploading, 5)
          const up = isGcp
            ? await uploadFile(conn, src.uploadedFile, destination.catalog, destination.schema, {
                fileFormat: src.fileFormat,
                hasHeader: src.hasHeader,
                delimiter: src.delimiter,
                location: destination.region
              })
            : await uploadFile(conn, src.uploadedFile, destination.catalog, destination.schema)
          if (!up.ok) {
            fail(up.message || 'Upload failed.')
            return
          }
          src = { ...src, uploadedPath: up.path }
          updateSource({ uploadedPath: up.path })
        }
      } else {
        stage('Checking source path', 4)
        const t = await testVolumePath(conn, src.connectionType, sourcePathOf(src))
        if (!t.ok) {
          fail(t.message || 'Source path not found.')
          return
        }
      }

      const final = await runLoadStream(conn, task, src, destination, (event) => {
        if (event.type === 'stage') {
          stage(event.label, base + (event.percent * (100 - base)) / 100)
        }
      })

      if (!final.ok) {
        fail(final.message || 'Load failed. Check the backend terminal.')
        return
      }

      finishCurrent()
      setLoad(prev => ({ ...prev, label: 'All done', percent: 100, status: 'done', endedAt: Date.now() }))

      // Result card, aur uske neeche sawal: quality khud nahi chalti, user se poochte hain
      setMessages(prev => [
        ...prev,
        { id: newId(), type: 'agent-result', content: final },
        { id: newId(), type: 'agent-ask', target, status: 'ask' }
      ])

      // Is project ka purana quality natija ab bharose ka nahi (naya data aa gaya)
      td.forgetProject(target.catalog, target.schema)
      px.refreshAfterLoad(target)
      // GCP: naya dataset ban sakta hai, is liye datasets ki list dobara mangwate hain
      if (isGcp) setSchemasTick(t => t + 1)

      // thodi der 100% dikhne dete hain, phir panel band
      await new Promise(resolve => setTimeout(resolve, 900))
      setPanelOpen(false)
    } catch {
      fail('Backend not reachable.')
    } finally {
      setBusy(false)
    }
  }

  const handleNext = () => {
    setPanelError('')
    if (step === 0) {
      if (connected) setStep(1)
      return
    }
    if (step === 1) {
      const problem = validateSource()
      if (problem) {
        setPanelError(problem)
        return
      }
      setStep(2)
      return
    }
    uploadAndSave()
  }

  const handleBack = () => {
    if (busy) return
    setPanelError('')
    setProgress([])
    setLoad(null)
    setStep(s => Math.max(0, s - 1))
  }

  const loadMode = panelMode === 'load'
  const sp = px.selectedProject
  const spKey = sp ? sp.name : ''
  const tableEntry = sp ? px.tablesMap[spKey] : null
  const tableNames = tableEntry && tableEntry.status === 'ready' ? tableEntry.tables.map((t) => t.name) : []
  const open = td.selected
  const openKey = open ? open.catalog + '.' + open.schema + '.' + open.table : ''

  // Compliance jawab sirf host (GCP mein project) aur agent se judte hain, token ya key kabhi nahi,
  // aur sirf connected hone par
  const answersConn = connected ? { host: conn.host, tech } : null

  return (
    <div className={active ? 'contents' : 'hidden'}>
      <AnswersProvider conn={answersConn}>
        <QualitySizeProvider conn={connected ? conn : null}>
          <div className="min-h-screen bg-[#F2F8F6] flex relative overflow-hidden">
            <Sidebar
              tab={sideTab}
              onTab={setSideTab}
              task={task}
              hasMessages={messages.length > 0}
              onNewChat={handleNewChat}
              connected={connected}
              connUser={connUser}
              projects={px.projects}
              tablesMap={px.tablesMap}
              selected={td.selected}
              selectedProject={px.selectedProject}
              onConnect={openConnectPanel}
              onLoadData={openPanel}
              onRefreshProjects={px.loadProjects}
              onLoadTables={px.loadTables}
              onSelectTable={openTable}
              onSelectProject={handleSelectProject}
              tech={tech}
              agents={agents}
              onAgentChange={onAgentChange}
            />

            {sideTab === 'chat' && (
              <ErrorBoundary resetKey="chat">
                <ChatArea
                  messages={messages}
                  loading={false}
                  inputValue={inputValue}
                  setInputValue={setInputValue}
                  onSend={handleNewTask}
                  onOpenSetup={openPanel}
                  onPreview={handlePreview}
                  onLoadAnother={handleLoadAnother}
                  onFullScan={handleChatFullScan}
                  onOpenTable={openTableFromChat}
                  onAskYes={handleAskYes}
                  onAskNo={handleAskNo}
                  tech={tech}
                />
              </ErrorBoundary>
            )}

            {sideTab === 'projects' && sp && (
              <ErrorBoundary resetKey={spKey + ':' + openKey + ':' + td.tab}>
                <ProjectPage
                  project={sp}
                  tables={tableEntry}
                  selected={td.selected}
                  tab={td.tab}
                  quality={td.quality}
                  details={td.details}
                  preview={td.preview}
                  scanning={td.scanning}
                  scanError={td.scanError}
                  batch={td.batch}
                  onSelectTable={(name) => td.openTable({ catalog: sp.catalog, schema: sp.schema, table: name })}
                  onCheckAll={() => td.checkAll(sp, tableNames)}
                  onStop={td.stopAll}
                  onRetryTables={() => px.retryTables(sp)}
                  onTab={td.changeTab}
                  onRetry={td.retry}
                  onCheckQuality={() => open && td.checkQuality(open)}
                  onSkipQuality={() => open && td.skipQuality(open)}
                  onFullScan={() => open && td.fullScan(open)}
                />
              </ErrorBoundary>
            )}

            {sideTab === 'projects' && !sp && (
              <div className="flex-1 h-screen flex items-center justify-center">
                <div className="flex flex-col items-center text-center max-w-sm px-6">
                  <span className="w-12 h-12 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
                    <IconBox size={24} stroke={1.6} />
                  </span>
                  <p className="text-base font-medium text-[#0B3B34] mt-4">
                    {connected ? 'Pick a project' : words.emptyTitle}
                  </p>
                  <p className="text-sm text-[#4C6B64] mt-1">
                    {connected
                      ? 'Open a project on the left, then pick a table to see its quality, details and governance.'
                      : 'Connect to see your projects and tables.'}
                  </p>
                </div>
              </div>
            )}

            <SidePanel
              open={panelOpen}
              title={loadMode ? words.loadTitle : words.connectTitle}
              steps={loadMode ? words.steps : []}
              currentStep={step}
              onClose={() => setPanelOpen(false)}
              onBack={handleBack}
              onNext={handleNext}
              nextLabel={step === 2 ? 'Upload & Save' : 'Next →'}
              showNext={loadMode ? (step === 0 ? connected : true) : false}
              busy={busy}
              error={panelError}
              progress={progress}
              load={load}
              tech={tech}
            >
              {/* Connection: dono modes mein dikhta hai */}
              <div className={step === 0 ? '' : 'hidden'}>
                <ConnectionForm
                  conn={conn}
                  onChange={updateConn}
                  onConnect={connect}
                  status={connStatus}
                  message={connMessage}
                  user={connUser}
                />
              </div>

              {/* Source (hidden rehta hai, unmount nahi hota, taake chuni hui file na jaye) */}
              <div className={step === 1 ? '' : 'hidden'}>
                <SourceForm
                  key={panelKey}
                  source={source}
                  onChange={updateSource}
                  testStatus={testStatus}
                  testMessage={testMessage}
                  onTest={testConnection}
                  onTestReset={resetTest}
                  tech={tech}
                />
              </div>

              {/* Destination */}
              <div className={step === 2 ? '' : 'hidden'}>
                <DestinationForm
                  key={destKey}
                  destination={destination}
                  onChange={updateDestination}
                  catalogs={catalogs}
                  schemas={schemas}
                  schemasLoading={schemasLoading}
                  connected={connected}
                  tech={tech}
                />
              </div>
            </SidePanel>
          </div>
        </QualitySizeProvider>
      </AnswersProvider>
    </div>
  )
}

export default AgentWorkspace