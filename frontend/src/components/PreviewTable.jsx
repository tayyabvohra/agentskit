function PreviewTable({ columns, rows, maxHeightClass = 'max-h-80' }) {
  if (!rows || rows.length === 0) {
    return <p className="px-4 py-4 text-sm text-[#4C6B64]">The table has no rows yet.</p>
  }

  return (
    <div className={'overflow-x-auto overflow-y-auto ' + maxHeightClass}>
      <table className="min-w-full text-sm">
        <thead className="bg-[#F2F8F6] sticky top-0">
          <tr>
            {columns.map((c) => (
              <th
                key={c}
                className="text-left text-xs font-medium text-[#2F4F49] px-3 py-2.5 whitespace-nowrap border-b border-[#D3E5DF]"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr
              key={ri}
              className={
                ri % 2 === 0
                  ? 'bg-white border-t border-[#E3EEEA] hover:bg-[#F2F8F6]'
                  : 'bg-[#FAFCFB] border-t border-[#E3EEEA] hover:bg-[#F2F8F6]'
              }
            >
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  title={cell === null ? '' : String(cell)}
                  className="px-3 py-2 text-[#0B3B34] whitespace-nowrap max-w-[14rem] overflow-hidden text-ellipsis"
                >
                  {cell === null ? <span className="italic text-[#8AA39C]">null</span> : String(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default PreviewTable