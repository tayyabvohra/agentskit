import QualityWizard from './QualityWizard.jsx'
import PreviewTable from './PreviewTable.jsx'
import Regulations, { CheckList } from './Regulations.jsx'
import { securityChecks } from '../tableChecks.jsx'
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
  { id: 'details', label: 'Metadata' },
  { id: 'governance', label: 'Governance' },
  { id: 'security', label: 'Security' },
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

// Google Cloud ki apni maloomat (backend details.extra mein deta hai, Databricks mein nahi hoti)
const extraTiles = (details) =>
  Array.isArray(details.extra)
    ? details.extra.filter((x) => x && x.label && asText(x.value).trim() !== '')
    : []

// Lambi value ko poori chaudai milti hai
const isWide = (item) => asText(item.value).length > 24

function GoogleCloudCard({ tiles }) {
  return (
    <div className={CARD + ' mt-3 px-4 py-4'}>
      <span className="inline-flex items-center text-[11px] font-semibold text-[#0F766E] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">
        Google Cloud
      </span>
      <div className="grid grid-cols-2 gap-2 mt-3">
        {tiles.map((t) => (
          <div
            key={t.label}
            className={'rounded-xl border border-[#D3E5DF] bg-[#F2F8F6] px-3 py-2 ' + (isWide(t) ? 'col-span-2' : '')}
          >
            <p className="text-[11px] text-[#4C6B64]">{t.label}</p>
            <p className="text-[13px] font-semibold text-[#0B3B34] mt-0.5 break-words">{asText(t.value)}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- Security tab ---------- */

function SecurityTab({ data }) {
  const rows = securityChecks(data)
  const count = (s) => rows.filter((r) => r.status === s).length

  return (
    <div className="space-y-4">
      <CheckList rows={rows} counts={{ look: count('look'), ok: count('ok'), hand: count('hand') }} />
      <p className="text-xs text-[#4C6B64]">
        Based on column names, permissions and tags. Your data is not read. These are hints, not a security audit.
      </p>
    </div>
  )
}

/* ---------- Metadata tab ---------- */

function DetailsTab({ data }) {
  const d = data.details
  const external = d.type === 'EXTERNAL' || Boolean(d.location)
  const isGcp = Array.isArray(d.extra)
  const tiles = extraTiles(d)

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
          {!isGcp && <Row label="Files" value={asText(d.files)} />}
          <Row label="Created" value={stamp(d.created_at, d.created_by)} />
          <Row label="Last updated" value={stamp(d.updated_at, d.updated_by)} />
          {external && <Row label="Location" value={d.location} />}
        </div>
        {tiles.length > 0 && <GoogleCloudCard tiles={tiles} />}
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

/* ---------- Governance tab ---------- */

function GovernanceTab({ data, quality, target }) {
  const total = data.columns.length
  const described = data.columns.filter((c) => c.comment).length
  const share = total ? Math.round((described * 100) / total) : 0
  const tableDescribed = Boolean(data.details.comment)

  return (
    <div className="space-y-6">
      <GovBox findings={data.findings} />

      <Section title="Regulations">
        <Regulations data={data} quality={quality} target={target} />
      </Section>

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
            {Array.isArray(data.details.extra)
              ? 'No permissions are set directly on this table. Access may come from the dataset or the project.'
              : 'No permissions are set directly on this table. Access may come from the catalog or schema.'}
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

/* ---------- Panel ---------- */

function TablePanel({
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
  const needsDetails = tab === 'details' || tab === 'governance' || tab === 'security'

  return (
    <div className="min-w-0">
      {/* Naam aur tabs */}
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-xl font-medium text-[#0B3B34] break-all">{target.table}</h2>
        {d && d.type && (
          <span className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">{typeLabel(d.type)}</span>
        )}
        {d && d.format && (
          <span className="text-xs text-[#0B3B34] bg-[#E3F2EE] rounded-full px-2.5 py-0.5">{d.format}</span>
        )}
      </div>

      <div className="flex gap-6 mt-3 mb-5 border-b border-[#D3E5DF] overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => onTab(t.id)}
            className={
              tab === t.id
                ? 'pb-3 text-sm border-b-2 border-[#0F766E] text-[#0B3B34] font-medium -mb-px'
                : 'pb-3 text-sm border-b-2 border-transparent text-[#4C6B64] hover:text-[#0B3B34] -mb-px'
            }
          >
            {t.label}
          </button>
        ))}
      </div>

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

      {needsDetails && (
        <>
          {(details.status === 'idle' || details.status === 'loading') && (
            <Loading text="Loading table details..." />
          )}
          {details.status === 'error' && <ErrorBox message={details.message} onRetry={() => onRetry('details')} />}
          {details.status === 'ready' && tab === 'details' && <DetailsTab data={details.data} />}
          {details.status === 'ready' && tab === 'governance' && (
            <GovernanceTab data={details.data} quality={quality} target={target} />
          )}
          {details.status === 'ready' && tab === 'security' && <SecurityTab data={details.data} />}
        </>
      )}

      {tab === 'preview' && (
        <>
          {(preview.status === 'idle' || preview.status === 'loading') && <Loading text="Loading rows..." />}
          {preview.status === 'error' && <ErrorBox message={preview.message} onRetry={() => onRetry('preview')} />}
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
              <PreviewTable columns={preview.data.columns} rows={preview.data.rows} maxHeightClass="max-h-[32rem]" />
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default TablePanel