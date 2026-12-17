import { LayoutTable, LayoutView } from "@/lib/custom-layout-data"

// Read-only rendering of a custom layout (casework, finalised cases, garden
// beneficiaries/yields, activities funded list) for the form preview / PDF.

function Empty({ text }: { text: string }) {
  return <span className="text-slate-400 italic text-base">{text}</span>
}

function Table({ table }: { table: LayoutTable }) {
  const hasRowLabels = table.rows.some((r) => r.label)
  return (
    // Print: a table and its title stay on one page
    <div className="space-y-1.5 break-inside-avoid">
      {table.title && <p className="text-sm font-semibold text-slate-700">{table.title}</p>}
      {table.description && <p className="text-xs text-slate-400">{table.description}</p>}
      {table.rows.length === 0 ? (
        <Empty text={table.emptyText ?? "Nothing entered"} />
      ) : (
        <div className="border rounded-md overflow-hidden">
          {/* Rows never split if a table is too long for one page */}
          <table className="w-full text-sm [&_tr]:break-inside-avoid">
            <thead className="border-b bg-slate-50">
              <tr>
                {hasRowLabels && <th className="px-3 py-2" />}
                {table.columns.map((col) => (
                  <th key={col} className="px-3 py-2 text-left font-semibold text-slate-600 text-xs uppercase tracking-wide">{col}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {table.rows.map((row, ri) => (
                <tr key={ri} className="bg-white">
                  {hasRowLabels && <td className="px-3 py-2 text-slate-800 font-medium">{row.label}</td>}
                  {row.cells.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-slate-700 whitespace-pre-wrap">
                      {cell === "" ? <span className="text-slate-300">–</span> : cell}
                    </td>
                  ))}
                </tr>
              ))}
              {table.totals && table.rows.length > 1 && (
                <tr className="bg-slate-50 font-semibold">
                  {hasRowLabels && <td className="px-3 py-2 text-slate-800">Total</td>}
                  {table.totals.map((total, ti) => (
                    <td key={ti} className="px-3 py-2 text-slate-700">{total}</td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function LayoutPreview({ view }: { view: LayoutView }) {
  if (!view.groups.length) return <Empty text={view.emptyText ?? "No response provided"} />

  return (
    <div className="space-y-4">
      {view.headline && <p className="text-sm font-semibold text-slate-700 break-after-avoid">{view.headline}</p>}
      {view.groups.map((group, gi) => {
        const heading = group.heading && (
          <div className="flex items-center gap-2">
            {group.badge !== undefined && (
              <span className="bg-slate-900 text-white min-w-6 h-5 px-1.5 rounded-full flex items-center justify-center text-xs font-semibold">
                {group.badge}
              </span>
            )}
            <p className="text-base font-semibold text-slate-900">{group.heading}</p>
          </div>
        )
        const blocks = [
          ...group.notes.map((note, ni) => (
            <div key={`n${ni}`} className="break-inside-avoid">
              <p className="text-sm font-semibold text-slate-700">{note.label}</p>
              <p className="text-sm text-slate-600 whitespace-pre-wrap">{note.text}</p>
            </div>
          )),
          ...group.tables.map((table, ti) => <Table key={`t${ti}`} table={table} />),
        ]
        return (
          <div key={gi} className={group.heading ? "border rounded-md p-4 space-y-3" : "space-y-3"}>
            {/* Print: the card heading stays on the same page as its first table or note */}
            {heading ? (
              <div className="space-y-3 break-inside-avoid">
                {heading}
                {blocks[0]}
              </div>
            ) : blocks[0]}
            {blocks.slice(1)}
          </div>
        )
      })}
    </div>
  )
}
