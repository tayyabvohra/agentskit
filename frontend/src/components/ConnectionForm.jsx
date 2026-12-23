import { useMemo, useRef, useState } from 'react'
import { IconArrowLeft, IconCheck, IconClipboard, IconFile, IconLock } from '@tabler/icons-react'
import { inputClass, labelClass, helpClass } from '../utils.jsx'

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'

// Ek asli key file lagbhag 2.5 KB ki hoti hai. Backend 20,000 se bade ko wapas kar deta hai.
const MAX_KEY_CHARS = 15000

/* ---------- Dono agents ke saath ke hisse ---------- */

function ConnectedBox({ user }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-[#0F5E55] px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.12),0_6px_16px_rgba(0,0,0,0.16)]">
      <span className="w-8 h-8 shrink-0 rounded-full bg-white/20 text-white flex items-center justify-center">
        <IconCheck size={18} stroke={2.2} />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">Connected</p>
        {user && <p className="text-xs text-[#BFE6DC] mt-0.5 break-all">{user}</p>}
      </div>
    </div>
  )
}

function ErrorBox({ message }) {
  return <div className="rounded-xl bg-red-50 border border-red-300 px-4 py-3 text-sm text-red-900">{message}</div>
}

function LockNote({ text }) {
  return (
    <div className={'flex items-start gap-2.5 rounded-xl border border-[#D3E5DF] bg-[#F2F8F6] px-4 py-3 ' + SHADOW}>
      <span className="text-[#0F766E] mt-0.5 shrink-0">
        <IconLock size={16} stroke={1.8} />
      </span>
      <p className="text-xs text-[#2F4F49]">{text}</p>
    </div>
  )
}

function ConnectButton({ onClick, checking, connected, disabled }) {
  // Connect hone ke baad button halka ho jata hai (Reconnect), pehle gehra teal
  const connectClass =
    'w-full flex items-center justify-center gap-2 text-sm font-medium rounded-full px-4 py-2.5 transition disabled:opacity-60 ' +
    (connected
      ? 'text-[#0F766E] border border-[#0F766E] bg-white hover:bg-[#E3F2EE]'
      : 'text-white bg-[#0F5E55] hover:bg-[#0B4F43]')
  const spinnerClass =
    'w-3.5 h-3.5 border-2 rounded-full animate-spin ' +
    (connected ? 'border-[#0F766E]/30 border-t-[#0F766E]' : 'border-white/40 border-t-white')
  return (
    <button type="button" onClick={onClick} disabled={checking || disabled} className={connectClass}>
      {checking && <span className={spinnerClass} />}
      {checking ? 'Connecting...' : connected ? 'Reconnect' : 'Connect'}
    </button>
  )
}

/* ---------- Databricks (pehle jaisa) ---------- */

function DatabricksForm({ conn, onChange, onConnect, status, message, user }) {
  const [showToken, setShowToken] = useState(false)
  const checking = status === 'checking'
  const connected = status === 'connected'

  const onEnter = (e) => {
    if (e.key === 'Enter' && !checking) onConnect()
  }

  return (
    <div className="space-y-5">
      <div>
        <label className={labelClass}>Workspace URL</label>
        <input
          type="text"
          placeholder="https://xxxx.cloud.databricks.com"
          value={conn.host}
          onChange={(e) => onChange({ host: e.target.value })}
          onKeyDown={onEnter}
          autoComplete="off"
          spellCheck={false}
          className={inputClass}
        />
        <p className={helpClass}>Copy it from your browser's address bar when you are inside Databricks.</p>
      </div>

      <div>
        <label className={labelClass}>Access token</label>
        <div className="relative">
          <input
            type={showToken ? 'text' : 'password'}
            placeholder="dapi..."
            value={conn.token}
            onChange={(e) => onChange({ token: e.target.value })}
            onKeyDown={onEnter}
            autoComplete="off"
            spellCheck={false}
            className={inputClass + ' pr-16'}
          />
          <button
            type="button"
            onClick={() => setShowToken((s) => !s)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#0F766E] hover:text-[#0B4F43] transition"
          >
            {showToken ? 'Hide' : 'Show'}
          </button>
        </div>
        <p className={helpClass}>Databricks → Settings → Developer → Access tokens → Generate new token.</p>
      </div>

      <ConnectButton onClick={onConnect} checking={checking} connected={connected} />

      {connected && <ConnectedBox user={user} />}
      {status === 'error' && <ErrorBox message={message} />}

      <LockNote text="Your token stays in this browser tab only. It is sent with each request and never saved." />
    </div>
  )
}

/* ---------- Google Cloud ---------- */

// Key ke text se project aur service account nikalta hai. Key ka koi hissa kabhi message mein nahi aata.
const readKey = (text) => {
  const t = String(text || '').trim()
  if (!t) return { ok: false, message: '' }
  if (t.length > MAX_KEY_CHARS) return { ok: false, message: 'This is too big to be a key file. Use the .json key from Google Cloud.' }
  let info
  try {
    info = JSON.parse(t)
  } catch {
    return { ok: false, message: 'This does not look like the key yet. Copy the whole content of the .json file.' }
  }
  if (!info || typeof info !== 'object' || Array.isArray(info) || info.type !== 'service_account') {
    return { ok: false, message: 'This is not a service account key. Create one in Google Cloud: IAM, Service accounts, Keys.' }
  }
  const text2 = (v) => typeof v === 'string' && v.trim() !== ''
  if (!text2(info.client_email) || !text2(info.private_key) || !text2(info.token_uri)) {
    return { ok: false, message: 'This key is missing parts. Download a new key from Google Cloud.' }
  }
  return { ok: true, project: text2(info.project_id) ? info.project_id.trim() : '', email: info.client_email.trim() }
}

const MODES = {
  file: {
    title: 'Choose the key file',
    text: 'Pick the .json file from your computer. Nothing to copy.',
    short: 'Pick the .json file from your computer.',
    Icon: IconFile
  },
  paste: {
    title: 'Paste the key text',
    text: 'Open the file, copy everything and paste it here.',
    short: 'Open the file, copy everything and paste it here.',
    Icon: IconClipboard
  }
}

function BigOption({ mode, selected, onClick, short }) {
  const m = MODES[mode]
  const Icon = m.Icon
  const cls =
    'w-full text-left flex items-start gap-3 rounded-2xl border p-3.5 transition ' +
    (selected
      ? 'border-[#0F5E55] bg-[#F2F8F6] ring-4 ring-[#E3F2EE] ' + SHADOW
      : 'border-[#D3E5DF] bg-white hover:border-[#0F766E] ' + SHADOW)
  const inner = (
    <>
      <span className="w-[38px] h-[38px] shrink-0 rounded-[10px] bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
        <Icon size={20} stroke={1.7} />
      </span>
      <span className="block min-w-0">
        <span className="block text-sm font-semibold text-[#0B3B34]">{m.title}</span>
        <span className="block text-xs text-[#4C6B64] mt-0.5">{short ? m.short : m.text}</span>
      </span>
    </>
  )
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  )
}

function StepPill({ children }) {
  return (
    <span className="inline-block text-[11px] font-semibold text-[#0F766E] bg-[#E3F2EE] rounded-full px-2.5 py-0.5 mb-2">
      {children}
    </span>
  )
}

function GcpForm({ conn, onChange, onConnect, status, message, user }) {
  const token = conn.token || ''
  const [step, setStep] = useState(token ? 2 : 1)
  const [mode, setMode] = useState('paste') // pehle se key ho (form dobara khula) to chhupa hua paste wala hissa
  const [fileName, setFileName] = useState('')
  const [fileProblem, setFileProblem] = useState('')
  const [reveal, setReveal] = useState(false)
  const fileRef = useRef(null)

  const info = useMemo(() => readKey(token), [token])
  const checking = status === 'checking'
  const connected = status === 'connected'
  const canConnect = info.ok && Boolean(String(conn.host || '').trim())

  const pickMode = (m) => {
    if (m !== mode) {
      // Doosra tareeqa chuna: purani key hata do, taake do keys na mil jayen
      onChange({ token: '' })
      setFileName('')
      setFileProblem('')
      setReveal(false)
      setMode(m)
    }
    setStep(2)
  }

  // Nayi key aayi: project ID usi se bhar do, sirf tab jab key ka project badla ho (taake tumhari edit na mite)
  const takeKey = (text, result) => {
    const before = info.ok ? info.project : ''
    const change = { token: text }
    if (result.ok && result.project && result.project !== before) change.host = result.project
    onChange(change)
  }

  const onPaste = (e) => {
    const text = e.target.value
    takeKey(text, readKey(text))
  }

  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0]
    e.target.value = '' // wahi file dobara chunne par bhi chale
    if (!file) return
    if (file.size > MAX_KEY_CHARS) {
      setFileProblem('This file is too big to be a key file. Choose the .json key from Google Cloud.')
      return
    }
    let text
    try {
      text = await file.text()
    } catch {
      setFileProblem('This file could not be read. Try again.')
      return
    }
    const result = readKey(text)
    if (!result.ok) {
      setFileProblem(result.message || 'This file could not be read.')
      return
    }
    setFileProblem('')
    setFileName(file.name)
    takeKey(text, result)
  }

  const onEnter = (e) => {
    if (e.key === 'Enter' && !checking && canConnect) onConnect()
  }

  const keyProblem = mode === 'paste' ? (token.trim() && !info.ok ? info.message : '') : fileProblem
  const shownUser = user || (info.ok ? info.email : '')

  const lock = <LockNote text="Your key stays in this browser tab only. It is sent with each request and never saved." />

  if (step === 1) {
    return (
      <div className="space-y-4">
        <div>
          <StepPill>Step 1 of 2</StepPill>
          <p className="text-[15px] font-semibold text-[#0B3B34]">How do you want to give the key?</p>
          <p className="text-xs text-[#4C6B64] mt-0.5">The key is the .json file from Google Cloud.</p>
        </div>
        <BigOption mode="file" selected={false} onClick={() => pickMode('file')} />
        <BigOption mode="paste" selected={false} onClick={() => pickMode('paste')} />
        {lock}
      </div>
    )
  }

  const masked = mode === 'paste' && info.ok && !reveal
  const hasFile = mode === 'file' && info.ok && fileName

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setStep(1)}
        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:text-[#0B4F43] transition"
      >
        <IconArrowLeft size={14} stroke={2} />
        Back
      </button>

      <div>
        <StepPill>Step 2 of 2</StepPill>
        <p className="text-[15px] font-semibold text-[#0B3B34]">{MODES[mode].title}</p>
      </div>

      <BigOption mode={mode} selected short />

      {mode === 'file' ? (
        <div>
          <input ref={fileRef} type="file" accept=".json,application/json" onChange={onFile} className="hidden" />
          <div
            className={
              'flex items-center gap-3 rounded-xl p-3.5 ' +
              (hasFile ? 'border border-[#0F766E] bg-white' : 'border-[1.5px] border-dashed border-[#B9D3CC] bg-[#F2F8F6]')
            }
          >
            <span className="w-[34px] h-[34px] shrink-0 rounded-[10px] bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
              <IconFile size={20} stroke={1.7} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B3B34] break-all">{hasFile ? fileName : 'No file chosen'}</p>
              <p className="text-xs text-[#4C6B64] break-all">{hasFile ? info.email : 'Only the .json key file'}</p>
            </div>
            <button
              type="button"
              onClick={() => fileRef.current && fileRef.current.click()}
              className="ml-auto shrink-0 text-xs font-medium text-[#0F766E] hover:text-[#0B4F43] transition"
            >
              {hasFile ? 'Change' : 'Choose file'}
            </button>
          </div>
          <p className={helpClass}>Google Cloud → IAM → Service accounts → Keys → Add key → JSON.</p>
        </div>
      ) : (
        <div>
          {masked ? (
            <div
              aria-label="The key is hidden"
              className="w-full rounded-xl border border-[#B9D3CC] bg-white px-3.5 py-2.5 h-[92px] overflow-hidden text-sm leading-snug text-[#6F8C85] tracking-widest select-none"
            >
              <p>••••••••••••••••</p>
              <p>••••••••••••••••</p>
              <p>••••••••••••</p>
            </div>
          ) : (
            <textarea
              value={token}
              onChange={onPaste}
              placeholder={'{ "type": "service_account", ... }'}
              autoComplete="off"
              spellCheck={false}
              className={inputClass + ' font-mono text-xs leading-snug h-[92px] resize-none'}
            />
          )}
          <p className={helpClass}>
            {info.ok ? (reveal ? 'The key is visible. ' : 'Hidden once pasted. ') : 'Open the key file, copy everything and paste it here.'}
            {info.ok && (
              <button
                type="button"
                onClick={() => setReveal((r) => !r)}
                className="font-medium text-[#0F766E] hover:text-[#0B4F43] transition"
              >
                {reveal ? 'Hide' : 'Show'}
              </button>
            )}
          </p>
        </div>
      )}

      {keyProblem && <ErrorBox message={keyProblem} />}

      {info.ok && (
        <div>
          <label className={labelClass}>Project ID</label>
          <input
            type="text"
            placeholder="my-project-123"
            value={conn.host}
            onChange={(e) => onChange({ host: e.target.value })}
            onKeyDown={onEnter}
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
          />
          <p className={helpClass}>
            {info.project
              ? (mode === 'file' ? 'Read from the key file.' : 'Read from the pasted text.') + ' You can change it.'
              : 'Not found in the key. Type your Google Cloud project ID.'}
          </p>
        </div>
      )}

      <ConnectButton onClick={onConnect} checking={checking} connected={connected} disabled={!canConnect} />

      {connected && <ConnectedBox user={shownUser} />}
      {status === 'error' && <ErrorBox message={message} />}

      {lock}
    </div>
  )
}

function ConnectionForm(props) {
  return props.conn && props.conn.tech === 'gcp' ? <GcpForm {...props} /> : <DatabricksForm {...props} />
}

export default ConnectionForm