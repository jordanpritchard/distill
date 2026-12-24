import type { Result } from '../../../shared/types'
import { api, errorShape, run } from '../lib/api'
import { useToast } from '../lib/app-context'
import { printWithin } from '../lib/print'

/** "Export to Excel (CSV)", "Print" and "Save as PDF" buttons. */
export function TableActions({
  exportCsv,
  pdfName
}: {
  exportCsv?: () => Promise<Result<string | null>>
  pdfName: string
}): React.JSX.Element {
  const toast = useToast()
  return (
    <span className="row no-print" style={{ gap: '0.5rem' }}>
      {exportCsv && (
        <button
          className="btn small"
          onClick={async () => {
            try {
              const path = await run(exportCsv())
              if (path) toast(`Saved: ${path}`)
            } catch (e) {
              toast(errorShape(e).message)
            }
          }}
        >
          Export to Excel (CSV)
        </button>
      )}
      <button
        className="btn small"
        onClick={(e) => void printWithin(e.currentTarget, () => api.print())}
      >
        Print
      </button>
      <button
        className="btn small"
        onClick={async (e) => {
          const button = e.currentTarget
          try {
            const path = await run(printWithin(button, () => api.savePdf(pdfName)))
            if (path) toast(`Saved: ${path}`)
          } catch (e) {
            toast(errorShape(e).message)
          }
        }}
      >
        Save as PDF
      </button>
    </span>
  )
}
