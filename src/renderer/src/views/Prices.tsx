import { useEffect, useState } from 'react'
import { formatNumberText } from '../../../shared/format'
import { MARKET, MAX_WATCHLIST, refreshSeconds } from '../../../shared/market'
import type { AppErrorShape, CompanyHit, Quote, QuoteRow, WatchItem } from '../../../shared/types'
import { ErrorBox } from '../components/ErrorBox'
import { SearchBox } from '../components/SearchBox'
import { api, errorShape, run } from '../lib/api'
import { useApp, useToast } from '../lib/app-context'

// Display only: every digit below is Finnhub's. Distill adds "$", commas, "%", a "+" or a typographic
// "−", and picks ▲/▼ and the color from the sign Finnhub sent. It never calculates a value.

type Direction = 'up' | 'down' | 'flat'

function direction(v: string): Direction {
  if (v.startsWith('-')) return 'down'
  return /^\+?0*\.?0*$/.test(v) ? 'flat' : 'up'
}

function money(v: string | null): string {
  return v === null ? '—' : `$${formatNumberText(v)}`
}

function signed(v: string, suffix = ''): string {
  const text = formatNumberText(v.replace(/^\+/, '')) + suffix
  return direction(v) === 'up' ? `+${text}` : text
}

function Change({
  value,
  suffix = ''
}: {
  value: string | null
  suffix?: string
}): React.JSX.Element {
  if (value === null) return <span className="faint">—</span>
  const dir = direction(value)
  return (
    <span className={`move ${dir}`}>
      {dir !== 'flat' && <span aria-hidden>{dir === 'up' ? '▲ ' : '▼ '}</span>}
      {signed(value, suffix)}
    </span>
  )
}

function asOf(ms: number | null): string {
  if (ms === null) return '—'
  const d = new Date(ms)
  const today = d.toDateString() === new Date().toDateString()
  return today
    ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      })
}

function Values({ quote }: { quote: Quote }): React.JSX.Element {
  return (
    <>
      <td className="price">{money(quote.price)}</td>
      <td>
        <Change value={quote.change} />
      </td>
      <td>
        <Change value={quote.changePercent} suffix="%" />
      </td>
      <td>{money(quote.previousClose)}</td>
      <td className="wide-col">{money(quote.open)}</td>
      <td className="wide-col">
        {quote.low === null && quote.high === null
          ? '—'
          : `${money(quote.low)} – ${money(quote.high)}`}
      </td>
      <td className="left when">{asOf(quote.time)}</td>
    </>
  )
}

// The latest prices, kept while Distill is open: coming back to this page shows them at once (each
// with its own "As of" time) while fresh ones load.
const seen = { rows: new Map<string, QuoteRow>(), updatedAt: null as number | null }

/** Live prices: the user's own list of stocks, with the latest price from Finnhub. */
export function Prices(): React.JSX.Element {
  const { settings, setSettings, nav } = useApp()
  const toast = useToast()
  const list = settings.watchlist
  const [rows, setRows] = useState(() => new Map(seen.rows))
  const [error, setError] = useState<AppErrorShape | null>(null)
  const [updatedAt, setUpdatedAt] = useState(seen.updatedAt)
  const [busy, setBusy] = useState(false)
  const [choosing, setChoosing] = useState<CompanyHit | null>(null)
  const [attempt, setAttempt] = useState(0) // "Refresh now"

  const tickers = list.map((w) => w.ticker).join(' ')
  const every = refreshSeconds(list.length)

  // Fetch the list one stock at a time, then again every few seconds — only while this page is
  // open and the window can be seen. A wrong or missing key stops it until the key is fixed.
  useEffect(() => {
    if (!settings.hasMarketKey || !tickers) return
    const symbols = tickers.split(' ')
    let live = true
    let running = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const round = async (): Promise<void> => {
      clearTimeout(timer)
      if (!live || running || document.hidden) return // resumes when the window shows again
      running = true
      setBusy(true)
      let problem: AppErrorShape | null = null
      for (const t of symbols) {
        try {
          const row = await run(api.getQuote(t))
          if (!live) return
          seen.rows.set(t, row)
          setRows(new Map(seen.rows))
        } catch (e) {
          problem = errorShape(e)
          break
        }
      }
      if (!live) return
      running = false
      setBusy(false)
      setError(problem)
      if (!problem) setUpdatedAt((seen.updatedAt = Date.now()))
      if (problem?.code === 'bad-key' || problem?.code === 'no-api-key') return
      const wait = Math.max(every * 1000, (problem?.retryAt ?? 0) - Date.now())
      timer = setTimeout(() => void round(), wait)
    }

    const onVisible = (): void => void round()
    document.addEventListener('visibilitychange', onVisible)
    void round()
    return () => {
      live = false
      clearTimeout(timer)
      setBusy(false)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [settings.hasMarketKey, tickers, every, attempt])

  const save = async (next: WatchItem[]): Promise<void> => {
    try {
      setSettings(await run(api.setWatchlist(next)))
    } catch (e) {
      toast(errorShape(e).message)
    }
  }

  const add = (hit: CompanyHit, ticker: string): void => {
    setChoosing(null)
    if (list.some((w) => w.ticker === ticker)) return toast(`${ticker} is already on your list.`)
    if (list.length >= MAX_WATCHLIST) {
      return toast(`Your list holds up to ${MAX_WATCHLIST} stocks. Remove one to add another.`)
    }
    void save([...list, { ticker, name: hit.name, cik: hit.cik }])
  }

  const pick = (hit: CompanyHit): void => {
    if (hit.tickers.length === 0) {
      toast(`${hit.name} has no stock ticker in the SEC’s list, so there is no price to show.`)
    } else if (hit.tickers.length === 1) {
      add(hit, hit.tickers[0])
    } else {
      setChoosing(hit)
    }
  }

  if (!settings.hasMarketKey) {
    return (
      <main className="page">
        <h1>Live prices</h1>
        <div className="narrow" style={{ margin: 0 }}>
          {settings.marketKeyNeedsReentry && (
            <div className="banner warn">
              Distill couldn’t unlock the saved {MARKET.name} key (this can happen after a computer
              or Distill update). Please paste it again in Settings → Stock prices.
            </div>
          )}
          <section className="panel">
            <h2>See the latest price of the stocks you follow</h2>
            <p>
              Pick the stocks you want and Distill keeps their prices up to date while this page is
              open. The prices come from {MARKET.name}, a market-data company, not from SEC filings.
            </p>
            <p>
              You need a free {MARKET.name} key for this. Getting one takes about two minutes and
              needs no credit card.
            </p>
            <button className="btn primary" onClick={() => nav.openSettings('prices')}>
              Set up live prices (free)
            </button>
          </section>
        </div>
      </main>
    )
  }

  return (
    <main className="page">
      <div className="row prices-head">
        <h1 style={{ margin: 0 }}>Live prices</h1>
        <span className="spacer" />
        {list.length > 0 && (
          <span className="hint" aria-live="polite">
            {busy
              ? 'Updating…'
              : updatedAt
                ? `Updated ${new Date(updatedAt).toLocaleTimeString('en-US')}`
                : ''}
          </span>
        )}
        {list.length > 0 && (
          <button className="btn" disabled={busy} onClick={() => setAttempt((n) => n + 1)}>
            Refresh now
          </button>
        )}
      </div>

      <div className="prices-add">
        <SearchBox placeholder="Add a stock: company name or ticker" onPick={pick} />
      </div>
      {choosing && (
        <div className="banner info">
          <p>
            <strong>{choosing.name}</strong> has more than one kind of stock. Which one do you want
            to follow?
          </p>
          <div className="row">
            {choosing.tickers.map((t) => (
              <button key={t} className="btn" onClick={() => add(choosing, t)}>
                {t}
              </button>
            ))}
            <button className="btn" onClick={() => setChoosing(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <ErrorBox
          error={error}
          keyTab="prices"
          onRetry={error.code === 'bad-key' ? undefined : () => setAttempt((n) => n + 1)}
        />
      )}

      {list.length === 0 ? (
        <p className="panel soft">
          Your list is empty. Type a company name or ticker in the box above to add a stock (up to{' '}
          {MAX_WATCHLIST}).
        </p>
      ) : (
        <div className="table-scroll prices">
          <table className="data">
            <thead>
              <tr>
                <th className="left">Stock</th>
                <th>Price</th>
                <th>Change</th>
                <th>Change %</th>
                <th>Previous close</th>
                <th className="wide-col">Open</th>
                <th className="wide-col">Day’s low – high</th>
                <th className="left">As of</th>
                <th>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((w) => {
                const row = rows.get(w.ticker)
                return (
                  <tr key={w.ticker}>
                    <td className="left stock">
                      <strong>{w.ticker}</strong>
                      <button
                        className="link-btn"
                        title={`Open ${w.name}’s SEC filings`}
                        onClick={() => nav.openCompany(w.cik, w.name)}
                      >
                        {w.name}
                      </button>
                    </td>
                    {row?.quote ? (
                      <Values quote={row.quote} />
                    ) : (
                      // Same columns as a priced row, so narrow windows (which hide Open and
                      // Day's range) keep every row the same width.
                      <>
                        <td colSpan={4} className="left faint">
                          {row?.problem ?? 'Waiting for the price…'}
                        </td>
                        <td className="wide-col" />
                        <td className="wide-col" />
                        <td />
                      </>
                    )}
                    <td>
                      <button
                        className="icon-btn"
                        aria-label={`Remove ${w.ticker} from the list`}
                        title="Remove from the list"
                        onClick={() => void save(list.filter((x) => x.ticker !== w.ticker))}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="hint" style={{ marginTop: '1rem' }}>
        <strong>Prices from {MARKET.name} — not from SEC filings.</strong> {MARKET.name}’s free plan
        gives real-time prices for US stocks, for personal use. Distill shows every value exactly as{' '}
        {MARKET.name} sends it and refreshes the list every {every} seconds while this page is open.
        Times are shown in this computer’s time zone.
      </p>
    </main>
  )
}
