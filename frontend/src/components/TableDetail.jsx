import QualityWizard from './QualityWizard.jsx'
import PreviewTable from './PreviewTable.jsx'
import {
  CARD,
  ErrorBox,
  GovBox,
  Loading,
  Notes,
  Row,
  Section,
  Tags,
  stamp,
  typeLabel
} from './ProjectParts.jsx'

const TABS = [
  { id: 'quality', label: 'Quality' },
  { id: 'details', label: 'Details' },
  { id: 'governance', label: 'Governance' },
  { id: 'preview', label: 'Preview' }
]

const noop = () => {}

const asText = (v) => (v === null || v === undefined ? '' : String(v))

const formatBytes = (value) => {
  const n = Number(value)
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return ''
  if (n < 1024) return n + ' B'
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i += 1
  }
  return v.toFixed(1) + ' ' + units[i]
}

function DetailsTab({ data }) {
  const d = data.details
  const external = d.type === 'EXTERNAL' || Boolean(d.location)

  return (
    <div className="space-y-6">
      <Section title="Description">
        {d.comment ? (
          <p className="text-sm text-[#0B3B34] leading-relaxed">{d.comment}</p>
        ) : (
          <p className="text-sm text-[#9A5B0B]">No description.</p>
        )}
      </Section>

      <Section title="About this table">
        <div className={CARD + ' divide-y divide-[#E3EEEA]'}>
          <Row label="Owner" value={d.owner} />
          <Row label="Type" value={typeLabel(d.type)} />
          <Row label="Format" value={d.format} />
          <Row label="Size" value={formatBytes(d.size_bytes)} />
          <Row label="Files" value={asText(d.files)} />
          <Row label="Created" value={stamp(d.created_at, d.created_by)} />
          <Row label="Last updated" value={stamp(d.updated_at, d.updated_by)} />
          {external && <Row label="Location" value={d.location} />}
        </div>
      </Section>

      <Section title={'Columns (' + data.columns.length + ')'}>
        <div className={CARD + ' divide-y divide-[#E3EEEA]'}>
          {data.columns.map((c) => (
            <div key={c.name} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#0B3B34] truncate">{c.name}</span>
                <span className="text-[11px] text-[#4C6B64] bg-[#DCEBE6] rounded-full px-2.5 py-0.5 shrink-0">
                  {c.type}
                </span>
              </div>
              <p className={c.comment ? 'text-sm mt-1 text-[#0B3B34]' : 'text-sm mt-1 text-[#8AA39C]'}>
                {c.comment || 'No description'}
              </p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Tags">
        <Tags tags={data.tags} />
      </Section>

      <Notes notes={data.notes} />
    </div>
  )
}

function GovernanceTab({ data }) {
  const total = data.columns.length
  const described = data.columns.filter((c) => c.comment).length
  const share = total ? Math.round((described * 100) / total) : 0
  const tableDescribed = Boolean(data.details.comment)

  return (
    <div className="space-y-6">
      <GovBox findings={data.findings} />

      <Section title="Documentation">
        <div className={CARD + ' px-4 py-4 space-y-4'}>
          <div className="flex items-center justify-between">
            <span className="text-sm text-[#0B3B34]">Table description</span>
            <span
              className={
                tableDescribed ? 'text-sm font-medium text-[#0F766E]' : 'text-sm font-medium text-[#9A5B0B]'
              }
            >
              {tableDescribed ? 'Yes' : 'No'}
            </span>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-[#0B3B34]">Columns described</span>
              <span className="text-sm text-[#0B3B34] tabular-nums">{described} of {total}</span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-[#DCEBE6] overflow-hidden">
              <div className="h-full rounded-full bg-[#0F766E]" style={{ width: share + '%' }} />
            </div>
          </div>
        </div>
      </Section>

      <Section title="Access">
        {data.grants.length === 0 ? (
          <p className="text-sm text-[#4C6B64]">
            No permissions are set directly on this table. Access may come from the catalog or schema.
          </p>
        ) : (
          <div className={CARD + ' divide-y divide-[#E3EEEA]'}>
            {data.grants.map((g) => (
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

function TableDetail({
  target,
  tab,
  onTab,
  quality,
  details,
  preview,
  scanning,
  scanError,
  onFullScan,
  onRetry,
  onCheckQuality = noop,
  onSkipQuality = noop
}) {
  const d = details.data && details.data.details
  const tableKey = target.catalog + '.' + target.schema + '.' + target.table

  // Quality aur Preview poori chaudai lete hain, baaki tabs tang rehte hain
  const wide = tab === 'quality' || tab === 'preview'
  const bodyWidth = wide ? 'max-w-6xl' : 'max-w-3xl'

  return (
    <div className="flex-1 flex flex-col h-screen min-w-0 bg-[#F2F8F6]">
      {/* Header aur tabs */}
      <div className="px-8 pt-6 border-b border-[#D3E5DF] bg-white">
        <div className="max-w-6xl">
          <p className="text-xs text-[#4C6B64] break-all">{target.catalog + '.' + target.schema}</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <h1 className="text-xl font-medium text-[#0B3B34] break-all">{target.table}</h1>
            {d && d.type && (
              <span className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">
                {typeLabel(d.type)}
              </span>
            )}
            {d && d.format && (
              <span className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">{d.format}</span>
            )}
          </div>

          <div className="flex gap-6 mt-5">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => onTab(t.id)}
                className={
                  tab === t.id
                    ? 'pb-3 text-sm border-b-2 border-[#0F766E] text-[#0B3B34] font-medium'
                    : 'pb-3 text-sm border-b-2 border-transparent text-[#4C6B64] hover:text-[#0B3B34]'
                }
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Body, header ke barabar left align */}
      <div className="flex-1 overflow-y-auto">
        <div className={bodyWidth + ' px-8 py-6'}>
          {tab === 'quality' && (
            <QualityWizard
              key={tableKey}
              target={target}
              quality={quality}
              scanning={scanning}
              scanError={scanError}
              onCheck={onCheckQuality}
              onSkip={onSkipQuality}
              onFullScan={onFullScan}
            />
          )}

          {(tab === 'details' || tab === 'governance') && (
            <>
              {(details.status === 'idle' || details.status === 'loading') && (
                <Loading text="Loading table details..." />
              )}
              {details.status === 'error' && (
                <ErrorBox message={details.message} onRetry={() => onRetry('details')} />
              )}
              {details.status === 'ready' && tab === 'details' && <DetailsTab data={details.data} />}
              {details.status === 'ready' && tab === 'governance' && <GovernanceTab data={details.data} />}
            </>
          )}

          {tab === 'preview' && (
            <>
              {(preview.status === 'idle' || preview.status === 'loading') && <Loading text="Loading rows..." />}
              {preview.status === 'error' && (
                <ErrorBox message={preview.message} onRetry={() => onRetry('preview')} />
              )}
              {preview.status === 'ready' && (
                <div className={CARD + ' overflow-hidden'}>
                  <div className="px-4 py-3 border-b border-[#E3EEEA] flex items-center justify-between">
                    <p className="text-sm font-medium text-[#0B3B34]">Preview</p>
                    <p className="text-sm text-[#4C6B64]">
                      {preview.data.rows.length === 0
                        ? 'No rows'
                        : 'First ' + preview.data.rows.length + (preview.data.rows.length === 1 ? ' row' : ' rows')}
                    </p>
                  </div>
                  <PreviewTable
                    columns={preview.data.columns}
                    rows={preview.data.rows}
                    maxHeightClass="max-h-[32rem]"
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default TableDetail