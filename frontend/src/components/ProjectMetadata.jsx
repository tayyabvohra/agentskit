import { IconChevronRight, IconTable } from '@tabler/icons-react'
import {
  CARD,
  ErrorBox,
  Loading,
  Notes,
  Row,
  Section,
  Tags,
  fmt,
  plural,
  stamp,
  typeLabel
} from './ProjectParts.jsx'

function TableRow({ table, onOpen }) {
  const described = table.has_comment
  return (
    <button
      onClick={() => onOpen(table.name)}
      className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-[#F2F8F6] transition"
    >
      <IconTable size={16} stroke={1.5} className="text-[#0F766E] shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-[#0B3B34] truncate">{table.name}</span>
          <span className="shrink-0 text-[11px] text-[#4C6B64] bg-[#DCEBE6] rounded-full px-2.5 py-0.5">
            {typeLabel(table.type)}
          </span>
        </div>
        <p className="text-xs text-[#4C6B64] mt-0.5">
          {plural(table.columns, 'column', 'columns')}
          {table.columns > 0 ? ' · ' + table.described_columns + ' described' : ''}
        </p>
      </div>
      <span
        className={
          described
            ? 'shrink-0 text-xs text-[#0B4F43] bg-[#D9F2EA] rounded-full px-2.5 py-0.5'
            : 'shrink-0 text-xs text-[#7A4A08] bg-[#FBE3BC] rounded-full px-2.5 py-0.5'
        }
      >
        {described ? 'Described' : 'No description'}
      </span>
      <IconChevronRight size={16} stroke={1.8} className="text-[#4C6B64] shrink-0" />
    </button>
  )
}

function ProjectMetadata({ state, onRetry, onOpenTable }) {
  const s = state || { status: 'idle', data: null, message: '' }

  if (s.status === 'idle' || s.status === 'loading') {
    return <Loading text="Loading project details..." />
  }
  if (s.status === 'error') {
    return <ErrorBox message={s.message || 'Could not load project details.'} onRetry={onRetry} />
  }

  const data = s.data
  const d = data.details || {}
  const tables = data.tables || []
  const coverage = data.coverage || { tables_total: tables.length }
  const views = d.views || 0

  let tablesText = plural(coverage.tables_total, 'table', 'tables')
  if (views > 0) tablesText += ' (' + plural(views, 'view', 'views') + ')'

  return (
    <div className="space-y-6">
      <Section title="Description">
        {d.comment ? (
          <p className="text-sm text-[#0B3B34] leading-relaxed">{d.comment}</p>
        ) : (
          <p className="text-sm text-[#9A5B0B]">No description.</p>
        )}
      </Section>

      <Section title="About this project">
        <div className={CARD + ' divide-y divide-[#E3EEEA]'}>
          <Row label="Owner" value={d.owner} />
          <Row label="Tables" value={tablesText} />
          <Row label="Created" value={stamp(d.created_at, d.created_by)} />
          <Row label="Last updated" value={stamp(d.updated_at, d.updated_by)} />
          {d.location && <Row label="Location" value={d.location} />}
        </div>
      </Section>

      <Section title={'Tables (' + fmt(coverage.tables_total) + ')'}>
        {tables.length === 0 ? (
          <div className={CARD + ' px-5 py-5'}>
            <p className="text-sm text-[#4C6B64]">There are no tables in this project yet.</p>
          </div>
        ) : (
          <div className={CARD + ' divide-y divide-[#E3EEEA] overflow-hidden'}>
            {tables.map((t) => (
              <TableRow key={t.name} table={t} onOpen={onOpenTable} />
            ))}
          </div>
        )}
        {data.capped && (
          <p className="text-xs text-[#4C6B64] mt-2">Showing the first {tables.length} tables.</p>
        )}
      </Section>

      <Section title="Tags">
        <Tags tags={data.tags} />
      </Section>

      <Notes notes={data.notes} />
    </div>
  )
}

export default ProjectMetadata