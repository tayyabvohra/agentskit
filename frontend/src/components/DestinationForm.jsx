import { useEffect, useState } from 'react'
import { IconLock } from '@tabler/icons-react'
import { inputClass, labelClass, helpClass } from '../utils.jsx'
import { GCP_REGIONS, regionLabel } from '../agents.jsx'

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'
const NEW_SCHEMA = '__new__'
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/
// Google Cloud: dataset mein haroof, number, underscore. Table mein hyphen bhi chalta hai.
const GCP_DATASET_RE = /^[A-Za-z0-9_]+$/
const GCP_TABLE_RE = /^[\p{L}\p{N}_-]+$/u

const MODES = [
  {
    id: 'Overwrite',
    title: 'Overwrite',
    text: 'Replace the table with this file. Running it again gives the same result.'
  },
  {
    id: 'Append',
    title: 'Append',
    text: 'Add these rows to the end of the existing table.'
  },
  {
    id: 'Merge/Upsert',
    title: 'Merge',
    text: 'Update rows that match a key and insert the rest.'
  }
]

function Field({ label, hint, error, children }) {
  return (
    <div>
      <label className={labelClass}>{label}</label>
      {children}
      {error ? <p className="text-xs text-red-700 mt-1.5">{error}</p> : hint && <p className={helpClass}>{hint}</p>}
    </div>
  )
}

function DestinationForm({ destination, onChange, catalogs, schemas, schemasLoading, connected, tech = 'databricks' }) {
  const [creating, setCreating] = useState(false)
  const isGcp = tech === 'gcp'
  const project = isGcp && catalogs.length > 0 ? catalogs[0] : ''

  // Google Cloud mein project ek hi hai (jis se connect kiya), is liye khud lag jata hai
  useEffect(() => {
    if (isGcp && connected && project && destination.catalog !== project) onChange({ catalog: project })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGcp, connected, project, destination.catalog])

  const onCatalogChange = (e) => {
    setCreating(false)
    onChange({ catalog: e.target.value, schema: '' })
  }

  const onSchemaChange = (e) => {
    if (e.target.value === NEW_SCHEMA) {
      setCreating(true)
      onChange({ schema: '' })
    } else {
      setCreating(false)
      // Maujooda dataset ka region badla nahi ja sakta, is liye chuna hua region hata do
      onChange(isGcp ? { schema: e.target.value, region: '' } : { schema: e.target.value })
    }
  }

  // kind: 'dataset' | 'table' | (khali = column ya purana naam)
  const nameError = (value, kind) => {
    if (!value) return ''
    if (isGcp && kind === 'dataset') {
      return GCP_DATASET_RE.test(value) ? '' : 'Use letters, numbers and underscores only.'
    }
    if (isGcp && kind === 'table') {
      return GCP_TABLE_RE.test(value) ? '' : 'Use letters, numbers, underscores and dashes only.'
    }
    return NAME_RE.test(value) ? '' : 'Use letters, numbers and underscores only, and do not start with a number.'
  }

  const words = isGcp
    ? { top: 'Project', mid: 'Dataset', place: 'project', midPlace: 'dataset' }
    : { top: 'Catalog', mid: 'Schema', place: 'catalog', midPlace: 'schema' }

  const fullName = [
    destination.catalog || words.place,
    destination.schema || words.midPlace,
    destination.tableName || 'table'
  ].join('.')

  return (
    <div className="space-y-6">
      {!connected && (
        <div className="rounded-xl border border-[#D3E5DF] bg-[#F2F8F6] px-4 py-3 text-sm text-[#2F4F49]">
          {isGcp
            ? 'Connect to Google Cloud first to pick a dataset.'
            : 'Connect to your workspace first to pick a catalog and schema.'}
        </div>
      )}

      {/* Kahan */}
      <div className="space-y-4">
        {isGcp ? (
          <div>
            <label className={labelClass}>Project</label>
            <div className="flex items-center gap-2 rounded-xl border border-[#D3E5DF] bg-[#F2F8F6] px-3.5 py-2.5 text-sm text-[#0B3B34]">
              <span className="text-[#0F766E] shrink-0">
                <IconLock size={15} stroke={1.8} />
              </span>
              <span className="min-w-0 break-all">{connected && project ? project : 'Not connected'}</span>
              {connected && project && <span className="ml-auto shrink-0 text-[11px] text-[#4C6B64]">connected project</span>}
            </div>
          </div>
        ) : (
          <Field label="Catalog">
            <select
              value={destination.catalog}
              onChange={onCatalogChange}
              disabled={!connected}
              className={inputClass}
            >
              <option value="">{connected ? 'Select a catalog' : 'Not connected'}</option>
              {catalogs.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
        )}

        <Field label={words.mid} error={creating ? nameError(destination.schema, 'dataset') : ''}>
          <select
            value={creating ? NEW_SCHEMA : destination.schema}
            onChange={onSchemaChange}
            disabled={!connected || !destination.catalog}
            className={inputClass}
          >
            <option value="">{schemasLoading ? 'Loading ' + words.midPlace + 's...' : 'Select a ' + words.midPlace}</option>
            {schemas.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
            <option value={NEW_SCHEMA}>{'+ Create new ' + words.midPlace}</option>
          </select>
          {creating && (
            <input
              type="text"
              placeholder={isGcp ? 'new_dataset_name' : 'new_schema_name'}
              value={destination.schema}
              onChange={(e) => onChange({ schema: e.target.value })}
              spellCheck={false}
              className={inputClass + ' mt-2'}
            />
          )}
        </Field>

        {isGcp && creating && (
          <Field
            label="Region for the new dataset"
            hint="Where the data is stored. It cannot be changed later."
            error={destination.schema.trim() && !destination.region ? 'Choose where the new dataset will be stored.' : ''}
          >
            <select
              value={destination.region || ''}
              onChange={(e) => onChange({ region: e.target.value })}
              className={inputClass}
            >
              <option value="">Select a region</option>
              {GCP_REGIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {regionLabel(r.value)}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Table name" error={nameError(destination.tableName, 'table')}>
          <input
            type="text"
            placeholder="sales_data"
            value={destination.tableName}
            onChange={(e) => onChange({ tableName: e.target.value })}
            spellCheck={false}
            className={inputClass}
          />
        </Field>

        {/* Poora naam, jo save hoga */}
        <div className="rounded-xl bg-[#0F5E55] px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.12),0_6px_16px_rgba(0,0,0,0.16)]">
          <p className="text-xs text-[#BFE6DC]">Will be saved as</p>
          <p className="text-sm text-white font-mono mt-1 break-all">{fullName}</p>
        </div>
      </div>

      {/* Kaise */}
      <div>
        <label className={labelClass}>If the table already exists</label>
        <div className="space-y-2">
          {MODES.map((m) => {
            const selected = destination.writeMode === m.id
            const cardClass =
              'w-full text-left rounded-xl border px-4 py-3 transition ' +
              (selected
                ? 'border-[#0F5E55] bg-[#F2F8F6] ring-4 ring-[#E3F2EE] ' + SHADOW
                : 'border-[#D3E5DF] bg-white hover:border-[#0F766E] ' + SHADOW)
            const radioClass =
              'w-4 h-4 shrink-0 rounded-full border-2 flex items-center justify-center ' +
              (selected ? 'border-[#0F5E55]' : 'border-[#B9D3CC]')
            return (
              <button key={m.id} type="button" onClick={() => onChange({ writeMode: m.id })} className={cardClass}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-[#0B3B34]">{m.title}</span>
                  <span className={radioClass}>
                    {selected && <span className="w-2 h-2 rounded-full bg-[#0F5E55]" />}
                  </span>
                </div>
                <p className="text-xs text-[#4C6B64] mt-1">{m.text}</p>
              </button>
            )
          })}
        </div>

        {destination.writeMode === 'Merge/Upsert' && (
          <div className="mt-4">
            <Field
              label="Merge key"
              hint="A column that is unique for each row, like id."
              error={nameError(destination.mergeKey)}
            >
              <input
                type="text"
                placeholder="id"
                value={destination.mergeKey}
                onChange={(e) => onChange({ mergeKey: e.target.value })}
                spellCheck={false}
                className={inputClass}
              />
            </Field>
          </div>
        )}
      </div>
    </div>
  )
}

export default DestinationForm