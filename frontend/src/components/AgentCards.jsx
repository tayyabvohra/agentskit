import { IconBox, IconCloud, IconStack } from '@tabler/icons-react'
import { AGENTS } from '../agents.jsx'

const SHADOW = 'shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_rgba(0,0,0,0.07)]'

// Mockup wale icons. Anjaan (naya) agent ke liye IconBox.
const ICONS = { databricks: IconStack, gcp: IconCloud }

// status: 'off' (connect nahi) | 'idle' (connect, khali) | 'working' (load ya check chal raha hai)
const STATUS = {
  off: {
    label: 'Not connected',
    button: 'Connect',
    pill: 'bg-[#EEF2F1] text-[#4C6B64]',
    buttonClass: 'border border-[#D3E5DF] bg-white text-[#0B3B34]',
    dot: ''
  },
  idle: {
    label: 'Connected · Idle',
    button: 'Open',
    pill: 'bg-[#D9F2EA] text-[#0B4F43]',
    buttonClass: 'border border-[#0F5E55] bg-[#0F5E55] text-white',
    dot: ''
  },
  working: {
    label: 'Working',
    button: 'Open',
    pill: 'bg-[#FBE3BC] text-[#7A4A08]',
    buttonClass: 'border border-[#0F5E55] bg-[#0F5E55] text-white',
    dot: 'animate-pulse'
  }
}

// Main page ke agent cards. Card dabane par onPick(agentId) chalta hai.
// status = { databricks: 'idle', gcp: 'off' }. Jo agent list mein nahi, wo 'off' maana jata hai.
function AgentCards({ agents = AGENTS, status = {}, onPick }) {
  const pick = (id) => {
    if (onPick) onPick(id)
  }

  return (
    <div className="flex flex-col items-center text-center">
      <p className="text-lg font-semibold text-[#0B3B34]">Which agent do you want to work with?</p>
      <p className="text-sm text-[#4C6B64] mt-1">Each agent knows one technology well. You can keep both connected.</p>

      <div className="flex flex-wrap justify-center gap-3.5 mt-6 w-full">
        {agents.map((agent) => {
          const s = STATUS[status[agent.id]] || STATUS.off
          const Icon = ICONS[agent.id] || IconBox
          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => pick(agent.id)}
              aria-label={agent.agentName + ': ' + s.label}
              className={
                'w-full sm:w-[250px] text-left rounded-2xl border border-[#D3E5DF] bg-white p-3.5 transition hover:border-[#0F766E] ' +
                SHADOW
              }
            >
              <span className="flex items-center gap-2.5">
                <span className="w-9 h-9 shrink-0 rounded-[10px] bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
                  <Icon size={20} stroke={1.7} />
                </span>
                <span className="text-sm font-semibold text-[#0B3B34]">{agent.agentName}</span>
              </span>
              <span className="block text-xs text-[#4C6B64] leading-relaxed mt-2.5 mb-3">{agent.blurb}</span>
              <span className="flex items-center justify-between gap-2">
                <span className={'inline-flex items-center gap-1.5 text-[11px] rounded-full px-2.5 py-0.5 ' + s.pill}>
                  <span className={'w-1.5 h-1.5 rounded-full bg-current ' + s.dot} />
                  {s.label}
                </span>
                <span className={'text-xs font-medium rounded-full px-3.5 py-1.5 ' + s.buttonClass}>{s.button}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default AgentCards