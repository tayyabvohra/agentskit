function InputBar({ value, onChange, onSend, loading, placeholder }) {
  return (
    <div className="border-t border-gray-200 p-4">
      <div className="max-w-2xl mx-auto flex gap-2">
        <input
          type="text"
          className="flex-1 text-sm text-gray-800 placeholder-gray-400 focus:outline-none border border-gray-200 rounded-full px-4 py-2.5"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onSend()}
          disabled={loading}
        />
        <button
          onClick={onSend}
          disabled={loading || !value.trim()}
          className="bg-gray-800 hover:bg-gray-900 text-white text-sm px-5 py-2.5 rounded-full font-medium disabled:opacity-30 transition"
        >
          Send
        </button>
      </div>
    </div>
  )
}

export default InputBar