import { useRef, useEffect } from 'react'
import { IconDatabase } from '@tabler/icons-react'
import MessageBubble from './MessageBubble.jsx'
import InputBar from './InputBar.jsx'
import { getAgent } from '../agents.jsx'

function ChatArea({ messages, loading, inputValue, setInputValue, onSend, tech = 'databricks', ...bubbleProps }) {
  const agent = getAgent(tech)
  const bottomRef = useRef(null)

  useEffect(() => {
    if (bottomRef.current) bottomRef.current.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  return (
    <div className="flex-1 flex flex-col h-screen min-w-0 bg-[#F2F8F6]">
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto w-full px-8 py-8 space-y-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center text-center mt-24">
              <span className="w-12 h-12 rounded-full bg-[#E3F2EE] text-[#0F766E] flex items-center justify-center">
                <IconDatabase size={24} stroke={1.6} />
              </span>
              <p className="text-base font-medium text-[#0B3B34] mt-4">What would you like to do?</p>
              <p className="text-sm text-[#4C6B64] mt-1">{agent.welcome}</p>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={msg.id || i}>
              <MessageBubble msg={msg} {...bubbleProps} />
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-sm text-[#4C6B64]">
              <span className="w-3.5 h-3.5 border-2 border-[#BFD9D2] border-t-[#0F766E] rounded-full animate-spin" />
              Working on it...
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <InputBar
        value={inputValue}
        onChange={setInputValue}
        onSend={onSend}
        loading={loading}
        placeholder={messages.length === 0 ? agent.taskPlaceholder : 'Start a new task...'}
      />
    </div>
  )
}

export default ChatArea