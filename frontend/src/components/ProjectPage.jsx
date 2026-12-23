import { IconTable } from '@tabler/icons-react'
import TableList from './TableList.jsx'
import TablePanel from './TablePanel.jsx'
import { CARD, plural } from './ProjectParts.jsx'
import { keyOf } from '../useTableData.jsx'

const IDLE = { status: 'idle', data: null, message: '' }
const noop = () => {}

// Project ka ek hi page: baayen taraf tables, daayen taraf chuni hui table ki saari tafseel.
// Header aur neeche ka hissa ek hi centered column mein hain, dono ki chaudai barabar.
function ProjectPage({
  project,
  tables,
  selected,
  tab,
  quality,
  details,
  preview,
  scanning,
  scanError,
  batch,
  onSelectTable,
  onCheckAll,
  onStop,
  onRetryTables,
  onTab,
  onRetry,
  onCheckQuality = noop,
  onSkipQuality = noop,
  onFullScan = noop
}) {
  const list = tables && Array.isArray(tables.tables) ? tables.tables : null
  const count = tables && tables.status === 'ready' && list ? list.length : null

  const open =
    selected && selected.catalog === project.catalog && selected.schema === project.schema ? selected : null
  const key = open ? keyOf(open) : ''

  return (
    <div className="flex-1 flex flex-col h-screen min-w-0 bg-[#F2F8F6]">
      {/* Header */}
      <div className="border-b border-[#D3E5DF] bg-white">
        <div className="max-w-[1280px] mx-auto px-8 pt-6 pb-5">
          <p className="text-xs text-[#4C6B64]">Project</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <h1 className="text-xl font-medium text-[#0B3B34] break-all">{project.name}</h1>
            {count !== null && (
              <span className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">
                {plural(count, 'table', 'tables')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Body: baayen taraf list, daayen taraf tafseel */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[1280px] mx-auto px-8 py-6 grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-6 items-start">
          <div className="min-w-0 lg:sticky lg:top-0">
            <TableList
              project={project}
              tables={tables}
              quality={quality}
              batch={batch}
              selected={open}
              onSelect={onSelectTable}
              onCheckAll={onCheckAll}
              onStop={onStop}
              onRetryTables={onRetryTables}
            />
          </div>

          <div className="min-w-0">
            {open ? (
              <TablePanel
                target={open}
                tab={tab}
                onTab={onTab}
                quality={quality[key] || IDLE}
                details={details[key] || IDLE}
                preview={preview[key] || IDLE}
                scanning={Boolean(scanning[key])}
                scanError={scanError[key] || ''}
                onFullScan={onFullScan}
                onRetry={onRetry}
                onCheckQuality={onCheckQuality}
                onSkipQuality={onSkipQuality}
              />
            ) : (
              <div className={CARD + ' px-6 py-12 flex flex-col items-center text-center'}>
                <span className="w-12 h-12 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
                  <IconTable size={24} stroke={1.6} />
                </span>
                <h2 className="text-base font-medium text-[#0B3B34] mt-4">Pick a table</h2>
                <p className="text-sm text-[#4C6B64] mt-1 max-w-sm">
                  Choose a table on the left to see its quality, details, governance and preview.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default ProjectPage