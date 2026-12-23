function GenericForm({ value, onChange }) {
  return (
    <textarea
      className="w-full resize-none text-sm text-gray-800 placeholder-gray-400 focus:outline-none border border-gray-200 rounded-xl p-3"
      rows="5"
      placeholder="Your answer..."
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoFocus
    />
  )
}

export default GenericForm