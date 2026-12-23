import { useEffect, useRef, useState } from 'react'
import { inputClass, labelClass, helpClass } from '../utils.jsx'
import { getAgent } from '../agents.jsx'

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'

// Source ke types ab agents.jsx mein hain (har agent ke apne).

const formatSize = (bytes) =>
  bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + ' MB' : (bytes / 1024).toFixed(1) + ' KB'

function Field({ label, hint, children }) {
  return (
    <div>
      <label className={labelClass}>{label}</label>
      {children}
      {hint && <p className={helpClass}>{hint}</p>}
    </div>
  )
}

function FilePicker({ file, onPick, onClear }) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)

  const handleDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    const dropped = e.dataTransfer.files && e.dataTransfer.files[0]
    if (dropped) onPick(dropped)
  }

  if (file) {
    return (
      <div
        className={
          'flex items-center justify-between gap-3 rounded-xl border border-[#D3E5DF] bg-[#F2F8F6] px-4 py-3 ' +
          SHADOW
        }
      >
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#0B3B34] truncate">{file.name}</p>
          <p className="text-xs text-[#4C6B64] mt-0.5">{formatSize(file.size)}</p>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="text-xs font-medium text-[#4C6B64] hover:text-red-700 transition shrink-0"
        >
          Remove
        </button>
      </div>
    )
  }

  const zoneClass =
    'cursor-pointer rounded-xl border-2 border-dashed px-4 py-8 text-center transition ' +
    (dragging
      ? 'border-[#0F5E55] bg-[#F2F8F6]'
      : 'border-[#B9D3CC] bg-white hover:border-[#0F766E] hover:bg-[#F2F8F6]')

  return (
    <div
      onClick={() => inputRef.current && inputRef.current.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={zoneClass}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.json,.parquet"
        className="hidden"
        onChange={(e) => e.target.files[0] && onPick(e.target.files[0])}
      />
      <p className="text-sm text-[#0B3B34]">
        Drop a file here or <span className="font-medium text-[#0F766E] underline">browse</span>
      </p>
      <p className="text-xs text-[#4C6B64] mt-1">CSV, JSON or Parquet</p>
    </div>
  )
}

function SourceForm({ source, onChange, testStatus, testMessage, onTest, onTestReset, tech = 'databricks' }) {
  const agent = getAgent(tech)
  const isGcp = agent.id === 'gcp'
  const types = agent.sourceTypes
  const loadable = types.filter((x) => x.loadable).map((x) => x.id)
  const typeOk = types.some((x) => x.id === source.connectionType)
  const formats = isGcp ? ['CSV', 'JSON', 'Parquet'] : ['CSV', 'JSON', 'Parquet', 'Delta']
  const formatOk = formats.includes(source.fileFormat)

  // Is agent ke liye type ya format galat chuna hua ho (jaise doosre agent ka) to pehla sahi wala laga do
  useEffect(() => {
    const fix = {}
    if (!typeOk) fix.connectionType = types[0].id
    if (!formatOk) fix.fileFormat = formats[0]
    if (Object.keys(fix).length > 0) onChange(fix)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeOk, formatOk, agent.id])

  const set = (field) => (e) => onChange({ [field]: e.target.value })

  // Bucket ke dabbe mein poora gs://bucket/path paste ho jaye to bucket aur path alag kar do
  const setBucket = (e) => {
    const text = e.target.value
    const m = text.trim().match(/^gs:\/\/([^/]*)\/?(.*)$/i)
    if (m) {
      const change = { gcsBucket: m[1] }
      if (m[2]) change.gcsPath = m[2]
      onChange(change)
    } else {
      onChange({ gcsBucket: text })
    }
  }

  const pickType = (id) => {
    onChange({ connectionType: id })
    onTestReset()
  }

  const pickFile = (file) => {
    const name = file.name.toLowerCase()
    const detected = name.endsWith('.json') ? 'JSON' : name.endsWith('.parquet') ? 'Parquet' : 'CSV'
    onChange({ uploadedFile: file, uploadedPath: '', fileFormat: detected })
    onTestReset()
  }

  const clearFile = () => {
    onChange({ uploadedFile: null, uploadedPath: '' })
    onTestReset()
  }

  const authFieldLabel = () => {
    if (source.authMethod === 'Access Key') return 'Access key'
    if (source.authMethod === 'Service Principal') return 'Client secret'
    if (source.authMethod === 'SAS Token') return 'SAS token'
    return 'Secret'
  }

  const t = typeOk ? source.connectionType : ''

  return (
    <div className="space-y-6">
      {/* Source ke type, cards ki shakal mein */}
      <div>
        <label className={labelClass}>{isGcp ? 'Where is the file?' : 'Source type'}</label>
        <div className="grid grid-cols-2 gap-2">
          {types.map((item) => {
            const selected = t === item.id
            const cardClass =
              'text-left rounded-xl border px-3.5 py-3 transition ' +
              (selected
                ? 'border-[#0F5E55] bg-[#F2F8F6] ring-4 ring-[#E3F2EE] ' + SHADOW
                : 'border-[#D3E5DF] bg-white hover:border-[#0F766E] ' + SHADOW)
            const radioClass =
              'w-4 h-4 shrink-0 rounded-full border-2 flex items-center justify-center ' +
              (selected ? 'border-[#0F5E55]' : 'border-[#B9D3CC]')
            return (
              <button key={item.id} type="button" onClick={() => pickType(item.id)} className={cardClass}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#0B3B34]">{item.title}</span>
                  <span className={radioClass}>
                    {selected && <span className="w-2 h-2 rounded-full bg-[#0F5E55]" />}
                  </span>
                </div>
                <p className="text-xs text-[#4C6B64] mt-1">{item.text}</p>
              </button>
            )
          })}
        </div>
      </div>

      {/* Type ke hisaab se fields */}
      {t === 'UC Volume' && (
        <Field label="File path" hint="Full path of the file inside a Unity Catalog volume.">
          <input
            type="text"
            placeholder="/Volumes/catalog/schema/volume/file.csv"
            value={source.sourcePath}
            onChange={set('sourcePath')}
            spellCheck={false}
            className={inputClass}
          />
        </Field>
      )}

      {t === 'Upload from PC' && (
        <Field
          label="File"
          hint={
            isGcp
              ? 'The file is uploaded to your Google Cloud project in the last step.'
              : 'The file is uploaded to your workspace in the last step.'
          }
        >
          <FilePicker file={source.uploadedFile} onPick={pickFile} onClear={clearFile} />
        </Field>
      )}

      {t === 'Google Cloud Storage' && (
        <div className="space-y-4">
          <Field label="Bucket">
            <input
              type="text"
              placeholder="my-bucket"
              value={source.gcsBucket || ''}
              onChange={setBucket}
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
            />
          </Field>
          <Field label="Path in bucket" hint="One * is allowed, like sales/*.csv.">
            <input
              type="text"
              placeholder="sales/sales.csv"
              value={source.gcsPath || ''}
              onChange={set('gcsPath')}
              autoComplete="off"
              spellCheck={false}
              className={inputClass + ' font-mono'}
            />
          </Field>
        </div>
      )}

      {t === 'ADLS Gen2' && (
        <div className="space-y-4">
          <Field label="Storage account">
            <input
              type="text"
              placeholder="mystorageaccount"
              value={source.storageAccount}
              onChange={set('storageAccount')}
              className={inputClass}
            />
          </Field>
          <Field label="Container">
            <input
              type="text"
              placeholder="landing"
              value={source.containerBucket}
              onChange={set('containerBucket')}
              className={inputClass}
            />
          </Field>
          <Field label="Path in container">
            <input
              type="text"
              placeholder="sales/sales.csv"
              value={source.sourcePath}
              onChange={set('sourcePath')}
              className={inputClass}
            />
          </Field>
          <Field label="Authentication">
            <select value={source.authMethod} onChange={set('authMethod')} className={inputClass}>
              <option>Access Key</option>
              <option>Service Principal</option>
              <option>SAS Token</option>
            </select>
          </Field>
          <Field label={authFieldLabel()}>
            <input
              type="password"
              value={source.secretValue}
              onChange={set('secretValue')}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </div>
      )}

      {t === 'S3' && (
        <div className="space-y-4">
          <Field label="Bucket">
            <input
              type="text"
              placeholder="my-bucket"
              value={source.containerBucket}
              onChange={set('containerBucket')}
              className={inputClass}
            />
          </Field>
          <Field label="Path or prefix">
            <input
              type="text"
              placeholder="landing/sales/sales.csv"
              value={source.sourcePath}
              onChange={set('sourcePath')}
              className={inputClass}
            />
          </Field>
          <Field label="Region">
            <input
              type="text"
              placeholder="us-east-1"
              value={source.region}
              onChange={set('region')}
              className={inputClass}
            />
          </Field>
          <Field label="Authentication">
            <select value={source.authMethod} onChange={set('authMethod')} className={inputClass}>
              <option>Access Key</option>
              <option>IAM Role</option>
            </select>
          </Field>
          {source.authMethod === 'Access Key' && (
            <Field label="Secret access key">
              <input
                type="password"
                value={source.secretValue}
                onChange={set('secretValue')}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
          )}
        </div>
      )}

      {t === 'GCS' && (
        <div className="space-y-4">
          <Field label="Bucket">
            <input
              type="text"
              placeholder="my-bucket"
              value={source.containerBucket}
              onChange={set('containerBucket')}
              className={inputClass}
            />
          </Field>
          <Field label="Path or prefix">
            <input
              type="text"
              placeholder="landing/sales/sales.csv"
              value={source.sourcePath}
              onChange={set('sourcePath')}
              className={inputClass}
            />
          </Field>
          <Field label="Service account key (JSON)">
            <input
              type="password"
              value={source.secretValue}
              onChange={set('secretValue')}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </div>
      )}

      {t === 'External Database' && (
        <div className="space-y-4">
          <Field label="Database type">
            <select value={source.dbType} onChange={set('dbType')} className={inputClass}>
              <option>PostgreSQL</option>
              <option>MySQL</option>
              <option>SQL Server</option>
              <option>Oracle</option>
              <option>Snowflake</option>
            </select>
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <Field label="Host">
                <input type="text" value={source.dbHost} onChange={set('dbHost')} className={inputClass} />
              </Field>
            </div>
            <Field label="Port">
              <input type="text" value={source.dbPort} onChange={set('dbPort')} className={inputClass} />
            </Field>
          </div>
          <Field label="Database name">
            <input type="text" value={source.dbName} onChange={set('dbName')} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Username">
              <input
                type="text"
                value={source.dbUser}
                onChange={set('dbUser')}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                value={source.dbPassword}
                onChange={set('dbPassword')}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Table or query">
            <input
              type="text"
              placeholder="customers or SELECT * FROM ..."
              value={source.dbTableOrQuery}
              onChange={set('dbTableOrQuery')}
              className={inputClass}
            />
          </Field>
        </div>
      )}

      {/* File format (databases ke liye nahi) */}
      {t !== 'External Database' && (
        <div className="space-y-4">
          <Field label="File format">
            <select value={formatOk ? source.fileFormat : formats[0]} onChange={set('fileFormat')} className={inputClass}>
              {formats.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            {isGcp && source.fileFormat === 'JSON' && (
              <p className={helpClass}>One JSON object per line (newline-delimited JSON).</p>
            )}
          </Field>

          {source.fileFormat === 'CSV' && (
            <>
              <Field label="Delimiter">
                <select value={source.delimiter} onChange={set('delimiter')} className={inputClass}>
                  <option>Comma (,)</option>
                  <option>Tab</option>
                  <option>Pipe (|)</option>
                  <option>Semicolon (;)</option>
                </select>
              </Field>

              <button
                type="button"
                role="switch"
                aria-checked={source.hasHeader}
                onClick={() => onChange({ hasHeader: !source.hasHeader })}
                className={
                  'w-full flex items-center justify-between rounded-xl border border-[#D3E5DF] bg-white px-4 py-3 hover:border-[#0F766E] transition ' +
                  SHADOW
                }
              >
                <span className="text-sm text-[#0B3B34]">First row is a header</span>
                <span
                  className={
                    'w-9 h-5 rounded-full p-0.5 transition ' + (source.hasHeader ? 'bg-[#0F5E55]' : 'bg-[#B9D3CC]')
                  }
                >
                  <span
                    className={
                      'block w-4 h-4 rounded-full bg-white shadow transition-transform ' +
                      (source.hasHeader ? 'translate-x-4' : '')
                    }
                  />
                </span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Path check (sirf UC Volume ke liye) */}
      {t === 'UC Volume' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={onTest}
            disabled={testStatus === 'checking'}
            className="w-full text-sm text-[#0F766E] border border-[#0F766E] rounded-full px-4 py-2 hover:bg-[#E3F2EE] transition disabled:opacity-60"
          >
            {testStatus === 'checking' ? 'Checking...' : 'Check path'}
          </button>
          {testStatus === 'success' && (
            <div className="rounded-xl bg-[#E3F2EE] border border-[#7CC9B3] px-4 py-3 text-sm text-[#0B4F43]">
              {testMessage}
            </div>
          )}
          {testStatus === 'error' && (
            <div className="rounded-xl bg-red-50 border border-red-300 px-4 py-3 text-sm text-red-900">
              {testMessage}
            </div>
          )}
        </div>
      )}

      {/* Jo types abhi load nahi ho sakte */}
      {t && !loadable.includes(t) && (
        <div className="rounded-xl bg-[#FBF1E0] border border-[#E2B97A] px-4 py-3 text-sm text-[#7A4A08]">
          Loading from this source is not available yet. For now choose UC Volume or Upload from PC.
        </div>
      )}
    </div>
  )
}

export default SourceForm