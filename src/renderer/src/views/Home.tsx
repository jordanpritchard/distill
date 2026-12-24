import { SearchBox } from '../components/SearchBox'
import { api, errorShape, run } from '../lib/api'
import { useApp, useToast } from '../lib/app-context'

export function Home(): React.JSX.Element {
  const { nav, settings, setSettings } = useApp()
  const toast = useToast()
  const remove = async (cik: string): Promise<void> => {
    try {
      setSettings(await run(api.removeRecent(cik)))
    } catch (e) {
      toast(errorShape(e).message)
    }
  }
  return (
    <main className="page">
      <div className="home">
        <h1>Look up a company</h1>
        <p className="hint" style={{ fontSize: '1rem' }}>
          Distill shows the numbers companies report to the SEC in their 10-K and 10-Q filings —
          exactly as filed, each with a 📎 link to the filing it came from.
        </p>
        <SearchBox autoFocus onPick={(h) => nav.openCompany(h.cik, h.name)} />
        {settings.recent.length > 0 && (
          <section style={{ marginTop: '2.5rem' }}>
            <h2>Recently viewed</h2>
            <div className="tiles">
              {settings.recent.map((r) => (
                <div key={r.cik} className="tile-wrap">
                  <button className="tile" onClick={() => nav.openCompany(r.cik, r.name)}>
                    <strong>{r.name}</strong>
                    <span>{[r.tickers.join(', '), r.exchange].filter(Boolean).join(' · ')}</span>
                  </button>
                  <button
                    className="tile-remove"
                    aria-label={`Remove ${r.name} from Recently viewed`}
                    title="Remove from Recently viewed"
                    onClick={() => void remove(r.cik)}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  )
}
