import { useEffect, useRef, useState } from 'react'

const STEP_INFO = {
  Workspace: {
    title: 'Connect your workspace',
    text: 'Enter your Databricks workspace URL and access token.'
  },
  Source: {
    title: 'Where is your data?',
    text: 'Choose the file you want to load.'
  },
  Destination: {
    title: 'Where should it be saved?',
    text: 'Pick a catalog and schema, and name the table.'
  }
}

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'

const formatTime = (seconds) => {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return m > 0 ? m + 'm ' + s + 's' : s + 's'
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="w-3.5 h-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10.5l4 4 8-9" />
    </svg>
  )
}

// Load ka progress card: stage ka naam, percent, bar aur chalta hua timer
function ProgressCard({ load }) {
  const ref = useRef(null)
  const [now, setNow] = useState(Date.now())
  const running = load.status === 'running'
  const failed = load.status === 'failed'
  const done = load.status === 'done'

  useEffect(() => {
    if (ref.current) ref.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [])

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])

  const end = load.endedAt || now
  const seconds = Math.max(0, Math.floor((end - load.startedAt) / 1000))
  const percent = Math.min(100, Math.max(0, Math.round(load.percent)))

  const fillColor = failed ? 'bg-red-500' : done ? 'bg-[#0F766E]' : 'bg-[#0F5E55]'
  const fillClass =
    'h-full rounded-full transition-all duration-500 ease-out ' + fillColor + (running ? ' animate-pulse' : '')
  const textColor = failed ? 'text-red-800' : 'text-[#0B3B34]'

  return (
    <div ref={ref} className={'mt-5 rounded-xl border border-[#D3E5DF] bg-white px-4 py-4 ' + SHADOW}>
      <div className="flex items-start justify-between gap-3">
        <p className={'text-sm ' + textColor}>{load.label}</p>
        <p className={'text-sm font-medium tabular-nums ' + textColor}>{percent}%</p>
      </div>

      <div className="mt-3 h-2 w-full rounded-full bg-[#DCEBE6] overflow-hidden">
        <div className={fillClass} style={{ width: percent + '%' }} />
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-[#4C6B64]">
        <span>
          {running ? 'Working' : failed ? 'Stopped' : 'Finished'} · {formatTime(seconds)}
        </span>
        {running && <span>Large files can take a few minutes</span>}
      </div>
    </div>
  )
}

function SidePanel({
  open,
  title,
  steps = [],
  currentStep = 0,
  onClose,
  onBack,
  onNext,
  nextLabel = 'Next',
  showNext = true,
  busy = false,
  error = '',
  progress = [],
  load = null,
  children
}) {
  const lastIndex = Math.max(steps.length - 1, 1)
  const ratio = currentStep / lastIndex
  const info = STEP_INFO[steps[currentStep]]
  const showFooter = currentStep > 0 || showNext
  const finishedSteps = progress.filter((p) => p.status !== 'running')

  const panelClass =
    'fixed top-0 right-0 h-screen w-96 bg-white border-l border-[#D3E5DF] shadow-xl flex flex-col transform transition-transform duration-200 ' +
    (open ? 'translate-x-0' : 'translate-x-full')

  return (
    <div className={panelClass}>
      {open && (
        <>
          {/* Header aur stepper */}
          <div className="px-5 pt-5 pb-5 border-b border-[#D3E5DF]">
            <div className="flex items-center justify-between mb-5">
              <p className="text-sm font-medium text-[#0B3B34]">{title}</p>
              <button
                onClick={onClose}
                disabled={busy}
                aria-label="Close"
                className="w-7 h-7 rounded-full text-[#4C6B64] hover:text-[#0B3B34] hover:bg-[#E3F2EE] transition disabled:opacity-40"
              >
                ✕
              </button>
            </div>

            {steps.length > 0 && (
              <div className="relative flex justify-between">
                <div className="absolute top-[13px] left-10 right-10 h-0.5 bg-[#D3E5DF] rounded-full" />
                <div
                  className="absolute top-[13px] left-10 h-0.5 bg-[#0F766E] rounded-full transition-all duration-300"
                  style={{ width: 'calc((100% - 80px) * ' + ratio + ')' }}
                />

                {steps.map((label, i) => {
                  const done = i < currentStep
                  const active = i === currentStep
                  const circle =
                    'w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium transition-all duration-300 ' +
                    (done
                      ? 'bg-[#0F5E55] text-white'
                      : active
                      ? 'bg-white border-2 border-[#0F5E55] text-[#0F5E55] ring-4 ring-[#E3F2EE]'
                      : 'bg-white border-2 border-[#B9D3CC] text-[#6F8C85]')
                  const text =
                    'text-xs ' +
                    (active ? 'text-[#0B3B34] font-medium' : done ? 'text-[#2F4F49]' : 'text-[#4C6B64]')
                  return (
                    <div key={label} className="relative z-10 w-20 flex flex-col items-center gap-2">
                      <span className={circle}>{done ? <CheckIcon /> : i + 1}</span>
                      <span className={text}>{label}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-5 py-5">
            {info && (
              <div className="mb-5">
                <p className="text-xs text-[#4C6B64]">
                  Step {currentStep + 1} of {steps.length}
                </p>
                <h2 className="text-base font-medium text-[#0B3B34] mt-1">{info.title}</h2>
                <p className="text-sm text-[#4C6B64] mt-1">{info.text}</p>
              </div>
            )}

            {children}

            {load && <ProgressCard load={load} />}

            {finishedSteps.length > 0 && (
              <div className="mt-4 space-y-1.5">
                {finishedSteps.map((p, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    {p.status === 'done' ? (
                      <span className="text-[#0F766E]">✓</span>
                    ) : (
                      <span className="text-red-700">✕</span>
                    )}
                    <span className={p.status === 'failed' ? 'text-red-800' : 'text-[#2F4F49]'}>{p.label}</span>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className="mt-5 rounded-xl bg-red-50 border border-red-300 text-red-900 text-sm px-4 py-3">
                {error}
              </div>
            )}
          </div>

          {/* Neeche ke buttons */}
          {showFooter && (
            <div className="border-t border-[#D3E5DF] px-5 py-4 flex gap-2 bg-white">
              {currentStep > 0 && (
                <button
                  onClick={onBack}
                  disabled={busy}
                  className="text-sm text-[#0F766E] border border-[#0F766E] px-5 py-2 rounded-full hover:bg-[#E3F2EE] transition disabled:opacity-40"
                >
                  ← Back
                </button>
              )}
              {showNext && (
                <button
                  onClick={onNext}
                  disabled={busy}
                  className="flex-1 bg-[#0F5E55] hover:bg-[#0B4F43] text-white text-sm px-5 py-2 rounded-full font-medium transition disabled:opacity-50"
                >
                  {busy ? 'Working...' : nextLabel}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default SidePanel