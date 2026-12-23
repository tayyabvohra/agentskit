import { useEffect, useState } from 'react'
import { IconBox, IconChevronRight, IconCloud, IconPlus, IconStack, IconTable } from '@tabler/icons-react'
import { getAgent } from '../agents.jsx'

const PREVIEW_COUNT = 5
const EMPTY_PROJECTS = { status: 'idle', list: [], message: '' }
const EMPTY_MAP = {}
const noop = () => {}

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'
const INPUT =
  'w-full text-xs text-[#0B3B34] placeholder-[#6F8C85] bg-white border border-[#D3E5DF] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#0F766E]'

// New chat: halke teal gole ke andar plus, hover par 90 degree ghoomta hai
function NewIcon() {
  return (
    <span className="w-5 h-5 shrink-0 rounded-full bg-[#DCEBE6] text-[#0F5E55] flex items-center justify-center">
      <IconPlus
        size={12}
        stroke={2.6}
        className="transition-transform duration-200 ease-out group-hover:rotate-90"
      />
    </span>
  )
}

// Projects: box, hover par halka tilt aur bada hota hai
function ProjectsIcon() {
  return (
    <IconBox
      size={20}
      stroke={1.6}
      className="transition-transform duration-200 ease-out group-hover:-rotate-[8deg] group-hover:scale-110"
    />
  )
}

// Agent badalne wale card: naam, status aur rang ka gola. Chuna hua agent gehre kinare wala.
const AGENT_ICONS = { databricks: IconStack, gcp: IconCloud }
const AGENT_STATUS = {
  off: { label: 'Not connected', dot: 'bg-[#B9D3CC]' },
  idle: { label: 'Connected · Idle', dot: 'bg-[#2BB596]' },
  working: { label: 'Working', dot: 'bg-[#E0A21F]' }
}

function AgentSwitcher({ agents, current, onChange }) {
  return (
    <div className="space-y-1.5">
      {agents.map((a) => {
        const info = getAgent(a.id)
        const st = AGENT_STATUS[a.status] || AGENT_STATUS.off
        const Icon = AGENT_ICONS[a.id] || IconBox
        const selected = a.id === current
        return (
          <button
            key={a.id}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              if (!selected) onChange(a.id)
            }}
            className={
              'w-full flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ' +
              (selected
                ? 'border-[#0F5E55] bg-[#F2F8F6] ring-[3px] ring-[#E3F2EE]'
                : 'border-[#D3E5DF] bg-white hover:border-[#0F766E]')
            }
          >
            <span className="w-7 h-7 shrink-0 rounded-lg bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
              <Icon size={16} stroke={1.8} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-[#0B3B34] leading-tight truncate">
                {a.name || info.agentName}
              </span>
              <span className="block text-[11px] text-[#4C6B64] truncate">{st.label}</span>
            </span>
            <span className={'ml-auto w-2 h-2 shrink-0 rounded-full ' + st.dot} />
          </button>
        )
      })}
    </div>
  )
}

function Chevron({ open }) {
  const cls = open ? 'text-[#4C6B64] transition-transform rotate-90' : 'text-[#4C6B64] transition-transform'
  return <IconChevronRight size={16} stroke={1.8} className={cls} />
}

function Spinner() {
  return <span className="w-3 h-3 shrink-0 border-2 border-[#BFD9D2] border-t-[#0F766E] rounded-full animate-spin" />
}

const kindOf = (type) => {
  const t = (type || '').toUpperCase()
  if (t.includes('VIEW')) return 'view'
  if (t.includes('STREAMING')) return 'streaming'
  return ''
}

function NavItem({ icon, label, active, onClick }) {
  const cls =
    'group w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm text-left transition ' +
    (active ? 'bg-[#E3F2EE] text-[#0B3B34] font-medium' : 'text-[#2F4F49] hover:bg-[#F2F8F6]')
  return (
    <button onClick={onClick} className={cls}>
      <span className="text-[#0F766E] flex items-center justify-center w-5 h-5 shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  )
}

function SectionLabel({ children }) {
  return <p className="px-2.5 text-xs font-medium text-[#4C6B64] mb-1.5">{children}</p>
}

function ProjectItem({
  project,
  open,
  onToggle,
  state,
  selected,
  isCurrent,
  onSelectTable,
  onRetry
}) {
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)

  const tables = (state && state.tables) || []
  const q = query.trim().toLowerCase()
  const filtered = q ? tables.filter((t) => t.name.toLowerCase().includes(q)) : tables
  const visible = q || showAll ? filtered : filtered.slice(0, PREVIEW_COUNT)
  const hidden = filtered.length - visible.length

  return (
    <div>
      <button
        onClick={onToggle}
        className={
          isCurrent && !selected
            ? 'w-full flex items-center gap-2 px-2 py-2 rounded-lg bg-[#E3F2EE] transition text-left'
            : 'w-full flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-[#F2F8F6] transition text-left'
        }
      >
        <Chevron open={open} />
        <span className="text-sm text-[#0B3B34] truncate" title={project.name}>
          <span className="text-[#4C6B64]">{project.catalog}.</span>
          {project.schema}
        </span>
        {state && state.status === 'ready' && (
          <span className="ml-auto text-xs text-[#4C6B64] tabular-nums">{tables.length}</span>
        )}
      </button>

      {open && (
        <div className="ml-3 pl-2 border-l-2 border-[#BFD9D2] mt-0.5 mb-2">
          {/* Tables */}
          <p className="px-2 pt-1 pb-1 text-[11px] font-medium text-[#4C6B64]">
            Tables{state && state.status === 'ready' ? ' (' + tables.length + ')' : ''}
          </p>

          {(!state || state.status === 'loading') && (
            <div className="flex items-center gap-2 px-2 py-2 text-xs text-[#4C6B64]">
              <Spinner /> Loading tables...
            </div>
          )}

          {state && state.status === 'error' && (
            <div className="px-2 py-2">
              <p className="text-xs text-red-700">{state.message}</p>
              <button onClick={onRetry} className="mt-1 text-xs text-[#0F766E] underline">
                Try again
              </button>
            </div>
          )}

          {state && state.status === 'ready' && (
            <>
              {tables.length === 0 && <p className="px-2 py-2 text-xs text-[#4C6B64]">No tables yet.</p>}

              {tables.length > PREVIEW_COUNT && (
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search tables"
                  className={INPUT + ' mb-1'}
                />
              )}

              {visible.map((t) => {
                const isSelected =
                  selected &&
                  selected.catalog === project.catalog &&
                  selected.schema === project.schema &&
                  selected.table === t.name
                const kind = kindOf(t.type)
                return (
                  <button
                    key={t.name}
                    onClick={() => onSelectTable({ catalog: project.catalog, schema: project.schema, table: t.name })}
                    className={
                      isSelected
                        ? 'w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left transition bg-[#0F5E55] text-white'
                        : 'w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left transition text-[#2F4F49] hover:bg-[#F2F8F6]'
                    }
                  >
                    <IconTable size={16} stroke={1.5} className="shrink-0" />
                    <span className="text-xs truncate" title={t.name}>{t.name}</span>
                    {kind && (
                      <span className={isSelected ? 'ml-auto text-[10px] text-[#BFE6DC]' : 'ml-auto text-[10px] text-[#4C6B64]'}>
                        {kind}
                      </span>
                    )}
                  </button>
                )
              })}

              {q && filtered.length === 0 && <p className="px-2 py-2 text-xs text-[#4C6B64]">No match.</p>}

              {!q && !showAll && hidden > 0 && (
                <button
                  onClick={() => setShowAll(true)}
                  className="px-2 py-1.5 text-xs text-[#0F766E] hover:text-[#0B4F43] transition"
                >
                  Show all {filtered.length}
                </button>
              )}
              {!q && showAll && tables.length > PREVIEW_COUNT && (
                <button
                  onClick={() => setShowAll(false)}
                  className="px-2 py-1.5 text-xs text-[#0F766E] hover:text-[#0B4F43] transition"
                >
                  Show less
                </button>
              )}
              {state.capped && (
                <p className="px-2 py-1 text-[11px] text-[#4C6B64]">Showing the first {tables.length} tables.</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

function Sidebar({
  tab = 'chat',
  onTab = noop,
  task,
  hasMessages,
  onNewChat = noop,
  connected = false,
  connUser = '',
  projects = EMPTY_PROJECTS,
  tablesMap = EMPTY_MAP,
  selected = null,
  selectedProject = null,
  onConnect = noop,
  onLoadData = null,
  onRefreshProjects = noop,
  onLoadTables = noop,
  onSelectTable = noop,
  onSelectProject = noop,
  tech = 'databricks',
  agents = null,
  onAgentChange = noop
}) {
  const agent = getAgent(tech)
  const [open, setOpen] = useState(() => new Set())
  const [filter, setFilter] = useState('')

  // Jo project ya table khula ho, uska project sidebar mein khud khul jata hai
  const selectedKey = selected
    ? selected.catalog + '.' + selected.schema
    : selectedProject
    ? selectedProject.name
    : ''

  useEffect(() => {
    if (!selectedKey) return
    const p = projects.list.find((x) => x.name === selectedKey)
    if (!p) return
    setOpen((prev) => (prev.has(selectedKey) ? prev : new Set(prev).add(selectedKey)))
    onLoadTables(p)
  }, [selectedKey, projects.list])

  // Project kholne par uski tables aati hain aur uska page khulta hai
  const toggle = (p) => {
    const isOpen = open.has(p.name)
    setOpen((prev) => {
      const next = new Set(prev)
      if (isOpen) next.delete(p.name)
      else next.add(p.name)
      return next
    })
    if (!isOpen) {
      onLoadTables(p)
      onSelectProject(p)
    }
  }

  // Load data ka alag handler na mile to purana (Connect wala) handler chalta hai
  const loadData = onLoadData || onConnect

  // New chat dabane par chat reset hoti hai aur Chat page khul jata hai
  const startNewChat = () => {
    onNewChat()
    onTab('chat')
  }

  const f = filter.trim().toLowerCase()
  const shown = f ? projects.list.filter((p) => p.name.toLowerCase().includes(f)) : projects.list

  const onChat = tab === 'chat'
  const onProjects = tab === 'projects'

  return (
    <div className="w-64 shrink-0 h-screen bg-white border-r border-[#D3E5DF] flex flex-col">
      {/* Naam, ya (dono agents dene par) agent badalne wale card */}
      {agents && agents.length > 1 ? (
        <div className="px-3 pt-4 pb-3">
          <AgentSwitcher agents={agents} current={agent.id} onChange={onAgentChange} />
        </div>
      ) : (
        <div className="px-4 pt-5 pb-3">
          <p className="text-base font-medium text-[#0B3B34] px-1">{agent.agentName}</p>
        </div>
      )}

      {/* Menu */}
      <div className="px-3 space-y-0.5">
        <NavItem icon={<NewIcon />} label="New chat" active={onChat && !hasMessages} onClick={startNewChat} />
        <NavItem
          icon={<ProjectsIcon />}
          label="Projects"
          active={onProjects}
          onClick={() => onTab('projects')}
        />
      </div>

      {/* Neeche ka hissa, scroll hota hai */}
      <div className="flex-1 overflow-y-auto px-3 pt-5 pb-4">
        {/* Recents */}
        <SectionLabel>Recents</SectionLabel>
        {hasMessages ? (
          <button
            onClick={() => onTab('chat')}
            className={
              onChat
                ? 'w-full px-2.5 py-2 rounded-lg text-sm text-left transition bg-[#E3F2EE] text-[#0B3B34] font-medium'
                : 'w-full px-2.5 py-2 rounded-lg text-sm text-left transition text-[#2F4F49] hover:bg-[#F2F8F6]'
            }
          >
            <span className="block truncate" title={task}>{task}</span>
          </button>
        ) : (
          <p className="px-2.5 py-1 text-xs text-[#4C6B64]">No chats yet.</p>
        )}

        {/* Projects ka hissa, sirf Projects khulne par */}
        {onProjects && (
          <div className="mt-6 pt-5 border-t border-[#E3EEEA]">
            {!connected ? (
              <div className={'rounded-xl border border-[#D3E5DF] bg-[#F2F8F6] px-4 py-4 ' + SHADOW}>
                <p className="text-sm font-medium text-[#0B3B34]">
                  {agent.id === 'gcp' ? 'Connect Google Cloud' : 'Connect your workspace'}
                </p>
                <p className="text-xs text-[#4C6B64] mt-1">See your projects, tables and their data quality.</p>
                <button
                  onClick={onConnect}
                  className="mt-3 w-full text-sm font-medium text-white bg-[#0F5E55] hover:bg-[#0B4F43] rounded-full px-4 py-2 transition"
                >
                  Connect
                </button>
              </div>
            ) : (
              <>
                {/* Connected card aur alag Load data button */}
                <div className={'rounded-xl border border-[#D3E5DF] bg-[#F2F8F6] px-4 py-3 mb-4 ' + SHADOW}>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#0F766E] shrink-0" />
                    <p className="text-xs font-medium text-[#0B3B34]">Connected</p>
                  </div>
                  {connUser && (
                    <p className="text-xs text-[#4C6B64] mt-1 truncate" title={connUser}>{connUser}</p>
                  )}
                  <button
                    onClick={loadData}
                    className="mt-3 w-full text-sm text-[#0F766E] border border-[#0F766E] bg-white rounded-full px-4 py-1.5 hover:bg-[#E3F2EE] transition"
                  >
                    + Load data
                  </button>
                </div>

                <div className="flex items-center justify-between px-2.5 mb-2">
                  <p className="text-xs font-medium text-[#4C6B64]">
                    Projects{projects.status === 'ready' ? ' (' + projects.list.length + ')' : ''}
                  </p>
                  <button
                    onClick={onRefreshProjects}
                    disabled={projects.status === 'loading'}
                    className="text-xs text-[#0F766E] hover:text-[#0B4F43] transition disabled:opacity-40"
                  >
                    Refresh
                  </button>
                </div>

                {projects.status === 'ready' && projects.list.length > PREVIEW_COUNT && (
                  <input
                    type="text"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Filter projects"
                    className={INPUT + ' mb-2'}
                  />
                )}

                {(projects.status === 'idle' || projects.status === 'loading') && (
                  <div className="flex items-center gap-2 px-2 py-2 text-xs text-[#4C6B64]">
                    <Spinner /> Loading projects...
                  </div>
                )}

                {projects.status === 'error' && (
                  <div className="px-2 py-2">
                    <p className="text-xs text-red-700">{projects.message}</p>
                    <button onClick={onRefreshProjects} className="mt-1 text-xs text-[#0F766E] underline">
                      Try again
                    </button>
                  </div>
                )}

                {projects.status === 'ready' && projects.list.length === 0 && (
                  <p className="px-2 py-2 text-xs text-[#4C6B64]">
                    No projects found. Use Load data to create one.
                  </p>
                )}

                {projects.status === 'ready' && f && shown.length === 0 && projects.list.length > 0 && (
                  <p className="px-2 py-2 text-xs text-[#4C6B64]">No match.</p>
                )}

                {projects.status === 'ready' &&
                  shown.map((p) => (
                    <ProjectItem
                      key={p.name}
                      project={p}
                      open={open.has(p.name)}
                      onToggle={() => toggle(p)}
                      state={tablesMap[p.name]}
                      selected={selected}
                      isCurrent={Boolean(selectedProject) && selectedProject.name === p.name}
                      onSelectTable={onSelectTable}
                      onRetry={() => onLoadTables(p, true)}
                    />
                  ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default Sidebar