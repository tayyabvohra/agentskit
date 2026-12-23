import { IconChevronRight, IconTable } from '@tabler/icons-react'
import {
  Bar,
  CARD,
  ErrorBox,
  GovBox,
  Loading,
  Notes,
  Section,
  Tags,
  fmt,
  percent
} from './ProjectParts.jsx'

const SHOW_LIMIT = 8

function Coverage({ label, done, total }) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-sm text-[#0B3B34]">{label}</span>
        <span className="text-sm text-[#0B3B34] tabular-nums">
          {fmt(done)} of {fmt(total)}
        </span>
      </div>
      <Bar value={percent(done, total)} />
    </div>
  )
}

function ProjectGovernance({ state, onRetry, onOpenTable }) {
  const s = state || { status: 'idle', data: null, message: '' }

  if (s.status === 'idle' || s.status === 'loading') {
    return <Loading text="Loading project governance..." />
  }
  if (s.status === 'error') {
    return <ErrorBox message={s.message || 'Could not load project governance.'} onRetry={onRetry} />
  }

  const data = s.data
  const findings = data.findings || []
  const grants = data.grants || []
  const tables = data.tables || []
  const coverage = data.coverage || {
    tables_total: 0,
    tables_described: 0,
    columns_total: 0,
    columns_described: 0
  }

  const undocumented = tables.filter((t) => !t.has_comment)
  const shown = undocumented.slice(0, SHOW_LIMIT)
  const hidden = undocumented.length - shown.length

  return (
    <div className="space-y-6">
      <GovBox findings={findings} />

      <Section title="Documentation">
        <div className={CARD + ' px-4 py-4 space-y-4'}>
          {coverage.tables_total === 0 ? (
            <p className="text-sm text-[#4C6B64]">There are no tables in this project yet.</p>
          ) : (
            <>
              <Coverage label="Tables described" done={coverage.tables_described} total={coverage.tables_total} />
              <Coverage
                label="Columns described"
                done={coverage.columns_described}
                total={coverage.columns_total}
              />
            </>
          )}
        </div>
      </Section>

      {undocumented.length > 0 && (
        <Section title="Tables that need a description">
          <div className={CARD + ' divide-y divide-[#E3EEEA] overflow-hidden'}>
            {shown.map((t) => (
              <button
                key={t.name}
                onClick={() => onOpenTable(t.name)}
                className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-[#F2F8F6] transition"
              >
                <IconTable size={16} stroke={1.5} className="text-[#0F766E] shrink-0" />
                <span className="text-sm font-medium text-[#0B3B34] truncate flex-1">{t.name}</span>
                <IconChevronRight size={16} stroke={1.8} className="text-[#4C6B64] shrink-0" />
              </button>
            ))}
          </div>
          {hidden > 0 && <p className="text-xs text-[#4C6B64] mt-2">and {hidden} more</p>}
        </Section>
      )}

      <Section title="Access">
        {grants.length === 0 ? (
          <p className="text-sm text-[#4C6B64]">
            No permissions are set directly on this project. Access may come from the catalog.
          </p>
        ) : (
          <div className={CARD + ' divide-y divide-[#E3EEEA]'}>
            {grants.map((g) => (
              <div key={g.principal} className="px-4 py-3">
                <p className="text-sm font-medium text-[#0B3B34] break-all">{g.principal}</p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {g.privileges.map((p) => (
                    <span key={p} className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded px-2 py-0.5">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Tags">
        <Tags tags={data.tags} />
      </Section>

      <Notes notes={data.notes} />
    </div>
  )
}

export default ProjectGovernance