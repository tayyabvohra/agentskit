import { useState } from 'react'
import AgentCards from './components/AgentCards.jsx'
import AgentWorkspace from './AgentWorkspace.jsx'
import { AGENTS } from './agents.jsx'

const OFF = Object.fromEntries(AGENTS.map((a) => [a.id, 'off']))

// Main page. Pehle agent cards. Agent chunne par uska poora kaam (chat, projects, load) khulta hai.
// Dono agents saath connected reh sakte hain: har agent ki apni screen mounted rehti hai (sirf chhupti hai),
// is liye wapas aane par uski connection, chat aur khuli table jaisi thi waisi milti hai.
function App() {
  const [current, setCurrent] = useState(null) // null = agent cards
  const [opened, setOpened] = useState({}) // jin agents ki screen ek baar khul chuki
  const [status, setStatus] = useState(OFF) // { databricks: 'off' | 'idle' | 'working', gcp: ... }

  const pick = (id) => {
    setOpened((prev) => (prev[id] ? prev : { ...prev, [id]: true }))
    setCurrent(id)
  }

  const report = (id) => (next) => setStatus((prev) => (prev[id] === next ? prev : { ...prev, [id]: next }))

  // Sidebar ke agent cards ke liye
  const list = AGENTS.map((a) => ({ id: a.id, status: status[a.id] || 'off' }))

  return (
    <>
      {current === null && (
        <div className="min-h-screen bg-[#F2F8F6] flex items-center justify-center px-6 py-10">
          <div className="w-full max-w-2xl">
            <AgentCards agents={AGENTS} status={status} onPick={pick} />
          </div>
        </div>
      )}

      {AGENTS.filter((a) => opened[a.id]).map((a) => (
        <AgentWorkspace
          key={a.id}
          tech={a.id}
          active={current === a.id}
          agents={list}
          onAgentChange={pick}
          onStatus={report(a.id)}
        />
      ))}
    </>
  )
}

export default App