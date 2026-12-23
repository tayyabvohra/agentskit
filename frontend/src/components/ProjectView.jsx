import { IconRoute, IconShieldLock } from '@tabler/icons-react'
import ProjectQuality from './ProjectQuality.jsx'
import ProjectMetadata from './ProjectMetadata.jsx'
import ProjectGovernance from './ProjectGovernance.jsx'
import { CARD, plural } from './ProjectParts.jsx'

const TABS = {
  quality: { label: 'Quality', text: 'Data quality across the tables in this project' },
  metadata: { label: 'Metadata', text: 'What this project and its tables contain' },
  governance: { label: 'Governance', text: 'Descriptions, access and what to fix' },
  security: { label: 'Security', text: 'Security risks in this project' },
  flow: { label: 'Data flow', text: 'Where the data comes from and where it goes' }
}

// Jo pages abhi bane nahi, unka saaf aur imandaar page
function SoonCard({ icon, title, text, points, note }) {
  return (
    <div className={CARD + ' px-6 py-8 flex flex-col items-center text-center'}>
      <span className="w-12 h-12 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
        {icon}
      </span>
      <span className="mt-3 text-xs text-[#4C6B64] bg-[#EEF2F1] rounded-full px-2.5 py-0.5">Coming soon</span>
      <h2 className="text-base font-medium text-[#0B3B34] mt-3">{title}</h2>
      <p className="text-sm text-[#4C6B64] mt-1 max-w-sm">{text}</p>
      <ul className="mt-4 space-y-1.5 text-left max-w-sm">
        {points.map((p) => (
          <li key={p} className="text-sm text-[#2F4F49] flex gap-2">
            <span className="text-[#0F766E]">•</span>
            <span>{p}</span>
          </li>
        ))}
      </ul>
      {note && <p className="text-xs text-[#4C6B64] mt-4 max-w-sm">{note}</p>}
    </div>
  )
}

function ProjectView({
  project,
  tab,
  tables,
  quality,
  details,
  onCheck,
  onSkip,
  onStop,
  onOpenTable,
  onRetryTables,
  onRetryDetails
}) {
  const current = TABS[tab] ? tab : 'quality'
  const info = TABS[current]
  const tableList = tables && Array.isArray(tables.tables) ? tables.tables : null
  const count = tables && tables.status === 'ready' && tableList ? tableList.length : null

  // Quality poori chaudai leti hai (list aur tafseel saath saath), baaki pages tang rehte hain
  const bodyWidth = current === 'quality' ? 'max-w-6xl' : 'max-w-3xl'

  return (
    <div className="flex-1 flex flex-col h-screen min-w-0 bg-[#F2F8F6]">
      {/* Header */}
      <div className="px-8 pt-6 pb-5 border-b border-[#D3E5DF] bg-white">
        <div className="max-w-6xl">
          <p className="text-xs text-[#4C6B64]">Project</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <h1 className="text-xl font-medium text-[#0B3B34] break-all">{project.name}</h1>
            {count !== null && (
              <span className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">
                {plural(count, 'table', 'tables')}
              </span>
            )}
          </div>
          <p className="text-sm text-[#4C6B64] mt-3">
            <span className="font-medium text-[#0B3B34]">{info.label}</span>
            {' · ' + info.text}
          </p>
        </div>
      </div>

      {/* Body, header ke barabar left align */}
      <div className="flex-1 overflow-y-auto">
        <div className={bodyWidth + ' px-8 py-6'}>
          {current === 'quality' && (
            <ProjectQuality
              key={project.name}
              project={project}
              tables={tables}
              state={quality}
              onCheck={onCheck}
              onSkip={onSkip}
              onStop={onStop}
              onOpenTable={onOpenTable}
              onRetryTables={onRetryTables}
            />
          )}

          {current === 'metadata' && (
            <ProjectMetadata state={details} onRetry={onRetryDetails} onOpenTable={onOpenTable} />
          )}

          {current === 'governance' && (
            <ProjectGovernance state={details} onRetry={onRetryDetails} onOpenTable={onOpenTable} />
          )}

          {current === 'security' && (
            <SoonCard
              icon={<IconShieldLock size={24} stroke={1.6} />}
              title="Security risks"
              text="This page will point out where this project may be exposed."
              points={[
                'Columns that look like personal data, such as emails, phone numbers or ID numbers',
                'Access that is wider than it needs to be',
                'Tables with no owner, description or tags'
              ]}
              note="It will show risks. It cannot tell you whether a breach has already happened."
            />
          )}

          {current === 'flow' && (
            <SoonCard
              icon={<IconRoute size={24} stroke={1.6} />}
              title="Data flow"
              text="This page will show where your data comes from and where it goes."
              points={[
                'Files loaded through this app and the table each one went into',
                'Which tables feed which, when your workspace has lineage turned on'
              ]}
              note="Lineage depends on your workspace settings, so it may not be available everywhere."
            />
          )}
        </div>
      </div>
    </div>
  )
}

export default ProjectView